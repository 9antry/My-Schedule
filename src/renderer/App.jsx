// 최상위 화면: 사이드바 + 본문 + 상세 패널 + 알림.
import { useEffect } from 'react';
import Sidebar from './components/Sidebar.jsx';
import TaskDetail from './components/TaskDetail.jsx';
import Toast from './components/ui/Toast.jsx';
import CategoryPage from './pages/CategoryPage.jsx';
import MainPage from './pages/MainPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import TaskListPage from './pages/TaskListPage.jsx';
import TodayPage from './pages/TodayPage.jsx';
import TrashPage from './pages/TrashPage.jsx';
import { AppStateProvider, useAppState } from './state/AppState.jsx';

/**
 * 지금 화면에 맞는 본문을 고른다.
 * @returns {import('react').JSX.Element}
 */
function Content() {
  const { view } = useAppState();
  let page;
  switch (view.kind) {
    case 'main':
      page = <MainPage />;
      break;
    case 'settings':
      page = <SettingsPage />;
      break;
    case 'trash':
      page = <TrashPage />;
      break;
    case 'all':
      page = <TaskListPage title="전체 일정" />;
      break;
    case 'project':
    case 'tag':
      page = <CategoryPage kind={view.kind} id={view.id} />;
      break;
    default:
      page = <TodayPage />;
  }
  return (
    <main className="content" key={`${view.kind}:${view.id || ''}`}>
      {page}
    </main>
  );
}

/**
 * 본문과 상세 패널 배치.
 * @returns {import('react').JSX.Element}
 */
function Main() {
  const { selectedTaskId } = useAppState();
  return (
    <div className={`main${selectedTaskId ? ' with-detail' : ''}`}>
      <Content />
      {selectedTaskId && <TaskDetail key={selectedTaskId} />}
    </div>
  );
}

/**
 * 앱을 켤 때 자동 백업이 실패했으면 알림을 띄운다(앱 사용은 막지 않는다).
 * @returns {null}
 */
function AutoBackupNotice() {
  const { notify } = useAppState();
  useEffect(() => {
    window.api.backup.autoStatus().then(
      (status) => {
        if (status.lastError) {
          notify('자동 백업을 만들지 못했습니다. 설정 화면에서 확인해 주세요.', { kind: 'error' });
        }
      },
      () => {},
    );
  }, [notify]);
  return null;
}

/**
 * 알림을 누르면 그 일정(반복이면 그 회차)을 상세로 연다(v0.2 3단계).
 * 지난 알림 요약을 누르면 "오늘" 화면의 지난 알림 목록으로 간다.
 * @returns {null}
 */
function ReminderOpener() {
  const { selectTask, navigate, dataChanged } = useAppState();
  useEffect(() => {
    // 알림 줄(alert)도 넘겨 상세 맨 위에 "10분 뒤 다시"를 보인다(8단계)
    const offOpen = window.api.reminders.onOpen(({ taskId, occurrence, alert }) =>
      selectTask(taskId, { ...(occurrence ? { occurrence } : {}), ...(alert ? { alert } : {}) }),
    );
    // 지난 알림 요약을 누르면 "오늘" 화면의 지난 알림 목록을 연다(7단계)
    const offMissed = window.api.reminders.onMissed(() => navigate({ kind: 'today' }));
    // 켜 둔 동안 지난 알림이 늘면(절전에서 깨어남 등) 목록·건수를 다시 읽는다
    const offChanged = window.api.reminders.onChanged(() => dataChanged());
    return () => {
      offOpen();
      offMissed();
      offChanged();
    };
  }, [selectTask, navigate, dataChanged]);
  return null;
}

/**
 * 사이드바(접힘 상태)와 본문 배치.
 * @returns {import('react').JSX.Element}
 */
function Shell() {
  const { sidebarCollapsed, sidebarOverlay } = useAppState();
  return (
    <div
      className={`app${sidebarCollapsed ? ' sidebar-collapsed' : ''}${sidebarOverlay ? ' sidebar-overlay' : ''}`}
    >
      <Sidebar />
      <Main />
    </div>
  );
}

/**
 * 앱 상태의 알림을 공용 Toast로 그린다.
 * @returns {import('react').JSX.Element}
 */
function AppToasts() {
  const { toasts, closeToast } = useAppState();
  return <Toast items={toasts} onClose={closeToast} />;
}

/**
 * 앱 최상위 컴포넌트.
 * @returns {import('react').JSX.Element}
 */
export default function App() {
  return (
    <AppStateProvider>
      <Shell />
      <AppToasts />
      <AutoBackupNotice />
      <ReminderOpener />
    </AppStateProvider>
  );
}
