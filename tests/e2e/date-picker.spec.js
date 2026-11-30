// 날짜 고르기(DatePicker) 화면 검사: 달력 열기·고르기, 키보드 이동, 직접 입력, 지우기, 오늘, Escape.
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

/** 이 PC 로컬 날짜 'YYYY-MM-DD' */
function localToday() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * 새 일정 양식을 열고 시작일 칸·달력 버튼을 돌려준다.
 * @param {import('@playwright/test').Page} page
 */
async function openNewForm(page) {
  await goTo(page, '전체 일정');
  await page.getByRole('button', { name: '새 일정' }).click();
  const form = page.getByRole('form', { name: '새 일정' });
  const start = form.getByLabel('시작일', { exact: true });
  const openBtn = form.getByRole('button', { name: '달력 열기' }).first();
  return { form, start, openBtn };
}

test('달력을 열어 날짜를 고르고, 다음 달로 넘겨 고른다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const { form, start, openBtn } = await openNewForm(page);
    await start.fill('2030-01-10');

    await openBtn.click();
    const dialog = page.getByRole('dialog', { name: '시작일 고르기' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('2030년 1월')).toBeVisible();
    // 고른 날 표시와 포커스
    const picked = dialog.getByRole('button', { name: '2030년 1월 10일 목요일' });
    await expect(picked).toBeFocused();
    await expect(dialog.getByRole('gridcell', { selected: true })).toHaveCount(1);

    await dialog.getByRole('button', { name: '2030년 1월 15일 화요일' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(start).toHaveValue('2030-01-15');
    await expect(start).toBeFocused();

    await openBtn.click();
    await dialog.getByRole('button', { name: '다음 달' }).click();
    await expect(dialog.getByText('2030년 2월')).toBeVisible();
    await dialog.getByRole('button', { name: '2030년 2월 3일 일요일' }).click();
    await expect(start).toHaveValue('2030-02-03');

    // 바깥을 누르면 닫힌다
    await openBtn.click();
    await expect(dialog).toBeVisible();
    await form.getByLabel('제목').click();
    await expect(dialog).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('키보드: 화살표로 날, PageUp/Down으로 달을 옮기고 Enter로 고른다. Escape는 팝업만 닫는다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const { form, start, openBtn } = await openNewForm(page);
    await start.fill('2030-01-31');
    await openBtn.click();
    const dialog = page.getByRole('dialog', { name: '시작일 고르기' });
    await expect(dialog.getByRole('button', { name: '2030년 1월 31일 목요일' })).toBeFocused();

    await page.keyboard.press('ArrowRight');
    await expect(dialog.getByRole('button', { name: '2030년 2월 1일 금요일' })).toBeFocused();
    await expect(dialog.getByText('2030년 2월')).toBeVisible();
    await page.keyboard.press('ArrowUp');
    await expect(dialog.getByRole('button', { name: '2030년 1월 25일 금요일' })).toBeFocused();
    await page.keyboard.press('PageDown');
    await expect(dialog.getByRole('button', { name: '2030년 2월 25일 월요일' })).toBeFocused();
    await page.keyboard.press('PageUp');
    await page.keyboard.press('PageUp');
    await expect(dialog.getByRole('button', { name: '2029년 12월 25일 화요일' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(start).toHaveValue('2029-12-25');

    // Escape: 팝업만 닫고 상세(새 일정 양식)는 남는다. 포커스는 달력 버튼으로
    await openBtn.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(form).toBeVisible();
    await expect(openBtn).toBeFocused();
    await expect(start).toHaveValue('2029-12-25');

    // 입력 칸에서 아래 화살표로도 펼친다
    await start.focus();
    await page.keyboard.press('ArrowDown');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(form).toBeVisible();
  } finally {
    await app.close();
  }
});

test('직접 입력·지우기·오늘 바로가기, 저장하면 값이 남는다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const { form, start, openBtn } = await openNewForm(page);
    await form.getByLabel('제목').fill('날짜 고르기 확인');

    // 다 적지 못한 값은 칸을 떠나면 되돌린다
    await start.fill('2030-01');
    await form.getByLabel('제목').click();
    await expect(start).toHaveValue('');

    // 오늘 바로가기(오늘 칸은 aria-current)
    await openBtn.click();
    const dialog = page.getByRole('dialog', { name: '시작일 고르기' });
    await expect(dialog.locator('[aria-current="date"]')).toHaveCount(1);
    await dialog.getByRole('button', { name: '오늘', exact: true }).click();
    await expect(start).toHaveValue(localToday());

    // 지우기
    await openBtn.click();
    await dialog.getByRole('button', { name: '지우기' }).click();
    await expect(start).toHaveValue('');

    // 마감일 직접 입력 후 저장
    await form.getByLabel('마감일', { exact: true }).fill('2030-03-05');
    await form.getByRole('button', { name: '만들기' }).click();
    const detail = page.getByRole('form', { name: '일정 상세' });
    await expect(detail).toBeVisible();
    await expect(detail.getByLabel('마감일', { exact: true })).toHaveValue('2030-03-05');
    await expect(detail.getByLabel('시작일', { exact: true })).toHaveValue('');
  } finally {
    await app.close();
  }
});
