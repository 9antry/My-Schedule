// 트레이 상주와 창 닫기(v0.2 6단계, 계획 docs/plans/9antry/2026-11-30-reminders-tray.md 4.5).
// 프로토타입: prototypes/v02-reminders/preview-sample.html "트레이 메뉴"·"처음 닫을 때 안내"(승인 844957f)
// - 창의 X는 창을 숨긴다(Q4, 설정에서 "앱 종료"로 바꿀 수 있다). 끝내기는 트레이 메뉴 "종료"에서 한다
// - 처음 숨길 때 한 번만 Windows 알림으로 알린다(Q5)
// - 트레이 메뉴: 열기, 다음 알림 한 줄, 종료. 툴팁에도 다음 알림을 보인다
// 메뉴·문구·닫기 판단은 순수 함수로 두고(단위 검사), Electron 객체는 주입받는다.
import { addDays, formatMonthDay } from '../shared/dates.js';
import { dateOf, timeOf } from '../shared/time.js';

/** 설정 키: 창 닫기(X)를 트레이로 숨길지('1' 기본) 앱을 끝낼지('0') */
export const CLOSE_TO_TRAY_KEY = 'app.closeToTray';
/** 설정 키: 처음 닫을 때 안내를 띄웠는지 */
export const TRAY_HINT_KEY = 'app.trayHintShown';

/** 처음 닫을 때 안내(Windows 알림) */
export const TRAY_HINT = Object.freeze({
  title: 'My-Schedule은 트레이에서 계속 실행됩니다',
  body: '알림을 계속 받습니다. 끝내려면 작업 표시줄의 My-Schedule 아이콘을 오른쪽 클릭하고 "종료"를 누르세요.',
});

/** Windows 툴팁 길이 한도(글자). 넘으면 제목을 줄인다 */
const TOOLTIP_MAX = 120;

/**
 * 알림 시각을 "오늘 09:50"·"내일 08:00"·"12월 3일 09:00"으로.
 * @param {string} fireAt 'YYYY-MM-DDTHH:mm'
 * @param {string} today 'YYYY-MM-DD'
 */
export function whenLabel(fireAt, today) {
  const date = dateOf(fireAt);
  const day = date === today ? '오늘' : date === addDays(today, 1) ? '내일' : formatMonthDay(date);
  return `${day} ${timeOf(fireAt)}`;
}

/**
 * 다음 알림 한 줄. 없으면 null.
 * @param {{ fireAt: string, title: string } | null} next
 * @param {string} today
 */
export function nextReminderLine(next, today) {
  if (!next) return null;
  return `다음 알림: ${whenLabel(next.fireAt, today)} ${next.title}`;
}

/**
 * 트레이 툴팁. 예: "My-Schedule — 다음 알림 오늘 09:50 주간 회의"
 * @param {{ fireAt: string, title: string } | null} next
 * @param {string} today
 * @param {boolean} enabled 알림 받기 설정
 */
export function trayTooltip(next, today, enabled = true) {
  if (!enabled) return 'My-Schedule — 알림 꺼짐';
  if (!next) return 'My-Schedule';
  const text = `My-Schedule — 다음 알림 ${whenLabel(next.fireAt, today)} ${next.title}`;
  return text.length > TOOLTIP_MAX ? `${text.slice(0, TOOLTIP_MAX - 1)}…` : text;
}

/**
 * 트레이 메뉴(Menu.buildFromTemplate에 넘긴다).
 * @param {{ next: { fireAt: string, title: string } | null, today: string, enabled?: boolean, onOpen: () => void, onQuit: () => void }} o
 */
export function trayMenuTemplate({ next, today, enabled = true, onOpen, onQuit }) {
  const line = enabled ? nextReminderLine(next, today) : '알림이 꺼져 있습니다';
  return [
    { id: 'open', label: 'My-Schedule 열기', click: onOpen },
    ...(line ? [{ id: 'next', label: line, enabled: false }] : []),
    { type: 'separator' },
    { id: 'quit', label: '종료', click: onQuit },
  ];
}

/**
 * 창 닫기(X)를 어떻게 할지.
 * - 끝내는 중(트레이 "종료", 업데이트 설치, OS 종료)이면 그대로 닫는다
 * - 트레이로 숨김 설정이면 숨긴다. 처음이면 안내도 띄운다
 * @param {{ quitting: boolean, closeToTray: boolean, hintShown: boolean }} s
 * @returns {{ action: 'close' } | { action: 'hide', hint: boolean }}
 */
export function closeAction({ quitting, closeToTray, hintShown }) {
  if (quitting || !closeToTray) return { action: 'close' };
  return { action: 'hide', hint: !hintShown };
}

/**
 * 설정 값(문자열)을 켬·끔으로. 없으면 기본값.
 * @param {string | null} value
 * @param {boolean} fallback
 */
export function readFlag(value, fallback) {
  if (value == null) return fallback;
  return value === '1';
}

/**
 * 트레이를 만들고 고친다. Electron Tray·Menu는 주입받는다.
 * @param {{
 *   Tray: typeof import('electron').Tray,
 *   Menu: typeof import('electron').Menu,
 *   icon: string | import('electron').NativeImage,
 *   onOpen: () => void,
 *   onQuit: () => void,
 * }} deps
 */
export function createTrayController({ Tray, Menu, icon, onOpen, onQuit }) {
  /** @type {import('electron').Tray | null} */
  let tray = null;
  /** 검사용: 마지막으로 건 메뉴 틀과 툴팁 */
  let lastTemplate = [];
  let lastTooltip = '';

  return {
    /** 트레이 아이콘을 만든다(이미 있으면 그대로) */
    create() {
      if (tray) return;
      tray = new Tray(icon);
      // 왼쪽 클릭은 창 열기, 오른쪽 클릭은 메뉴(Windows 기본)
      tray.on('click', onOpen);
      tray.on('double-click', onOpen);
    },
    /**
     * 다음 알림으로 툴팁·메뉴를 고친다.
     * @param {{ next: { fireAt: string, title: string } | null, today: string, enabled?: boolean }} state
     */
    update({ next, today, enabled = true }) {
      if (!tray) return;
      lastTemplate = trayMenuTemplate({ next, today, enabled, onOpen, onQuit });
      lastTooltip = trayTooltip(next, today, enabled);
      tray.setToolTip(lastTooltip);
      tray.setContextMenu(Menu.buildFromTemplate(lastTemplate));
    },
    /** 트레이 아이콘을 없앤다(앱을 끝낼 때) */
    destroy() {
      if (tray && !tray.isDestroyed()) tray.destroy();
      tray = null;
    },
    /** 검사용: 메뉴 항목을 id로 눌러 본다(OS 트레이는 화면 검사로 누를 수 없다) */
    click(id) {
      const item = lastTemplate.find((i) => i.id === id);
      item?.click?.();
    },
    /** 검사용 상태 */
    state: () => ({
      exists: Boolean(tray),
      tooltip: lastTooltip,
      labels: lastTemplate.filter((i) => i.label).map((i) => i.label),
    }),
  };
}
