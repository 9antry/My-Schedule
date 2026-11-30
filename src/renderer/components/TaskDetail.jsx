// 일정 상세 패널(오른쪽). 새 일정 만들기와 고치기를 같이 한다.
// D15 4단계: "시간 지정"으로 할 일 일정 ↔ 시간 일정(시작·종료 시각, 종일, 장소)을 바꾸고, 반복을 고른다.
// 반복 회차로 열었으면 저장·지우기 때 범위(이 일정만 / 이후 / 모두)를 묻는다(Q7).
// 프로토타입: prototypes/v01-calendar-events/preview-sample.html(승인 5c40546)
import { Bell } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PRIORITY, TASK_STATUS } from '../../shared/constants.js';
import { WEEKDAYS, formatMonthDay, weekdayOf } from '../../shared/dates.js';
import { describeRule, nthWeekdayOf } from '../../shared/rrule-presets.js';
import { dateOf } from '../../shared/time.js';
import { useCategories } from '../hooks/useCategories.js';
import { useLoadedData } from '../hooks/useLoadedData.js';
import { useReminderSettings } from '../hooks/useReminderSettings.js';
import { useTaskActions } from '../hooks/useTaskActions.js';
import { useToday } from '../hooks/useToday.js';
import { useAppState } from '../state/AppState.jsx';
import DatePicker from './ui/DatePicker.jsx';
import Checkbox from './ui/Checkbox.jsx';
import Select from './ui/Select.jsx';
import Switch from './ui/Switch.jsx';
import TextField from './ui/TextField.jsx';
import ErrorNotice from './ErrorNotice.jsx';
import RecurrenceScopeDialog from './RecurrenceScopeDialog.jsx';
import {
  dueReminderOptions,
  eventReminderOptions,
  fitReminder,
  reminderHint,
} from './reminder-options.js';
import { Skeleton } from './skeleton/Skeleton.jsx';
import { EMPTY_DRAFT, draftToInput, repeatToRule, scopePatch, toDraft } from './task-draft.js';

/** 상세 양식에 칸이 있는 오류 이름. 나머지(id 등)는 양식 아래 일반 오류로 모은다. */
const FORM_FIELDS = new Set([
  'title',
  'status',
  'priority',
  'startDate',
  'dueDate',
  'projectId',
  'tagIds',
  'description',
  'startAt',
  'endAt',
  'allDay',
  'location',
  'rrule',
  'reminderMinutes',
]);

/**
 * 오류(화면 검사·메인 검사 모두)를 칸별 오류로 나눈다. 칸이 없는 오류는 `_`(양식 아래)로 모은다.
 * 메인 오류는 preload가 { code, message, fields } 그대로 넘겨 준다(src/shared/ipc-result.js toIpcError).
 * @param {{ message?: string, fields?: Record<string, string> }} err
 * @returns {Record<string, string>}
 */
export function formErrors(err) {
  if (!err?.fields || !Object.keys(err.fields).length)
    return { _: err?.message || '저장하지 못했습니다.' };
  const out = {};
  const rest = [];
  for (const [key, text] of Object.entries(err.fields)) {
    if (FORM_FIELDS.has(key)) out[key] = text;
    else rest.push(text);
  }
  if (rest.length) out._ = rest.join(' ');
  return out;
}

/** 요일 고르기 순서(월요일부터) */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/**
 * 반복 선택지 이름. 매월·매년은 기준 날짜를 넣어 보인다(예: "매월 2번째 수요일").
 * @param {string} kind
 * @param {string} base 'YYYY-MM-DD'
 */
