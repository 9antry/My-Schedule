// 일정 상세 미리 알림 선택지·알림 시각 안내 검사(v0.2 5단계).
import { describe, expect, it } from 'vitest';
import {
  dueReminderOptions,
  eventReminderOptions,
  fitReminder,
  reminderHint,
} from '../../../src/renderer/components/reminder-options.js';
import { REMINDER_DEFAULTS } from '../../../src/shared/reminders.js';

const S = REMINDER_DEFAULTS;
const event = (extra = {}) => ({
  timed: true,
  allDay: false,
  start: '2026-12-02T10:00',
  dueDate: '',
  reminder: 'default',
  repeating: false,
  ...extra,
});
const todo = (extra = {}) => ({
  timed: false,
  allDay: false,
  start: '',
  dueDate: '2026-12-04',
  reminder: 'default',
  repeating: false,
  ...extra,
});

describe('선택지', () => {
  it('시간 일정: 기본값에 설정 값을 보이고, 정시·분·시간·일 전', () => {
    const labels = eventReminderOptions(S).map(([, l]) => l);
    expect(labels).toEqual([
      '기본값(10분 전)',
      '알림 없음',
      '정시',
      '5분 전',
      '10분 전',
      '15분 전',
      '30분 전',
      '1시간 전',
      '1일 전',
    ]);
    expect(eventReminderOptions({ ...S, eventMinutes: 0 })[0][1]).toBe('기본값(정시)');
  });

  it('할 일: 마감 당일 기준 시각 또는 1일 전', () => {
    expect(dueReminderOptions({ ...S, dueTime: '08:30' })).toEqual([
      ['default', '기본값(마감 당일 08:30)'],
      ['-1', '알림 없음'],
      ['0', '마감 당일 08:30'],
      ['1440', '1일 전(전날 08:30)'],
    ]);
  });

  it('종류를 바꾸면 없는 값은 기본값으로', () => {
    expect(fitReminder('30', false, S)).toBe('default');
    expect(fitReminder('1440', false, S)).toBe('1440');
    expect(fitReminder('-1', true, S)).toBe('-1');
  });
});

describe('알림 시각 안내', () => {
  it('시간 일정: 기본 10분 전, 고른 값, 반복이면 회차마다', () => {
    expect(reminderHint(event(), S)).toEqual({ text: '알림: 12월 2일 09:50', off: false });
    expect(reminderHint(event({ reminder: '1440' }), S).text).toBe('알림: 12월 1일 10:00');
    expect(reminderHint(event({ repeating: true }), S).text).toBe(
      '알림: 12월 2일 09:50 · 반복 회차마다',
    );
  });

  it('종일 일정은 기준 시각에서 뺀다', () => {
    const hint = reminderHint(event({ allDay: true, start: '2026-12-02' }), {
      ...S,
      allDayTime: '08:00',
    });
    expect(hint.text).toBe('알림: 12월 2일 07:50');
  });

  it('할 일: 마감 당일 기준 시각, 1일 전이면 전날', () => {
    expect(reminderHint(todo(), S).text).toBe('알림: 12월 4일 09:00');
    expect(reminderHint(todo({ reminder: '1440' }), S).text).toBe('알림: 12월 3일 09:00');
  });

  it('알림 없음·전체 끔·날짜 없음은 그 사정을 알린다', () => {
    expect(reminderHint(event({ reminder: '-1' }), S)).toEqual({
      text: '이 일정은 알리지 않습니다.',
      off: true,
    });
    expect(reminderHint(event(), { ...S, enabled: false }).off).toBe(true);
    expect(reminderHint(todo({ dueDate: '' }), S).text).toBe('마감일을 정하면 마감 날 알립니다.');
    expect(reminderHint(event({ start: '' }), S).off).toBe(true);
  });
});
