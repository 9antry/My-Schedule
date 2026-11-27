// 화면에 여는 API. 화면은 window.api로만 메인과 주고받는다(P9).
import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/constants.js';
import { unwrapResult } from '../shared/ipc-result.js';

/**
 * 메인에 요청하고 봉투를 풀어 돌려준다. 실패하면 code·fields가 붙은 Error를 던진다.
 * @param {string} channel
 * @param {...unknown} args
 * @returns {Promise<any>}
 */
const call = async (channel, ...args) => unwrapResult(await ipcRenderer.invoke(channel, ...args));

const api = Object.freeze({
  app: Object.freeze({
    /** 앱 정보(이름, 버전, 데이터 위치) */
    getInfo: () => call(IPC.APP_GET_INFO),
  }),
  tasks: Object.freeze({
    /** 업무 목록. 조건: status, priority, includeDone, query, sort, projectId, tagId */
    list: (options) => call(IPC.TASKS_LIST, options),
    /** 업무 하나 */
    get: (id) => call(IPC.TASKS_GET, id),
    /** 업무 만들기 */
    create: (input) => call(IPC.TASKS_CREATE, input),
    /** 업무 고치기 */
    update: (id, patch) => call(IPC.TASKS_UPDATE, id, patch),
    /** 휴지통으로 옮기기 */
    remove: (id) => call(IPC.TASKS_REMOVE, id),
    /** 휴지통에서 되살리기 */
    restore: (id) => call(IPC.TASKS_RESTORE, id),
    /** 휴지통 목록 */
    listDeleted: () => call(IPC.TASKS_LIST_DELETED),
    /** 메뉴 건수. today는 'YYYY-MM-DD' */
    counts: (today) => call(IPC.TASKS_COUNTS, today),
  }),
});

contextBridge.exposeInMainWorld('api', api);
