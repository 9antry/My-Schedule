// 반복 일정의 회차를 고치거나 지울 때 범위를 묻는 창(D15, 사용자 결정 Q7: 세 가지).
// 기본 선택은 "이 일정만"이고, Enter(확인 버튼이 폼의 제출 버튼)로 바로 확인된다. Escape·취소는 아무것도 바꾸지 않는다.
// 프로토타입: prototypes/v01-calendar-events/preview-sample.html(#scope-dlg)
import { useId, useRef, useState } from 'react';
import { formatMonthDay } from '../../shared/dates.js';
import Dialog from './ui/Dialog.jsx';

/**
 * @param {{
 *   mode: 'save' | 'delete',
 *   occurrenceDate: string,
 *   onCancel: () => void,
 *   onConfirm: (scope: 'this' | 'following' | 'all') => Promise<void> | void,
 * }} props
 * @returns {import('react').JSX.Element}
 */
export default function RecurrenceScopeDialog({ mode, occurrenceDate, onCancel, onConfirm }) {
  const uid = useId();
  const formId = `${uid}-form`;
  const firstRef = useRef(null);
  const [scope, setScope] = useState(/** @type {'this' | 'following' | 'all'} */ ('this'));
  const [busy, setBusy] = useState(false);
  const del = mode === 'delete';
  const choices = [
    { value: 'this', label: '이 일정만', hint: `${formatMonthDay(occurrenceDate)} 회차만` },
    { value: 'following', label: '이 일정과 이후 일정', hint: '이 회차부터 뒤의 회차를 모두' },
    { value: 'all', label: '모든 일정', hint: '지난 회차까지 이 반복 전체' },
  ];

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm(scope);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={del ? '반복 일정을 지웁니다' : '반복 일정을 고칩니다'}
      description={
        <p>
          {del
            ? '어느 회차를 지울지 고르세요. "모든 일정"은 휴지통에서 되살릴 수 있습니다.'
            : '바꾼 내용을 어느 회차에 적용할지 고르세요.'}
        </p>
      }
      initialFocus={firstRef}
      onCancel={busy ? undefined : onCancel}
      actions={
        <>
          <button type="button" className="ghost" onClick={onCancel} disabled={busy}>
            취소
          </button>
          <button
            type="submit"
            form={formId}
            className={del ? 'danger-button' : 'primary'}
            disabled={busy}
          >
            {del ? '지우기' : '저장'}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={submit}>
        <fieldset className="scope-choices">
          <legend className="visually-hidden">적용할 회차</legend>
          {choices.map((c, i) => (
            <label key={c.value} className="scope-choice">
              <input
                type="radio"
                name="scope"
                value={c.value}
                ref={i === 0 ? firstRef : undefined}
                checked={scope === c.value}
                onChange={() => setScope(/** @type {any} */ (c.value))}
              />
              <span>
                {c.label}
                <small>{c.hint}</small>
              </span>
            </label>
          ))}
        </fieldset>
      </form>
    </Dialog>
  );
}
