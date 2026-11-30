// 알림 검사용 실행 옵션(v0.2 3단계). 설치본(isPackaged)에서는 모두 무시한다(기존 readTestOptions와 같은 원칙).
// - MY_SCHEDULE_TEST_NOTIFY=capture: 알림을 실제로 띄우지 않고 모은다
// - MY_SCHEDULE_TEST_NOW='YYYY-MM-DDTHH:mm': 앱이 보는 지금 시각을 이 로컬 시각에서 시작한다(그 뒤로는 실제처럼 흐름)
import { isValidDateTime } from '../../shared/time.js';
import { toLocalDate } from '../../shared/reminders.js';

export const TEST_NOTIFY_ENV = 'MY_SCHEDULE_TEST_NOTIFY';
export const TEST_NOW_ENV = 'MY_SCHEDULE_TEST_NOW';

/**
 * @param {Record<string, string | undefined>} env
 * @param {boolean} isPackaged
 * @returns {{ capture: boolean, startAt: Date | null }}
 */
export function readReminderTestOptions(env, isPackaged) {
  if (isPackaged) return { capture: false, startAt: null };
  const now = env[TEST_NOW_ENV];
  return {
    capture: env[TEST_NOTIFY_ENV] === 'capture',
    startAt: now && isValidDateTime(now) ? toLocalDate(now) : null,
  };
}
