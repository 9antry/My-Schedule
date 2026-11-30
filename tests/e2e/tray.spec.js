// v0.2 6단계 화면 검사: 트레이 상주, 창 닫기(X) → 숨김, 처음 닫을 때 한 번 안내, 트레이 메뉴 열기·종료.
// OS 트레이는 화면 검사로 누를 수 없어 메인의 메뉴 항목 click을 직접 부른다(계획 4.8).
// 알림은 가로챈다(MY_SCHEDULE_TEST_NOTIFY=capture).
import { _electron as electron, expect, test } from '@playwright/test';
import fs from 'node:fs';
import { goTo, makeDataDir, openApp } from './helpers.js';

const CAPTURE_DIR = 'test-results/tray';
const env = { MY_SCHEDULE_TEST_NOTIFY: 'capture', MY_SCHEDULE_TEST_NOW: '2030-03-04T09:00' };

let dataDir;
test.beforeEach(() => {
  dataDir = makeDataDir();
  fs.mkdirSync(CAPTURE_DIR, { recursive: true });
});
test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const closeWindow = (app) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
const windowState = (app) =>
  app.evaluate(({ BrowserWindow }) => {
    const wins = BrowserWindow.getAllWindows();
    return { count: wins.length, visible: wins[0]?.isVisible() ?? false };
  });
const notices = (app) =>
  app.evaluate(() =>
    globalThis.__myScheduleTest.notifications
      .filter((n) => n.kind === 'notice')
      .map(({ title, body, silent }) => ({ title, body, silent })),
  );
// 앱이 준비되기 전에는 검사용 고리가 없어 null
const trayState = (app) => app.evaluate(() => globalThis.__myScheduleTest?.tray.state() ?? null);
const trayClick = (app, id) =>
  app.evaluate((_e, item) => globalThis.__myScheduleTest.tray.click(item), id);

test('창을 닫으면 트레이로 숨기고 처음에만 안내한다. 트레이 메뉴로 다시 연다', async () => {
  const { app, page } = await openApp(dataDir, env);
  try {
    await page.evaluate(() =>
      window.api.tasks.create({
        title: '주간 회의',
        startAt: '2030-03-04T10:00',
        endAt: '2030-03-04T11:00',
      }),
    );
    await expect
      .poll(() => trayState(app))
      .toEqual({
        exists: true,
        tooltip: 'My-Schedule — 다음 알림 오늘 09:50 주간 회의',
        labels: ['My-Schedule 열기', '다음 알림: 오늘 09:50 주간 회의', '종료'],
      });

    await closeWindow(app);
    await expect.poll(() => windowState(app)).toEqual({ count: 1, visible: false });
    expect(await notices(app)).toEqual([
      {
        title: 'My-Schedule은 트레이에서 계속 실행됩니다',
        body: '알림을 계속 받습니다. 끝내려면 작업 표시줄의 My-Schedule 아이콘을 오른쪽 클릭하고 "종료"를 누르세요.',
        silent: true,
      },
    ]);

    // 숨긴 동안에도 알림은 뜬다
    await app.evaluate(() => globalThis.__myScheduleTest.advance(50.1 * 60 * 1000));
    await expect
      .poll(
        async () =>
          (await app.evaluate(() => globalThis.__myScheduleTest.notifications)).filter(
            (n) => n.kind === 'event',
          ).length,
      )
      .toBe(1);

    await trayClick(app, 'open');
    await expect.poll(() => windowState(app)).toEqual({ count: 1, visible: true });

    // 두 번째로 닫을 때는 안내하지 않는다
    await closeWindow(app);
    await expect.poll(() => windowState(app)).toEqual({ count: 1, visible: false });
    expect(await notices(app)).toHaveLength(1);
    await trayClick(app, 'open');
    await expect.poll(() => windowState(app)).toEqual({ count: 1, visible: true });
  } finally {
    await app.close();
  }
});

test('트레이 메뉴 "종료"는 앱을 끝낸다(창 닫기에 막히지 않는다)', async () => {
  const { app } = await openApp(dataDir, env);
  const closed = app.waitForEvent('close');
  await trayClick(app, 'quit');
  await closed;
});

test('설정에서 "앱 종료"를 고르면 창을 닫을 때 앱이 끝난다', async () => {
  const { app, page } = await openApp(dataDir, env);
  await goTo(page, /설정/);
  const block = page.getByRole('region', { name: '창과 시작' });
  const group = block.getByRole('radiogroup', { name: '창을 닫으면(X)' });
  await expect(group.getByRole('radio', { name: '트레이로 숨김' })).toBeChecked();
  await block.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${CAPTURE_DIR}/settings-window.png` });
  await group.getByRole('radio', { name: '앱 종료' }).check();
  await expect(block).toContainText('앱이 꺼져 있는 동안에는 알림이 뜨지 않습니다');
  expect(await page.evaluate(() => window.api.appWindow.getPrefs())).toMatchObject({
    closeToTray: false,
  });
  const closed = app.waitForEvent('close');
  await closeWindow(app);
  await closed;
});

test('PC를 켤 때 자동 실행: 개발 실행에서는 막혀 있고, 검사 흉내로는 켜고 끌 수 있다', async () => {
  const dev = await openApp(dataDir, env);
  try {
    await goTo(dev.page, /설정/);
    const login = dev.page.getByRole('switch', { name: 'PC를 켤 때 자동으로 실행' });
    await expect(login).toBeDisabled();
    await expect(login).toHaveAttribute('aria-checked', 'false');
    await expect(dev.page.getByRole('region', { name: '창과 시작' })).toContainText(
      '설치된 앱에서만 됩니다',
    );
    await dev.page.getByRole('region', { name: '창과 시작' }).scrollIntoViewIfNeeded();
    await dev.page.screenshot({ path: `${CAPTURE_DIR}/settings-login-dev.png` });
  } finally {
    await dev.app.close();
  }

  const { app, page } = await openApp(dataDir, { ...env, MY_SCHEDULE_TEST_LOGIN: 'fake' });
  try {
    await goTo(page, /설정/);
    const login = page.getByRole('switch', { name: 'PC를 켤 때 자동으로 실행' });
    await expect(login).toBeEnabled();
    await login.click();
    await expect(login).toHaveAttribute('aria-checked', 'true');
    expect(await page.evaluate(() => window.api.appWindow.getPrefs())).toEqual({
      closeToTray: true,
      openAtLogin: true,
      canSetLogin: true,
    });
  } finally {
    await app.close();
  }
});

test('자동 실행(--hidden)으로 켜지면 창 없이 트레이로 시작하고, 트레이 "열기"로 창을 연다', async () => {
  const exe = process.env.MY_SCHEDULE_E2E_EXE;
  const app = await electron.launch({
    ...(exe ? { executablePath: exe, args: ['--hidden'] } : { args: ['.', '--hidden'] }),
    env: { ...process.env, MY_SCHEDULE_DATA_DIR: dataDir, ...env },
    colorScheme: 'no-override',
  });
  try {
    await expect.poll(() => trayState(app).then((s) => s?.exists ?? false)).toBe(true);
    expect(await windowState(app)).toEqual({ count: 0, visible: false });
    const opened = app.waitForEvent('window');
    await trayClick(app, 'open');
    const page = await opened;
    await page.getByRole('navigation', { name: '메뉴' }).waitFor();
    await expect.poll(() => windowState(app)).toEqual({ count: 1, visible: true });
  } finally {
    await app.close();
  }
});
