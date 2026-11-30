// 단계 6 검사: 내보내기·되살리기·자동 백업. 실제 SQLite 파일을 임시 폴더에 만들어 확인한다.
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BackupRejectedError } from '../../../src/main/backup/inspect.js';
import { createBackupService, SETTING_KEYS, startDir } from '../../../src/main/backup/service.js';
import { getSchemaVersion, migrate } from '../../../src/main/db/migrate.js';
import { MIGRATIONS } from '../../../src/main/db/migrations.js';
import { createSettingsRepository } from '../../../src/main/db/repositories/settings.js';
import { createTaskRepository } from '../../../src/main/db/repositories/tasks.js';
import { BACKUP_ERRORS } from '../../../src/shared/constants.js';
import { makeTestDb } from '../helpers/db.js';
import { makeTempDir } from '../helpers/temp-dir.js';

// 되살리기는 연결을 새로 열므로, 검사가 끝나면 store에 남은 연결도 닫는다.
const stores = [];
afterEach(() => {
  while (stores.length) {
    const store = stores.pop();
    if (store.db?.open) store.db.close();
  }
});

/**
 * 1시간씩 앞으로 돌릴 수 있는 고정 시계
 * @param {Date} start
 */
function makeFixedClock(start = new Date(2026, 10, 28, 9, 0, 0)) {
  let t = start.getTime();
  const now = () => new Date(t);
  now.advanceHours = (h) => {
    t += h * 60 * 60 * 1000;
  };
  return now;
}

/**
 * 검사용 DB와 백업 기능을 만든다.
 * @param {{ migrations?: any[], hooks?: object, now?: () => Date }} [options]
 */
async function setup({ migrations = MIGRATIONS, hooks, now = makeFixedClock() } = {}) {
  // 옛 스키마(앞부분만)면 그 버전 DB를, 더 긴 목록이면 최신 DB에 나머지를 더 적용한다
  const older = migrations.length < MIGRATIONS.length;
  const { db, dir, dbFile, backupDir } = await makeTestDb(older ? migrations : MIGRATIONS);
  if (!older && migrations !== MIGRATIONS) await migrate(db, { migrations, backupDir });
  const store = { db };
  stores.push(store);
  const service = createBackupService({
    store,
    paths: { dbFile, backupDir },
    migrations,
    now,
    hooks,
  });
  const tasks = () => createTaskRepository(store.db);
  return { store, service, tasks, dir, dbFile, backupDir, now };
}

/** 표 내용을 그대로 읽는다(지운 표시 행 포함). */
function dump(db) {
  return {
    tasks: db.prepare('SELECT * FROM tasks ORDER BY id').all(),
    projects: db.prepare('SELECT * FROM projects ORDER BY id').all(),
    tags: db.prepare('SELECT * FROM tags ORDER BY id').all(),
    taskTags: db.prepare('SELECT * FROM task_tags ORDER BY id').all(),
  };
}

/** 파일 DB를 읽기 전용으로 열어 내용을 읽는다. */
function dumpFile(file) {
  const db = new Database(file, { readonly: true });
  try {
    return dump(db);
  } finally {
    db.close();
  }
}

/** 견본 데이터: 설명 줄바꿈, 지운 일정 포함 */
function seed(tasks) {
  const a = tasks.create({ title: '주간 보고', description: '첫 줄\n둘째 줄\r\n셋째 줄' });
  const b = tasks.create({ title: '지울 일정', dueDate: '2026-11-30' });
  tasks.remove(b.id);
  tasks.create({ title: '계약서 검토', priority: 1, startDate: '2026-11-27' });
  return { a, b };
}

/** 오류를 잡아 돌려준다. */
async function catchError(fn) {
  try {
    await fn();
  } catch (err) {
    return err;
  }
  throw new Error('오류가 나야 합니다.');
}

/** DB 폴더에 되살리기 임시 파일이 남지 않았는지 */
function leftovers(dbFile) {
  return fs.readdirSync(path.dirname(dbFile)).filter((f) => /\.tmp/.test(f));
}

