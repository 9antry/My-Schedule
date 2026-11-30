// D15 8단계 화면 검사: 주·일 보기에서 끌어서 옮기기·길이 바꾸기·Esc 취소, 키보드 대안(Alt+방향키),
// 반복 회차는 범위를 묻는다. 날짜는 검사 PC의 오늘 기준(주 보기가 오늘 주를 보인다).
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

/** 오늘 13:00~14:00 단발 일정과 매일 09:00~09:30 반복(3회) */
async function seed(page) {
  return page.evaluate(async () => {
    const pad = (n) => String(n).padStart(2, '0');
    const d = new Date();
    const fmt = (x) => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
    const today = fmt(d);
    const t = window.api.tasks;
    const meet = await t.create({
      title: '거래처 미팅',
      startAt: `${today}T13:00`,
      endAt: `${today}T14:00`,
    });
    const daily = await t.create({
      title: '아침 회의',
      startAt: `${today}T09:00`,
      endAt: `${today}T09:30`,
      rrule: 'FREQ=DAILY;COUNT=3',
    });
    return { today, meetId: meet.id, dailyId: daily.id };
  });
}

const getTask = (page, id) => page.evaluate((x) => window.api.tasks.get(x), id);

/** 일정 버튼의 가운데에서 dx·dy만큼 끈다 */
async function dragBy(page, locator, dx, dy, { from = 'center', escape = false } = {}) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  const x = box.x + box.width / 2;
  const y = from === 'bottom' ? box.y + box.height - 2 : box.y + Math.min(10, box.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  if (escape) await page.keyboard.press('Escape');
  await page.mouse.up();
}

test('일 보기: 끌어서 1시간 늦게, 아래 끝을 끌어 30분 늘린다, Esc는 취소', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const { today, meetId } = await seed(page);
    await page.reload();
    await goTo(page, '메인');
    await page.getByRole('button', { name: '일 보기', exact: true }).click();
    const meet = page.getByRole('button', { name: /^거래처 미팅, / });

    await dragBy(page, meet, 0, 48);
    await expect.poll(async () => (await getTask(page, meetId)).startAt).toBe(`${today}T14:00`);
    expect((await getTask(page, meetId)).endAt).toBe(`${today}T15:00`);
    await expect(
      page.getByText(/"거래처 미팅"을\(를\) .+ 14:00–15:00\(으\)로 옮겼습니다/),
    ).toBeVisible();
    // 다시 그린 뒤 옮긴 일정으로 포커스가 돌아온다
    await expect(page.getByRole('button', { name: /^거래처 미팅, / })).toBeFocused();

    await dragBy(page, page.getByRole('button', { name: /^거래처 미팅, / }), 0, 24, {
      from: 'bottom',
    });
    await expect.poll(async () => (await getTask(page, meetId)).endAt).toBe(`${today}T15:30`);
    expect((await getTask(page, meetId)).startAt).toBe(`${today}T14:00`);

    await dragBy(page, page.getByRole('button', { name: /^거래처 미팅, / }), 0, 96, {
      escape: true,
    });
    // Esc로 취소: 그대로이고 상세도 열리지 않는다
    expect((await getTask(page, meetId)).startAt).toBe(`${today}T14:00`);
    await expect(page.getByRole('form', { name: '일정 상세' })).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('주 보기: 반복 회차를 다른 날로 끌면 범위를 묻고 "이 일정만" 옮긴다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const { today, dailyId } = await seed(page);
    // 토요일이면 오늘 주에 다음 날이 없으므로 이 검사는 건너뛴다
    test.skip(new Date().getDay() === 6, '오늘이 토요일이면 주 보기에 다음 날 칸이 없다');
    await page.reload();
    await goTo(page, '메인');
    await page.getByRole('button', { name: '주 보기', exact: true }).click();
    const first = page.getByRole('button', { name: /^아침 회의, / }).first();
    const colWidth = (await page.locator('.tg-col').first().boundingBox()).width;
    await dragBy(page, first, colWidth, 0);
    const dialog = page.getByRole('dialog', { name: '반복 일정을 고칩니다' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: '저장' }).click();
    await expect(dialog).toHaveCount(0);
    const occ = await page.evaluate(
      (d) => {
        const [y, m, dd] = d[0].split('-').map(Number);
        const pad = (n) => String(n).padStart(2, '0');
        const plus = (n) => {
          const x = new Date(y, m - 1, dd + n);
          return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
        };
        return window.api.tasks
          .occurrences(d[0], plus(3))
          .then((l) => l.filter((o) => o.taskId === d[1]).map((o) => [o.recurrenceId, o.startAt]));
      },
      [today, dailyId],
    );
    // 오늘 회차는 다음 날 09:00으로 옮겨지고(원래 회차 표시는 그대로), 나머지 회차는 그대로
    const moved = occ.find((o) => o[0] === `${today}T09:00`);
    expect(moved[1].slice(11)).toBe('09:00');
    expect(moved[1].slice(0, 10)).not.toBe(today);
    expect(occ).toHaveLength(3);
    expect((await getTask(page, dailyId)).rrule).toBe('FREQ=DAILY;COUNT=3');
  } finally {
    await app.close();
  }
});

test('키보드 대안: Alt+↓ 15분 늦게, Alt+Shift+↑ 15분 짧게', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const { today, meetId } = await seed(page);
    await page.reload();
    await goTo(page, '메인');
    await page.getByRole('button', { name: '일 보기', exact: true }).click();
    await page.getByRole('button', { name: /^거래처 미팅, / }).focus();
    await page.keyboard.press('Alt+ArrowDown');
    await expect.poll(async () => (await getTask(page, meetId)).startAt).toBe(`${today}T13:15`);
    // 다시 그려 새 시각이 보이고 포커스가 돌아온 뒤에 다음 키를 누른다
    await expect(page.getByRole('button', { name: /^거래처 미팅, .+ 13:15부터/ })).toBeFocused();
    await page.keyboard.press('Alt+Shift+ArrowUp');
    await expect.poll(async () => (await getTask(page, meetId)).endAt).toBe(`${today}T14:00`);
    expect((await getTask(page, meetId)).startAt).toBe(`${today}T13:15`);
  } finally {
    await app.close();
  }
});
