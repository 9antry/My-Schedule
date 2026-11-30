// 일정 상세 입력칸 ↔ 저장 값, 반복 회차 범위별 값 검사(D15 4단계).
import { describe, expect, it } from 'vitest';
import {
  EMPTY_DRAFT,
  draftToInput,
  repeatToRule,
  scopePatch,
  toDraft,
} from '../../../src/renderer/components/task-draft.js';

const catchFields = (fn) => {
  try {
    fn();
  } catch (e) {
    return e.fields;
  }
  throw new Error('오류가 나지 않았습니다.');
};

const timed = (extra = {}) => ({
  ...EMPTY_DRAFT,
  title: '주간 회의',
  timed: true,
  eventStartDate: '2026-11-30',
  eventStartTime: '10:00',
  eventEndDate: '2026-11-30',
  eventEndTime: '11:00',
  ...extra,
});

describe('draftToInput: 시간 일정', () => {
  it('시작·종료 시각, 장소를 저장 값으로 바꾸고 할 일 칸은 비운다(상태는 대기, Q1)', () => {
    const input = draftToInput(
      timed({ location: ' 3층 ', status: 'doing', dueDate: '2026-12-01' }),
    );
    expect(input).toMatchObject({
      title: '주간 회의',
      startAt: '2026-11-30T10:00',
      endAt: '2026-11-30T11:00',
      allDay: false,
      location: '3층',
      status: 'todo',
      startDate: null,
      dueDate: null,
      rrule: null,
    });
  });

  it('종일은 날짜만, 종료 날짜가 비면 시작 날짜', () => {
    expect(draftToInput(timed({ allDay: true, eventEndDate: '' }))).toMatchObject({
      allDay: true,
      startAt: '2026-11-30',
      endAt: '2026-11-30',
    });
  });

  it('종료가 시작보다 이르면 종료 칸 오류, 제목이 비어도 같이 알린다', () => {
    const fields = catchFields(() => draftToInput(timed({ title: '', eventEndTime: '09:00' })));
    expect(fields).toHaveProperty('title');
    expect(fields.endAt).toMatch('종료가 시작보다');
  });

  it('시작 날짜·시각이 없으면 알린다', () => {
    expect(catchFields(() => draftToInput(timed({ eventStartDate: '' })))).toHaveProperty(
      'startAt',
    );
    expect(catchFields(() => draftToInput(timed({ eventStartTime: '' })))).toHaveProperty(
      'startAt',
    );
  });
});

describe('draftToInput: 할 일 일정과 반복', () => {
  it('시간 지정 끔이면 시간 일정 칸을 비운다', () => {
    const input = draftToInput({
      ...EMPTY_DRAFT,
      title: '보고서',
      dueDate: '2026-12-04',
      location: '남은 값',
      eventStartDate: '2026-11-30',
    });
    expect(input).toMatchObject({ startAt: null, endAt: null, allDay: false, location: null });
  });

  it('반복 할 일은 마감일이 있어야 한다(D5)', () => {
    const fields = catchFields(() =>
      draftToInput({
        ...EMPTY_DRAFT,
        title: 'x',
        repeat: { ...EMPTY_DRAFT.repeat, kind: 'weekly' },
      }),
    );
    expect(fields).toHaveProperty('rrule');
    const ok = draftToInput({
      ...EMPTY_DRAFT,
      title: '주간 보고',
      dueDate: '2026-12-04',
      repeat: { ...EMPTY_DRAFT.repeat, kind: 'weekly' },
    });
    expect(ok.rrule).toBe('FREQ=WEEKLY;BYDAY=FR');
  });

  it('반복 선택지·요일·끝을 규칙으로 바꾼다', () => {
    const r = (repeat) => repeatToRule({ ...EMPTY_DRAFT.repeat, ...repeat }, '2026-11-30T10:00');
    expect(r({ kind: 'weekly', weekdays: [1, 3] })).toBe('FREQ=WEEKLY;BYDAY=MO,WE');
    expect(r({ kind: 'biweekly', weekdays: [2] })).toBe('FREQ=WEEKLY;INTERVAL=2;BYDAY=TU');
    expect(r({ kind: 'monthly-last', endType: 'count', count: '6' })).toBe(
      'FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=6',
    );
    expect(r({ kind: 'daily', endType: 'until', until: '2026-12-31' })).toBe(
      'FREQ=DAILY;UNTIL=20261231T235959',
    );
    expect(r({ kind: 'custom', custom: 'FREQ=YEARLY;BYMONTH=3' })).toBe('FREQ=YEARLY;BYMONTH=3');
    expect(r({ kind: '' })).toBeNull();
    expect(() => r({ kind: 'daily', endType: 'until', until: '' })).toThrow();
    expect(() => r({ kind: 'daily', endType: 'count', count: '0' })).toThrow();
  });
});

