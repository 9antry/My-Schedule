// 입력 검사. 메인이 모든 IPC 입력을 이 함수로 검사하고, 화면도 저장 전에 같은 함수로 미리 검사한다.
import { LIMITS, PRIORITY, TASK_SORTS, TASK_STATUS } from './constants.js';
import { isValidDateString } from './dates.js';
import { ValidationError } from './ipc-result.js';
import { ruleError } from './recurrence.js';
import { REMINDER_MAX_MINUTES, REMINDER_OFF } from './reminders.js';
import { isValidDateTime } from './time.js';

/** 일정에 넣을 수 있는 칸 */
export const TASK_FIELDS = Object.freeze([
  'title',
  'description',
  'status',
  'priority',
  'startDate',
  'dueDate',
  'projectId',
  'tagIds',
  // 시간 일정(D15, 계획 2026-11-30-calendar-events 5.3)
  'startAt',
  'endAt',
  'allDay',
  'location',
  // 반복(원본 행에만)
  'rrule',
  // 미리 알림(v0.2): null = 기본값, -1 = 알림 없음, 0 이상 = 기준 시각보다 몇 분 전
  'reminderMinutes',
]);

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * 일정 입력을 검사하고 저장할 모양으로 바꾼다. 문제가 있으면 ValidationError를 던진다.
 * - 모르는 칸은 거부한다.
 * - partial이 true면 들어온 칸만 검사한다(수정). 아니면 제목이 꼭 있어야 한다(생성).
 * - 빈 날짜·빈 설명은 null로 바꾼다.
 * @param {unknown} input
 * @param {{ partial?: boolean, fields?: readonly string[] }} [options]
 * @returns {Record<string, unknown>}
 */
