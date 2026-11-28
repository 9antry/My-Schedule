// 업무 목록 한 줄. 장부처럼 줄로 구분한다(프로토타입 A).
import { useState } from 'react';
import { PRIORITY } from '../../shared/constants.js';
import { diffDays, formatMonthDay } from '../../shared/dates.js';
import Checkbox from './ui/Checkbox.jsx';

/**
 * 마감 표시를 고른다.
 * @param {{ status: string, dueDate: string | null, completedAt: string | null }} task
 * @param {string} today
 * @returns {import('react').JSX.Element}
 */
function DueBadge({ task, today }) {
  if (task.status === 'done') {
    const day = task.completedAt ? formatMonthDay(task.completedAt.slice(0, 10)) : '';
    return <span className="meta">{day ? `${day} 완료` : '완료'}</span>;
  }
  if (!task.dueDate) return <span className="meta">마감 없음</span>;
  if (task.dueDate < today) {
    return <span className="badge late">{diffDays(today, task.dueDate)}일 지남</span>;
  }
  if (task.dueDate === today) return <span className="badge soon">오늘 마감</span>;
  return <span className="meta">{formatMonthDay(task.dueDate)} 마감</span>;
}

/**
 * @param {{ task: any, today: string, selected: boolean, tagNames?: Record<string, string>, onOpen: (id: string) => void, onToggleDone: (task: any, done: boolean) => void }} props
 * @returns {import('react').JSX.Element}
 */
export default function TaskRow({ task, today, selected, tagNames = {}, onOpen, onToggleDone }) {
  const saved = task.status === 'done';
  // 누르는 즉시 체크 표시를 바꾸고, 저장 결과가 오면 그 값을 따른다.
  const [pending, setPending] = useState(/** @type {boolean | null} */ (null));
  const [seenStatus, setSeenStatus] = useState(task.status);
  if (seenStatus !== task.status) {
    setSeenStatus(task.status);
    setPending(null);
  }
  const done = pending ?? saved;
  return (
    <li className={`row${saved ? ' is-done' : ''}${selected ? ' selected' : ''}`}>
      <Checkbox
        label={`${task.title} 완료로 표시`}
        hideLabel
        inputClassName="check"
        checked={done}
        onChange={(e) => {
          setPending(e.target.checked);
          Promise.resolve(onToggleDone(task, e.target.checked)).finally(() => setPending(null));
        }}
      />
      <button type="button" className="title" onClick={() => onOpen(task.id)}>
        {task.title}
        {task.tagIds.map((id) =>
          tagNames[id] ? (
            <span key={id} className="tagchip">
              #{tagNames[id]}
            </span>
          ) : null,
        )}
      </button>
      <span className="proj" data-testid="task-project">
        {task.projectName && (
          <>
            <span className="dot" style={{ background: task.projectColor || 'var(--muted)' }} />
            <span className="proj-name">{task.projectName}</span>
          </>
        )}
      </span>
      {task.status === 'doing' ? <span className="badge doing">진행</span> : <span />}
      <span className={`prio p${task.priority}`}>{PRIORITY[task.priority]}</span>
      <DueBadge task={task} today={today} />
    </li>
  );
}
