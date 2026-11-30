// 알림 시각 계산 검사(v0.2 1단계, 계획 5.1).
import { describe, expect, it } from 'vitest';
import {
  REMINDER_DEFAULTS,
  formatLead,
  minutesFor,
  nextFireAt,
  reminderBody,
  reminderFireTimes,
  toLocalDate,
} from '../../../src/shared/reminders.js';

const S = REMINDER_DEFAULTS;
const fire = (data, from, to, settings) =>
  reminderFireTimes(data, from, to, settings).map(
    (r) => `${r.taskId}@${r.occurrenceKey}>${r.fireAt}`,
  );

/** 매주 월·수 10:00~11:00(2026-11-30 월요일 시작) */
const weekly = {
  id: 'm1',
  title: '주간 회의',
  startAt: '2026-11-30T10:00',
  endAt: '2026-11-30T11:00',
  location: '3층',
  rrule: 'FREQ=WEEKLY;BYDAY=MO,WE',
  reminderMinutes: null,
};

describe('미리 알림 분', () => {
  it('비어 있으면 기본값(시간 일정 10분, 할 일 0), -1이면 알리지 않음', () => {
    expect(minutesFor({ reminderMinutes: null }, 'event', S)).toBe(10);
    expect(minutesFor({}, 'due', S)).toBe(0);
    expect(minutesFor({ reminderMinutes: 30 }, 'event', S)).toBe(30);
    expect(minutesFor({ reminderMinutes: 0 }, 'event', S)).toBe(0);
    expect(minutesFor({ reminderMinutes: -1 }, 'event', S)).toBeNull();
  });
});

describe('시간 일정', () => {
  it('단발: 시작 10분 전(Q1), 범위 [from, to)', () => {
    const one = { id: 'a', title: '미팅', startAt: '2026-12-01T13:00', endAt: '2026-12-01T14:00' };
    expect(fire({ events: [one] }, '2026-12-01T00:00', '2026-12-02T00:00')).toEqual([
      'a@2026-12-01T13:00>2026-12-01T12:50',
    ]);
    expect(fire({ events: [one] }, '2026-12-01T12:50', '2026-12-01T12:51')).toHaveLength(1);
    expect(fire({ events: [one] }, '2026-12-01T12:51', '2026-12-02T00:00')).toEqual([]);
    expect(fire({ events: [one] }, '2026-12-01T00:00', '2026-12-01T12:50')).toEqual([]);
  });

  it('반복 회차마다(Q9 모든 회차 같은 값), 자정 넘김', () => {
    expect(fire({ events: [weekly] }, '2026-11-30T00:00', '2026-12-03T00:00')).toEqual([
      'm1@2026-11-30T10:00>2026-11-30T09:50',
      'm1@2026-12-02T10:00>2026-12-02T09:50',
    ]);
    const midnight = {
      id: 'n',
      title: '야간',
      startAt: '2026-12-01T00:05',
      endAt: '2026-12-01T01:00',
      reminderMinutes: 30,
    };
    expect(fire({ events: [midnight] }, '2026-11-30T23:00', '2026-12-01T00:00')).toEqual([
      'n@2026-12-01T00:05>2026-11-30T23:35',
    ]);
  });

  it('범위 끝 뒤 하루 넘게 남은 회차도 1일 전 알림이면 잡는다', () => {
    const early = { ...weekly, id: 'd', reminderMinutes: 1440 };
    expect(fire({ events: [early] }, '2026-12-01T00:00', '2026-12-01T12:00')).toEqual([
      'd@2026-12-02T10:00>2026-12-01T10:00',
    ]);
  });

  it('바꾼 회차는 바뀐 시각·자기 값, 키는 원래 회차. 뺀 회차는 알리지 않음', () => {
    const override = {
      id: 'o1',
      title: '회의(옮김)',
      recurrenceParentId: 'm1',
      recurrenceId: '2026-12-02T10:00',
      startAt: '2026-12-02T15:00',
      endAt: '2026-12-02T16:00',
      reminderMinutes: 60,
    };
    const list = reminderFireTimes(
      {
        events: [weekly, override],
        exceptions: [{ taskId: 'm1', recurrenceId: '2026-11-30T10:00' }],
      },
      '2026-11-30T00:00',
      '2026-12-03T00:00',
    );
    expect(list.map((r) => [r.occurrenceKey, r.fireAt, r.title, r.overrideId])).toEqual([
      ['2026-12-02T10:00', '2026-12-02T14:00', '회의(옮김)', 'o1'],
    ]);
  });

  it('알림 끔(-1)·지운 일정·전체 끔은 없음', () => {
    const range = ['2026-11-30T00:00', '2026-12-03T00:00'];
    expect(fire({ events: [{ ...weekly, reminderMinutes: -1 }] }, ...range)).toEqual([]);
    expect(fire({ events: [{ ...weekly, deletedAt: 'x' }] }, ...range)).toEqual([]);
    expect(fire({ events: [weekly] }, ...range, { ...S, enabled: false })).toEqual([]);
  });

  it('종일 일정: 시작일 09:00 기준(Q3) − 미리 알림, 이틀째는 다시 울리지 않음', () => {
    const allDay = {
      id: 'w',
      title: '워크숍',
      startAt: '2026-12-03',
      endAt: '2026-12-04',
      allDay: true,
    };
    expect(fire({ events: [allDay] }, '2026-12-03T00:00', '2026-12-04T00:00')).toEqual([
      'w@2026-12-03>2026-12-03T08:50',
    ]);
    expect(fire({ events: [allDay] }, '2026-12-04T00:00', '2026-12-05T00:00')).toEqual([]);
  });
});

