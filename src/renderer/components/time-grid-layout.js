// 주·일 보기 시간 격자의 배치 계산(D15 6단계, 직접 구현). 순수 함수만 둔다.
// 단위 검사: tests/unit/renderer/time-grid-layout.test.js
// 프로토타입: prototypes/v01-calendar-events/preview-sample.html(layoutDay, 승인 5c40546)
import { addDays } from '../../shared/dates.js';
import { diffMinutes } from '../../shared/time.js';

/** 짧은 일정도 누를 수 있게 그리는 최소 길이(분) */
export const MIN_BLOCK_MINUTES = 20;

/**
 * @typedef {{ startAt: string, endAt: string, allDay: boolean }} OccLike
 * @typedef {{ occurrence: any, start: string, end: string, top: number, length: number, col: number, cols: number, continuesBefore: boolean, continuesAfter: boolean }} Block
 */

/**
 * 하루 칸에 그릴 시간 일정 덩어리를 만든다. 종일 일정은 빼고, 날을 넘는 일정은 그날 몫만 자른다.
 * 겹치는 일정은 열을 나눈다: 시작 순서로 놓으며 먼저 끝난 열을 다시 쓰고, 서로 겹치는 묶음 안에서 열 수를 같게 한다.
 * @param {OccLike[]} occurrences
 * @param {string} date 'YYYY-MM-DD'
 * @returns {Block[]} top·length는 그날 0시부터의 분
 */
export function layoutDay(occurrences, date) {
  const dayStart = `${date}T00:00`;
  const dayEnd = `${addDays(date, 1)}T00:00`;
  const blocks = occurrences
    .filter((o) => !o.allDay)
    .filter((o) => {
      const end = o.endAt || o.startAt;
      // 길이 0 일정은 시작한 날에만, 나머지는 그날과 겹칠 때
      if (end <= o.startAt) return o.startAt >= dayStart && o.startAt < dayEnd;
      return o.startAt < dayEnd && end > dayStart;
    })
    .map((o) => {
      const end = o.endAt || o.startAt;
      const start = o.startAt < dayStart ? dayStart : o.startAt;
      const clippedEnd = end > dayEnd ? dayEnd : end;
      return {
        occurrence: o,
        start,
        end: clippedEnd,
        top: diffMinutes(start, dayStart),
        // 아래 끝이 다른 일정과 닿지 않게 최소 길이를 두되, 하루 끝을 넘지 않게 한다
        length: Math.min(
          Math.max(diffMinutes(clippedEnd, start), MIN_BLOCK_MINUTES),
          1440 - diffMinutes(start, dayStart),
        ),
        col: 0,
        cols: 1,
        continuesBefore: o.startAt < dayStart,
        continuesAfter: end > dayEnd,
      };
    })
    .sort((a, b) => a.top - b.top || b.length - a.length);

  // 그리는 길이(최소 길이 포함) 기준으로 겹침을 본다. 그래야 짧은 일정 둘이 겹쳐 그려지지 않는다
  let cluster = [];
  let clusterEnd = -1;
  let colEnds = [];
  const flush = () => {
    const cols = Math.max(...cluster.map((b) => b.col)) + 1;
    for (const b of cluster) b.cols = cols;
    cluster = [];
    colEnds = [];
    clusterEnd = -1;
  };
  for (const b of blocks) {
    if (cluster.length && b.top >= clusterEnd) flush();
    let col = colEnds.findIndex((end) => end <= b.top);
    if (col === -1) {
      col = colEnds.length;
      colEnds.push(b.top + b.length);
    } else colEnds[col] = b.top + b.length;
    b.col = col;
    cluster.push(b);
    clusterEnd = Math.max(clusterEnd, b.top + b.length);
  }
  if (cluster.length) flush();
  return blocks;
}

/**
 * 격자에서 누른 높이(px)를 그날 시각으로 바꾼다. 30분 단위로 내린다.
 * @param {string} date
 * @param {number} offsetY 그날 칸 위에서부터의 px
 * @param {number} hourHeight 한 시간 높이(px)
 * @returns {string} 'YYYY-MM-DDTHH:mm'
 */
export function slotAt(date, offsetY, hourHeight) {
  const minutes = Math.max(0, Math.min(23 * 60 + 30, Math.floor((offsetY / hourHeight) * 2) * 30));
  const h = String(Math.floor(minutes / 60)).padStart(2, '0');
  const m = String(minutes % 60).padStart(2, '0');
  return `${date}T${h}:${m}`;
}
