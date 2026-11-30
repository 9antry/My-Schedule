// 단계 0 화면 검사: 창이 뜨고, 보안 설정과 네트워크 차단이 적용되는지 확인한다.
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import { launchApp, makeDataDir } from './helpers.js';

/** @type {import('@playwright/test').ElectronApplication} */
let app;
/** @type {import('@playwright/test').Page} */
let page;
let dataDir;

test.beforeAll(async () => {
  dataDir = makeDataDir();
  app = await launchApp(dataDir);
  page = await app.firstWindow();
});

test.afterAll(async () => {
  await app?.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('창이 뜨고 preload API로 앱 정보를 받는다', async () => {
  await expect(page.getByRole('navigation', { name: '메뉴' })).toBeVisible();
  await page.getByRole('button', { name: '설정' }).click();
  await expect(page.getByTestId('app-version')).toHaveText(/^\d+\.\d+\.\d+$/);
  await expect(page.getByTestId('data-dir')).toHaveText(dataDir);
});

test('창의 보안 설정이 켜져 있다', async () => {
  const prefs = await app.evaluate(({ BrowserWindow }) => {
    const p = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();
    return {
      contextIsolation: p.contextIsolation,
      sandbox: p.sandbox,
      nodeIntegration: p.nodeIntegration,
    };
  });
  expect(prefs).toEqual({ contextIsolation: true, sandbox: true, nodeIntegration: false });
});

test('화면에는 Node API가 없고 window.api만 열려 있다', async () => {
  const exposed = await page.evaluate(() => ({
    require: typeof window.require,
    process: typeof window.process,
    apiKeys: Object.keys(window.api),
    updateKeys: Object.keys(window.api.update),
  }));
  expect(exposed).toEqual({
    require: 'undefined',
    process: 'undefined',
    apiKeys: [
      'app',
      'update',
      'tasks',
      'reminders',
      'projects',
      'sections',
      'appWindow',
      'ui',
      'tags',
      'backup',
    ],
    // 업데이트는 좁은 API만 연다(확인·받기·취소·설치·릴리스 페이지·진행률 듣기)
    updateKeys: ['check', 'download', 'cancel', 'install', 'openReleasePage', 'onProgress'],
  });
});

test('화면에 CSP가 적용되어 있다', async () => {
  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(csp).toContain("default-src 'self'");
});

test('화면에서 http 요청을 보낼 수 없다', async () => {
  // 외부로 요청을 보내지 않도록 이 PC 안의 임시 서버로 확인한다.
  let hits = 0;
  const server = http.createServer((_req, res) => {
    hits += 1;
    res.end('ok');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const result = await page.evaluate(async (url) => {
      try {
        await fetch(url);
        return 'loaded';
      } catch {
        return 'blocked';
      }
    }, `http://127.0.0.1:${port}/`);
    expect(result).toBe('blocked');
    expect(hits).toBe(0);
  } finally {
    server.close();
  }
});

test('메인 프로세스에서도 http 요청이 막힌다', async () => {
  // CSP가 아닌 세션 차단(security.js)이 동작하는지 따로 확인한다.
  let hits = 0;
  const server = http.createServer((_req, res) => {
    hits += 1;
    res.end('ok');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const result = await app.evaluate(async ({ net }, url) => {
      try {
        await net.fetch(url);
        return 'loaded';
      } catch {
        return 'blocked';
      }
    }, `http://127.0.0.1:${port}/`);
    expect(result).toBe('blocked');
    expect(hits).toBe(0);
  } finally {
    server.close();
  }
});

test('새 창을 열 수 없다', async () => {
  await page.evaluate(() => window.open('about:blank'));
  const count = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  expect(count).toBe(1);
});
