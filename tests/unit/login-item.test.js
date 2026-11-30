// PC를 켤 때 자동 실행 검사(v0.2 9단계).
import { describe, expect, it } from 'vitest';
import { HIDDEN_ARG, createLoginItem, startsHidden } from '../../src/main/login-item.js';

/** 가짜 Electron app(로그인 항목) */
function fakeApp() {
  const calls = [];
  let on = false;
  return {
    calls,
    getLoginItemSettings: (o) => {
      calls.push(['get', o]);
      return { openAtLogin: on };
    },
    setLoginItemSettings: (o) => {
      calls.push(['set', o]);
      on = o.openAtLogin;
    },
  };
}

describe('자동 실행', () => {
  it('--hidden으로 켜지면 창 없이 시작한다', () => {
    expect(startsHidden(['My-Schedule.exe', HIDDEN_ARG])).toBe(true);
    expect(startsHidden(['My-Schedule.exe'])).toBe(false);
  });

  it('Windows 설치본은 --hidden과 앱 ID 이름으로 로그인 항목을 켜고 끈다', () => {
    const app = fakeApp();
    const item = createLoginItem({ app, packaged: true, platform: 'win32', name: 'com.x' });
    expect(item.get()).toEqual({ openAtLogin: false, canSetLogin: true });
    expect(item.set(true)).toBe(true);
    expect(app.calls[1]).toEqual(['set', { args: ['--hidden'], name: 'com.x', openAtLogin: true }]);
    expect(item.get()).toEqual({ openAtLogin: true, canSetLogin: true });
  });

  it('개발 실행·Mac은 바꿀 수 없다. 개발 실행의 검사는 메모리 흉내를 쓴다', () => {
    const app = fakeApp();
    const dev = createLoginItem({ app, packaged: false, platform: 'win32', name: 'com.x' });
    expect(dev.get()).toEqual({ openAtLogin: false, canSetLogin: false });
    expect(dev.set(true)).toBe(false);
    const mac = createLoginItem({ app, packaged: true, platform: 'darwin', name: 'com.x' });
    expect(mac.get().canSetLogin).toBe(false);
    expect(app.calls).toEqual([]);

    const fake = createLoginItem({
      app,
      packaged: false,
      env: { MY_SCHEDULE_TEST_LOGIN: 'fake' },
      name: 'com.x',
    });
    expect(fake.set(true)).toBe(true);
    expect(fake.get()).toEqual({ openAtLogin: true, canSetLogin: true });
    expect(app.calls).toEqual([]);
    // 설치본에서는 검사용 흉내를 무시한다
    const packaged = createLoginItem({
      app,
      packaged: true,
      platform: 'win32',
      env: { MY_SCHEDULE_TEST_LOGIN: 'fake' },
      name: 'com.x',
    });
    packaged.get();
    expect(app.calls).toHaveLength(1);
  });
});
