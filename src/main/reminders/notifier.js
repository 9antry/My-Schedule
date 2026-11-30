// Windows 알림 띄우기(v0.2 3단계). Electron Notification을 감싼다.
// - 알림 하나: 제목 = 일정 제목, 본문 = "10분 뒤 시작 · 10:00–11:00 · 3층 회의실" 같은 문구. 누르면 그 일정(회차)을 연다
// - 지난 알림: 하나로 묶어 "지난 알림 N건"(계획 4.3). 누르면 앱을 연다(목록 화면은 7단계)
// - 검사 실행(capture)에서는 실제로 띄우지 않고 목록에 모은다. 설치본에서는 capture를 쓰지 않는다
// 알림은 OS 로컬 알림만 쓴다. 외부 접속은 없다(P9).
import { reminderBody } from '../../shared/reminders.js';

/** 앱 ID. build/electron-builder.yml의 appId와 같아야 Windows 알림에 앱 이름·아이콘이 나온다 */
export const APP_USER_MODEL_ID = 'com.my-schedule.desktop';

/**
 * 알림을 누르면 화면에 넘길 값. 반복 회차면 회차 맥락(D15 selectTask의 occurrence)을 함께 넘긴다.
 * @param {import('../../shared/reminders.js').Reminder} r
 */
export function openPayload(r) {
  if (!r.recurrenceId) return { taskId: r.taskId, occurrence: null };
  return {
    taskId: r.taskId,
    occurrence: {
      recurrenceId: r.recurrenceId,
      startAt: r.startAt,
      endAt: r.endAt,
      overrideId: r.overrideId,
    },
  };
}

/**
 * @param {{
 *   Notification: typeof import('electron').Notification,
 *   onOpen: (payload: ReturnType<typeof openPayload>) => void,
 *   onOpenMissed: (count: number) => void,
 *   onOpenApp?: () => void,
 *   capture?: Array<object> | null,
 * }} deps
 * - capture: 검사 실행에서 알림을 모을 배열(있으면 실제로 띄우지 않는다)
 */
export function createNotifier({
  Notification,
  onOpen,
  onOpenMissed,
  onOpenApp = () => {},
  capture = null,
}) {
  // 띄운 알림을 잡아 둔다(가비지 컬렉션되면 누르기가 사라진다). 누르거나 닫으면 놓는다
  const alive = new Set();

  /**
   * @param {{ title: string, body: string }} content
   * @param {() => void} onClick
   * @param {object} meta 검사용 설명
   */
  const notify = (content, onClick, meta, sound) => {
    if (capture) {
      capture.push({ ...content, ...meta, silent: !sound, click: onClick });
      return;
    }
    if (!Notification.isSupported()) return;
    // 소리는 Windows 기본 알림 소리(Q7). 설정에서 끄면 소리 없이 띄운다
    const n = new Notification({ title: content.title, body: content.body, silent: !sound });
    alive.add(n);
    const release = () => alive.delete(n);
    n.on('click', () => {
      release();
      onClick();
    });
    n.on('close', release);
    n.show();
  };

  return {
    /**
     * @param {import('../../shared/reminders.js').Reminder} r
     * @param {{ sound?: boolean }} [options]
     */
    show(r, { sound = true } = {}) {
      notify(
        { title: r.title, body: reminderBody(r) },
        () => onOpen(openPayload(r)),
        {
          kind: r.kind,
          taskId: r.taskId,
          occurrenceKey: r.occurrenceKey,
          fireAt: r.fireAt,
        },
        sound,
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
