// 왼쪽 메뉴. 단계 3·4에서 건수와 프로젝트·태그 목록이 더해진다.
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
  return (
    <nav className="sidebar" aria-label="메뉴">
      <div className="brand">My-Schedule</div>
      <div className="nav-group">
        <NavItem kind="today" label="오늘" />
        <NavItem kind="all" label="전체 업무" />
      </div>
      <div className="nav-group">
        <NavItem kind="trash" label="휴지통" />
        <NavItem kind="settings" label="설정" />
      </div>
    </nav>
  );
}
