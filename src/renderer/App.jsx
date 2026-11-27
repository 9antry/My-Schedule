// 최상위 화면: 사이드바 + 본문 + 상세 패널 + 알림.
import Sidebar from './components/Sidebar.jsx';
import TaskDetail from './components/TaskDetail.jsx';
import Toast from './components/Toast.jsx';
import CategoryPage from './pages/CategoryPage.jsx';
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
    case 'settings':
      page = <SettingsPage />;
      break;
    case 'trash':
      page = <TrashPage />;
      break;
    case 'all':
      page = <TaskListPage title="전체 업무" />;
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
 * 앱 최상위 컴포넌트.
 * @returns {import('react').JSX.Element}
 */
export default function App() {
  return (
    <AppStateProvider>
      <div className="app">
        <Sidebar />
        <Main />
      </div>
      <Toast />
    </AppStateProvider>
  );
}
