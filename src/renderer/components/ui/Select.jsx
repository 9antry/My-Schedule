// 공용 선택 상자: 네이티브 <select>를 얇게 감싼다. 모양은 폼 요소 1단계(base-select)를 그대로 쓰고,
// 키보드·낭독기·검사(selectOption)도 네이티브 그대로다. 이름 붙이는 방법은 놓인 자리에 맞춰 셋 중 하나를 고른다.
// 오류가 있으면 TextField와 같이 aria-invalid와 오류 문구(aria-describedby)를 잇는다.
import { useId } from 'react';

/**
 * @param {{
 *   id?: string,
 *   label: string,
 *   labelMode?: 'above' | 'inline' | 'hidden',
 *   error?: string,
 *   className?: string,
 *   'aria-describedby'?: string,
 *   children: import('react').ReactNode,
 *   [key: string]: unknown,
 * }} props
 * - labelMode
 *   - 'above'(기본): 이름을 칸 위에 두고 오류 문구를 아래에 보인다(일정 상세)
 *   - 'inline': <label>이 이름 글자와 선택 상자를 감싼다(설정 줄, 프로젝트 화면 머리말). className은 label에 붙는다
 *   - 'hidden': 화면에 이름이 없고 aria-label만 둔다(목록 걸러보기 막대)
 * - 나머지(value, onChange, disabled 등)는 <select>에 그대로 넘긴다
 * @returns {import('react').JSX.Element}
 */
export default function Select({
  id,
  label,
  labelMode = 'above',
  error,
  className,
  'aria-describedby': describedBy,
  children,
  ...rest
}) {
  const uid = useId();
  const fieldId = id || `sel${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
  const errorId = `${fieldId}-error`;
  const described = [describedBy, error ? errorId : null].filter(Boolean).join(' ') || undefined;
  const select = (
    <select
      id={fieldId}
      aria-label={labelMode === 'above' ? undefined : label}
      {...rest}
      aria-invalid={error ? true : undefined}
      aria-describedby={described}
    >
      {children}
    </select>
  );

  if (labelMode === 'hidden') return select;
  if (labelMode === 'inline') {
    return (
      <label className={className}>
        {label}
        {select}
      </label>
    );
  }
  return (
    <div className={className ? `ui-field ${className}` : 'ui-field'}>
      <label htmlFor={fieldId}>{label}</label>
      {select}
      {error && (
        <div id={errorId} className="ui-field-error">
          {error}
        </div>
      )}
    </div>
  );
}
