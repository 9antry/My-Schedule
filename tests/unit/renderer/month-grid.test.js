// 검토 수정 3 검사: 캘린더 6주 칸 계산.
import { describe, expect, it } from 'vitest';
import { monthGrid } from '../../../src/renderer/pages/MainPage.jsx';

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
});
