// Windows 알림 띄우기(v0.2 3단계). Electron Notification을 감싼다.
// - 알림 하나: 제목 = 일정 제목, 본문 = "10분 뒤 시작 · 10:00–11:00 · 3층 회의실" 같은 문구. 누르면 그 일정(회차)을 연다
// - 지난 알림: 하나로 묶어 "지난 알림 N건"(계획 4.3). 누르면 앱을 연다(목록 화면은 7단계)
// - "10분 뒤 다시" 단추(8단계, Q11): 기록 id가 있는 일정 알림에 단다. 누르면 onSnooze(기록 id)
//   Electron 45의 Windows 알림은 actions 단추와 action 이벤트를 지원한다(계획 9절 시험)
// - 검사 실행(capture)에서는 실제로 띄우지 않고 목록에 모은다. 설치본에서는 capture를 쓰지 않는다
// 알림은 OS 로컬 알림만 쓴다. 외부 접속은 없다(P9).
import { reminderBody } from '../../shared/reminders.js';

/** 알림 단추 글자 */
export const SNOOZE_LABEL = '10분 뒤 다시';

/** 앱 ID. build/electron-builder.yml의 appId와 같아야 Windows 알림에 앱 이름·아이콘이 나온다 */
export const APP_USER_MODEL_ID = 'com.my-schedule.desktop';

/**
 * 알림 본문. 다시 알림이면 앞에 "다시 알림 · "을 붙인다.
 * @param {import('../../shared/reminders.js').Reminder & { again?: boolean }} r
 */
export function noticeBody(r) {
  return r.again ? `다시 알림 · ${reminderBody(r)}` : reminderBody(r);
}

/**
 * 알림을 누르면 화면에 넘길 값. 반복 회차면 회차 맥락(D15 selectTask의 occurrence)을 함께 넘긴다.
 * alert: 상세 맨 위 알림 줄(알림 시각·본문, "10분 뒤 다시"에 쓸 기록 id)
 * @param {import('../../shared/reminders.js').Reminder & { logId?: string | null, again?: boolean, snoozeUntil?: string }} r
 */
export function openPayload(r) {
  const alert = {
    logId: r.logId ?? null,
    at: r.again ? r.snoozeUntil : r.fireAt,
    text: noticeBody(r),
  };
  if (!r.recurrenceId) return { taskId: r.taskId, occurrence: null, alert };
  return {
    taskId: r.taskId,
    occurrence: {
      recurrenceId: r.recurrenceId,
      startAt: r.startAt,
      endAt: r.endAt,
      overrideId: r.overrideId,
    },
    alert,
  };
}

/**
 * @param {{
 *   Notification: typeof import('electron').Notification,
 *   onOpen: (payload: ReturnType<typeof openPayload>) => void,
 *   onOpenMissed: (count: number) => void,
 *   onOpenApp?: () => void,
 *   onSnooze?: (logId: string) => void,
 *   capture?: Array<object> | null,
 * }} deps
 * - capture: 검사 실행에서 알림을 모을 배열(있으면 실제로 띄우지 않는다)
 */
export function createNotifier({
  Notification,
  onOpen,
  onOpenMissed,
  onOpenApp = () => {},
  onSnooze = () => {},
  capture = null,
}) {
  // 띄운 알림을 잡아 둔다(가비지 컬렉션되면 누르기가 사라진다). 누르거나 닫으면 놓는다
  const alive = new Set();

  /**
   * @param {{ title: string, body: string }} content
   * @param {() => void} onClick
   * @param {object} meta 검사용 설명
   * @param {boolean} sound
   * @param {(() => void) | null} [snooze] 있으면 "10분 뒤 다시" 단추를 단다
   */
  const notify = (content, onClick, meta, sound, snooze = null) => {
    if (capture) {
      capture.push({
        ...content,
        ...meta,
        silent: !sound,
        actions: snooze ? [SNOOZE_LABEL] : [],
        click: onClick,
        ...(snooze ? { snooze } : {}),
      });
      return;
    }
    if (!Notification.isSupported()) return;
    // 소리는 Windows 기본 알림 소리(Q7). 설정에서 끄면 소리 없이 띄운다
    const n = new Notification({
      title: content.title,
      body: content.body,
      silent: !sound,
      ...(snooze ? { actions: [{ type: 'button', text: SNOOZE_LABEL }] } : {}),
    });
    alive.add(n);
    const release = () => alive.delete(n);
    n.on('click', () => {
      release();
      onClick();
    });
    n.on('action', () => {
      release();
      snooze?.();
    });
    n.on('close', release);
    n.show();
  };

  return {
    /**
     * @param {import('../../shared/reminders.js').Reminder & { logId?: string | null, again?: boolean }} r
     * @param {{ sound?: boolean }} [options]
     */
    show(r, { sound = true } = {}) {
      notify(
        { title: r.title, body: noticeBody(r) },
        () => onOpen(openPayload(r)),
        {
          kind: r.kind,
          taskId: r.taskId,
          occurrenceKey: r.occurrenceKey,
          fireAt: r.fireAt,
          again: Boolean(r.again),
        },
        sound,
        r.logId ? () => onSnooze(r.logId) : null,
      );
    },
    /**
     * @param {Array<import('../../shared/reminders.js').Reminder>} list
     * @param {{ sound?: boolean }} [options]
     */
    showMissed(list, { sound = true } = {}) {
      const first = list[0];
      const body =
        list.length === 1
          ? `${first.title} · ${reminderBody(first)}`
          : `${first.title} 외 ${list.length - 1}건. 앱이 꺼져 있던 동안 지난 알림입니다.`;
      notify(
        { title: `지난 알림 ${list.length}건`, body },
        () => onOpenMissed(list.length),
        { kind: 'missed', count: list.length },
        sound,
      );
    },
    /**
     * 앱 안내(처음 닫을 때 트레이 안내 등). 누르면 앱을 연다. 소리는 내지 않는다
     * @param {{ title: string, body: string }} content
     */
    notice(content) {
      notify(content, onOpenApp, { kind: 'notice' }, false);
    },
  };
}