export function normalizeTaskInput(input, { partial = false, fields = TASK_FIELDS } = {}) {
  if (!isPlainObject(input)) throw new ValidationError({ _: '일정 정보가 올바르지 않습니다.' });
  const errors = {};
  const out = {};
  for (const key of Object.keys(input)) {
    if (!fields.includes(key)) errors[key] = `알 수 없는 칸입니다: ${key}`;
  }
  const has = (k) => Object.prototype.hasOwnProperty.call(input, k);

  if (has('title') || !partial) {
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    if (!title) errors.title = '제목을 적어 주세요.';
    else if (title.length > LIMITS.title)
      errors.title = `제목은 ${LIMITS.title}자까지 쓸 수 있습니다.`;
    else out.title = title;
  }
  if (has('description')) {
    const d = input.description;
    if (d != null && typeof d !== 'string') errors.description = '설명이 올바르지 않습니다.';
    else if (d && d.length > LIMITS.description)
      errors.description = `설명은 ${LIMITS.description}자까지 쓸 수 있습니다.`;
    else out.description = d ? d : null;
  }
  if (has('status')) {
    if (!Object.hasOwn(TASK_STATUS, input.status)) errors.status = '상태 값이 올바르지 않습니다.';
    else out.status = input.status;
  }
  if (has('priority')) {
    const p = Number(input.priority);
    if (!Number.isInteger(p) || !Object.hasOwn(PRIORITY, p))
      errors.priority = '우선순위 값이 올바르지 않습니다.';
    else out.priority = p;
  }
  for (const key of ['startDate', 'dueDate']) {
    if (!has(key)) continue;
    const v = input[key];
    if (v == null || v === '') out[key] = null;
    else if (!isValidDateString(v)) errors[key] = '날짜 형식이 올바르지 않습니다.';
    else out[key] = v;
  }
  if (has('projectId')) {
    const v = input.projectId;
    if (v == null || v === '') out.projectId = null;
    else if (typeof v !== 'string' || v.length > 64)
      errors.projectId = '프로젝트 값이 올바르지 않습니다.';
    else out.projectId = v;
  }
  if (has('tagIds')) {
    const v = input.tagIds;
    if (!Array.isArray(v) || v.some((id) => typeof id !== 'string' || !id || id.length > 64))
      errors.tagIds = '태그 값이 올바르지 않습니다.';
    else if (new Set(v).size > LIMITS.tagsPerTask)
      errors.tagIds = `태그는 ${LIMITS.tagsPerTask}개까지 붙일 수 있습니다.`;
    else out.tagIds = [...new Set(v)];
  }
  for (const key of ['startAt', 'endAt']) {
    if (!has(key)) continue;
    const v = input[key];
    // 형식(시각 또는 종일 날짜)은 여기서, 종일 여부와 맞는지는 assertTaskShape에서 본다
    if (v == null || v === '') out[key] = null;
    else if (!isValidDateTime(v) && !isValidDateString(v))
      errors[key] = '시각 형식이 올바르지 않습니다.';
    else out[key] = v;
  }
  if (has('allDay')) {
    if (typeof input.allDay !== 'boolean') errors.allDay = '종일 값이 올바르지 않습니다.';
    else out.allDay = input.allDay;
  }
  if (has('location')) {
    const v = input.location;
    if (v != null && typeof v !== 'string') errors.location = '장소가 올바르지 않습니다.';
    else if (v && v.trim().length > LIMITS.location)
      errors.location = `장소는 ${LIMITS.location}자까지 쓸 수 있습니다.`;
    else out.location = v && v.trim() ? v.trim() : null;
  }
  if (has('reminderMinutes')) {
    const v = input.reminderMinutes;
    if (v == null) out.reminderMinutes = null;
    else if (!Number.isInteger(v) || v < REMINDER_OFF || v > REMINDER_MAX_MINUTES)
      errors.reminderMinutes = '미리 알림 시간이 올바르지 않습니다.';
    else out.reminderMinutes = v;
  }
  if (has('rrule')) {
    const v = input.rrule;
    if (v == null || v === '') out.rrule = null;
    else {
      const error = ruleError(v);
      if (error) errors.rrule = error;
      else out.rrule = v;
    }
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return out;
}

/**
 * 저장할 일정 전체(새로 만들 값, 또는 기존 값 + 고칠 값)가 맞는 모양인지 검사한다.
 * - 할 일 일정: 시작일 ≤ 마감일. 반복하려면 마감일이 있어야 한다(첫 회차, D5)
 * - 시간 일정(startAt 있음, D13): 시작일·마감일을 쓰지 않는다. 상태는 대기 그대로(Q1).
 *   종일이면 시작·종료가 날짜, 아니면 시각. 종료 ≥ 시작
 * - 장소는 시간 일정에만 쓴다
 * @param {{ startDate?: string | null, dueDate?: string | null, startAt?: string | null, endAt?: string | null, allDay?: boolean, location?: string | null, rrule?: string | null, status?: string }} task
 */
export function assertTaskShape(task) {
  assertDateOrder(task);
  const errors = {};
  if (task.startAt) {
    if (task.startDate || task.dueDate) {
      errors.startAt = '시간 일정에는 시작일·마감일을 함께 쓸 수 없습니다.';
    }
    if (task.status && task.status !== 'todo') {
      errors.status = '시간 일정에는 상태를 쓰지 않습니다.';
    }
    const allDay = Boolean(task.allDay);
    const okFormat = allDay ? isValidDateString : isValidDateTime;
    const kind = allDay ? '날짜' : '시각';
    if (!okFormat(task.startAt)) errors.startAt = `종일 여부에 맞는 시작 ${kind}을 적어 주세요.`;
    if (task.endAt) {
      if (!okFormat(task.endAt)) errors.endAt = `종일 여부에 맞는 종료 ${kind}을 적어 주세요.`;
      else if (task.endAt < task.startAt)
        errors.endAt = '종료가 시작보다 이릅니다. 시각을 고쳐야 저장할 수 있습니다.';
    }
  } else {
    if (task.endAt) errors.endAt = '시작 시각 없이 종료 시각만 쓸 수 없습니다.';
    if (task.allDay) errors.allDay = '종일은 시간 일정에만 씁니다.';
    if (task.location) errors.location = '장소는 시간 일정에만 씁니다.';
    if (task.rrule && !task.dueDate) {
      errors.rrule = '반복하는 할 일 일정에는 마감일이 있어야 합니다.';
    }
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
}

/**
 * 프로젝트·태그 입력을 검사한다.
 * @param {unknown} input
 * @param {{ partial?: boolean }} [options]
 * @returns {{ name?: string }}
 */
export function normalizeCategoryInput(input, { partial = false } = {}) {
  if (!isPlainObject(input)) throw new ValidationError({ _: '입력이 올바르지 않습니다.' });
  const errors = {};
  for (const key of Object.keys(input)) {
    if (key !== 'name') errors[key] = `알 수 없는 칸입니다: ${key}`;
  }
  const out = {};
  if ('name' in input || !partial) {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name) errors.name = '이름을 적어 주세요.';
    else if (name.length > LIMITS.categoryName)
      errors.name = `이름은 ${LIMITS.categoryName}자까지 쓸 수 있습니다.`;
    else out.name = name;
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return out;
}

/**
 * 시작일·마감일 순서를 검사한다(확정: 시작일이 마감일보다 늦으면 저장을 막음).
 * @param {{ startDate?: string | null, dueDate?: string | null }} task
 */
export function assertDateOrder({ startDate, dueDate }) {
  if (startDate && dueDate && startDate > dueDate) {
    throw new ValidationError({
      dueDate: '시작일이 마감일보다 늦습니다. 날짜를 고쳐야 저장할 수 있습니다.',
    });
  }
}

/**
 * 목록 조회 조건을 검사한다.
 * @param {unknown} input
 * @returns {{ status: string | null, priority: number | null, includeDone: boolean, includePast: boolean, query: string, sort: string, projectId: string | null, tagId: string | null, today: string | null }}
 */
export function normalizeListOptions(input = {}) {
  if (!isPlainObject(input)) throw new ValidationError({ _: '조회 조건이 올바르지 않습니다.' });
  const allowed = [
    'status',
    'priority',
    'includeDone',
    'query',
    'sort',
    'projectId',
    'tagId',
    'today',
    'includePast',
  ];
  const errors = {};
  for (const key of Object.keys(input)) {
    if (!allowed.includes(key)) errors[key] = `알 수 없는 조건입니다: ${key}`;
  }
  const status = input.status || null;
  if (status && !Object.hasOwn(TASK_STATUS, status)) errors.status = '상태 값이 올바르지 않습니다.';
  const priority = input.priority ? Number(input.priority) : null;
  if (priority != null && !Object.hasOwn(PRIORITY, priority))
    errors.priority = '우선순위 값이 올바르지 않습니다.';
  const sort = input.sort || 'due-asc';
  if (!Object.hasOwn(TASK_SORTS, sort)) errors.sort = '정렬 값이 올바르지 않습니다.';
  const query = typeof input.query === 'string' ? input.query.trim().slice(0, LIMITS.query) : '';
  for (const key of ['projectId', 'tagId']) {
    if (input[key] != null && typeof input[key] !== 'string')
      errors[key] = '값이 올바르지 않습니다.';
  }
  if (input.today != null && !isValidDateString(input.today))
    errors.today = '날짜가 올바르지 않습니다.';
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return {
    // 오늘 날짜를 주면 오늘 완료한 일정은 "완료 포함" 없이도 목록에 남는다(검토 수정 1-1).
    today: input.today || null,
    status,
    priority,
    includeDone: Boolean(input.includeDone),
    // 끝난 시간 일정도 보일지(Q10). 기본은 숨긴다. 오늘 날짜(today)를 줄 때만 가린다
    includePast: Boolean(input.includePast),
    query,
    sort,
    projectId: input.projectId || null,
    tagId: input.tagId || null,
  };
}

/**
 * id 인자를 검사한다.
 * @param {unknown} id
 * @returns {string}
 */
export function assertId(id) {
  if (typeof id !== 'string' || !id || id.length > 64) {
    throw new ValidationError({ id: 'id가 올바르지 않습니다.' });
  }
  return id;
}
