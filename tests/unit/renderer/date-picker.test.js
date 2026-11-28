// 날짜 고르기 팝업의 키보드 이동 검사.
import { describe, expect, it } from 'vitest';
import { nextFocusDate } from '../../../src/renderer/components/ui/DatePicker.jsx';

describe('nextFocusDate', () => {
  const from = '2026-11-28'; // 토요일
  it('화살표: 하루·한 주', () => {
    expect(nextFocusDate(from, { key: 'ArrowLeft' })).toBe('2026-11-27');
    expect(nextFocusDate(from, { key: 'ArrowRight' })).toBe('2026-11-29');
    expect(nextFocusDate(from, { key: 'ArrowUp' })).toBe('2026-11-21');
    expect(nextFocusDate(from, { key: 'ArrowDown' })).toBe('2026-12-05');
  });

  it('Home·End: 그 주의 일요일·토요일', () => {
    expect(nextFocusDate('2026-11-25', { key: 'Home' })).toBe('2026-11-22');
    expect(nextFocusDate('2026-11-25', { key: 'End' })).toBe('2026-11-28');
  });

  it('PageUp·PageDown: 한 달, Shift는 한 해. 없는 날은 그달 마지막 날', () => {
    expect(nextFocusDate(from, { key: 'PageDown' })).toBe('2026-12-28');
    expect(nextFocusDate(from, { key: 'PageUp' })).toBe('2026-10-28');
    expect(nextFocusDate('2026-01-31', { key: 'PageDown' })).toBe('2026-02-28');
    expect(nextFocusDate(from, { key: 'PageDown', shiftKey: true })).toBe('2027-11-28');
  });

  it('다른 키는 옮기지 않는다', () => {
    expect(nextFocusDate(from, { key: 'Enter' })).toBeNull();
    expect(nextFocusDate(from, { key: 'a' })).toBeNull();
  });
});
