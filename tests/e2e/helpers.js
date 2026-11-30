// 화면 검사 공용 도구. 앱은 항상 임시 데이터 폴더로 실행한다(실제 데이터 보호).
import { _electron as electron, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * 검사용 빈 데이터 폴더를 만든다.
 * @returns {string}
 */
export function makeDataDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'my-schedule-e2e-'));
}

/**
 * 정식 빌드(out/)를 지정한 데이터 폴더로 실행한다.
 * @param {string} dataDir
 * @param {Record<string, string>} [extraEnv] 검사용 환경 변수(IPC 지연·실패 등)
 * @returns {Promise<import('@playwright/test').ElectronApplication>}
 */
export function launchApp(dataDir, extraEnv = {}) {
  // MY_SCHEDULE_E2E_EXE를 주면 그 설치본 실행 파일(dist/win-unpacked/My-Schedule.exe)로 돌린다
  const exe = process.env.MY_SCHEDULE_E2E_EXE;
  return electron.launch({
    ...(exe ? { executablePath: exe, args: [] } : { args: ['.'] }),
    env: { ...process.env, MY_SCHEDULE_DATA_DIR: dataDir, ...extraEnv },
    // 화면 모드는 앱(nativeTheme)이 정한다. Playwright의 라이트 모드 흉내는 끈다.
    colorScheme: 'no-override',
  });
}

/**
 * 앱을 띄우고 첫 창이 준비될 때까지 기다린다.
 * @param {string} dataDir
 * @param {Record<string, string>} [extraEnv]
 * @returns {Promise<{ app: import('@playwright/test').ElectronApplication, page: import('@playwright/test').Page }>}
 */
export async function openApp(dataDir, extraEnv) {
  const app = await launchApp(dataDir, extraEnv);
  const page = await app.firstWindow();
  await page.getByRole('navigation', { name: '메뉴' }).waitFor();
  return { app, page };
}

/**
 * 사이드바 메뉴를 누른다.
 * @param {import('@playwright/test').Page} page
 * @param {string} name
 */
export async function goTo(page, name) {
  await page.getByRole('navigation', { name: '메뉴' }).getByRole('button', { name }).click();
}

/**
 * SQLite 파일 머리말에서 user_version(스키마 버전)을 읽는다. 앱을 닫은 뒤에 읽는다.
 * 검사 쪽 Node에서는 Electron용 better-sqlite3를 열 수 없어 파일 머리말을 직접 읽는다.
 * @param {string} dbFile
 * @returns {number}
 */
export function readUserVersion(dbFile) {
  const fd = fs.openSync(dbFile, 'r');
  try {
    const buf = Buffer.alloc(4);
    fs.readSync(fd, buf, 0, 4, 60);
    return buf.readUInt32BE(0);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * 화면 모드를 바꾸고, 앱(nativeTheme)에 적용되고 색 전환(120ms)이 끝날 때까지 기다린다.
 * 바로 색을 읽으면 바뀌는 도중 값을 읽는다.
 * @param {import('@playwright/test').ElectronApplication} app
 * @param {import('@playwright/test').Page} page
 * @param {'light' | 'dark'} theme
 */
export async function applyTheme(app, page, theme) {
  await page.evaluate((t) => window.api.ui.setPref('theme', t), theme);
  await expect
    .poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors))
    .toBe(theme === 'dark');
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
}

/**
 * 마우스를 올렸을 때의 배경색을 기다린다. 기다리는 동안 매번 다시 올린다.
 * 한 번만 올리면, 그 사이 다시 그려지거나 위치가 바뀐 요소에서 오버 상태가 풀려 기본 색을 읽는다.
 * @param {import('@playwright/test').Locator} locator
 * @param {string} color 'rgb(…)'
 */
export async function expectHoverBackground(locator, color) {
  await expect
    .poll(async () => {
      await locator.hover();
      return locator.evaluate((el) => getComputedStyle(el).backgroundColor);
    })
    .toBe(color);
}
