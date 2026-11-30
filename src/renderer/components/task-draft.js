// 일정 상세 입력칸 값(draft) ↔ 저장 값(input) 바꾸기와 반복 회차 고치기 범위별 값(D15 4단계).
// 순수 함수만 둔다(단위 검사: tests/unit/renderer/task-draft.test.js).
// 계획: docs/plans/9antry/2026-11-30-calendar-events.md 5.1(용어)·5.7(일정 상세)
import { DEFAULT_PRIORITY } from '../../shared/constants.js';
import { addDays, diffDays, isValidDateString } from '../../shared/dates.js';
import { ValidationError } from '../../shared/ipc-result.js';
import { presetToRule, ruleToPreset } from '../../shared/rrule-presets.js';
import { addMinutes, dateOf, diffMinutes, timeOf } from '../../shared/time.js';
import { assertDateOrder, assertTaskShape, normalizeTaskInput } from '../../shared/validation.js';

/** 반복 선택지(화면 순서). biweekly는 매주(interval 2)이고, custom은 선택지로 나타낼 수 없는 기존 규칙이다 */
export const REPEAT_KINDS = Object.freeze([
  '',
  'daily',
  'weekdays',
  'weekly',
  'biweekly',
  'monthly-day',
  'monthly-nth',
  'monthly-last',
  'yearly',
]);

const EMPTY_REPEAT = Object.freeze({
  kind: '',
  weekdays: [],
  endType: 'never',
  until: '',
  count: '10',
  custom: '',
});

/** 새 일정의 빈 입력칸 */
export const EMPTY_DRAFT = Object.freeze({
  title: '',
  status: 'todo',
  priority: DEFAULT_PRIORITY,
  startDate: '',
  dueDate: '',
  description: '',
  projectId: '',
  tagIds: [],
  // 시간 일정(시간 지정 켬)
  timed: false,
  allDay: false,
  eventStartDate: '',
  eventStartTime: '09:00',
  eventEndDate: '',
  eventEndTime: '10:00',
  location: '',
  repeat: EMPTY_REPEAT,
  // 미리 알림(v0.2): 'default'면 설정의 기본값(저장 값 null), 그 밖에는 분('-1'은 알림 없음)
  reminder: 'default',
});

/**
 * 저장된 반복 규칙을 입력칸 값으로 바꾼다.
 * @param {string | null} rule
 * @param {string} dtstart
 */
function toRepeat(rule, dtstart) {
  if (!rule) return { ...EMPTY_REPEAT };
  const preset = dtstart ? ruleToPreset(rule, dtstart) : null;
  if (!preset) return { ...EMPTY_REPEAT, kind: 'custom', custom: rule };
  const kind = preset.kind === 'weekly' && preset.interval === 2 ? 'biweekly' : preset.kind;
  return {
    ...EMPTY_REPEAT,
    kind,
    weekdays: preset.weekdays || [],
    endType: preset.end.type,
    until: preset.end.type === 'until' ? preset.end.until : '',
    count: preset.end.type === 'count' ? String(preset.end.count) : '10',
  };
}

/**
 * 저장된 일정(또는 반복 회차)을 입력칸 값으로 바꾼다.
 * @param {any} task 저장된 일정(바꾼 회차면 그 행)
 * @param {{ startAt: string, endAt: string } | null} [occurrence] 반복 회차로 열었으면 그 회차의 시각
 */
