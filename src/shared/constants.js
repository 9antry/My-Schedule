// 메인·preload·화면이 같이 쓰는 상수.

/** IPC 채널 이름. preload와 메인이 이 값만 쓴다. */
export const IPC = Object.freeze({
  APP_GET_INFO: 'app:getInfo',
  UPDATE_CHECK: 'update:check',
  UPDATE_DOWNLOAD: 'update:download',
  UPDATE_CANCEL: 'update:cancel',
  UPDATE_INSTALL: 'update:install',
  UPDATE_OPEN_RELEASE: 'update:openRelease',
  TASKS_LIST: 'tasks:list',
  TASKS_GET: 'tasks:get',
  TASKS_CREATE: 'tasks:create',
  TASKS_UPDATE: 'tasks:update',
  TASKS_REMOVE: 'tasks:remove',
  TASKS_RESTORE: 'tasks:restore',
  TASKS_LIST_DELETED: 'tasks:listDeleted',
  TASKS_COUNTS: 'tasks:counts',
  TASKS_TODAY: 'tasks:today',
  TASKS_PURGE: 'tasks:purge',
  TASKS_CALENDAR: 'tasks:calendar',
  TASKS_DAY: 'tasks:day',
  TASKS_OCCURRENCES: 'tasks:occurrences',
  TASKS_EDIT_OCCURRENCE: 'tasks:editOccurrence',
  TASKS_REMOVE_OCCURRENCE: 'tasks:removeOccurrence',
  REMINDERS_GET_SETTINGS: 'reminders:getSettings',
  REMINDERS_SET_SETTINGS: 'reminders:setSettings',
  REMINDERS_LIST: 'reminders:list',
  REMINDERS_MARK_SEEN: 'reminders:markSeen',
  REMINDERS_NEXT: 'reminders:next',
  REMINDERS_MISSED: 'reminders:missed',
  REMINDERS_SNOOZE: 'reminders:snooze',
  WINDOW_GET_PREFS: 'window:getPrefs',
  WINDOW_SET_PREF: 'window:setPref',
  PROJECTS_LIST: 'projects:list',
  PROJECTS_CREATE: 'projects:create',
  PROJECTS_UPDATE: 'projects:update',
  PROJECTS_REMOVE: 'projects:remove',
  PROJECTS_USAGE: 'projects:usage',
  PROJECTS_MOVE: 'projects:move',
  SECTIONS_LIST: 'sections:list',
  SECTIONS_CREATE: 'sections:create',
  SECTIONS_UPDATE: 'sections:update',
  SECTIONS_REMOVE: 'sections:remove',
  UI_GET_PREFS: 'ui:getPrefs',
  UI_SET_PREF: 'ui:setPref',
  TAGS_LIST: 'tags:list',
  TAGS_CREATE: 'tags:create',
  TAGS_UPDATE: 'tags:update',
  TAGS_REMOVE: 'tags:remove',
  BACKUP_EXPORT: 'backup:export',
  BACKUP_PICK_RESTORE: 'backup:pickRestore',
  BACKUP_INSPECT_AUTO: 'backup:inspectAuto',
  BACKUP_RESTORE: 'backup:restore',
  BACKUP_AUTO_STATUS: 'backup:autoStatus',
  BACKUP_SET_AUTO: 'backup:setAuto',
});

/** 일정 상태 값과 화면 이름(확정: 대기/진행/완료). */
export const TASK_STATUS = Object.freeze({ todo: '대기', doing: '진행', done: '완료' });

/** 우선순위 값과 화면 이름(확정: 3단계, 기본 보통). */
export const PRIORITY = Object.freeze({ 1: '높음', 2: '보통', 3: '낮음' });
export const DEFAULT_PRIORITY = 2;

/** 목록 정렬 방법과 화면 이름(프로토타입 A 승인 순서). */
export const TASK_SORTS = Object.freeze({
  'due-asc': '마감일 빠른 순',
  'due-desc': '마감일 늦은 순',
  'priority-asc': '우선순위 높은 순',
  'created-desc': '최근 만든 순',
  'title-asc': '제목 가나다순',
});
export const DEFAULT_TASK_SORT = 'due-asc';

/** 반복 일정 회차를 고치거나 지울 때의 범위: 이번만 / 이후 모두 / 모든 회차 */
export const OCCURRENCE_SCOPES = Object.freeze(['this', 'following', 'all']);

/** 입력 길이 제한 */
export const LIMITS = Object.freeze({
  title: 200,
  description: 10000,
  query: 100,
  categoryName: 50,
  tagsPerTask: 20,
  location: 200,
});

/** 새 프로젝트에 차례로 붙이는 색(v0.1은 색 고르기 없음) */
export const PROJECT_COLORS = Object.freeze([
  '#2f5fd0',
  '#2e7d5b',
  '#9a6512',
  '#7a4cc2',
  '#c3352b',
  '#2a7f8f',
]);

/** 백업 파일 확장자(확정 9절 7번). 내용은 SQLite 파일이다. */
export const BACKUP_EXT = 'msbackup';

/** 자동 백업 보관 개수(확정 9절 9번: 기본 7, 범위 1~30) */
export const AUTO_BACKUP_KEEP = Object.freeze({ min: 1, max: 30, default: 7 });

/** 백업 파일을 되살릴 수 없을 때의 오류 코드 */
export const BACKUP_ERRORS = Object.freeze({
  BROKEN: 'BACKUP_BROKEN',
  FOREIGN: 'BACKUP_FOREIGN',
  TOO_NEW: 'BACKUP_TOO_NEW',
});

/** 메인 → 화면 알림 채널(업데이트 받기 진행률). IPC 처리기가 아니라 이벤트다. */
export const UPDATE_PROGRESS_EVENT = 'update:progress';

/** 메인 → 화면: 알림을 눌러 일정(회차)을 연다 { taskId, occurrence } */
export const REMINDER_OPEN_EVENT = 'reminder:open';
/** 메인 → 화면: 지난 알림 요약을 눌렀다 { count } */
export const REMINDER_MISSED_EVENT = 'reminder:missed';
/** 메인 → 화면: 지난 알림 기록이 늘었다(켜 둔 동안 절전에서 깨어남 등). 화면은 목록·건수를 다시 읽는다 */
export const REMINDER_CHANGED_EVENT = 'reminder:changed';

/** 업데이트를 받는 공개 저장소(P10). 토큰 없이 읽는다. */
export const UPDATE_REPO = Object.freeze({ owner: '9antry', repo: 'My-Schedule' });
