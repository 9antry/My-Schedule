// PC를 켤 때 자동 실행(v0.2 9단계, 계획 docs/plans/9antry/2026-11-30-reminders-tray.md 4.7).
// - Windows 로그인 항목(레지스트리 HKCU Run)에 `--hidden`과 함께 넣는다. 그렇게 켜지면 창 없이 트레이에서 시작한다
// - 기본은 끔(Q6). 사용자가 설정에서 켠다
// - 설치본에서만 바꿀 수 있다. 개발 실행은 실행 파일이 electron.exe라 로그인 항목에 넣으면 안 된다
// - 검사 실행은 MY_SCHEDULE_TEST_LOGIN=fake로 메모리 흉내를 쓴다(설치본에서는 무시)
// - 제거할 때 로그인 항목은 build/installer.nsh가 지운다

/** 자동 실행으로 켜졌다는 표시(창 없이 트레이로 시작) */
export const HIDDEN_ARG = '--hidden';
export const TEST_LOGIN_ENV = 'MY_SCHEDULE_TEST_LOGIN';

/**
 * 창 없이 시작할지.
 * @param {string[]} argv
 */
export function startsHidden(argv) {
  return argv.includes(HIDDEN_ARG);
}

/**
 * @param {{
 *   app: Pick<import('electron').App, 'getLoginItemSettings' | 'setLoginItemSettings'>,
 *   packaged: boolean,
 *   env?: Record<string, string | undefined>,
 *   platform?: string,
 *   name: string,
 * }} deps
 * - name: Windows 레지스트리 값 이름(앱 ID와 같게 둔다. 제거 스크립트가 이 이름으로 지운다)
 */
export function createLoginItem({ app, packaged, env = {}, platform = process.platform, name }) {
  const fake = !packaged && env[TEST_LOGIN_ENV] === 'fake' ? { openAtLogin: false } : null;
  // Mac은 확인하지 못해(계획 4.9) Windows 설치본에서만 켠다
  const available = Boolean(fake) || (packaged && platform === 'win32');
  const options = { args: [HIDDEN_ARG], name };

  return {
    /** @returns {{ openAtLogin: boolean, canSetLogin: boolean }} */
    get() {
      if (fake) return { openAtLogin: fake.openAtLogin, canSetLogin: true };
      if (!available) return { openAtLogin: false, canSetLogin: false };
      return { openAtLogin: app.getLoginItemSettings(options).openAtLogin, canSetLogin: true };
    },
    /**
     * @param {boolean} openAtLogin
     * @returns {boolean} 바꿨으면 true, 바꿀 수 없는 실행이면 false
     */
    set(openAtLogin) {
      if (fake) {
        fake.openAtLogin = openAtLogin;
        return true;
      }
      if (!available) return false;
      app.setLoginItemSettings({ ...options, openAtLogin });
      return true;
    },
  };
}
