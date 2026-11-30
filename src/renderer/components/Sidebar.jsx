// 왼쪽 메뉴. 건수와 프로젝트·섹션·태그 목록은 데이터가 바뀔 때마다 다시 불러온다.
// 검토 수정 2: 접기(다시 켜도 유지), 프로젝트 섹션(폴더), 프로젝트를 끌어서 순서 바꾸기·섹션에 넣기.
// 끌기의 키보드 대안: 프로젝트에 포커스하고 Alt+↑·↓로 한 칸씩 옮긴다(섹션 넣고 빼기 포함). 결과는 aria-live로 알린다.
// 하단 고정(prototypes/v01-sidebar-footer/): 위 브랜드 줄과 아래 휴지통·설정은 고정, 가운데만 스크롤한다.
// 가운데가 넘치면 아래 묶음 위에 구분선(data-scrollable), 아래로 더 있으면 그림자(data-more-below)를 보인다.
import {
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  ListTodo,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useCategories } from '../hooks/useCategories.js';
import { useLoadedData } from '../hooks/useLoadedData.js';
import { useToday } from '../hooks/useToday.js';
import { useAppState } from '../state/AppState.jsx';
import ConfirmDialog from './ui/ConfirmDialog.jsx';
import NameForm from './NameForm.jsx';
import { keyboardMoveTarget } from './sidebar-order.js';
import { Skeleton } from './skeleton/Skeleton.jsx';

/** 사이드바 아이콘 공통 크기·선 굵기(글자색을 따른다) */
const ICON = { size: 16, strokeWidth: 1.5, 'aria-hidden': true };

/**
 * 메뉴 한 줄. 접힌 사이드바에서는 아이콘이나 색 점만 보이고, 이름은 aria-label·title로 남는다.
 * @param {{ kind: string, id?: string, label: string, count?: string | number | null, color?: string, icon?: import('react').ComponentType<any>, dragProps?: object, className?: string }} props
 * @returns {import('react').JSX.Element}
 */
export function NavItem({ kind, id, label, count, color, icon: Icon, dragProps, className = '' }) {
  const { view, navigate, sidebarCollapsed } = useAppState();
  const current = view.kind === kind && (view.id || '') === (id || '');
  return (
    <button
      type="button"
      className={`nav-item ${className}`}
      aria-current={current ? 'page' : undefined}
      aria-label={sidebarCollapsed ? label : undefined}
      title={sidebarCollapsed ? label : undefined}
      onClick={() => navigate(id ? { kind, id } : { kind })}
      {...dragProps}
    >
      <span className="label">
        {Icon && (
          <span className="nav-icon">
            <Icon {...ICON} />
          </span>
        )}
        {color && <span className="dot" style={{ background: color }} />}
        <span className="label-text">{label}</span>
      </span>
      {count != null && <span className="count">{count}</span>}
    </button>
  );
}

/**
 * 태그 묶음. "+"로 새로 만든다.
 * @param {{ items: any[], counts: Record<string, number>, loading: boolean }} props
 * @returns {import('react').JSX.Element}
 */
