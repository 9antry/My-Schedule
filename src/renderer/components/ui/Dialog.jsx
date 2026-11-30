// 공용 모달 창. 네이티브 <dialog>의 showModal()로 띄운다.
// 브라우저가 주는 것: top layer, 덮개(::backdrop), 뒤 화면 inert(마우스·Tab이 닿지 않음), Tab은 창 안에서만 돈다.
// 이 부품이 더하는 것: 이름·설명 연결(aria-labelledby·aria-describedby), 처음 포커스, Escape 처리, 닫으면 연 곳으로 포커스 돌려주기.
import { useEffect, useId, useRef } from 'react';

/**
 * @param {{
 *   title: import('react').ReactNode,
 *   description?: import('react').ReactNode,
 *   children?: import('react').ReactNode,
 *   actions?: import('react').ReactNode,
 *   role?: 'dialog' | 'alertdialog',
 *   tone?: 'danger',
 *   onCancel?: () => void,
 *   initialFocus?: { current: HTMLElement | null },
 * }} props
 * - title: 창 제목(창 이름이 된다)
 * - description: 낭독기가 창을 열 때 같이 읽는 설명
 * - children: 설명 밖의 내용(예: 파일 정보 표)
 * - actions: 아래 버튼 줄
 * - role: 되돌릴 수 없는 일을 묻는 창은 'alertdialog'
 * - tone: 'danger'면 위쪽을 도장색으로 그린다
 * - onCancel: Escape로 닫을 때 부른다. 없으면 Escape로 닫지 않는다(예: 되살리는 중)
 * - initialFocus: 처음 포커스할 요소. 없으면 창 안 첫 요소(없으면 창)
 * @returns {import('react').JSX.Element}
 */
export default function Dialog({
  title,
  description,
  children,
  actions,
  role = 'dialog',
  tone,
  onCancel,
  initialFocus,
}) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const descId = `${uid}-desc`;
  const ref = useRef(/** @type {HTMLDialogElement | null} */ (null));
  const cancelRef = useRef(onCancel);
  useEffect(() => {
    cancelRef.current = onCancel;
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const back = document.activeElement;
    if (!el.open) el.showModal();
    initialFocus?.current?.focus();
    return () => {
      if (el.open) el.close();
      if (back instanceof HTMLElement && back.isConnected) back.focus();
    };
    // 열 때 한 번만 띄운다(처음 포커스도 그때만)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Escape: 안쪽 부품(예: 날짜 고르기 팝업)이 먼저 처리했으면 두고, 아니면 창을 닫는다 */
  const onKeyDown = (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    // 브라우저 기본 닫기와 바깥(일정 상세 패널 등)의 Escape 처리를 막는다
    e.preventDefault();
    cancelRef.current?.();
  };

  return (
    <dialog
      ref={ref}
      className={`ui-dialog${tone ? ` ${tone}` : ''}`}
      role={role}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onKeyDown={onKeyDown}
      // 키 밖의 닫기 요청(cancel)도 부모가 정한 대로만 닫는다
      onCancel={(e) => {
        e.preventDefault();
        cancelRef.current?.();
      }}
    >
      <h3 id={titleId}>{title}</h3>
      {description && <div id={descId}>{description}</div>}
      {children}
      {actions && <div className="ui-dialog-buttons">{actions}</div>}
    </dialog>
  );
}