describe('toDraft', () => {
  const master = {
    title: '주간 회의',
    status: 'todo',
    priority: 2,
    startAt: '2026-11-30T10:00',
    endAt: '2026-11-30T11:00',
    allDay: false,
    location: '3층',
    rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;COUNT=10',
    tagIds: [],
  };

  it('저장된 시간 일정과 반복 규칙을 입력칸으로', () => {
    expect(toDraft(master)).toMatchObject({
      timed: true,
      eventStartDate: '2026-11-30',
      eventStartTime: '10:00',
      eventEndTime: '11:00',
      location: '3층',
      repeat: { kind: 'weekly', weekdays: [1, 3], endType: 'count', count: '10' },
    });
  });

  it('회차로 열면 그 회차의 시각을 보인다', () => {
    const d = toDraft(master, { startAt: '2026-12-02T10:00', endAt: '2026-12-02T11:00' });
    expect(d).toMatchObject({ eventStartDate: '2026-12-02', eventStartTime: '10:00' });
  });

  it('선택지로 나타낼 수 없는 규칙은 그대로 유지한다', () => {
    expect(toDraft({ ...master, rrule: 'FREQ=YEARLY;BYMONTH=3' }).repeat).toMatchObject({
      kind: 'custom',
      custom: 'FREQ=YEARLY;BYMONTH=3',
    });
  });

  it('왕복: 저장 값 → 입력칸 → 저장 값', () => {
    const input = draftToInput(toDraft(master));
    expect(input).toMatchObject({
      startAt: master.startAt,
      endAt: master.endAt,
      rrule: master.rrule,
      location: '3층',
    });
  });
});

describe('scopePatch', () => {
  const master = { startAt: '2026-11-30T10:00', allDay: false };
  const input = {
    title: '회의',
    startAt: '2026-12-02T14:00',
    endAt: '2026-12-02T15:30',
    rrule: 'FREQ=WEEKLY;BYDAY=MO,WE',
  };
  it('이 일정만: 반복 규칙은 보내지 않는다', () => {
    expect(
      scopePatch(input, { scope: 'this', occurrenceStart: '2026-12-02T10:00', master }),
    ).toEqual({
      title: '회의',
      startAt: '2026-12-02T14:00',
      endAt: '2026-12-02T15:30',
    });
  });

  it('이후 모두: 그대로(고른 회차부터 새 원본)', () => {
    expect(
      scopePatch(input, { scope: 'following', occurrenceStart: '2026-12-02T10:00', master }),
    ).toBe(input);
  });

  it('모두: 회차에서 옮긴 만큼 원본 첫 회차를 옮기고 길이는 새 값', () => {
    expect(
      scopePatch(input, { scope: 'all', occurrenceStart: '2026-12-02T10:00', master }),
    ).toMatchObject({
      startAt: '2026-11-30T14:00',
      endAt: '2026-11-30T15:30',
      rrule: input.rrule,
    });
    const allDay = scopePatch(
      { allDay: true, startAt: '2026-12-03', endAt: '2026-12-04' },
      {
        scope: 'all',
        occurrenceStart: '2026-12-02',
        master: { startAt: '2026-11-25', allDay: true },
      },
    );
    expect(allDay).toMatchObject({ startAt: '2026-11-26', endAt: '2026-11-27' });
  });
});

describe('미리 알림(v0.2)', () => {
  it('기본값은 null, 고른 값은 분으로 저장한다', () => {
    expect(draftToInput(timed()).reminderMinutes).toBeNull();
    expect(draftToInput(timed({ reminder: '30' })).reminderMinutes).toBe(30);
    expect(draftToInput(timed({ reminder: '-1' })).reminderMinutes).toBe(-1);
  });

  it('저장된 값을 입력칸으로', () => {
    const base = { title: 'a', status: 'todo', priority: 2, dueDate: '2026-12-04', tagIds: [] };
    expect(toDraft(base).reminder).toBe('default');
    expect(toDraft({ ...base, reminderMinutes: null }).reminder).toBe('default');
    expect(toDraft({ ...base, reminderMinutes: 1440 }).reminder).toBe('1440');
    expect(toDraft({ ...base, reminderMinutes: 0 }).reminder).toBe('0');
  });
});
