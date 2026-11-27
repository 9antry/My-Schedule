// 이름 하나를 받는 작은 입력 양식(프로젝트·태그 만들기와 이름 바꾸기).
import { useState } from 'react';

/**
 * @param {{ label: string, initial?: string, submitLabel: string, onSubmit: (name: string) => Promise<void>, onCancel: () => void }} props
 * @returns {import('react').JSX.Element}
 */
export default function NameForm({ label, initial = '', submitLabel, onSubmit, onCancel }) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('이름을 적어 주세요.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(name.trim());
    } catch (err) {
      setError(err.fields?.name || err.message);
      setBusy(false);
    }
  };

  return (
    <form className="name-form" onSubmit={submit} aria-label={label}>
      <input
        aria-label={label}
        value={name}
        maxLength={50}
        autoFocus
        onChange={(e) => {
          setName(e.target.value);
          setError('');
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onCancel();
          }
        }}
        aria-invalid={error ? true : undefined}
      />
      <div className="name-form-actions">
        <button type="submit" className="primary small" disabled={busy}>
          {submitLabel}
        </button>
        <button type="button" className="ghost small" onClick={onCancel}>
          취소
        </button>
      </div>
      {error && <div className="field-error">{error}</div>}
    </form>
  );
}
