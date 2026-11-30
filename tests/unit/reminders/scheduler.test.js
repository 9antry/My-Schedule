// v0.2 3단계 검사: 알림 스케줄러(가짜 시계·가짜 타이머, 실제 DB).
// 정시 알림, 중복 없음, 지난 알림(꺼져 있던 동안·범위 7일·처음 켬), 다시 계산(저장·시계 어긋남), 15분 주기.
import { beforeEach, describe, expect, it } from 'vitest';
import { createReminderRepository } from '../../../src/main/db/repositories/reminders.js';
import { createTaskRepository } from '../../../src/main/db/repositories/tasks.js';
import {
  MAX_SLEEP_MS,
  WATCH_INTERVAL_MS,
  createReminderScheduler,
} from '../../../src/main/reminders/scheduler.js';
import { toLocalDate } from '../../../src/shared/reminders.js';
import { makeTestDb } from '../helpers/db.js';

let db;
let tasks;
let reminders;
let clock;

/** 가짜 시계와 타이머. advance로 시간을 흘리면 때가 된 타이머를 부른다 */
function makeClock(start) {
  const state = { ms: toLocalDate(start).getTime(), timers: [], watch: null };
  const advanceTo = (target) => {
    for (;;) {
      state.timers.sort((a, b) => a.at - b.at);
      const t = state.timers[0];
      if (!t || t.at > target) break;
      state.timers.shift();
      state.ms = t.at;
      t.fn();
    }
    state.ms = target;
  };
  return {
    state,
    now: () => new Date(state.ms),
    setTimeout: (fn, ms) => {
      const t = { fn, at: state.ms + ms };
      state.timers.push(t);
      return t;
    },
    clearTimeout: (t) => {
      state.timers = state.timers.filter((x) => x !== t);
    },
    setInterval: (fn) => {
      state.watch = fn;
      return fn;
    },
    clearInterval: () => {
      state.watch = null;
    },
    advance: (ms) => advanceTo(state.ms + ms),
    jump: (ms) => {
      state.ms += ms;
    },
    nextDelay: () => Math.min(...state.timers.map((t) => t.at)) - state.ms,
  };
}

function makeScheduler(start) {
  clock = makeClock(start);
  const shown = [];
  const missed = [];
  const scheduler = createReminderScheduler({
    repo: () => reminders,
    now: clock.now,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    setInterval: clock.setInterval,
    clearInterval: clock.clearInterval,
    show: (r) => shown.push(`${r.title}@${r.fireAt}`),
    showMissed: (list) => missed.push(list.map((r) => `${r.title}@${r.fireAt}`)),
    onError: (err) => {
      throw err;
    },
  });
  return { scheduler, shown, missed };
}

const MIN = 60 * 1000;

beforeEach(async () => {
  ({ db } = await makeTestDb());
  tasks = createTaskRepository(db);
  reminders = createReminderRepository(db);
});

describe('정시 알림과 중복 막기', () => {
  it('10분 전에 한 번 뜨고, 다시 계산해도·시간이 더 흘러도 다시 뜨지 않는다', () => {
    tasks.create({ title: '미팅', startAt: '2026-12-01T10:00', endAt: '2026-12-01T11:00' });
    const { scheduler, shown, missed } = makeScheduler('2026-12-01T09:00');
    scheduler.start();
    expect(scheduler.nextAt()).toBe('2026-12-01T09:50');
    clock.advance(49 * MIN);
    expect(shown).toEqual([]);
    clock.advance(1 * MIN + 1000);
    expect(shown).toEqual(['미팅@2026-12-01T09:50']);
    scheduler.refresh();
    scheduler.refresh();
    clock.advance(60 * MIN);
    expect(shown).toEqual(['미팅@2026-12-01T09:50']);
    expect(missed).toEqual([]);
    expect(db.prepare('SELECT status FROM reminder_log').all()).toEqual([{ status: 'shown' }]);
  });

  it('반복 회차는 회차마다, 할 일 마감은 당일 09:00', () => {
    tasks.create({
      title: '아침 회의',
      startAt: '2026-12-01T10:00',
      endAt: '2026-12-01T10:30',
      rrule: 'FREQ=DAILY',
    });
    tasks.create({ title: '보고서', dueDate: '2026-12-02' });
    const { scheduler, shown } = makeScheduler('2026-12-01T08:00');
    scheduler.start();
    clock.advance(26 * 60 * MIN);
    expect(shown).toEqual([
      '아침 회의@2026-12-01T09:50',
      '보고서@2026-12-02T09:00',
      '아침 회의@2026-12-02T09:50',
    ]);
  });

  it('알릴 것이 없어도 15분마다 깨어 다시 계산한다', () => {
    const { scheduler } = makeScheduler('2026-12-01T09:00');
    scheduler.start();
    expect(clock.nextDelay()).toBe(MAX_SLEEP_MS);
    expect(scheduler.nextAt()).toBeNull();
  });
});

