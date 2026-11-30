// 반복 선택지 ↔ 규칙 문자열 검사.
import { describe, expect, it } from 'vitest';
import {
  describeRule,
  nthWeekdayOf,
  presetToRule,
  ruleToPreset,
} from '../../../src/shared/rrule-presets.js';

const MON = '2026-11-30T10:00'; // 월요일, 그달 다섯 번째 월요일

describe('선택지 → 규칙', () => {
  it('종류별 규칙', () => {
    expect(presetToRule({ kind: 'daily' }, MON)).toBe('FREQ=DAILY');
    expect(presetToRule({ kind: 'weekdays' }, MON)).toBe('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
    expect(presetToRule({ kind: 'weekly' }, MON)).toBe('FREQ=WEEKLY;BYDAY=MO');
    expect(presetToRule({ kind: 'weekly', weekdays: [3, 1, 0] }, MON)).toBe(
      'FREQ=WEEKLY;BYDAY=MO,WE,SU',
    );
    expect(presetToRule({ kind: 'weekly', interval: 2, weekdays: [2] }, MON)).toBe(
      'FREQ=WEEKLY;INTERVAL=2;BYDAY=TU',
    );
    expect(presetToRule({ kind: 'monthly-day' }, '2026-12-15')).toBe('FREQ=MONTHLY;BYMONTHDAY=15');
    expect(presetToRule({ kind: 'monthly-nth' }, '2026-12-08')).toBe('FREQ=MONTHLY;BYDAY=2TU');
    expect(presetToRule({ kind: 'monthly-nth' }, MON)).toBe('FREQ=MONTHLY;BYDAY=-1MO');
    expect(presetToRule({ kind: 'monthly-last' }, MON)).toBe('FREQ=MONTHLY;BYMONTHDAY=-1');
    expect(presetToRule({ kind: 'yearly' }, MON)).toBe('FREQ=YEARLY');
  });

  it('끝: 날짜까지(그날 포함)·횟수', () => {
    expect(presetToRule({ kind: 'daily', end: { type: 'until', until: '2026-12-31' } }, MON)).toBe(
      'FREQ=DAILY;UNTIL=20261231T235959',
    );
    expect(presetToRule({ kind: 'daily', end: { type: 'count', count: 10 } }, MON)).toBe(
      'FREQ=DAILY;COUNT=10',
    );
  });

  it('모르는 종류는 거절', () => {
    expect(() => presetToRule({ kind: 'hourly' }, MON)).toThrow('반복 종류');
  });

  it('N번째 요일: 다섯 번째는 마지막(-1)', () => {
    expect(nthWeekdayOf('2026-12-01')).toBe(1);
    expect(nthWeekdayOf('2026-12-28')).toBe(4);
    expect(nthWeekdayOf('2026-12-29')).toBe(-1);
  });
});

describe('규칙 → 선택지(왕복)', () => {
  const cases = [
    { kind: 'daily', interval: 1, end: { type: 'never' } },
    { kind: 'daily', interval: 3, end: { type: 'count', count: 5 } },
    { kind: 'weekdays', end: { type: 'never' } },
    { kind: 'weekly', interval: 1, weekdays: [1, 3], end: { type: 'until', until: '2027-01-31' } },
    { kind: 'weekly', interval: 2, weekdays: [1], end: { type: 'never' } },
    { kind: 'monthly-day', interval: 1, end: { type: 'never' } },
    { kind: 'monthly-nth', interval: 1, end: { type: 'never' } },
    { kind: 'monthly-last', interval: 1, end: { type: 'never' } },
    { kind: 'yearly', interval: 1, end: { type: 'never' } },
  ];
  for (const preset of cases) {
    it(`${preset.kind} ${JSON.stringify(preset.end)}`, () => {
      expect(ruleToPreset(presetToRule(preset, MON), MON)).toEqual(preset);
    });
  }

  it('선택지로 나타낼 수 없는 규칙은 null', () => {
    expect(ruleToPreset('FREQ=MONTHLY;BYMONTHDAY=3', MON)).toBeNull();
    expect(ruleToPreset('FREQ=MONTHLY;BYSETPOS=1;BYDAY=MO', MON)).toBeNull();
    expect(ruleToPreset('FREQ=YEARLY;BYMONTH=3', MON)).toBeNull();
    expect(ruleToPreset('잘못된 규칙', MON)).toBeNull();
  });
});

describe('규칙 문구', () => {
  it('짧은 한국어 문구', () => {
    expect(describeRule('FREQ=DAILY', MON)).toBe('매일');
    expect(describeRule('FREQ=DAILY;INTERVAL=3', MON)).toBe('3일마다');
    expect(describeRule('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', MON)).toBe('평일');
    expect(describeRule('FREQ=WEEKLY;BYDAY=MO,WE', MON)).toBe('매주 월·수');
    expect(describeRule('FREQ=WEEKLY;INTERVAL=2;BYDAY=TU', MON)).toBe('격주 화');
    expect(describeRule('FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=10', MON)).toBe('매월 말, 10회');
    expect(describeRule('FREQ=MONTHLY;BYDAY=2TU', '2026-12-08')).toBe('매월 2번째 화요일');
    expect(describeRule('FREQ=MONTHLY;BYDAY=-1MO', MON)).toBe('매월 마지막 월요일');
    expect(describeRule('FREQ=MONTHLY;BYMONTHDAY=30;UNTIL=20270331T235959', MON)).toBe(
      '매월 30일, 3월 31일까지',
    );
    expect(describeRule('FREQ=YEARLY', MON)).toBe('매년 11월 30일');
    expect(describeRule('FREQ=YEARLY;BYMONTH=3', MON)).toBe('반복');
  });
});
