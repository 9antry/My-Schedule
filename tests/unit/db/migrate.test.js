// 단계 1 검사: 마이그레이션 적용, 적용 전 백업, 실패 시 되돌림, 더 새 DB 거부.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../../src/main/db/connection.js';
import { DbTooNewError, getSchemaVersion, migrate } from '../../../src/main/db/migrate.js';
import { LATEST_SCHEMA_VERSION, MIGRATIONS } from '../../../src/main/db/migrations.js';
import { makeTempDir } from '../helpers/temp-dir.js';

const FIXED_NOW = () => new Date(2026, 10, 28, 9, 30, 15);

/** 검사용 가짜 마이그레이션 */
const m1 = {
  version: 1,
  name: 'notes',
  sql: `CREATE TABLE notes (id TEXT PRIMARY KEY, body TEXT NOT NULL, created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL, deleted_at TEXT);`,
};
const m2 = { version: 2, name: 'notes_pin', sql: 'ALTER TABLE notes ADD COLUMN pinned INTEGER;' };
const mBad = {
  version: 2,
  name: 'bad',
  sql: 'CREATE TABLE half_done (id TEXT PRIMARY KEY); THIS IS NOT SQL;',
};
const m3Bad = { ...mBad, version: 3 };

const opened = [];
afterEach(() => {
  while (opened.length) {
    const db = opened.pop();
    if (db.open) db.close();
  }
});

/** 임시 폴더에 DB를 열고 경로들을 돌려준다. */
function setup() {
  const dir = makeTempDir();
  const dbFile = path.join(dir, 'data', 'test.db');
  const backupDir = path.join(dir, 'backups');
  const db = openDatabase(dbFile);
  opened.push(db);
  return { dir, dbFile, backupDir, db };
}

/** 백업 폴더의 파일 이름 목록 */
function listBackups(backupDir) {
  return fs.existsSync(backupDir) ? fs.readdirSync(backupDir).sort() : [];
}

/** 백업 파일을 읽기 전용으로 연다. */
function openBackup(file) {
  const db = openDatabase(file, { readonly: true });
  opened.push(db);
  return db;
}