describe('내보내기·되살리기 왕복', () => {
  it('내보낸 파일로 되살리면 내보낼 때와 같다(지운 표시 행·줄바꿈 포함)', async () => {
    const { store, service, tasks, dir, dbFile } = await setup();
    const { a } = seed(tasks());
    const file = path.join(dir, 'out', '백업.msbackup');
    fs.mkdirSync(path.dirname(file));
    await service.exportTo(file);
    const before = dump(store.db);

    tasks().update(a.id, { title: '바뀐 제목' });
    tasks().create({ title: '나중에 만든 일정' });
    expect(dump(store.db)).not.toEqual(before);

    const result = await service.restore(file);
    expect(result.restored).toBe(true);
    expect(dump(store.db)).toEqual(before);
    expect(tasks().get(a.id).description).toBe('첫 줄\n둘째 줄\r\n셋째 줄');
    expect(leftovers(dbFile)).toEqual([]);
  });

  it('되살리기 전 백업(pre-restore)이 생기고, 내용이 되살리기 전과 같다', async () => {
    const { store, service, tasks, dir, backupDir } = await setup();
    seed(tasks());
    const file = path.join(dir, 'a.msbackup');
    await service.exportTo(file);
    tasks().create({ title: '되살리면 사라질 일정' });
    const beforeRestore = dump(store.db);

    const { preRestoreFile } = await service.restore(file);
    expect(path.dirname(preRestoreFile)).toBe(backupDir);
    expect(path.basename(preRestoreFile)).toMatch(/^pre-restore-\d{8}-\d{6}\.db$/);
    expect(dumpFile(preRestoreFile)).toEqual(beforeRestore);
  });

  it('검사 결과로 일정 건수와 옛 버전 여부를 알려 준다', async () => {
    const { service, tasks, dir } = await setup();
    seed(tasks());
    const file = path.join(dir, 'a.msbackup');
    await service.exportTo(file);
    expect(service.inspect(file)).toMatchObject({
      name: 'a.msbackup',
      taskCount: 2,
      needsMigration: false,
    });
  });

  it('되살려도 이 PC의 자동 백업·화면 설정은 그대로다', async () => {
    const { service, store, dir } = await setup();
    const file = path.join(dir, 'a.msbackup');
    await service.exportTo(file);
    service.setAutoSettings({ enabled: false, keep: 3 });
    createSettingsRepository(store.db).set('ui.theme', 'dark');
    await service.restore(file);
    expect(service.getAutoSettings()).toMatchObject({ enabled: false, keep: 3 });
    expect(createSettingsRepository(store.db).get('ui.theme')).toBe('dark');
  });
});

describe('되살릴 수 없는 파일은 거부하고 지금 데이터를 바꾸지 않는다', () => {
  /** 거부되는지, 데이터·백업 폴더가 그대로인지 확인한다. */
  async function expectRejected(makeFile, code) {
    const ctx = await setup();
    seed(ctx.tasks());
    const file = await makeFile(ctx);
    const before = dump(ctx.store.db);
    const err = await catchError(() => ctx.service.restore(file));
    expect(err).toBeInstanceOf(BackupRejectedError);
    expect(err.code).toBe(code);
    expect(err.message).toContain('지금 데이터는 바꾸지 않았습니다');
    expect(dump(ctx.store.db)).toEqual(before);
    expect(ctx.store.db.open).toBe(true);
    const backups = fs.existsSync(ctx.backupDir) ? fs.readdirSync(ctx.backupDir) : [];
    expect(backups.filter((f) => f.startsWith('pre-restore-'))).toEqual([]);
    expect(leftovers(ctx.dbFile)).toEqual([]);
    expect(() => ctx.service.inspect(file)).toThrow(BackupRejectedError);
  }

  it('깨진 파일(뒷부분이 잘리고 망가진 SQLite)', async () => {
    await expectRejected(async ({ service, tasks, dir }) => {
      for (let i = 0; i < 200; i += 1)
        tasks().create({ title: `채우기 ${i}`, description: 'x'.repeat(500) });
      const file = path.join(dir, 'broken.msbackup');
      await service.exportTo(file);
      const buf = fs.readFileSync(file);
      const cut = buf.subarray(0, Math.floor(buf.length / 2));
      cut.fill(0xab, 4096, 4096 * 3);
      fs.writeFileSync(file, cut);
      return file;
    }, BACKUP_ERRORS.BROKEN);
  });

  it('SQLite가 아닌 파일', async () => {
    await expectRejected(({ dir }) => {
      const file = path.join(dir, 'memo.msbackup');
      fs.writeFileSync(file, '그냥 글자 파일입니다.');
      return file;
    }, BACKUP_ERRORS.FOREIGN);
  });

  it('빈 파일', async () => {
    await expectRejected(({ dir }) => {
      const file = path.join(dir, 'empty.msbackup');
      fs.writeFileSync(file, '');
      return file;
    }, BACKUP_ERRORS.FOREIGN);
  });

  it('다른 앱의 SQLite DB', async () => {
    await expectRejected(({ dir }) => {
      const file = path.join(dir, 'other.db');
      const other = new Database(file);
      other.exec('CREATE TABLE contacts (id INTEGER PRIMARY KEY, name TEXT)');
      other.pragma('user_version = 1');
      other.close();
      return file;
    }, BACKUP_ERRORS.FOREIGN);
  });

  it('더 새 버전 앱에서 만든 백업', async () => {
    await expectRejected(async ({ service, dir }) => {
      const file = path.join(dir, 'newer.msbackup');
      await service.exportTo(file);
      const newer = new Database(file);
      newer.pragma(`user_version = ${MIGRATIONS.length + 5}`);
      newer.close();
      return file;
    }, BACKUP_ERRORS.TOO_NEW);
  });

  it('없는 파일', async () => {
    await expectRejected(({ dir }) => path.join(dir, 'missing.msbackup'), BACKUP_ERRORS.BROKEN);
  });
});

