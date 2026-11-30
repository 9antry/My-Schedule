// v0.2 2단계 검사: 마이그레이션 0005, 일정별 미리 알림 칸, 알림 기록(중복 막기), 알림 설정, 스케줄러가 볼 일정.
// 계획: docs/plans/9antry/2026-11-30-reminders-tray.md 4.4·5.2
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { getSchemaVersion, migrate } from '../../../src/main/db/migrate.js';
import { MIGRATIONS } from '../../../src/main/db/migrations.js';
import { createReminderRepository } from '../../../src/main/db/repositories/reminders.js';
import { createTaskRepository } from '../../../src/main/db/repositories/tasks.js';
import { openDatabase } from '../../../src/main/db/connection.js';
import { reminderFireTimes } from '../../../src/shared/reminders.js';
import { makeClock, makeIds, makeTestDb } from '../helpers/db.js';

let db;
let tasks;
let reminders;

beforeEach(async () => {
  ({ db } = await makeTestDb());
  tasks = createTaskRepository(db, { now: makeClock(), newId: makeIds('task') });
  reminders = createReminderRepository(db, { now: makeClock(), newId: makeIds('rem') });
});

const catchErr = (fn) => {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error('오류가 나지 않았습니다.');
};

describe('마이그레이션 0004 → 0005', () => {
  it('v4 데이터가 남고, 적용 전 백업이 생기며, 미리 알림은 비어 있다(기본값)', async () => {
    const { db: old, backupDir } = await makeTestDb(MIGRATIONS.slice(0, 4));
    old
      .prepare(
        `INSERT INTO tasks (id, title, start_at, end_at, rrule, series_id, created_at, updated_at)
         VALUES ('t1', '주간 회의', '2026-11-30T10:00', '2026-11-30T11:00', 'FREQ=WEEKLY', 't1', 'T', 'T')`,
      )
      .run();
    const result = await migrate(old, { migrations: MIGRATIONS, backupDir });
    expect(result).toMatchObject({ from: 4, to: MIGRATIONS.length });
    expect(path.basename(result.backupFile)).toMatch(/^pre-migration-v4-to-v5-/);
    const backup = openDatabase(result.backupFile, { readonly: true });
    try {
      expect(getSchemaVersion(backup)).toBe(4);
    } finally {
      backup.close();
    }
    expect(old.prepare('SELECT title, rrule, reminder_minutes FROM tasks').get()).toEqual({
      title: '주간 회의',
      rrule: 'FREQ=WEEKLY',
      reminder_minutes: null,
    });
    expect(old.prepare('SELECT count(*) AS n FROM reminder_log').get().n).toBe(0);
  });
});

describe('일정별 미리 알림 칸', () => {
  it('비움(기본값)·끔(-1)·분을 저장하고, 범위 밖은 거부한다', () => {
    const t = tasks.create({ title: '회의', startAt: '2026-12-01T10:00' });
    expect(t.reminderMinutes).toBeNull();
    expect(tasks.update(t.id, { reminderMinutes: 30 }).reminderMinutes).toBe(30);
    expect(tasks.update(t.id, { reminderMinutes: -1 }).reminderMinutes).toBe(-1);
    expect(tasks.update(t.id, { reminderMinutes: null }).reminderMinutes).toBeNull();
    for (const bad of [-2, 1.5, '10', 7 * 1440 + 1]) {
      expect(catchErr(() => tasks.update(t.id, { reminderMinutes: bad })).fields).toHaveProperty(
        'reminderMinutes',
      );
    }
  });

  it('반복 할 일(D5)의 다음 회차는 미리 알림 값을 이어받는다', () => {
    const head = tasks.create({
      title: '주간 보고',
      dueDate: '2026-12-04',
      rrule: 'FREQ=WEEKLY;BYDAY=FR',
      reminderMinutes: 1440,
    });
    const done = tasks.update(head.id, { status: 'done' });
    expect(tasks.get(done.nextOccurrence.id).reminderMinutes).toBe(1440);
  });
});

