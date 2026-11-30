// 공용 체크 상자: 네이티브 <input type="checkbox">를 얇게 감싼다. 모양은 폼 요소 1단계(직접 그린 체크)를 그대로 쓰고,
// 키보드·낭독기·검사(check/uncheck)도 네이티브 그대로다. 일부만 고른 상태(indeterminate)를 prop으로 받는다.
import { useEffect, useRef } from 'react';

/**
 * @param {{
 *   label: import('react').ReactNode,
 *   hideLabel?: boolean,
 *   indeterminate?: boolean,
 *   className?: string,
 *   inputClassName?: string,
 *   [key: string]: unknown,
 * }} props
 * - label: 이름. hideLabel이면 화면에는 없고 aria-label로만 둔다(이때 label은 글자여야 한다)
 * - className: 이름을 감싸는 <label>에 붙는다. inputClassName은 체크 상자에 붙는다(예: 완료 체크 'check')
 * - 나머지(checked, onChange, disabled 등)는 체크 상자에 그대로 넘긴다
 * @returns {import('react').JSX.Element}
 */
export default function Checkbox({
  label,
  hideLabel,
  indeterminate = false,
  className,
  inputClassName,
  ...rest
}) {
  const ref = useRef(/** @type {HTMLInputElement | null} */ (null));
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);

  const box = (
    <input
      ref={ref}
      type="checkbox"
      className={inputClassName}
      aria-label={hideLabel ? /** @type {string} */ (label) : undefined}
      {...rest}
    />
  );
  if (hideLabel) return box;
  return (
    <label className={className}>
      {box}
      {label}
    </label>
  );
}
