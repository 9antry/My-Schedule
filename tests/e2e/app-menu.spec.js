// 창 위 메뉴 막대 숨김 검사(Windows).
// - 앱 메뉴가 없고, Alt를 눌러도 메뉴 막대가 나오지 않는다
// - 메뉴가 없어도 제목·설명 칸에서 전체 선택·복사·잘라내기·붙여넣기·실행 취소가 된다
// - 설치본(MY_SCHEDULE_E2E_EXE)에서는 개발자 도구·새로 고침 단축키가 막히고, 개발 실행(out/)에서는 된다
// 캡처는 test-results/app-menu/에 남긴다(Git 제외 폴더).
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { goTo, makeDataDir, openApp } from './helpers.js';

const CAPTURE_DIR = 'test-results/app-menu';

let dataDir;
test.beforeEach(() => {
  dataDir = makeDataDir();
  fs.mkdirSync(CAPTURE_DIR, { recursive: true });
});
test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

/** 메인 프로세스에서 본 메뉴 상태 */
const menuState = (app) =>
  app.evaluate(({ BrowserWindow, Menu }) => {
    const [win] = BrowserWindow.getAllWindows();
    return {
      appMenu: Menu.getApplicationMenu() !== null,
      visible: win.isMenuBarVisible(),
      autoHide: win.isMenuBarAutoHide(),
    };
  });

test.skip(process.platform !== 'win32', 'Windows 기준 검사');

test('메뉴 막대가 없고 Alt를 눌러도 나오지 않는다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    expect(await menuState(app)).toEqual({ appMenu: false, visible: false, autoHide: false });
    for (const k of ['Alt', 'Alt', 'F10']) {
      await page.keyboard.press(k);
      expect(await menuState(app)).toEqual({ appMenu: false, visible: false, autoHide: false });
    }
    await page.screenshot({ path: `${CAPTURE_DIR}/window.png` });
  } finally {
    await app.close();
  }
});

test('메뉴 없이도 제목·설명 칸에서 편집 단축키가 된다', async () => {
  const { app, page } = await openApp(dataDir);
  // 검사가 시스템 클립보드를 쓰므로 끝나면 원래 내용으로 돌려놓는다
  const saved = await app.evaluate(({ clipboard }) => clipboard.readText());
  try {
    await goTo(page, /전체 일정/);
    await page.getByRole('button', { name: '새 일정' }).click();
    const form = page.getByRole('form', { name: '새 일정' });
    const title = form.getByLabel('제목');
    const desc = form.getByLabel('설명');

    await title.click();
    await page.keyboard.type('회의 준비');
    // 전체 선택 → 복사 → 설명 칸에 붙여넣기
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Control+C');
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe('회의 준비');
    await desc.click();
    await page.keyboard.press('Control+V');
    await expect(desc).toHaveValue('회의 준비');

    // 잘라내기 → 칸이 비고, 다시 붙여넣으면 돌아온다
    await title.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Control+X');
    await expect(title).toHaveValue('');
    await page.keyboard.press('Control+V');
    await expect(title).toHaveValue('회의 준비');

    // 실행 취소·다시 실행
    await desc.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' 자료');
    await expect(desc).toHaveValue('회의 준비 자료');
    await page.keyboard.press('Control+Z');
    await expect(desc).not.toHaveValue('회의 준비 자료');
    await page.keyboard.press('Control+Y');
    await expect(desc).toHaveValue('회의 준비 자료');
    await page.screenshot({ path: `${CAPTURE_DIR}/edit-shortcuts.png` });
  } finally {
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), saved);
    await app.close();
  }
});

/**
 * 운영체제 키 입력처럼 메인 프로세스에서 창에 키를 보낸다.
 * Playwright 키보드(CDP)는 before-input-event·메뉴 단축키를 거치지 않아 이 검사에는 쓸 수 없다.
 */
const sendKey = (app, keyCode, modifiers = []) =>
  app.evaluate(
    ({ BrowserWindow }, [k, m]) => {
      const wc = BrowserWindow.getAllWindows()[0].webContents;
      wc.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: m });
      wc.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: m });
    },
    [keyCode, modifiers],
  );

test('설치본은 개발자 도구·새로 고침 단축키가 막히고, 개발 실행은 된다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const packaged = await app.evaluate(({ app: a }) => a.isPackaged);
    const devtools = () =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].webContents.isDevToolsOpened(),
      );
    // 새로 고침되면 이 표시가 사라진다
    const probe = () => page.evaluate(() => window.__menuProbe);
    await page.evaluate(() => (window.__menuProbe = 1));

    if (packaged) {
      for (const [k, m] of [['F12'], ['I', ['control', 'shift']], ['R', ['control']], ['F5']]) {
        await sendKey(app, k, m);
      }
      // 단축키가 처리될 틈을 준다
      await page.waitForTimeout(1000);
      expect(await devtools()).toBe(false);
      expect(await probe()).toBe(1);
    } else {
      await sendKey(app, 'F12');
      await expect.poll(devtools).toBe(true);
      await sendKey(app, 'I', ['control', 'shift']);
      await expect.poll(devtools).toBe(false);
      await Promise.all([page.waitForEvent('load'), sendKey(app, 'R', ['control'])]);
      expect(await probe()).toBeUndefined();
      await page.getByRole('navigation', { name: '메뉴' }).waitFor();
    }
  } finally {
    await app.close();
  }
});
