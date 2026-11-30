// "메인" 화면: 일정 캘린더(월 보기). 검토 수정 3.
// 날짜 칸에 예정(그날 시작, 미완료)·마감(그날 마감, 미완료)·완료(그날 마감이었던 완료) 건수를 보이고, 고른 날의 일정을 아래에 나눠 보인다.
// v0.2: 완료하면 예정·마감에서 빠지고 마감일에 완료로 센다(마감일이 없으면 완료한 날). 프로토타입: prototypes/v02-calendar-labels/
// D15 5단계: 날짜 칸에 시간 일정(반복 회차 포함)을 두 줄까지 보이고 나머지는 "+N"으로 줄인다.
// 고른 날 목록 맨 위에 그날 시간 일정을 둔다. 프로토타입: prototypes/v01-calendar-events/(승인 5c40546)
// D15 6단계: 월·주·일 보기를 바꾼다. 주·일 보기는 시간 격자(TimeGrid, 직접 구현)다. 주 시작은 일요일(Q6).
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDays,
  formatFullDate,
  formatLongDate,
  formatMonthDay,
  formatYearMonth,
  monthGrid,
  shiftMonth,
} from '../../shared/dates.js';
import {
  addMinutes,
  eventDates,
  eventSpan,
  localDateTimeString,
  timeOf,
  weekDates,
} from '../../shared/time.js';
import ErrorNotice from '../components/ErrorNotice.jsx';
import EventRow from '../components/EventRow.jsx';
import RecurrenceScopeDialog from '../components/RecurrenceScopeDialog.jsx';
import { scopePatch } from '../components/task-draft.js';
import { movedTimes } from '../components/time-grid-layout.js';
import TimeGrid from '../components/TimeGrid.jsx';
import MonthGrid from '../components/ui/MonthGrid.jsx';
import { Skeleton, SkeletonList } from '../components/skeleton/Skeleton.jsx';
import TaskRow from '../components/TaskRow.jsx';
import { useCategories } from '../hooks/useCategories.js';
import { useLoadedData } from '../hooks/useLoadedData.js';
import { useTaskActions } from '../hooks/useTaskActions.js';
import { useToday } from '../hooks/useToday.js';
import { useAppState } from '../state/AppState.jsx';

/**
 * 고른 날의 일정 한 묶음(예정·마감·완료)
 * @param {{ title: string, items: any[] | undefined, empty: string, today: string, tagNames: Record<string, string> }} props
 */
function DayList({ title, items, empty, today, tagNames }) {
  const { selectedTaskId, selectTask } = useAppState();
  const { toggleDone } = useTaskActions();
  return (
    <section className="section" aria-label={title}>
      <h3>
        {title} <span className="n">{items ? `${items.length}건` : ''}</span>
      </h3>
      {items && items.length > 0 && (
        <ul className="rows">
          {items.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              today={today}
              tagNames={tagNames}
              selected={selectedTaskId === task.id}
              onOpen={selectTask}
              onToggleDone={toggleDone}
            />
          ))}
        </ul>
      )}
      {items && !items.length && <div className="empty">{empty}</div>}
    </section>
  );
}

/** 날짜 칸에 보이는 시간 일정 줄 수(나머지는 +N) */
const CELL_EVENT_LINES = 2;

/**
 * 회차들을 날짜별로 나눈다(여러 날에 걸친 회차는 걸친 날마다).
 * @param {any[] | null | undefined} list
 * @returns {Map<string, any[]>}
 */
function byDate(list) {
  const map = new Map();
  for (const o of list || []) {
    for (const d of eventDates(o)) {
      if (!map.has(d)) map.set(d, []);
      map.get(d).push(o);
    }
  }
  return map;
}

/**
 * 범례: 칩만 보이고, 마우스를 올리거나 포커스하면 설명을 안내 문구로 보인다(사용자 요청).
 * 프로토타입: prototypes/v02-calendar-labels/
 */
const LEGEND = [
  ['plan', '예정', '그날 시작하는 일정'],
  ['due', '마감', '그날까지 끝낼 일정'],
  ['done', '완료', '그날 마감이었던 완료 일정'],
];

/** 보기 이름 */
const MODES = { month: '월', week: '주', day: '일' };

/**
 * 지금 로컬 시각. 1분마다 다시 읽는다(지금 시각 선·지남 표시).
 * @returns {string}
 */
