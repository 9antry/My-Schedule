// 단계 2 화면 검사: 메뉴 전환, 스켈레톤 표시·교체, 불러오기 실패 안내.
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { goTo, makeDataDir, openApp } from './helpers.js';

let dataDir;
test.beforeEach(() => {
  dataDir = makeDataDir();
});
test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('사이드바 메뉴로 화면을 바꾼다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const nav = page.getByRole('navigation', { name: '메뉴' });
    await expect(nav.getByRole('button', { name: '오늘' })).toHaveAttribute('aria-current', 'page');
    for (const name of ['전체 업무', '휴지통', '설정']) {
      await goTo(page, name);
      await expect(nav.getByRole('button', { name })).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    }
  } finally {
    await app.close();
  }
});

test('불러오기가 늦으면 스켈레톤을 보였다가 데이터로 바꾼다', async () => {
  const { app, page } = await openApp(dataDir, { MY_SCHEDULE_TEST_IPC_DELAY_MS: '1200' });
  try {
    await goTo(page, '설정');
    await expect(page.locator('section.settings').getByTestId('skeleton')).toBeVisible();
    await expect(page.locator('section.settings')).toHaveAttribute('aria-busy', 'true');
    await expect(page.getByTestId('app-version')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('section.settings').getByTestId('skeleton')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('불러오기가 빠르면 스켈레톤을 띄우지 않는다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    // 스켈레톤이 한 번이라도 붙는지 화면에서 지켜본다.
    await page.evaluate(() => {
      window.__skeletonSeen = false;
      new MutationObserver(() => {
        if (document.querySelector('[data-testid="skeleton"]')) window.__skeletonSeen = true;
      }).observe(document.body, { childList: true, subtree: true });
    });
    await goTo(page, '설정');
    await expect(page.getByTestId('app-version')).toBeVisible();
    expect(await page.evaluate(() => window.__skeletonSeen)).toBe(false);
  } finally {
    await app.close();
  }
});

test('불러오기에 실패하면 스켈레톤 대신 오류 안내를 보인다', async () => {
  const { app, page } = await openApp(dataDir, {
    MY_SCHEDULE_TEST_IPC_DELAY_MS: '600',
    MY_SCHEDULE_TEST_IPC_FAIL: 'app:getInfo',
  });
  try {
    await goTo(page, '설정');
    await expect(page.locator('section.settings').getByTestId('skeleton')).toBeVisible();
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('데이터를 불러오지 못했습니다');
    await expect(page.locator('section.settings').getByTestId('skeleton')).toHaveCount(0);
    await expect(alert.getByRole('button', { name: '다시 불러오기' })).toBeVisible();
  } finally {
    await app.close();
  }
});
