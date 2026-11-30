// 반복 규칙과 회차 계산(계획 2026-11-30-calendar-events 5.4). 메인(저장소)과 화면이 같이 쓴다.
// - 회차는 DB에 미리 만들지 않고, 보는 범위만큼 그때그때 펼친다.
// - 시각은 시간대 없는 로컬 시각 문자열(time.js)이다. rrule에는 그 시각을 UTC Date처럼 넣고 꺼낸다(유동 시각).
// - "계획(plan)" 함수는 DB를 만지지 않고 바꿀 행 목록만 돌려준다. 저장소가 한 트랜잭션으로 적용한다.
// - 반복 할 일 일정(D5)의 다음 회차와 다음 버전 알림(v0.2)도 이 파일의 함수를 쓴다.
// rrule을 직접 import하는 곳은 이 파일과 rrule-presets.js뿐이다.
import * as rruleModule from 'rrule';
import { addDays } from './dates.js';
import { addMinutes, compareEvents, dateOf, diffMinutes, overlapsDates } from './time.js';

// 메인(Node ESM이 CommonJS를 읽음)은 default 안에, 화면 번들(ES 모듈)은 바로 내보낸다.
// default는 Reflect로 읽는다(화면 번들러가 "없는 default" 경고를 내지 않게).
const lib = rruleModule.RRule ? rruleModule : Reflect.get(rruleModule, 'default');
const { RRule } = lib;

/** 한 번에 펼치는 회차 수 상한(끝없는 규칙·아주 넓은 범위 대비) */
export const MAX_OCCURRENCES = 1000;