function useNow() {
  const [now, setNow] = useState(() => localDateTimeString());
  useEffect(() => {
    const timer = setInterval(() => setNow(localDateTimeString()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * @returns {import('react').JSX.Element}
 */
export default function MainPage() {
  const { dataVersion, dataChanged, notify, selectedTaskId, selectTask, narrow } = useAppState();
  const { tagNames } = useCategories();
  const today = useToday();
  // 좁은 창(900px 미만, 사이드바가 자동으로 접히는 기준)에서는 처음 열 때 일 보기다(사용자 요청).
  // 넓은 창에서 좁아지면 일 보기로 바꾸고, 다시 넓어지면 바꾸기 전 보기로 돌린다.
  // 좁은 창에서도 사용자가 직접 고른 보기(월·주·일)는 그대로 둔다(다음에 좁아질 때까지).
  const [mode, setMode] = useState(
    /** @type {'month' | 'week' | 'day'} */ (narrow ? 'day' : 'month'),
  );
  // 좁아져서 자동으로 바꾸기 전 보기(사용자가 그 뒤 직접 고르면 비운다)
  const [autoFrom, setAutoFrom] = useState(/** @type {'month' | 'week' | null} */ (null));
  const [seenNarrow, setSeenNarrow] = useState(narrow);
  if (narrow !== seenNarrow) {
    setSeenNarrow(narrow);
    if (narrow && mode !== 'day') {
      setAutoFrom(mode);
      setMode('day');
    } else if (!narrow && autoFrom) {
      setMode(autoFrom);
      setAutoFrom(null);
    }
  }
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const days = monthGrid(month);
  // 주·일 보기의 날짜들(고른 날 기준)
  const gridDates = mode === 'week' ? weekDates(selected) : [selected];
  const gridKey = `${mode}:${gridDates[0]}`;

  const cal = useLoadedData(
    () => window.api.tasks.calendar(days[0], days[days.length - 1]),
    [month, dataVersion],
  );
  const day = useLoadedData(() => window.api.tasks.day(selected), [selected, dataVersion]);
  const occ = useLoadedData(
    () => window.api.tasks.occurrences(days[0], days[days.length - 1]),
    [month, dataVersion],
  );
  const eventsByDate = useMemo(() => byDate(occ.data), [occ.data]);
  const now = useNow();
  const selectedEvents = eventsByDate.get(selected) || [];

  // 주·일 보기: 그 기간 회차와 마감인 열린 할 일
  const grid = useLoadedData(async () => {
    if (mode === 'month') return null;
    const from = gridDates[0];
    const to = gridDates[gridDates.length - 1];
    const [occurrences, open] = await Promise.all([
      window.api.tasks.occurrences(from, to),
      window.api.tasks.list({ today }),
    ]);
    const dueTasks = open.filter(
      (t) => !t.startAt && t.status !== 'done' && t.dueDate && t.dueDate >= from && t.dueDate <= to,
    );
    return { occurrences, dueTasks };
  }, [gridKey, dataVersion, today]);

  const pick = (date) => {
    setSelected(date);
    if (date.slice(0, 7) !== month) setMonth(date.slice(0, 7));
  };

  /** 이전·다음: 월은 달, 주는 7일, 일은 하루 */
  const move = (n) => {
    if (mode === 'month') setMonth(shiftMonth(month, n));
    else pick(addDays(selected, n * (mode === 'week' ? 7 : 1)));
  };
  const unit = { month: '달', week: '주', day: '날' }[mode];
  const title =
    mode === 'month'
      ? formatYearMonth(month)
      : mode === 'week'
        ? `${formatMonthDay(gridDates[0])} ~ ${formatMonthDay(gridDates[6])}`
        : formatFullDate(selected);
  // 끌어서 옮기기(D15 8단계): 반복 회차면 범위를 묻는다
  const [moving, setMoving] = useState(
    /** @type {{ occurrence: any, times: { startAt: string, endAt: string } } | null} */ (null),
  );
  const [focusKey, setFocusKey] = useState(/** @type {string | null} */ (null));
  // 저장하고 격자를 다시 불러오기 전에는 다음 옮기기를 받지 않는다(옛 시각으로 다시 저장하지 않게)
  const moveBusy = useRef(false);
  useEffect(() => {
    moveBusy.current = false;
  }, [grid.data]);

  /**
   * 옮긴 시각을 저장한다. scope가 null이면 반복 아닌 일정이다.
   * @param {any} o
   * @param {{ startAt: string, endAt: string }} times
   * @param {'this' | 'following' | 'all' | null} scope
   */
  const applyMove = async (o, times, scope) => {
    moveBusy.current = true;
    try {
      let key = `${o.taskId}@${o.recurrenceId || ''}`;
      if (!scope) {
        await window.api.tasks.update(o.taskId, times);
      } else if (scope === 'all') {
        const master = await window.api.tasks.get(o.taskId);
        const patch = scopePatch(times, {
          scope,
          occurrenceStart: o.recurrenceId,
          master,
        });
        await window.api.tasks.editOccurrence(o.taskId, o.recurrenceId, scope, patch);
        // 원본 전체가 같은 만큼 옮겨져 이 회차의 원래 시각도 옮겨진 시각이 된다
        key = `${o.taskId}@${times.startAt}`;
      } else {
        const r = await window.api.tasks.editOccurrence(o.taskId, o.recurrenceId, scope, times);
        // 이후 모두: 고른 회차부터 새 원본이 시작한다
        if (scope === 'following') key = `${r.taskId}@${times.startAt}`;
      }
      setMoving(null);
      setFocusKey(key);
      dataChanged();
      notify(
        `"${o.title}"을(를) ${formatMonthDay(times.startAt.slice(0, 10))} ${timeOf(times.startAt)}–${timeOf(times.endAt)}(으)로 옮겼습니다.${scope === 'this' ? ' (이 회차만)' : scope === 'following' ? ' (이후 모두)' : ''}`,
      );
    } catch (err) {
      moveBusy.current = false;
      setMoving(null);
      notify(`옮기지 못했습니다. ${err.message}`, { kind: 'error' });
    }
  };

  /** 격자에서 끌거나 Alt+방향키로 옮긴 결과 */
  const onMove = (o, shift, resizeBy) => {
    if (!o.startAt || o.allDay || moveBusy.current) return;
    const times = movedTimes(o, shift, resizeBy);
    if (o.recurrenceId) setMoving({ occurrence: o, times });
    else applyMove(o, times, null);
  };

  const newAt = (startAt) =>
    selectTask('new', { preset: { startAt, endAt: addMinutes(startAt, 60) } });

  return (
    <>
      <div className="cal-head">
        <h1>{title}</h1>
        <div className="cal-modes" role="group" aria-label="보기">
          {Object.entries(MODES).map(([k, l]) => (
            <button
              key={k}
              type="button"
              aria-pressed={mode === k}
              aria-label={`${l} 보기`}
              onClick={() => {
                // 직접 고른 보기는 넓어져도 되돌리지 않는다
                setAutoFrom(null);
                setMode(/** @type {any} */ (k));
                if (k === 'month') setMonth(selected.slice(0, 7));
              }}
            >
              {l}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="ghost small"
          aria-label={`이전 ${unit}`}
          onClick={() => move(-1)}
        >
          <ChevronLeft size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ghost small"
          aria-label={`다음 ${unit}`}
          onClick={() => move(1)}
        >
          <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ghost small"
          onClick={() => {
            setMonth(today.slice(0, 7));
            setSelected(today);
          }}
        >
          오늘
        </button>
        <button
          type="button"
          className="primary small cal-new"
          onClick={() => newAt(`${selected}T09:00`)}
        >
          새 일정
        </button>
        {mode === 'month' && (
          <span className="cal-legend" role="group" aria-label="표시 뜻">
            {LEGEND.map(([kind, word, tip]) => (
              <span
                key={kind}
                className="cal-legend-item"
                // 마우스가 없는 사용자도 Tab으로 설명을 볼 수 있게 포커스를 받는다
                tabIndex={0}
                aria-describedby={`cal-legend-${kind}`}
              >
                <span className={`cal-chip ${kind}`}>{word}</span>
                <span className="cal-legend-tip" role="tooltip" id={`cal-legend-${kind}`}>
                  {tip}
                </span>
              </span>
            ))}
          </span>
        )}
      </div>
      {mode !== 'month' ? (
        grid.error ? (
          <ErrorNotice error={grid.error} onRetry={grid.reload} />
        ) : (
          <div aria-busy={grid.showSkeleton}>
            {grid.showSkeleton || !grid.data ? (
              <SkeletonList rows={6} label={`${MODES[mode]} 보기 불러오는 중`} />
            ) : (
              <TimeGrid
                dates={gridDates}
                occurrences={grid.data.occurrences}
                dueTasks={grid.data.dueTasks}
                today={today}
                now={now}
                selectedTaskId={selectedTaskId}
                onOpen={selectTask}
                onCreateAt={newAt}
                onPickDay={(d) => {
                  setAutoFrom(null);
                  setSelected(d);
                  setMode('day');
                }}
                onMove={onMove}
                focusKey={focusKey}
                label={`${title} ${MODES[mode]} 보기`}
              />
            )}
          </div>
        )
      ) : (
        <>
          {cal.error || occ.error ? (
            <ErrorNotice
              error={cal.error || occ.error}
              onRetry={() => {
                cal.reload();
                occ.reload();
              }}
            />
          ) : (
            <MonthGrid
              month={month}
              today={today}
              label={`${formatYearMonth(month)} 일정 캘린더`}
              className="cal-grid"
              headClassName="cal-dow"
              busy={cal.showSkeleton || occ.showSkeleton}
              cellProps={(date) => ({ 'aria-selected': date === selected })}
              renderDay={(date, { outside, isToday, weekday }) => {
                const c = cal.data?.[date] || { planned: 0, due: 0, done: 0 };
                const evs = eventsByDate.get(date) || [];
                return (
                  <button
                    type="button"
                    className={`cal-day${outside ? ' out' : ''}${isToday ? ' today' : ''}${weekday === 0 ? ' sun' : ''}`}
                    aria-pressed={date === selected}
                    aria-label={`${formatLongDate(date)}${isToday ? '(오늘)' : ''}, 시간 일정 ${evs.length}건, 예정 ${c.planned}건, 마감 ${c.due}건, 완료 ${c.done}건`}
                    data-date={date}
                    onClick={() => pick(date)}
                  >
                    <span className="cal-num">{Number(date.slice(8))}</span>
                    {!occ.showSkeleton &&
                      evs.slice(0, CELL_EVENT_LINES).map((o) => {
                        const span = eventSpan(o);
                        const startsHere = o.startAt.slice(0, 10) === date;
                        return (
                          <span
                            key={`${o.taskId}@${o.recurrenceId || o.startAt}`}
                            className={`cal-event${o.allDay ? ' all-day' : ''}${span.end <= now ? ' past' : ''}`}
                            aria-hidden="true"
                          >
                            {!o.allDay && (
                              <span className="cal-event-time">
                                {startsHere ? timeOf(o.startAt) : '~'}
                              </span>
                            )}
                            {o.title}
                            {o.rrule ? ' ↻' : ''}
                          </span>
                        );
                      })}
                    {!occ.showSkeleton && evs.length > CELL_EVENT_LINES && (
                      <span className="cal-more" aria-hidden="true">
                        +{evs.length - CELL_EVENT_LINES}
                      </span>
                    )}
                    {cal.showSkeleton ? (
                      <Skeleton width="46px" />
                    ) : (
                      <span className="cal-counts">
                        {c.planned > 0 && (
                          <span className="cal-chip plan">
                            <span className="cal-chip-word">예정 </span>
                            {c.planned}
                          </span>
                        )}
                        {c.due > 0 && (
                          <span className="cal-chip due">
                            <span className="cal-chip-word">마감 </span>
                            {c.due}
                          </span>
                        )}
                        {c.done > 0 && (
                          <span className="cal-chip done">
                            <span className="cal-chip-word">완료 </span>
                            {c.done}
                          </span>
                        )}
                      </span>
                    )}
                  </button>
                );
              }}
            />
          )}
          <h2 className="cal-day-title">
            {formatLongDate(selected)}
            {selected === today ? ' (오늘)' : ''}
          </h2>
          <div aria-busy={day.showSkeleton}>
            {day.showSkeleton ? (
              <SkeletonList rows={3} label="고른 날 일정 불러오는 중" />
            ) : day.error ? (
              <ErrorNotice error={day.error} onRetry={day.reload} />
            ) : (
              <>
                <section className="section" aria-label="시간 일정">
                  <h3>
                    시간 일정{' '}
                    <span className="n">{occ.data ? `${selectedEvents.length}건` : ''}</span>
                  </h3>
                  {selectedEvents.length > 0 ? (
                    <ul className="rows">
                      {selectedEvents.map((o) => (
                        <EventRow
                          key={`${o.taskId}@${o.recurrenceId || o.startAt}`}
                          occurrence={o}
                          day={selected}
                          now={now}
                          selected={selectedTaskId === o.taskId}
                          onOpen={selectTask}
                        />
                      ))}
                    </ul>
                  ) : (
                    occ.data && <div className="empty">이날 시간 일정이 없습니다.</div>
                  )}
                </section>
                <DayList
                  title="예정 일정"
                  items={day.data?.planned}
                  empty="이날 시작하는 일정이 없습니다."
                  today={today}
                  tagNames={tagNames}
                />
                <DayList
                  title="마감 일정"
                  items={day.data?.due}
                  empty="이날 마감인 일정이 없습니다."
                  today={today}
                  tagNames={tagNames}
                />
                <DayList
                  title="완료 일정"
                  items={day.data?.done}
                  empty="이날 완료 일정이 없습니다."
                  today={today}
                  tagNames={tagNames}
                />
              </>
            )}
          </div>
        </>
      )}
      {moving && (
        <RecurrenceScopeDialog
          mode="save"
          occurrenceDate={moving.occurrence.recurrenceId.slice(0, 10)}
          onCancel={() => setMoving(null)}
          onConfirm={(scope) => applyMove(moving.occurrence, moving.times, scope)}
        />
      )}
    </>
  );
}
