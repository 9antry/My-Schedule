// 알림 저장소(v0.2 2단계): 보낸 알림 기록(reminder_log), 알림 설정(app_settings의 reminder.*), 스케줄러가 볼 일정.
// 계획: docs/plans/9antry/2026-11-30-reminders-tray.md 4.2·4.3·4.4
import { randomUUID } from 'node:crypto';
import { addDays, diffDays } from '../../../shared/dates.js';
import { ValidationError } from '../../../shared/ipc-result.js';
import { REMINDER_DEFAULTS, REMINDER_MAX_MINUTES } from '../../../shared/reminders.js';
import { addMinutes, dateOf, diffMinutes } from '../../../shared/time.js';
import { createSettingsRepository } from './settings.js';

/**
 * 지난 알림 기록 한 줄을 화면에 보일 값으로 바꾼다(7단계).
 * 반복 일정은 회차(occurrence_key)의 시작·종료를 계산하고, 바꾼 회차가 있으면 그 행의 값을 쓴다.
 * open: 열기를 누르면 selectTask에 넘길 회차 맥락(반복이 아니면 null)
 * @param {any} r 조인한 행
 */
export function toMissedItem(r) {
  const recurring = r.kind === 'event' && Boolean(r.rrule);
  let startAt = r.start_at;
  let endAt = r.end_at ?? r.start_at;
  if (recurring) {
    const key = r.occurrence_key;
    if (r.o_start) {
      startAt = r.o_start;
      endAt = r.o_end ?? r.o_start;
    } else if (r.all_day) {
      startAt = key;
      endAt = addDays(key, diffDays(dateOf(r.end_at ?? r.start_at), dateOf(r.start_at)));
    } else {
      startAt = key;
      endAt = addMinutes(key, diffMinutes(r.end_at ?? r.start_at, r.start_at));
    }
  }
  return {
    id: r.id,
    taskId: r.task_id,
    kind: r.kind,
    fireAt: r.fire_at,
    status: r.status,
    snoozeUntil: r.snooze_until ?? null,
    title: r.o_title ?? r.title,
    location: r.o_location ?? r.location ?? null,
    occurrenceKey: r.occurrence_key,
    allDay: Boolean(r.all_day),
    startAt: r.kind === 'event' ? startAt : null,
    endAt: r.kind === 'event' ? endAt : null,
    dueDate: r.kind === 'due' ? r.occurrence_key : null,
    open: recurring
      ? {
          recurrenceId: r.occurrence_key,
          startAt,
          endAt,
          overrideId: r.o_id ?? null,
        }
      : null,
  };
}

/** 다시 알림 간격(분, Q11 "10분 뒤 다시") */
export const SNOOZE_MINUTES = 10;

/**
 * 다시 알림 기록을 스케줄러가 띄울 Reminder 모양으로 바꾼다(8단계).
 * minutes는 다시 알릴 시각 기준 시작까지 남은 분이다(지났으면 0 → "지금 시작").
 * @param {ReturnType<typeof toMissedItem>} m
 */
export function snoozedReminder(m) {
  const minutes =
    m.kind === 'event' && !m.allDay ? Math.max(0, diffMinutes(m.startAt, m.snoozeUntil)) : 0;
  return {
    logId: m.id,
    taskId: m.taskId,
    occurrenceKey: m.occurrenceKey,
    fireAt: m.fireAt,
    snoozeUntil: m.snoozeUntil,
    kind: m.kind,
    title: m.title,
    startAt: m.startAt,
    endAt: m.endAt,
    allDay: m.allDay,
    location: m.location,
    dueDate: m.dueDate,
    recurrenceId: m.open?.recurrenceId ?? null,
    overrideId: m.open?.overrideId ?? null,
    minutes,
  };
}

/** 알림 설정 키(app_settings) */
export const REMINDER_KEYS = Object.freeze({
  enabled: 'reminder.enabled',
  eventMinutes: 'reminder.eventMinutes',
  dueTime: 'reminder.dueTime',
  allDayTime: 'reminder.allDayTime',
  lookbackDays: 'reminder.lookbackDays',
  sound: 'reminder.sound',
  lastCheckedAt: 'reminder.lastCheckedAt',
});

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * 알림 설정 입력을 검사한다(들어온 칸만).
 * @param {unknown} input
 * @returns {Partial<typeof REMINDER_DEFAULTS>}
 */
