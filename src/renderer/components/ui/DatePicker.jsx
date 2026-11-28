// 날짜 고르기: 직접 입력 칸(YYYY-MM-DD) + 펼치는 달력 팝업. 앱 고유 모양(폼 요소 2단계).
// 달력 칸은 공용 MonthGrid로 그리고, 날짜 계산은 src/shared/dates.js만 쓴다(새 패키지 없음).
// 팝업은 popover(top layer)로 띄워 상세 패널 스크롤에 잘리지 않고, CSS anchor로 입력 칸 아래(자리가 없으면 위·왼쪽)에 붙인다.
// 지금은 이 부품만 팝업을 써서 팝업 틀(바깥 클릭·Escape·포커스 돌려주기)은 따로 빼지 않았다. 두 번째 쓰는 곳이 생기면 뺀다.
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import {
  addDays,
  addMonths,
  formatFullDate,
  formatYearMonth,
  isValidDateString,
  shiftMonth,
  weekdayOf,
} from '../../../shared/dates.js';
import { useToday } from '../../hooks/useToday.js';
import MonthGrid from './MonthGrid.jsx';

const ICON = { size: 16, strokeWidth: 1.5, 'aria-hidden': true };

/**
 * 달력에서 키 하나로 옮겨 갈 날짜. 해당 키가 아니면 null.
 * @param {string} date 지금 포커스한 날
 * @param {{ key: string, shiftKey?: boolean }} e
 * @returns {string | null}
 */
export function nextFocusDate(date, { key, shiftKey }) {
  switch (key) {
    case 'ArrowLeft':
      return addDays(date, -1);
    case 'ArrowRight':
      return addDays(date, 1);
    case 'ArrowUp':
      return addDays(date, -7);
    case 'ArrowDown':
      return addDays(date, 7);
    case 'Home':
      return addDays(date, -weekdayOf(date));
    case 'End':
      return addDays(date, 6 - weekdayOf(date));
    case 'PageUp':
      return addMonths(date, shiftKey ? -12 : -1);
    case 'PageDown':
      return addMonths(date, shiftKey ? 12 : 1);
    default:
      return null;
  }
}

/**
 * @param {{
 *   id: string,
 *   label: string,
 *   value: string,
 *   onChange: (value: string) => void,
 *   invalid?: boolean,
 *   describedBy?: string,
 * }} props
 * - id: 입력 칸 id(바깥 <label htmlFor>와 잇는다)
 * - label: 화면 낭독기용 이름(팝업 이름 "<label> 고르기")
 * - value: 'YYYY-MM-DD' 또는 빈 값. onChange는 맞는 날짜나 빈 값일 때만 부른다
 * - describedBy: 입력 칸에 이을 설명·오류 문구 id(aria-describedby)
 */
