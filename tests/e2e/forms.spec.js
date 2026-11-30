// 폼 요소 모던 스타일 검사: 선택 상자(펼친 목록까지 앱 모양), 체크 상자(완료는 초록, 나머지는 파랑),
// 늘어나는 글 상자(날짜 고르기는 date-picker.spec.js). 라이트·다크 양쪽에서 색을 본다.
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

/** @param {import('@playwright/test').Locator} el */
const bg = (el) => el.evaluate((e) => getComputedStyle(e).backgroundColor);

test('선택 상자는 앱 모양 목록으로 펼쳐지고, 마우스·키보드로 고를 수 있다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await page.evaluate(() => window.api.ui.setPref('theme', 'light'));
    await goTo(page, '전체 일정');
    const status = page.getByRole('search').getByLabel('상태');
    expect(await status.evaluate((e) => getComputedStyle(e).appearance)).toBe('base-select');

    // 마우스: 펼친 목록에서 고른다
    await status.click();
    await expect.poll(() => status.evaluate((e) => e.matches(':open'))).toBe(true);
    const picker = await status.evaluate((e) => {
      const s = getComputedStyle(e, '::picker(select)');
      return { radius: s.borderTopLeftRadius, bg: s.backgroundColor };
    });
    expect(picker).toEqual({ radius: '12px', bg: 'rgb(255, 255, 255)' });
    await page.getByRole('option', { name: '진행' }).click();
    await expect(status).toHaveValue('doing');
    await expect.poll(() => status.evaluate((e) => e.matches(':open'))).toBe(false);

    // 키보드: 펼치고 화살표로 옮겨 Enter
    await status.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => status.evaluate((e) => e.matches(':open'))).toBe(true);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(status).toHaveValue('done');

    // 상세의 선택 상자 목록을 Escape로 닫으면 목록만 닫히고 상세는 남는다. 한 번 더 누르면 상세가 닫힌다
    await page.getByRole('button', { name: '새 일정' }).click();
    const form = page.getByRole('form', { name: '새 일정' });
    const prio = form.getByLabel('우선순위');
    await prio.click();
    await expect.poll(() => prio.evaluate((e) => e.matches(':open'))).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(() => prio.evaluate((e) => e.matches(':open'))).toBe(false);
    await expect(form).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(form).toHaveCount(0);

    // selectOption도 그대로 된다
    await status.selectOption('');
    await expect(status).toHaveValue('');
  } finally {
    await app.close();
  }
});

test('체크 상자는 일정 완료만 초록, 나머지는 파랑이다(라이트·다크)', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await page.evaluate(() => window.api.ui.setPref('theme', 'light'));
    await goTo(page, '전체 일정');
    await page.getByRole('button', { name: '새 일정' }).click();
    const form = page.getByRole('form', { name: '새 일정' });
    await form.getByLabel('제목').fill('체크 상자 색 보기');
    await form.getByRole('button', { name: '만들기' }).click();
    await expect(page.getByRole('form', { name: '일정 상세' })).toBeVisible();

    const done = page.getByLabel('체크 상자 색 보기 완료로 표시');
    const includeDone = page.getByLabel('완료 포함');
    expect(await done.evaluate((e) => getComputedStyle(e).appearance)).toBe('none');
    // 만들기 직후 목록이 다시 불러와지는 동안 누르면 줄이 새로 그려져 체크가 풀릴 수 있어, 체크될 때까지 다시 누른다
    await expect(async () => {
      await done.check({ timeout: 1000 });
    }).toPass();
    await includeDone.check();
    await expect.poll(() => bg(done)).toBe('rgb(43, 107, 79)');
    await expect.poll(() => bg(includeDone)).toBe('rgb(47, 95, 208)');

    await page.evaluate(() => window.api.ui.setPref('theme', 'dark'));
    await expect.poll(() => bg(done)).toBe('rgb(109, 193, 154)');
    await expect.poll(() => bg(includeDone)).toBe('rgb(126, 164, 246)');

    // 휴지통에서 고르는 체크는 파랑(만든 일정의 상세가 열려 있다)
    await page
      .getByRole('form', { name: '일정 상세' })
      .getByRole('button', { name: '휴지통으로 옮기기' })
      .click();
    await goTo(page, '휴지통');
    const pick = page.getByLabel('체크 상자 색 보기 고르기');
    await pick.check();
    await expect.poll(() => bg(pick)).toBe('rgb(126, 164, 246)');
  } finally {
    await app.close();
  }
});

test('설명 칸은 손잡이 없이 내용만큼 늘어난다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await goTo(page, '전체 일정');
    await page.getByRole('button', { name: '새 일정' }).click();
    const form = page.getByRole('form', { name: '새 일정' });

    const desc = form.getByLabel('설명');
    expect(await desc.evaluate((e) => getComputedStyle(e).resize)).toBe('none');
    const before = await desc.evaluate((e) => e.offsetHeight);
    await desc.fill(Array.from({ length: 12 }, (_, i) => `${i + 1}째 줄`).join('\n'));
    await expect.poll(() => desc.evaluate((e) => e.offsetHeight)).toBeGreaterThan(before);
  } finally {
    await app.close();
  }
});
