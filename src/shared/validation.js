// 입력 검사. 메인이 모든 IPC 입력을 이 함수로 검사하고, 화면도 저장 전에 같은 함수로 미리 검사한다.
import { LIMITS, PRIORITY, TASK_SORTS, TASK_STATUS } from './constants.js';
import { isValidDateString } from './dates.js';
import { ValidationError } from './ipc-result.js';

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
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return out;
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
 * @returns {{ status: string | null, priority: number | null, includeDone: boolean, query: string, sort: string, projectId: string | null, tagId: string | null }}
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
