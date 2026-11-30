// 시간 일정의 시각 다루기(계획 2026-11-30-calendar-events 5.2).
// 시각은 시간대 없는 로컬 시각 문자열이다(유동 시각, 사용자 결정 Q9).
// - 시각: 'YYYY-MM-DDTHH:mm'
// - 종일 일정: 날짜만 'YYYY-MM-DD'(종료 날짜는 그날까지 포함)
// 계산은 dayjs의 UTC 모드로 한다. PC 시간대와 일광 절약 시간이 계산에 끼어들지 않게 하기 위해서다.
// dayjs를 직접 import하는 곳은 이 파일 하나뿐이다(빼거나 바꿀 때 이 파일만 고친다).
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import { addDays, isValidDateString } from './dates.js';

dayjs.extend(utc);

const DATETIME_RE = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;
const DATETIME_FORMAT = 'YYYY-MM-DDTHH:mm';

/**
 * 'YYYY-MM-DDTHH:mm' 형식이고 실제 있는 날짜·시각인지 본다.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidDateTime(value) {
  if (typeof value !== 'string') return false;
  const m = DATETIME_RE.exec(value);
  return Boolean(m) && isValidDateString(m[1]);
}

/**
 * 시각 문자열을 dayjs(UTC 모드, 유동 시각)로 바꾼다. 날짜만 주면 그날 0시다.
 * @param {string} value
 * @returns {import('dayjs').Dayjs}
 */
function toDayjs(value) {
  return dayjs.utc(value.length === 10 ? `${value}T00:00` : value);
}

/**
 * 시각에 분을 더한다.
 * @param {string} dateTime 'YYYY-MM-DDTHH:mm'
 * @param {number} minutes
 * @returns {string}
 */
export function addMinutes(dateTime, minutes) {
  return toDayjs(dateTime).add(minutes, 'minute').format(DATETIME_FORMAT);
}

/**
 * 두 시각 사이의 분(a - b). 날짜만 주면 그날 0시로 본다.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function diffMinutes(a, b) {
  return toDayjs(a).diff(toDayjs(b), 'minute');
}

/**
 * 시각의 날짜 부분.
 * @param {string} value 'YYYY-MM-DDTHH:mm' 또는 'YYYY-MM-DD'
 * @returns {string} 'YYYY-MM-DD'
 */
export function dateOf(value) {
  return value.slice(0, 10);
}

/**
 * 시각의 시·분 부분. 날짜만 주면 빈 문자열.
 * @param {string} value
 * @returns {string} 'HH:mm'
 */
export function timeOf(value) {
  return value.length > 10 ? value.slice(11, 16) : '';
}

/**
 * 날짜와 시·분을 합친다.
 * @param {string} date 'YYYY-MM-DD'
 * @param {string} time 'HH:mm'
 * @returns {string}
 */
export function combineDateTime(date, time) {
  return `${date}T${time}`;
}

/**
 * 지금 로컬 시각(유동).
 * @param {Date} [now]
 * @returns {string} 'YYYY-MM-DDTHH:mm'
 */
export function localDateTimeString(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return (
    `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}` +
    `T${p(now.getHours())}:${p(now.getMinutes())}`
  );
}

/**
 * 날짜가 든 주의 일요일(주 시작은 일요일, 지금 월 보기와 같다).
 * @param {string} date 'YYYY-MM-DD'
 * @returns {string}
 */
export function weekStart(date) {
  return addDays(date, -toDayjs(date).day());
}

/**
 * 날짜가 든 주의 7일(일요일부터).
 * @param {string} date
 * @returns {string[]}
 */
export function weekDates(date) {
  const start = weekStart(date);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/**
 * 시간 일정이 차지하는 시간 구간 [시작, 끝)을 시각 문자열로 돌려준다.
 * 종일 일정은 시작일 0시부터 종료일 다음 날 0시까지다.
 * @param {{ startAt: string, endAt?: string | null, allDay?: boolean }} event
 * @returns {{ start: string, end: string }}
 */
export function eventSpan({ startAt, endAt, allDay }) {
  if (allDay) {
    return {
      start: `${dateOf(startAt)}T00:00`,
      end: `${addDays(dateOf(endAt || startAt), 1)}T00:00`,
    };
  }
  const end = endAt || startAt;
  return { start: startAt, end };
}

/**
 * 시간 일정이 걸친 날짜 목록. 끝이 0시 정각이면 그날은 넣지 않는다(23:00~다음 날 0:00은 하루).
 * 시작과 끝이 같은(길이 0) 일정은 시작 날짜 하루다.
 * @param {{ startAt: string, endAt?: string | null, allDay?: boolean }} event
 * @returns {string[]}
 */
export function eventDates(event) {
  const { start, end } = eventSpan(event);
  const first = dateOf(start);
  const last = end > start ? dateOf(addMinutes(end, -1)) : first;
  const dates = [];
  for (let d = first; d <= last; d = addDays(d, 1)) dates.push(d);
  return dates;
}

/**
 * 시간 일정이 날짜 범위 [from, to](둘 다 포함)와 겹치는지.
 * @param {{ startAt: string, endAt?: string | null, allDay?: boolean }} event
 * @param {string} from 'YYYY-MM-DD'
 * @param {string} to 'YYYY-MM-DD'
 * @returns {boolean}
 */
export function overlapsDates(event, from, to) {
  const { start, end } = eventSpan(event);
  const rangeStart = `${from}T00:00`;
  const rangeEnd = `${addDays(to, 1)}T00:00`;
  if (end <= start) return start >= rangeStart && start < rangeEnd;
  return start < rangeEnd && end > rangeStart;
}

/**
 * 시간 일정 정렬 기준: 종일 먼저, 그다음 시작 시각, 같으면 끝 시각.
 * @param {{ startAt: string, endAt?: string | null, allDay?: boolean }} a
 * @param {{ startAt: string, endAt?: string | null, allDay?: boolean }} b
 * @returns {number}
 */
export function compareEvents(a, b) {
  const sa = eventSpan(a);
  const sb = eventSpan(b);
  if (sa.start !== sb.start) return sa.start < sb.start ? -1 : 1;
  if (Boolean(a.allDay) !== Boolean(b.allDay)) return a.allDay ? -1 : 1;
  if (sa.end !== sb.end) return sa.end < sb.end ? -1 : 1;
  return 0;
}