export function normalizeReminderSettings(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new ValidationError({ _: '알림 설정이 올바르지 않습니다.' });
  }
  const errors = {};
  const out = {};
  for (const [key, v] of Object.entries(input)) {
    if (key === 'enabled' || key === 'sound') {
      if (typeof v === 'boolean') out[key] = v;
      else errors[key] = '켬·끔 값이 올바르지 않습니다.';
    } else if (key === 'eventMinutes') {
      if (Number.isInteger(v) && v >= 0 && v <= REMINDER_MAX_MINUTES) out.eventMinutes = v;
      else errors.eventMinutes = '미리 알림 시간이 올바르지 않습니다.';
    } else if (key === 'dueTime' || key === 'allDayTime') {
      if (typeof v === 'string' && TIME_RE.test(v)) out[key] = v;
      else errors[key] = '시각 형식이 올바르지 않습니다.';
    } else if (key === 'lookbackDays') {
      if (Number.isInteger(v) && v >= 1 && v <= 30) out.lookbackDays = v;
      else errors.lookbackDays = '지난 알림 범위는 1~30일입니다.';
    } else {
      errors[key] = `알 수 없는 알림 설정입니다: ${key}`;
    }
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return out;
}

/**
 * @param {import('better-sqlite3').Database} db
 * @param {{ now?: () => string, newId?: () => string }} [options]
 */
