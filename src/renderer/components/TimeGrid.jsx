// 주·일 보기 시간 격자(D15 6단계, 직접 구현 — 사용자 "승인, 직접 구현").
// 위: 날짜 머리(누르면 그날 일 보기) · 종일 줄(종일 일정과 할 일 마감) / 아래: 0~24시 격자(30분선), 지금 시각 선.
// 겹치는 일정은 열을 나눈다(time-grid-layout.js). 빈 칸을 누르면 그 시각(30분 단위)에 새 일정을 연다.
// 키보드: 일정·마감·날짜 머리는 버튼이라 Tab으로 간다. 빈 칸 만들기의 키보드 대안은 머리의 "새 일정" 버튼이다.
// 프로토타입: prototypes/v01-calendar-events/preview-sample.html(timeGridHtml, 승인 5c40546)
import { useEffect, useRef } from 'react';
import { WEEKDAYS, formatLongDate, formatMonthDay, weekdayOf } from '../../shared/dates.js';
import { describeRule } from '../../shared/rrule-presets.js';
import { dateOf, diffMinutes, eventSpan, timeOf } from '../../shared/time.js';
import { occurrenceSelection } from './EventRow.jsx';
import { layoutDay, slotAt } from './time-grid-layout.js';

/** 한 시간 높이(px). 30분선이 24px마다 그어진다 */
export const HOUR_HEIGHT = 48;

/**
 * 일정 하나의 낭독 이름: 제목, 날짜·시각, 장소, 반복.
 * @param {any} o
 */
function eventLabel(o) {
  const when = o.allDay
    ? `${formatMonthDay(dateOf(o.startAt))}${dateOf(o.endAt) !== dateOf(o.startAt) ? `부터 ${formatMonthDay(dateOf(o.endAt))}까지` : ''} 종일`
    : `${formatMonthDay(dateOf(o.startAt))} ${timeOf(o.startAt)}부터 ${dateOf(o.endAt) !== dateOf(o.startAt) ? `${formatMonthDay(dateOf(o.endAt))} ` : ''}${timeOf(o.endAt)}까지`;
  let repeat = '';
  if (o.rrule) {
    try {
      repeat = `, 반복 ${describeRule(o.rrule, o.recurrenceId || o.startAt)}`;
    } catch {
      repeat = ', 반복';
    }
  }
  return `${o.title}, ${when}${o.location ? `, ${o.location}` : ''}${repeat}`;
}

/**
 * @param {{
 *   dates: string[],
 *   occurrences: any[],
 *   dueTasks: any[],
 *   today: string,
 *   now: string,
 *   selectedTaskId: string | null,
 *   onOpen: (id: string, extra: any) => void,
 *   onCreateAt: (startAt: string) => void,
 *   onPickDay: (date: string) => void,
 *   label: string,
 * }} props
 * - dueTasks: 이 기간에 마감인 열린 할 일(종일 줄에 "마감" 칩으로)
 * @returns {import('react').JSX.Element}
 */
