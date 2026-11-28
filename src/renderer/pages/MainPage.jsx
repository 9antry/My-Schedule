// "메인" 화면: 업무 캘린더(월 보기). 검토 수정 3.
// 날짜 칸에 예정(그날 마감, 미완료)·종료(그날 완료) 건수를 보이고, 고른 날의 업무를 아래에 나눠 보인다.
// 일정·반복은 v0.2(D12)에서 같은 칸에 더한다.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { addDays } from '../../shared/dates.js';
import ErrorNotice from '../components/ErrorNotice.jsx';
import { Skeleton, SkeletonList } from '../components/skeleton/Skeleton.jsx';
import TaskRow from '../components/TaskRow.jsx';
import { useCategories } from '../hooks/useCategories.js';
import { useLoadedData } from '../hooks/useLoadedData.js';
import { useTaskActions } from '../hooks/useTaskActions.js';
import { useToday } from '../hooks/useToday.js';
import { useAppState } from '../state/AppState.jsx';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const pad = (n) => String(n).padStart(2, '0');

/**
 * 'YYYY-MM-DD'를 '11월 28일 토요일'로 보여 준다.
 * @param {string} date
 * @returns {string}
 */
function formatLongDate(date) {
  const [y, m, d] = date.split('-').map(Number);
  return `${m}월 ${d}일 ${WEEKDAYS[new Date(y, m - 1, d).getDay()]}요일`;
}

/**
 * 달('YYYY-MM')의 6주(42칸) 날짜 목록. 일요일부터 시작한다.
 * @param {string} month
 * @returns {string[]}
 */
export function monthGrid(month) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const start = `${y}-${pad(m)}-01`;
  return Array.from({ length: 42 }, (_, i) => addDays(start, i - first.getDay()));
}

/**
 * 달을 n개월 옮긴다.
 * @param {string} month 'YYYY-MM'
 * @param {number} n
 * @returns {string}
 */
function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/**
 * 고른 날의 업무 한 묶음(예정 또는 종료)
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

  const [y, m] = month.split('-').map(Number);
  const pick = (date) => {
    setSelected(date);
    if (date.slice(0, 7) !== month) setMonth(date.slice(0, 7));
  };

  return (
    <>
      <div className="cal-head">
        <h1>
          {y}년 {m}월
        </h1>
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
            <span className="cal-chip plan">예정</span> 그날 마감, 아직 끝내지 않은 업무
          </span>
          <span>
            <span className="cal-chip done">종료</span> 그날 완료한 업무
          </span>
        </span>
      </div>
      {cal.error ? (
        <ErrorNotice error={cal.error} onRetry={cal.reload} />
      ) : (
        <div
          className="cal-grid"
          aria-label={`${y}년 ${m}월 업무 캘린더`}
          aria-busy={cal.showSkeleton}
        >
          {WEEKDAYS.map((w, i) => (
            <div key={w} className={`cal-dow${i === 0 ? ' sun' : ''}`} aria-hidden="true">
              {w}
            </div>
          ))}
          {days.map((date, i) => {
            const c = cal.data?.[date] || { planned: 0, done: 0 };
            const out = date.slice(0, 7) !== month;
            return (
              <button
                key={date}
                type="button"
                className={`cal-day${out ? ' out' : ''}${date === today ? ' today' : ''}${i % 7 === 0 ? ' sun' : ''}`}
                aria-pressed={date === selected}
                aria-label={`${formatLongDate(date)}${date === today ? '(오늘)' : ''}, 예정 ${c.planned}건, 종료 ${c.done}건`}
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
          })}
        </div>
      )}
      <h2 className="cal-day-title">
        {formatLongDate(selected)}
        {selected === today ? ' (오늘)' : ''}
      </h2>
      <div aria-busy={day.showSkeleton}>
        {day.showSkeleton ? (
          <SkeletonList rows={3} label="고른 날 업무 불러오는 중" />
        ) : day.error ? (
          <ErrorNotice error={day.error} onRetry={day.reload} />
        ) : (
          <>
            <DayList
              title="예정 업무"
              items={day.data?.planned}
              empty="이날 마감인 업무가 없습니다."
              today={today}
              tagNames={tagNames}
            />
            <DayList
              title="종료 업무"
              items={day.data?.done}
              empty="이날 완료한 업무가 없습니다."
              today={today}
              tagNames={tagNames}
            />
          </>
        )}
      </div>
    </>
  );
}
