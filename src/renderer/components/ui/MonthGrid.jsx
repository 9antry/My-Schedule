// 한 달 격자(요일 머리 + 6주 × 7칸). 메인 업무 캘린더와 날짜 고르기 팝업이 같이 쓴다.
// 칸 안의 모양은 쓰는 쪽이 renderDay로 그리고, 이 부품은 날짜 계산과 표 구조(role grid/row/gridcell)만 맡는다.
// 줄·칸 감싸개는 display: contents라서, 쓰는 쪽 CSS는 7칸 grid 하나로 배치한다.
import { localDateString, monthGrid, WEEKDAYS } from '../../../shared/dates.js';

/**
 * @typedef {object} DayInfo
 * @property {boolean} outside 보이는 달 밖(앞뒤 달) 날짜
 * @property {boolean} isToday 오늘
 * @property {number} weekday 요일 번호(0 = 일요일)
 * @property {number} index 42칸 중 순번
 */

/**
 * @param {{
 *   month: string,
 *   label: string,
 *   today?: string,
 *   className?: string,
 *   headClassName?: string,
 *   renderDay: (date: string, info: DayInfo) => import('react').ReactNode,
 *   cellProps?: (date: string, info: DayInfo) => Record<string, unknown>,
 *   onKeyDown?: (e: import('react').KeyboardEvent) => void,
 *   busy?: boolean,
 * }} props
 * - month: 'YYYY-MM'
 * - label: 격자 이름(화면 낭독기)
 * - cellProps: 칸(gridcell)에 더할 속성(예: aria-selected)
 */
export default function MonthGrid({
  month,
  label,
  today = localDateString(),
  className,
  headClassName,
  renderDay,
  cellProps,
  onKeyDown,
  busy,
}) {
  const days = monthGrid(month);
  const weeks = Array.from({ length: 6 }, (_, w) => days.slice(w * 7, w * 7 + 7));
  return (
    <div
      role="grid"
      aria-label={label}
      aria-busy={busy}
      className={className}
      onKeyDown={onKeyDown}
    >
      <div role="row" className="ui-mg-row">
        {WEEKDAYS.map((w, i) => (
          <div
            key={w}
            role="columnheader"
            aria-label={`${w}요일`}
            className={`${headClassName || ''}${i === 0 ? ' sun' : ''}`}
          >
            {w}
          </div>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week[0]} role="row" className="ui-mg-row">
          {week.map((date, weekday) => {
            const info = {
              outside: date.slice(0, 7) !== month,
              isToday: date === today,
              weekday,
              index: days.indexOf(date),
            };
            return (
              <div key={date} role="gridcell" className="ui-mg-cell" {...cellProps?.(date, info)}>
                {renderDay(date, info)}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