/** 저장할 수 있는 규칙 항목(이 밖의 항목이 있으면 거절한다) */
const ALLOWED_KEYS = new Set([
  'FREQ',
  'INTERVAL',
  'COUNT',
  'UNTIL',
  'BYDAY',
  'BYMONTHDAY',
  'BYMONTH',
  'BYSETPOS',
  'WKST',
]);
const ALLOWED_FREQ = new Set(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']);

// ── 유동 시각 ↔ rrule Date ──

/**
 * 로컬 시각 문자열을 rrule용 Date(UTC 자리에 같은 숫자)로 바꾼다.
 * @param {string} value 'YYYY-MM-DDTHH:mm' 또는 'YYYY-MM-DD'
 * @returns {Date}
 */
export function toRuleDate(value) {
  const [y, mo, d] = value.slice(0, 10).split('-').map(Number);
  const h = value.length > 10 ? Number(value.slice(11, 13)) : 0;
  const mi = value.length > 10 ? Number(value.slice(14, 16)) : 0;
  return new Date(Date.UTC(y, mo - 1, d, h, mi));
}

/**
 * rrule Date를 로컬 시각 문자열로 되돌린다.
 * @param {Date} date
 * @param {boolean} dateOnly 종일·할 일 일정이면 날짜만
 * @returns {string}
 */
export function fromRuleDate(date, dateOnly) {
  const iso = date.toISOString();
  return dateOnly ? iso.slice(0, 10) : iso.slice(0, 16);
}

// ── 규칙 문자열 ──

/**
 * 규칙 문자열을 검사한다. 'RRULE:' 머리말과 DTSTART는 받지 않는다(시작은 일정의 시작 시각이다).
 * @param {unknown} rule
 * @returns {string | null} 오류 문구(맞으면 null)
 */
export function ruleError(rule) {
  if (typeof rule !== 'string' || !rule.trim()) return '반복 규칙이 비어 있습니다.';
  const parts = rule.split(';');
  const keys = new Set();
  for (const part of parts) {
    const [key, value] = part.split('=');
    if (!key || value === undefined || value === '') return '반복 규칙 형식이 맞지 않습니다.';
    if (!ALLOWED_KEYS.has(key)) return `반복 규칙에 쓸 수 없는 항목입니다: ${key}`;
    if (keys.has(key)) return `반복 규칙 항목이 겹칩니다: ${key}`;
    keys.add(key);
  }
  const freq = /(?:^|;)FREQ=([A-Z]+)/.exec(rule)?.[1];
  if (!freq || !ALLOWED_FREQ.has(freq)) return '반복 주기(매일·매주·매월·매년)가 없습니다.';
  if (keys.has('COUNT') && keys.has('UNTIL'))
    return '반복 끝은 날짜와 횟수 가운데 하나만 정합니다.';
  try {
    RRule.parseString(rule);
  } catch {
    return '반복 규칙 형식이 맞지 않습니다.';
  }
  return null;
}

/**
 * rrule 옵션을 저장용 규칙 문자열로 바꾼다. UNTIL은 유동 시각이라 끝의 Z를 뗀다.
 * @param {object} options
 * @returns {string}
 */
function optionsToRule(options) {
  const text = RRule.optionsToString(options).replace(/^RRULE:/, '');
  return text.replace(/(UNTIL=\d{8}T\d{6})Z/, '$1');
}

/**
 * 규칙에서 끝(UNTIL·COUNT)을 뺀 옵션.
 * @param {string} rule
 */
function baseOptions(rule) {
  const options = RRule.parseString(rule);
  delete options.until;
  delete options.count;
  delete options.dtstart;
  return options;
}

/**
 * 일정의 규칙으로 rrule 객체를 만든다.
 * @param {string} rule
 * @param {string} dtstart 첫 회차 시작(로컬 시각 또는 날짜)
 */
function buildRule(rule, dtstart) {
  return new RRule({ ...RRule.parseString(rule), dtstart: toRuleDate(dtstart) });
}

// ── 회차 펼치기 ──

/**
 * @typedef {{ id: string, startAt: string, endAt?: string | null, allDay?: boolean, rrule?: string | null }} EventLike
 * @typedef {{ recurrenceParentId: string, recurrenceId: string } & EventLike} Override
 * @typedef {{ id?: string, taskId: string, recurrenceId: string }} RecurrenceException
 * @typedef {{
 *   taskId: string, recurrenceId: string | null, startAt: string, endAt: string, allDay: boolean,
 *   source: EventLike, overridden: boolean
 * }} Occurrence
 */

/**
 * 일정의 길이(분). 종일이면 날 수 × 1440.
 * @param {EventLike} event
 * @returns {number}
 */
function lengthOf(event) {
  if (!event.endAt) return 0;
  return diffMinutes(event.endAt, event.startAt);
}

/**
 * 회차 하나의 시작에 원본 길이를 더해 끝을 만든다.
 * @param {string} start
 * @param {number} minutes
 * @param {boolean} allDay
 */
function endFor(start, minutes, allDay) {
  if (allDay) return addDays(start, Math.round(minutes / 1440));
  return addMinutes(start, minutes);
}

/**
 * 원본 일정의 원래 회차 시작 목록(바꾼 회차·뺀 회차를 반영하기 전). 범위는 날짜 [from, to], 둘 다 포함.
 * @param {EventLike} master
 * @param {{ from: string, to: string }} range
 * @param {number} [limit]
 * @returns {string[]}
 */
export function ruleStarts(master, { from, to }, limit = MAX_OCCURRENCES) {
  const dateOnly = Boolean(master.allDay) || master.startAt.length === 10;
  if (!master.rrule) return [master.startAt];
  const minutes = lengthOf(master);
  const rule = buildRule(master.rrule, master.startAt);
  // 범위보다 먼저 시작해 범위로 넘어오는 회차까지 잡는다(일정 길이 + 하루 여유)
  const after = toRuleDate(`${addDays(from, -(Math.ceil(minutes / 1440) + 1))}T00:00`);
  const before = toRuleDate(`${addDays(to, 1)}T00:00`);
  const starts = [];
  rule.between(after, before, true, (date) => {
    starts.push(fromRuleDate(date, dateOnly));
    return starts.length < limit;
  });
  return starts;
}

/**
 * 원본 일정 하나의 회차를 범위 [from, to](날짜, 둘 다 포함) 안에서 펼친다.
 * 바꾼 회차는 원래 회차를 대신하고(시각이 범위 밖으로 옮겨졌으면 빠진다), 뺀 회차는 빠진다.
 * @param {EventLike} master
 * @param {{ overrides?: Override[], exceptions?: RecurrenceException[] }} related
 * @param {{ from: string, to: string }} range
 * @param {number} [limit]
 * @returns {Occurrence[]}
 */
export function expandOccurrences(master, { overrides = [], exceptions = [] } = {}, range, limit) {
  const allDay = Boolean(master.allDay);
  const minutes = lengthOf(master);
  const result = [];
  if (!master.rrule) {
    const occ = {
      taskId: master.id,
      recurrenceId: null,
      startAt: master.startAt,
      endAt: master.endAt || master.startAt,
      allDay,
      source: master,
      overridden: false,
    };
    return overlapsDates(occ, range.from, range.to) ? [occ] : [];
  }
  const skipped = new Set(exceptions.map((e) => e.recurrenceId));
  const replaced = new Map(overrides.map((o) => [o.recurrenceId, o]));
  for (const start of ruleStarts(master, range, limit)) {
    if (skipped.has(start) || replaced.has(start)) continue;
    const occ = {
      taskId: master.id,
      recurrenceId: start,
      startAt: start,
      endAt: endFor(start, minutes, allDay),
      allDay,
      source: master,
      overridden: false,
    };
    if (overlapsDates(occ, range.from, range.to)) result.push(occ);
  }
  // 바꾼 회차는 원래 회차가 범위 밖이어도, 바뀐 시각이 범위 안이면 나온다
  for (const o of overrides) {
    if (skipped.has(o.recurrenceId)) continue;
    const occ = {
      taskId: master.id,
      recurrenceId: o.recurrenceId,
      startAt: o.startAt,
      endAt: o.endAt || o.startAt,
      allDay: Boolean(o.allDay),
      source: o,
      overridden: true,
    };
    if (overlapsDates(occ, range.from, range.to)) result.push(occ);
  }
  return result.sort(compareEvents);
}

/**
 * 여러 시간 일정의 회차를 범위 안에서 펼쳐 시작 순서로 돌려준다(캘린더·"오늘"·v0.2 알림).
 * events에는 원본·반복 없는 일정·바꾼 회차가 섞여 있어도 된다. 바꾼 회차는 원본에 붙여 처리한다.
 * @param {{ events: Array<EventLike & { recurrenceParentId?: string | null, recurrenceId?: string | null }>, exceptions?: RecurrenceException[] }} data
 * @param {string} from 'YYYY-MM-DD'
 * @param {string} to 'YYYY-MM-DD'
 * @returns {Occurrence[]}
 */
export function occurrencesBetween({ events, exceptions = [] }, from, to) {
  const overridesOf = new Map();
  const masters = [];
  for (const e of events) {
    if (e.recurrenceParentId) {
      if (!overridesOf.has(e.recurrenceParentId)) overridesOf.set(e.recurrenceParentId, []);
      overridesOf.get(e.recurrenceParentId).push(e);
    } else masters.push(e);
  }
  const exceptionsOf = new Map();
  for (const x of exceptions) {
    if (!exceptionsOf.has(x.taskId)) exceptionsOf.set(x.taskId, []);
    exceptionsOf.get(x.taskId).push(x);
  }
  const all = [];
  for (const m of masters) {
    all.push(
      ...expandOccurrences(
        m,
        { overrides: overridesOf.get(m.id) || [], exceptions: exceptionsOf.get(m.id) || [] },
        { from, to },
      ),
    );
  }
  return all.sort(compareEvents);
}

/**
 * 규칙에서 기준 시각보다 뒤(같으면 제외)의 첫 회차 시작. 없으면 null.
 * @param {string} rule
 * @param {string} dtstart 첫 회차 시작
 * @param {string} after 기준(로컬 시각 또는 날짜)
 * @returns {string | null}
 */
export function nextOccurrence(rule, dtstart, after) {
  const dateOnly = dtstart.length === 10;
  const next = buildRule(rule, dtstart).after(toRuleDate(after), false);
  return next ? fromRuleDate(next, dateOnly) : null;
}

/**
 * 반복 할 일 일정(D5)의 다음 회차 날짜. 사용자 결정 Q4: 완료한 날 이후 첫 회차 하나.
 * 지금 회차 날짜와 완료한 날 가운데 늦은 날을 기준으로, 그날보다 뒤의 첫 회차를 고른다
 * (미리 완료해도 같은 마감이 다시 생기지 않고, 밀린 회차가 여럿이어도 하나만 만든다).
 * 회차 수(COUNT)는 첫 회차(dtstart)부터 센다.
 * @param {{ rrule: string, seriesStart: string, current: string }} task 규칙, 묶음의 첫 회차 날짜, 지금 회차 날짜
 * @param {string} completedOn 완료한 날 'YYYY-MM-DD'
 * @returns {string | null} 다음 회차 날짜(끝났으면 null)
 */
export function nextTodoOccurrence({ rrule, seriesStart, current }, completedOn) {
  const base = completedOn > current ? completedOn : current;
  return nextOccurrence(rrule, seriesStart, base);
}

// ── "이번만 / 이후 모두 / 지우기" 계획 ──

/**
 * @typedef {{
 *   tasks: { create: object[], update: Array<{ id: string, changes: object }>, remove: string[] },
 *   exceptions: { create: Array<{ id: string, taskId: string, recurrenceId: string }>, remove: string[] },
 * }} Plan
 */

/** @returns {Plan} */
function emptyPlan() {
  return { tasks: { create: [], update: [], remove: [] }, exceptions: { create: [], remove: [] } };
}

/**
 * 원본 규칙에서 회차가 실제로 있는지 본다.
 * @param {EventLike} master
 * @param {string} recurrenceId
 */
function assertOccurrence(master, recurrenceId) {
  if (!master.rrule) throw new Error('반복 일정이 아닙니다.');
  const date = dateOf(recurrenceId);
  const starts = ruleStarts(master, { from: date, to: date });
  if (!starts.includes(recurrenceId)) throw new Error('그 회차를 찾을 수 없습니다.');
}

/**
 * 회차 바로 앞 회차의 시작(없으면 null = 첫 회차).
 * @param {EventLike} master
 * @param {string} recurrenceId
 */
function previousStart(master, recurrenceId) {
  const dateOnly = Boolean(master.allDay) || master.startAt.length === 10;
  const prev = buildRule(master.rrule, master.startAt).before(toRuleDate(recurrenceId), false);
  return prev ? fromRuleDate(prev, dateOnly) : null;
}

/**
 * 원본 규칙을 고른 회차 바로 앞에서 끝나게 줄이고, 고른 회차부터 쓸 규칙을 만든다.
 * COUNT가 있으면 앞뒤로 나눈다.
 * @param {EventLike} master
 * @param {string} recurrenceId
 * @param {string} prevStart
 * @returns {{ head: string, tail: string }}
 */
function splitRule(master, recurrenceId, prevStart) {
  const options = RRule.parseString(master.rrule);
  const base = baseOptions(master.rrule);
  if (options.count) {
    const rule = buildRule(master.rrule, master.startAt);
    const before = rule.between(toRuleDate(master.startAt), toRuleDate(recurrenceId), true).length;
    // between(..., inclusive)는 recurrenceId 자체도 포함하므로 하나 뺀다
    const headCount = before - 1;
    return {
      head: optionsToRule({ ...base, count: headCount }),
      tail: optionsToRule({ ...base, count: options.count - headCount }),
    };
  }
  const head = optionsToRule({ ...base, until: toRuleDate(prevStart) });
  const tail = options.until
    ? optionsToRule({ ...base, until: options.until })
    : optionsToRule(base);
  return { head, tail };
}

/**
 * "이번만 바꾸기": 그 회차를 대신하는 바꾼 회차 행을 만들거나 고친다.
 * @param {{ master: EventLike & object, overrides?: Override[] }} data
 * @param {string} recurrenceId 원래 회차 시작
 * @param {object} changes 바꿀 칸(startAt·endAt·allDay·title 등). rrule은 바꿀 수 없다
 * @param {{ newId: () => string }} options
 * @returns {Plan}
 */
export function planEditThis({ master, overrides = [] }, recurrenceId, changes, { newId }) {
  assertOccurrence(master, recurrenceId);
  const plan = emptyPlan();
  const { rrule: _ignored, ...rest } = changes;
  const existing = overrides.find((o) => o.recurrenceId === recurrenceId);
  if (existing) {
    plan.tasks.update.push({ id: existing.id, changes: rest });
    return plan;
  }
  const minutes = lengthOf(master);
  const allDay = Boolean(master.allDay);
  const {
    id: _id,
    rrule: _r,
    seriesId: _s,
    createdAt: _c,
    updatedAt: _u,
    deletedAt: _d,
    ...copy
  } = master;
  plan.tasks.create.push({
    ...copy,
    id: newId(),
    startAt: recurrenceId,
    endAt: endFor(recurrenceId, minutes, allDay),
    ...rest,
    rrule: null,
    seriesId: master.seriesId ?? null,
    recurrenceParentId: master.id,
    recurrenceId,
  });
  return plan;
}

/**
 * "이후 모두 바꾸기": 원본을 고른 회차 앞에서 끝내고, 고른 회차부터 새 원본을 시작한다(같은 묶음).
 * 고른 회차가 첫 회차면 원본 전체를 바꾼다.
 * 고른 회차 뒤의 바꾼 회차·뺀 회차는, 시각이 그대로면 새 원본으로 옮기고 시각이 바뀌면 지운다.
 * @param {{ master: EventLike & object, overrides?: Override[], exceptions?: RecurrenceException[] }} data
 * @param {string} recurrenceId
 * @param {object} changes 바꿀 칸(rrule 포함 가능)
 * @param {{ newId: () => string }} options
 * @returns {Plan}
 */
export function planEditFollowing(
  { master, overrides = [], exceptions = [] },
  recurrenceId,
  changes,
  { newId },
) {
  assertOccurrence(master, recurrenceId);
  const plan = emptyPlan();
  const prev = previousStart(master, recurrenceId);
  const newStart = changes.startAt ?? recurrenceId;
  const shift = diffMinutes(newStart, recurrenceId);
  const timeChanged =
    shift !== 0 ||
    (changes.allDay !== undefined && Boolean(changes.allDay) !== Boolean(master.allDay)) ||
    (changes.rrule !== undefined && changes.rrule !== master.rrule);

  if (!prev) {
    // 첫 회차부터 바꾸면 원본 전체를 바꾼다
    plan.tasks.update.push({ id: master.id, changes: { ...changes } });
    if (timeChanged) {
      for (const o of overrides) plan.tasks.remove.push(o.id);
      for (const x of exceptions) if (x.id) plan.exceptions.remove.push(x.id);
    }
    return plan;
  }

  const { head, tail } = splitRule(master, recurrenceId, prev);
  const minutes = lengthOf(master);
  const allDay = changes.allDay ?? Boolean(master.allDay);
  const nextId = newId();
  const {
    id: _id,
    createdAt: _c,
    updatedAt: _u,
    deletedAt: _d,
    recurrenceParentId: _p,
    recurrenceId: _r,
    ...copy
  } = master;
  plan.tasks.update.push({ id: master.id, changes: { rrule: head } });
  plan.tasks.create.push({
    ...copy,
    id: nextId,
    startAt: newStart,
    endAt: changes.endAt ?? endFor(newStart, minutes, allDay),
    ...changes,
    rrule: changes.rrule ?? tail,
    seriesId: master.seriesId ?? master.id,
    recurrenceParentId: null,
    recurrenceId: null,
  });
  if (!master.seriesId) plan.tasks.update.push({ id: master.id, changes: { seriesId: master.id } });

  for (const o of overrides) {
    if (o.recurrenceId < recurrenceId) continue;
    if (timeChanged) plan.tasks.remove.push(o.id);
    else plan.tasks.update.push({ id: o.id, changes: { recurrenceParentId: nextId } });
  }
  for (const x of exceptions) {
    if (x.recurrenceId < recurrenceId) continue;
    if (x.id) plan.exceptions.remove.push(x.id);
    if (!timeChanged) {
      plan.exceptions.create.push({ id: newId(), taskId: nextId, recurrenceId: x.recurrenceId });
    }
  }
  // 같은 원본에 대한 update를 하나로 합친다
  return mergeUpdates(plan);
}

/**
 * 반복 일정 지우기.
 * - this: 그 회차만 뺀다(바꾼 회차가 있으면 그 행도 지운다)
 * - following: 그 회차부터 뒤를 모두 뺀다(첫 회차면 all과 같다)
 * - all: 원본과 바꾼 회차를 모두 지운다
 * 지우기는 지운 표시만 한다(P9). 휴지통에서 원본을 되살리면 같이 돌아온다.
 * @param {{ master: EventLike & object, overrides?: Override[], exceptions?: RecurrenceException[] }} data
 * @param {string} recurrenceId
 * @param {'this' | 'following' | 'all'} scope
 * @param {{ newId: () => string }} options
 * @returns {Plan}
 */
export function planRemove(
  { master, overrides = [], exceptions = [] },
  recurrenceId,
  scope,
  { newId },
) {
  const plan = emptyPlan();
  if (scope === 'all') {
    plan.tasks.remove.push(master.id, ...overrides.map((o) => o.id));
    return plan;
  }
  assertOccurrence(master, recurrenceId);
  if (scope === 'this') {
    const existing = overrides.find((o) => o.recurrenceId === recurrenceId);
    if (existing) plan.tasks.remove.push(existing.id);
    if (!exceptions.some((x) => x.recurrenceId === recurrenceId)) {
      plan.exceptions.create.push({ id: newId(), taskId: master.id, recurrenceId });
    }
    return plan;
  }
  if (scope !== 'following') throw new Error(`알 수 없는 지우기 범위입니다: ${scope}`);
  const prev = previousStart(master, recurrenceId);
  if (!prev) return planRemove({ master, overrides, exceptions }, recurrenceId, 'all', { newId });
  const { head } = splitRule(master, recurrenceId, prev);
  plan.tasks.update.push({ id: master.id, changes: { rrule: head } });
  for (const o of overrides) if (o.recurrenceId >= recurrenceId) plan.tasks.remove.push(o.id);
  for (const x of exceptions) {
    if (x.recurrenceId >= recurrenceId && x.id) plan.exceptions.remove.push(x.id);
  }
  return plan;
}

/**
 * 같은 행에 대한 update를 하나로 합친다(앞의 것에 뒤의 것을 덮는다).
 * @param {Plan} plan
 * @returns {Plan}
 */
function mergeUpdates(plan) {
  const merged = new Map();
  for (const u of plan.tasks.update) {
    merged.set(u.id, { ...(merged.get(u.id) || {}), ...u.changes });
  }
  plan.tasks.update = [...merged].map(([id, changes]) => ({ id, changes }));
  return plan;
}

/**
 * 시간 일정이 이미 끝났는지(사용자 결정 Q10: 지난 시간 일정은 목록·건수에서 기본으로 뺀다).
 * 날짜 단위로 본다: 오늘 0시 전에 끝났으면 끝난 것이다. 오늘 일정은 끝난 시각이 지나도 오늘 안에는 남는다.
 * 반복 원본은 오늘 이후 회차가 남아 있으면 끝나지 않은 것이다(뺀 회차는 따지지 않는다).
 * 할 일 일정(startAt 없음)은 언제나 false.
 * @param {{ startAt?: string | null, endAt?: string | null, allDay?: boolean, rrule?: string | null }} task
 * @param {string} today 'YYYY-MM-DD'
 * @returns {boolean}
 */
export function isEventOver(task, today) {
  if (!task.startAt) return false;
  const dayStart = `${today}T00:00`;
  if (task.rrule) {
    // 오늘 0시 직전 이후에 시작하는 회차가 있는지(길이만큼 앞서 시작해 오늘로 넘어오는 회차도 남긴다)
    const length = task.endAt ? diffMinutes(task.endAt, task.startAt) : 0;
    const dateOnly = task.startAt.length === 10;
    const from = addMinutes(dayStart, -Math.max(1, length + (dateOnly ? 1440 : 0)));
    return nextOccurrence(task.rrule, task.startAt, dateOnly ? dateOf(from) : from) === null;
  }
  const end = task.allDay
    ? `${addDays(dateOf(task.endAt || task.startAt), 1)}T00:00`
    : task.endAt || task.startAt;
  return end <= dayStart && !(end === dayStart && task.startAt === end);
}
