// 불러오기 실패 안내. 스켈레톤 대신 이 안내를 보여 준다.

/**
 * @param {{ error: Error, onRetry?: () => void }} props
 * @returns {import('react').JSX.Element}
 */
export default function ErrorNotice({ error, onRetry }) {
  return (
    <div className="error-notice" role="alert">
      <p>데이터를 불러오지 못했습니다. {error.message}</p>
      {onRetry && (
        <button type="button" className="ghost" onClick={onRetry}>
          다시 불러오기
        </button>
      )}
    </div>
  );
}