describe('교체 도중 실패하면 되돌린다', () => {
  it.each([
    ['파일을 바꾸기 직전', 'beforeSwap'],
    ['파일을 바꾼 직후', 'afterSwap'],
  ])('%s 실패해도 원래 데이터로 돌아오고 계속 쓸 수 있다', async (_name, hook) => {
    const hooks = {
      [hook]: () => {
        throw new Error('검사용 실패');
      },
    };
    const { store, service, tasks, dir, dbFile } = await setup({ hooks });
    seed(tasks());
    const file = path.join(dir, 'a.msbackup');
    await service.exportTo(file);
    tasks().create({ title: '되살리기 전에 만든 일정' });
    const before = dump(store.db);

    const result = await service.restore(file);
    expect(result.restored).toBe(false);
    expect(result.message).toContain('되살리기 전 데이터로 돌려놓았습니다');
    expect(fs.existsSync(result.preRestoreFile)).toBe(true);
    expect(store.db.open).toBe(true);
    expect(dump(store.db)).toEqual(before);
    expect(tasks().create({ title: '되돌린 뒤 새 일정' }).title).toBe('되돌린 뒤 새 일정');
    expect(leftovers(dbFile)).toEqual([]);
  });
});

describe('옛 스키마 백업', () => {
  const v2 = [
    ...MIGRATIONS,
    {
      version: MIGRATIONS.length + 1,
      name: 'test_extra',
      sql: "ALTER TABLE tasks ADD COLUMN extra TEXT NOT NULL DEFAULT '추가 칸';",
    },
  ];

  it('되살리면 최신 스키마로 마이그레이션되고 데이터는 남는다', async () => {
    // 옛 앱(지금 마이그레이션만 있는 앱)에서 백업을 만든다.
    const old = await setup();
    const { a } = seed(old.tasks());
    const file = path.join(makeTempDir(), 'old.msbackup');
    await old.service.exportTo(file);

    // 새 앱(마이그레이션이 하나 더 있는 앱)에서 되살린다.
    const ctx = await setup({ migrations: v2 });
    expect(ctx.service.inspect(file).needsMigration).toBe(true);
    const result = await ctx.service.restore(file);
    expect(result.restored).toBe(true);
    expect(getSchemaVersion(ctx.store.db)).toBe(v2.length);
    const row = ctx.store.db.prepare('SELECT title, extra FROM tasks WHERE id = ?').get(a.id);
    expect(row).toEqual({ title: '주간 보고', extra: '추가 칸' });
  });
});