describe('할 일 일정', () => {
  const todo = (extra = {}) => ({
    id: 't',
    title: '보고서',
    status: 'todo',
    dueDate: '2026-12-04',
    ...extra,
  });

  it('마감 당일 09:00(Q2), 1일 전이면 전날 09:00', () => {
    expect(fire({ todos: [todo()] }, '2026-12-04T00:00', '2026-12-05T00:00')).toEqual([
      't@2026-12-04>2026-12-04T09:00',
    ]);
    expect(
      fire({ todos: [todo({ reminderMinutes: 1440 })] }, '2026-12-03T00:00', '2026-12-04T00:00'),
    ).toEqual(['t@2026-12-04>2026-12-03T09:00']);
  });

  it('진행 중도 받고(Q10), 완료·지움·마감 없음·시간 일정은 할 일로 보지 않는다', () => {
    const range = ['2026-12-04T00:00', '2026-12-05T00:00'];
    expect(fire({ todos: [todo({ status: 'doing' })] }, ...range)).toHaveLength(1);
    expect(fire({ todos: [todo({ status: 'done' })] }, ...range)).toEqual([]);
    expect(fire({ todos: [todo({ deletedAt: 'x' })] }, ...range)).toEqual([]);
    expect(fire({ todos: [todo({ dueDate: null })] }, ...range)).toEqual([]);
    expect(fire({ todos: [todo({ startAt: '2026-12-04T10:00' })] }, ...range)).toEqual([]);
  });

  it('설정한 기준 시각을 따른다', () => {
    expect(
      fire({ todos: [todo()] }, '2026-12-04T00:00', '2026-12-05T00:00', {
        ...S,
        dueTime: '08:30',
      }),
    ).toEqual(['t@2026-12-04>2026-12-04T08:30']);
  });
});

describe('도우미', () => {
  it('시각 순서로 섞고, 다음 알림 시각을 고른다', () => {
    const list = reminderFireTimes(
      {
        events: [weekly],
        todos: [{ id: 't', title: '보고', status: 'todo', dueDate: '2026-11-30' }],
      },
      '2026-11-30T00:00',
      '2026-12-01T00:00',
    );
    expect(list.map((r) => r.fireAt)).toEqual(['2026-11-30T09:00', '2026-11-30T09:50']);
    expect(nextFireAt(list, '2026-11-30T09:01')).toBe('2026-11-30T09:50');
    expect(nextFireAt(list, '2026-11-30T10:00')).toBeNull();
  });

  it('로컬 Date와 알림 문구', () => {
    const d = toLocalDate('2026-12-01T13:05');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([
      2026, 11, 1, 13, 5,
    ]);
    const [r] = reminderFireTimes({ events: [weekly] }, '2026-11-30T00:00', '2026-11-30T23:59');
    expect(reminderBody(r)).toBe('10분 뒤 시작 · 10:00–11:00 · 3층');
    expect(reminderBody({ ...r, minutes: 0 })).toBe('지금 시작 · 10:00–11:00 · 3층');
    expect(reminderBody({ kind: 'due', fireAt: '2026-12-04T09:00', dueDate: '2026-12-04' })).toBe(
      '오늘 마감',
    );
    expect(reminderBody({ kind: 'due', fireAt: '2026-12-03T09:00', dueDate: '2026-12-04' })).toBe(
      '12월 4일 마감',
    );
    expect(reminderBody({ kind: 'event', allDay: true, location: '연수원' })).toBe('종일 · 연수원');
    expect([formatLead(10), formatLead(60), formatLead(1440), formatLead(90)]).toEqual([
      '10분',
      '1시간',
      '1일',
      '90분',
    ]);
  });
});
