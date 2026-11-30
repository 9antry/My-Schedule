// D15 5단계 화면 검사: 월 보기·고른 날 목록·"오늘"·사이드바 건수에 시간 일정과 반복 회차, 지난 시간 일정 숨김(Q10),
// 반복 회차를 열어 범위 선택 창으로 고치기·지우기(4단계 창의 화면 검사).
// 날짜는 검사 PC의 오늘을 기준으로 만든다. 캡처는 test-results/calendar-events/에 남긴다(Git 제외 폴더).
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { goTo, makeDataDir, openApp } from './helpers.js';

const CAPTURE_DIR = 'test-results/calendar-events';

let dataDir;
test.beforeEach(() => {
  dataDir = makeDataDir();
  fs.mkdirSync(CAPTURE_DIR, { recursive: true });
});
test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const nav = (page) => page.getByRole('navigation', { name: '메뉴' });

/** 화면 모드를 바꾸고, 색 전환이 끝날 때까지 기다린다. */
async function setTheme(app, page, theme) {
  await page.evaluate((t) => window.api.ui.setPref('theme', t), theme);
  await expect
    .poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors))
    .toBe(theme === 'dark');
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
}

/**
 * 오늘 기준 견본을 만든다: 매주 오늘 요일 23:00 반복 회의(오늘 시작), 오늘 종일 일정, 어제 끝난 일정, 할 일 하나.
 * 반복 회의를 23:00으로 두어 검사 도중 "지난 회차"가 되지 않게 한다.
 * @returns {Promise<{ today: string, plus7: string, yesterday: string, weekly: any }>}
 */
async function seed(page) {
  return page.evaluate(async () => {
    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const now = new Date();
    const today = fmt(now);
    const plus7 = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
    const yesterday = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    const code = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][now.getDay()];
    const t = window.api.tasks;
    const weekly = await t.create({
      title: '주간 회의',
      startAt: `${today}T23:00`,
      endAt: `${today}T23:30`,
      location: '3층 회의실',
      rrule: `FREQ=WEEKLY;BYDAY=${code}`,
    });
    await t.create({ title: '워크숍', startAt: today, endAt: today, allDay: true });
    await t.create({
      title: '지난 미팅',
      startAt: `${yesterday}T10:00`,
      endAt: `${yesterday}T11:00`,
    });
    await t.create({ title: '보고서 제출', dueDate: today });
    return { today, plus7, yesterday, weekly };
  });
}

test('월 보기 날짜 칸과 고른 날 목록에 시간 일정·반복 회차가 나온다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const { today } = await seed(page);
    await page.reload();
    await goTo(page, '메인');
    const cell = page.locator(`[data-date="${today}"]`);
    await expect(cell).toHaveAttribute('aria-label', /시간 일정 2건, 예정 0건, 마감 1건/);
    await expect(cell).toContainText('워크숍');
    await expect(cell).toContainText('23:00주간 회의 ↻');

    const events = page.getByRole('region', { name: '시간 일정' });
    const rows = events.getByRole('listitem');
    await expect(rows).toHaveCount(2);
    // 종일 먼저, 그다음 시각 순
    await expect(rows.nth(0)).toContainText('종일');
    await expect(rows.nth(0)).toContainText('워크숍');
    await expect(rows.nth(1)).toContainText('23:00–23:30');
    await expect(rows.nth(1)).toContainText('↻ 매주');
    await expect(rows.nth(1)).toContainText('3층 회의실');

    await setTheme(app, page, 'light');
    await page.screenshot({ path: `${CAPTURE_DIR}/month-light.png` });
    await setTheme(app, page, 'dark');
    await page.screenshot({ path: `${CAPTURE_DIR}/month-dark.png` });
  } finally {
    await app.close();
  }
});