describe('migrate', () => {
  it('새 DB에는 모든 마이그레이션을 적용하고 백업은 만들지 않는다', async () => {
    const { db, backupDir } = setup();
    const result = await migrate(db, { migrations: [m1, m2], backupDir, now: FIXED_NOW });
    expect(result).toEqual({ from: 0, to: 2, backupFile: null });
    expect(getSchemaVersion(db)).toBe(2);
    expect(listBackups(backupDir)).toEqual([]);
  });

  it('이미 최신이면 아무것도 하지 않는다', async () => {
    const { db, backupDir } = setup();
    await migrate(db, { migrations: [m1], backupDir });
    const result = await migrate(db, { migrations: [m1], backupDir });
    expect(result).toEqual({ from: 1, to: 1, backupFile: null });
    expect(listBackups(backupDir)).toEqual([]);
  });

  it('기존 데이터가 있으면 적용 전에 백업하고, 백업 내용은 적용 전과 같다', async () => {
    const { db, backupDir } = setup();
    await migrate(db, { migrations: [m1], backupDir });
    db.prepare("INSERT INTO notes VALUES ('n1', '보존할 내용', 't', 't', NULL)").run();

    const result = await migrate(db, { migrations: [m1, m2], backupDir, now: FIXED_NOW });

    expect(result.from).toBe(1);
    expect(result.to).toBe(2);
    expect(path.basename(result.backupFile)).toBe('pre-migration-v1-to-v2-20261128-093015.db');
    expect(listBackups(backupDir)).toEqual(['pre-migration-v1-to-v2-20261128-093015.db']);

    const backup = openBackup(result.backupFile);
    expect(getSchemaVersion(backup)).toBe(1);
    expect(backup.prepare('SELECT id, body FROM notes').all()).toEqual([
      { id: 'n1', body: '보존할 내용' },
    ]);
    const cols = backup
      .prepare('PRAGMA table_info(notes)')
      .all()
      .map((c) => c.name);
    expect(cols).not.toContain('pinned');

    // 본 DB는 새 버전이 되고 데이터도 그대로다.
    expect(getSchemaVersion(db)).toBe(2);
    expect(db.prepare('SELECT body FROM notes').get()).toEqual({ body: '보존할 내용' });
  });

  it('같은 초에 백업이 겹치면 이름 뒤에 번호를 붙인다', async () => {
    const { db, backupDir } = setup();
    await migrate(db, { migrations: [m1], backupDir });
    fs.mkdirSync(backupDir, { recursive: true });
    fs.writeFileSync(path.join(backupDir, 'pre-migration-v1-to-v2-20261128-093015.db'), 'x');
    const result = await migrate(db, { migrations: [m1, m2], backupDir, now: FIXED_NOW });
    expect(path.basename(result.backupFile)).toBe('pre-migration-v1-to-v2-20261128-093015-2.db');
  });

  it('마이그레이션이 실패하면 DB는 그대로이고 백업은 남는다', async () => {
    const { db, backupDir } = setup();
    await migrate(db, { migrations: [m1], backupDir });
    db.prepare("INSERT INTO notes VALUES ('n1', '그대로', 't', 't', NULL)").run();

    await expect(migrate(db, { migrations: [m1, mBad], backupDir })).rejects.toThrow();

    expect(getSchemaVersion(db)).toBe(1);
    expect(db.prepare('SELECT body FROM notes').all()).toEqual([{ body: '그대로' }]);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
    expect(tables.map((t) => t.name)).not.toContain('half_done');
    expect(listBackups(backupDir)).toHaveLength(1);
  });

  it('여러 파일 중 뒤 파일이 실패하면 앞 파일까지 모두 되돌린다', async () => {
    const { db, backupDir } = setup();
    await migrate(db, { migrations: [m1], backupDir });
    db.prepare("INSERT INTO notes VALUES ('n1', 'x', 't', 't', NULL)").run();

    await expect(migrate(db, { migrations: [m1, m2, m3Bad], backupDir })).rejects.toThrow();

    expect(getSchemaVersion(db)).toBe(1);
    const cols = db
      .prepare('PRAGMA table_info(notes)')
      .all()
      .map((c) => c.name);
    expect(cols).not.toContain('pinned');
  });

  it('앱보다 새 버전 DB는 열기를 거부하고 아무것도 바꾸지 않는다', async () => {
    const { db, backupDir } = setup();
    await migrate(db, { migrations: [m1, m2], backupDir });
    db.prepare("INSERT INTO notes VALUES ('n1', 'x', 't', 't', NULL, 1)").run();

    const err = await migrate(db, { migrations: [m1], backupDir }).catch((e) => e);
    expect(err).toBeInstanceOf(DbTooNewError);
    expect(err.dbVersion).toBe(2);
    expect(err.appVersion).toBe(1);
    expect(getSchemaVersion(db)).toBe(2);
    expect(listBackups(backupDir)).toEqual([]);
  });

  it('스키마 버전은 파일을 닫았다 열어도 유지된다', async () => {
    const { db, dbFile, backupDir } = setup();
    await migrate(db, { migrations: MIGRATIONS, backupDir });
    db.close();
    const reopened = openDatabase(dbFile);
    opened.push(reopened);
    expect(getSchemaVersion(reopened)).toBe(LATEST_SCHEMA_VERSION);
  });
});

describe('실제 마이그레이션 0001 → 0002(검토 수정 2)', () => {
  it('v1 데이터가 남고, 적용 전 백업이 생기며, 프로젝트는 섹션 없음이 된다', async () => {
    const { db, backupDir } = setup();
    await migrate(db, { migrations: MIGRATIONS.slice(0, 1), backupDir, now: FIXED_NOW });
    db.prepare(
      "INSERT INTO projects (id, name, color, sort_order, created_at, updated_at) VALUES ('p1', '연말 결산', '#2f5fd0', 0, 'T', 'T')",
    ).run();
    db.prepare(
      "INSERT INTO tasks (id, title, project_id, created_at, updated_at) VALUES ('t1', '보고서', 'p1', 'T', 'T')",
    ).run();

    const result = await migrate(db, { migrations: MIGRATIONS, backupDir, now: FIXED_NOW });
    expect(result).toMatchObject({ from: 1, to: MIGRATIONS.length });
    expect(path.basename(result.backupFile)).toMatch(/^pre-migration-v1-to-v\d+-/);
    expect(db.prepare('SELECT name, section_id FROM projects').get()).toEqual({
      name: '연말 결산',
      section_id: null,
    });
    expect(db.prepare('SELECT title, project_id FROM tasks').get()).toEqual({
      title: '보고서',
      project_id: 'p1',
    });
    expect(db.prepare('SELECT count(*) AS n FROM project_sections').get().n).toBe(0);
  });
});

