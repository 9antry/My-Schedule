// 화면의 반복 선택지 ↔ 저장용 반복 규칙(RRULE) 문자열(계획 2026-11-30-calendar-events 5.4).
// 선택지 범위는 3단계 검수(Q3)에서 확정한다. 여기서는 계획의 권장안을 모두 다룬다.
// - daily 매일 / weekdays 평일(월~금) / weekly 매주(요일 여러 개, interval 2면 격주)
// - monthly-day 매월 그날 / monthly-nth 매월 N번째 요일 / monthly-last 매월 말 / yearly 매년
// - 끝: never 없음 / until 날짜까지(그날 포함) / count N회
import { WEEKDAYS, weekdayOf } from './dates.js';
import { ruleError } from './recurrence.js';

/** RRULE 요일 코드(일요일부터, dates.js WEEKDAYS와 같은 순서) */
const DAY_CODES = Object.freeze(['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']);
const WEEKDAY_SET = 'MO,TU,WE,TH,FR';

/** 선택지 종류 */
export const RECURRENCE_KINDS = Object.freeze([
  'daily',
  'weekdays',
  'weekly',
  'monthly-day',
  'monthly-nth',
  'monthly-last',
  'yearly',
]);

/**
 * @typedef {{
 *   kind: 'daily' | 'weekdays' | 'weekly' | 'monthly-day' | 'monthly-nth' | 'monthly-last' | 'yearly',
 *   interval?: number,
 *   weekdays?: number[],
 *   end?: { type: 'never' } | { type: 'until', until: string } | { type: 'count', count: number },
 * }} RecurrencePreset
 */

/**
 * 날짜가 그달의 몇 번째 같은 요일인지. 다섯 번째면 -1(마지막)로 본다.
 * @param {string} date 'YYYY-MM-DD'
 * @returns {number}
 */
export function nthWeekdayOf(date) {
  const n = Math.ceil(Number(date.slice(8, 10)) / 7);
  return n >= 5 ? -1 : n;
}

/**
 * 선택지를 규칙 문자열로 바꾼다.
 * @param {RecurrencePreset} preset
 * @param {string} dtstart 첫 회차 시작(날짜 또는 시각). 매주 기본 요일·매월 날짜를 여기서 정한다
 * @returns {string}
 */
export function presetToRule(preset, dtstart) {
  const date = dtstart.slice(0, 10);
  const interval = Math.max(1, Math.floor(preset.interval || 1));
  const parts = [];
  switch (preset.kind) {
    case 'daily':
      parts.push('FREQ=DAILY');
      break;
    case 'weekdays':
      parts.push('FREQ=WEEKLY', `BYDAY=${WEEKDAY_SET}`);
      break;
    case 'weekly': {
      const days = [...new Set(preset.weekdays?.length ? preset.weekdays : [weekdayOf(date)])]
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
      parts.push('FREQ=WEEKLY', `BYDAY=${days.map((d) => DAY_CODES[d]).join(',')}`);
      break;
    }
    case 'monthly-day':
      parts.push('FREQ=MONTHLY', `BYMONTHDAY=${Number(date.slice(8, 10))}`);
      break;
    case 'monthly-nth':
      parts.push('FREQ=MONTHLY', `BYDAY=${nthWeekdayOf(date)}${DAY_CODES[weekdayOf(date)]}`);
      break;
    case 'monthly-last':
      parts.push('FREQ=MONTHLY', 'BYMONTHDAY=-1');
      break;
    case 'yearly':
      parts.push('FREQ=YEARLY');
      break;
    default:
      throw new Error(`알 수 없는 반복 종류입니다: ${preset.kind}`);
  }
  if (interval > 1 && preset.kind !== 'weekdays') parts.splice(1, 0, `INTERVAL=${interval}`);
  const end = preset.end || { type: 'never' };
  if (end.type === 'until') parts.push(`UNTIL=${end.until.replaceAll('-', '')}T235959`);
  if (end.type === 'count') parts.push(`COUNT=${Math.max(1, Math.floor(end.count))}`);
  const rule = parts.join(';');
  const error = ruleError(rule);
  if (error) throw new Error(error);
  return rule;
}

/**
 * 규칙 문자열을 항목 표로 나눈다.
 * @param {string} rule
 * @returns {Record<string, string>}
 */
function parseParts(rule) {
  return Object.fromEntries(rule.split(';').map((p) => p.split('=')));
}

