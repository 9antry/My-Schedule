// 달력 계산 공용 함수 검사(메인 일정 캘린더·날짜 고르기 팝업이 같이 쓴다).
import { describe, expect, it } from 'vitest';
import {
  addMonths,
  daysInMonth,
  formatFullDate,
  formatLongDate,
  formatYearMonth,
  monthGrid,
  shiftMonth,
  weekdayOf,
} from '../../../src/shared/dates.js';

describe('monthGrid', () => {
  it('일요일부터 42칸을 만든다', () => {
    const days = monthGrid('2026-11');
    expect(days).toHaveLength(42);
    expect(days[0]).toBe('2026-11-01'); // 2026-11-01은 일요일
    expect(days[41]).toBe('2026-12-12');
  });

  it('앞뒤 달 날짜로 채우고 해가 바뀌어도 맞다', () => {
    const days = monthGrid('2027-01');
    expect(days[0]).toBe('2026-12-27');
    expect(days).toContain('2027-01-31');
    expect(days[41]).toBe('2027-02-06');
  });

  it('토요일에 시작하는 달도 첫 줄에 1일이 있다', () => {
    const days = monthGrid('2026-08'); // 2026-08-01은 토요일
    expect(days[6]).toBe('2026-08-01');
    expect(days[0]).toBe('2026-07-26');
  });
});

describe('weekdayOf', () => {
  it('요일 번호를 돌려준다(0 = 일요일)', () => {
    expect(weekdayOf('2026-11-28')).toBe(6);
    expect(weekdayOf('2026-11-29')).toBe(0);
  });
});

describe('shiftMonth·daysInMonth·addMonths', () => {
  it('달을 앞뒤로 옮기고 해를 넘긴다', () => {
    expect(shiftMonth('2026-11', 1)).toBe('2026-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-11', -12)).toBe('2025-11');
  });

  it('달의 날 수(윤년 2월 포함)', () => {
    expect(daysInMonth('2026-02')).toBe(28);
    expect(daysInMonth('2028-02')).toBe(29);
    expect(daysInMonth('2026-11')).toBe(30);
  });

  it('날짜를 달 단위로 옮기고, 없는 날이면 그달 마지막 날로', () => {
    expect(addMonths('2026-11-28', 1)).toBe('2026-12-28');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-03-31', -1)).toBe('2028-02-29');
    expect(addMonths('2026-11-15', -12)).toBe('2025-11-15');
  });
});

describe('날짜 글', () => {
  it('연월·긴 날짜·전체 날짜', () => {
    expect(formatYearMonth('2026-11')).toBe('2026년 11월');
    expect(formatLongDate('2026-11-28')).toBe('11월 28일 토요일');
    expect(formatFullDate('2026-11-28')).toBe('2026년 11월 28일 토요일');
  });
});
