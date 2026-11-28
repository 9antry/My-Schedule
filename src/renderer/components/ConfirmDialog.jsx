// 되돌릴 수 없는 일을 하기 전의 확인 창. 기본 포커스는 "취소", Esc로 닫고 Tab은 두 버튼 안에서만 돈다.
import { useEffect, useRef, useState } from 'react';

/**
 * @param {{ title: string, warning?: string, children?: import('react').ReactNode, confirmLabel: string, onCancel: () => void, onConfirm: () => Promise<void> | void }} props
 * @returns {import('react').JSX.Element}
 */
export default function ConfirmDialog({
  title,
  warning,
  children,
  confirmLabel,
  onCancel,
  onConfirm,
}) {
  const cancelRef = useRef(null);
  const confirmRef = useRef(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (busy) return;
      if (e.key === 'Escape') onCancel();
      if (e.key === 'Tab') {
        const [first, last] = [cancelRef.current, confirmRef.current];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  return (
    <div className="backdrop">
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
      >
        <h3 id="confirm-dialog-title">{title}</h3>
        <div id="confirm-dialog-desc">
          {warning && <p className="warn">{warning}</p>}
          {children}
        </div>
        <div className="buttons">
          <button
            type="button"
            className="ghost"
            ref={cancelRef}
            onClick={onCancel}
            disabled={busy}
          >
            취소
          </button>
          <button
            type="button"
            className="danger-button"
            ref={confirmRef}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
