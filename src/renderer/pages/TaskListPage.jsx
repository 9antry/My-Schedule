// 일정 목록 화면(전체 일정). 제목 검색, 상태·우선순위 걸러 보기, 정렬, 완료 포함.
import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_TASK_SORT, PRIORITY, TASK_SORTS, TASK_STATUS } from '../../shared/constants.js';
import ErrorNotice from '../components/ErrorNotice.jsx';
import { SkeletonList } from '../components/skeleton/Skeleton.jsx';
import TaskRow from '../components/TaskRow.jsx';
import Checkbox from '../components/ui/Checkbox.jsx';
import Select from '../components/ui/Select.jsx';
import { useCategories } from '../hooks/useCategories.js';
import { useLoadedData } from '../hooks/useLoadedData.js';
import { useTaskActions } from '../hooks/useTaskActions.js';
import { useToday } from '../hooks/useToday.js';
import { useAppState } from '../state/AppState.jsx';

/**
 * 검색어 입력. 200ms 동안 입력이 없으면 반영한다.
 * @param {{ value: string, onChange: (v: string) => void }} props
 * @returns {import('react').JSX.Element}
 */
function SearchBox({ value, onChange }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => onChange(text), 200);
    return () => clearTimeout(timer);
  }, [text, onChange]);
  return (
    <>
      <label className="visually-hidden" htmlFor="q">
        제목으로 찾기
      </label>
      <input
        type="search"
        id="q"
        placeholder="제목으로 찾기"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
    </>
  );
}

/**
 * @param {{ title: string, scope?: { projectId?: string, tagId?: string }, headActions?: import('react').ReactNode }} props
 * @returns {import('react').JSX.Element}
 */
export default function TaskListPage({ title, scope = {}, headActions }) {
  const { dataVersion, selectedTaskId, selectTask } = useAppState();
  const { toggleDone } = useTaskActions();
  const today = useToday();
  const { tagNames } = useCategories();
  const [filters, setFilters] = useState({
    query: '',
    status: '',
    priority: '',
    sort: DEFAULT_TASK_SORT,
    includeDone: false,
    // 끝난 시간 일정 보기(Q10, 기본 숨김)
    includePast: false,
  });
  const setFilter = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }));
  const setQuery = useCallback(
    (v) => setFilters((f) => (f.query === v ? f : { ...f, query: v })),
    [],
  );

  const { data, error, showSkeleton, reload } = useLoadedData(
    () =>
      window.api.tasks.list({
        ...filters,
        priority: filters.priority ? Number(filters.priority) : undefined,
        status: filters.status || undefined,
        today,
        ...scope,
      }),
    [JSON.stringify(filters), scope.projectId, scope.tagId, dataVersion, today],
  );

  let body;
  if (showSkeleton) body = <SkeletonList rows={6} label="일정 목록 불러오는 중" />;
  else if (error) body = <ErrorNotice error={error} onRetry={reload} />;
  else if (!data) body = null;
  else if (!data.length) {
    body = (
      <div className="empty">
        {filters.query
          ? `"${filters.query}"이(가) 들어간 일정이 없습니다.`
          : '조건에 맞는 일정이 없습니다. 걸러 보기를 바꾸거나 새 일정을 만들어 보세요.'}
      </div>
    );
  } else {
    body = (
      <ul className="rows" aria-label="일정 목록">
        {data.map((task) => (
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
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>{title}</h1>
        <div className="head-actions">
          {headActions}
          <button type="button" className="primary" onClick={() => selectTask('new')}>
            새 일정
          </button>
        </div>
      </div>
      <div className="toolbar" role="search">
        <SearchBox value={filters.query} onChange={setQuery} />
        <Select
          label="상태"
          labelMode="hidden"
          value={filters.status}
          onChange={(e) => setFilter('status')(e.target.value)}
        >
          <option value="">모든 상태</option>
          {Object.entries(TASK_STATUS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
        <Select
          label="우선순위"
          labelMode="hidden"
          value={filters.priority}
          onChange={(e) => setFilter('priority')(e.target.value)}
        >
          <option value="">모든 우선순위</option>
          {Object.entries(PRIORITY).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
        <Select
          label="정렬"
          labelMode="hidden"
          value={filters.sort}
          onChange={(e) => setFilter('sort')(e.target.value)}
        >
          {Object.entries(TASK_SORTS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
        <Checkbox
          label="완료 포함"
          className="inline"
          checked={filters.includeDone}
          onChange={(e) => setFilter('includeDone')(e.target.checked)}
        />
        <Checkbox
          label="지난 시간 일정 포함"
          className="inline"
          checked={filters.includePast}
          onChange={(e) => setFilter('includePast')(e.target.checked)}
        />
      </div>
      <section aria-busy={showSkeleton}>{body}</section>
    </>
  );
}
