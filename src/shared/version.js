// 버전 비교(업데이트 확인). 'v0.1.0'·'0.1.0' 모두 받는다. 형식은 <주>.<부>.<수>(P10),
// 뒤에 붙은 '-beta.1' 같은 표시가 있으면 같은 번호의 정식 버전보다 낮게 본다.

/**
 * @param {string} version
 * @returns {{ parts: [number, number, number], pre: string } | null} 형식이 틀리면 null
 */
export function parseVersion(version) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(String(version ?? '').trim());
  if (!m) return null;
  return { parts: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] || '' };
}

/**
 * candidate가 current보다 새 버전인지. 둘 중 하나라도 형식이 틀리면 false(업데이트를 권하지 않는다).
 * @param {string} candidate 받을 수 있는 버전(예: GitHub 최신 Release)
 * @param {string} current 설치된 버전
 * @returns {boolean}
 */
export function isNewerVersion(candidate, current) {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i += 1) {
    if (a.parts[i] !== b.parts[i]) return a.parts[i] > b.parts[i];
  }
  // 번호가 같으면 정식 버전이 표시 붙은 버전보다 새 버전이다
  if (!a.pre && b.pre) return true;
  if (a.pre && b.pre) return a.pre > b.pre;
  return false;
}

/**
 * 화면 표시용 'v0.1.0'
 * @param {string} version
 * @returns {string}
 */
export function displayVersion(version) {
  const v = String(version ?? '').trim();
  return v.startsWith('v') ? v : `v${v}`;
}