describe('자동 백업', () => {
  const autoFiles = (backupDir) =>
    fs
      .readdirSync(backupDir)
      .filter((f) => f.startsWith('auto-'))
      .sort();

  it('기본은 켜짐·보관 7개이고, 처음에는 바로 만든다', async () => {
    const { service, backupDir } = await setup();
    expect(service.getAutoSettings()).toEqual({ enabled: true, keep: 7, lastAt: null });
    const r = await service.runAutoBackup();
    expect(path.basename(r.created)).toBe('auto-20261128-090000.msbackup');
    expect(autoFiles(backupDir)).toEqual(['auto-20261128-090000.msbackup']);
    expect(service.getAutoSettings().lastAt).toBe(new Date(2026, 10, 28, 9).toISOString());
  });

  it('24시간 안에는 다시 만들지 않는다', async () => {
    const { service, now, backupDir } = await setup();
    await service.runAutoBackup();
    now.advanceHours(23);
    expect(await service.runAutoBackup()).toMatchObject({ created: null, skipped: 'recent' });
    now.advanceHours(1);
    expect((await service.runAutoBackup()).created).toBeTruthy();
    expect(autoFiles(backupDir)).toHaveLength(2);
  });

  it('보관 개수를 넘으면 가장 오래된 auto-*만 지우고 다른 백업은 남긴다', async () => {
    const { service, now, backupDir } = await setup();
    service.setAutoSettings({ keep: 3 });
    fs.mkdirSync(backupDir, { recursive: true });
    const others = [
      'pre-restore-20260101-000000.db',
      'pre-migration-v0-to-v1-20260101-000000.db',
      'auto-메모.msbackup',
      'auto-20200101-000000.db',
      '직접 저장.msbackup',
    ];
    for (const f of others) fs.writeFileSync(path.join(backupDir, f), 'x');

    for (let i = 0; i < 4; i += 1) {
      await service.runAutoBackup();
      now.advanceHours(24);
    }
    expect(service.listAutoBackups().map((b) => b.name)).toEqual([
      'auto-20261201-090000.msbackup',
      'auto-20261130-090000.msbackup',
      'auto-20261129-090000.msbackup',
    ]);
    for (const f of others) expect(fs.existsSync(path.join(backupDir, f))).toBe(true);
  });

  it('보관 개수를 줄이면 바로 지우지 않고 다음 자동 백업 때 정리한다', async () => {
    const { service, now, backupDir } = await setup();
    for (let i = 0; i < 5; i += 1) {
      await service.runAutoBackup();
      now.advanceHours(24);
    }
    service.setAutoSettings({ keep: 2 });
    expect(autoFiles(backupDir)).toHaveLength(5);
    const r = await service.runAutoBackup();
    expect(r.removed).toHaveLength(4);
    expect(autoFiles(backupDir)).toEqual([
      'auto-20261202-090000.msbackup',
      'auto-20261203-090000.msbackup',
    ]);
  });

  it('꺼 두면 만들지 않는다', async () => {
    const { service } = await setup();
    service.setAutoSettings({ enabled: false });
    expect(await service.runAutoBackup()).toMatchObject({ created: null, skipped: 'off' });
  });

  it('백업 폴더에 쓸 수 없어도 오류를 던지지 않고, 앱은 계속 동작한다', async () => {
    const { service, tasks, backupDir } = await setup();
    // 폴더 자리에 파일을 두어 폴더를 만들 수 없게 한다.
    fs.writeFileSync(backupDir, '폴더가 아님');
    const r = await service.runAutoBackup();
    expect(r.created).toBeNull();
    expect(r.error).toBeTruthy();
    expect(service.autoStatus().lastError).toMatchObject({ message: r.error });
    expect(service.getAutoSettings().lastAt).toBeNull();
    expect(tasks().create({ title: '그래도 저장됨' }).title).toBe('그래도 저장됨');
  });

  it('자동 백업 목록에서 골라 되살릴 수 있다', async () => {
    const { store, service, tasks } = await setup();
    seed(tasks());
    const before = dump(store.db);
    const { created } = await service.runAutoBackup();
    tasks().create({ title: '자동 백업 뒤 일정' });

    const [item] = service.autoStatus().items;
    expect(item).toMatchObject({ name: path.basename(created) });
    expect(item.size).toBeGreaterThan(0);
    const result = await service.restore(service.autoBackupPath(item.name));
    expect(result.restored).toBe(true);
    expect(dump(store.db)).toEqual(before);
  });

  it('자동 백업 이름이 아니면 경로로 바꾸지 않는다', async () => {
    const { service } = await setup();
    for (const name of ['../data/test.db', 'pre-restore-20261128-090000.db', 42]) {
      expect(() => service.autoBackupPath(name)).toThrow('자동 백업을 찾을 수 없습니다.');
    }
  });

  it.each([0, 31, 2.5, '칠'])('보관 개수 %s는 거부한다', async (keep) => {
    const { service } = await setup();
    expect(() => service.setAutoSettings({ keep })).toThrow('1~30');
    expect(service.getAutoSettings().keep).toBe(7);
  });

  it('설정은 app_settings에 저장된다', async () => {
    const { store, service } = await setup();
    service.setAutoSettings({ enabled: false, keep: 12 });
    const s = createSettingsRepository(store.db);
    expect(s.get(SETTING_KEYS.enabled)).toBe('0');
    expect(s.get(SETTING_KEYS.keep)).toBe('12');
  });
});

