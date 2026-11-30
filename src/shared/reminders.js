// 알림 시각 계산(v0.2 계획 docs/plans/9antry/2026-11-30-reminders-tray.md 4.1). 순수 함수만 둔다.
// 메인 스케줄러와 화면(일정 상세의 "알림: 9시 50분" 안내)이 같이 쓴다.
// - 시간 일정: 회차 시작 − 미리 알림 분. 반복 회차·바꾼 회차·뺀 회차는 D15 회차 계산(occurrencesBetween)을 따른다
// - 종일 일정: 시작 날짜의 기준 시각(Q3, 09:00) − 미리 알림 분
// - 할 일 일정: 마감일의 기준 시각(Q2, 09:00) − 미리 알림 분(기본 0 = 당일). 완료만 뺀다(Q10)
// 시각은 시간대 없는 로컬 시각 문자열이다(D15 Q9). 실제 Date는 타이머를 걸 때만 만든다(toLocalDate).
import { addDays, formatMonthDay } from './dates.js';
import { occurrencesBetween } from './recurrence.js';
import { addMinutes, dateOf } from './time.js';

/** 설정 기본값(사용자 결정 Q1·Q2·Q3·Q8) */
export const REMINDER_DEFAULTS = Object.freeze({
  enabled: true,
  eventMinutes: 10,
  dueTime: '09:00',
  allDayTime: '09:00',
  lookbackDays: 7,
  // 알림 소리: Windows 기본 소리(Q7). 끄면 소리 없이 띄운다
  sound: true,
});

/** 일정별 미리 알림 값: 이 값이면 알리지 않는다 */
export const REMINDER_OFF = -1;

/** 미리 알림으로 고를 수 있는 가장 긴 시간(분, 7일) */
export const REMINDER_MAX_MINUTES = 7 * 1440;

/**
 * 일정 하나(또는 회차)의 미리 알림 분. 알리지 않으면 null.
 * - 일정 값이 비어 있으면(null) 설정 기본값: 시간·종일 일정은 eventMinutes, 할 일은 0(마감 당일 기준 시각)
 * - -1이면 알리지 않는다
 * @param {{ reminderMinutes?: number | null }} task
 * @param {'event' | 'due'} kind
 * @param {typeof REMINDER_DEFAULTS} settings
 * @returns {number | null}
 */
export function minutesFor(task, kind, settings) {
  const v = task.reminderMinutes;
  if (v == null) return kind === 'due' ? 0 : settings.eventMinutes;
  if (v < 0) return null;
  return v;
}

/**
 * 알림 기준 시각: 시간 일정은 시작, 종일은 시작 날짜의 기준 시각, 할 일은 마감일의 기준 시각.
 * @param {{ startAt?: string | null, allDay?: boolean, dueDate?: string | null }} item
 * @param {'event' | 'due'} kind
 * @param {typeof REMINDER_DEFAULTS} settings
 * @returns {string} 'YYYY-MM-DDTHH:mm'
 */
export function reminderBase(item, kind, settings) {
  if (kind === 'due') return `${item.dueDate}T${settings.dueTime}`;
  if (item.allDay) return `${dateOf(item.startAt)}T${settings.allDayTime}`;
  return item.startAt;
}

/**
 * @typedef {{
 *   taskId: string, occurrenceKey: string, fireAt: string, kind: 'event' | 'due',
 *   title: string, startAt: string | null, endAt: string | null, allDay: boolean,
 *   location: string | null, dueDate: string | null, recurrenceId: string | null,
 *   overrideId: string | null, minutes: number,
 * }} Reminder
 */

/**
 * 범위 [from, to) 안에 울릴 알림 목록(울릴 시각 순서).
 * events에는 시간 일정의 원본·반복 없는 일정·바꾼 회차가 섞여 있어도 된다(D15 occurrencesBetween).
 * todos에는 할 일 일정(시작 시각 없음)을 넣는다. 완료·지운 일정·마감 없음은 뺀다.
 * occurrenceKey는 원래 회차 시작(반복이 아니면 시작·마감일)이라, 바꾼 회차가 시각을 옮겨도 같다.
 * @param {{ events?: any[], exceptions?: any[], todos?: any[] }} data
 * @param {string} from 'YYYY-MM-DDTHH:mm'(포함)
 * @param {string} to 'YYYY-MM-DDTHH:mm'(제외)
 * @param {typeof REMINDER_DEFAULTS} [settings]
 * @returns {Reminder[]}
 */
