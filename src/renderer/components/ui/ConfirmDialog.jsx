// 되돌릴 수 없는 일을 하기 전의 확인 창(공용 Dialog 위). 기본 포커스는 "취소", Escape로 닫는다.
// 확인 동작이 끝날 때까지 두 버튼을 막고 Escape로도 닫지 않는다.
import { useRef, useState } from 'react';
import Dialog from './Dialog.jsx';

/**
 * @param {{
 *   title: string,
 *   warning?: string,
 *   children?: import('react').ReactNode,
 *   details?: import('react').ReactNode,
 *   confirmLabel: string,
 *   onCancel: () => void,
 *   onConfirm: () => Promise<void> | void,
 * }} props
 * - warning: 도장색으로 강조하는 경고 한 줄
 * - children: 설명(창을 열 때 낭독기가 같이 읽는다)
 * - details: 설명 밖의 내용(예: 고른 파일 정보 표)
 * @returns {import('react').JSX.Element}
 */
export default function ConfirmDialog({
  title,
  warning,
  children,
  details,
  confirmLabel,
  onCancel,
  onConfirm,
}) {
  const cancelRef = useRef(null);
  const [busy, setBusy] = useState(false);

  return (
    <Dialog
      role="alertdialog"
      tone="danger"
      title={title}
      initialFocus={cancelRef}
      onCancel={busy ? undefined : onCancel}
      description={
        warning || children ? (
          <>
            {warning && <p className="warn">{warning}</p>}
            {children}
          </>
        ) : undefined
      }
      actions={
        <>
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
        </>
      }
    >
      {details}
    </Dialog>
  );
}
