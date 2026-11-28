// 프로젝트·태그 저장소.
// - 프로젝트 지우기는 영구 삭제다(검토 수정 5, 사용자 승인으로 P9 "지운 표시만"의 예외).
//   안의 업무(휴지통 업무 포함)는 남기고 project_id를 비워 "프로젝트 없음"이 된다.
// - 태그 지우기는 지운 표시만 한다.
// - 태그를 지우면 그 태그의 업무 연결도 같은 트랜잭션에서 지운 표시한다.
import { randomUUID } from 'node:crypto';
import { PROJECT_COLORS } from '../../../shared/constants.js';
import { NotFoundError, ValidationError } from '../../../shared/ipc-result.js';
import { assertId, normalizeCategoryInput } from '../../../shared/validation.js';

/**
 * 프로젝트·태그 공통 저장소를 만든다.
 * @param {import('better-sqlite3').Database} db
 * @param {{ table: 'projects' | 'tags', label: string, orderBy: string, onCreate?: (row: object) => object, onRemove?: (id: string, ts: string) => void, now: () => string, newId: () => string }} options
 */
function createNamedRepository(db, { table, label, orderBy, onCreate, onRemove, now, newId }) {
  const toItem = (row) => ({
    id: row.id,
    name: row.name,
    color: row.color ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });

  const getLive = (id) => {
    const row = db
      .prepare(`SELECT * FROM ${table} WHERE id = ? AND deleted_at IS NULL`)
      .get(assertId(id));
    if (!row) throw new NotFoundError(`${label}를 찾을 수 없습니다. 이미 지웠을 수 있습니다.`);
    return row;
  };

  /** 살아 있는 것 중 같은 이름이 있으면 거부한다. */
  const assertUniqueName = (name, exceptId = null) => {
    const dup = db
      .prepare(`SELECT id FROM ${table} WHERE name = ? AND deleted_at IS NULL AND id IS NOT ?`)
      .get(name, exceptId);
    if (dup) throw new ValidationError({ name: `같은 이름의 ${label}가 이미 있습니다.` });
  };

  return {
    list() {
      return db
        .prepare(`SELECT * FROM ${table} WHERE deleted_at IS NULL ORDER BY ${orderBy}`)
        .all()
        .map(toItem);
    },

    create(input) {
      const { name } = normalizeCategoryInput(input);
      assertUniqueName(name);
      const ts = now();
      const row = { id: newId(), name, created_at: ts, updated_at: ts, ...(onCreate?.() || {}) };
      const cols = Object.keys(row);
      db.prepare(
        `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
      ).run(...cols.map((c) => row[c]));
      return toItem(getLive(row.id));
    },

    update(id, patch) {
      getLive(id);
      const { name } = normalizeCategoryInput(patch, { partial: true });
      if (name !== undefined) assertUniqueName(name, id);
      const ts = now();
      if (name !== undefined) {
        db.prepare(`UPDATE ${table} SET name = ?, updated_at = ? WHERE id = ?`).run(name, ts, id);
      }
      return toItem(getLive(id));
    },

    remove(id) {
      getLive(id);
      const ts = now();
      db.transaction(() => {
        db.prepare(`UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(
          ts,
          ts,
          id,
        );
        onRemove?.(id, ts);
      })();
      return { id, deletedAt: ts };
    },
  };
}

/**
 * @param {import('better-sqlite3').Database} db
 * @param {{ now?: () => string, newId?: () => string }} [options]
 */
export function createProjectRepository(
  db,
  { now = () => new Date().toISOString(), newId = randomUUID } = {},
) {
  const base = createNamedRepository(db, {
    table: 'projects',
    label: '프로젝트',
    orderBy: 'sort_order ASC, created_at ASC',
    now,
    newId,
    onCreate: () => {
      // 색과 순서는 지금까지 만든 프로젝트 수(지운 것 포함)로 정한다.
      const n = db.prepare('SELECT count(*) AS n FROM projects').get().n;
      return { color: PROJECT_COLORS[n % PROJECT_COLORS.length], sort_order: n };
    },
  });

  const assertLive = (id) => {
    const row = db
      .prepare('SELECT id FROM projects WHERE id = ? AND deleted_at IS NULL')
      .get(assertId(id));
    if (!row) throw new NotFoundError('프로젝트를 찾을 수 없습니다. 이미 지웠을 수 있습니다.');
  };

  return {
    ...base,

    /**
     * 프로젝트 안 업무 수(휴지통 업무 제외). 지우기 확인 창에 쓴다.
     * @param {string} id
     */
    usage(id) {
      assertLive(id);
      return {
        taskCount: db
          .prepare('SELECT count(*) AS n FROM tasks WHERE project_id = ? AND deleted_at IS NULL')
          .get(id).n,
      };
    },

    /**
     * 프로젝트를 영구 삭제한다. 안의 업무는 남기고 project_id를 비운다(한 트랜잭션).
     * @param {string} id
     */
    remove(id) {
      assertLive(id);
      const ts = now();
      let detached = 0;
      db.transaction(() => {
        detached = db
          .prepare('UPDATE tasks SET project_id = NULL, updated_at = ? WHERE project_id = ?')
          .run(ts, id).changes;
        db.prepare('DELETE FROM projects WHERE id = ?').run(id);
      })();
      return { id, purged: true, detachedTasks: detached };
    },
  };
}

/**
 * @param {import('better-sqlite3').Database} db
 * @param {{ now?: () => string, newId?: () => string }} [options]
 */
export function createTagRepository(
  db,
  { now = () => new Date().toISOString(), newId = randomUUID } = {},
) {
  return createNamedRepository(db, {
    table: 'tags',
    label: '태그',
    orderBy: 'name ASC',
    now,
    newId,
    onRemove: (id, ts) => {
      db.prepare(
        'UPDATE task_tags SET deleted_at = ?, updated_at = ? WHERE tag_id = ? AND deleted_at IS NULL',
      ).run(ts, ts, id);
    },
  });
}
