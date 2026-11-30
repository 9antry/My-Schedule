// 앱 설정 저장소(app_settings). 값은 문자열로 저장한다.
import { randomUUID } from 'node:crypto';

/**
 * @param {import('better-sqlite3').Database} db
 * @param {{ now?: () => string, newId?: () => string }} [options]
 */
export function createSettingsRepository(
  db,
  { now = () => new Date().toISOString(), newId = randomUUID } = {},
) {
  return {
    /**
     * 설정 값 하나. 없거나 지운 표시면 null.
     * @param {string} key
     * @returns {string | null}
     */
    get(key) {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ? AND deleted_at IS NULL')
        .get(key);
      return row ? row.value : null;
    },

    /**
     * 설정 값을 저장한다(없으면 만들고, 있으면 바꾼다).
     * @param {string} key
     * @param {string | null} value
     */
    set(key, value) {
      const ts = now();
      db.prepare(
        `INSERT INTO app_settings (id, key, value, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value, updated_at = excluded.updated_at, deleted_at = NULL`,
      ).run(newId(), key, value, ts, ts);
    },
  };
}
