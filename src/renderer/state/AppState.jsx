// 앱 전체 상태: 지금 보는 화면, 데이터 변경 알림(다시 불러오기), 알림 메시지.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/**
 * @typedef {{ kind: 'main' | 'today' | 'all' | 'project' | 'tag' | 'trash' | 'settings', id?: string }} View
 * @typedef {{ id: number, message: string, undo?: () => void } | null} Toast
 */

const AppStateContext = createContext(null);

/** 이 너비보다 좁으면 사이드바를 자동으로 접는다(styles.css의 899px 구간과 같은 값). */
const NARROW_QUERY = '(max-width: 899px)';

/**
 * 앱 상태 제공자.
 * @param {{ children: import('react').ReactNode }} props
 * @returns {import('react').JSX.Element}
 */
export function AppStateProvider({ children }) {
  const [view, setView] = useState(/** @type {View} */ ({ kind: 'today' }));
  // 저장·삭제가 일어날 때마다 올려서 목록·건수를 다시 불러오게 한다.
  const [dataVersion, setDataVersion] = useState(0);
  const [toast, setToast] = useState(/** @type {Toast} */ (null));
  // 상세 패널에 연 업무 id. 'new'면 새 업무 만들기.
  const [selectedTaskId, setSelectedTaskId] = useState(/** @type {string | null} */ (null));

  // 창이 좁으면(900px 미만) 사이드바를 자동으로 접고, 펴면 본문 위에 겹쳐 띄운다(검토 수정 1-2).
  // 자동 접힘은 저장된 접기 상태를 바꾸지 않는다.
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW_QUERY).matches);
  const [overlayOpen, setOverlayOpen] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(NARROW_QUERY);
    const onChange = () => {
      setNarrow(mq.matches);
      setOverlayOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const navigate = useCallback((next) => {
    setView(next);
    setSelectedTaskId(null);
    setOverlayOpen(false);
  }, []);
  const selectTask = useCallback((id) => setSelectedTaskId(id), []);
  // 사이드바 접기(검토 수정 2). 다시 켜도 유지되도록 메인의 앱 설정에 저장한다.
  const [savedCollapsed, setSidebarCollapsed] = useState(false);
  useEffect(() => {
    window.api.ui.getPrefs().then(
      (prefs) => setSidebarCollapsed(prefs.sidebarCollapsed),
      () => {},
    );
  }, []);
  const toggleSidebar = useCallback(() => {
    if (narrow) {
      setOverlayOpen((open) => !open);
      return;
    }
    setSidebarCollapsed((prev) => {
      const next = !prev;
      window.api.ui.setPref('sidebarCollapsed', next).catch(() => {});
      return next;
    });
  }, [narrow]);
  const sidebarCollapsed = narrow ? !overlayOpen : savedCollapsed;
  const sidebarOverlay = narrow && overlayOpen;
  const dataChanged = useCallback(() => setDataVersion((v) => v + 1), []);
  const notify = useCallback((message, undo) => setToast({ id: Date.now(), message, undo }), []);
  const closeToast = useCallback(() => setToast(null), []);

  const value = useMemo(
    () => ({
      view,
      navigate,
      dataVersion,
      dataChanged,
      toast,
      notify,
      closeToast,
      selectedTaskId,
      selectTask,
      sidebarCollapsed,
      sidebarOverlay,
      toggleSidebar,
    }),
    [
      view,
      navigate,
      dataVersion,
      dataChanged,
      toast,
      notify,
      closeToast,
      selectedTaskId,
      selectTask,
      sidebarCollapsed,
      sidebarOverlay,
      toggleSidebar,
    ],
  );
  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

/**
 * 앱 상태를 쓴다.
 * @returns {{ view: View, navigate: (v: View) => void, dataVersion: number, dataChanged: () => void, toast: Toast, notify: (message: string, undo?: () => void) => void, closeToast: () => void, selectedTaskId: string | null, selectTask: (id: string | null) => void, sidebarCollapsed: boolean, sidebarOverlay: boolean, toggleSidebar: () => void }}
 */
export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('AppStateProvider 안에서만 쓸 수 있습니다.');
  return ctx;
}
