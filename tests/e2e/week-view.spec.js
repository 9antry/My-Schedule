// D15 6단계 화면 검사: 캘린더 주·일 보기(직접 구현).
// 날짜 머리·종일 줄(종일 일정, 할 일 마감)·겹침 배치·일정 열기·빈 칸에서 새 일정·이전/다음·머리 눌러 일 보기·최소 창.
// 날짜는 검사 PC의 오늘을 기준으로 만든다. 캡처는 test-results/week-view/에 남긴다(Git 제외 폴더).
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { goTo, makeDataDir, openApp } from './helpers.js';

const CAPTURE_DIR = 'test-results/week-view';

let dataDir;
test.beforeEach(() => {
  dataDir = makeDataDir();
  fs.mkdirSync(CAPTURE_DIR, { recursive: true });
});
test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

/** 화면 모드를 바꾸고, 색 전환이 끝날 때까지 기다린다. */
async function setTheme(app, page, theme) {
  await page.evaluate((t) => window.api.ui.setPref('theme', t), theme);
  await expect
    .poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors))
    .toBe(theme === 'dark');
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
}

/** 창의 내용 영역 크기를 바꾼다. */
async function resize(app, page, width, height) {
  await app.evaluate(
    ({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h),
    [width, height],
  );
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
}

/** 오늘 기준 견본: 겹치는 일정 둘, 매일 반복, 종일, 마감 할 일 */
async function seed(page) {
  return page.evaluate(async () => {
    const pad = (n) => String(n).padStart(2, '0');
    const d = new Date();
    const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const t = window.api.tasks;
    await t.create({
      title: '거래처 미팅',
      startAt: `${today}T13:00`,
      endAt: `${today}T14:00`,
      location: '본사',
    });
    await t.create({ title: '견적 설명', startAt: `${today}T13:30`, endAt: `${today}T15:00` });
    const daily = await t.create({
      title: '아침 회의',
      startAt: `${today}T09:00`,
      endAt: `${today}T09:30`,
      rrule: 'FREQ=DAILY;COUNT=3',
    });
    await t.create({ title: '워크숍', startAt: today, endAt: today, allDay: true });
    await t.create({ title: '보고서 제출', dueDate: today });
    return { today, dailyId: daily.id };
  });
}

const grid = (page) => page.getByRole('region', { name: /보기$/ });

test('주 보기: 7일 머리, 종일 줄, 겹친 일정은 열을 나눈다, 일정을 열면 회차 상세', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const { today } = await seed(page);
    await page.reload();
    await goTo(page, '메인');
    await page.getByRole('button', { name: '주 보기', exact: true }).click();
    await expect(page.getByRole('button', { name: '주 보기', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const g = grid(page);
    await expect(g.getByRole('button', { name: /이날만 보기$/ })).toHaveCount(7);
    await expect(g.getByRole('button', { name: /\(오늘\), 이날만 보기$/ })).toHaveCount(1);
    await expect(g.getByRole('button', { name: /^워크숍, .+ 종일$/ })).toBeVisible();
    await expect(g.getByRole('button', { name: /^할 일 마감: 보고서 제출/ })).toBeVisible();

    // 겹친 두 일정은 서로 다른 가로 위치·같은 너비
    const meet = g.getByRole('button', { name: /^거래처 미팅, .+ 13:00부터 14:00까지, 본사$/ });
    const quote = g.getByRole('button', { name: /^견적 설명, .+ 13:30부터 15:00까지$/ });
    const [a, b] = [await meet.boundingBox(), await quote.boundingBox()];
    expect(b.x).toBeGreaterThan(a.x + a.width / 2);
    expect(Math.abs(a.width - b.width)).toBeLessThan(2);

    // 반복 회차(3일)는 3칸에 나오고, 열면 회차 상세
    const daily = g.getByRole('button', { name: /^아침 회의, .+, 반복 매일, 3회$/ });
    expect(await daily.count()).toBeGreaterThanOrEqual(1);
    await daily.first().click();
    await expect(
      page.getByRole('form', { name: '일정 상세' }).getByText(/반복 일정의 .+ 회차입니다/),
    ).toBeVisible();
    await page.getByRole('button', { name: '닫기' }).click();

    for (const theme of ['light', 'dark']) {
      await setTheme(app, page, theme);
      await page.screenshot({ path: `${CAPTURE_DIR}/week-${theme}.png` });
    }
    // 날짜 머리를 누르면 그날 일 보기
    await g.getByRole('button', { name: /\(오늘\), 이날만 보기$/ }).click();
    await expect(page.getByRole('button', { name: '일 보기', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(grid(page).getByRole('button', { name: /이날만 보기$/ })).toHaveCount(1);
    for (const theme of ['light', 'dark']) {
      await setTheme(app, page, theme);
      await page.screenshot({ path: `${CAPTURE_DIR}/day-${theme}.png` });
    }
    expect(today).toBeTruthy();
  } finally {
    await app.close();
  }
});

test('빈 칸을 누르면 그 시각(30분 단위)에 새 일정, 이전·다음은 주·날 단위로 옮긴다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await page.reload();
    await goTo(page, '메인');
    await page.getByRole('button', { name: '일 보기', exact: true }).click();
    const col = page.locator('.tg-col').first();
    await col.scrollIntoViewIfNeeded();
    // 9시 30분 줄 조금 아래를 누른다(한 시간 48px)
    await col.click({ position: { x: 40, y: 48 * 9 + 30 } });
    const form = page.getByRole('form', { name: '새 일정' });
    await expect(form.getByRole('switch', { name: '시간 지정' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(form.getByLabel('시작 시각')).toHaveValue('09:30');
    await expect(form.getByLabel('종료 시각')).toHaveValue('10:30');
    await page.getByRole('button', { name: '닫기' }).click();

    const title = page.getByRole('heading', { level: 1 });
    const before = await title.textContent();
    await page.getByRole('button', { name: '다음 날' }).click();
    await expect(title).not.toHaveText(before);
    await page.getByRole('button', { name: '이전 날' }).click();
    await expect(title).toHaveText(before);
    await page.getByRole('button', { name: '주 보기', exact: true }).click();
    const week = await title.textContent();
    await page.getByRole('button', { name: '다음 주' }).click();
    await expect(title).not.toHaveText(week);
  } finally {
    await app.close();
  }
});

test('최소 창(640 × 480)에서 직접 고른 주 보기도 그려진다(캡처)', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await seed(page);
    await page.reload();
    // 좁은 창은 처음에 일 보기다(narrow-calendar.spec.js). 여기서는 사용자가 주 보기를 직접 고른다
    await resize(app, page, 640, 480);
    await page.getByRole('button', { name: '메뉴 펴기' }).click();
    await goTo(page, '메인');
    await page.getByRole('button', { name: '주 보기', exact: true }).click();
    await expect(grid(page).getByRole('button', { name: /이날만 보기$/ })).toHaveCount(7);
    for (const theme of ['light', 'dark']) {
      await setTheme(app, page, theme);
      await page.screenshot({ path: `${CAPTURE_DIR}/week-narrow-${theme}.png` });
    }
  } finally {
    await app.close();
  }
});
