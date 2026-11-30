// 프로젝트·태그 저장소.
// - 프로젝트 지우기는 영구 삭제다(검토 수정 5, 사용자 승인으로 P9 "지운 표시만"의 예외).
//   안의 일정(휴지통 일정 포함)는 남기고 project_id를 비워 "프로젝트 없음"이 된다.
// - 태그·섹션 지우기는 지운 표시만 한다. 섹션을 지우면 안의 프로젝트는 섹션 없음으로 옮긴다.
// - 프로젝트는 섹션(폴더)에 넣고 끌어서 순서를 바꿀 수 있다(검토 수정 2).
// - 태그를 지우면 그 태그의 일정 연결도 같은 트랜잭션에서 지운 표시한다.
import { randomUUID } from 'node:crypto';
import { PROJECT_COLORS } from '../../../shared/constants.js';
import { NotFoundError, ValidationError } from '../../../shared/ipc-result.js';
import { assertId, normalizeCategoryInput } from '../../../shared/validation.js';

/**
 * 프로젝트·태그 공통 저장소를 만든다.
 * @param {import('better-sqlite3').Database} db
 * @param {{ table: 'projects' | 'tags' | 'project_sections', label: string, particles?: { obj: string, subj: string }, orderBy: string, onCreate?: (row: object) => object, onRemove?: (id: string, ts: string) => void, now: () => string, newId: () => string }} options
 */
function createNamedRepository(
  db,
  { table, label, particles = { obj: '를', subj: '가' }, orderBy, onCreate, onRemove, now, newId },
) {
  const toItem = (row) => ({
    id: row.id,
    name: row.name,
    color: row.color ?? null,
    ...(table === 'projects' ? { sectionId: row.section_id ?? null } : {}),
    sortOrder: row.sort_order ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });

  const getLive = (id) => {
    const row = db
      .prepare(`SELECT * FROM ${table} WHERE id = ? AND deleted_at IS NULL`)
      .get(assertId(id));
    if (!row) {
      throw new NotFoundError(
        `${label}${particles.obj} 찾을 수 없습니다. 이미 지웠을 수 있습니다.`,
      );
    }
    return row;
  };

  /** 살아 있는 것 중 같은 이름이 있으면 거부한다. */
  const assertUniqueName = (name, exceptId = null) => {
    const dup = db
      .prepare(`SELECT id FROM ${table} WHERE name = ? AND deleted_at IS NULL AND id IS NOT ?`)
      .get(name, exceptId);
    if (dup) {
      throw new ValidationError({ name: `같은 이름의 ${label}${particles.subj} 이미 있습니다.` });
    }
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
      // 색은 지금까지 남은 프로젝트 수(지운 표시 포함)로 차례로 정하고, 새 프로젝트는 맨 뒤(섹션 없음)에 둔다.
      const n = db.prepare('SELECT count(*) AS n FROM projects').get().n;
      const last = db.prepare('SELECT max(sort_order) AS m FROM projects').get().m;
      return { color: PROJECT_COLORS[n % PROJECT_COLORS.length], sort_order: (last ?? -1) + 1 };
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
     * 프로젝트 안 일정 수(휴지통 일정 제외). 지우기 확인 창에 쓴다.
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
     * 프로젝트를 섹션으로 옮기고 순서를 정한다(끌어서 옮기기).
     * @param {string} id
     * @param {unknown} target { sectionId: 섹션 id 또는 null(섹션 없음), beforeId: 이 프로젝트 앞에(없으면 끝에) }
     */
    move(id, target) {
      assertLive(id);
      if (!target || typeof target !== 'object') {
        throw new ValidationError({ sectionId: '옮길 위치가 올바르지 않습니다.' });
      }
      const sectionId = target.sectionId ?? null;
      const beforeId = target.beforeId ?? null;
      if (sectionId !== null) {
        const s = db
          .prepare('SELECT id FROM project_sections WHERE id = ? AND deleted_at IS NULL')
          .get(assertId(sectionId));
        if (!s) throw new ValidationError({ sectionId: '섹션을 찾을 수 없습니다.' });
      }
      const siblings = db
        .prepare(
          `SELECT id FROM projects WHERE deleted_at IS NULL AND section_id IS ? AND id <> ?
           ORDER BY sort_order ASC, created_at ASC`,
        )
        .all(sectionId, id)
        .map((r) => r.id);
      let index = siblings.length;
      if (beforeId !== null) {
        index = siblings.indexOf(assertId(beforeId));
        if (index < 0) throw new ValidationError({ beforeId: '옮길 위치가 올바르지 않습니다.' });
      }
      siblings.splice(index, 0, id);
      const ts = now();
      db.transaction(() => {
        const update = db.prepare(
          'UPDATE projects SET section_id = ?, sort_order = ?, updated_at = ? WHERE id = ?',
        );
        siblings.forEach((pid, i) => update.run(sectionId, i, ts, pid));
      })();
      return base.list().find((p) => p.id === id);
    },

    /**
     * 프로젝트를 영구 삭제한다. 안의 일정은 남기고 project_id를 비운다(한 트랜잭션).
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

/**
 * 프로젝트 섹션(폴더) 저장소. 지우면 지운 표시만 하고, 안의 프로젝트는 섹션 없음으로 옮긴다.
 * @param {import('better-sqlite3').Database} db
 * @param {{ now?: () => string, newId?: () => string }} [options]
 */
export function createSectionRepository(
  db,
  { now = () => new Date().toISOString(), newId = randomUUID } = {},
) {
  return createNamedRepository(db, {
    table: 'project_sections',
    label: '섹션',
    particles: { obj: '을', subj: '이' },
    orderBy: 'sort_order ASC, created_at ASC',
    now,
    newId,
    onCreate: () => {
      const last = db.prepare('SELECT max(sort_order) AS m FROM project_sections').get().m;
      return { sort_order: (last ?? -1) + 1 };
    },
    onRemove: (id, ts) => {
      db.prepare('UPDATE projects SET section_id = NULL, updated_at = ? WHERE section_id = ?').run(
        ts,
        id,
      );
    },
  });
}
