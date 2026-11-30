// 화면에 여는 API. 화면은 window.api로만 메인과 주고받는다(P9).
import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC,
  REMINDER_MISSED_EVENT,
  REMINDER_CHANGED_EVENT,
  REMINDER_OPEN_EVENT,
  UPDATE_PROGRESS_EVENT,
} from '../shared/constants.js';
import { unwrapResult } from '../shared/ipc-result.js';

/**
 * 메인에 요청하고 봉투를 풀어 돌려준다. 실패하면 { name, code, message, fields } 보통 객체를 던진다
 * (Error를 던지면 contextBridge가 code·fields를 버린다. src/shared/ipc-result.js toIpcError)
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
  update: Object.freeze({
    /** 최신 버전 확인 { status: 'dev' | 'latest' | 'available', current, latest?, canInstall?, releaseUrl? } */
    check: () => call(IPC.UPDATE_CHECK),
    /** 새 버전 받기(진행률은 onProgress) */
    download: () => call(IPC.UPDATE_DOWNLOAD),
    /** 받기 취소 */
    cancel: () => call(IPC.UPDATE_CANCEL),
    /** 받은 새 버전 설치 후 다시 실행(앱이 닫힌다) */
    install: () => call(IPC.UPDATE_INSTALL),
    /** 릴리스 페이지를 브라우저로 열기 */
    openReleasePage: () => call(IPC.UPDATE_OPEN_RELEASE),
    /**
     * 받기 진행률 { percent, transferred, total }을 받는다. 그만 받을 때 부를 함수를 돌려준다.
     * @param {(progress: { percent: number, transferred: number, total: number }) => void} callback
     * @returns {() => void}
     */
    onProgress: (callback) => {
      const listener = (_event, progress) => callback(progress);
      ipcRenderer.on(UPDATE_PROGRESS_EVENT, listener);
      return () => ipcRenderer.removeListener(UPDATE_PROGRESS_EVENT, listener);
    },
  }),
  tasks: Object.freeze({
    /** 일정 목록. 조건: status, priority, includeDone, query, sort, projectId, tagId */
    list: (options) => call(IPC.TASKS_LIST, options),
    /** 일정 하나 */
    get: (id) => call(IPC.TASKS_GET, id),
    /** 일정 만들기 */
    create: (input) => call(IPC.TASKS_CREATE, input),
    /** 일정 고치기 */
    update: (id, patch) => call(IPC.TASKS_UPDATE, id, patch),
    /** 휴지통으로 옮기기 */
    remove: (id) => call(IPC.TASKS_REMOVE, id),
    /** 휴지통에서 되살리기 */
    restore: (id) => call(IPC.TASKS_RESTORE, id),
    /** 휴지통 목록 */
    listDeleted: () => call(IPC.TASKS_LIST_DELETED),
    /** 메뉴 건수. today는 'YYYY-MM-DD' */
    counts: (today) => call(IPC.TASKS_COUNTS, today),
    /** "오늘" 화면 칸 목록. today는 'YYYY-MM-DD' */
    today: (today) => call(IPC.TASKS_TODAY, today),
    /** 휴지통 일정 영구 삭제(되돌릴 수 없음) */
    purge: (ids) => call(IPC.TASKS_PURGE, ids),
    /** 캘린더 날짜별 건수 { 'YYYY-MM-DD': { planned, done } }. from·to는 포함 */
    calendar: (from, to) => call(IPC.TASKS_CALENDAR, from, to),
    /** 캘린더에서 고른 날의 { planned, done } 일정 목록 */
    day: (date) => call(IPC.TASKS_DAY, date),
    /** 시간 일정 회차 목록(반복 펼침, 시작 순서). from·to는 'YYYY-MM-DD', 포함 */
    occurrences: (from, to) => call(IPC.TASKS_OCCURRENCES, from, to),
    /** 반복 일정 회차 고치기. scope: 'this' | 'following' | 'all' */
    editOccurrence: (id, recurrenceId, scope, patch) =>
      call(IPC.TASKS_EDIT_OCCURRENCE, id, recurrenceId, scope, patch),
    /** 반복 일정 회차 지우기(지운 표시만). scope: 'this' | 'following' | 'all' */
    removeOccurrence: (id, recurrenceId, scope) =>
      call(IPC.TASKS_REMOVE_OCCURRENCE, id, recurrenceId, scope),
  }),
  reminders: Object.freeze({
    /** 알림 설정 { enabled, eventMinutes, dueTime, allDayTime, lookbackDays } */
    getSettings: () => call(IPC.REMINDERS_GET_SETTINGS),
    /** 알림 설정 고치기(들어온 칸만) */
    setSettings: (input) => call(IPC.REMINDERS_SET_SETTINGS, input),
    /** 알림 기록 목록. status: 'shown' | 'missed' | 'seen' | 'snoozed' */
    list: (status) => call(IPC.REMINDERS_LIST, status),
    /** 알림 기록을 확인함으로 표시 */
    markSeen: (ids) => call(IPC.REMINDERS_MARK_SEEN, ids),
    /** 다음 알림 { fireAt, title }(없으면 null) */
    next: () => call(IPC.REMINDERS_NEXT),
    /** 지난 알림 목록(일정 제목·시각·열 회차와 함께) */
    missed: () => call(IPC.REMINDERS_MISSED),
    /** 다시 알림: 그 알림 기록을 지금부터 10분 뒤에 다시 띄운다 { id, snoozeUntil } */
    snooze: (id) => call(IPC.REMINDERS_SNOOZE, id),
    /**
     * 알림을 눌렀을 때 { taskId, occurrence }를 받는다. 듣기를 끄는 함수를 돌려준다.
     * @param {(payload: { taskId: string, occurrence: object | null }) => void} callback
     */
    onOpen: (callback) => {
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on(REMINDER_OPEN_EVENT, listener);
      return () => ipcRenderer.removeListener(REMINDER_OPEN_EVENT, listener);
    },
    /**
     * 지난 알림 요약을 눌렀을 때 { count }를 받는다. 듣기를 끄는 함수를 돌려준다.
     * @param {(payload: { count: number }) => void} callback
     */
    onMissed: (callback) => {
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on(REMINDER_MISSED_EVENT, listener);
      return () => ipcRenderer.removeListener(REMINDER_MISSED_EVENT, listener);
    },
    /**
     * 지난 알림 기록이 늘었을 때 부른다. 듣기를 끄는 함수를 돌려준다.
     * @param {() => void} callback
     */
    onChanged: (callback) => {
      const listener = () => callback();
      ipcRenderer.on(REMINDER_CHANGED_EVENT, listener);
      return () => ipcRenderer.removeListener(REMINDER_CHANGED_EVENT, listener);
    },
  }),
  projects: Object.freeze({
    /** 살아 있는 프로젝트 목록 */
    list: () => call(IPC.PROJECTS_LIST),
    /** 프로젝트 만들기 { name } */
    create: (input) => call(IPC.PROJECTS_CREATE, input),
    /** 프로젝트 이름 바꾸기 { name } */
    update: (id, patch) => call(IPC.PROJECTS_UPDATE, id, patch),
    /** 프로젝트 영구 삭제(일정은 남고 "프로젝트 없음"이 된다) */
    remove: (id) => call(IPC.PROJECTS_REMOVE, id),
    /** 프로젝트 안 일정 수 { taskCount } */
    usage: (id) => call(IPC.PROJECTS_USAGE, id),
    /** 프로젝트 옮기기 { sectionId: 섹션 id 또는 null, beforeId: 이 프로젝트 앞(없으면 끝) } */
    move: (id, target) => call(IPC.PROJECTS_MOVE, id, target),
  }),
  sections: Object.freeze({
    /** 프로젝트 섹션 목록 */
    list: () => call(IPC.SECTIONS_LIST),
    /** 섹션 만들기 { name } */
    create: (input) => call(IPC.SECTIONS_CREATE, input),
    /** 섹션 이름 바꾸기 { name } */
    update: (id, patch) => call(IPC.SECTIONS_UPDATE, id, patch),
    /** 섹션 지우기(안의 프로젝트는 섹션 없음으로) */
    remove: (id) => call(IPC.SECTIONS_REMOVE, id),
  }),
  appWindow: Object.freeze({
    /** 창과 시작 설정 { closeToTray } */
    getPrefs: () => call(IPC.WINDOW_GET_PREFS),
    /** 창과 시작 설정 하나 바꾸기 */
    setPref: (key, value) => call(IPC.WINDOW_SET_PREF, key, value),
  }),
  ui: Object.freeze({
    /** 화면 설정 { sidebarCollapsed, theme: 'system' | 'light' | 'dark' } */
    getPrefs: () => call(IPC.UI_GET_PREFS),
    /** 화면 설정 하나 바꾸기 */
    setPref: (key, value) => call(IPC.UI_SET_PREF, key, value),
  }),
  tags: Object.freeze({
    /** 살아 있는 태그 목록 */
    list: () => call(IPC.TAGS_LIST),
    /** 태그 만들기 { name } */
    create: (input) => call(IPC.TAGS_CREATE, input),
    /** 태그 이름 바꾸기 { name } */
    update: (id, patch) => call(IPC.TAGS_UPDATE, id, patch),
    /** 태그 지우기(일정에서도 떨어진다) */
    remove: (id) => call(IPC.TAGS_REMOVE, id),
  }),
  backup: Object.freeze({
    /** 저장 위치를 골라 백업 파일로 내보내기. 취소하면 null */
    exportFile: () => call(IPC.BACKUP_EXPORT),
    /** 되살릴 파일을 골라 검사. 취소하면 null, 되살릴 수 없으면 오류 */
    pickRestoreFile: () => call(IPC.BACKUP_PICK_RESTORE),
    /** 자동 백업 하나를 검사 */
    inspectAuto: (name) => call(IPC.BACKUP_INSPECT_AUTO, name),
    /** 검사한 파일(token)로 되살리기 */
    restore: (token) => call(IPC.BACKUP_RESTORE, token),
    /** 자동 백업 설정·목록·마지막 실패 */
    autoStatus: () => call(IPC.BACKUP_AUTO_STATUS),
    /** 자동 백업 설정 바꾸기 { enabled?, keep? } */
    setAuto: (patch) => call(IPC.BACKUP_SET_AUTO, patch),
  }),
});

contextBridge.exposeInMainWorld('api', api);