test('반복 회차를 열어 "이 일정만" 고치고, "이 일정과 이후 일정"을 지운다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const { today, plus7, weekly } = await seed(page);
    await page.reload();
    await goTo(page, '메인');
    const events = page.getByRole('region', { name: '시간 일정' });
    await events.getByRole('button', { name: /주간 회의/ }).click();

    const detail = page.getByRole('form', { name: '일정 상세' });
    await expect(detail.getByText(/반복 일정의 .+ 회차입니다/)).toBeVisible();
    await detail.getByLabel('제목').fill('주간 회의(장소 변경)');
    await detail.getByLabel('장소').fill('2층');
    await detail.getByRole('button', { name: '저장' }).click();

    const dialog = page.getByRole('dialog', { name: '반복 일정을 고칩니다' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('radio', { name: /이 일정만/ })).toBeChecked();
    await expect(dialog.getByRole('radio', { name: /이 일정만/ })).toBeFocused();
    await setTheme(app, page, 'light');
    await page.screenshot({ path: `${CAPTURE_DIR}/scope-dialog-light.png` });
    await setTheme(app, page, 'dark');
    await page.screenshot({ path: `${CAPTURE_DIR}/scope-dialog-dark.png` });
    // Enter로 확인(기본 "이 일정만")
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('이 회차만 바꿨습니다.')).toBeVisible();

    const titles = () =>
      page.evaluate(
        ([a, b]) =>
          window.api.tasks
            .occurrences(a, b)
            .then((l) =>
              l.filter((o) => !o.allDay).map((o) => [o.startAt.slice(0, 10), o.title, o.location]),
            ),
        [today, plus7],
      );
    expect(await titles()).toEqual([
      [today, '주간 회의(장소 변경)', '2층'],
      [plus7, '주간 회의', '3층 회의실'],
    ]);

    // 같은 회차를 다시 열어 "이 일정과 이후 일정" 지우기 → 첫 회차라 반복 전체가 휴지통으로
    await events.getByRole('button', { name: /주간 회의\(장소 변경\)/ }).click();
    await page
      .getByRole('form', { name: '일정 상세' })
      .getByRole('button', { name: '지우기' })
      .click();
    const del = page.getByRole('dialog', { name: '반복 일정을 지웁니다' });
    await del.getByRole('radio', { name: /이 일정과 이후 일정/ }).check();
    await del.getByRole('button', { name: '지우기' }).click();
    await expect(del).toHaveCount(0);
    expect(await titles()).toEqual([]);
    const trash = await page.evaluate(() => window.api.tasks.listDeleted());
    expect(trash.map((t) => t.id)).toEqual([weekly.id]);
  } finally {
    await app.close();
  }
});

test('"취소"·Escape는 아무것도 바꾸지 않는다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const { today, plus7 } = await seed(page);
    await page.reload();
    await goTo(page, '메인');
    await page
      .getByRole('region', { name: '시간 일정' })
      .getByRole('button', { name: /주간 회의/ })
      .click();
    const detail = page.getByRole('form', { name: '일정 상세' });
    await detail.getByLabel('제목').fill('바뀌면 안 됨');
    await detail.getByRole('button', { name: '저장' }).click();
    const dialog = page.getByRole('dialog', { name: '반복 일정을 고칩니다' });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    // 상세는 열린 채 적은 내용이 남는다
    await expect(detail.getByLabel('제목')).toHaveValue('바뀌면 안 됨');
    await detail.getByRole('button', { name: '저장' }).click();
    await dialog.getByRole('button', { name: '취소' }).click();
    const occ = await page.evaluate(([a, b]) => window.api.tasks.occurrences(a, b), [today, plus7]);
    expect(occ.filter((o) => !o.allDay).every((o) => o.title === '주간 회의')).toBe(true);
  } finally {
    await app.close();
  }
});

test('"오늘" 화면 맨 위에 오늘 시간 일정, 사이드바 "오늘"에 일정 수(Q8)', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await seed(page);
    await page.reload();
    await goTo(page, '오늘');
    const section = page.getByRole('region', { name: '오늘 시간 일정' });
    await expect(section.getByRole('heading')).toHaveText('오늘 시간 일정 2건');
    await expect(section.getByRole('listitem')).toHaveCount(2);
    // 챙길 일정: 오늘 할 일 1 + 오늘 시간 일정 2
    await expect(page.getByText('챙길 일정 3건')).toBeVisible();
    await expect(nav(page).getByRole('button', { name: /오늘/ })).toContainText('일정 2');
    await setTheme(app, page, 'light');
    await page.screenshot({ path: `${CAPTURE_DIR}/today-light.png` });
    await setTheme(app, page, 'dark');
    await page.screenshot({ path: `${CAPTURE_DIR}/today-dark.png` });
  } finally {
    await app.close();
  }
});

test('전체 일정은 끝난 시간 일정을 기본으로 숨기고 "지난 시간 일정 포함"으로 보인다(Q10)', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await seed(page);
    await page.reload();
    await goTo(page, /전체 일정/);
    const list = page.getByRole('list', { name: '일정 목록' });
    await expect(list.getByRole('listitem')).toHaveCount(3);
    await expect(list).not.toContainText('지난 미팅');
    // 건수에서도 뺀다
    await expect(nav(page).getByRole('button', { name: /전체 일정/ })).toContainText('3');
    // 시간 일정 줄은 완료 체크 대신 시계 표시와 시각·반복 요약을 보인다(Q1)
    const weeklyRow = list.getByRole('listitem').filter({ hasText: '주간 회의' });
    await expect(weeklyRow.getByRole('checkbox')).toHaveCount(0);
    await expect(weeklyRow).toContainText('↻ 매주');

    await page.getByRole('checkbox', { name: '지난 시간 일정 포함' }).check();
    await expect(list.getByRole('listitem')).toHaveCount(4);
    await expect(list).toContainText('지난 미팅');
  } finally {
    await app.close();
  }
});
