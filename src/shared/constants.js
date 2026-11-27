// 메인·preload·화면이 같이 쓰는 상수.

/** IPC 채널 이름. preload와 메인이 이 값만 쓴다. */
export const IPC = Object.freeze({
  APP_GET_INFO: 'app:getInfo',
  TASKS_LIST: 'tasks:list',
  TASKS_GET: 'tasks:get',
  TASKS_CREATE: 'tasks:create',
  TASKS_UPDATE: 'tasks:update',
  TASKS_REMOVE: 'tasks:remove',
  TASKS_RESTORE: 'tasks:restore',
  TASKS_LIST_DELETED: 'tasks:listDeleted',
  TASKS_COUNTS: 'tasks:counts',
});

/** 업무 상태 값과 화면 이름(확정: 대기/진행/완료). */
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

/** 입력 길이 제한 */
export const LIMITS = Object.freeze({ title: 200, description: 10000, query: 100 });
