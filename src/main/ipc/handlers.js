// 채널별 IPC 처리기 목록. 입력 검사는 저장소가 shared/validation.js로 한다.
import { IPC } from '../../shared/constants.js';
import { isValidDateString } from '../../shared/dates.js';
import { ValidationError } from '../../shared/ipc-result.js';
import { createProjectRepository, createTagRepository } from '../db/repositories/categories.js';
import { createTaskRepository } from '../db/repositories/tasks.js';

/**
 * 화면이 보낸 '오늘' 날짜를 검사한다.
 * @param {unknown} today
 * @returns {string}
 */
function assertToday(today) {
  if (!isValidDateString(today)) throw new ValidationError({ today: '날짜가 올바르지 않습니다.' });
  return today;
}

/**
 * 처리기 목록을 만든다.
 * @param {{ db: import('better-sqlite3').Database, appInfo: () => object }} deps
 * @returns {Record<string, (...args: unknown[]) => unknown>}
 */
export function createHandlers({ db, appInfo }) {
  const tasks = createTaskRepository(db);
  const projects = createProjectRepository(db);
  const tags = createTagRepository(db);
  return {
    [IPC.APP_GET_INFO]: appInfo,
    [IPC.TASKS_LIST]: (options) => tasks.list(options ?? {}),
    [IPC.TASKS_GET]: (id) => tasks.get(id),
    [IPC.TASKS_CREATE]: (input) => tasks.create(input),
    [IPC.TASKS_UPDATE]: (id, patch) => tasks.update(id, patch),
    [IPC.TASKS_REMOVE]: (id) => tasks.remove(id),
    [IPC.TASKS_RESTORE]: (id) => tasks.restore(id),
    [IPC.TASKS_LIST_DELETED]: () => tasks.listDeleted(),
    [IPC.TASKS_COUNTS]: (today) => tasks.counts(assertToday(today)),
    [IPC.TASKS_TODAY]: (today) => tasks.today(assertToday(today)),
    [IPC.PROJECTS_LIST]: () => projects.list(),
    [IPC.PROJECTS_CREATE]: (input) => projects.create(input),
    [IPC.PROJECTS_UPDATE]: (id, patch) => projects.update(id, patch),
    [IPC.PROJECTS_REMOVE]: (id) => projects.remove(id),
    [IPC.TAGS_LIST]: () => tags.list(),
    [IPC.TAGS_CREATE]: (input) => tags.create(input),
    [IPC.TAGS_UPDATE]: (id, patch) => tags.update(id, patch),
    [IPC.TAGS_REMOVE]: (id) => tags.remove(id),
  };
}
