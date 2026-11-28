// 업무 날짜 다루기. 업무 날짜는 시간대 없는 로컬 날짜 문자열 'YYYY-MM-DD'다(계획 4.3).

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * 'YYYY-MM-DD' 형식이고 실제 있는 날짜인지 본다(예: 2026-02-30은 아니다).
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidDateString(value) {
  if (typeof value !== 'string') return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = m.slice(1).map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/**
 * 이 PC의 로컬 날짜를 'YYYY-MM-DD'로 돌려준다.
 * @param {Date} [now]
 * @returns {string}
 */
export function localDateString(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/**
 * 날짜에 n일을 더한다.
 * @param {string} date 'YYYY-MM-DD'
 * @param {number} days
 * @returns {string}
 */
export function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * 두 날짜 사이의 날 수(a - b).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function diffDays(a, b) {
  const toUtc = (s) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(a) - toUtc(b)) / 86400000);
}

/**
 * 'M월 D일' 형식으로 보여 준다.
 * @param {string} date
 * @returns {string}
 */
export function formatMonthDay(date) {
  if (!date) return '';
  const [, m, d] = date.split('-').map(Number);
  return `${m}월 ${d}일`;
}

/**
 * PC 로컬 날짜 'YYYY-MM-DD'의 0시를 ISO 시각(UTC)으로 바꾼다. 완료 시각(completed_at)과 비교할 때 쓴다.
 * @param {string} date
 * @returns {string}
 */
export function localDayStartIso(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toISOString();
}

/**
 * ISO 시각을 PC 로컬 날짜 'YYYY-MM-DD'로 바꾼다.
 * @param {string} iso
 * @returns {string}
 */
export function localDateOf(iso) {
  return localDateString(new Date(iso));
}

// ── 달력 계산(메인 업무 캘린더·날짜 고르기 팝업이 같이 쓴다. v0.2 일정 화면에서도 쓴다) ──

/** 요일 이름(일요일부터) */
export const WEEKDAYS = Object.freeze(['일', '월', '화', '수', '목', '금', '토']);

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * 날짜의 요일 번호(0 = 일요일).
 * @param {string} date 'YYYY-MM-DD'
 * @returns {number}
 */
export function weekdayOf(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * 달('YYYY-MM')의 6주(42칸) 날짜 목록. 일요일부터 시작하고 앞뒤 달 날짜로 채운다.
 * @param {string} month
 * @returns {string[]}
 */
export function monthGrid(month) {
  const start = `${month}-01`;
  const lead = weekdayOf(start);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i - lead));
}

/**
 * 달을 n개월 옮긴다.
 * @param {string} month 'YYYY-MM'
 * @param {number} n
 * @returns {string}
 */
export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
}

/**
 * 달의 날 수.
 * @param {string} month 'YYYY-MM'
 * @returns {number}
 */
export function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * 날짜를 n개월 옮긴다. 옮긴 달에 그 날이 없으면 그달 마지막 날(1월 31일 + 1개월 → 2월 28·29일).
 * @param {string} date 'YYYY-MM-DD'
 * @param {number} n
 * @returns {string}
 */
export function addMonths(date, n) {
  const month = shiftMonth(date.slice(0, 7), n);
  return `${month}-${pad2(Math.min(Number(date.slice(8)), daysInMonth(month)))}`;
}

/**
 * 'YYYY-MM'을 '2026년 11월'로 보여 준다.
 * @param {string} month
 * @returns {string}
 */
export function formatYearMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return `${y}년 ${m}월`;
}

/**
 * 'YYYY-MM-DD'를 '11월 28일 토요일'로 보여 준다.
 * @param {string} date
 * @returns {string}
 */
export function formatLongDate(date) {
  return `${formatMonthDay(date)} ${WEEKDAYS[weekdayOf(date)]}요일`;
}

/**
 * 'YYYY-MM-DD'를 '2026년 11월 28일 토요일'로 보여 준다(화면 낭독기용 전체 날짜).
 * @param {string} date
 * @returns {string}
 */
export function formatFullDate(date) {
  return `${Number(date.slice(0, 4))}년 ${formatLongDate(date)}`;
}
