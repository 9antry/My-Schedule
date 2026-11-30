// 알림 스케줄러(v0.2 3단계, 계획 docs/plans/9antry/2026-11-30-reminders-tray.md 4.2·4.3).
// 메인 프로세스에서 돈다. 시계·타이머·알림 띄우기·저장소를 주입받아 검사에서 가짜로 바꾼다.
// - 타이머 하나: 다음 알림까지. 길어도 15분마다 깨어 다시 계산한다(긴 타이머는 절전 중에 밀린다)
// - 깰 때마다(tick): 마지막 확인 시각부터 지금까지 울렸어야 할 알림을 찾는다
//   · 2분 안에 든 것은 지금 띄운다(shown). 그보다 늦은 것은 지난 알림(missed)으로 모아 한 번에 알린다
//   · 띄우기 전에 기록부터 넣는다. 이미 있으면(UNIQUE) 띄우지 않는다 → 같은 알림이 두 번 뜨지 않는다
// - 시계 감시: 1분마다 예상한 지금과 실제 지금을 비교해, 2분 넘게 어긋나면(시각 변경·절전) 다시 계산한다
// - 범위: 지금부터 48시간. 지난 알림은 최근 N일(Q8, 7일)까지만 찾는다
import { addDays } from '../../shared/dates.js';
import { reminderFireTimes, toLocalDate } from '../../shared/reminders.js';
import { addMinutes, dateOf, localDateTimeString } from '../../shared/time.js';

/** 정시 알림으로 보는 늦음 허용(분). 이보다 늦게 찾은 알림은 지난 알림이다 */
export const ON_TIME_GRACE_MINUTES = 2;
/** 앞으로 계산하는 범위(시간) */
export const LOOKAHEAD_HOURS = 48;
/** 다시 계산하는 가장 긴 간격(ms) */
export const MAX_SLEEP_MS = 15 * 60 * 1000;
/** 시계 감시 간격(ms)과 다시 계산으로 보는 어긋남(ms) */
export const WATCH_INTERVAL_MS = 60 * 1000;
export const DRIFT_LIMIT_MS = 2 * 60 * 1000;

/**
 * @typedef {import('../../shared/reminders.js').Reminder} Reminder
 * @typedef {{
 *   repo: () => ReturnType<typeof import('../db/repositories/reminders.js').createReminderRepository> | null,
 *   now?: () => Date,
 *   setTimeout?: (fn: () => void, ms: number) => unknown,
 *   clearTimeout?: (timer: unknown) => void,
 *   setInterval?: (fn: () => void, ms: number) => unknown,
 *   clearInterval?: (timer: unknown) => void,
 *   show: (reminder: Reminder & { logId?: string, again?: boolean }) => void,
 *   showMissed: (list: Reminder[]) => void,
 *   onError?: (err: unknown) => void,
 *   onArm?: () => void,
 * }} SchedulerDeps
 */

/**
 * @param {SchedulerDeps} deps
 */
