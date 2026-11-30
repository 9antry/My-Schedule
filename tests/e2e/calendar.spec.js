// 검토 수정 3 화면 검사: "메인" 일정 캘린더. 기본 선택은 오늘, 칸 건수, 날짜를 고르면 예정·종료 일정.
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

/** 이 PC 기준 오늘에서 n일 더한 날짜 'YYYY-MM-DD' */
function dayFromToday(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 전체 일정 화면에서 일정을 만든다. */
async function createTask(page, title, dueDate) {
  await page.getByRole('button', { name: '새 일정' }).click();
  const form = page.getByRole('form', { name: '새 일정' });
  await form.getByLabel('제목').fill(title);
  await form.getByLabel('마감일').fill(dueDate);
  await form.getByRole('button', { name: '만들기' }).click();
  await expect(page.getByRole('form', { name: '일정 상세' })).toBeVisible();
  await page.getByRole('button', { name: '닫기' }).click();
}

test('메인 캘린더: 오늘이 골라져 있고, 칸에 예정·종료 건수, 날짜를 고르면 일정을 나눠 보인다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await goTo(page, /전체 일정/);
    await createTask(page, '오늘 마감 보고', dayFromToday(0));
    await createTask(page, '오늘 끝낼 정산', dayFromToday(0));
    await page.getByLabel('오늘 끝낼 정산 완료로 표시').check();
    const later = dayFromToday(3);
    await createTask(page, '사흘 뒤 마감', later);

    await page
      .getByRole('navigation', { name: '메뉴' })
      .getByRole('button', { name: '메인' })
      .click();
    const todayCell = page.locator(`[data-date="${dayFromToday(0)}"]`);
    await expect(todayCell).toHaveAttribute('aria-pressed', 'true');
    // D15 5단계부터 시간 일정 건수도 같이 읽는다
    await expect(todayCell).toHaveAttribute(
      'aria-label',
      /\(오늘\), 시간 일정 0건, 예정 1건, 종료 1건$/,
    );
    await expect(todayCell).toContainText('예정 1');
    await expect(todayCell).toContainText('종료 1');

    const planned = page.getByRole('region', { name: '예정 일정' });
    const done = page.getByRole('region', { name: '종료 일정' });
    await expect(planned.getByRole('listitem')).toHaveCount(1);
    await expect(planned).toContainText('오늘 마감 보고');
    await expect(done.getByRole('listitem')).toHaveCount(1);
    await expect(done).toContainText('오늘 끝낼 정산');

    // 다른 날 고르기(다음 달이면 다음 달로 넘긴 뒤)
    if (later.slice(0, 7) !== dayFromToday(0).slice(0, 7)) {
      await page.getByRole('button', { name: '다음 달' }).click();
    }
    await page.locator(`[data-date="${later}"]`).first().click();
    await expect(page.locator(`[data-date="${later}"]`).first()).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(planned).toContainText('사흘 뒤 마감');
    await expect(done.getByText('이날 완료한 일정이 없습니다.')).toBeVisible();

    // 오늘로 돌아오기
    await page.getByRole('main').getByRole('button', { name: '오늘', exact: true }).click();
    await expect(todayCell).toHaveAttribute('aria-pressed', 'true');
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
