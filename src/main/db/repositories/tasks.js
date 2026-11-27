// 업무 저장소. 삭제는 deleted_at만 채우고(P9), 휴지통에서 되살린다(D4).
import { randomUUID } from 'node:crypto';
import { NotFoundError, ValidationError } from '../../../shared/ipc-result.js';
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
  SELECT t.*, p.name AS project_name
  FROM tasks t
  LEFT JOIN projects p ON p.id = t.project_id AND p.deleted_at IS NULL`;

/**
 * 업무 저장소를 만든다.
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

  /** 살아 있는 업무를 찾는다. 없거나 지운 업무면 NotFoundError. */
  const getLive = (id) => {
    const row = getRow(assertId(id));
    if (!row || row.deleted_at)
      throw new NotFoundError('업무를 찾을 수 없습니다. 이미 지웠을 수 있습니다.');
    return row;
  };

  const repo = {
    /**
     * 살아 있는 업무 목록. 완료 업무는 includeDone이거나 상태 조건이 완료일 때만 포함한다(확정 9절 6번).
     * @param {unknown} options
     */
    list(options) {
      const o = normalizeListOptions(options);
      const where = ['t.deleted_at IS NULL'];
      const params = [];
      if (o.status) {
        where.push('t.status = ?');
        params.push(o.status);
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

    /** 살아 있는 업무 하나 */
    get(id) {
      return withTags([toTask(getLive(id))])[0];
    },

    /**
     * 업무를 만든다.
     * @param {unknown} input
     */
    create(input) {
      const v = normalizeTaskInput(input);
      const task = { status: 'todo', priority: 2, ...v };
      assertDateOrder(task);
      const id = newId();
      const ts = now();
      const cols = Object.keys(task).filter((k) => COLUMNS[k]);
      const create = db.transaction(() => {
        db.prepare(
          `INSERT INTO tasks (id, ${cols.map((k) => COLUMNS[k]).join(', ')}, completed_at, created_at, updated_at)
           VALUES (?, ${cols.map(() => '?').join(', ')}, ?, ?, ?)`,
        ).run(id, ...cols.map((k) => task[k] ?? null), task.status === 'done' ? ts : null, ts, ts);
      });
      create();
      return repo.get(id);
    },

    /**
     * 업무를 고친다. 완료로 바꾸면 completed_at을 기록하고, 완료를 풀면 비운다.
     * @param {string} id
     * @param {unknown} patch
     */
    update(id, patch) {
      const before = toTask(getLive(id));
      const v = normalizeTaskInput(patch, { partial: true });
      const merged = { ...before, ...v };
      assertDateOrder(merged);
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
      if (!row) throw new NotFoundError('업무를 찾을 수 없습니다.');
      if (!row.deleted_at) throw new ValidationError({ id: '휴지통에 있는 업무가 아닙니다.' });
      db.prepare('UPDATE tasks SET deleted_at = NULL, updated_at = ? WHERE id = ?').run(now(), id);
      return repo.get(id);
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
      return { open, overdue, trash };
    },

    /** 오늘 화면용: 살아 있고 완료되지 않은 업무 전부 */
    listOpen() {
      const rows = db
        .prepare(`${SELECT_TASK} WHERE t.deleted_at IS NULL AND t.status <> 'done'`)
        .all();
      return withTags(rows.map(toTask));
    },
  };
  return repo;
}
