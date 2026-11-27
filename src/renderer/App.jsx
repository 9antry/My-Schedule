// 최상위 화면: 사이드바 + 본문 + 알림.
import Sidebar from './components/Sidebar.jsx';
import Toast from './components/Toast.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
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
      page = <h1>휴지통</h1>;
      break;
    case 'all':
      page = <h1>전체 업무</h1>;
      break;
    default:
      page = <h1>오늘</h1>;
  }
  return (
    <main className="content" key={`${view.kind}:${view.id || ''}`}>
      {page}
    </main>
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
        <div className="main">
          <Content />
        </div>
      </div>
      <Toast />
    </AppStateProvider>
  );
}