export function toDraft(task, occurrence = null) {
  const startAt = occurrence?.startAt ?? task.startAt;
  const endAt = occurrence?.endAt ?? task.endAt ?? startAt;
  const timed = Boolean(startAt);
  return {
    ...EMPTY_DRAFT,
    title: task.title,
    status: task.status,
    priority: task.priority,
    startDate: task.startDate || '',
    dueDate: task.dueDate || '',
    description: task.description || '',
    // 지운 프로젝트는 이름이 오지 않는다 → "프로젝트 없음"으로 보인다(확정 9절 4번).
    projectId: task.projectName ? task.projectId : '',
    tagIds: task.tagIds || [],
    timed,
    allDay: Boolean(task.allDay),
    eventStartDate: timed ? dateOf(startAt) : '',
    eventStartTime: timed && !task.allDay ? timeOf(startAt) : '09:00',
    eventEndDate: timed ? dateOf(endAt) : '',
    eventEndTime: timed && !task.allDay ? timeOf(endAt) : '10:00',
    location: task.location || '',
    reminder: task.reminderMinutes == null ? 'default' : String(task.reminderMinutes),
    // 반복 규칙은 원본의 것(회차로 열어도 원본 규칙을 보인다). 기준 날짜는 원본의 첫 회차
    repeat: toRepeat(task.rrule ?? null, task.startAt || task.dueDate || ''),
  };
}

/**
 * 반복 입력칸에서 첫 회차 기준으로 규칙 문자열을 만든다. 반복 안 함이면 null.
 * @param {typeof EMPTY_REPEAT} repeat
 * @param {string} dtstart 'YYYY-MM-DD' 또는 'YYYY-MM-DDTHH:mm'
 * @returns {string | null}
 */
export function repeatToRule(repeat, dtstart) {
  if (!repeat.kind) return null;
  if (repeat.kind === 'custom') return repeat.custom;
  const end =
    repeat.endType === 'until'
      ? { type: 'until', until: repeat.until }
      : repeat.endType === 'count'
        ? { type: 'count', count: Number(repeat.count) }
        : { type: 'never' };
  if (end.type === 'until' && !isValidDateString(end.until)) {
    throw new ValidationError({ rrule: '반복을 끝낼 날짜를 골라 주세요.' });
  }
  if (
    end.type === 'count' &&
    !(Number.isInteger(end.count) && end.count >= 1 && end.count <= 999)
  ) {
    throw new ValidationError({ rrule: '반복 횟수는 1~999 사이로 적어 주세요.' });
  }
  const kind = repeat.kind === 'biweekly' ? 'weekly' : repeat.kind;
  const interval = repeat.kind === 'biweekly' ? 2 : 1;
  try {
    return presetToRule({ kind, interval, weekdays: repeat.weekdays, end }, dtstart);
  } catch (err) {
    throw new ValidationError({ rrule: err.message });
  }
}

/**
 * 입력칸 값을 저장할 값으로 바꾼다. 문제가 있으면 칸별 안내(ValidationError)를 던진다.
 * - 시간 지정 켬: 시작·종료 시각(종일이면 날짜), 장소. 할 일 칸(시작일·마감일·상태)은 비운다(Q1)
 * - 시간 지정 끔: 할 일 칸. 시간 일정 칸은 비운다
 * @param {typeof EMPTY_DRAFT} draft
 */