export function createReminderRepository(
  db,
  { now = () => new Date().toISOString(), newId = randomUUID } = {},
) {
  const settings = createSettingsRepository(db, { now, newId });

  const toLog = (r) => ({
    id: r.id,
    taskId: r.task_id,
    occurrenceKey: r.occurrence_key,
    fireAt: r.fire_at,
    kind: r.kind,
    status: r.status,
    snoozeUntil: r.snooze_until ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  });

  /**
   * 기록에 일정(바꾼 회차면 그 행) 정보를 붙여 읽는다. 지운 일정·완료한 할 일은 뺀다.
   * @param {string} where 추가 조건(l = reminder_log)
   * @param {string} order
   * @param {...unknown} params
   */
  const items = (where, order, ...params) =>
    db
      .prepare(
        `SELECT l.*, t.title, t.rrule, t.start_at, t.end_at, t.all_day, t.location,
                o.id AS o_id, o.title AS o_title, o.start_at AS o_start, o.end_at AS o_end,
                o.location AS o_location
         FROM reminder_log l
         JOIN tasks t ON t.id = l.task_id
         LEFT JOIN tasks o ON o.recurrence_parent_id = l.task_id
           AND o.recurrence_id = l.occurrence_key AND o.deleted_at IS NULL
         WHERE l.deleted_at IS NULL AND t.deleted_at IS NULL
           AND NOT (l.kind = 'due' AND t.status = 'done') AND ${where}
         ORDER BY ${order}`,
      )
      .all(...params);

  const repo = {
    /** 알림 설정(저장한 값 + 기본값) */
    getSettings() {
      const read = (key) => settings.get(REMINDER_KEYS[key]);
      const num = (key) => {
        const v = read(key);
        return v == null ? REMINDER_DEFAULTS[key] : Number(v);
      };
      const flag = (key) => (read(key) == null ? REMINDER_DEFAULTS[key] : read(key) === '1');
      return {
        enabled: flag('enabled'),
        eventMinutes: num('eventMinutes'),
        dueTime: read('dueTime') ?? REMINDER_DEFAULTS.dueTime,
        allDayTime: read('allDayTime') ?? REMINDER_DEFAULTS.allDayTime,
        lookbackDays: num('lookbackDays'),
        sound: flag('sound'),
      };
    },

    /**
     * 알림 설정을 고친다(들어온 칸만).
     * @param {unknown} input
     */
    setSettings(input) {
      const v = normalizeReminderSettings(input);
      db.transaction(() => {
        for (const [key, value] of Object.entries(v)) {
          settings.set(
            REMINDER_KEYS[key],
            typeof value === 'boolean' ? (value ? '1' : '0') : String(value),
          );
        }
      })();
      return repo.getSettings();
    },

    /** 스케줄러가 마지막으로 확인한 로컬 시각(없으면 null) */
    getLastCheckedAt() {
      return settings.get(REMINDER_KEYS.lastCheckedAt);
    },

    /** @param {string} localDateTime */
    setLastCheckedAt(localDateTime) {
      settings.set(REMINDER_KEYS.lastCheckedAt, localDateTime);
    },

    /**
     * 알림 기록을 넣는다. 같은 알림(일정·회차·울릴 시각)이 이미 있으면 넣지 않고 false.
     * 스케줄러는 알림을 띄우기 전에 이것을 불러, true일 때만 띄운다(중복 막기, 계획 4.2).
     * @param {{ taskId: string, occurrenceKey: string, fireAt: string, kind: 'event' | 'due', status: 'shown' | 'missed' }} r
     * @returns {boolean}
     */
    record(r) {
      const ts = now();
      const info = db
        .prepare(
          `INSERT OR IGNORE INTO reminder_log
             (id, task_id, occurrence_key, fire_at, kind, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(newId(), r.taskId, r.occurrenceKey, r.fireAt, r.kind, r.status, ts, ts);
      return info.changes === 1;
    },

    /**
     * 이미 기록한 알림인지(일정·회차·울릴 시각).
     * @param {{ taskId: string, occurrenceKey: string, fireAt: string }} r
     */
    has(r) {
      return Boolean(
        db
          .prepare(
            `SELECT 1 FROM reminder_log WHERE deleted_at IS NULL
             AND task_id = ? AND occurrence_key = ? AND fire_at = ?`,
          )
          .get(r.taskId, r.occurrenceKey, r.fireAt),
      );
    },

    /**
     * 상태별 기록(울릴 시각 순). 지운 일정의 기록은 뺀다.
     * @param {'shown' | 'missed' | 'seen' | 'snoozed'} status
     */
    listByStatus(status) {
      return db
        .prepare(
          `SELECT l.* FROM reminder_log l JOIN tasks t ON t.id = l.task_id
           WHERE l.deleted_at IS NULL AND t.deleted_at IS NULL AND l.status = ?
           ORDER BY l.fire_at`,
        )
        .all(status)
        .map(toLog);
    },

    /**
     * 지난 알림 목록(7단계): 아직 확인하지 않은 지난 알림을 울릴 시각 순으로, 일정 제목·시각과 함께.
     * 지운 일정·완료한 할 일의 기록은 뺀다.
     */
    missedItems() {
      return items(`l.status = 'missed'`, 'l.fire_at').map(toMissedItem);
    },

    /**
     * 기록 id. 스케줄러가 띄운 알림의 "10분 뒤 다시"·앱 안 알림 줄에 쓴다.
     * @param {{ taskId: string, occurrenceKey: string, fireAt: string }} r
     * @returns {string | null}
     */
    idOf(r) {
      const row = db
        .prepare(
          `SELECT id FROM reminder_log WHERE deleted_at IS NULL
           AND task_id = ? AND occurrence_key = ? AND fire_at = ?`,
        )
        .get(r.taskId, r.occurrenceKey, r.fireAt);
      return row ? row.id : null;
    },

    /**
     * 다시 알림(8단계): 기록을 snoozed로 바꾸고 다시 알릴 시각을 둔다. 앱을 껐다 켜도 남는다.
     * 지난 알림·이미 띄운 알림·다시 알린 알림 모두 다시 미룰 수 있다. 확인한 알림(seen)도 된다.
     * @param {string} id
     * @param {string} until 'YYYY-MM-DDTHH:mm'
     */
    snooze(id, until) {
      if (typeof id !== 'string')
        throw new ValidationError({ id: '알림 기록이 올바르지 않습니다.' });
      const info = db
        .prepare(
          `UPDATE reminder_log SET status = 'snoozed', snooze_until = ?, updated_at = ?
           WHERE id = ? AND deleted_at IS NULL`,
        )
        .run(until, now(), id);
      if (info.changes !== 1) {
        throw new ValidationError({ id: '알림 기록을 찾지 못했습니다.' });
      }
      return { id, snoozeUntil: until };
    },

    /**
     * 다시 알릴 때가 된 기록(snooze_until <= until), Reminder 모양으로. 지운 일정·완료한 할 일은 뺀다.
     * @param {string} until 'YYYY-MM-DDTHH:mm'
     */
    dueSnoozes(until) {
      return items(`l.status = 'snoozed' AND l.snooze_until <= ?`, 'l.snooze_until', until)
        .map(toMissedItem)
        .map(snoozedReminder);
    },

    /**
     * 가장 이른 다음 다시 알림(snooze_until > after). 없으면 null.
     * @param {string} after 'YYYY-MM-DDTHH:mm'
     * @returns {{ at: string, title: string } | null}
     */
    nextSnooze(after) {
      const [row] = items(`l.status = 'snoozed' AND l.snooze_until > ?`, 'l.snooze_until', after);
      return row ? { at: row.snooze_until, title: row.o_title ?? row.title } : null;
    },

    /**
     * 다시 알린 기록을 띄운 것(shown)이나 지난 것(missed)으로 바꾼다.
     * @param {string} id
     * @param {'shown' | 'missed'} status
     */
    finishSnooze(id, status) {
      db.prepare(
        `UPDATE reminder_log SET status = ?, snooze_until = NULL, updated_at = ?
         WHERE id = ? AND status = 'snoozed'`,
      ).run(status, now(), id);
    },

    /**
     * 기록 상태를 바꾼다(예: 지난 알림을 확인함 → seen).
     * @param {string[]} ids
     * @param {'seen'} status
     */
    setStatus(ids, status) {
      if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) {
        throw new ValidationError({ ids: '알림 기록이 올바르지 않습니다.' });
      }
      if (status !== 'seen')
        throw new ValidationError({ status: '알림 상태가 올바르지 않습니다.' });
      const ts = now();
      const stmt = db.prepare(
        'UPDATE reminder_log SET status = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
      );
      db.transaction(() => {
        for (const id of ids) stmt.run(status, ts, id);
      })();
      return { updated: ids.length };
    },

    /**
     * 스케줄러가 볼 일정: 범위 [from, to)에 알림이 울릴 수 있는 시간 일정(원본·바꾼 회차)·뺀 회차·할 일.
     * 미리 알림은 최대 7일 전이므로 범위 끝 뒤 8일까지의 일정을 본다.
     * @param {string} from 'YYYY-MM-DDTHH:mm'
     * @param {string} to 'YYYY-MM-DDTHH:mm'
     */
    sources(from, to) {
      const fromDate = addDays(dateOf(from), -1);
      const toDate = addDays(dateOf(to), 8);
      const events = db
        .prepare(
          `SELECT * FROM tasks WHERE deleted_at IS NULL AND start_at IS NOT NULL
           AND (rrule IS NOT NULL OR recurrence_parent_id IS NOT NULL
                OR (coalesce(end_at, start_at) >= ? AND start_at < ?))`,
        )
        .all(fromDate, `${toDate}T23:59`)
        .map(toSource);
      const exceptions = db
        .prepare(
          `SELECT task_id AS taskId, recurrence_id AS recurrenceId FROM task_recurrence_exceptions
           WHERE deleted_at IS NULL`,
        )
        .all();
      const todos = db
        .prepare(
          `SELECT * FROM tasks WHERE deleted_at IS NULL AND start_at IS NULL AND status <> 'done'
           AND recurrence_parent_id IS NULL AND due_date BETWEEN ? AND ?`,
        )
        .all(fromDate, toDate)
        .map(toSource);
      return { events, exceptions, todos };
    },
  };
  return repo;
}

/**
 * 알림 계산에 필요한 칸만 꺼낸다.
 * @param {Record<string, any>} r
 */
function toSource(r) {
  return {
    id: r.id,
    title: r.title,
    status: r.status,
    startAt: r.start_at ?? null,
    endAt: r.end_at ?? null,
    allDay: r.all_day === 1,
    location: r.location ?? null,
    dueDate: r.due_date ?? null,
    rrule: r.rrule ?? null,
    recurrenceParentId: r.recurrence_parent_id ?? null,
    recurrenceId: r.recurrence_id ?? null,
    reminderMinutes: r.reminder_minutes ?? null,
  };
}
