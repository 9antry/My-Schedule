// 공용 팝업 틀. popover(top layer)로 띄워 스크롤 영역에 잘리지 않고, CSS anchor로 기준 요소 아래에 붙인다
// (자리가 없으면 위·왼쪽으로 뒤집는다. Floating UI 없이 브라우저 기능만 쓴다).
// 맡는 일: 바깥을 누르면 닫기, Escape로 닫고 연 곳으로 포커스 돌려주기. 쓰는 쪽은 열려 있을 때만 그린다.
import { useEffect, useId, useRef } from 'react';

/**
 * 기준 요소에 붙일 anchor 이름. 기준 요소에는 style={anchorStyle}을 주고, Popover에는 anchor={name}을 준다.
 * @returns {{ name: string, anchorStyle: Record<string, string> }}
 */
export function useAnchor() {
  const uid = useId();
  const name = `--anchor-${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
  return { name, anchorStyle: /** @type {any} */ ({ anchorName: name }) };
}

/**
 * @param {{
 *   id?: string,
 *   anchor: string,
 *   label: string,
 *   role?: string,
 *   className?: string,
 *   onClose: (reason: 'outside' | 'escape') => void,
 *   returnFocus?: { current: HTMLElement | null },
 *   inside?: Array<{ current: HTMLElement | null }>,
 *   onKeyDown?: (e: import('react').KeyboardEvent) => void,
 *   popRef?: { current: HTMLElement | null },
 *   children: import('react').ReactNode,
 * }} props
 * - anchor: useAnchor()의 name
 * - label: 팝업 이름(낭독기)
 * - onClose: 바깥 누름·Escape로 닫을 때. 바깥을 누르면 포커스는 누른 곳으로 간다
 * - returnFocus: Escape로 닫은 뒤 포커스를 돌려줄 요소(보통 연 버튼)
 * - inside: 팝업 밖이지만 눌러도 닫지 않을 요소(예: 입력 칸과 여는 버튼)
 * - onKeyDown: 팝업 안 키 처리. 여기서 preventDefault한 Escape는 닫지 않는다
 * @returns {import('react').JSX.Element}
 */
export default function Popover({
  id,
  anchor,
  label,
  role = 'dialog',
  className,
  onClose,
  returnFocus,
  inside = [],
  onKeyDown,
  popRef,
  children,
}) {
  const ref = useRef(/** @type {HTMLDivElement | null} */ (null));
  const latest = useRef({ onClose, inside });
  useEffect(() => {
    latest.current = { onClose, inside };
  });

  useEffect(() => {
    const onDown = (e) => {
      const t = /** @type {Node} */ (e.target);
      if (ref.current?.contains(t)) return;
      if (latest.current.inside.some((r) => r.current?.contains(t))) return;
      latest.current.onClose('outside');
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);

  const keyDown = (e) => {
    onKeyDown?.(e);
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    // 바깥(일정 상세 패널 등)의 Escape 처리까지 가지 않게 막는다
    e.preventDefault();
    onClose('escape');
    returnFocus?.current?.focus();
  };

  return (
    <div
      ref={(el) => {
        ref.current = el;
        if (popRef) popRef.current = el;
        if (el && !el.matches(':popover-open')) el.showPopover();
      }}
      id={id}
      popover="manual"
      role={role}
      aria-label={label}
      className={className ? `ui-popover ${className}` : 'ui-popover'}
      style={/** @type {any} */ ({ positionAnchor: anchor })}
      onKeyDown={keyDown}
    >
      {children}
    </div>
  );
}
