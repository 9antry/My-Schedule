// 단계 3 검사: 날짜 도구.
import { describe, expect, it } from 'vitest';
import {
  addDays,
  diffDays,
  formatMonthDay,
  isValidDateString,
  localDateString,
} from '../../../src/shared/dates.js';

describe('dates', () => {
  it('실제 있는 날짜만 받는다', () => {
    expect(isValidDateString('2026-11-28')).toBe(true);
    expect(isValidDateString('2028-02-29')).toBe(true);
    expect(isValidDateString('2026-02-29')).toBe(false);
    expect(isValidDateString('2026-13-01')).toBe(false);
    expect(isValidDateString('2026-1-1')).toBe(false);
    expect(isValidDateString(20261128)).toBe(false);
  });

  it('로컬 날짜를 만든다(자정 직전·직후)', () => {
    expect(localDateString(new Date(2026, 10, 28, 23, 59, 59))).toBe('2026-11-28');
    expect(localDateString(new Date(2026, 10, 29, 0, 0, 0))).toBe('2026-11-29');
  });

  it('날짜를 더하고 뺀다(달·해 넘김 포함)', () => {
    expect(addDays('2026-11-28', 7)).toBe('2026-12-05');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(diffDays('2026-12-05', '2026-11-28')).toBe(7);
    expect(diffDays('2026-11-26', '2026-11-28')).toBe(-2);
  });

  it('M월 D일로 보여 준다', () => {
    expect(formatMonthDay('2026-01-05')).toBe('1월 5일');
    expect(formatMonthDay('')).toBe('');
  });
});
