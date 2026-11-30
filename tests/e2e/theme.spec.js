// 화면 모드 검사: 설정에서 라이트·다크·시스템 따르기를 고르고, 다시 켜도 유지되며, 창 배경색도 맞춘다.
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

const pageBg = (page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
const windowBg = (app) =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].getBackgroundColor().toLowerCase(),
  );

test('설정에서 다크로 바꾸면 바로 바뀌고, 다시 켜도 유지된다. 라이트로 돌릴 수 있다', async () => {
  let { app, page } = await openApp(dataDir);
  try {
    await goTo(page, '설정');
    const group = page.getByRole('radiogroup', { name: '화면 모드' });
    // 기본은 시스템 따르기
    await expect(group.getByRole('radio', { name: '시스템 따르기' })).toBeChecked();

    await group.getByText('다크').click();
    await expect(group.getByRole('radio', { name: '다크' })).toBeChecked();
    await expect.poll(() => pageBg(page)).toBe('rgb(23, 25, 28)');
    expect(await windowBg(app)).toBe('#17191c');
    expect(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('dark');
  } finally {
    await app.close();
  }

  ({ app, page } = await openApp(dataDir));
  try {
    // 다시 켜도 다크(창 배경색도 처음부터 다크)
    expect(await windowBg(app)).toBe('#17191c');
    await expect.poll(() => pageBg(page)).toBe('rgb(23, 25, 28)');
    await goTo(page, '설정');
    const group = page.getByRole('radiogroup', { name: '화면 모드' });
    await expect(group.getByRole('radio', { name: '다크' })).toBeChecked();

    await group.getByText('라이트').click();
    await expect.poll(() => pageBg(page)).toBe('rgb(255, 255, 255)');
    expect(await windowBg(app)).toBe('#ffffff');
  } finally {
    await app.close();
  }
});
