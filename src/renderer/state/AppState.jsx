// 앱 전체 상태: 지금 보는 화면, 데이터 변경 알림(다시 불러오기), 알림 메시지.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

/**
 * @typedef {{ kind: 'main' | 'today' | 'all' | 'project' | 'tag' | 'trash' | 'settings', id?: string }} View
 * @typedef {import('../components/ui/Toast.jsx').ToastItem} ToastItem
 * @typedef {{ kind?: 'info' | 'error', undo?: () => void }} NotifyOptions
 * @typedef {{
 *   occurrence?: { recurrenceId: string, startAt: string, endAt: string, overrideId?: string | null },
 *   preset?: { startAt?: string, endAt?: string, allDay?: boolean, dueDate?: string },
 * }} Selection 상세를 연 맥락. occurrence: 반복 회차로 엶(selectedTaskId는 원본 id). preset: 새 일정에 미리 넣을 값
 */

const AppStateContext = createContext(null);

/** 이 너비보다 좁으면 사이드바를 자동으로 접는다(styles.css의 899px 구간과 같은 값). */
const NARROW_QUERY = '(max-width: 899px)';

/** 한 번에 떠 있는 알림 수. 넘치면 오래된 것부터 닫는다. */
const TOAST_MAX = 3;

/**
 * 앱 상태 제공자.
 * @param {{ children: import('react').ReactNode }} props
 * @returns {import('react').JSX.Element}
 */
export function AppStateProvider({ children }) {
  const [view, setView] = useState(/** @type {View} */ ({ kind: 'today' }));
  // 저장·삭제가 일어날 때마다 올려서 목록·건수를 다시 불러오게 한다.
  const [dataVersion, setDataVersion] = useState(0);
  const [toasts, setToasts] = useState(/** @type {ToastItem[]} */ ([]));
  const toastSeq = useRef(0);
  // 상세 패널에 연 일정 id. 'new'면 새 일정 만들기.
  const [selectedTaskId, setSelectedTaskId] = useState(/** @type {string | null} */ (null));
  // 상세를 연 맥락(D15): 반복 회차로 열었으면 그 회차, 새 일정이면 미리 넣을 값(예: 캘린더에서 고른 시각)
  const [selection, setSelection] = useState(/** @type {Selection | null} */ (null));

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
    setSelection(null);
    setOverlayOpen(false);
  }, []);
  const selectTask = useCallback((id, extra = null) => {
    setSelectedTaskId(id);
    setSelection(id ? extra : null);
  }, []);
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
  /**
   * 알림을 쌓는다. 두 번째 값이 함수면 되돌리기(예전 쓰임 그대로), 객체면 { kind, undo }.
   * 실패 알림은 kind: 'error'(낭독기가 바로 읽는 alert 영역).
   * @param {string} message
   * @param {(() => void) | NotifyOptions} [options]
   */
  const notify = useCallback((message, options) => {
    const { kind = 'info', undo } =
      typeof options === 'function' ? { undo: options } : options || {};
    toastSeq.current += 1;
    const item = {
      id: toastSeq.current,
      message,
      kind,
      action: undo ? { label: '되돌리기', run: undo } : undefined,
    };
    setToasts((list) => [...list, item].slice(-TOAST_MAX));
  }, []);
  const closeToast = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const value = useMemo(
    () => ({
      view,
      navigate,
      dataVersion,
      dataChanged,
      toasts,
      notify,
      closeToast,
      selectedTaskId,
      selection,
      selectTask,
      sidebarCollapsed,
      sidebarOverlay,
      toggleSidebar,
      narrow,
    }),
    [
      view,
      navigate,
      dataVersion,
      dataChanged,
      toasts,
      notify,
      closeToast,
      selectedTaskId,
      selection,
      selectTask,
      sidebarCollapsed,
      sidebarOverlay,
      toggleSidebar,
      narrow,
    ],
  );
  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

/**
 * 앱 상태를 쓴다.
 * @returns {{ view: View, navigate: (v: View) => void, dataVersion: number, dataChanged: () => void, toasts: ToastItem[], notify: (message: string, options?: (() => void) | NotifyOptions) => void, closeToast: (id: number) => void, selectedTaskId: string | null, selection: Selection | null, selectTask: (id: string | null, extra?: Selection | null) => void, sidebarCollapsed: boolean, sidebarOverlay: boolean, toggleSidebar: () => void, narrow: boolean }}
 */
export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('AppStateProvider 안에서만 쓸 수 있습니다.');
  return ctx;
}