export default function DatePicker({ id, label, value, onChange, invalid, describedBy }) {
  const today = useToday();
  const uid = useId();
  const anchor = `--date-${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
  const popId = `${id}-calendar`;

  const [text, setText] = useState(value);
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    // 바깥에서 값이 바뀌면(다른 업무를 열었을 때 등) 입력 칸도 따라간다
    setPrevValue(value);
    setText(value);
  }

  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => (value || today).slice(0, 7));
  const [focusDate, setFocusDate] = useState(() => value || today);
  const moveFocus = useRef(false);
  const fieldRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  const popRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  const inputRef = useRef(/** @type {HTMLInputElement | null} */ (null));
  const buttonRef = useRef(/** @type {HTMLButtonElement | null} */ (null));

  const openPicker = () => {
    const start = value || today;
    setFocusDate(start);
    setMonth(start.slice(0, 7));
    moveFocus.current = true;
    setOpen(true);
  };
  /** @param {{ current: HTMLElement | null } | null} back 닫은 뒤 포커스를 돌려줄 곳 */
  const close = (back) => {
    setOpen(false);
    back?.current?.focus();
  };
  const choose = (date) => {
    setText(date);
    onChange(date);
    close(inputRef);
  };
  const goTo = (date) => {
    setFocusDate(date);
    setMonth(date.slice(0, 7));
    moveFocus.current = true;
  };

  // 펼친 동안 바깥을 누르면 닫는다(포커스는 누른 곳으로 간다)
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      const t = /** @type {Node} */ (e.target);
      if (!fieldRef.current?.contains(t) && !popRef.current?.contains(t)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  // 키보드로 옮긴 날(또는 처음 펼칠 때 고른 날)에 포커스
  useEffect(() => {
    if (!open || !moveFocus.current) return;
    moveFocus.current = false;
    popRef.current?.querySelector(`[data-date="${focusDate}"]`)?.focus();
  }, [open, focusDate, month]);

  const onInput = (e) => {
    const v = e.target.value;
    setText(v);
    if (v === '' || isValidDateString(v)) onChange(v);
  };
  // 다 적지 못한 값은 칸을 떠날 때 저장된 값으로 되돌린다
  const onBlur = () => {
    if (text !== value) setText(value);
  };

  const onInputKey = (e) => {
    if ((e.altKey && e.key === 'ArrowDown') || (e.key === 'ArrowDown' && !open)) {
      e.preventDefault();
      openPicker();
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      close(null);
    }
  };

  const onPopKey = (e) => {
    if (e.key === 'Escape') {
      // 상세 패널의 Escape(닫기)까지 가지 않게 막는다
      e.preventDefault();
      close(buttonRef);
      return;
    }
    const from = /** @type {HTMLElement} */ (e.target).dataset?.date;
    if (!from) return;
    const to = nextFocusDate(from, e);
    if (!to) return;
    e.preventDefault();
    goTo(to);
  };

  return (
    <>
      <div
        ref={fieldRef}
        className={`ui-date-field${open ? ' open' : ''}`}
        style={/** @type {any} */ ({ anchorName: anchor })}
      >
        <input
          ref={inputRef}
          id={id}
          value={text}
          onChange={onInput}
          onBlur={onBlur}
          onKeyDown={onInputKey}
          placeholder="연도-월-일"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
        />
        <button
          ref={buttonRef}
          type="button"
          className="ghost ui-date-field-btn"
          aria-label="달력 열기"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? popId : undefined}
          onClick={() => (open ? close(null) : openPicker())}
        >
          <CalendarDays {...ICON} />
        </button>
      </div>
      {open && (
        <div
          ref={(el) => {
            popRef.current = el;
            if (el && !el.matches(':popover-open')) el.showPopover();
          }}
          id={popId}
          popover="manual"
          role="dialog"
          aria-label={`${label} 고르기`}
          className="ui-dp-pop"
          style={/** @type {any} */ ({ positionAnchor: anchor })}
          onKeyDown={onPopKey}
        >
          <div className="ui-dp-head">
            <span className="ui-dp-title" aria-live="polite">
              {formatYearMonth(month)}
            </span>
            <button
              type="button"
              className="ghost"
              aria-label="이전 달"
              onClick={() => setMonth(shiftMonth(month, -1))}
            >
              <ChevronLeft {...ICON} />
            </button>
            <button
              type="button"
              className="ghost"
              aria-label="다음 달"
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              <ChevronRight {...ICON} />
            </button>
          </div>
          <MonthGrid
            month={month}
            today={today}
            label={formatYearMonth(month)}
            className="ui-dp-grid"
            headClassName="ui-dp-dow"
            cellProps={(date) => ({ 'aria-selected': date === value })}
            renderDay={(date, { outside, isToday, weekday }) => {
              // 포커스 받을 칸은 하나(키보드로 옮긴 날, 보이는 달 밖이면 그달 1일)
              const tabTarget = focusDate.slice(0, 7) === month ? focusDate : `${month}-01`;
              return (
                <button
                  type="button"
                  className={`ui-dp-day${outside ? ' out' : ''}${isToday ? ' today' : ''}${date === value ? ' selected' : ''}${weekday === 0 ? ' sun' : ''}`}
                  data-date={date}
                  tabIndex={date === tabTarget ? 0 : -1}
                  aria-label={`${formatFullDate(date)}${isToday ? '(오늘)' : ''}`}
                  aria-current={isToday ? 'date' : undefined}
                  onClick={() => choose(date)}
                >
                  {Number(date.slice(8))}
                </button>
              );
            }}
          />
          <div className="ui-dp-foot">
            <button type="button" className="ghost" onClick={() => choose(today)}>
              오늘
            </button>
            <button type="button" className="ghost" onClick={() => choose('')}>
              지우기
            </button>
          </div>
        </div>
      )}
    </>
  );
}