describe('다시 계산', () => {
  it('일정을 저장한 뒤 refresh하면 새 알림을 건다', () => {
    const { scheduler, shown } = makeScheduler('2026-12-01T09:00');
    scheduler.start();
    tasks.create({ title: '급한 회의', startAt: '2026-12-01T09:20', reminderMinutes: 5 });
    scheduler.refresh();
    expect(scheduler.nextAt()).toBe('2026-12-01T09:15');
    clock.advance(15 * MIN + 1000);
    expect(shown).toEqual(['급한 회의@2026-12-01T09:15']);
  });

  it('알림을 끄거나 일정을 지우면 걸어 둔 알림이 사라진다', () => {
    const t = tasks.create({ title: '미팅', startAt: '2026-12-01T10:00' });
    const { scheduler, shown } = makeScheduler('2026-12-01T09:00');
    scheduler.start();
    tasks.update(t.id, { reminderMinutes: -1 });
    scheduler.refresh();
    expect(scheduler.nextAt()).toBeNull();
    clock.advance(120 * MIN);
    expect(shown).toEqual([]);
  });

  it('시계가 2분 넘게 어긋나면(시각 변경·절전) 다시 계산해 그사이 알림을 처리한다', () => {
    tasks.create({ title: '미팅', startAt: '2026-12-01T10:00' });
    tasks.create({ title: '오후 회의', startAt: '2026-12-01T14:00' });
    const { scheduler, shown, missed } = makeScheduler('2026-12-01T09:00');
    scheduler.start();
    // 타이머가 불리지 않은 채 시계만 13:51로 뛰었다(절전 등)
    clock.jump((4 * 60 + 51) * MIN);
    clock.state.watch();
    // 09:50 알림은 늦게 찾아 지난 알림, 13:50은 2분 안이라 정시
    expect(missed).toEqual([['미팅@2026-12-01T09:50']]);
    expect(shown).toEqual(['오후 회의@2026-12-01T13:50']);
    // 어긋나지 않은 감시는 다시 계산하지 않는다
    clock.jump(WATCH_INTERVAL_MS);
    clock.state.watch();
    expect(shown).toHaveLength(1);
  });
});

