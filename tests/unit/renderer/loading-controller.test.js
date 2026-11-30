// 단계 2 검사: 스켈레톤 표시 지연(150ms)과 최소 유지(300ms).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createLoadingController,
  SKELETON_MIN_VISIBLE_MS,
  SKELETON_SHOW_DELAY_MS,
} from '../../../src/renderer/hooks/loading-controller.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** 표시 변화 기록과 컨트롤러를 만든다. */
function setup() {
  const changes = [];
  const done = vi.fn();
  const c = createLoadingController({ onChange: (v) => changes.push(v), now: () => Date.now() });
  return { c, changes, done };
}

describe('createLoadingController', () => {
  it('프로토타입 A 승인 값은 150ms·300ms다', () => {
    expect(SKELETON_SHOW_DELAY_MS).toBe(150);
    expect(SKELETON_MIN_VISIBLE_MS).toBe(300);
  });

  it('150ms 안에 끝나면 스켈레톤을 띄우지 않고 바로 끝낸다', () => {
    const { c, changes, done } = setup();
    c.start();
    vi.advanceTimersByTime(149);
    c.finish(done);
    expect(done).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1000);
    expect(changes).toEqual([]);
  });

  it('150ms가 지나면 스켈레톤을 띄운다', () => {
    const { c, changes } = setup();
    c.start();
    vi.advanceTimersByTime(150);
    expect(changes).toEqual([true]);
  });

  it('띄운 뒤 곧 끝나도 최소 300ms는 유지한다', () => {
    const { c, changes, done } = setup();
    c.start();
    vi.advanceTimersByTime(150);
    vi.advanceTimersByTime(50);
    c.finish(done);
    vi.advanceTimersByTime(249);
    expect(done).not.toHaveBeenCalled();
    expect(changes).toEqual([true]);
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledOnce();
    expect(changes).toEqual([true, false]);
  });

  it('300ms보다 오래 걸리면 끝나는 즉시 내린다', () => {
    const { c, changes, done } = setup();
    c.start();
    vi.advanceTimersByTime(150 + 500);
    c.finish(done);
    vi.advanceTimersByTime(0);
    expect(done).toHaveBeenCalledOnce();
    expect(changes).toEqual([true, false]);
  });

  it('cancel하면 타이머가 멈추고 아무것도 부르지 않는다', () => {
    const { c, changes } = setup();
    c.start();
    c.cancel();
    vi.advanceTimersByTime(1000);
    expect(changes).toEqual([]);
  });
});
