// 일정 저장소. 삭제는 deleted_at만 채우고(P9), 휴지통에서 되살린다(D4).
// 시간 일정·반복(D15, 계획 2026-11-30-calendar-events 5.3·5.4)도 같은 tasks 테이블의 행이다.
// - 원본: rrule이 있는 행. 바꾼 회차: recurrence_parent_id가 있는 행(목록·건수·휴지통에는 따로 나오지 않는다)
// - 뺀 회차: task_recurrence_exceptions
// - 회차 계산과 이번만·이후 모두 계획은 src/shared/recurrence.js가 하고, 여기서는 한 트랜잭션으로 적용만 한다
import { randomUUID } from 'node:crypto';
import { NotFoundError, ValidationError } from '../../../shared/ipc-result.js';
import { OCCURRENCE_SCOPES } from '../../../shared/constants.js';
import {
  addDays,
  diffDays,
  isValidDateString,
  localDateOf,
  localDayStartIso,
} from '../../../shared/dates.js';
import {
  isEventOver,
  nextTodoOccurrence,
  occurrencesBetween,
  planEditFollowing,
  planEditThis,
  planRemove,
} from '../../../shared/recurrence.js';
import { isValidDateTime } from '../../../shared/time.js';
import { buildTodaySections } from '../../../shared/today.js';
import {
  assertId,
  assertTaskShape,
  normalizeListOptions,
  normalizeTaskInput,
} from '../../../shared/validation.js';

const COLUMNS = {
  title: 'title',
  description: 'description',
  status: 'status',
  priority: 'priority',
  startDate: 'start_date',
  dueDate: 'due_date',
  projectId: 'project_id',
  startAt: 'start_at',
  endAt: 'end_at',
  allDay: 'all_day',
  location: 'location',
  rrule: 'rrule',
  reminderMinutes: 'reminder_minutes',
};

/** 계획(plan)으로 만들거나 고치는 행에서만 쓰는 칸(화면 입력으로는 받지 않는다) */
const PLAN_COLUMNS = {
  ...COLUMNS,
  seriesId: 'series_id',
  recurrenceParentId: 'recurrence_parent_id',
  recurrenceId: 'recurrence_id',
};

/** DB에 넣을 값으로 바꾼다(종일은 0·1). */
const toDbValue = (key, value) => (key === 'allDay' ? (value ? 1 : 0) : (value ?? null));

/** 목록·건수에서 바꾼 회차 행(원본에 딸린 행)을 빼는 조건 */
const NOT_OVERRIDE = 't.recurrence_parent_id IS NULL';

// 날짜 기준: 할 일은 마감일, 시간 일정은 시작 날짜(D15, 계획 5.7). sort_date는 SELECT_TASK에서 만든다
const ORDER_BY = {
  'due-asc': 'sort_date IS NULL, sort_date ASC, start_at ASC, priority ASC, created_at ASC',
  'due-desc': 'sort_date IS NULL, sort_date DESC, start_at DESC, priority ASC, created_at ASC',
  'priority-asc': 'priority ASC, sort_date IS NULL, sort_date ASC, start_at ASC, created_at ASC',
  'created-desc': 'created_at DESC, id DESC',
  'title-asc': 'title ASC, created_at ASC',
};

/**
 * DB 줄을 화면용 객체로 바꾼다.
 * @param {Record<string, unknown>} row
 */
function toTask(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    status: row.status,
    priority: row.priority,
    startDate: row.start_date ?? null,
    dueDate: row.due_date ?? null,
    completedAt: row.completed_at ?? null,
    projectId: row.project_id ?? null,
    projectName: row.project_name ?? null,
    projectColor: row.project_color ?? null,
    startAt: row.start_at ?? null,
    endAt: row.end_at ?? null,
    allDay: row.all_day === 1,
    location: row.location ?? null,
    rrule: row.rrule ?? null,
    seriesId: row.series_id ?? null,
    recurrenceParentId: row.recurrence_parent_id ?? null,
    recurrenceId: row.recurrence_id ?? null,
    reminderMinutes: row.reminder_minutes ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
    tagIds: [],
  };
}

/** LIKE 검색어에서 %, _, \ 를 글자 그대로 찾도록 바꾼다. */
const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

// 지운 프로젝트는 이름을 보여 주지 않는다("프로젝트 없음", 확정 9절 4번).
const SELECT_TASK = `
  SELECT t.*, p.name AS project_name, p.color AS project_color,
    coalesce(t.due_date, substr(t.start_at, 1, 10)) AS sort_date
  FROM tasks t
  LEFT JOIN projects p ON p.id = t.project_id AND p.deleted_at IS NULL`;

