// 공용 켬·끔 스위치(role="switch"). 이름과 설명은 옆 글자로 보이고 낭독기에도 이어진다.
// 프로토타입: prototypes/v01-calendar-events/(일정 상세의 "시간 지정").
import { useId } from 'react';

/**
 * @param {{ label: string, description?: string, checked: boolean, onChange: (checked: boolean) => void, id?: string, disabled?: boolean }} props
 * @returns {import('react').JSX.Element}
 */
export default function Switch({ label, description, checked, onChange, id, disabled = false }) {
  const uid = useId();
  const switchId = id || `sw${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
  const descId = `${switchId}-desc`;
  return (
    <div className="ui-switch-row">
      <span className="ui-switch-text">
        <label htmlFor={switchId}>{label}</label>
        {description && (
          <span id={descId} className="ui-switch-desc">
            {description}
          </span>
        )}
      </span>
      <button
        type="button"
        id={switchId}
        role="switch"
        className="ui-switch"
        aria-checked={checked}
        aria-describedby={description ? descId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}