describe('실제 마이그레이션 0002 → 0004(시간 일정·반복, D15)', () => {
  it('v2 데이터가 그대로 남고, 적용 전 백업이 생기며, 새 칸은 기본값이다', async () => {
    const { db, backupDir } = setup();
    await migrate(db, { migrations: MIGRATIONS.slice(0, 2), backupDir, now: FIXED_NOW });
    db.prepare(
      "INSERT INTO project_sections (id, name, created_at, updated_at) VALUES ('s1', '총무', 'T', 'T')",
    ).run();
    db.prepare(
      "INSERT INTO projects (id, name, section_id, created_at, updated_at) VALUES ('p1', '연말 결산', 's1', 'T', 'T')",
    ).run();
    db.prepare(
      "INSERT INTO tags (id, name, created_at, updated_at) VALUES ('g1', '회의', 'T', 'T')",
    ).run();
    db.prepare(
      `INSERT INTO tasks (id, title, status, priority, start_date, due_date, completed_at, project_id, created_at, updated_at, deleted_at)
       VALUES ('t1', '보고서', 'done', 1, '2026-11-01', '2026-11-30', 'C', 'p1', 'T', 'U', NULL),
              ('t2', '지운 일정', 'todo', 2, NULL, NULL, NULL, NULL, 'T', 'T', 'D')`,
    ).run();
    db.prepare(
      "INSERT INTO task_tags (id, task_id, tag_id, created_at, updated_at) VALUES ('l1', 't1', 'g1', 'T', 'T')",
    ).run();
    const before = db.prepare('SELECT * FROM tasks ORDER BY id').all();

    // 이 검사는 0003·0004(D15)를 본다. 그 뒤 마이그레이션은 아래 검사가 본다
    const result = await migrate(db, {
      migrations: MIGRATIONS.slice(0, 4),
      backupDir,
      now: FIXED_NOW,
    });

    expect(result).toMatchObject({ from: 2, to: 4 });
    expect(path.basename(result.backupFile)).toBe('pre-migration-v2-to-v4-20261128-093015.db');
    const backup = openBackup(result.backupFile);
    expect(getSchemaVersion(backup)).toBe(2);
    expect(backup.prepare('SELECT count(*) AS n FROM tasks').get().n).toBe(2);

    const after = db.prepare('SELECT * FROM tasks ORDER BY id').all();
    expect(after).toHaveLength(2);
    after.forEach((row, i) => {
      expect(row).toMatchObject(before[i]);
      expect(row).toMatchObject({
        start_at: null,
        end_at: null,
        all_day: 0,
        location: null,
        rrule: null,
        series_id: null,
        recurrence_parent_id: null,
        recurrence_id: null,
      });
    });
    expect(db.prepare('SELECT task_id, tag_id FROM task_tags').all()).toEqual([
      { task_id: 't1', tag_id: 'g1' },
    ]);
    expect(db.prepare('SELECT count(*) AS n FROM task_recurrence_exceptions').get().n).toBe(0);
  });

  it('0004가 실패하면 0003까지 모두 되돌린다(v2 그대로)', async () => {
    const { db, backupDir } = setup();
    await migrate(db, { migrations: MIGRATIONS.slice(0, 2), backupDir });
    db.prepare(
      "INSERT INTO tasks (id, title, created_at, updated_at) VALUES ('t1', 'x', 'T', 'T')",
    ).run();
    const broken = [
      ...MIGRATIONS.slice(0, 3),
      { ...MIGRATIONS[3], sql: `${MIGRATIONS[3].sql}\nNOT SQL;` },
    ];
    await expect(migrate(db, { migrations: broken, backupDir })).rejects.toThrow();
    expect(getSchemaVersion(db)).toBe(2);
    const cols = db
      .prepare('PRAGMA table_info(tasks)')
      .all()
      .map((c) => c.name);
    expect(cols).not.toContain('start_at');
    expect(db.prepare('SELECT title FROM tasks').all()).toEqual([{ title: 'x' }]);
  });
});
