// 일정 저장소. 삭제는 deleted_at만 채우고(P9), 휴지통에서 되살린다(D4).
import { randomUUID } from 'node:crypto';
import { NotFoundError, ValidationError } from '../../../shared/ipc-result.js';
import { addDays, localDateOf, localDayStartIso } from '../../../shared/dates.js';
import { buildTodaySections } from '../../../shared/today.js';
import {
  assertDateOrder,
  assertId,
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
};

const ORDER_BY = {
  'due-asc': 'due_date IS NULL, due_date ASC, priority ASC, created_at ASC',
  'due-desc': 'due_date IS NULL, due_date DESC, priority ASC, created_at ASC',
  'priority-asc': 'priority ASC, due_date IS NULL, due_date ASC, created_at ASC',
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
  SELECT t.*, p.name AS project_name, p.color AS project_color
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

  const repo = {
    /**
     * 살아 있는 일정 목록. 완료 일정은 includeDone이거나 상태 조건이 완료일 때만 포함한다(확정 9절 6번).
     * @param {unknown} options
     */
    list(options) {
      const o = normalizeListOptions(options);
      const where = ['t.deleted_at IS NULL'];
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
        .map((part) => `t.${part}`)
        .join(', ');
      const rows = db
        .prepare(`${SELECT_TASK} WHERE ${where.join(' AND ')} ORDER BY ${order}`)
        .all(...params);
      return withTags(rows.map(toTask));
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
      assertDateOrder(task);
      assertCategoryRefs(task);
      const id = newId();
      const ts = now();
      const cols = Object.keys(task).filter((k) => COLUMNS[k]);
      const create = db.transaction(() => {
        db.prepare(
          `INSERT INTO tasks (id, ${cols.map((k) => COLUMNS[k]).join(', ')}, completed_at, created_at, updated_at)
           VALUES (?, ${cols.map(() => '?').join(', ')}, ?, ?, ?)`,
        ).run(id, ...cols.map((k) => task[k] ?? null), task.status === 'done' ? ts : null, ts, ts);
        if (task.tagIds) setTags(id, task.tagIds, ts);
      });
      create();
      return repo.get(id);
    },

    /**
     * 일정을 고친다. 완료로 바꾸면 completed_at을 기록하고, 완료를 풀면 비운다.
     * @param {string} id
     * @param {unknown} patch
     */
    update(id, patch) {
      const before = toTask(getLive(id));
      const v = normalizeTaskInput(patch, { partial: true });
      const merged = { ...before, ...v };
      assertDateOrder(merged);
      assertCategoryRefs(v, before.projectId);
      const ts = now();
      const sets = Object.keys(v)
        .filter((k) => COLUMNS[k])
        .map((k) => ({ col: COLUMNS[k], value: v[k] ?? null }));
      if (v.status && v.status !== before.status) {
        sets.push({ col: 'completed_at', value: v.status === 'done' ? ts : null });
      }
      sets.push({ col: 'updated_at', value: ts });
      const update = db.transaction(() => {
        db.prepare(
          `UPDATE tasks SET ${sets.map((s) => `${s.col} = ?`).join(', ')} WHERE id = ?`,
        ).run(...sets.map((s) => s.value), id);
        if (v.tagIds) setTags(id, v.tagIds, ts);
      });
      update();
      return repo.get(id);
    },

    /** 휴지통으로 옮긴다(지운 표시만). */
    remove(id) {
      getLive(id);
      const ts = now();
      db.prepare('UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?').run(ts, ts, id);
      return { id, deletedAt: ts };
    },

    /** 휴지통에서 되살린다. 다른 칸은 지우기 전 그대로다. */
    restore(id) {
      const row = getRow(assertId(id));
      if (!row) throw new NotFoundError('일정을 찾을 수 없습니다.');
      if (!row.deleted_at) throw new ValidationError({ id: '휴지통에 있는 일정이 아닙니다.' });
      db.prepare('UPDATE tasks SET deleted_at = NULL, updated_at = ? WHERE id = ?').run(now(), id);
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
      db.transaction(() => {
        db.prepare(`DELETE FROM task_tags WHERE task_id IN (${marks})`).run(...unique);
        db.prepare(`DELETE FROM tasks WHERE id IN (${marks})`).run(...unique);
      })();
      return { purged: unique.length };
    },

    /**
     * 캘린더 날짜별 건수(검토 수정 3). 예정 = 그날 마감인 미완료 일정, 종료 = 그날(로컬) 완료한 일정.
     * 지운 일정은 세지 않는다.
     * @param {string} from 'YYYY-MM-DD' (포함)
     * @param {string} to 'YYYY-MM-DD' (포함)
     * @returns {Record<string, { planned: number, done: number }>}
     */
    calendar(from, to) {
      const days = {};
      const at = (d) => (days[d] ??= { planned: 0, done: 0 });
      const planned = db
        .prepare(
          `SELECT due_date AS d, count(*) AS n FROM tasks
           WHERE deleted_at IS NULL AND status <> 'done' AND due_date BETWEEN ? AND ?
           GROUP BY due_date`,
        )
        .all(from, to);
      for (const r of planned) at(r.d).planned = r.n;
      const done = db
        .prepare(
          `SELECT completed_at FROM tasks
           WHERE deleted_at IS NULL AND status = 'done' AND completed_at >= ? AND completed_at < ?`,
        )
        .all(localDayStartIso(from), localDayStartIso(addDays(to, 1)));
      for (const r of done) at(localDateOf(r.completed_at)).done += 1;
      return days;
    },

    /**
     * 캘린더에서 고른 날의 예정 일정(우선순위 순)와 종료 일정(완료 시각 순).
     * @param {string} date 'YYYY-MM-DD'
     */
    day(date) {
      const planned = db
        .prepare(
          `${SELECT_TASK} WHERE t.deleted_at IS NULL AND t.status <> 'done' AND t.due_date = ?
           ORDER BY t.priority ASC, t.created_at ASC`,
        )
        .all(date);
      const done = db
        .prepare(
          `${SELECT_TASK} WHERE t.deleted_at IS NULL AND t.status = 'done'
           AND t.completed_at >= ? AND t.completed_at < ? ORDER BY t.completed_at ASC`,
        )
        .all(localDayStartIso(date), localDayStartIso(addDays(date, 1)));
      return { planned: withTags(planned.map(toTask)), done: withTags(done.map(toTask)) };
    },

    /** 휴지통 목록(지운 시각 최신순) */
    listDeleted() {
      const rows = db
        .prepare(`${SELECT_TASK} WHERE t.deleted_at IS NOT NULL ORDER BY t.deleted_at DESC`)
        .all();
      return withTags(rows.map(toTask));
    },

    /**
     * 메뉴에 보여 줄 건수.
     * @param {string} today 'YYYY-MM-DD'
     */
    counts(today) {
      const open = db
        .prepare("SELECT count(*) AS n FROM tasks WHERE deleted_at IS NULL AND status <> 'done'")
        .get().n;
      const overdue = db
        .prepare(
          "SELECT count(*) AS n FROM tasks WHERE deleted_at IS NULL AND status <> 'done' AND due_date < ?",
        )
        .get(today).n;
      const trash = db
        .prepare('SELECT count(*) AS n FROM tasks WHERE deleted_at IS NOT NULL')
        .get().n;
      const byProject = Object.fromEntries(
        db
          .prepare(
            `SELECT project_id AS id, count(*) AS n FROM tasks
             WHERE deleted_at IS NULL AND status <> 'done' AND project_id IS NOT NULL
             GROUP BY project_id`,
          )
          .all()
          .map((r) => [r.id, r.n]),
      );
      const byTag = Object.fromEntries(
        db
          .prepare(
            `SELECT tt.tag_id AS id, count(*) AS n FROM task_tags tt
             JOIN tasks t ON t.id = tt.task_id
             WHERE tt.deleted_at IS NULL AND t.deleted_at IS NULL AND t.status <> 'done'
             GROUP BY tt.tag_id`,
          )
          .all()
          .map((r) => [r.id, r.n]),
      );
      return { open, overdue, trash, byProject, byTag };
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
        .prepare(`${SELECT_TASK} WHERE t.deleted_at IS NULL AND t.status <> 'done'`)
        .all();
      return withTags(rows.map(toTask));
    },
  };
  return repo;
}
