// 왼쪽 메뉴. 건수와 프로젝트·태그 목록은 데이터가 바뀔 때마다 다시 불러온다.
import { useState } from 'react';
import { useCategories } from '../hooks/useCategories.js';
import { useLoadedData } from '../hooks/useLoadedData.js';
import { useToday } from '../hooks/useToday.js';
import { useAppState } from '../state/AppState.jsx';
import NameForm from './NameForm.jsx';
import { Skeleton } from './skeleton/Skeleton.jsx';

/**
 * 메뉴 한 줄.
 * @param {{ kind: string, id?: string, label: string, count?: string | number | null, color?: string }} props
 * @returns {import('react').JSX.Element}
 */
export function NavItem({ kind, id, label, count, color }) {
  const { view, navigate } = useAppState();
  const current = view.kind === kind && (view.id || '') === (id || '');
  return (
    <button
      type="button"
      className="nav-item"
      aria-current={current ? 'page' : undefined}
      onClick={() => navigate(id ? { kind, id } : { kind })}
    >
      <span className="label">
        {color && <span className="dot" style={{ background: color }} />}
        <span className="label-text">{label}</span>
      </span>
      {count != null && <span className="count">{count}</span>}
    </button>
  );
}

/**
 * 프로젝트·태그 묶음. "+"로 새로 만든다.
 * @param {{ title: string, kind: 'project' | 'tag', items: any[], counts: Record<string, number>, loading: boolean, create: (name: string) => Promise<any> }} props
 * @returns {import('react').JSX.Element}
 */
function CategoryGroup({ title, kind, items, counts, loading, create }) {
  const { navigate, dataChanged, notify } = useAppState();
  const [adding, setAdding] = useState(false);
  return (
    <div className="nav-group" aria-busy={loading}>
      <h2>
        {title}
        <button
          type="button"
          className="icon-button"
          aria-label={`${title} 추가`}
          onClick={() => setAdding(true)}
        >
          +
        </button>
      </h2>
      {adding && (
        <NameForm
          label={`새 ${title} 이름`}
          submitLabel="만들기"
          onCancel={() => setAdding(false)}
          onSubmit={async (name) => {
            const item = await create(name);
            setAdding(false);
            dataChanged();
            notify(`${title} "${item.name}"을(를) 만들었습니다.`);
            navigate({ kind, id: item.id });
          }}
        />
      )}
      {loading && (
        <div data-testid="skeleton" aria-hidden="true" className="nav-skeleton">
          <Skeleton width="70%" />
          <Skeleton width="55%" />
        </div>
      )}
      {!loading &&
        items.map((item) => (
          <NavItem
            key={item.id}
            kind={kind}
            id={item.id}
            label={kind === 'tag' ? `#${item.name}` : item.name}
            color={item.color || undefined}
            count={counts[item.id] ?? 0}
          />
        ))}
      {!loading && !items.length && !adding && <p className="nav-empty">아직 없습니다.</p>}
    </div>
  );
}

/**
 * @returns {import('react').JSX.Element}
 */
export default function Sidebar() {
  const { dataVersion } = useAppState();
  const today = useToday();
  const { data: counts } = useLoadedData(
    () => window.api.tasks.counts(today),
    [today, dataVersion],
  );
  const { projects, tags, showSkeleton } = useCategories();

  return (
    <nav className="sidebar" aria-label="메뉴">
      <div className="brand">My-Schedule</div>
      <div className="nav-group">
        <NavItem
          kind="today"
          label="오늘"
          count={counts?.overdue ? `밀림 ${counts.overdue}` : null}
        />
        <NavItem kind="all" label="전체 업무" count={counts?.open} />
      </div>
      <CategoryGroup
        title="프로젝트"
        kind="project"
        items={projects}
        counts={counts?.byProject || {}}
        loading={showSkeleton}
        create={(name) => window.api.projects.create({ name })}
      />
      <CategoryGroup
        title="태그"
        kind="tag"
        items={tags}
        counts={counts?.byTag || {}}
        loading={showSkeleton}
        create={(name) => window.api.tags.create({ name })}
      />
      <div className="nav-group">
        <NavItem kind="trash" label="휴지통" count={counts?.trash} />
        <NavItem kind="settings" label="설정" />
      </div>
    </nav>
  );
}
