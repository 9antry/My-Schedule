// 시간 일정 회차 한 줄(D15 5단계). "오늘" 화면의 "오늘 시간 일정"과 캘린더에서 고른 날 목록이 같이 쓴다.
// 시각 · 제목(반복 요약, 진행 중) · 프로젝트 · 장소. 끝난 회차는 흐리게 둔다(지운 것이 아니라 지난 것).
// 프로토타입: prototypes/v01-calendar-events/preview-sample.html(eventRows)
import { formatMonthDay } from '../../shared/dates.js';
import { describeRule } from '../../shared/rrule-presets.js';
import { dateOf, eventSpan, timeOf } from '../../shared/time.js';

/**
 * 그날 기준 시각 글자. 종일은 "종일", 날을 넘으면 날짜를 붙인다.
 * @param {{ startAt: string, endAt: string, allDay: boolean }} o
 * @param {string} day 'YYYY-MM-DD'
 */
export function whenText(o, day) {
  if (o.allDay) {
    return dateOf(o.startAt) === dateOf(o.endAt)
      ? '종일'
      : `종일 ~${formatMonthDay(dateOf(o.endAt))}`;
  }
  const start =
    dateOf(o.startAt) === day ? timeOf(o.startAt) : `${formatMonthDay(dateOf(o.startAt))}부터`;
  if (o.endAt === o.startAt) return start;
  const end =
    dateOf(o.endAt) === dateOf(o.startAt) || dateOf(o.endAt) === day
      ? timeOf(o.endAt)
      : `${formatMonthDay(dateOf(o.endAt))} ${timeOf(o.endAt)}`;
  return `${start}–${end}`;
}

/**
 * 회차를 열 때 넘길 맥락. 반복 회차면 원래 회차·시각·바꾼 회차 id를 함께 넘긴다(상세가 범위를 묻는다).
 * @param {any} o 회차(window.api.tasks.occurrences 결과 하나)
 * @returns {[string, any]} selectTask 인자
 */
export function occurrenceSelection(o) {
  if (!o.recurrenceId) return [o.taskId, null];
  return [
    o.taskId,
    {
      occurrence: {
        recurrenceId: o.recurrenceId,
        startAt: o.startAt,
        endAt: o.endAt,
        overrideId: o.overridden ? o.id : null,
      },
    },
  ];
}

/**
 * @param {{ occurrence: any, day: string, now: string, selected: boolean, onOpen: (id: string, extra: any) => void }} props
 * - now: 지금 로컬 시각 'YYYY-MM-DDTHH:mm'(진행 중·지남 표시)
 * @returns {import('react').JSX.Element}
 */
export default function EventRow({ occurrence: o, day, now, selected, onOpen }) {
  const span = eventSpan(o);
  const past = span.end <= now && !(span.end === span.start && span.start > now);
  const ongoing = !o.allDay && span.start <= now && span.end > now;
  // 반복 요약은 원본 규칙 기준(바꾼 회차는 rrule이 없어 요약을 보이지 않는다)
  let repeat = '';
  if (o.rrule) {
    try {
      repeat = describeRule(o.rrule, o.recurrenceId || o.startAt);
    } catch {
      repeat = '반복';
    }
  }
  return (
    <li className={`row event-row${past ? ' is-past' : ''}${selected ? ' selected' : ''}`}>
      <span className="when">{whenText(o, day)}</span>
      <button type="button" className="title" onClick={() => onOpen(...occurrenceSelection(o))}>
        {o.title}
        {repeat && <span className="repeat-note"> ↻ {repeat}</span>}
      </button>
      <span className="proj">
        {o.projectName && (
          <>
            <span className="dot" style={{ background: o.projectColor || 'var(--muted)' }} />
            <span className="proj-name">{o.projectName}</span>
          </>
        )}
      </span>
      <span className="meta">
        {ongoing && <span className="badge late">진행 중</span>} {o.location || ''}
      </span>
    </li>
  );
}