describe('파일 연결', () => {
  it('되살린 뒤 원본 백업 파일은 그대로다', async () => {
    const { service, dir } = await setup();
    const file = path.join(dir, 'a.msbackup');
    await service.exportTo(file);
    const bytes = fs.readFileSync(file);
    await service.restore(file);
    expect(fs.readFileSync(file).equals(bytes)).toBe(true);
    // 원본 옆에 -wal·-shm이 생기지 않는다(원본은 열지 않음).
    expect(fs.existsSync(`${file}-wal`)).toBe(false);
  });
});

describe('저장·열기 창의 처음 폴더(검토 수정 7)', () => {
  it('마지막으로 쓴 폴더를 기억하고 상태에 담는다', async () => {
    const { service, dir } = await setup();
    expect(service.getLastDir()).toBeNull();
    expect(service.autoStatus().lastDir).toBeNull();
    service.rememberDir(path.join(dir, 'out', 'a.msbackup'));
    expect(service.getLastDir()).toBe(path.join(dir, 'out'));
    expect(service.autoStatus().lastDir).toBe(path.join(dir, 'out'));
  });

  it('기억한 폴더가 남아 있으면 그곳, 없거나 사라졌으면 문서 폴더에서 연다', () => {
    const dir = makeTempDir();
    expect(startDir(dir, 'DOCS')).toBe(dir);
    expect(startDir(null, 'DOCS')).toBe('DOCS');
    expect(startDir(path.join(dir, '없는 폴더'), 'DOCS')).toBe('DOCS');
  });
});

describe('스키마 2 백업(시간 일정·반복 이전, D15)', () => {
  it('새 앱에서 되살리면 4로 올라가고 할 일·태그·섹션이 그대로 남는다', async () => {
    // 개발 설치본(스키마 2)에서 만든 백업을 흉내 낸다
    const old = await setup({ migrations: MIGRATIONS.slice(0, 2) });
    const db = old.store.db;
    db.prepare(
      "INSERT INTO project_sections (id, name, created_at, updated_at) VALUES ('s1', '총무', 'T', 'T')",
    ).run();
    db.prepare(
      "INSERT INTO projects (id, name, section_id, created_at, updated_at) VALUES ('p1', '연말 결산', 's1', 'T', 'T')",
    ).run();
    db.prepare(
      "INSERT INTO tags (id, name, created_at, updated_at) VALUES ('g1', '보고', 'T', 'T')",
    ).run();
    db.prepare(
      `INSERT INTO tasks (id, title, due_date, project_id, created_at, updated_at)
       VALUES ('t1', '월간 보고', '2026-12-31', 'p1', 'T', 'T')`,
    ).run();
    db.prepare(
      "INSERT INTO task_tags (id, task_id, tag_id, created_at, updated_at) VALUES ('l1', 't1', 'g1', 'T', 'T')",
    ).run();
    const file = path.join(makeTempDir(), 'v2.msbackup');
    await old.service.exportTo(file);

    const ctx = await setup();
    expect(ctx.service.inspect(file)).toMatchObject({ taskCount: 1, needsMigration: true });
    const result = await ctx.service.restore(file);
    expect(result.restored).toBe(true);
    expect(getSchemaVersion(ctx.store.db)).toBe(MIGRATIONS.length);
    expect(ctx.tasks().get('t1')).toMatchObject({
      title: '월간 보고',
      dueDate: '2026-12-31',
      projectId: 'p1',
      tagIds: ['g1'],
      startAt: null,
      allDay: false,
      rrule: null,
    });
    expect(
      ctx.store.db.prepare('SELECT section_id FROM projects WHERE id = ?').get('p1').section_id,
    ).toBe('s1');
    // 되살린 데이터에 시간 일정을 바로 더할 수 있다
    const e = ctx.tasks().create({ title: '회의', startAt: '2026-12-01T10:00' });
    expect(
      ctx
        .tasks()
        .occurrences('2026-12-01', '2026-12-01')
        .map((o) => o.id),
    ).toEqual([e.id]);
  });
});