export function createReminderScheduler({
  repo,
  now = () => new Date(),
  setTimeout: setTimer = globalThis.setTimeout,
  clearTimeout: clearTimer = globalThis.clearTimeout,
  setInterval: setWatch = globalThis.setInterval,
  clearInterval: clearWatch = globalThis.clearInterval,
  show,
  showMissed,
  onError = () => {},
  // 다음 알림을 다시 건 뒤 부른다(트레이 툴팁·메뉴 갱신)
  onArm = () => {},
}) {
  let timer = null;
  let watch = null;
  let expected = null;
  let running = false;
  /** 다음으로 걸어 둔 알림(로컬 시각·제목, 설정의 "다음 알림"·트레이 툴팁용) */
  let nextAt = null;
  let nextTitle = null;

  const local = () => localDateTimeString(now());

  /**
   * 지금까지 울렸어야 할 알림을 처리한다. 마지막 확인 시각 다음 분부터 지금 분까지(포함)를 본다.
   * @returns {{ shown: Reminder[], missed: Reminder[] }}
   */
  const fireDue = () => {
    const r = repo();
    if (!r) return { shown: [], missed: [] };
    const settings = r.getSettings();
    const current = local();
    const last = r.getLastCheckedAt();
    // 처음 켠 앱은 지난 알림을 찾지 않는다(설치 전 일정이 한꺼번에 울리지 않게)
    const lookbackFrom = `${addDays(dateOf(current), -settings.lookbackDays)}T00:00`;
    let from = last ? addMinutes(last, 1) : current;
    if (from < lookbackFrom) from = lookbackFrom;
    const to = addMinutes(current, 1);
    const shown = [];
    const missed = [];
    // 다시 알림(8단계): 때가 된 것을 띄운다. 앱이 꺼져 있어 2분 넘게 늦었으면 지난 알림으로 모은다
    const graceStart = addMinutes(current, -ON_TIME_GRACE_MINUTES);
    for (const again of r.dueSnoozes(current)) {
      const late = again.snoozeUntil < graceStart;
      r.finishSnooze(again.logId, late ? 'missed' : 'shown');
      (late ? missed : shown).push({ ...again, again: true });
    }
    if (from < to) {
      const due = reminderFireTimes(r.sources(from, to), from, to, settings);
      const graceFrom = addMinutes(current, -ON_TIME_GRACE_MINUTES);
      for (const reminder of due) {
        const late = reminder.fireAt < graceFrom;
        const status = late ? 'missed' : 'shown';
        // 기록부터 넣는다. 이미 있으면(다른 계기로 먼저 처리함) 띄우지 않는다
        if (!r.record({ ...reminder, status })) continue;
        (late ? missed : shown).push({ ...reminder, logId: r.idOf(reminder) });
      }
    }
    r.setLastCheckedAt(current);
    return { shown, missed };
  };

  /** 다음 타이머를 건다. 다음 알림 시각까지, 길어도 15분 */
  const arm = () => {
    if (timer) clearTimer(timer);
    timer = null;
    nextAt = null;
    nextTitle = null;
    if (!running) return;
    const r = repo();
    let delay = MAX_SLEEP_MS;
    if (r) {
      const current = local();
      const from = addMinutes(current, 1);
      const to = addMinutes(current, LOOKAHEAD_HOURS * 60);
      const settings = r.getSettings();
      const upcoming = settings.enabled
        ? reminderFireTimes(r.sources(from, to), from, to, settings)
        : [];
      // 다시 알림도 다음 알림 후보다(알림을 꺼도 사용자가 직접 미룬 것은 울린다)
      const snooze = r.nextSnooze(current);
      const candidates = [
        ...(upcoming.length ? [{ at: upcoming[0].fireAt, title: upcoming[0].title }] : []),
        ...(snooze ? [snooze] : []),
      ].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
      if (candidates.length) {
        nextAt = candidates[0].at;
        nextTitle = candidates[0].title;
        // 그 분이 시작되자마자 깨도록 0.5초 더한다
        delay = Math.min(delay, Math.max(0, toLocalDate(nextAt).getTime() - now().getTime() + 500));
      }
    }
    timer = setTimer(tick, delay);
    onArm();
  };

  /** 깨어나 처리하고 다시 건다 */
  const tick = () => {
    try {
      const { shown, missed } = fireDue();
      for (const reminder of shown) show(reminder);
      if (missed.length) showMissed(missed);
    } catch (err) {
      onError(err);
    }
    try {
      arm();
    } catch (err) {
      onError(err);
      // 계산이 실패해도 15분 뒤 다시 해 본다
      timer = setTimer(tick, MAX_SLEEP_MS);
    }
  };

  /** 시계 감시: 예상과 2분 넘게 어긋나면 다시 계산한다 */
  const watchClock = () => {
    const t = now().getTime();
    if (expected !== null && Math.abs(t - expected) > DRIFT_LIMIT_MS) tick();
    expected = t + WATCH_INTERVAL_MS;
  };

  return {
    /** 시작한다. 지난 알림을 찾고 다음 타이머를 건다 */
    start() {
      if (running) return;
      running = true;
      expected = now().getTime() + WATCH_INTERVAL_MS;
      watch = setWatch(watchClock, WATCH_INTERVAL_MS);
      tick();
    },
    /** 멈춘다(앱 종료) */
    stop() {
      running = false;
      if (timer) clearTimer(timer);
      if (watch) clearWatch(watch);
      timer = null;
      watch = null;
    },
    /**
     * 다시 계산한다: 일정·설정 저장, 절전에서 깨어남, 화면 잠금 해제, 되살리기 뒤에 부른다.
     * 그사이 울렸어야 할 알림도 처리한다.
     */
    refresh() {
      if (running) tick();
    },
    /** 다음으로 걸어 둔 알림 시각(로컬). 없으면 null */
    nextAt: () => nextAt,
    /** 다음 알림 { fireAt, title }. 없으면 null */
    next: () => (nextAt ? { fireAt: nextAt, title: nextTitle } : null),
  };
}
