// 최상위 화면. 단계 0에서는 앱 정보만 보여 준다(화면 틀은 단계 2).
import { useEffect, useState } from 'react';

/**
 * 앱 최상위 컴포넌트.
 * @returns {import('react').JSX.Element}
 */
export default function App() {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    window.api.app
      .getInfo()
      .then(setInfo)
      .catch((err) => setError(String(err)));
  }, []);

  return (
    <main className="app">
      <h1>My-Schedule</h1>
      {info && <p data-testid="app-version">버전 {info.version}</p>}
      {error && <p role="alert">앱 정보를 불러오지 못했습니다: {error}</p>}
    </main>
  );
}
