// 왼쪽 메뉴. 건수는 데이터가 바뀔 때마다 다시 불러온다.
import { useLoadedData } from '../hooks/useLoadedData.js';
import { useToday } from '../hooks/useToday.js';
import { useAppState } from '../state/AppState.jsx';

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
        {label}
      </span>
      {count != null && <span className="count">{count}</span>}
    </button>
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
      <div className="nav-group">
        <NavItem kind="trash" label="휴지통" count={counts?.trash} />
        <NavItem kind="settings" label="설정" />
      </div>
    </nav>
  );
}
