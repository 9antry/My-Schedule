// 앱 시작 때 DB를 열고 마이그레이션을 적용한다.
import { openDatabase } from './connection.js';
import { migrate } from './migrate.js';
import { MIGRATIONS } from './migrations.js';

/**
 * DB를 열고 최신 스키마로 맞춘다. 실패하면 연결을 닫고 오류를 그대로 던진다.
 * @param {{ dbFile: string, backupDir: string }} paths
 * @returns {Promise<{ db: import('better-sqlite3').Database, migration: { from: number, to: number, backupFile: string | null } }>}
 */
export async function initDatabase({ dbFile, backupDir }) {
  const db = openDatabase(dbFile);
  try {
    const migration = await migrate(db, { migrations: MIGRATIONS, backupDir });
    return { db, migration };
  } catch (err) {
    db.close();
    throw err;
  }
}
