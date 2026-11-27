// 설정 화면. 단계 6에서 백업·복원·자동 백업이 더해진다.
import { Skeleton } from '../components/skeleton/Skeleton.jsx';
import ErrorNotice from '../components/ErrorNotice.jsx';
import { useLoadedData } from '../hooks/useLoadedData.js';

/**
 * @returns {import('react').JSX.Element}
 */
export default function SettingsPage() {
  const { data, error, showSkeleton, reload } = useLoadedData(() => window.api.app.getInfo(), []);

  let body = null;
  if (showSkeleton) {
    body = (
      <dl className="info-list" data-testid="skeleton" aria-hidden="true">
        <dt>앱 버전</dt>
        <dd>
          <Skeleton width="80px" />
        </dd>
        <dt>데이터 위치</dt>
        <dd>
          <Skeleton width="320px" />
        </dd>
      </dl>
    );
  } else if (error) {
    body = <ErrorNotice error={error} onRetry={reload} />;
  } else if (data) {
    body = (
      <dl className="info-list">
        <dt>앱 버전</dt>
        <dd data-testid="app-version">{data.version}</dd>
        <dt>데이터 위치</dt>
        <dd data-testid="data-dir">{data.dataDir}</dd>
      </dl>
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>설정</h1>
      </div>
      <section className="settings" aria-busy={showSkeleton}>
        {body}
      </section>
    </>
  );
}
