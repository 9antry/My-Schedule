// 화면 아래 알림 묶음. 여러 개가 쌓이고(최대 개수는 앱 상태가 정한다), 하나마다 5초 뒤 닫힌다.
// 마우스가 올라가 있거나 포커스가 안에 있으면 시간이 멈춘다(되돌리기를 누를 시간을 보장).
// 실패 알림은 role=alert 영역(낭독기가 바로 읽음), 나머지는 role=status 영역(늘 있어야 새 알림을 읽는다).
// 닫기 버튼 이름은 "알림 숨기기"(화면의 다른 "닫기" 버튼과 헷갈리지 않게).
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/** 알림 하나가 떠 있는 시간(ms) */
export const TOAST_DURATION = 5000;

/**
 * @typedef {{ id: number, message: string, kind: 'info' | 'error', action?: { label: string, run: () => void } }} ToastItem
 */

/**
 * 알림 한 줄. 멈춰 있지 않은 동안만 남은 시간을 잰다.
 * @param {{ item: ToastItem, paused: boolean, onClose: (id: number) => void, onButton: (id: number) => void }} props
 */
function ToastRow({ item, paused, onClose, onButton }) {
  const left = useRef(TOAST_DURATION);
  useEffect(() => {
    if (paused) return undefined;
    const start = Date.now();
    const timer = setTimeout(() => onClose(item.id), left.current);
    return () => {
      clearTimeout(timer);
      left.current -= Date.now() - start;
    };
  }, [paused, item.id, onClose]);

  return (
    <div className={`ui-toast${item.kind === 'error' ? ' error' : ''}`}>
      <span>{item.message}</span>
      {item.action && (
        <button
          type="button"
          className="ui-toast-action"
          onClick={() => {
            item.action.run();
            onButton(item.id);
          }}
        >
          {item.action.label}
        </button>
      )}
      <button
        type="button"
        className="ui-toast-close"
        aria-label="알림 숨기기"
        title="알림 숨기기"
        onClick={() => onButton(item.id)}
      >
        <X size={14} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * @param {{ items: ToastItem[], onClose: (id: number) => void }} props
 * @returns {import('react').JSX.Element}
 */
export default function Toast({ items, onClose }) {
  const ref = useRef(/** @type {HTMLDivElement | null} */ (null));
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);

  // 알림이 모두 닫히면 마우스·포커스 상태를 지운다(사라진 요소에서는 mouseleave·blur가 오지 않는다)
  if (!items.length && (hover || focused)) {
    setHover(false);
    setFocused(false);
  }

  const paused = hover || focused;
  const errors = items.filter((t) => t.kind === 'error');
  // 버튼(닫기·되돌리기)으로 닫으면 그 버튼이 포커스를 가진 채 사라지므로 포커스 상태를 푼다
  const closeByButton = (id) => {
    setFocused(false);
    onClose(id);
  };
  const row = (item) => (
    <ToastRow
      key={item.id}
      item={item}
      paused={paused}
      onClose={onClose}
      onButton={closeByButton}
    />
  );
  return (
    <div
      ref={ref}
      className="ui-toasts"
      data-paused={paused || undefined}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(/** @type {Node} */ (e.relatedTarget))) setFocused(false);
      }}
    >
      {/* role=alert는 새로 생겨도 낭독기가 바로 읽으므로, 실패 알림이 있을 때만 둔다(빈 alert가 남지 않게) */}
      {errors.length > 0 && (
        <div className="ui-toast-region" role="alert">
          {errors.map(row)}
        </div>
      )}
      <div className="ui-toast-region" role="status">
        {items.filter((t) => t.kind !== 'error').map(row)}
      </div>
    </div>
  );
}
