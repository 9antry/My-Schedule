// 이름 하나를 받는 작은 입력 양식(프로젝트·태그 만들기와 이름 바꾸기).
// 입력 칸은 공용 TextField(이름은 낭독기만 읽고, 오류 문구는 칸과 aria-describedby로 잇는다).
import { useState } from 'react';
import TextField from './ui/TextField.jsx';

/**
 * @param {{ label: string, placeholder?: string, initial?: string, submitLabel: string, onSubmit: (name: string) => Promise<void>, onCancel: () => void }} props
 * - placeholder: 빈 칸에 흐리게 보이는 글자. 이름(label)은 낭독기만 읽으므로, 눈으로 볼 때 무슨 칸인지 알려 준다
 * @returns {import('react').JSX.Element}
 */
export default function NameForm({
  label,
  placeholder,
  initial = '',
  submitLabel,
  onSubmit,
  onCancel,
}) {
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
      <TextField
        label={label}
        hideLabel
        error={error}
        value={name}
        placeholder={placeholder}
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
      />
      <div className="name-form-actions">
        <button type="submit" className="primary small" disabled={busy}>
          {submitLabel}
        </button>
        <button type="button" className="ghost small" onClick={onCancel}>
          취소
        </button>
      </div>
    </form>
  );
}
