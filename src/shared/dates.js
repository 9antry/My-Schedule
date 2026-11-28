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
