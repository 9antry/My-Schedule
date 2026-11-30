// "메인" 화면: 일정 캘린더(월 보기). 검토 수정 3.
// 날짜 칸에 예정(그날 마감, 미완료)·종료(그날 완료) 건수를 보이고, 고른 날의 일정을 아래에 나눠 보인다.
// 일정·반복은 v0.2(D12)에서 같은 칸에 더한다.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { formatLongDate, formatYearMonth, monthGrid, shiftMonth } from '../../shared/dates.js';
import ErrorNotice from '../components/ErrorNotice.jsx';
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
export default function MainPage() {
  const { dataVersion } = useAppState();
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
        <span className="cal-legend">
          <span>
            <span className="cal-chip plan">예정</span> 그날 마감, 아직 끝내지 않은 일정
          </span>
          <span>
            <span className="cal-chip done">종료</span> 그날 완료한 일정
          </span>
        </span>
      </div>
      {cal.error ? (
        <ErrorNotice error={cal.error} onRetry={cal.reload} />
      ) : (
        <MonthGrid
          month={month}
          today={today}
          label={`${formatYearMonth(month)} 일정 캘린더`}
          className="cal-grid"
          headClassName="cal-dow"
          busy={cal.showSkeleton}
          cellProps={(date) => ({ 'aria-selected': date === selected })}
          renderDay={(date, { outside, isToday, weekday }) => {
            const c = cal.data?.[date] || { planned: 0, done: 0 };
            return (
              <button
                type="button"
                className={`cal-day${outside ? ' out' : ''}${isToday ? ' today' : ''}${weekday === 0 ? ' sun' : ''}`}
                aria-pressed={date === selected}
                aria-label={`${formatLongDate(date)}${isToday ? '(오늘)' : ''}, 예정 ${c.planned}건, 종료 ${c.done}건`}
                data-date={date}
                onClick={() => pick(date)}
              >
                <span className="cal-num">{Number(date.slice(8))}</span>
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
