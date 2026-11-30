// 주·일 보기 배치 계산 검사(D15 6단계).
import { describe, expect, it } from 'vitest';
import {
  MIN_BLOCK_MINUTES,
  layoutDay,
  slotAt,
} from '../../../src/renderer/components/time-grid-layout.js';

const ev = (id, startAt, endAt, allDay = false) => ({ id, startAt, endAt, allDay });
const D = '2026-12-02';
const pick = (blocks) => blocks.map((b) => [b.occurrence.id, b.top, b.length, b.col, b.cols]);

describe('layoutDay', () => {
  it('겹치지 않으면 한 열, 종일은 뺀다', () => {
    const blocks = layoutDay(
      [
        ev('a', `${D}T09:00`, `${D}T10:00`),
        ev('b', `${D}T10:00`, `${D}T11:30`),
        ev('c', D, D, true),
      ],
      D,
    );
    expect(pick(blocks)).toEqual([
      ['a', 540, 60, 0, 1],
      ['b', 600, 90, 0, 1],
    ]);
  });

  it('겹치는 묶음은 열을 나누고, 먼저 끝난 열을 다시 쓴다', () => {
    const blocks = layoutDay(
      [
        ev('lunch', `${D}T12:00`, `${D}T13:00`),
        ev('meet', `${D}T13:00`, `${D}T14:00`),
        ev('quote', `${D}T13:30`, `${D}T15:00`),
        ev('review', `${D}T14:00`, `${D}T16:30`),
        ev('late', `${D}T18:00`, `${D}T19:00`),
      ],
      D,
    );
    expect(pick(blocks)).toEqual([
      ['lunch', 720, 60, 0, 1],
      ['meet', 780, 60, 0, 2],
      ['quote', 810, 90, 1, 2],
      ['review', 840, 150, 0, 2],
      ['late', 1080, 60, 0, 1],
    ]);
  });

  it('긴 일정 하나에 짧은 일정 셋이 겹치면 열 수가 같다', () => {
    const blocks = layoutDay(
      [
        ev('long', `${D}T09:00`, `${D}T12:00`),
        ev('x', `${D}T09:00`, `${D}T09:30`),
        ev('y', `${D}T09:15`, `${D}T09:45`),
        ev('z', `${D}T10:00`, `${D}T10:30`),
      ],
      D,
    );
    expect(blocks.every((b) => b.cols === 3)).toBe(true);
    expect(blocks.find((b) => b.occurrence.id === 'z').col).toBe(1);
  });

  it('날을 넘는 일정은 그날 몫만 자르고 이어짐을 표시한다', () => {
    const night = ev('n', '2026-12-01T22:00', '2026-12-02T02:00');
    expect(layoutDay([night], '2026-12-01')[0]).toMatchObject({
      top: 1320,
      length: 120,
      continuesBefore: false,
      continuesAfter: true,
    });
    expect(layoutDay([night], '2026-12-02')[0]).toMatchObject({
      top: 0,
      length: 120,
      continuesBefore: true,
      continuesAfter: false,
    });
    expect(layoutDay([night], '2026-12-03')).toEqual([]);
    // 0시에 끝나는 일정은 다음 날에 그리지 않는다
    expect(layoutDay([ev('m', '2026-12-01T23:00', '2026-12-02T00:00')], D)).toEqual([]);
  });

  it(`짧은 일정은 ${MIN_BLOCK_MINUTES}분 높이로 그리고, 그 높이로 겹침을 본다`, () => {
    const blocks = layoutDay(
      [
        ev('a', `${D}T09:00`, `${D}T09:05`),
        ev('b', `${D}T09:10`, `${D}T09:30`),
        ev('p', `${D}T23:55`, `${D}T23:55`),
      ],
      D,
    );
    expect(pick(blocks)).toEqual([
      ['a', 540, MIN_BLOCK_MINUTES, 0, 2],
      ['b', 550, MIN_BLOCK_MINUTES, 1, 2],
      // 하루 끝을 넘지 않는다
      ['p', 1435, 5, 0, 1],
    ]);
  });
});

describe('slotAt', () => {
  it('30분 단위로 내리고 하루 안에 둔다', () => {
    expect(slotAt(D, 0, 48)).toBe(`${D}T00:00`);
    expect(slotAt(D, 48 * 9 + 30, 48)).toBe(`${D}T09:30`);
    expect(slotAt(D, 48 * 9 + 23, 48)).toBe(`${D}T09:00`);
    expect(slotAt(D, 48 * 30, 48)).toBe(`${D}T23:30`);
    expect(slotAt(D, -5, 48)).toBe(`${D}T00:00`);
  });
});
