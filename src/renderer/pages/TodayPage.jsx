// "오늘" 화면(앱 첫 화면). 큰 날짜 제목 아래에 칸 목록을 차례로 그린다.
// D15 5단계: 맨 위에 "오늘 시간 일정"(종일 → 시각 순, 지난 회차는 흐리게, 진행 중 표시)을 더한다.
import { localDateTimeString } from '../../shared/time.js';
import { TODAY_SECTION_KEYS } from '../../shared/today.js';
import ErrorNotice from '../components/ErrorNotice.jsx';
import EventRow from '../components/EventRow.jsx';
import MissedReminders from '../components/MissedReminders.jsx';
import { SkeletonList } from '../components/skeleton/Skeleton.jsx';
import TaskRow from '../components/TaskRow.jsx';
import { useCategories } from '../hooks/useCategories.js';
import { useLoadedData } from '../hooks/useLoadedData.js';
import { useTaskActions } from '../hooks/useTaskActions.js';
import { useToday } from '../hooks/useToday.js';
import { useAppState } from '../state/AppState.jsx';

const SECTION_TITLES = {
  overdue: '밀린 일',
  today: '오늘 할 일',
  upcoming: '다가오는 마감 (7일 안)',
};

const EMPTY_TEXT = {
  overdue: '밀린 일이 없습니다.',
  today: '오늘 할 일이 없습니다. 전체 일정에서 시작일을 정해 보세요.',
  upcoming: '7일 안에 마감되는 일정이 없습니다.',
};

/**
 * 'YYYY-MM-DD'를 '11월 28일 토요일'로 보여 준다.
 * @param {string} date
 * @returns {string}
 */
function formatLongDate(date) {
  const [y, m, d] = date.split('-').map(Number);
  const week = '일월화수목금토'[new Date(y, m - 1, d).getDay()];
  return `${m}월 ${d}일 ${week}요일`;
}

/**
 * @returns {import('react').JSX.Element}
 */
export default function TodayPage() {
  const { dataVersion, selectedTaskId, selectTask } = useAppState();
  const { toggleDone } = useTaskActions();
  const { tagNames } = useCategories();
  const today = useToday();
  const { data, error, showSkeleton, reload } = useLoadedData(
    () => window.api.tasks.today(today),
    [today, dataVersion],
  );

  const events = useLoadedData(
    () => window.api.tasks.occurrences(today, today),
    [today, dataVersion],
  );
  const now = localDateTimeString();

  // 챙길 일정: 열린 할 일 + 오늘 시간 일정 회차
  const total =
    data && events.data ? data.reduce((n, s) => n + s.openCount, 0) + events.data.length : null;

  let eventSection;
  if (events.showSkeleton) {
    eventSection = (
      <section className="section events">
        <h2>오늘 시간 일정</h2>
        <SkeletonList rows={2} label="오늘 시간 일정 불러오는 중" />
      </section>
    );
  } else if (events.error) {
    eventSection = <ErrorNotice error={events.error} onRetry={events.reload} />;
  } else if (events.data) {
    eventSection = (
      <section className="section events" aria-label="오늘 시간 일정">
        <h2>
          오늘 시간 일정 <span className="n">{events.data.length}건</span>
        </h2>
        {events.data.length ? (
          <ul className="rows">
            {events.data.map((o) => (
              <EventRow
                key={`${o.taskId}@${o.recurrenceId || o.startAt}`}
                occurrence={o}
                day={today}
                now={now}
                selected={selectedTaskId === o.taskId}
                onOpen={selectTask}
              />
            ))}
          </ul>
        ) : (
          <div className="empty">오늘 시간 일정이 없습니다.</div>
        )}
      </section>
    );
  }

  let sections;
  if (showSkeleton) {
    sections = TODAY_SECTION_KEYS.map((key) => (
      <section key={key} className={`section ${key}`}>
        <h2>{SECTION_TITLES[key]}</h2>
        <SkeletonList rows={2} label={`${SECTION_TITLES[key]} 불러오는 중`} />
      </section>
    ));
  } else if (error) {
    sections = <ErrorNotice error={error} onRetry={reload} />;
  } else if (data) {
    sections = data.map((s) => (
      <section key={s.key} className={`section ${s.key}`} aria-label={s.title}>
        <h2>
          {s.title} <span className="n">{s.openCount}건</span>
        </h2>
        {s.items.length ? (
          <ul className="rows">
            {s.items.map((item) =>
              item.kind === 'task' ? (
                <TaskRow
                  key={item.id}
                  task={item}
                  today={today}
                  tagNames={tagNames}
                  selected={selectedTaskId === item.id}
                  onOpen={selectTask}
                  onToggleDone={toggleDone}
                />
              ) : null,
            )}
          </ul>
        ) : (
          <div className="empty">{EMPTY_TEXT[s.key]}</div>
        )}
      </section>
    ));
  }

  return (
    <div aria-busy={showSkeleton || events.showSkeleton}>
      <div className="today-date">
        <h1 className="day">{formatLongDate(today)}</h1>
        <div className="sub">{total == null ? ' ' : `챙길 일정 ${total}건`}</div>
      </div>
      <MissedReminders today={today} />
      {eventSection}
      {sections}
    </div>
  );
}
