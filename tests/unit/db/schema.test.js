// 단계 1 검사: 실제 스키마(migrations/)가 P9 규칙과 계획의 제약을 지키는지 확인한다.
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../../src/main/db/connection.js';
import { migrate } from '../../../src/main/db/migrate.js';
import { MIGRATIONS, parseMigrations } from '../../../src/main/db/migrations.js';
import { makeTempDir } from '../helpers/temp-dir.js';

const T = '2026-11-28T00:00:00.000Z';
/** @type {import('better-sqlite3').Database} */
let db;

beforeEach(async () => {
  const dir = makeTempDir();
  db = openDatabase(path.join(dir, 'data', 'test.db'));
  await migrate(db, { migrations: MIGRATIONS, backupDir: path.join(dir, 'backups') });
});

afterEach(() => {
  if (db?.open) db.close();
});

/** 사용자 테이블 이름 목록 */
function userTables() {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map((r) => r.name);
}

const insertProject = (id, name, deletedAt = null) =>
  db
    .prepare(
      'INSERT INTO projects (id, name, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?)',
    )
    .run(id, name, T, T, deletedAt);
const insertTag = (id, name, deletedAt = null) =>
  db
    .prepare(
      'INSERT INTO tags (id, name, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?)',
    )
    .run(id, name, T, T, deletedAt);
const insertTask = (fields) => {
  const row = { id: 't1', title: '일정', created_at: T, updated_at: T, ...fields };
  const cols = Object.keys(row);
  return db
    .prepare(`INSERT INTO tasks (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
    .run(...Object.values(row));
};

describe('스키마 규칙 (P9)', () => {
  it('v0.1 테이블이 모두 있다', () => {
    expect(userTables().sort()).toEqual(
      [
        'app_settings',
        'project_sections',
        'projects',
        'reminder_log',
        'tags',
        'task_recurrence_exceptions',
        'task_tags',
        'tasks',
      ].sort(),
    );
  });

  it('모든 테이블에 id(기본 키)·created_at·updated_at·deleted_at이 있다', () => {
    for (const table of userTables()) {
      const cols = db.prepare(`PRAGMA table_info(${table})`).all();
      const byName = Object.fromEntries(cols.map((c) => [c.name, c]));
      for (const name of ['id', 'created_at', 'updated_at', 'deleted_at']) {
        expect(byName[name], `${table}.${name}`).toBeDefined();
      }
      expect(byName.id.pk, `${table}.id 기본 키`).toBe(1);
      expect(byName.created_at.notnull, `${table}.created_at NOT NULL`).toBe(1);
      expect(byName.updated_at.notnull, `${table}.updated_at NOT NULL`).toBe(1);
      expect(byName.deleted_at.notnull, `${table}.deleted_at은 비울 수 있음`).toBe(0);
    }
  });

  it('외래 키 검사가 켜져 있고 WAL 모드다', () => {
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
  });
});

describe('tasks 제약', () => {
  it('기본값은 상태 대기, 우선순위 보통(2)이다', () => {
    insertTask({});
    expect(db.prepare('SELECT status, priority FROM tasks').get()).toEqual({
      status: 'todo',
      priority: 2,
    });
  });

  it('빈 제목과 공백 제목을 거부한다', () => {
    expect(() => insertTask({ title: '' })).toThrow(/CHECK/);
    expect(() => insertTask({ title: '   ' })).toThrow(/CHECK/);
  });

  it('허용 밖 상태·우선순위를 거부한다', () => {
    expect(() => insertTask({ status: 'paused' })).toThrow(/CHECK/);
    expect(() => insertTask({ priority: 0 })).toThrow(/CHECK/);
    expect(() => insertTask({ priority: 4 })).toThrow(/CHECK/);
  });

  it('시작일이 마감일보다 늦으면 거부하고, 같은 날이나 한쪽만 있으면 허용한다', () => {
    expect(() => insertTask({ start_date: '2026-12-02', due_date: '2026-12-01' })).toThrow(/CHECK/);
    insertTask({ id: 'a', start_date: '2026-12-01', due_date: '2026-12-01' });
    insertTask({ id: 'b', start_date: '2026-12-01' });
    insertTask({ id: 'c', due_date: '2026-12-01' });
    expect(db.prepare('SELECT count(*) AS n FROM tasks').get().n).toBe(3);
  });

  it('없는 프로젝트를 가리키면 거부한다', () => {
    expect(() => insertTask({ project_id: 'nope' })).toThrow(/FOREIGN KEY/);
    insertProject('p1', '프로젝트');
    insertTask({ project_id: 'p1' });
  });

  it('설명의 줄바꿈과 한글을 그대로 저장한다', () => {
    const text = '첫 줄\n둘째 줄\r\n셋째 줄';
    insertTask({ description: text });
    expect(db.prepare('SELECT description FROM tasks').get().description).toBe(text);
  });
});

describe('이름 중복과 연결 제약', () => {
  it('살아 있는 프로젝트끼리 이름이 겹치면 거부하고, 지운 이름은 다시 쓸 수 있다', () => {
    insertProject('p1', '보고');
    expect(() => insertProject('p2', '보고')).toThrow(/UNIQUE/);
    insertProject('p3', '정리', T);
    insertProject('p4', '정리');
  });

  it('살아 있는 태그끼리 이름이 겹치면 거부한다', () => {
    insertTag('g1', '긴급');
    expect(() => insertTag('g2', '긴급')).toThrow(/UNIQUE/);
  });

  it('일정-태그 살아 있는 연결은 한 쌍에 하나뿐이고, 뗀 연결 뒤에는 다시 붙일 수 있다', () => {
    insertTask({});
    insertTag('g1', '긴급');
    const link = (id, deletedAt = null) =>
      db
        .prepare(
          'INSERT INTO task_tags (id, task_id, tag_id, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(id, 't1', 'g1', T, T, deletedAt);
    link('l1', T);
    link('l2');
    expect(() => link('l3')).toThrow(/UNIQUE/);
  });

  it('app_settings의 key는 겹칠 수 없다', () => {
    const put = (id) =>
      db
        .prepare(
          'INSERT INTO app_settings (id, key, value, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        )
        .run(id, 'backup.auto.keep', '7', T, T);
    put('s1');
    expect(() => put('s2')).toThrow(/UNIQUE/);
  });
});

describe('parseMigrations', () => {
  it('번호 순서로 정렬한다', () => {
    const list = parseMigrations({
      '/m/0002_b.sql': 'B',
      '/m/0001_a.sql': 'A',
    });
    expect(list.map((m) => [m.version, m.name, m.sql])).toEqual([
      [1, 'a', 'A'],
      [2, 'b', 'B'],
    ]);
  });

  it('번호가 빠지거나 겹치면 오류를 낸다', () => {
    expect(() => parseMigrations({ '/m/0001_a.sql': '', '/m/0003_c.sql': '' })).toThrow();
    expect(() => parseMigrations({ '/m/0001_a.sql': '', '/m/0001_b.sql': '' })).toThrow();
  });

  it('이름 규칙에 맞지 않는 파일은 오류를 낸다', () => {
    expect(() => parseMigrations({ '/m/init.sql': '' })).toThrow(/규칙/);
  });

  it('앱에 들어 있는 마이그레이션은 0001_init부터 시작한다', () => {
    expect(MIGRATIONS[0]).toMatchObject({ version: 1, name: 'init' });
  });
});
