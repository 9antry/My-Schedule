// 시간 일정 시각 다루기 검사(유동 시각, 계획 2026-11-30-calendar-events 5.2).
import { describe, expect, it } from 'vitest';
import {
  addMinutes,
  combineDateTime,
  compareEvents,
  dateOf,
  diffMinutes,
  eventDates,
  eventSpan,
  isValidDateTime,
  localDateTimeString,
  overlapsDates,
  timeOf,
  weekDates,
  weekStart,
} from '../../../src/shared/time.js';

describe('시각 형식', () => {
  it('실제 있는 날짜·시각만 받는다', () => {
    expect(isValidDateTime('2026-11-30T10:00')).toBe(true);
    expect(isValidDateTime('2028-02-29T23:59')).toBe(true);
    for (const bad of [
      '2026-11-30',
      '2026-11-30T24:00',
      '2026-11-30T10:60',
      '2026-02-29T10:00',
      '2026-11-30 10:00',
      '2026-11-30T10:00Z',
      '2026-11-30T10:00:00',
      null,
      1,
    ]) {
      expect(isValidDateTime(bad), String(bad)).toBe(false);
    }
  });

  it('날짜·시각 나누기와 합치기', () => {
    expect(dateOf('2026-11-30T10:05')).toBe('2026-11-30');
    expect(timeOf('2026-11-30T10:05')).toBe('10:05');
    expect(timeOf('2026-11-30')).toBe('');
    expect(combineDateTime('2026-11-30', '09:30')).toBe('2026-11-30T09:30');
  });

  it('지금 로컬 시각', () => {
    expect(localDateTimeString(new Date(2026, 10, 30, 7, 3))).toBe('2026-11-30T07:03');
  });
});

describe('시각 계산(PC 시간대와 무관)', () => {
  it('분 더하기: 자정·월말·윤년을 넘긴다', () => {
    expect(addMinutes('2026-11-30T23:30', 45)).toBe('2026-12-01T00:15');
    expect(addMinutes('2028-02-28T23:00', 120)).toBe('2028-02-29T01:00');
    expect(addMinutes('2026-12-31T23:59', 1)).toBe('2027-01-01T00:00');
    expect(addMinutes('2026-03-01T00:00', -1)).toBe('2026-02-28T23:59');
  });

  it('분 차이, 날짜만 주면 0시', () => {
    expect(diffMinutes('2026-11-30T11:30', '2026-11-30T10:00')).toBe(90);
    expect(diffMinutes('2026-12-02', '2026-11-30')).toBe(2880);
    // 일광 절약 시간이 있는 지역이어도 하루는 1440분이다(유동 시각)
    expect(diffMinutes('2026-03-09T00:00', '2026-03-08T00:00')).toBe(1440);
  });

  it('주 시작은 일요일', () => {
    expect(weekStart('2026-11-30')).toBe('2026-11-29');
    expect(weekStart('2026-11-29')).toBe('2026-11-29');
    expect(weekDates('2026-12-31')).toEqual([
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });
});

describe('일정이 걸친 날짜·범위', () => {
  it('종일 일정은 종료 날짜까지 포함한다', () => {
    const e = { startAt: '2026-11-30', endAt: '2026-12-02', allDay: true };
    expect(eventSpan(e)).toEqual({ start: '2026-11-30T00:00', end: '2026-12-03T00:00' });
    expect(eventDates(e)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02']);
  });

  it('자정을 넘는 일정은 이틀, 0시에 끝나면 하루', () => {
    expect(eventDates({ startAt: '2026-11-30T22:00', endAt: '2026-12-01T02:00' })).toEqual([
      '2026-11-30',
      '2026-12-01',
    ]);
    expect(eventDates({ startAt: '2026-11-30T23:00', endAt: '2026-12-01T00:00' })).toEqual([
      '2026-11-30',
    ]);
    expect(eventDates({ startAt: '2026-11-30T10:00', endAt: '2026-11-30T10:00' })).toEqual([
      '2026-11-30',
    ]);
  });

  it('날짜 범위와 겹치는지', () => {
    const late = { startAt: '2026-11-30T22:00', endAt: '2026-12-01T02:00' };
    expect(overlapsDates(late, '2026-12-01', '2026-12-01')).toBe(true);
    expect(overlapsDates(late, '2026-12-02', '2026-12-05')).toBe(false);
    const toMidnight = { startAt: '2026-11-30T23:00', endAt: '2026-12-01T00:00' };
    expect(overlapsDates(toMidnight, '2026-12-01', '2026-12-01')).toBe(false);
    const point = { startAt: '2026-12-01T00:00', endAt: '2026-12-01T00:00' };
    expect(overlapsDates(point, '2026-12-01', '2026-12-01')).toBe(true);
    expect(overlapsDates(point, '2026-11-30', '2026-11-30')).toBe(false);
    const allDay = { startAt: '2026-12-01', endAt: '2026-12-01', allDay: true };
    expect(overlapsDates(allDay, '2026-12-01', '2026-12-01')).toBe(true);
    expect(overlapsDates(allDay, '2026-12-02', '2026-12-02')).toBe(false);
  });

  it('정렬: 종일 먼저, 그다음 시작·끝 시각', () => {
    const list = [
      { id: 'b', startAt: '2026-12-01T09:00', endAt: '2026-12-01T11:00' },
      { id: 'c', startAt: '2026-12-01T09:00', endAt: '2026-12-01T10:00' },
      { id: 'a', startAt: '2026-12-01', endAt: '2026-12-01', allDay: true },
      { id: 'z', startAt: '2026-12-01T00:00', endAt: '2026-12-01T01:00' },
    ];
    expect(list.sort(compareEvents).map((e) => e.id)).toEqual(['a', 'z', 'c', 'b']);
  });
});
