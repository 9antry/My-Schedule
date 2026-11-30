// 공용 입력 칸: 이름(label)·입력·오류 문구를 묶는다.
// 오류가 있으면 aria-invalid를 걸고 오류 문구를 aria-describedby로 잇는다(낭독기가 "잘못됨"과 이유를 같이 읽는다).
// 칸 모양은 쓰는 곳의 규칙(.field, .name-form)을 따른다.
import { useId } from 'react';

/**
 * @param {{
 *   id?: string,
 *   label: string,
 *   error?: string,
 *   hideLabel?: boolean,
 *   multiline?: boolean,
 *   className?: string,
 *   'aria-describedby'?: string,
 *   [key: string]: unknown,
 * }} props
 * - id: 입력 칸 id. 없으면 만든다
 * - label: 칸 이름. hideLabel이면 화면에는 숨기고 낭독기만 읽는다
 * - error: 오류 문구. 있으면 칸 아래에 보인다
 * - multiline: true면 textarea
 * - 나머지(value, onChange, maxLength, autoFocus, ref 등)는 입력 요소에 그대로 넘긴다
 * @returns {import('react').JSX.Element}
 */
export default function TextField({
  id,
  label,
  error,
  hideLabel,
  multiline,
  className,
  'aria-describedby': describedBy,
  ...rest
}) {
  const uid = useId();
  const fieldId = id || `tf${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
  const errorId = `${fieldId}-error`;
  const Control = multiline ? 'textarea' : 'input';
  const described = [describedBy, error ? errorId : null].filter(Boolean).join(' ');

  return (
    <div className={className ? `ui-field ${className}` : 'ui-field'}>
      <label htmlFor={fieldId} className={hideLabel ? 'visually-hidden' : undefined}>
        {label}
      </label>
      <Control
        id={fieldId}
        {...rest}
        aria-invalid={error ? true : undefined}
        aria-describedby={described || undefined}
      />
      {error && (
        <div id={errorId} className="ui-field-error">
          {error}
        </div>
      )}
    </div>
  );
}
