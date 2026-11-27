// 프로젝트·태그 저장소. 삭제는 지운 표시만 한다(P9).
// - 프로젝트를 지워도 업무의 project_id는 그대로 두고, 화면에는 "프로젝트 없음"으로 보인다(확정 9절 4번).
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
  return createNamedRepository(db, {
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
