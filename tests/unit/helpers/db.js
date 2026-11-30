// 검사용 DB: 임시 폴더에 실제 SQLite 파일을 만들고 최신 스키마를 적용한다.
import path from 'node:path';
import { afterEach } from 'vitest';
import { openDatabase } from '../../../src/main/db/connection.js';
import { migrate } from '../../../src/main/db/migrate.js';
import { MIGRATIONS } from '../../../src/main/db/migrations.js';
import { makeTempDir } from './temp-dir.js';

const opened = [];
afterEach(() => {
  while (opened.length) {
    const db = opened.pop();
    if (db.open) db.close();
  }
});

/**
 * @param {import('../../../src/main/db/migrations.js').Migration[]} [migrations] 옛 스키마 DB가 필요하면 앞부분만 준다
 * @returns {Promise<{ db: import('better-sqlite3').Database, dir: string, dbFile: string, backupDir: string }>}
 */
export async function makeTestDb(migrations = MIGRATIONS) {
  const dir = makeTempDir();
  const dbFile = path.join(dir, 'data', 'test.db');
  const backupDir = path.join(dir, 'backups');
  const db = openDatabase(dbFile);
  opened.push(db);
  await migrate(db, { migrations, backupDir });
  return { db, dir, dbFile, backupDir };
}

/**
 * 1초씩 늘어나는 가짜 시계. 생성 순서·수정 시각 검사에 쓴다.
 * @param {string} [start]
 * @returns {() => string}
 */
export function makeClock(start = '2026-11-28T00:00:00.000Z') {
  let t = Date.parse(start);
  return () => {
    const s = new Date(t).toISOString();
    t += 1000;
    return s;
  };
}

/**
 * 순서대로 id를 주는 가짜 id 생성기.
 * @param {string} [prefix]
 * @returns {() => string}
 */
export function makeIds(prefix = 'id') {
  let n = 0;
  return () => `${prefix}-${String(++n).padStart(3, '0')}`;
}