function TagGroup({ items, counts, loading }) {
  const { navigate, dataChanged, notify } = useAppState();
  const [adding, setAdding] = useState(false);
  return (
    <div className="nav-group tag-group" aria-busy={loading}>
      <h2>
        태그
        <button
          type="button"
          className="icon-button"
          aria-label="태그 추가"
          title="태그 추가"
          onClick={() => setAdding(true)}
        >
          <Plus {...ICON} />
        </button>
      </h2>
      {adding && (
        <NameForm
          label="새 태그 이름"
          placeholder="태그 이름"
          submitLabel="만들기"
          onCancel={() => setAdding(false)}
          onSubmit={async (name) => {
            const item = await window.api.tags.create({ name });
            setAdding(false);
            dataChanged();
            notify(`태그 "${item.name}"을(를) 만들었습니다.`);
            navigate({ kind: 'tag', id: item.id });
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
            kind="tag"
            id={item.id}
            label={`#${item.name}`}
            count={counts[item.id] ?? 0}
          />
        ))}
      {!loading && !items.length && !adding && <p className="nav-empty">아직 없습니다.</p>}
    </div>
  );
}

/**
 * 프로젝트 묶음: 섹션(폴더)과 섹션 없는 프로젝트. 프로젝트를 끌어 옮긴다.
 * @param {{ projects: any[], sections: any[], counts: Record<string, number>, loading: boolean }} props
 * @returns {import('react').JSX.Element}
 */
function ProjectGroup({ projects, sections, counts, loading }) {
  const { navigate, dataChanged, notify } = useAppState();
  const [adding, setAdding] = useState(/** @type {'project' | 'section' | null} */ (null));
  const [renaming, setRenaming] = useState(/** @type {string | null} */ (null));
  const [removing, setRemoving] = useState(/** @type {any} */ (null));
  const [folded, setFolded] = useState(() => new Set());
  // 끌고 있는 프로젝트 id와, 지금 놓으려는 곳(프로젝트 앞 또는 섹션 안)
  const [dragId, setDragId] = useState(/** @type {string | null} */ (null));
  const [dropAt, setDropAt] = useState(/** @type {string | null} */ (null));
  // 키보드로 방금 옮긴 프로젝트(옅은 파랑 표시), 낭독기에 알릴 문장, 다시 그린 뒤 포커스할 프로젝트
  const [movedId, setMovedId] = useState(/** @type {string | null} */ (null));
  const [live, setLive] = useState('');
  const refocus = useRef(/** @type {string | null} */ (null));
  const groupRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  const hintId = useId();

  /** @returns {Promise<boolean>} 옮겼으면 true */
  const move = async (id, target) => {
    try {
      await window.api.projects.move(id, target);
      dataChanged();
      return true;
    } catch (err) {
      notify(`프로젝트를 옮기지 못했습니다. ${err.message}`, { kind: 'error' });
      return false;
    }
  };

  // 옮긴 뒤 목록이 다시 그려지면(다른 섹션으로 가면 버튼이 새로 생긴다) 그 프로젝트로 포커스를 돌려준다
  useEffect(() => {
    if (!refocus.current) return;
    const el = groupRef.current?.querySelector(`[data-project-id="${refocus.current}"]`);
    if (el instanceof HTMLElement) {
      el.focus();
      refocus.current = null;
    }
  }, [projects]);

  /**
   * Alt+↑·↓: 한 칸 옮기기
   * @param {import('react').KeyboardEvent} e
   * @param {any} p
   */
  const onProjectKey = async (e, p) => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const up = e.key === 'ArrowUp';
    const target = keyboardMoveTarget(projects, sections, p.id, up ? -1 : 1);
    if (!target) {
      setLive(`"${p.name}"은(는) 이미 맨 ${up ? '위' : '아래'}입니다.`);
      return;
    }
    if (target.sectionId && folded.has(target.sectionId)) {
      setFolded((prev) => {
        const next = new Set(prev);
        next.delete(target.sectionId);
        return next;
      });
    }
    refocus.current = p.id;
    setMovedId(p.id);
    const ok = await move(p.id, { sectionId: target.sectionId, beforeId: target.beforeId });
    if (ok) {
      setLive(`"${p.name}"을(를) ${target.containerName}의 ${target.index + 1}번째로 옮겼습니다.`);
    } else refocus.current = null;
  };

  /**
   * 놓을 곳 하나의 끌기 이벤트.
   * @param {string} key 표시용 키
   * @param {{ sectionId: string | null, beforeId?: string }} target
   */
  const dropProps = (key, target) => ({
    onDragOver: (e) => {
      if (!dragId) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      if (dropAt !== key) setDropAt(key);
    },
    onDragLeave: () => setDropAt((k) => (k === key ? null : k)),
    onDrop: (e) => {
      e.preventDefault();
      e.stopPropagation();
      const id = dragId;
      setDragId(null);
      setDropAt(null);
      if (id && id !== target.beforeId) move(id, { beforeId: null, ...target });
    },
  });

  /** 프로젝트 한 줄(끌 수 있고, 다른 프로젝트를 그 앞에 놓을 수 있다) */
  const projectItem = (p) => (
    <NavItem
      key={p.id}
      kind="project"
      id={p.id}
      label={p.name}
      color={p.color || undefined}
      count={counts[p.id] ?? 0}
      className={`project-item${dropAt === `before:${p.id}` ? ' drop-before' : ''}${movedId === p.id ? ' kb-moved' : ''}`}
      dragProps={{
        draggable: true,
        'data-project-id': p.id,
        'aria-describedby': hintId,
        onKeyDown: (e) => onProjectKey(e, p),
        // 다른 곳으로 포커스를 옮기면 표시를 지운다(옮기느라 버튼이 새로 생길 때는 relatedTarget이 없다)
        onBlur: (e) => {
          if (e.relatedTarget) setMovedId((m) => (m === p.id ? null : m));
        },
        onDragStart: (e) => {
          setDragId(p.id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', p.id);
        },
        onDragEnd: () => {
          setDragId(null);
          setDropAt(null);
        },
        ...dropProps(`before:${p.id}`, { sectionId: p.sectionId ?? null, beforeId: p.id }),
      }}
    />
  );

  const loose = projects.filter((p) => !p.sectionId);

  return (
    <div className="nav-group" aria-busy={loading} ref={groupRef}>
      <h2>
        <span className="grow">프로젝트</span>
        <button
          type="button"
          className="icon-button"
          aria-label="프로젝트 섹션 추가"
          title="섹션 추가"
          onClick={() => setAdding('section')}
        >
          <FolderPlus {...ICON} />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="프로젝트 추가"
          title="프로젝트 추가"
          onClick={() => setAdding('project')}
        >
          <Plus {...ICON} />
        </button>
      </h2>
      {adding === 'project' && (
        <NameForm
          label="새 프로젝트 이름"
          placeholder="프로젝트 이름"
          submitLabel="만들기"
          onCancel={() => setAdding(null)}
          onSubmit={async (name) => {
            const item = await window.api.projects.create({ name });
            setAdding(null);
            dataChanged();
            notify(`프로젝트 "${item.name}"을(를) 만들었습니다.`);
            navigate({ kind: 'project', id: item.id });
          }}
        />
      )}
      {adding === 'section' && (
        <NameForm
          label="새 섹션 이름"
          placeholder="섹션 이름"
          submitLabel="만들기"
          onCancel={() => setAdding(null)}
          onSubmit={async (name) => {
            const item = await window.api.sections.create({ name });
            setAdding(null);
            dataChanged();
            notify(`섹션 "${item.name}"을(를) 만들었습니다. 프로젝트를 끌어 넣으세요.`);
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
        sections.map((s) => {
          const inside = projects.filter((p) => p.sectionId === s.id);
          const isFolded = folded.has(s.id);
          return (
            <div key={s.id} className="nav-section" role="group" aria-label={`${s.name} 섹션`}>
              {renaming === s.id ? (
                <NameForm
                  label="섹션 이름"
                  placeholder="섹션 이름"
                  initial={s.name}
                  submitLabel="저장"
                  onCancel={() => setRenaming(null)}
                  onSubmit={async (name) => {
                    await window.api.sections.update(s.id, { name });
                    setRenaming(null);
                    dataChanged();
                  }}
                />
              ) : (
                <div
                  className={`section-head${dropAt === `into:${s.id}` ? ' drop-into' : ''}`}
                  data-section-id={s.id}
                  {...dropProps(`into:${s.id}`, { sectionId: s.id })}
                >
                  <button
                    type="button"
                    className="icon-button fold"
                    aria-expanded={!isFolded}
                    aria-label={`${s.name} 섹션 ${isFolded ? '펴기' : '접기'}`}
                    onClick={() =>
                      setFolded((prev) => {
                        const next = new Set(prev);
                        if (next.has(s.id)) next.delete(s.id);
                        else next.add(s.id);
                        return next;
                      })
                    }
                  >
                    {isFolded ? <ChevronRight {...ICON} /> : <ChevronDown {...ICON} />}
                  </button>
                  <span className="section-name">{s.name}</span>
                  <span className="section-tools">
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`${s.name} 섹션 이름 바꾸기`}
                      title="이름 바꾸기"
                      onClick={() => setRenaming(s.id)}
                    >
                      <Pencil {...ICON} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`${s.name} 섹션 지우기`}
                      title="섹션 지우기"
                      onClick={() => setRemoving(s)}
                    >
                      <X {...ICON} />
                    </button>
                  </span>
                </div>
              )}
              {!isFolded && (
                <div className="section-body">
                  {inside.map(projectItem)}
                  {!inside.length && <p className="nav-empty">프로젝트를 끌어 넣으세요.</p>}
                </div>
              )}
            </div>
          );
        })}
      {!loading && (
        <div
          className={`loose-projects${dropAt === 'into:loose' ? ' drop-into' : ''}`}
          data-testid="loose-projects"
          {...dropProps('into:loose', { sectionId: null })}
        >
          {sections.length > 0 && <p className="nav-hint">섹션 없음</p>}
          {loose.map(projectItem)}
        </div>
      )}
      {!loading && !projects.length && !sections.length && !adding && (
        <p className="nav-empty">아직 없습니다.</p>
      )}
      {/* 프로젝트에 키보드 포커스가 있을 때만 보이는 안내(낭독기는 항목 설명으로 읽는다) */}
      <p className="kb-hint" id={hintId}>
        Alt+↑·↓로 순서 바꾸기
      </p>
      <div className="visually-hidden" aria-live="polite">
        {live}
      </div>
      {removing && (
        <ConfirmDialog
          title={`"${removing.name}" 섹션을 지울까요?`}
          confirmLabel="섹션 지우기"
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            try {
              await window.api.sections.remove(removing.id);
              notify(
                `섹션 "${removing.name}"을(를) 지웠습니다. 프로젝트는 섹션 없음으로 옮겼습니다.`,
              );
              dataChanged();
            } catch (err) {
              notify(`섹션을 지우지 못했습니다. ${err.message}`, { kind: 'error' });
            }
            setRemoving(null);
          }}
        >
          <p>안의 프로젝트와 일정은 지우지 않고 &quot;섹션 없음&quot;으로 옮깁니다.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

/**
 * 스크롤 영역이 넘치는지, 아래로 더 남았는지 지켜본다(크기 변화·내용 변화·스크롤).
 * @param {import('react').RefObject<HTMLElement | null>} ref 스크롤 영역(첫 자식이 내용 묶음)
 * @returns {{ scrollable: boolean, moreBelow: boolean }}
 */
function useScrollEdge(ref) {
  const [edge, setEdge] = useState({ scrollable: false, moreBelow: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => {
      const scrollable = el.scrollHeight > el.clientHeight + 1;
      const moreBelow = scrollable && el.scrollTop + el.clientHeight < el.scrollHeight - 1;
      setEdge((old) =>
        old.scrollable === scrollable && old.moreBelow === moreBelow
          ? old
          : { scrollable, moreBelow },
      );
    };
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    el.addEventListener('scroll', update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', update);
    };
  }, [ref]);
  return edge;
}

/**
 * @returns {import('react').JSX.Element}
 */
export default function Sidebar() {
  const { dataVersion, sidebarCollapsed, toggleSidebar } = useAppState();
  const today = useToday();
  const { data: counts } = useLoadedData(
    () => window.api.tasks.counts(today),
    [today, dataVersion],
  );
  // 지난 알림 건수(v0.2 7단계). "오늘" 메뉴 옆에 먼저 보인다
  const { data: missed } = useLoadedData(() => window.api.reminders.missed(), [dataVersion]);
  const { projects, tags, sections, showSkeleton } = useCategories();
  const scrollRef = useRef(null);
  const { scrollable, moreBelow } = useScrollEdge(scrollRef);

  return (
    <nav
      className="sidebar"
      aria-label="메뉴"
      data-scrollable={scrollable || undefined}
      data-more-below={moreBelow || undefined}
    >
      <div className="brand-row">
        <span className="brand">My-Schedule</span>
        <button
          type="button"
          className="icon-button sidebar-toggle"
          aria-label={sidebarCollapsed ? '메뉴 펴기' : '메뉴 접기'}
          title={sidebarCollapsed ? '메뉴 펴기' : '메뉴 접기'}
          aria-expanded={!sidebarCollapsed}
          onClick={toggleSidebar}
        >
          {sidebarCollapsed ? <PanelLeftOpen {...ICON} /> : <PanelLeftClose {...ICON} />}
        </button>
      </div>
      <div className="sidebar-scroll" ref={scrollRef} data-testid="sidebar-scroll">
        <div className="sidebar-scroll-body">
          <div className="nav-group">
            <NavItem kind="main" label="메인" icon={CalendarDays} />
            <NavItem
              kind="today"
              label="오늘"
              icon={CalendarCheck}
              // 지난 알림, 밀린 할 일, 오늘 시간 일정 회차 수(Q8)를 함께 보인다
              count={
                [
                  missed?.length ? `지난 알림 ${missed.length}` : '',
                  counts?.overdue ? `밀림 ${counts.overdue}` : '',
                  counts?.todayEvents ? `일정 ${counts.todayEvents}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ') || null
              }
            />
            <NavItem kind="all" label="전체 일정" icon={ListTodo} count={counts?.open} />
          </div>
          <ProjectGroup
            projects={projects}
            sections={sections}
            counts={counts?.byProject || {}}
            loading={showSkeleton}
          />
          <TagGroup items={tags} counts={counts?.byTag || {}} loading={showSkeleton} />
        </div>
      </div>
      <div className="nav-group sidebar-foot" data-testid="sidebar-foot">
        <NavItem kind="trash" label="휴지통" icon={Trash2} count={counts?.trash} />
        <NavItem kind="settings" label="설정" icon={Settings} />
      </div>
    </nav>
  );
}
