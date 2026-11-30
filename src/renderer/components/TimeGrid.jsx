// 주·일 보기 시간 격자(D15 6단계, 직접 구현 — 사용자 "승인, 직접 구현").
// 위: 날짜 머리(누르면 그날 일 보기) · 종일 줄(종일 일정과 할 일 마감) / 아래: 0~24시 격자(30분선), 지금 시각 선.
// 겹치는 일정은 열을 나눈다(time-grid-layout.js). 빈 칸을 누르면 그 시각(30분 단위)에 새 일정을 연다.
// 키보드: 일정·마감·날짜 머리는 버튼이라 Tab으로 간다. 빈 칸 만들기의 키보드 대안은 머리의 "새 일정" 버튼이다.
// D15 8단계(끌어서 옮기기): 일정을 끌면 15분 단위로 옮기고(주 보기는 다른 날로도), 아래 끝을 끌면 길이를 바꾼다.
// Esc로 끌기를 취소한다. 키보드 대안은 일정에서 Alt+↑↓(15분)·Alt+←→(하루)·Alt+Shift+↑↓(길이).
// 놓은 결과는 onMove로 넘기고, 반복 회차면 쓰는 쪽이 범위를 묻는다.
// 프로토타입: prototypes/v01-calendar-events/preview-sample.html(timeGridHtml, 승인 5c40546)
import { useEffect, useRef } from 'react';
import { WEEKDAYS, formatLongDate, formatMonthDay, weekdayOf } from '../../shared/dates.js';
import { describeRule } from '../../shared/rrule-presets.js';
import { dateOf, diffMinutes, eventSpan, timeOf } from '../../shared/time.js';
import { occurrenceSelection } from './EventRow.jsx';
import { keyMove, layoutDay, slotAt, snapMinutes } from './time-grid-layout.js';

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
 *   onMove?: (occurrence: any, shift: number, resizeBy: number) => void,
 *   focusKey?: string | null,
 *   label: string,
 * }} props
 * - onMove: 끌거나 키보드로 옮긴 결과(옮길 분, 끝을 늘릴 분)
 * - focusKey: 다시 그린 뒤 포커스할 일정('원본id@원래회차')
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
  onMove,
  focusKey,
  label,
}) {
  const scrollRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  const bodyRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  // 끌기 상태(그리는 동안은 DOM 스타일만 바꾸고, 놓을 때 한 번 저장한다)
  const drag = useRef(/** @type {any} */ (null));
  // 끈 뒤에 따라오는 click은 일정 열기로 보지 않는다
  const suppressClick = useRef(false);

  // 옮긴 뒤 다시 그리면 그 일정으로 포커스를 돌려준다
  useEffect(() => {
    if (!focusKey || !bodyRef.current) return;
    const [taskId, rid] = focusKey.split('@');
    const el = bodyRef.current.querySelector(
      `[data-task-id="${CSS.escape(taskId)}"][data-recurrence-id="${CSS.escape(rid || '')}"]`,
    );
    if (el instanceof HTMLElement) el.focus();
  }, [focusKey, occurrences]);

  /** 끌기를 시작한다(왼쪽 단추). 아래 끝(grip)이면 길이 바꾸기 */
  const startDrag = (e, block, date) => {
    suppressClick.current = false;
    if (!onMove || e.button !== 0) return;
    const el = e.currentTarget;
    const col = el.parentElement;
    const cols = [...(bodyRef.current?.querySelectorAll('.tg-col') || [])];
    drag.current = {
      el,
      block,
      date,
      resize: e.target instanceof Element && e.target.classList.contains('tg-grip'),
      x0: e.clientX,
      y0: e.clientY,
      height0: el.offsetHeight,
      colWidth: col.getBoundingClientRect().width,
      colIndex: cols.indexOf(col),
      colCount: cols.length,
      moved: false,
      shift: 0,
      resizeBy: 0,
    };
    el.setPointerCapture(e.pointerId);
  };

  const moveDrag = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    d.moved = true;
    d.el.classList.add('dragging');
    const minutes = snapMinutes(dy, HOUR_HEIGHT);
    if (d.resize) {
      d.resizeBy = Math.max(15 - d.block.length, minutes);
      d.el.style.height = `${d.height0 + (d.resizeBy / 60) * HOUR_HEIGHT}px`;
      return;
    }
    const days = Math.max(
      -d.colIndex,
      Math.min(d.colCount - 1 - d.colIndex, Math.round(dx / d.colWidth)),
    );
    d.shift = minutes + days * 1440;
    d.el.style.transform = `translate(${days * d.colWidth}px, ${(minutes / 60) * HOUR_HEIGHT}px)`;
  };

  const endDrag = (cancel) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    d.el.classList.remove('dragging');
    d.el.style.transform = '';
    d.el.style.height = '';
    if (!d.moved) return;
    suppressClick.current = true;
    if (cancel || (d.shift === 0 && d.resizeBy === 0)) return;
    onMove(d.block.occurrence, d.shift, d.resizeBy);
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && drag.current) {
        // 끌기만 취소한다(상세 닫기 등 바깥 Escape 처리는 막는다)
        e.preventDefault();
        e.stopPropagation();
        endDrag(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // endDrag는 ref만 쓴다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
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
        <div className="tg-body" ref={bodyRef}>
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
                    aria-keyshortcuts={
                      onMove ? 'Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight' : undefined
                    }
                    onClick={() => {
                      if (suppressClick.current) {
                        suppressClick.current = false;
                        return;
                      }
                      onOpen(...occurrenceSelection(o));
                    }}
                    onPointerDown={(e) => startDrag(e, b, d)}
                    onPointerMove={moveDrag}
                    onPointerUp={() => endDrag(false)}
                    onPointerCancel={() => endDrag(true)}
                    onKeyDown={(e) => {
                      if (!onMove) return;
                      const m = keyMove(e);
                      if (!m) return;
                      e.preventDefault();
                      onMove(o, m.shift, m.resizeBy);
                    }}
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
                    {onMove && !b.continuesAfter && <span className="tg-grip" aria-hidden="true" />}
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