describe('지난 알림(앱이 꺼져 있던 동안)', () => {
  it('마지막 확인 뒤 울렸어야 할 알림을 한 번에 모아 알리고, 다시 켜도 또 알리지 않는다', () => {
    tasks.create({ title: '어제 회의', startAt: '2026-11-30T10:00' });
    tasks.create({ title: '어제 마감', dueDate: '2026-11-30' });
    reminders.setLastCheckedAt('2026-11-30T08:00');
    const first = makeScheduler('2026-12-01T09:00');
    first.scheduler.start();
    expect(first.missed).toEqual([['어제 마감@2026-11-30T09:00', '어제 회의@2026-11-30T09:50']]);
    expect(first.shown).toEqual([]);
    first.scheduler.stop();
    // 앱을 다시 켬
    const second = makeScheduler('2026-12-01T09:05');
    second.scheduler.start();
    expect(second.missed).toEqual([]);
    expect(reminders.listByStatus('missed')).toHaveLength(2);
  });

  it('최근 7일(Q8)보다 오래된 알림은 찾지 않는다', () => {
    tasks.create({ title: '열흘 전', startAt: '2026-11-21T10:00' });
    tasks.create({ title: '사흘 전', startAt: '2026-11-28T10:00' });
    reminders.setLastCheckedAt('2026-11-10T08:00');
    const { scheduler, missed } = makeScheduler('2026-12-01T09:00');
    scheduler.start();
    expect(missed).toEqual([['사흘 전@2026-11-28T09:50']]);
  });

  it('처음 켠 앱(확인 기록 없음)은 지난 일정을 알리지 않는다', () => {
    tasks.create({ title: '어제 회의', startAt: '2026-11-30T10:00' });
    const { scheduler, missed, shown } = makeScheduler('2026-12-01T09:00');
    scheduler.start();
    expect(missed).toEqual([]);
    expect(shown).toEqual([]);
    expect(reminders.getLastCheckedAt()).toBe('2026-12-01T09:00');
  });

  it('2분 안에 늦은 알림은 정시로, 그보다 늦으면 지난 알림으로', () => {
    tasks.create({ title: '1분 늦음', startAt: '2026-12-01T09:09' });
    tasks.create({ title: '3분 늦음', startAt: '2026-12-01T09:07' });
    reminders.setLastCheckedAt('2026-12-01T08:55');
    const { scheduler, missed, shown } = makeScheduler('2026-12-01T09:00');
    scheduler.start();
    expect(shown).toEqual(['1분 늦음@2026-12-01T08:59']);
    expect(missed).toEqual([['3분 늦음@2026-12-01T08:57']]);
  });

  it('알림을 모두 끄면 띄우지 않는다', () => {
    tasks.create({ title: '미팅', startAt: '2026-12-01T10:00' });
    reminders.setSettings({ enabled: false });
    const { scheduler, shown } = makeScheduler('2026-12-01T09:00');
    scheduler.start();
    clock.advance(120 * MIN);
    expect(shown).toEqual([]);
  });
});

describe('다시 알림(8단계)', () => {
  it('미룬 알림은 그 시각에 다시 뜨고, 다음 알림 후보가 된다', () => {
    tasks.create({ title: '미팅', startAt: '2026-12-01T10:00', endAt: '2026-12-01T11:00' });
    const { scheduler, shown } = makeScheduler('2026-12-01T09:00');
    scheduler.start();
    clock.advance(50 * MIN + 1000);
    expect(shown).toEqual(['미팅@2026-12-01T09:50']);
    const [log] = reminders.listByStatus('shown');
    reminders.snooze(log.id, '2026-12-01T10:00');
    scheduler.refresh();
    expect(scheduler.next()).toEqual({ fireAt: '2026-12-01T10:00', title: '미팅' });
    clock.advance(9 * MIN);
    expect(shown).toHaveLength(1);
    clock.advance(1 * MIN);
    expect(shown).toEqual(['미팅@2026-12-01T09:50', '미팅@2026-12-01T09:50']);
    expect(reminders.listByStatus('shown')).toHaveLength(1);
    expect(reminders.listByStatus('snoozed')).toEqual([]);
  });

  it('앱이 꺼져 있어 다시 알릴 때를 넘겼으면 지난 알림으로 모은다', () => {
    tasks.create({ title: '미팅', startAt: '2026-12-01T10:00', endAt: '2026-12-01T11:00' });
    const first = makeScheduler('2026-12-01T09:51');
    first.scheduler.start();
    reminders.record({
      taskId: reminders.sources('2026-12-01T00:00', '2026-12-02T00:00').events[0].id,
      occurrenceKey: '2026-12-01T10:00',
      fireAt: '2026-12-01T09:50',
      kind: 'event',
      status: 'shown',
    });
    const [log] = reminders.listByStatus('shown');
    reminders.snooze(log.id, '2026-12-01T10:01');
    first.scheduler.stop();
    reminders.setLastCheckedAt('2026-12-01T09:52');

    const later = makeScheduler('2026-12-01T12:00');
    later.scheduler.start();
    expect(later.shown).toEqual([]);
    expect(later.missed).toEqual([['미팅@2026-12-01T09:50']]);
    expect(reminders.missedItems().map((m) => m.title)).toEqual(['미팅']);
  });
});