describe('알림 기록(중복 막기)', () => {
  const r = {
    taskId: 'task-001',
    occurrenceKey: '2026-12-01T10:00',
    fireAt: '2026-12-01T09:50',
    kind: 'event',
  };

  it('같은 알림은 한 번만 기록된다', () => {
    tasks.create({ title: '회의', startAt: '2026-12-01T10:00' });
    expect(reminders.has(r)).toBe(false);
    expect(reminders.record({ ...r, status: 'shown' })).toBe(true);
    expect(reminders.record({ ...r, status: 'shown' })).toBe(false);
    expect(reminders.record({ ...r, status: 'missed' })).toBe(false);
    expect(reminders.has(r)).toBe(true);
    // 울릴 시각이 다르면(미리 알림을 바꿈) 다른 알림이다
    expect(reminders.record({ ...r, fireAt: '2026-12-01T09:30', status: 'shown' })).toBe(true);
    expect(db.prepare('SELECT count(*) AS n FROM reminder_log').get().n).toBe(2);
  });

  it('상태별 목록은 지운 일정을 빼고, 확인 표시를 한다', () => {
    const a = tasks.create({ title: '회의', startAt: '2026-12-01T10:00' });
    const b = tasks.create({ title: '지울 일정', startAt: '2026-12-01T11:00' });
    reminders.record({ ...r, taskId: a.id, status: 'missed' });
    reminders.record({ ...r, taskId: b.id, status: 'missed' });
    tasks.remove(b.id);
    const missed = reminders.listByStatus('missed');
    expect(missed.map((x) => x.taskId)).toEqual([a.id]);
    reminders.setStatus([missed[0].id], 'seen');
    expect(reminders.listByStatus('missed')).toEqual([]);
    expect(reminders.listByStatus('seen')).toHaveLength(1);
    expect(catchErr(() => reminders.setStatus([missed[0].id], 'shown')).fields).toHaveProperty(
      'status',
    );
  });

  it('영구 삭제하면 그 일정(바꾼 회차 포함)의 기록도 지운다', () => {
    const t = tasks.create({ title: '회의', startAt: '2026-12-01T10:00' });
    reminders.record({ ...r, taskId: t.id, status: 'shown' });
    tasks.remove(t.id);
    tasks.purge([t.id]);
    expect(db.prepare('SELECT count(*) AS n FROM reminder_log').get().n).toBe(0);
  });
});

describe('알림 설정', () => {
  it('저장 전에는 기본값(Q1·Q2·Q3·Q8), 저장하면 그 값', () => {
    expect(reminders.getSettings()).toEqual({
      enabled: true,
      eventMinutes: 10,
      dueTime: '09:00',
      allDayTime: '09:00',
      lookbackDays: 7,
      sound: true,
    });
    expect(reminders.setSettings({ enabled: false, eventMinutes: 30, dueTime: '08:30' })).toEqual({
      enabled: false,
      eventMinutes: 30,
      dueTime: '08:30',
      allDayTime: '09:00',
      lookbackDays: 7,
      sound: true,
    });
  });

  it('잘못된 값과 모르는 칸은 거부한다', () => {
    const fields = catchErr(() =>
      reminders.setSettings({
        enabled: 'yes',
        eventMinutes: -1,
        dueTime: '9:00',
        lookbackDays: 31,
        volume: 3,
      }),
    ).fields;
    expect(Object.keys(fields).sort()).toEqual(
      ['dueTime', 'enabled', 'eventMinutes', 'lookbackDays', 'volume'].sort(),
    );
    expect(reminders.getSettings().enabled).toBe(true);
  });

  it('마지막 확인 시각을 남긴다', () => {
    expect(reminders.getLastCheckedAt()).toBeNull();
    reminders.setLastCheckedAt('2026-12-01T09:00');
    expect(reminders.getLastCheckedAt()).toBe('2026-12-01T09:00');
  });
});

describe('스케줄러가 볼 일정(sources)', () => {
  it('범위에 걸리는 시간 일정·반복 원본·바꾼 회차·뺀 회차·할 일을 주고, 알림 시각 계산에 그대로 쓴다', () => {
    const m = tasks.create({
      title: '주간 회의',
      startAt: '2026-11-30T10:00',
      endAt: '2026-11-30T11:00',
      rrule: 'FREQ=WEEKLY;BYDAY=MO,WE',
    });
    tasks.editOccurrence(m.id, '2026-12-02T10:00', 'this', {
      startAt: '2026-12-02T15:00',
      endAt: '2026-12-02T16:00',
      reminderMinutes: 60,
    });
    tasks.removeOccurrence(m.id, '2026-12-07T10:00', 'this');
    tasks.create({ title: '오래전', startAt: '2026-01-01T10:00' });
    tasks.create({ title: '보고서', dueDate: '2026-12-04' });
    tasks.create({ title: '끝낸 일', dueDate: '2026-12-04', status: 'done' });
    const src = reminders.sources('2026-11-30T00:00', '2026-12-10T00:00');
    expect(src.events.map((e) => e.title).sort()).toEqual(['주간 회의', '주간 회의'].sort());
    expect(src.todos.map((t) => t.title)).toEqual(['보고서']);
    const list = reminderFireTimes(
      src,
      '2026-11-30T00:00',
      '2026-12-10T00:00',
      reminders.getSettings(),
    );
    expect(list.map((x) => [x.title, x.fireAt])).toEqual([
      ['주간 회의', '2026-11-30T09:50'],
      ['주간 회의', '2026-12-02T14:00'],
      ['보고서', '2026-12-04T09:00'],
      ['주간 회의', '2026-12-09T09:50'],
    ]);
  });
});

