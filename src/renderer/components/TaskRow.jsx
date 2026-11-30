// 일정 목록 한 줄. 장부처럼 줄로 구분한다(프로토타입 A).
// 시간 일정(D15)은 완료 체크 대신 시계 표시를 두고(Q1), 마감 대신 시작 시각·반복 요약을 보인다.
import { useState } from 'react';
import { PRIORITY } from '../../shared/constants.js';
import { diffDays, formatMonthDay, localDateOf } from '../../shared/dates.js';
import { describeRule } from '../../shared/rrule-presets.js';
import { dateOf, timeOf } from '../../shared/time.js';
import Checkbox from './ui/Checkbox.jsx';

/**
 * 시간 일정의 때 표시: 반복이면 요약, 아니면 시작 날짜·시각(종일은 "종일").
 * @param {{ startAt: string, allDay: boolean, rrule: string | null }} task
 * @returns {import('react').JSX.Element}
 */
function EventWhen({ task }) {
  if (task.rrule) {
    let text = '반복';
    try {
      text = describeRule(task.rrule, task.startAt);
    } catch {
      // 규칙을 읽지 못해도 줄은 보인다
    }
    return <span className="meta">↻ {text}</span>;
  }
  const day = formatMonthDay(dateOf(task.startAt));
  return (
    <span className="meta">{task.allDay ? `${day} 종일` : `${day} ${timeOf(task.startAt)}`}</span>
  );
}

/**
 * 마감 표시를 고른다.
 * @param {{ status: string, dueDate: string | null, completedAt: string | null }} task
 * @param {string} today
 * @returns {import('react').JSX.Element}
 */
function DueBadge({ task, today }) {
  if (task.status === 'done') {
    // 완료 시각은 UTC ISO라 로컬 날짜로 바꿔 보인다(한국 0~9시에 끝내면 UTC로는 전날이다)
    const day = task.completedAt ? formatMonthDay(localDateOf(task.completedAt)) : '';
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
  // 누르는 즉시 체크 표시를 바꾼다. 저장에 성공하면 목록을 다시 불러와 상태가 바뀔 때까지 그 표시를 둔다
  // (저장 응답과 다시 불러오기 사이에 옛 상태가 잠깐 보이던 깜빡임을 막는다). 실패하면 되돌린다.
  const [pending, setPending] = useState(/** @type {boolean | null} */ (null));
  const [seenStatus, setSeenStatus] = useState(task.status);
  if (seenStatus !== task.status) {
    setSeenStatus(task.status);
    setPending(null);
  }
  const done = pending ?? saved;
  const isEvent = Boolean(task.startAt);
  return (
    <li
      className={`row${saved ? ' is-done' : ''}${selected ? ' selected' : ''}${isEvent ? ' is-event' : ''}`}
    >
      {isEvent ? (
        <span className="event-mark" aria-hidden="true" />
      ) : (
        <Checkbox
          label={`${task.title} 완료로 표시`}
          hideLabel
          inputClassName="check"
          checked={done}
          onChange={(e) => {
            setPending(e.target.checked);
            Promise.resolve(onToggleDone(task, e.target.checked)).then(
              (ok) => ok === false && setPending(null),
              () => setPending(null),
            );
          }}
        />
      )}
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
      {isEvent ? (
        <span className="prio" />
      ) : (
        <span className={`prio p${task.priority}`}>{PRIORITY[task.priority]}</span>
      )}
      {isEvent ? <EventWhen task={task} /> : <DueBadge task={task} today={today} />}
    </li>
  );
}
