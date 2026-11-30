// 일정 상세의 미리 알림 선택지와 알림 시각 안내(v0.2 5단계). 순수 함수만 둔다.
// 프로토타입: prototypes/v02-reminders/preview-sample.html(승인 844957f)
import { formatMonthDay } from '../../shared/dates.js';
import { REMINDER_OFF, formatLead, minutesFor, reminderBase } from '../../shared/reminders.js';
import { addMinutes, dateOf, timeOf } from '../../shared/time.js';

/** 선택지 값 'default'는 설정의 기본값을 따른다(저장 값 null) */
export const REMINDER_DEFAULT = 'default';

/**
 * 시간·종일 일정의 미리 알림 선택지.
 * @param {{ eventMinutes: number }} settings
 * @returns {Array<[string, string]>}
 */
export function eventReminderOptions(settings) {
  return [
    [
      REMINDER_DEFAULT,
      `기본값(${settings.eventMinutes === 0 ? '정시' : `${formatLead(settings.eventMinutes)} 전`})`,
    ],
    [String(REMINDER_OFF), '알림 없음'],
    ['0', '정시'],
    ...[5, 10, 15, 30, 60, 1440].map((m) => [String(m), `${formatLead(m)} 전`]),
  ];
}

/**
 * 할 일 일정의 미리 알림 선택지(마감 당일 기준 시각 또는 1일 전).
 * @param {{ dueTime: string }} settings
 * @returns {Array<[string, string]>}
 */
export function dueReminderOptions(settings) {
  return [
    [REMINDER_DEFAULT, `기본값(마감 당일 ${settings.dueTime})`],
    [String(REMINDER_OFF), '알림 없음'],
    ['0', `마감 당일 ${settings.dueTime}`],
    ['1440', `1일 전(전날 ${settings.dueTime})`],
  ];
}

/**
 * 고른 값이 이 종류(시간 일정·할 일)의 선택지에 있는지. 없으면 기본값으로 돌린다.
 * @param {string} value
 * @param {boolean} timed
 * @param {any} settings
 */
export function fitReminder(value, timed, settings) {
  const options = timed ? eventReminderOptions(settings) : dueReminderOptions(settings);
  return options.some(([v]) => v === value) ? value : REMINDER_DEFAULT;
}

/**
 * 알림 시각 안내 문구. 예: "알림: 12월 2일 09:50", 반복이면 "… · 반복 회차마다".
 * 알림을 끈 일정·전체 끔·날짜가 없는 일정은 그 사정을 알린다.
 * @param {{ timed: boolean, allDay: boolean, start: string, dueDate: string, reminder: string, repeating: boolean }} d
 *   start: 시간 일정 시작('YYYY-MM-DDTHH:mm', 종일이면 날짜)
 * @param {any} settings
 * @returns {{ text: string, off: boolean }}
 */
export function reminderHint(d, settings) {
  if (!settings.enabled) return { text: '알림이 꺼져 있습니다(설정 → 알림).', off: true };
  const reminderMinutes = d.reminder === REMINDER_DEFAULT ? null : Number(d.reminder);
  const kind = d.timed ? 'event' : 'due';
  const minutes = minutesFor({ reminderMinutes }, kind, settings);
  if (minutes == null) return { text: '이 일정은 알리지 않습니다.', off: true };
  if (d.timed ? !d.start : !d.dueDate) {
    return {
      text: d.timed
        ? '시작 날짜를 정하면 알림 시각이 보입니다.'
        : '마감일을 정하면 마감 날 알립니다.',
      off: true,
    };
  }
  const base = reminderBase(
    d.timed ? { startAt: d.start, allDay: d.allDay } : { dueDate: d.dueDate },
    kind,
    settings,
  );
  const fireAt = addMinutes(base, -minutes);
  return {
    text: `알림: ${formatMonthDay(dateOf(fireAt))} ${timeOf(fireAt)}${d.repeating ? ' · 반복 회차마다' : ''}`,
    off: false,
  };
}
