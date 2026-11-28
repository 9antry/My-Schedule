// 검토 수정 1-2 화면 검사: 창 크기를 바꾸면 배치가 바뀐다(사이드바 자동 접힘·겹침, 상세 패널 겹침, 목록 열 줄이기, 최소 창 크기).
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { makeDataDir, openApp } from './helpers.js';

let dataDir;
test.beforeEach(() => {
  dataDir = makeDataDir();
});
test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const nav = (page) => page.getByRole('navigation', { name: '메뉴' });

/** 창의 내용 영역 크기를 바꾼다. */
async function resize(app, page, width, height = 760) {
  await app.evaluate(
    ({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h),
    [width, height],
  );
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
}

const navWidth = (page) => nav(page).evaluate((el) => Math.round(el.getBoundingClientRect().width));
const cssOf = (locator, prop) =>
  locator.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

test('창이 좁아지면 사이드바가 자동으로 접히고, 펴면 본문 위에 겹친다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await resize(app, page, 1200);
    expect(await navWidth(page)).toBe(232);

    await resize(app, page, 820);
    await expect(page.locator('.app')).toHaveClass(/sidebar-collapsed/);
    expect(await navWidth(page)).toBeLessThan(80);

    // 펴면 본문 위에 겹쳐 띄우고, 메뉴를 고르면 다시 접힌다
    await nav(page).getByRole('button', { name: '메뉴 펴기' }).click();
    await expect(page.locator('.app')).toHaveClass(/sidebar-overlay/);
    expect(await cssOf(nav(page), 'position')).toBe('absolute');
    await nav(page)
      .getByRole('button', { name: /전체 업무/ })
      .click();
    await expect(page.locator('.app')).toHaveClass(/sidebar-collapsed/);
    await expect(page.getByRole('heading', { level: 1, name: '전체 업무' })).toBeVisible();

    // 자동 접힘은 저장된 접기 상태를 바꾸지 않는다: 넓히면 다시 펼쳐진다
    await resize(app, page, 1200);
    await expect(page.locator('.app')).not.toHaveClass(/sidebar-collapsed/);
    expect(await navWidth(page)).toBe(232);
  } finally {
    await app.close();
  }
});

test('중간 너비에서는 상세 패널이 겹치고, 좁으면 목록 줄의 열을 줄인다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await nav(page)
      .getByRole('button', { name: /전체 업무/ })
      .click();
    await page.getByRole('button', { name: '새 업무' }).click();
    const form = page.getByRole('form', { name: '새 업무' });
    await form.getByLabel('제목').fill('반응형 확인 업무');
    await form.getByRole('button', { name: '만들기' }).click();
    const detail = page.getByRole('complementary', { name: '업무 상세' });
    await expect(detail).toBeVisible();

    await resize(app, page, 1200);
    expect(await cssOf(detail, 'position')).toBe('static');
    await resize(app, page, 1000);
    expect(await cssOf(detail, 'position')).toBe('absolute');
    await page.getByRole('button', { name: '닫기' }).click();

    const row = page.getByRole('list', { name: '업무 목록' }).getByRole('listitem').first();
    await resize(app, page, 1000);
    await expect(row.locator('.prio')).toBeVisible();
    await resize(app, page, 820);
    await expect(row.locator('.prio')).toBeHidden();
    await expect(row.getByTestId('task-project')).toBeAttached();
    expect(await cssOf(row.getByTestId('task-project'), 'display')).not.toBe('none');
    await resize(app, page, 660);
    expect(await cssOf(row.getByTestId('task-project'), 'display')).toBe('none');
    await expect(row.getByText('반응형 확인 업무')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('최소 창 크기는 640 × 480이다', async () => {
  const { app } = await openApp(dataDir);
  try {
    const size = await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setSize(400, 300);
      return { size: win.getSize(), min: win.getMinimumSize() };
    });
    expect(size.min).toEqual([640, 480]);
    expect(size.size[0]).toBeGreaterThanOrEqual(640);
    expect(size.size[1]).toBeGreaterThanOrEqual(480);
  } finally {
    await app.close();
  }
});