describe('지난 알림 목록(7단계)', () => {
  it('일정 제목·시각과 열 회차를 같이 주고, 바꾼 회차는 그 행의 값을 쓴다', () => {
    const m = tasks.create({
      title: '주간 회의',
      startAt: '2026-11-30T10:00',
      endAt: '2026-11-30T11:00',
      rrule: 'FREQ=WEEKLY;BYDAY=MO,WE',
    });
    tasks.editOccurrence(m.id, '2026-12-02T10:00', 'this', {
      title: '주간 회의(장소 바꿈)',
      startAt: '2026-12-02T15:00',
      endAt: '2026-12-02T16:00',
    });
    const one = tasks.create({ title: '점심', startAt: '2026-12-01T12:00', allDay: false });
    const todo = tasks.create({ title: '보고서', dueDate: '2026-12-03' });
    const done = tasks.create({ title: '끝낸 일', dueDate: '2026-12-03' });
    const rec = (taskId, occurrenceKey, fireAt, kind = 'event') =>
      reminders.record({ taskId, occurrenceKey, fireAt, kind, status: 'missed' });
    rec(m.id, '2026-11-30T10:00', '2026-11-30T09:50');
    rec(m.id, '2026-12-02T10:00', '2026-12-02T14:50');
    rec(one.id, '2026-12-01T12:00', '2026-12-01T11:50');
    rec(todo.id, '2026-12-03', '2026-12-03T09:00', 'due');
    rec(done.id, '2026-12-03', '2026-12-03T09:00', 'due');
    tasks.update(done.id, { status: 'done' });

    const items = reminders.missedItems();
    expect(items.map((x) => [x.title, x.fireAt, x.startAt, x.endAt, x.dueDate])).toEqual([
      ['주간 회의', '2026-11-30T09:50', '2026-11-30T10:00', '2026-11-30T11:00', null],
      ['점심', '2026-12-01T11:50', '2026-12-01T12:00', '2026-12-01T12:00', null],
      ['주간 회의(장소 바꿈)', '2026-12-02T14:50', '2026-12-02T15:00', '2026-12-02T16:00', null],
      ['보고서', '2026-12-03T09:00', null, null, '2026-12-03'],
    ]);
    expect(items[0].open).toEqual({
      recurrenceId: '2026-11-30T10:00',
      startAt: '2026-11-30T10:00',
      endAt: '2026-11-30T11:00',
      overrideId: null,
    });
    expect(items[2].open.overrideId).toBeTruthy();
    expect(items[1].open).toBeNull();
    reminders.setStatus([items[0].id], 'seen');
    expect(reminders.missedItems()).toHaveLength(3);
  });
});

describe('다시 알림(8단계)', () => {
  it('미루면 snoozed로 바꾸고, 때가 되면 Reminder 모양으로 주고, 끝내면 상태를 바꾼다', () => {
    const t = tasks.create({
      title: '회의',
      startAt: '2026-12-01T10:00',
      endAt: '2026-12-01T11:00',
      location: '3층',
    });
    const key = { taskId: t.id, occurrenceKey: '2026-12-01T10:00', fireAt: '2026-12-01T09:50' };
    reminders.record({ ...key, kind: 'event', status: 'shown' });
    const id = reminders.idOf(key);
    expect(id).toBeTruthy();
    expect(reminders.idOf({ ...key, fireAt: '2026-12-01T09:40' })).toBeNull();

    expect(reminders.snooze(id, '2026-12-01T10:00')).toEqual({
      id,
      snoozeUntil: '2026-12-01T10:00',
    });
    expect(reminders.nextSnooze('2026-12-01T09:55')).toEqual({
      at: '2026-12-01T10:00',
      title: '회의',
    });
    expect(reminders.nextSnooze('2026-12-01T10:00')).toBeNull();
    expect(reminders.dueSnoozes('2026-12-01T09:59')).toEqual([]);
    const [due] = reminders.dueSnoozes('2026-12-01T10:00');
    expect(due).toMatchObject({
      logId: id,
      title: '회의',
      location: '3층',
      snoozeUntil: '2026-12-01T10:00',
      startAt: '2026-12-01T10:00',
      minutes: 0,
    });
    reminders.finishSnooze(id, 'shown');
    expect(reminders.dueSnoozes('2026-12-01T12:00')).toEqual([]);
    expect(reminders.listByStatus('shown')).toHaveLength(1);
    expect(catchErr(() => reminders.snooze('없는-id', '2026-12-01T10:00')).fields).toHaveProperty(
      'id',
    );
  });
});