export function draftToInput(draft) {
  const raw = {
    title: draft.title,
    description: draft.description,
    projectId: draft.projectId || null,
    tagIds: draft.tagIds,
    priority: Number(draft.priority),
    reminderMinutes: draft.reminder === 'default' ? null : Number(draft.reminder),
  };
  const errors = {};
  if (draft.timed) {
    const endDate = draft.eventEndDate || draft.eventStartDate;
    Object.assign(raw, {
      status: 'todo',
      startDate: null,
      dueDate: null,
      allDay: draft.allDay,
      startAt: draft.allDay
        ? draft.eventStartDate
        : `${draft.eventStartDate}T${draft.eventStartTime}`,
      endAt: draft.allDay ? endDate : `${endDate}T${draft.eventEndTime}`,
      location: draft.location,
    });
    if (!draft.eventStartDate) errors.startAt = '시작 날짜를 골라 주세요.';
    else if (!draft.allDay && !draft.eventStartTime) errors.startAt = '시작 시각을 적어 주세요.';
    if (!draft.allDay && !draft.eventEndTime) errors.endAt = '종료 시각을 적어 주세요.';
  } else {
    Object.assign(raw, {
      status: draft.status,
      startDate: draft.startDate,
      dueDate: draft.dueDate,
      startAt: null,
      endAt: null,
      allDay: false,
      location: null,
    });
  }
  // 반복 할 일은 마감일이 첫 회차다(D5). 마감일이 없으면 규칙을 만들지 않고 그 안내만 한다
  raw.rrule = null;
  if (draft.repeat.kind && !draft.timed && !draft.dueDate) {
    errors.rrule = '반복하는 할 일 일정에는 마감일이 있어야 합니다.';
  } else if (draft.repeat.kind && !errors.startAt) {
    try {
      raw.rrule = repeatToRule(draft.repeat, draft.timed ? raw.startAt : draft.dueDate);
    } catch (err) {
      if (err instanceof ValidationError) Object.assign(errors, err.fields);
      else throw err;
    }
  }

  let input;
  try {
    input = normalizeTaskInput(raw);
  } catch (err) {
    // 다른 칸 오류가 있어도 날짜·시각 순서 오류를 같이 보인다. 한 번 저장으로 고칠 곳을 모두 알린다
    if (err instanceof ValidationError) {
      throw new ValidationError({ ...orderErrors(raw), ...errors, ...err.fields });
    }
    throw err;
  }
  if (Object.keys(errors).length) throw new ValidationError({ ...orderErrors(raw), ...errors });
  assertDateOrder(input);
  assertTaskShape(input);
  return input;
}

/**
 * 날짜·시각 순서만 따로 검사한 오류(형식이 맞을 때만).
 * @param {Record<string, any>} raw
 */
function orderErrors(raw) {
  try {
    if (raw.startAt && raw.endAt && raw.endAt < raw.startAt) {
      return { endAt: '종료가 시작보다 이릅니다. 시각을 고쳐야 저장할 수 있습니다.' };
    }
    const dates = [raw.startDate, raw.dueDate];
    if (dates.every((d) => !d || isValidDateString(d))) {
      assertDateOrder({ startDate: raw.startDate || null, dueDate: raw.dueDate || null });
    }
  } catch (err) {
    if (err instanceof ValidationError) return err.fields;
  }
  return {};
}

/**
 * 반복 회차를 고칠 때 범위별로 보낼 값(editOccurrence의 patch).
 * - this: 반복 규칙은 보내지 않는다(그 회차만)
 * - following: 그대로(고른 회차부터 새 원본이 시작한다)
 * - all: 원본 전체를 바꾸므로, 회차에서 바꾼 시각 차이만큼 원본 첫 회차를 옮긴다(길이는 새 값)
 * @param {Record<string, any>} input draftToInput 결과
 * @param {{ scope: 'this' | 'following' | 'all', occurrenceStart: string, master: { startAt?: string | null, allDay?: boolean } }} ctx
 */
export function scopePatch(input, { scope, occurrenceStart, master }) {
  if (scope === 'this') {
    const { rrule: _ignored, ...rest } = input;
    return rest;
  }
  if (scope === 'following' || !input.startAt || !master.startAt) return input;
  if (input.allDay) {
    const shift = diffDays(dateOf(input.startAt), dateOf(occurrenceStart));
    const length = diffDays(input.endAt || input.startAt, input.startAt);
    const startAt = addDays(dateOf(master.startAt), shift);
    return { ...input, startAt, endAt: addDays(startAt, length) };
  }
  const shift = diffMinutes(input.startAt, occurrenceStart);
  const length = diffMinutes(input.endAt || input.startAt, input.startAt);
  const base = master.allDay
    ? `${dateOf(master.startAt)}T${timeOf(input.startAt)}`
    : master.startAt;
  const startAt = master.allDay ? base : addMinutes(base, shift);
  return { ...input, startAt, endAt: addMinutes(startAt, length) };
}