export default function TimeGrid({
  dates,
  occurrences,
  dueTasks,
  today,
  now,
  selectedTaskId,
  onOpen,
  onCreateAt,
  onPickDay,
  label,
}) {
  const scrollRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  const firstKey = dates[0];
  // 처음과 기간이 바뀔 때: 8시로 내린다. 더 이른 일정이 있으면 그 시각으로
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const starts = dates.flatMap((d) => layoutDay(occurrences, d).map((b) => b.top));
    const hour = Math.min(8, ...starts.map((m) => Math.floor(m / 60)));
    el.scrollTop = hour * HOUR_HEIGHT;
    // 기간(첫 날짜·날 수)이 바뀔 때만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstKey, dates.length]);

  const nowTop = (diffMinutes(now, `${today}T00:00`) / 60) * HOUR_HEIGHT;

  return (
    <div className="tg" style={{ '--days': dates.length }} role="region" aria-label={label}>
      <div className="tg-head">
        <div aria-hidden="true" />
        {dates.map((d) => (
          <button
            key={d}
            type="button"
            className={`tg-day-head${weekdayOf(d) === 0 ? ' sun' : ''}${d === today ? ' is-today' : ''}`}
            aria-label={`${formatLongDate(d)}${d === today ? '(오늘)' : ''}, 이날만 보기`}
            onClick={() => onPickDay(d)}
          >
            {WEEKDAYS[weekdayOf(d)]}
            <span className="tg-dnum">{Number(d.slice(8))}</span>
          </button>
        ))}
      </div>
      <div className="tg-allday">
        <div className="tg-allday-label">종일</div>
        {dates.map((d) => {
          const allDay = occurrences.filter(
            (o) => o.allDay && dateOf(o.startAt) <= d && dateOf(o.endAt) >= d,
          );
          const dues = dueTasks.filter((t) => t.dueDate === d);
          return (
            <div key={d} className="tg-allday-cell">
              {allDay.map((o) => (
                <button
                  key={`${o.taskId}@${o.recurrenceId || o.startAt}`}
                  type="button"
                  className={`tg-allday-event${selectedTaskId === o.taskId ? ' selected' : ''}`}
                  aria-label={eventLabel(o)}
                  title={o.title}
                  onClick={() => onOpen(...occurrenceSelection(o))}
                >
                  {o.title}
                </button>
              ))}
              {dues.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`tg-due${t.dueDate < today ? ' late' : ''}`}
                  aria-label={`할 일 마감: ${t.title}, ${formatMonthDay(t.dueDate)}${t.dueDate < today ? ', 지남' : ''}`}
                  title={`할 일 마감: ${t.title}`}
                  onClick={() => onOpen(t.id, null)}
                >
                  마감 · {t.title}
                </button>
              ))}
            </div>
          );
        })}
      </div>
      <div className="tg-scroll" ref={scrollRef}>
        <div className="tg-body">
          <div className="tg-hours" aria-hidden="true">
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h}>{h === 0 ? '' : `${String(h).padStart(2, '0')}:00`}</div>
            ))}
          </div>
          {dates.map((d) => (
            <div
              key={d}
              className={`tg-col${d === today ? ' is-today' : ''}`}
              data-date={d}
              style={{ height: 24 * HOUR_HEIGHT }}
              onClick={(e) => {
                // 일정 위를 누른 것은 일정이 처리한다
                if (e.target !== e.currentTarget) return;
                const rect = e.currentTarget.getBoundingClientRect();
                onCreateAt(slotAt(d, e.clientY - rect.top, HOUR_HEIGHT));
              }}
            >
              {layoutDay(occurrences, d).map((b) => {
                const o = b.occurrence;
                const span = eventSpan(o);
                const past = span.end <= now;
                const width = 100 / b.cols;
                const height = (b.length / 60) * HOUR_HEIGHT;
                const short = height < 34;
                return (
                  <button
                    key={`${o.taskId}@${o.recurrenceId || o.startAt}`}
                    type="button"
                    className={`tg-event${short ? ' short' : ''}${past ? ' past' : ''}${selectedTaskId === o.taskId ? ' selected' : ''}${b.continuesBefore ? ' cont-before' : ''}${b.continuesAfter ? ' cont-after' : ''}`}
                    style={{
                      top: (b.top / 60) * HOUR_HEIGHT,
                      height: height - 2,
                      left: `calc(${b.col * width}% + 2px)`,
                      width: `calc(${width}% - 4px)`,
                      '--edge': o.projectColor || undefined,
                    }}
                    data-task-id={o.taskId}
                    data-recurrence-id={o.recurrenceId || ''}
                    aria-label={eventLabel(o)}
                    onClick={() => onOpen(...occurrenceSelection(o))}
                  >
                    {short ? (
                      <span className="tg-event-title">
                        {timeOf(b.start)} {o.title}
                      </span>
                    ) : (
                      <>
                        <span className="tg-event-time">
                          {timeOf(b.start)}–{b.continuesAfter ? '24:00' : timeOf(b.end)}
                          {o.rrule ? ' ↻' : ''}
                        </span>
                        <span className="tg-event-title">{o.title}</span>
                        {o.location && height > 52 && (
                          <span className="tg-event-loc">{o.location}</span>
                        )}
                      </>
                    )}
                  </button>
                );
              })}
              {d === today && <div className="tg-now" style={{ top: nowTop }} aria-hidden="true" />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
