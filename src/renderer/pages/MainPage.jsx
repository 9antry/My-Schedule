// "메인" 화면: 일정 캘린더(월 보기). 검토 수정 3.
// 날짜 칸에 예정(그날 마감, 미완료)·종료(그날 완료) 건수를 보이고, 고른 날의 일정을 아래에 나눠 보인다.
// D15 5단계: 날짜 칸에 시간 일정(반복 회차 포함)을 두 줄까지 보이고 나머지는 "+N"으로 줄인다.
// 고른 날 목록 맨 위에 그날 시간 일정을 둔다. 프로토타입: prototypes/v01-calendar-events/(승인 5c40546)
// D15 6단계: 월·주·일 보기를 바꾼다. 주·일 보기는 시간 격자(TimeGrid, 직접 구현)다. 주 시작은 일요일(Q6).
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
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
 * 고른 날의 일정 한 묶음(예정 또는 종료)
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
  const { dataVersion, selectedTaskId, selectTask } = useAppState();
  const { tagNames } = useCategories();
  const today = useToday();
  const [mode, setMode] = useState(/** @type {'month' | 'week' | 'day'} */ ('month'));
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
          <span className="cal-legend">
            <span>
              <span className="cal-chip plan">예정</span> 그날 마감, 아직 끝내지 않은 일정
            </span>
            <span>
              <span className="cal-chip done">종료</span> 그날 완료한 일정
            </span>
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
                  setSelected(d);
                  setMode('day');
                }}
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
                const c = cal.data?.[date] || { planned: 0, done: 0 };
                const evs = eventsByDate.get(date) || [];
                return (
                  <button
                    type="button"
                    className={`cal-day${outside ? ' out' : ''}${isToday ? ' today' : ''}${weekday === 0 ? ' sun' : ''}`}
                    aria-pressed={date === selected}
                    aria-label={`${formatLongDate(date)}${isToday ? '(오늘)' : ''}, 시간 일정 ${evs.length}건, 예정 ${c.planned}건, 종료 ${c.done}건`}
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
                        {c.done > 0 && (
                          <span className="cal-chip done">
                            <span className="cal-chip-word">종료 </span>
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
                  empty="이날 마감인 일정이 없습니다."
                  today={today}
                  tagNames={tagNames}
                />
                <DayList
                  title="종료 일정"
                  items={day.data?.done}
                  empty="이날 완료한 일정이 없습니다."
                  today={today}
                  tagNames={tagNames}
                />
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}
