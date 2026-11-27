// 화면 아래 알림. 5초 뒤 사라지고, 되돌리기를 줄 수 있다.
import { useEffect } from 'react';
import { useAppState } from '../state/AppState.jsx';

/**
 * @returns {import('react').JSX.Element | null}
 */
export default function Toast() {
  const { toast, closeToast } = useAppState();

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(closeToast, 5000);
    return () => clearTimeout(timer);
  }, [toast, closeToast]);

  if (!toast) return null;
  return (
    <div className="toast" role="status">
      <span>{toast.message}</span>
      {toast.undo && (
        <button
          type="button"
          onClick={() => {
            toast.undo();
            closeToast();
          }}
        >
          되돌리기
        </button>
      )}
    </div>
  );
}
