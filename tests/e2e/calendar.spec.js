// 검토 수정 3 화면 검사: "메인" 일정 캘린더. 기본 선택은 오늘, 칸 건수, 날짜를 고르면 예정·마감·완료 일정.
// v0.2: 예정 = 그날 시작한 미완료, 마감 = 그날 마감인 미완료(시작도 같은 날이면 마감에만),
// 완료 = 마감일에 센 완료 일정. 완료하면 예정·마감에서 빠진다.
// 캡처는 test-results/calendar/에 남긴다(Git 제외).
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { goTo, makeDataDir, openApp } from './helpers.js';

const CAPTURE_DIR = 'test-results/calendar';
let dataDir;
test.beforeEach(() => {
  dataDir = makeDataDir();
});
test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

/** 이 PC 기준 오늘에서 n일 더한 날짜 'YYYY-MM-DD' */
function dayFromToday(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 전체 일정 화면에서 일정을 만든다. */
async function createTask(page, title, { startDate, dueDate }) {
  await page.getByRole('button', { name: '새 일정' }).click();
  const form = page.getByRole('form', { name: '새 일정' });
  await form.getByLabel('제목').fill(title);
  if (startDate) await form.getByLabel('시작일').fill(startDate);
  if (dueDate) await form.getByLabel('마감일').fill(dueDate);
  await form.getByRole('button', { name: '만들기' }).click();
  await expect(page.getByRole('form', { name: '일정 상세' })).toBeVisible();
  await page.getByRole('button', { name: '닫기' }).click();
}

test('메인 캘린더: 오늘이 골라져 있고, 칸에 예정·마감·완료 건수, 날짜를 고르면 일정을 나눠 보인다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const today = dayFromToday(0);
    const later = dayFromToday(3);
    await goTo(page, /전체 일정/);
    await createTask(page, '오늘 시작 기획', { startDate: today, dueDate: later });
    await createTask(page, '오늘 마감 보고', { dueDate: today });
    await createTask(page, '오늘 끝낼 정산', { dueDate: today });
    await createTask(page, '하루짜리 점검', { startDate: today, dueDate: today });
    // 사용자 예: 오늘 시작 ~ 사흘 뒤 마감을 오늘 완료 → 오늘 예정·사흘 뒤 마감에서 빠지고 사흘 뒤 완료
    await createTask(page, '오늘 시작 조사', { startDate: today, dueDate: later });
    for (const title of ['오늘 끝낼 정산', '오늘 시작 조사']) {
      await page.getByLabel(`${title} 완료로 표시`).check();
      await expect(page.getByLabel(`${title} 완료로 표시`)).toBeChecked();
    }

    await page
      .getByRole('navigation', { name: '메뉴' })
      .getByRole('button', { name: '메인' })
      .click();
    const todayCell = page.locator(`[data-date="${today}"]`);
    await expect(todayCell).toHaveAttribute('aria-pressed', 'true');
    // 하루짜리(시작=마감)는 마감에만. 끝낸 정산은 마감에서 빠지고 완료로, 끝낸 조사는 오늘 칸에 없다
    await expect(todayCell).toHaveAttribute(
      'aria-label',
      /\(오늘\), 시간 일정 0건, 예정 1건, 마감 2건, 완료 1건$/,
    );
    await expect(todayCell).toContainText('예정 1');
    await expect(todayCell).toContainText('마감 2');
    await expect(todayCell).toContainText('완료 1');
    await expect(page.locator('.cal-legend')).toContainText('그날 시작하는 일정');

    const planned = page.getByRole('region', { name: '예정 일정' });
    const due = page.getByRole('region', { name: '마감 일정' });
    const done = page.getByRole('region', { name: '완료 일정' });
    await expect(planned.getByRole('listitem')).toHaveCount(1);
    await expect(planned).toContainText('오늘 시작 기획');
    // 예정·마감에는 미완료만 있다
    await expect(due.getByRole('listitem')).toHaveCount(2);
    await expect(due).not.toContainText('오늘 끝낼 정산');
    await expect(planned).not.toContainText('오늘 시작 조사');
    await expect(done.getByRole('listitem')).toHaveCount(1);
    await expect(done).toContainText('오늘 끝낼 정산');
    // 완료 날짜는 로컬 날짜로 보인다(한국 0~9시에 끝내도 UTC 전날로 보이지 않는다)
    const [, m, d] = today.split('-').map(Number);
    await expect(done).toContainText(`${m}월 ${d}일 완료`);
    fs.mkdirSync(CAPTURE_DIR, { recursive: true });
    await page.screenshot({ path: `${CAPTURE_DIR}/month-labels.png`, fullPage: true });
    await done.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${CAPTURE_DIR}/day-lists.png` });

    // 다른 날 고르기(다음 달이면 다음 달로 넘긴 뒤)
    if (later.slice(0, 7) !== today.slice(0, 7)) {
      await page.getByRole('button', { name: '다음 달' }).click();
    }
    await page.locator(`[data-date="${later}"]`).first().click();
    await expect(page.locator(`[data-date="${later}"]`).first()).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(due.getByRole('listitem')).toHaveCount(1);
    await expect(due).toContainText('오늘 시작 기획');
    await expect(planned.getByText('이날 시작하는 일정이 없습니다.')).toBeVisible();
    // 오늘 끝낸 조사는 마감일인 사흘 뒤에 완료로 센다
    await expect(page.locator(`[data-date="${later}"]`).first()).toHaveAttribute(
      'aria-label',
      /예정 0건, 마감 1건, 완료 1건$/,
    );
    await expect(done.getByRole('listitem')).toHaveCount(1);
    await expect(done).toContainText('오늘 시작 조사');

    // 오늘로 돌아오기
    await page.getByRole('main').getByRole('button', { name: '오늘', exact: true }).click();
    await expect(todayCell).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await app.close();
  }
});

test('범례는 칩만 보이고, 마우스를 올리거나 포커스하면 설명이 안내 문구로 보인다(좁은 창·다크 포함)', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    // 라이트 모드부터 본다(검사 PC의 시스템 모드와 상관없이)
    await app.evaluate(({ nativeTheme }) => {
      nativeTheme.themeSource = 'light';
    });
    await page
      .getByRole('navigation', { name: '메뉴' })
      .getByRole('button', { name: '메인' })
      .click();
    const legend = page.getByRole('group', { name: '표시 뜻' });
    const items = legend.locator('.cal-legend-item');
    await expect(items).toHaveCount(3);
    // 설명 글은 늘 보이지 않는다
    for (const tip of await page.getByRole('tooltip', { includeHidden: true }).all()) {
      await expect(tip).toBeHidden();
    }
    const tips = {
      예정: '그날 시작하는 일정',
      마감: '그날까지 끝낼 일정',
      완료: '그날 마감이었던 완료 일정',
    };
    for (const [word, text] of Object.entries(tips)) {
      const item = items.filter({ has: page.locator('.cal-chip', { hasText: word }) });
      // 화면 읽기 프로그램은 칩 설명을 읽는다
      await expect(item).toHaveAccessibleDescription(text);
      await item.hover();
      await expect(page.getByRole('tooltip', { name: text })).toBeVisible();
    }
    // 앞 칩의 안내가 다 사라진 뒤 찍는다
    await expect(page.getByRole('tooltip', { name: tips.마감 })).toBeHidden();
    fs.mkdirSync(CAPTURE_DIR, { recursive: true });
    await page.screenshot({ path: `${CAPTURE_DIR}/legend-hover.png` });

    // 키보드 포커스로도 보인다
    await page.mouse.move(400, 600);
    await expect(page.getByRole('tooltip', { name: tips.완료 })).toBeHidden();
    await page.getByRole('button', { name: '새 일정' }).focus();
    await page.keyboard.press('Tab');
    await expect(items.first()).toBeFocused();
    await expect(page.getByRole('tooltip', { name: tips.예정 })).toBeVisible();

    // 다크 모드
    await app.evaluate(({ nativeTheme }) => {
      nativeTheme.themeSource = 'dark';
    });
    await expect
      .poll(() => page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches))
      .toBe(true);
    // 색 바뀜 전환이 끝난 뒤 찍는다(날짜 칸이 다크 바탕 --sheet)
    await expect
      .poll(() =>
        page.evaluate(() => getComputedStyle(document.querySelector('.cal-day')).backgroundColor),
      )
      .toBe('rgb(30, 33, 37)');
    await page.screenshot({ path: `${CAPTURE_DIR}/legend-focus-dark.png` });

    // 좁은 창: 범례가 보이고 안내가 창 안에 들어온다
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setContentSize(640, 480),
    );
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(640);
    await page.getByRole('button', { name: '월 보기', exact: true }).click();
    await items.filter({ has: page.locator('.cal-chip.done') }).hover();
    const tip = page.getByRole('tooltip', { name: tips.완료 });
    await expect(tip).toBeVisible();
    const box = await tip.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(640);
    await page.screenshot({ path: `${CAPTURE_DIR}/legend-hover-narrow-dark.png` });
  } finally {
    await app.close();
  }
});

test('응답이 늦으면 캘린더 칸과 목록에 스켈레톤을 보였다가 바꾼다', async () => {
  const { app, page } = await openApp(dataDir, { MY_SCHEDULE_TEST_IPC_DELAY_MS: '900' });
  try {
    await page
      .getByRole('navigation', { name: '메뉴' })
      .getByRole('button', { name: '메인' })
      .click();
    await expect(page.getByRole('list', { name: '고른 날 일정 불러오는 중' })).toBeVisible();
    await expect(page.locator('.cal-grid[aria-busy="true"]')).toBeVisible();
    await expect(page.getByText('이날 마감인 일정이 없습니다.')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.cal-grid[aria-busy="true"]')).toHaveCount(0);
  } finally {
    await app.close();
  }
});