function repeatLabel(kind, base) {
  const day = Number(base.slice(8, 10));
  switch (kind) {
    case '':
      return '반복 안 함';
    case 'daily':
      return '매일';
    case 'weekdays':
      return '평일(월~금)';
    case 'weekly':
      return '매주';
    case 'biweekly':
      return '격주';
    case 'monthly-day':
      return `매월 ${day}일`;
    case 'monthly-nth': {
      const n = nthWeekdayOf(base);
      return `매월 ${n === -1 ? '마지막' : `${n}번째`} ${WEEKDAYS[weekdayOf(base)]}요일`;
    }
    case 'monthly-last':
      return '매월 말';
    case 'yearly':
      return `매년 ${formatMonthDay(base)}`;
    default:
      return '기존 반복 규칙 유지';
  }
}

/**
 * 반복 입력칸(선택지·요일·끝·요약).
 * @param {{ draft: typeof EMPTY_DRAFT, setRepeat: (patch: object) => void, error?: string, base: string }} props
 */
/**
 * 알림을 눌러 열었을 때 상세 맨 위의 알림 줄(v0.2 8단계): 알림 시각·본문과 "10분 뒤 다시".
 * @param {{ alert: { logId: string | null, at: string, text: string } }} props
 */
function AlertBar({ alert }) {
  const { notify } = useAppState();
  const [until, setUntil] = useState(/** @type {string | null} */ (null));
  const [busy, setBusy] = useState(false);
  const snooze = async () => {
    setBusy(true);
    try {
      const r = await window.api.reminders.snooze(alert.logId);
      setUntil(r.snoozeUntil);
    } catch (err) {
      notify(`다시 알림을 걸지 못했습니다. ${err.message}`, { kind: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="alert-bar" role="status">
      <Bell size={16} aria-hidden="true" />
      <span className="alert-text">
        {until
          ? `${until.slice(11, 16)}에 다시 알립니다.`
          : `${alert.at.slice(11, 16)} 알림 · ${alert.text}`}
      </span>
      {alert.logId && !until && (
        <button type="button" className="small" disabled={busy} onClick={snooze}>
          10분 뒤 다시
        </button>
      )}
    </div>
  );
}

/**
 * 미리 알림 칸(v0.2 5단계): 선택 상자와 그 아래 알림 시각 안내.
 * 프로토타입: prototypes/v02-reminders/preview-sample.html "일정 상세 · 미리 알림"
 * @param {{ draft: any, onChange: (value: string) => void, settings: any, occurrence: boolean, error?: string }} props
 */
function ReminderField({ draft, onChange, settings, occurrence, error }) {
  const options = draft.timed ? eventReminderOptions(settings) : dueReminderOptions(settings);
  const start = draft.allDay
    ? draft.eventStartDate
    : draft.eventStartDate && draft.eventStartTime
      ? `${draft.eventStartDate}T${draft.eventStartTime}`
      : '';
  const hint = reminderHint(
    {
      timed: draft.timed,
      allDay: draft.allDay,
      start,
      dueDate: draft.dueDate,
      reminder: draft.reminder,
      repeating: Boolean(draft.repeat.kind),
    },
    settings,
  );
  return (
    <div className="field reminder-field">
      <Select
        id="d-reminder"
        label="미리 알림"
        value={draft.reminder}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby="d-reminder-hint"
        error={error}
      >
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </Select>
      <p
        id="d-reminder-hint"
        className={hint.off ? 'reminder-hint off' : 'reminder-hint'}
        aria-live="polite"
      >
        {hint.text}
      </p>
      {occurrence && (
        <p className="reminder-note">
          반복의 모든 회차가 같은 값을 씁니다. 이 회차만 바꾸려면 저장할 때 “이 일정만”을 고르세요.
        </p>
      )}
    </div>
  );
}

function RepeatFields({ draft, setRepeat, error, base }) {
  const { repeat } = draft;
  const weekly = repeat.kind === 'weekly' || repeat.kind === 'biweekly';
  const days = repeat.weekdays.length ? repeat.weekdays : [weekdayOf(base)];
  let summary = '';
  if (repeat.kind) {
    try {
      const dtstart =
        draft.timed && !draft.allDay ? `${base}T${draft.eventStartTime || '09:00'}` : base;
      summary = describeRule(repeatToRule(repeat, dtstart), dtstart);
    } catch {
      summary = '';
    }
  }
  const kinds = [
    '',
    'daily',
    'weekdays',
    'weekly',
    'biweekly',
    'monthly-day',
    'monthly-nth',
    'monthly-last',
    'yearly',
  ];
  if (repeat.kind === 'custom') kinds.push('custom');
  return (
    <fieldset
      className="field repeat-fields"
      aria-describedby={error ? 'd-repeat-error' : undefined}
    >
      <legend className="label">반복</legend>
      <Select
        id="d-repeat"
        label="반복"
        labelMode="hidden"
        value={repeat.kind}
        onChange={(e) => setRepeat({ kind: e.target.value })}
      >
        {kinds.map((k) => (
          <option key={k} value={k}>
            {repeatLabel(k, base)}
          </option>
        ))}
      </Select>
      {weekly && (
        <div className="weekday-picks" role="group" aria-label="반복 요일">
          {WEEK_ORDER.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={days.includes(d)}
              aria-label={`${WEEKDAYS[d]}요일`}
              onClick={() => {
                const on = days.includes(d);
                // 마지막 하나는 끌 수 없다(요일 없는 매주는 없다)
                if (on && days.length === 1) return;
                setRepeat({ weekdays: on ? days.filter((x) => x !== d) : [...days, d] });
              }}
            >
              {WEEKDAYS[d]}
            </button>
          ))}
        </div>
      )}
      {repeat.kind && repeat.kind !== 'custom' && (
        <div className="repeat-end">
          <Select
            id="d-repeat-end"
            label="반복 끝"
            labelMode="hidden"
            value={repeat.endType}
            onChange={(e) => setRepeat({ endType: e.target.value })}
          >
            <option value="never">계속</option>
            <option value="until">날짜까지</option>
            <option value="count">횟수</option>
          </Select>
          {repeat.endType === 'until' && (
            <DatePicker
              id="d-repeat-until"
              label="반복 끝 날짜"
              value={repeat.until}
              onChange={(v) => setRepeat({ until: v })}
              invalid={Boolean(error)}
            />
          )}
          {repeat.endType === 'count' && (
            <TextField
              id="d-repeat-count"
              label="반복 횟수"
              hideLabel
              type="number"
              min={1}
              max={999}
              value={repeat.count}
              onChange={(e) => setRepeat({ count: e.target.value })}
            />
          )}
        </div>
      )}
      {summary && (
        <p className="repeat-summary" aria-live="polite">
          ↻ {summary}
        </p>
      )}
      {repeat.kind && !draft.timed && (
        <p className="meta">완료하면 다음 회차를 만듭니다(완료한 날 이후 첫 회차 하나).</p>
      )}
      {error && (
        <div id="d-repeat-error" className="field-error">
          {error}
        </div>
      )}
    </fieldset>
  );
}

/**
 * 입력 양식. 저장이 막혀도 적은 내용은 그대로 둔다.
 * @param {{ initial: typeof EMPTY_DRAFT, isNew: boolean, task?: any, occurrence?: any, onSaved: (task: any) => void, onClosed: () => void }} props
 * @returns {import('react').JSX.Element}
 */
function TaskForm({ initial, isNew, task, occurrence, onSaved, onClosed }) {
  const { notify, dataChanged } = useAppState();
  const { removeTask } = useTaskActions();
  const { projects, tags } = useCategories();
  const today = useToday();
  const { settings: reminderSettings } = useReminderSettings();
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  // 반복 회차 범위 묻기: { mode, input? }
  const [asking, setAsking] = useState(
    /** @type {{ mode: 'save' | 'delete', input?: any } | null} */ (null),
  );
  const set = (key) => (e) => setDraft((d) => ({ ...d, [key]: e.target.value }));
  const setValue = (key) => (value) => setDraft((d) => ({ ...d, [key]: value }));
  const setRepeat = (patch) => setDraft((d) => ({ ...d, repeat: { ...d.repeat, ...patch } }));
  const toggleTag = (tagId, on) =>
    setDraft((d) => ({
      ...d,
      tagIds: on ? [...d.tagIds, tagId] : d.tagIds.filter((x) => x !== tagId),
    }));
  // 반복 회차로 열었고 원본이 반복이면 범위를 묻는다
  const isOccurrence = Boolean(occurrence && task?.rrule);

  /**
   * 시간 지정 켬·끔. 켤 때 날짜는 마감일(없으면 오늘)에서 가져온다.
   * 미리 알림은 새 종류의 선택지에 없는 값이면(예: 30분 전 → 할 일) 기본값으로 돌린다
   */
  const setTimed = (on) =>
    setDraft((d) => {
      const reminder = fitReminder(d.reminder, on, reminderSettings);
      if (!on) {
        return { ...d, timed: false, reminder, dueDate: d.dueDate || d.eventStartDate || today };
      }
      const date = d.eventStartDate || d.dueDate || d.startDate || today;
      return {
        ...d,
        timed: true,
        reminder,
        eventStartDate: date,
        eventEndDate: d.eventEndDate || date,
      };
    });

  /** 종일 켬·끔. 끌 때 시각은 기본값(09:00~10:00) */
  const setAllDay = (on) => setDraft((d) => ({ ...d, allDay: on }));

  /** 시작 날짜를 바꾸면 종료 날짜도 같은 만큼 따라간다(종료가 시작보다 앞서지 않게) */
  const setStartDate = (value) =>
    setDraft((d) => {
      if (!value || !d.eventStartDate || !d.eventEndDate) {
        return { ...d, eventStartDate: value, eventEndDate: d.eventEndDate || value };
      }
      return {
        ...d,
        eventStartDate: value,
        eventEndDate: value > d.eventEndDate ? value : d.eventEndDate,
      };
    });

  const save = async (input, scope) => {
    setSaving(true);
    try {
      let saved = null;
      if (isNew) saved = await window.api.tasks.create(input);
      else if (scope) {
        await window.api.tasks.editOccurrence(
          task.id,
          occurrence.recurrenceId,
          scope,
          scopePatch(input, { scope, occurrenceStart: occurrence.recurrenceId, master: task }),
        );
      } else saved = await window.api.tasks.update(task.id, input);
      setErrors({});
      setAsking(null);
      dataChanged();
      notify(
        saved?.nextOccurrence
          ? `저장했습니다. 다음 회차를 만들었습니다(${formatMonthDay(saved.nextOccurrence.dueDate)} 마감).`
          : isNew
            ? '일정을 만들었습니다.'
            : scope === 'this'
              ? '이 회차만 바꿨습니다.'
              : scope === 'following'
                ? '이 회차부터 이후를 모두 바꿨습니다.'
                : '저장했습니다.',
      );
      if (scope) onClosed();
      else onSaved(saved);
    } catch (err) {
      setAsking(null);
      setErrors(formErrors(err));
    } finally {
      setSaving(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    let input;
    try {
      input = draftToInput(draft);
    } catch (err) {
      setErrors(formErrors(err));
      return;
    }
    if (isOccurrence) {
      setAsking({ mode: 'save', input });
      return;
    }
    await save(input, null);
  };

  const removeOccurrence = async (scope) => {
    try {
      await window.api.tasks.removeOccurrence(task.id, occurrence.recurrenceId, scope);
      setAsking(null);
      dataChanged();
      onClosed();
      if (scope === 'all') {
        notify(`"${task.title}" 반복 일정을 휴지통으로 옮겼습니다.`, async () => {
          try {
            await window.api.tasks.restore(task.id);
            dataChanged();
          } catch (err) {
            notify(`되돌리지 못했습니다. ${err.message}`, { kind: 'error' });
          }
        });
      } else {
        notify(scope === 'this' ? '이 회차만 지웠습니다.' : '이 회차부터 이후를 지웠습니다.');
      }
    } catch (err) {
      setAsking(null);
      notify(`지우지 못했습니다. ${err.message}`, { kind: 'error' });
    }
  };

  const dateError = errors.startDate || errors.dueDate;
  const timeError = errors.startAt || errors.endAt || errors.allDay;
  const base = (draft.timed ? draft.eventStartDate : draft.dueDate) || today;
  // 범위 선택 창은 상세 양식(form) 밖에 둔다. 창 안의 양식이 겹쳐(form 안 form) Enter가 잘못 제출되지 않게
  return (
    <>
      <form onSubmit={submit} noValidate aria-label={isNew ? '새 일정' : '일정 상세'}>
        {isOccurrence && (
          <p className="occurrence-note">
            반복 일정의 {formatMonthDay(dateOf(occurrence.recurrenceId))} 회차입니다. 저장·지우기 때
            적용할 회차를 묻습니다.
          </p>
        )}
        <TextField
          id="d-title"
          label="제목"
          className="field"
          value={draft.title}
          onChange={set('title')}
          error={errors.title}
          autoFocus
        />
        <div className="field">
          <Switch
            id="d-timed"
            label="시간 지정"
            description={
              draft.timed ? '회의·외근처럼 시작·종료 시각이 있는 일정' : '마감이 있는 할 일 일정'
            }
            checked={draft.timed}
            onChange={setTimed}
          />
        </div>
        {draft.timed ? (
          <div className="field" aria-describedby={timeError ? 'd-time-error' : undefined}>
            <Checkbox
              label="종일"
              className="allday-check"
              checked={draft.allDay}
              onChange={(e) => setAllDay(e.target.checked)}
            />
            <div className="time-row">
              <div>
                <label htmlFor="d-start-date">시작</label>
                <DatePicker
                  id="d-start-date"
                  label="시작 날짜"
                  value={draft.eventStartDate}
                  onChange={setStartDate}
                  invalid={Boolean(errors.startAt)}
                  describedBy={timeError ? 'd-time-error' : undefined}
                />
              </div>
              {!draft.allDay && (
                <TextField
                  id="d-start-time"
                  label="시작 시각"
                  hideLabel
                  type="time"
                  step={900}
                  value={draft.eventStartTime}
                  onChange={set('eventStartTime')}
                  aria-invalid={errors.startAt ? true : undefined}
                />
              )}
            </div>
            <div className="time-row">
              <div>
                <label htmlFor="d-end-date">종료</label>
                <DatePicker
                  id="d-end-date"
                  label="종료 날짜"
                  value={draft.eventEndDate}
                  onChange={setValue('eventEndDate')}
                  invalid={Boolean(errors.endAt)}
                  describedBy={timeError ? 'd-time-error' : undefined}
                />
              </div>
              {!draft.allDay && (
                <TextField
                  id="d-end-time"
                  label="종료 시각"
                  hideLabel
                  type="time"
                  step={900}
                  value={draft.eventEndTime}
                  onChange={set('eventEndTime')}
                  aria-invalid={errors.endAt ? true : undefined}
                />
              )}
            </div>
            {timeError && (
              <div id="d-time-error" className="field-error">
                {timeError}
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="field">
              <div className="row2">
                <Select
                  id="d-status"
                  label="상태"
                  value={draft.status}
                  onChange={set('status')}
                  error={errors.status}
                >
                  {Object.entries(TASK_STATUS).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </Select>
                <Select
                  id="d-priority"
                  label="우선순위"
                  value={draft.priority}
                  onChange={set('priority')}
                  error={errors.priority}
                >
                  {Object.entries(PRIORITY).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="field">
              <div className="row2">
                <div>
                  <label htmlFor="d-start">시작일</label>
                  <DatePicker
                    id="d-start"
                    label="시작일"
                    value={draft.startDate}
                    onChange={setValue('startDate')}
                    invalid={Boolean(dateError)}
                    describedBy={dateError ? 'd-date-error' : undefined}
                  />
                </div>
                <div>
                  <label htmlFor="d-due">마감일</label>
                  <DatePicker
                    id="d-due"
                    label="마감일"
                    value={draft.dueDate}
                    onChange={setValue('dueDate')}
                    invalid={Boolean(dateError)}
                    describedBy={dateError ? 'd-date-error' : undefined}
                  />
                </div>
              </div>
              {dateError && (
                <div id="d-date-error" className="field-error">
                  {dateError}
                </div>
              )}
            </div>
          </>
        )}
        {draft.timed && (
          <TextField
            id="d-location"
            label="장소"
            className="field"
            value={draft.location}
            onChange={set('location')}
            placeholder="장소(선택)"
            maxLength={200}
            error={errors.location}
          />
        )}
        <ReminderField
          draft={draft}
          onChange={setValue('reminder')}
          settings={reminderSettings}
          occurrence={isOccurrence}
          error={errors.reminderMinutes}
        />
        <RepeatFields draft={draft} setRepeat={setRepeat} error={errors.rrule} base={base} />
        <Select
          id="d-project"
          label="프로젝트"
          className="field"
          value={draft.projectId}
          onChange={set('projectId')}
          error={errors.projectId}
        >
          <option value="">프로젝트 없음</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        <fieldset className="field" aria-describedby={errors.tagIds ? 'd-tags-error' : undefined}>
          <legend className="label">태그</legend>
          {tags.length ? (
            <div className="tag-picks">
              {tags.map((g) => (
                <Checkbox
                  key={g.id}
                  label={`#${g.name}`}
                  checked={draft.tagIds.includes(g.id)}
                  onChange={(e) => toggleTag(g.id, e.target.checked)}
                />
              ))}
            </div>
          ) : (
            <p className="meta">태그가 없습니다. 왼쪽 메뉴의 태그 +로 만들 수 있습니다.</p>
          )}
          {errors.tagIds && (
            <div id="d-tags-error" className="field-error">
              {errors.tagIds}
            </div>
          )}
        </fieldset>
        <TextField
          id="d-desc"
          label="설명"
          className="field"
          multiline
          value={draft.description}
          onChange={set('description')}
          placeholder="메모를 자유롭게 적습니다."
          error={errors.description}
        />
        {errors._ && (
          <div className="field-error" role="alert">
            {errors._}
          </div>
        )}
        <div className="detail-actions">
          {isNew ? (
            <span />
          ) : (
            <button
              type="button"
              className="danger"
              onClick={() => (isOccurrence ? setAsking({ mode: 'delete' }) : removeTask(task))}
            >
              {isOccurrence ? '지우기' : '휴지통으로 옮기기'}
            </button>
          )}
          <button type="submit" className="primary" disabled={saving}>
            {isNew ? '만들기' : '저장'}
          </button>
        </div>
      </form>
      {asking && (
        <RecurrenceScopeDialog
          mode={asking.mode}
          occurrenceDate={dateOf(occurrence.recurrenceId)}
          onCancel={() => setAsking(null)}
          onConfirm={(scope) =>
            asking.mode === 'delete' ? removeOccurrence(scope) : save(asking.input, scope)
          }
        />
      )}
    </>
  );
}

/**
 * 새 일정의 처음 값. 프로젝트·태그 화면에서 만들면 그 분류를, 캘린더에서 시각을 골랐으면 그 시각을 미리 넣는다.
 * @param {{ kind: string, id?: string }} view
 * @param {any} preset
 */
function newDraft(view, preset) {
  const draft = {
    ...EMPTY_DRAFT,
    projectId: view.kind === 'project' ? view.id : '',
    tagIds: view.kind === 'tag' ? [view.id] : [],
  };
  if (preset?.startAt) {
    const allDay = Boolean(preset.allDay);
    const end = preset.endAt || preset.startAt;
    Object.assign(draft, {
      timed: true,
      allDay,
      eventStartDate: dateOf(preset.startAt),
      eventEndDate: dateOf(end),
      eventStartTime: allDay ? '09:00' : preset.startAt.slice(11, 16),
      eventEndTime: allDay ? '10:00' : end.slice(11, 16),
    });
  } else if (preset?.dueDate) {
    draft.dueDate = preset.dueDate;
  }
  return draft;
}

/**
 * 상세 패널. 기존 일정은 불러오는 동안 스켈레톤을 보여 준다.
 * @returns {import('react').JSX.Element | null}
 */
export default function TaskDetail() {
  const { selectedTaskId, selection, selectTask, view } = useAppState();
  const isNew = selectedTaskId === 'new';
  const occurrence = selection?.occurrence ?? null;
  const overrideId = occurrence?.overrideId ?? null;
  const { data, error, showSkeleton, reload } = useLoadedData(async () => {
    if (isNew) return null;
    // 바꾼 회차로 열었으면 그 행의 값(제목·장소 등)을 보이고, 반복 규칙은 원본의 것을 쓴다
    const [master, override] = await Promise.all([
      window.api.tasks.get(selectedTaskId),
      overrideId ? window.api.tasks.get(overrideId) : null,
    ]);
    return { master, shown: override ? { ...override, rrule: master.rrule } : master };
  }, [selectedTaskId, overrideId]);

  useEffect(() => {
    const onKey = (e) => {
      // 날짜 팝업 등 안쪽에서 Escape를 처리했으면(preventDefault) 상세는 두고 그것만 닫는다
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // 펼친 선택 상자 목록을 Escape로 닫을 때는 목록만 닫고 상세는 둔다(base-select 목록은 화면 안에 그린다)
      if (e.target instanceof Element && e.target.closest('select')?.matches(':open')) return;
      // 확인 창이 열려 있으면 창만 닫는다(창의 Escape 처리)
      if (document.querySelector('dialog[open]')) return;
      selectTask(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectTask]);

  let body = null;
  if (isNew) {
    body = (
      <TaskForm
        key={`new-${selection?.preset?.startAt || selection?.preset?.dueDate || ''}`}
        initial={newDraft(view, selection?.preset)}
        isNew
        onSaved={(t) => selectTask(t.id)}
        onClosed={() => selectTask(null)}
      />
    );
  } else if (showSkeleton) {
    body = (
      <div data-testid="skeleton" aria-hidden="true">
        {[100, 60, 60, 60, 180].map((h, i) => (
          <div className="field" key={i}>
            <Skeleton width="30%" />
            <Skeleton height={i === 4 ? h : 30} />
          </div>
        ))}
      </div>
    );
  } else if (error) {
    body = <ErrorNotice error={error} onRetry={reload} />;
  } else if (data && data.master.id === selectedTaskId) {
    body = (
      <TaskForm
        key={data.shown.id + data.shown.updatedAt + (occurrence?.recurrenceId || '')}
        // 반복 칸은 원본 기준(바꾼 회차의 날짜로 규칙을 다시 읽지 않는다)
        initial={{ ...toDraft(data.shown, occurrence), repeat: toDraft(data.master).repeat }}
        isNew={false}
        task={data.master}
        occurrence={occurrence}
        onSaved={() => reload()}
        onClosed={() => selectTask(null)}
      />
    );
  }

  return (
    <aside className="detail" aria-label="일정 상세" aria-busy={showSkeleton}>
      <h2>
        {isNew ? '새 일정' : '일정 상세'}
        <button type="button" className="ghost" onClick={() => selectTask(null)}>
          닫기
        </button>
      </h2>
      {!isNew && selection?.alert && (
        <AlertBar key={`${selectedTaskId}@${selection.alert.at}`} alert={selection.alert} />
      )}
      {body}
    </aside>
  );
}
