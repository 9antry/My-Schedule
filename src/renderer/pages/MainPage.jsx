// "메인" 화면: 일정 캘린더(월 보기). 검토 수정 3.
// 날짜 칸에 예정(그날 마감, 미완료)·종료(그날 완료) 건수를 보이고, 고른 날의 일정을 아래에 나눠 보인다.
// D15 5단계: 날짜 칸에 시간 일정(반복 회차 포함)을 두 줄까지 보이고 나머지는 "+N"으로 줄인다.
// 고른 날 목록 맨 위에 그날 시간 일정을 둔다. 프로토타입: prototypes/v01-calendar-events/(승인 5c40546)
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatLongDate, formatYearMonth, monthGrid, shiftMonth } from '../../shared/dates.js';
import { eventDates, eventSpan, localDateTimeString, timeOf } from '../../shared/time.js';
import ErrorNotice from '../components/ErrorNotice.jsx';
import EventRow from '../components/EventRow.jsx';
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

/**
 * @returns {import('react').JSX.Element}
 */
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

export default function MainPage() {
  const { dataVersion, selectedTaskId, selectTask } = useAppState();
  const { tagNames } = useCategories();
  const today = useToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const days = monthGrid(month);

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
  const now = localDateTimeString();
  const selectedEvents = eventsByDate.get(selected) || [];

  const pick = (date) => {
    setSelected(date);
    if (date.slice(0, 7) !== month) setMonth(date.slice(0, 7));
  };

  return (
    <>
      <div className="cal-head">
        <h1>{formatYearMonth(month)}</h1>
        <button
          type="button"
          className="ghost small"
          aria-label="이전 달"
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          <ChevronLeft size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ghost small"
          aria-label="다음 달"
          onClick={() => setMonth(shiftMonth(month, 1))}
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
          onClick={() =>
            selectTask('new', {
              preset: { startAt: `${selected}T09:00`, endAt: `${selected}T10:00` },
            })
          }
        >
          새 일정
        </button>
        <span className="cal-legend">
          <span>
            <span className="cal-chip plan">예정</span> 그날 마감, 아직 끝내지 않은 일정
          </span>
          <span>
            <span className="cal-chip done">종료</span> 그날 완료한 일정
          </span>
        </span>
      </div>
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
                시간 일정 <span className="n">{occ.data ? `${selectedEvents.length}건` : ''}</span>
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
  );
}
