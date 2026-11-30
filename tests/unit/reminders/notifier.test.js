// v0.2 3단계 검사: 알림 띄우기(가짜 Notification)와 검사용 실행 옵션.
import { describe, expect, it } from 'vitest';
import { createNotifier, openPayload } from '../../../src/main/reminders/notifier.js';
import { readReminderTestOptions } from '../../../src/main/reminders/test-options.js';

const event = {
  taskId: 'm1',
  occurrenceKey: '2026-12-01T10:00',
  fireAt: '2026-12-01T09:50',
  kind: 'event',
  title: '주간 회의',
  startAt: '2026-12-01T10:00',
  endAt: '2026-12-01T11:00',
  allDay: false,
  location: '3층',
  dueDate: null,
  recurrenceId: '2026-12-01T10:00',
  overrideId: null,
  minutes: 10,
};

/** 가짜 Electron Notification */
function fakeNotification() {
  const made = [];
  class N {
    static isSupported() {
      return true;
    }
    constructor(options) {
      this.options = options;
      this.handlers = {};
      this.shown = false;
      made.push(this);
    }
    on(name, fn) {
      this.handlers[name] = fn;
    }
    show() {
      this.shown = true;
    }
  }
  return { N, made };
}

describe('알림 띄우기', () => {
  it('제목·본문으로 띄우고, 누르면 회차 맥락을 넘긴다', () => {
    const { N, made } = fakeNotification();
    const opened = [];
    const notifier = createNotifier({
      Notification: N,
      onOpen: (p) => opened.push(p),
      onOpenMissed: () => {},
    });
    notifier.show(event);
    expect(made[0].options).toEqual({
      title: '주간 회의',
      body: '10분 뒤 시작 · 10:00–11:00 · 3층',
      silent: false,
    });
    expect(made[0].shown).toBe(true);
    made[0].handlers.click();
    expect(opened).toEqual([
      {
        taskId: 'm1',
        occurrence: {
          recurrenceId: '2026-12-01T10:00',
          startAt: '2026-12-01T10:00',
          endAt: '2026-12-01T11:00',
          overrideId: null,
        },
        alert: { logId: null, at: '2026-12-01T09:50', text: '10분 뒤 시작 · 10:00–11:00 · 3층' },
      },
    ]);
  });

  it('소리를 끄면 소리 없이 띄운다(설정 "알림 소리")', () => {
    const { N, made } = fakeNotification();
    const notifier = createNotifier({ Notification: N, onOpen: () => {}, onOpenMissed: () => {} });
    notifier.show(event, { sound: false });
    notifier.showMissed([event], { sound: false });
    expect(made.map((n) => n.options.silent)).toEqual([true, true]);
    const capture = [];
    createNotifier({ Notification: N, onOpen: () => {}, onOpenMissed: () => {}, capture }).show(
      event,
      { sound: false },
    );
    expect(capture[0].silent).toBe(true);
  });

  it('반복 아닌 일정은 회차 맥락 없이, 지난 알림은 하나로 묶는다', () => {
    expect(openPayload({ ...event, recurrenceId: null })).toMatchObject({
      taskId: 'm1',
      occurrence: null,
    });
    const { N, made } = fakeNotification();
    const missed = [];
    const notifier = createNotifier({
      Notification: N,
      onOpen: () => {},
      onOpenMissed: (n) => missed.push(n),
    });
    notifier.showMissed([event, { ...event, title: '보고서', kind: 'due', dueDate: '2026-12-01' }]);
    expect(made[0].options.title).toBe('지난 알림 2건');
    expect(made[0].options.body).toBe('주간 회의 외 1건. 앱이 꺼져 있던 동안 지난 알림입니다.');
    made[0].handlers.click();
    expect(missed).toEqual([2]);
  });

  it('검사 실행(capture)은 띄우지 않고 모은다', () => {
    const { N, made } = fakeNotification();
    const capture = [];
    const notifier = createNotifier({
      Notification: N,
      onOpen: () => {},
      onOpenMissed: () => {},
      capture,
    });
    notifier.show(event);
    expect(made).toEqual([]);
    expect(capture[0]).toMatchObject({
      title: '주간 회의',
      kind: 'event',
      fireAt: '2026-12-01T09:50',
    });
  });
});

describe('검사용 실행 옵션', () => {
  it('설치본에서는 무시하고, 개발·검사 실행에서만 읽는다', () => {
    const env = { MY_SCHEDULE_TEST_NOTIFY: 'capture', MY_SCHEDULE_TEST_NOW: '2030-03-04T09:00' };
    expect(readReminderTestOptions(env, true)).toEqual({ capture: false, startAt: null });
    const o = readReminderTestOptions(env, false);
    expect(o.capture).toBe(true);
    expect(o.startAt.getHours()).toBe(9);
    expect(
      readReminderTestOptions({ MY_SCHEDULE_TEST_NOW: '2030-03-04' }, false).startAt,
    ).toBeNull();
  });
});

describe('앱 안내', () => {
  it('소리 없이 띄우고, 누르면 앱을 연다', () => {
    const { N, made } = fakeNotification();
    let opened = 0;
    const notifier = createNotifier({
      Notification: N,
      onOpen: () => {},
      onOpenMissed: () => {},
      onOpenApp: () => (opened += 1),
    });
    notifier.notice({ title: '안내', body: '본문' });
    expect(made[0].options).toEqual({ title: '안내', body: '본문', silent: true });
    made[0].handlers.click();
    expect(opened).toBe(1);
  });
});

describe('10분 뒤 다시(8단계)', () => {
  it('기록 id가 있으면 단추를 달고, 단추를 누르면 그 기록을 미룬다', () => {
    const { N, made } = fakeNotification();
    const snoozed = [];
    const opened = [];
    const notifier = createNotifier({
      Notification: N,
      onOpen: (p) => opened.push(p),
      onOpenMissed: () => {},
      onSnooze: (id) => snoozed.push(id),
    });
    notifier.show({ ...event, logId: 'log-1' });
    notifier.show(event);
    expect(made[0].options.actions).toEqual([{ type: 'button', text: '10분 뒤 다시' }]);
    expect(made[1].options.actions).toBeUndefined();
    made[0].handlers.action();
    expect(snoozed).toEqual(['log-1']);
    expect(opened).toEqual([]);
  });

  it('다시 알림은 본문 앞에 "다시 알림"을, 상세 알림 줄에는 다시 알린 시각을', () => {
    const again = {
      ...event,
      logId: 'log-1',
      again: true,
      snoozeUntil: '2026-12-01T10:00',
      minutes: 0,
    };
    expect(openPayload(again).alert).toEqual({
      logId: 'log-1',
      at: '2026-12-01T10:00',
      text: '다시 알림 · 지금 시작 · 10:00–11:00 · 3층',
    });
    const capture = [];
    const snoozed = [];
    const notifier = createNotifier({
      Notification: null,
      onOpen: () => {},
      onOpenMissed: () => {},
      onSnooze: (id) => snoozed.push(id),
      capture,
    });
    notifier.show(again);
    expect(capture[0]).toMatchObject({
      body: '다시 알림 · 지금 시작 · 10:00–11:00 · 3층',
      again: true,
      actions: ['10분 뒤 다시'],
    });
    capture[0].snooze();
    expect(snoozed).toEqual(['log-1']);
  });
});
