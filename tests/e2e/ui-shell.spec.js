// 단계 2 화면 검사: 메뉴 전환, 스켈레톤 표시·교체, 불러오기 실패 안내.
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { applyTheme, expectHoverBackground, goTo, makeDataDir, openApp } from './helpers.js';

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
    for (const name of ['전체 일정', '휴지통', '설정']) {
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

test('배경은 흰색이고, 메뉴 줄·주 버튼은 마우스를 올리면 색이 바뀐다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    // 색 값은 라이트 모드 기준이다(검사 PC가 다크 모드여도 같게). 적용과 색 전환이 끝난 뒤 읽는다
    await applyTheme(app, page, 'light');
    const bg = (locator) => locator.evaluate((el) => getComputedStyle(el).backgroundColor);
    const nav = page.getByRole('navigation', { name: '메뉴' });
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor),
    ).toBe('rgb(255, 255, 255)');
    expect(await bg(nav)).toBe('rgb(255, 255, 255)');

    // 메뉴 줄: 기본 → 마우스 오버, 선택된 줄은 다른 색
    const all = nav.getByRole('button', { name: /전체 일정/ });
    const before = await bg(all);
    await expectHoverBackground(all, 'rgb(241, 244, 248)');
    expect(before).not.toBe('rgb(241, 244, 248)');
    await page.mouse.move(600, 500);
    // 선택된 줄 색(마우스를 치운 뒤 전환이 끝나기를 기다린다)
    await expect
      .poll(() => bg(nav.getByRole('button', { name: '오늘' })))
      .toBe('rgb(232, 238, 251)');

    // 주 버튼
    await all.click();
    const newTask = page.getByRole('button', { name: '새 일정' });
    await expectHoverBackground(newTask, 'rgb(40, 83, 185)');
  } finally {
    await app.close();
  }
});
