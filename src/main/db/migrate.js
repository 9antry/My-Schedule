// 스키마 마이그레이션 적용. 적용 전에 기존 데이터를 자동으로 백업한다(P9).
import { fileTimestamp, snapshotDatabase, uniqueFilePath } from './snapshot.js';

/** DB가 앱보다 새 버전 스키마일 때 나는 오류. 이 경우 DB를 건드리지 않는다. */
export class DbTooNewError extends Error {
  /**
   * @param {number} dbVersion
   * @param {number} appVersion
   */
  constructor(dbVersion, appVersion) {
    super(
      `데이터 버전(${dbVersion})이 이 앱이 아는 버전(${appVersion})보다 새롭습니다. ` +
        '더 새 버전의 My-Schedule을 설치해 주세요.',
    );
    this.name = 'DbTooNewError';
    this.dbVersion = dbVersion;
    this.appVersion = appVersion;
  }
}

/**
 * 현재 스키마 버전(`PRAGMA user_version`)을 읽는다.
 * @param {import('better-sqlite3').Database} db
 * @returns {number}
 */
export function getSchemaVersion(db) {
  return db.pragma('user_version', { simple: true });
}

/**
 * 사용자 테이블이 하나라도 있는지 본다. 없으면 새로 만든 빈 DB다.
 * @param {import('better-sqlite3').Database} db
 * @returns {boolean}
 */
export function hasUserTables(db) {
  const row = db
    .prepare(
      "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    )
    .get();
  return row.n > 0;
}

/**
 * 밀린 마이그레이션을 적용한다.
 * - DB 버전이 앱보다 높으면 `DbTooNewError`를 던지고 아무것도 바꾸지 않는다.
 * - 기존 데이터가 있으면 적용 전에 `pre-migration-v<이전>-to-v<새>-<시각>.db` 백업을 만든다.
 * - 밀린 파일 전부를 한 트랜잭션으로 적용한다. 하나라도 실패하면 모두 되돌린다.
 * @param {import('better-sqlite3').Database} db
 * @param {{ migrations: import('./migrations.js').Migration[], backupDir: string, now?: () => Date }} options
 * @returns {Promise<{ from: number, to: number, backupFile: string | null }>}
 */
export async function migrate(db, { migrations, backupDir, now = () => new Date() }) {
  const latest = migrations.length;
  const from = getSchemaVersion(db);
  if (from > latest) throw new DbTooNewError(from, latest);
  if (from === latest) return { from, to: from, backupFile: null };

  let backupFile = null;
  if (hasUserTables(db)) {
    const name = `pre-migration-v${from}-to-v${latest}-${fileTimestamp(now())}`;
    backupFile = await snapshotDatabase(db, uniqueFilePath(backupDir, name, '.db'));
  }

  const pending = migrations.slice(from);
  const applyAll = db.transaction(() => {
    for (const m of pending) {
      db.exec(m.sql);
      db.pragma(`user_version = ${m.version}`);
    }
  });
  applyAll();
  return { from, to: latest, backupFile };
}