/**
 * 일정 저장소를 만든다.
 * @param {import('better-sqlite3').Database} db
 * @param {{ now?: () => string, newId?: () => string }} [options] 검사에서 시각·id를 고정할 때 쓴다
 */
export function createTaskRepository(
  db,
  { now = () => new Date().toISOString(), newId = randomUUID } = {},
) {
  const tagsFor = (ids) => {
    const map = new Map(ids.map((id) => [id, []]));
    if (!ids.length) return map;
    const rows = db
      .prepare(
        `SELECT tt.task_id, tt.tag_id FROM task_tags tt
         JOIN tags g ON g.id = tt.tag_id AND g.deleted_at IS NULL
         WHERE tt.deleted_at IS NULL AND tt.task_id IN (${ids.map(() => '?').join(',')})
         ORDER BY g.name`,
      )
      .all(...ids);
    for (const r of rows) map.get(r.task_id)?.push(r.tag_id);
    return map;
  };

  const withTags = (tasks) => {
    const map = tagsFor(tasks.map((t) => t.id));
    for (const t of tasks) t.tagIds = map.get(t.id) || [];
    return tasks;
  };

  const getRow = (id) => db.prepare(`${SELECT_TASK} WHERE t.id = ?`).get(id);

  /** 살아 있는 일정을 찾는다. 없거나 지운 일정이면 NotFoundError. */
  const getLive = (id) => {
    const row = getRow(assertId(id));
    if (!row || row.deleted_at)
      throw new NotFoundError('일정을 찾을 수 없습니다. 이미 지웠을 수 있습니다.');
    return row;
  };

  /**
   * 프로젝트·태그가 살아 있는지 검사한다.
   * @param {{ projectId?: string | null, tagIds?: string[] }} v
   * @param {string | null} [unchangedProjectId] 이미 연결된 프로젝트(지웠어도 그대로 두는 것은 허용)
   */
  const assertCategoryRefs = (v, unchangedProjectId = null) => {
    if (v.projectId && v.projectId !== unchangedProjectId) {
      const p = db
        .prepare('SELECT id FROM projects WHERE id = ? AND deleted_at IS NULL')
        .get(v.projectId);
      if (!p) throw new ValidationError({ projectId: '프로젝트를 찾을 수 없습니다.' });
    }
    if (v.tagIds?.length) {
      const n = db
        .prepare(
          `SELECT count(*) AS n FROM tags WHERE deleted_at IS NULL AND id IN (${v.tagIds.map(() => '?').join(',')})`,
        )
        .get(...v.tagIds).n;
      if (n !== v.tagIds.length) throw new ValidationError({ tagIds: '태그를 찾을 수 없습니다.' });
    }
  };

  /**
   * 일정의 태그를 주어진 목록으로 맞춘다. 뗀 태그는 연결에 지운 표시만 한다.
   * @param {string} taskId
   * @param {string[]} tagIds
   * @param {string} ts
   */
  const setTags = (taskId, tagIds, ts) => {
    const current = db
      .prepare('SELECT id, tag_id FROM task_tags WHERE task_id = ? AND deleted_at IS NULL')
      .all(taskId);
    const want = new Set(tagIds);
    for (const link of current) {
      if (!want.has(link.tag_id)) {
        db.prepare('UPDATE task_tags SET deleted_at = ?, updated_at = ? WHERE id = ?').run(
          ts,
          ts,
          link.id,
        );
      }
    }
    const have = new Set(current.map((l) => l.tag_id));
    for (const tagId of tagIds) {
      if (!have.has(tagId)) {
        db.prepare(
          'INSERT INTO task_tags (id, task_id, tag_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        ).run(newId(), taskId, tagId, ts, ts);
      }
    }
  };

  /**
   * 일정 행 하나를 넣는다(태그 포함). 트랜잭션 안에서 부른다.
   * @param {Record<string, unknown>} task camelCase 값(id 포함)
   * @param {string} ts
   */
  const insertTask = (task, ts) => {
    const cols = Object.keys(task).filter((k) => PLAN_COLUMNS[k]);
    db.prepare(
      `INSERT INTO tasks (id, ${cols.map((k) => PLAN_COLUMNS[k]).join(', ')}, completed_at, created_at, updated_at)
       VALUES (?, ${cols.map(() => '?').join(', ')}, ?, ?, ?)`,
    ).run(
      task.id,
      ...cols.map((k) => toDbValue(k, task[k])),
      task.status === 'done' ? ts : null,
      ts,
      ts,
    );
    if (Array.isArray(task.tagIds) && task.tagIds.length) setTags(task.id, task.tagIds, ts);
  };

  /**
   * 일정 행 하나를 고친다(태그 포함). 완료로 바꾸면 completed_at을 기록하고, 완료를 풀면 비운다.
   * @param {string} id
   * @param {Record<string, unknown>} changes camelCase 값
   * @param {string} ts
   * @param {string} [beforeStatus]
   */
  const updateTask = (id, changes, ts, beforeStatus) => {
    const sets = Object.keys(changes)
      .filter((k) => PLAN_COLUMNS[k])
      .map((k) => ({ col: PLAN_COLUMNS[k], value: toDbValue(k, changes[k]) }));
    if (changes.status && changes.status !== beforeStatus) {
      sets.push({ col: 'completed_at', value: changes.status === 'done' ? ts : null });
    }
    sets.push({ col: 'updated_at', value: ts });
    db.prepare(`UPDATE tasks SET ${sets.map((x) => `${x.col} = ?`).join(', ')} WHERE id = ?`).run(
      ...sets.map((x) => x.value),
      id,
    );
    if (Array.isArray(changes.tagIds)) setTags(id, changes.tagIds, ts);
  };

  /** 지운 표시만 한다(P9). */
  const softDelete = (table, id, ts) =>
    db
      .prepare(
        `UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL`,
      )
      .run(ts, ts, id);

  /**
   * 원본의 바꾼 회차·뺀 회차를 모두 지운다(원본 규칙·시각이 바뀌어 원래 회차가 맞지 않을 때).
   * @param {string} masterId
   * @param {string} ts
   */
  const dropRecurrenceDetails = (masterId, ts) => {
    db.prepare(
      'UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE recurrence_parent_id = ? AND deleted_at IS NULL',
    ).run(ts, ts, masterId);
    db.prepare(
      'UPDATE task_recurrence_exceptions SET deleted_at = ?, updated_at = ? WHERE task_id = ? AND deleted_at IS NULL',
    ).run(ts, ts, masterId);
  };

  /**
   * 반복 할 일 일정(D5)의 다음 회차 행. 회차가 끝났으면 null.
   * 다음 마감은 사용자 결정 Q4(완료한 날 이후 첫 회차 하나). 회차 수(COUNT)는 묶음의 첫 마감부터 센다.
   * 시작일이 있으면 마감과의 간격을 그대로 옮긴다. 제목·설명·우선순위·프로젝트·태그·규칙을 이어받는다.
   * @param {any} task 완료하는 행(고친 값을 합친 것)
   * @param {string} seriesId
   * @param {string} completedOn 완료한 날(로컬)
   */
  const nextTodoRow = (task, seriesId, completedOn) => {
    const first = db
      .prepare('SELECT min(due_date) AS d FROM tasks WHERE series_id = ? OR id = ?')
      .get(seriesId, seriesId).d;
    const dueDate = nextTodoOccurrence(
      { rrule: task.rrule, seriesStart: first || task.dueDate, current: task.dueDate },
      completedOn,
    );
    if (!dueDate) return null;
    const startDate = task.startDate
      ? addDays(dueDate, -diffDays(task.dueDate, task.startDate))
      : null;
    return {
      id: newId(),
      title: task.title,
      description: task.description || null,
      status: 'todo',
      priority: task.priority,
      startDate,
      dueDate,
      projectId: task.projectId ?? null,
      rrule: task.rrule,
      seriesId,
      reminderMinutes: task.reminderMinutes ?? null,
      tagIds: task.tagIds || [],
    };
  };

  /**
   * 묶음에서 아직 손대지 않은 다음 회차(규칙을 가진 대기 행, 만든 뒤 고친 적 없음). 없으면 null.
   * @param {string} seriesId
   * @param {string} exceptId
   */
  const untouchedHead = (seriesId, exceptId) =>
    db
      .prepare(
        `SELECT id, rrule FROM tasks
         WHERE series_id = ? AND id <> ? AND deleted_at IS NULL AND rrule IS NOT NULL
           AND status = 'todo' AND created_at = updated_at AND start_at IS NULL`,
      )
      .get(seriesId, exceptId) ?? null;

  /** 반복 원본과 딸린 바꾼 회차·뺀 회차(살아 있는 것) */
  const recurrenceData = (masterId) => {
    const master = repo.get(masterId);
    if (!master.rrule || master.recurrenceParentId) {
      throw new ValidationError({ id: '반복 일정이 아닙니다.' });
    }
    const overrides = withTags(
      db
        .prepare(
          `${SELECT_TASK} WHERE t.recurrence_parent_id = ? AND t.deleted_at IS NULL ORDER BY t.recurrence_id`,
        )
        .all(masterId)
        .map(toTask),
    );
    const exceptions = db
      .prepare(
        `SELECT id, task_id AS taskId, recurrence_id AS recurrenceId FROM task_recurrence_exceptions
         WHERE task_id = ? AND deleted_at IS NULL ORDER BY recurrence_id`,
      )
      .all(masterId);
    return { master, overrides, exceptions };
  };

  /**
   * 회차 계획(recurrence.js)을 한 트랜잭션으로 적용한다. 만들거나 고친 일정 행은 모양을 다시 검사한다.
   * @param {import('../../../shared/recurrence.js').Plan} plan
   * @param {string} ts
   */
  const applyPlan = (plan, ts) => {
    for (const row of plan.tasks.create) assertTaskShape(row);
    db.transaction(() => {
      for (const row of plan.tasks.create) insertTask(row, ts);
      for (const { id, changes } of plan.tasks.update) {
        const before = toTask(getRow(id));
        assertTaskShape({ ...before, ...changes });
        updateTask(id, changes, ts, before.status);
      }
      for (const id of plan.tasks.remove) softDelete('tasks', id, ts);
      for (const x of plan.exceptions.create) {
        db.prepare(
          `INSERT INTO task_recurrence_exceptions (id, task_id, recurrence_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(x.id, x.taskId, x.recurrenceId, ts, ts);
      }
      for (const id of plan.exceptions.remove) softDelete('task_recurrence_exceptions', id, ts);
    })();
  };

  /**
   * 회차 고치기·지우기 입력 검사(원래 회차 시작, 범위).
   * @param {unknown} recurrenceId
   * @param {unknown} scope
   */
  const assertOccurrenceArgs = (recurrenceId, scope) => {
    if (!OCCURRENCE_SCOPES.includes(/** @type {string} */ (scope))) {
      throw new ValidationError({ scope: '고칠 범위가 올바르지 않습니다.' });
    }
    if (!isValidDateTime(recurrenceId) && !isValidDateString(recurrenceId)) {
      throw new ValidationError({ recurrenceId: '회차가 올바르지 않습니다.' });
    }
  };

  /** 회차 계획 함수의 오류(없는 회차 등)를 입력 오류로 바꾼다. */
  const planOrReject = (make) => {
    try {
      return make();
    } catch (err) {
      if (err instanceof ValidationError) throw err;
      throw new ValidationError({ recurrenceId: err.message });
    }
  };

  const repo = {
    /**
     * 살아 있는 일정 목록. 완료 일정은 includeDone이거나 상태 조건이 완료일 때만 포함한다(확정 9절 6번).
     * @param {unknown} options
     */
    list(options) {
      const o = normalizeListOptions(options);
      const where = ['t.deleted_at IS NULL', NOT_OVERRIDE];
      const params = [];
      if (o.status) {
        where.push('t.status = ?');
        params.push(o.status);
      } else if (!o.includeDone && o.today) {
        // 오늘(로컬) 완료한 일정은 체크해도 목록에 남긴다(검토 수정 1-1).
        where.push("(t.status <> 'done' OR t.completed_at >= ?)");
        params.push(localDayStartIso(o.today));
      } else if (!o.includeDone) {
        where.push("t.status <> 'done'");
      }
      if (o.priority) {
        where.push('t.priority = ?');
        params.push(o.priority);
      }
      if (o.query) {
        where.push("t.title LIKE ? ESCAPE '\\'");
        params.push(`%${escapeLike(o.query)}%`);
      }
      if (o.projectId) {
        where.push('t.project_id = ?');
        params.push(o.projectId);
      }
      if (o.tagId) {
        where.push(
          'EXISTS (SELECT 1 FROM task_tags tt WHERE tt.task_id = t.id AND tt.tag_id = ? AND tt.deleted_at IS NULL)',
        );
        params.push(o.tagId);
      }
      const order = ORDER_BY[o.sort]
        .split(', ')
        .map((part) => (part.startsWith('sort_date') ? part : `t.${part}`))
        .join(', ');
      const rows = db
        .prepare(`${SELECT_TASK} WHERE ${where.join(' AND ')} ORDER BY ${order}`)
        .all(...params);
      let tasks = rows.map(toTask);
      // 끝난 시간 일정은 기본으로 뺀다(Q10). 오늘 날짜를 알 때만 가린다
      if (o.today && !o.includePast) tasks = tasks.filter((t) => !isEventOver(t, o.today));
      return withTags(tasks);
    },

    /** 살아 있는 일정 하나 */
    get(id) {
      return withTags([toTask(getLive(id))])[0];
    },

    /**
     * 일정을 만든다.
     * @param {unknown} input
     */
    create(input) {
      const v = normalizeTaskInput(input);
      const task = { status: 'todo', priority: 2, ...v };
      assertTaskShape(task);
      assertCategoryRefs(task);
      const id = newId();
      const ts = now();
      // 반복 원본은 자기 id를 반복 묶음 id로 쓴다
      if (task.rrule) task.seriesId = id;
      db.transaction(() => insertTask({ ...task, id }, ts))();
      return repo.get(id);
    },

    /**
     * 일정을 고친다. 완료로 바꾸면 completed_at을 기록하고, 완료를 풀면 비운다.
     * @param {string} id
     * @param {unknown} patch
     */
    update(id, patch) {
      // 태그까지 읽는다(반복 할 일의 다음 회차가 태그를 이어받는다)
      const before = withTags([toTask(getLive(id))])[0];
      const v = normalizeTaskInput(patch, { partial: true });
      if (before.recurrenceParentId && v.rrule) {
        throw new ValidationError({
          rrule: '반복 일정의 한 회차에는 반복을 따로 정할 수 없습니다.',
        });
      }
      const merged = { ...before, ...v };
      assertTaskShape(merged);
      assertCategoryRefs(v, before.projectId);
      const ts = now();
      const changes = { ...v };
      if (v.rrule && !before.seriesId) changes.seriesId = id;
      // 반복 원본의 시각·규칙이 바뀌면 원래 회차를 가리키던 바꾼 회차·뺀 회차는 맞지 않으므로 지운다
      const timing = ['rrule', 'startAt', 'dueDate', 'allDay'];
      const reshaped =
        Boolean(before.rrule) &&
        timing.some((k) => k in v && (v[k] ?? null) !== (before[k] ?? null));

      // 반복 할 일 일정(D5): 완료하면 이 행은 지난 회차로 남기고(규칙을 뗀다) 다음 회차 행을 만든다
      const completing =
        merged.status === 'done' && before.status !== 'done' && !merged.startAt && merged.rrule;
      // 완료를 풀면, 그때 만든 다음 회차가 손대지 않은 채 남아 있을 때만 거두고 규칙을 이 행으로 되돌린다
      const reopening = before.status === 'done' && merged.status !== 'done' && !merged.startAt;
      let next = null;
      if (completing) {
        changes.rrule = null;
        changes.seriesId = before.seriesId || id;
        next = nextTodoRow(merged, changes.seriesId, localDateOf(ts));
      }
      let reclaimed = null;
      if (reopening && before.seriesId && !before.rrule && !v.rrule) {
        reclaimed = untouchedHead(before.seriesId, id);
        if (reclaimed) changes.rrule = reclaimed.rrule;
      }

      db.transaction(() => {
        updateTask(id, changes, ts, before.status);
        if (reshaped && !completing) dropRecurrenceDetails(id, ts);
        if (next) insertTask(next, ts);
        if (reclaimed) softDelete('tasks', reclaimed.id, ts);
      })();
      const saved = repo.get(id);
      return next ? { ...saved, nextOccurrence: { id: next.id, dueDate: next.dueDate } } : saved;
    },

    /** 휴지통으로 옮긴다(지운 표시만). */
    remove(id) {
      const row = getLive(id);
      if (row.recurrence_parent_id) {
        throw new ValidationError({
          id: '반복 일정의 한 회차는 회차 지우기(이번만·이후 모두·모두)로 지웁니다.',
        });
      }
      const ts = now();
      // 원본을 지우면 바꾼 회차도 같은 시각으로 지운 표시를 한다(되살릴 때 같이 돌아온다)
      db.transaction(() => {
        db.prepare('UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?').run(ts, ts, id);
        db.prepare(
          'UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE recurrence_parent_id = ? AND deleted_at IS NULL',
        ).run(ts, ts, id);
      })();
      return { id, deletedAt: ts };
    },

    /** 휴지통에서 되살린다. 다른 칸은 지우기 전 그대로다. */
    restore(id) {
      const row = getRow(assertId(id));
      if (!row) throw new NotFoundError('일정을 찾을 수 없습니다.');
      if (!row.deleted_at) throw new ValidationError({ id: '휴지통에 있는 일정이 아닙니다.' });
      if (row.recurrence_parent_id) {
        throw new ValidationError({ id: '반복 일정의 한 회차는 원본과 함께 되살립니다.' });
      }
      const ts = now();
      db.transaction(() => {
        db.prepare('UPDATE tasks SET deleted_at = NULL, updated_at = ? WHERE id = ?').run(ts, id);
        // 원본과 같이 지운 바꾼 회차만 같이 되살린다(따로 지운 회차는 그대로)
        db.prepare(
          'UPDATE tasks SET deleted_at = NULL, updated_at = ? WHERE recurrence_parent_id = ? AND deleted_at = ?',
        ).run(ts, id, row.deleted_at);
      })();
      return repo.get(id);
    },

    /**
     * 휴지통에 있는 일정을 영구 삭제한다(검토 수정 6). 태그 연결도 함께 지운다.
     * 휴지통에 없는 일정(살아 있거나 없는 id)가 하나라도 섞이면 아무것도 지우지 않는다.
     * @param {unknown} ids
     */
    purge(ids) {
      if (!Array.isArray(ids) || !ids.length || ids.length > 1000) {
        throw new ValidationError({ ids: '영구 삭제할 일정을 골라 주세요.' });
      }
      const unique = [...new Set(ids.map(assertId))];
      const marks = unique.map(() => '?').join(',');
      const inTrash = db
        .prepare(
          `SELECT count(*) AS n FROM tasks WHERE deleted_at IS NOT NULL AND id IN (${marks})`,
        )
        .get(...unique).n;
      if (inTrash !== unique.length) {
        throw new ValidationError({ ids: '휴지통에 있는 일정만 영구 삭제할 수 있습니다.' });
      }
      // 원본의 바꾼 회차(지운 표시와 상관없이)와 뺀 회차도 함께 지운다
      const children = db
        .prepare(`SELECT id FROM tasks WHERE recurrence_parent_id IN (${marks})`)
        .all(...unique)
        .map((r) => r.id);
      const all = [...unique, ...children];
      const allMarks = all.map(() => '?').join(',');
      db.transaction(() => {
        db.prepare(`DELETE FROM task_recurrence_exceptions WHERE task_id IN (${marks})`).run(
          ...unique,
        );
        db.prepare(`DELETE FROM task_tags WHERE task_id IN (${allMarks})`).run(...all);
        db.prepare(`DELETE FROM reminder_log WHERE task_id IN (${allMarks})`).run(...all);
        db.prepare(`DELETE FROM tasks WHERE id IN (${allMarks})`).run(...all);
      })();
      return { purged: unique.length };
    },

    /**
     * 캘린더 날짜별 건수(검토 수정 3, v0.2 표시 규칙 프로토타입 prototypes/v02-calendar-labels/).
     * - 예정 = 시작일이 그날인 미완료 할 일 일정. 마감일도 같은 날이면 예정에서 빼고 마감에만 센다
     * - 마감 = 마감일이 그날인 미완료 일정
     * - 완료 = 완료한 일정을 마감일에 센다(실제로 완료한 날과 상관없다, 사용자 요청).
     *   마감일이 없으면 완료한 날(로컬)에 센다(관리자 기본값)
     * 지운 일정은 세지 않는다. 시간 일정은 시작일·마감일이 없고 완료하지 않아 세지 않는다.
     * @param {string} from 'YYYY-MM-DD' (포함)
     * @param {string} to 'YYYY-MM-DD' (포함)
     * @returns {Record<string, { planned: number, due: number, done: number }>}
     */
    calendar(from, to) {
      const days = {};
      const at = (d) => (days[d] ??= { planned: 0, due: 0, done: 0 });
      const count = (sql, ...args) => db.prepare(sql).all(...args);
      const live = `deleted_at IS NULL`;
      for (const r of count(
        `SELECT start_date AS d, count(*) AS n FROM tasks
         WHERE ${live} AND status <> 'done' AND start_date BETWEEN ? AND ?
         AND (due_date IS NULL OR due_date <> start_date)
         GROUP BY start_date`,
        from,
        to,
      ))
        at(r.d).planned = r.n;
      for (const r of count(
        `SELECT due_date AS d, count(*) AS n FROM tasks
         WHERE ${live} AND status <> 'done' AND due_date BETWEEN ? AND ?
         GROUP BY due_date`,
        from,
        to,
      ))
        at(r.d).due = r.n;
      for (const r of count(
        `SELECT due_date AS d, count(*) AS n FROM tasks
         WHERE ${live} AND status = 'done' AND due_date BETWEEN ? AND ?
         GROUP BY due_date`,
        from,
        to,
      ))
        at(r.d).done += r.n;
      for (const r of count(
        `SELECT completed_at FROM tasks
         WHERE ${live} AND status = 'done' AND due_date IS NULL
         AND completed_at >= ? AND completed_at < ?`,
        localDayStartIso(from),
        localDayStartIso(addDays(to, 1)),
      ))
        at(localDateOf(r.completed_at)).done += 1;
      return days;
    },

    /**
     * 캘린더에서 고른 날의 예정·마감 일정(미완료, 우선순위 순)과 완료 일정(완료 시각 순).
     * 묶음 규칙은 calendar()와 같다.
     * @param {string} date 'YYYY-MM-DD'
     */
    day(date) {
      const open = `t.deleted_at IS NULL AND t.status <> 'done'`;
      const byPriority = `ORDER BY t.priority ASC, t.created_at ASC`;
      const planned = db
        .prepare(
          `${SELECT_TASK} WHERE ${open} AND t.start_date = ?
           AND (t.due_date IS NULL OR t.due_date <> t.start_date) ${byPriority}`,
        )
        .all(date);
      const due = db
        .prepare(`${SELECT_TASK} WHERE ${open} AND t.due_date = ? ${byPriority}`)
        .all(date);
      // 완료: 마감일이 그날이거나, 마감일 없이 그날(로컬) 완료한 일정
      const done = db
        .prepare(
          `${SELECT_TASK} WHERE t.deleted_at IS NULL AND t.status = 'done'
           AND (t.due_date = ? OR (t.due_date IS NULL AND t.completed_at >= ? AND t.completed_at < ?))
           ORDER BY t.completed_at ASC`,
        )
        .all(date, localDayStartIso(date), localDayStartIso(addDays(date, 1)));
      return {
        planned: withTags(planned.map(toTask)),
        due: withTags(due.map(toTask)),
        done: withTags(done.map(toTask)),
      };
    },

    /** 휴지통 목록(지운 시각 최신순) */
    listDeleted() {
      const rows = db
        .prepare(
          `${SELECT_TASK} WHERE t.deleted_at IS NOT NULL AND ${NOT_OVERRIDE} ORDER BY t.deleted_at DESC`,
        )
        .all();
      return withTags(rows.map(toTask));
    },

    /**
     * 메뉴에 보여 줄 건수.
     * @param {string} today 'YYYY-MM-DD'
     */
    counts(today) {
      // 열린 일정(완료 아님). 끝난 시간 일정은 세지 않는다(Q10)
      const openRows = db
        .prepare(
          `SELECT t.id, t.project_id, t.start_at, t.end_at, t.all_day, t.rrule FROM tasks t
           WHERE t.deleted_at IS NULL AND t.status <> 'done' AND ${NOT_OVERRIDE}`,
        )
        .all()
        .filter(
          (r) =>
            !isEventOver(
              { startAt: r.start_at, endAt: r.end_at, allDay: r.all_day === 1, rrule: r.rrule },
              today,
            ),
        );
      const open = openRows.length;
      const openIds = new Set(openRows.map((r) => r.id));
      const overdue = db
        .prepare(
          "SELECT count(*) AS n FROM tasks WHERE deleted_at IS NULL AND status <> 'done' AND due_date < ?",
        )
        .get(today).n;
      const trash = db
        .prepare(
          `SELECT count(*) AS n FROM tasks t WHERE t.deleted_at IS NOT NULL AND ${NOT_OVERRIDE}`,
        )
        .get().n;
      const byProject = {};
      for (const r of openRows) {
        if (r.project_id) byProject[r.project_id] = (byProject[r.project_id] ?? 0) + 1;
      }
      const byTag = {};
      for (const r of db
        .prepare(
          `SELECT tt.task_id, tt.tag_id FROM task_tags tt
           JOIN tasks t ON t.id = tt.task_id
           WHERE tt.deleted_at IS NULL AND t.deleted_at IS NULL AND t.status <> 'done'
             AND ${NOT_OVERRIDE}`,
        )
        .all()) {
        if (openIds.has(r.task_id)) byTag[r.tag_id] = (byTag[r.tag_id] ?? 0) + 1;
      }
      // 오늘 시간 일정 회차 수(Q8: "오늘" 건수에 넣는다)
      const todayEvents = repo.occurrences(today, today).length;
      return { open, overdue, trash, byProject, byTag, todayEvents };
    },

    /**
     * "오늘" 화면 칸 목록(밀린 일, 오늘 할 일, 다가오는 마감).
     * @param {string} today 'YYYY-MM-DD'
     */
    today(today) {
      return buildTodaySections(
        repo.listOpen(),
        today,
        repo.listDoneSince(localDayStartIso(today)),
      );
    },

    /**
     * 주어진 시각 이후 완료한 살아 있는 일정(완료 시각 순)
     * @param {string} sinceIso
     */
    listDoneSince(sinceIso) {
      const rows = db
        .prepare(
          `${SELECT_TASK} WHERE t.deleted_at IS NULL AND t.status = 'done' AND t.completed_at >= ?
           ORDER BY t.completed_at ASC`,
        )
        .all(sinceIso);
      return withTags(rows.map(toTask));
    },

    /** 오늘 화면용: 살아 있고 완료되지 않은 일정 전부 */
    listOpen() {
      const rows = db
        .prepare(
          `${SELECT_TASK} WHERE t.deleted_at IS NULL AND t.status <> 'done' AND ${NOT_OVERRIDE}`,
        )
        .all();
      return withTags(rows.map(toTask));
    },

    /**
     * 시간 일정의 회차를 날짜 범위 [from, to](둘 다 포함)에서 펼쳐 시작 순서로 돌려준다.
     * 반복 원본은 회차마다, 바꾼 회차는 바뀐 내용으로, 뺀 회차는 빼고 나온다.
     * 각 회차: 일정 값(source) + taskId(원본 id) + recurrenceId(원래 회차, 반복 아니면 null) + 회차 시각.
     * @param {string} from 'YYYY-MM-DD'
     * @param {string} to 'YYYY-MM-DD'
     */
    occurrences(from, to) {
      const end = `${addDays(to, 1)}T00:00`;
      // 반복 없는 일정은 범위와 겹칠 수 있는 것만, 반복 원본은 범위 끝 전에 시작한 것 모두
      const rows = db
        .prepare(
          `${SELECT_TASK} WHERE t.deleted_at IS NULL AND t.start_at IS NOT NULL AND ${NOT_OVERRIDE}
           AND t.start_at < ?
           AND (t.rrule IS NOT NULL OR coalesce(t.end_at, t.start_at) >= ?)`,
        )
        .all(end, addDays(from, -1));
      const masters = withTags(rows.map(toTask));
      const masterIds = masters.filter((m) => m.rrule).map((m) => m.id);
      let overrides = [];
      let exceptions = [];
      if (masterIds.length) {
        const marks = masterIds.map(() => '?').join(',');
        overrides = withTags(
          db
            .prepare(
              `${SELECT_TASK} WHERE t.deleted_at IS NULL AND t.recurrence_parent_id IN (${marks})`,
            )
            .all(...masterIds)
            .map(toTask),
        );
        exceptions = db
          .prepare(
            `SELECT task_id AS taskId, recurrence_id AS recurrenceId FROM task_recurrence_exceptions
             WHERE deleted_at IS NULL AND task_id IN (${marks})`,
          )
          .all(...masterIds);
      }
      return occurrencesBetween({ events: [...masters, ...overrides], exceptions }, from, to).map(
        (o) => ({
          ...o.source,
          taskId: o.taskId,
          recurrenceId: o.recurrenceId,
          startAt: o.startAt,
          endAt: o.endAt,
          allDay: o.allDay,
          overridden: o.overridden,
          rrule: o.overridden ? null : (o.source.rrule ?? null),
        }),
      );
    },

    /**
     * 반복 일정의 회차를 고친다.
     * - this: 그 회차만(바꾼 회차 행). 반복 규칙은 바꿀 수 없다
     * - following: 그 회차부터 뒤를 모두(원본을 나눠 같은 묶음의 새 원본)
     * - all: 원본 전체(update와 같다. 시각·규칙이 바뀌면 바꾼 회차·뺀 회차는 지운다)
     * @param {string} id 원본 id
     * @param {string} recurrenceId 원래 회차 시작
     * @param {'this' | 'following' | 'all'} scope
     * @param {unknown} patch
     * @returns {{ taskId: string }} 고친 뒤 그 회차를 가진 원본(또는 바꾼 회차) id
     */
    editOccurrence(id, recurrenceId, scope, patch) {
      assertOccurrenceArgs(recurrenceId, scope);
      if (scope === 'all') {
        recurrenceData(id);
        return { taskId: repo.update(id, patch).id };
      }
      const v = normalizeTaskInput(patch, { partial: true });
      const data = recurrenceData(id);
      assertCategoryRefs(v, data.master.projectId);
      if (scope === 'this' && 'rrule' in v) {
        throw new ValidationError({
          rrule: '이 회차만 고칠 때는 반복을 바꿀 수 없습니다. "이후 모두"를 고르세요.',
        });
      }
      const plan = planOrReject(() =>
        scope === 'this'
          ? planEditThis(data, recurrenceId, v, { newId })
          : planEditFollowing(data, recurrenceId, v, { newId }),
      );
      applyPlan(plan, now());
      const created = plan.tasks.create[0];
      const updated = plan.tasks.update.find((u) => u.id !== id);
      return { taskId: created?.id ?? updated?.id ?? id };
    },

    /**
     * 반복 일정의 회차를 지운다(지운 표시만).
     * - this: 그 회차만 뺀다 / following: 그 회차부터 뒤를 모두 뺀다 / all: 원본째 휴지통으로
     * @param {string} id 원본 id
     * @param {string} recurrenceId
     * @param {'this' | 'following' | 'all'} scope
     */
    removeOccurrence(id, recurrenceId, scope) {
      assertOccurrenceArgs(recurrenceId, scope);
      if (scope === 'all') {
        recurrenceData(id);
        return repo.remove(id);
      }
      const data = recurrenceData(id);
      const plan = planOrReject(() => planRemove(data, recurrenceId, scope, { newId }));
      // 첫 회차부터 "이후 모두"는 원본째 휴지통으로 보낸다(휴지통에서 되살릴 수 있게)
      if (plan.tasks.remove.includes(id)) return repo.remove(id);
      applyPlan(plan, now());
      return { id, recurrenceId, scope };
    },
  };
  return repo;
}