/**
 * 규칙 문자열을 선택지로 되돌린다. 선택지로 나타낼 수 없는 규칙이면 null.
 * @param {string} rule
 * @param {string} dtstart
 * @returns {RecurrencePreset | null}
 */
export function ruleToPreset(rule, dtstart) {
  if (ruleError(rule)) return null;
  const p = parseParts(rule);
  const date = dtstart.slice(0, 10);
  const interval = p.INTERVAL ? Number(p.INTERVAL) : 1;
  let end = { type: 'never' };
  if (p.UNTIL) {
    const u = p.UNTIL;
    end = { type: 'until', until: `${u.slice(0, 4)}-${u.slice(4, 6)}-${u.slice(6, 8)}` };
  } else if (p.COUNT) end = { type: 'count', count: Number(p.COUNT) };
  const known = new Set(['FREQ', 'INTERVAL', 'UNTIL', 'COUNT', 'BYDAY', 'BYMONTHDAY']);
  if (Object.keys(p).some((k) => !known.has(k))) return null;

  if (p.FREQ === 'DAILY' && !p.BYDAY && !p.BYMONTHDAY) return { kind: 'daily', interval, end };
  if (p.FREQ === 'WEEKLY' && !p.BYMONTHDAY) {
    if (p.BYDAY === WEEKDAY_SET && interval === 1) return { kind: 'weekdays', end };
    const codes = (p.BYDAY || DAY_CODES[weekdayOf(date)]).split(',');
    if (codes.some((c) => !DAY_CODES.includes(c))) return null;
    return { kind: 'weekly', interval, weekdays: codes.map((c) => DAY_CODES.indexOf(c)), end };
  }
  if (p.FREQ === 'MONTHLY') {
    if (p.BYMONTHDAY === '-1' && !p.BYDAY) return { kind: 'monthly-last', interval, end };
    if (p.BYMONTHDAY && !p.BYDAY && Number(p.BYMONTHDAY) === Number(date.slice(8, 10))) {
      return { kind: 'monthly-day', interval, end };
    }
    if (p.BYDAY && !p.BYMONTHDAY) {
      const m = /^(-1|[1-4])([A-Z]{2})$/.exec(p.BYDAY);
      if (m && Number(m[1]) === nthWeekdayOf(date) && DAY_CODES.indexOf(m[2]) === weekdayOf(date)) {
        return { kind: 'monthly-nth', interval, end };
      }
    }
    if (!p.BYDAY && !p.BYMONTHDAY) return { kind: 'monthly-day', interval, end };
    return null;
  }
  if (p.FREQ === 'YEARLY' && !p.BYDAY && !p.BYMONTHDAY) return { kind: 'yearly', interval, end };
  return null;
}

/**
 * 반복 규칙을 사람이 읽는 짧은 문구로 바꾼다. 예: "매주 월·수", "매월 말, 12월 31일까지", "격주 화, 10회".
 * 선택지로 나타낼 수 없는 규칙이면 "반복"이라고만 한다.
 * @param {string} rule
 * @param {string} dtstart
 * @returns {string}
 */
export function describeRule(rule, dtstart) {
  const preset = ruleToPreset(rule, dtstart);
  if (!preset) return '반복';
  const date = dtstart.slice(0, 10);
  const n = preset.interval || 1;
  const every = (unit, word) => (n === 1 ? word : `${n}${unit}마다`);
  let text;
  switch (preset.kind) {
    case 'daily':
      text = every('일', '매일');
      break;
    case 'weekdays':
      text = '평일';
      break;
    case 'weekly': {
      const head = n === 1 ? '매주' : n === 2 ? '격주' : `${n}주마다`;
      text = `${head} ${preset.weekdays.map((d) => WEEKDAYS[d]).join('·')}`;
      break;
    }
    case 'monthly-day':
      text = `${every('개월', '매월')} ${Number(date.slice(8, 10))}일`;
      break;
    case 'monthly-nth': {
      const nth = nthWeekdayOf(date);
      text = `${every('개월', '매월')} ${nth === -1 ? '마지막' : `${nth}번째`} ${WEEKDAYS[weekdayOf(date)]}요일`;
      break;
    }
    case 'monthly-last':
      text = `${every('개월', '매월')} 말`;
      break;
    default:
      text = `${every('년', '매년')} ${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
  }
  if (preset.end.type === 'until') {
    const [, m, d] = preset.end.until.split('-').map(Number);
    text += `, ${m}월 ${d}일까지`;
  } else if (preset.end.type === 'count') {
    text += `, ${preset.end.count}회`;
  }
  return text;
}
