// 좁은 창의 캘린더 기본 보기 검사(사용자 요청 "좁은 창에서는 일 보기로 보여줘").
// 기준은 사이드바가 자동으로 접히는 너비(900px 미만)와 같다.
// - 좁은 창에서 처음 열면 일 보기
// - 넓은 창에서 좁아지면 일 보기로 바꾸고, 다시 넓어지면 바꾸기 전 보기로 돌린다
// - 사용자가 직접 고른 보기는 그대로 둔다(넓어져도 되돌리지 않는다)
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

/** 창의 내용 영역 크기를 바꾼다. */
async function resize(app, page, width, height) {
  await app.evaluate(
    ({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h),
    [width, height],
  );
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
}

const modeButton = (page, name) => page.getByRole('button', { name: `${name} 보기`, exact: true });
const expectMode = (page, name) =>
  expect(modeButton(page, name)).toHaveAttribute('aria-pressed', 'true');

/** 좁은 창에서는 사이드바가 겹침 메뉴라 펼친 뒤 메뉴를 누른다 */
async function goMainNarrow(page) {
  await page.getByRole('button', { name: '메뉴 펴기' }).click();
  await goTo(page, '메인');
}

test('좁은 창에서 처음 열면 일 보기이고, 직접 고른 보기는 넓어져도 그대로다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await resize(app, page, 640, 480);
    await goMainNarrow(page);
    await expectMode(page, '일');
    await expect(page.getByRole('region', { name: /일 보기$/ })).toBeVisible();

    await modeButton(page, '주').click();
    await expectMode(page, '주');
    await resize(app, page, 1200, 800);
    await expectMode(page, '주');
  } finally {
    await app.close();
  }
});

test('넓은 창에서 좁아지면 일 보기로 바꾸고, 다시 넓어지면 바꾸기 전 보기로 돌린다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await resize(app, page, 1200, 800);
    await goTo(page, '메인');
    await expectMode(page, '월');
    await resize(app, page, 899, 700);
    await expectMode(page, '일');
    await resize(app, page, 900, 700);
    await expectMode(page, '월');

    // 주 보기를 고른 뒤 좁아졌다 넓어지면 주 보기로 돌아온다
    await modeButton(page, '주').click();
    await resize(app, page, 700, 600);
    await expectMode(page, '일');
    await resize(app, page, 1200, 800);
    await expectMode(page, '주');
  } finally {
    await app.close();
  }
});