export function reminderFireTimes(
  { events = [], exceptions = [], todos = [] },
  from,
  to,
  settings = REMINDER_DEFAULTS,
) {
  if (!settings.enabled || to <= from) return [];
  const out = [];
  const inRange = (fireAt) => fireAt >= from && fireAt < to;

  // 미리 알림은 최대 7일 전이므로, 범위 끝 뒤 7일 안에 시작하는 회차까지 펼친다
  const liveEvents = events.filter((e) => e.startAt && !e.deletedAt);
  const occ = occurrencesBetween(
    { events: liveEvents, exceptions },
    dateOf(from),
    addDays(dateOf(to), Math.ceil(REMINDER_MAX_MINUTES / 1440) + 1),
  );
  for (const o of occ) {
    // 바꾼 회차는 그 행(source)의 값, 아니면 원본 값(Q9: 모든 회차가 같은 값)
    const minutes = minutesFor(o.source, 'event', settings);
    if (minutes == null) continue;
    const fireAt = addMinutes(reminderBase(o, 'event', settings), -minutes);
    if (!inRange(fireAt)) continue;
    out.push({
      taskId: o.taskId,
      occurrenceKey: o.recurrenceId ?? o.startAt,
      fireAt,
      kind: 'event',
      title: o.source.title,
      startAt: o.startAt,
      endAt: o.endAt,
      allDay: o.allDay,
      location: o.source.location ?? null,
      dueDate: null,
      recurrenceId: o.recurrenceId,
      overrideId: o.overridden ? o.source.id : null,
      minutes,
    });
  }

  for (const t of todos) {
    if (t.startAt || t.deletedAt || t.status === 'done' || !t.dueDate) continue;
    const minutes = minutesFor(t, 'due', settings);
    if (minutes == null) continue;
    const fireAt = addMinutes(reminderBase(t, 'due', settings), -minutes);
    if (!inRange(fireAt)) continue;
    out.push({
      taskId: t.id,
      occurrenceKey: t.dueDate,
      fireAt,
      kind: 'due',
      title: t.title,
      startAt: null,
      endAt: null,
      allDay: false,
      location: null,
      dueDate: t.dueDate,
      recurrenceId: null,
      overrideId: null,
      minutes,
    });
  }
  return out.sort((a, b) => (a.fireAt < b.fireAt ? -1 : a.fireAt > b.fireAt ? 1 : 0));
}

/**
 * 목록에서 기준 시각 이후(포함) 가장 이른 알림 시각. 없으면 null.
 * @param {Reminder[]} list
 * @param {string} after 'YYYY-MM-DDTHH:mm'
 * @returns {string | null}
 */
export function nextFireAt(list, after) {
  let next = null;
  for (const r of list)
    if (r.fireAt >= after && (next === null || r.fireAt < next)) next = r.fireAt;
  return next;
}

/**
 * 로컬 시각 문자열을 이 PC 시간대의 실제 Date로 바꾼다(타이머를 걸 때만 쓴다).
 * @param {string} value 'YYYY-MM-DDTHH:mm'
 * @returns {Date}
 */
export function toLocalDate(value) {
  const [y, mo, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, mo - 1, d, Number(value.slice(11, 13)), Number(value.slice(14, 16)));
}

/**
 * 알림 본문 문구. 예: "10분 뒤 시작 · 10:00–11:00 · 3층 회의실", "오늘 마감", "내일 마감", "종일 · 연수원".
 * @param {Reminder} r
 * @returns {string}
 */
export function reminderBody(r) {
  if (r.kind === 'due') {
    return r.fireAt.slice(0, 10) === r.dueDate ? '오늘 마감' : `${formatMonthDay(r.dueDate)} 마감`;
  }
  const parts = [];
  if (r.allDay) parts.push('종일');
  else {
    parts.push(r.minutes === 0 ? '지금 시작' : `${formatLead(r.minutes)} 뒤 시작`);
    parts.push(`${r.startAt.slice(11, 16)}–${r.endAt.slice(11, 16)}`);
  }
  if (r.location) parts.push(r.location);
  return parts.join(' · ');
}

/**
 * 알림 시각을 "오늘 09:50"·"내일 08:00"·"어제 09:00"·"12월 3일 09:00"으로(트레이·지난 알림 목록).
 * @param {string} fireAt 'YYYY-MM-DDTHH:mm'
 * @param {string} today 'YYYY-MM-DD'
 */
export function whenLabel(fireAt, today) {
  const date = dateOf(fireAt);
  const day =
    date === today
      ? '오늘'
      : date === addDays(today, 1)
        ? '내일'
        : date === addDays(today, -1)
          ? '어제'
          : formatMonthDay(date);
  return `${day} ${fireAt.slice(11, 16)}`;
}

/**
 * 미리 알림 분을 "10분"·"1시간"·"1일"로.
 * @param {number} minutes
 */
export function formatLead(minutes) {
  if (minutes % 1440 === 0) return `${minutes / 1440}일`;
  if (minutes % 60 === 0) return `${minutes / 60}시간`;
  return `${minutes}분`;
}
