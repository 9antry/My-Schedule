// 단계 5 화면 검사: 첫 화면이 "오늘"이고, 일정이 칸에 맞게 나뉘며, 늦으면 칸마다 스켈레톤.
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
async function createTask(page, title, { dueDate, status } = {}) {
  await page.getByRole('button', { name: '새 일정' }).click();
  const form = page.getByRole('form', { name: '새 일정' });
  await form.getByLabel('제목').fill(title);
  if (dueDate) await form.getByLabel('마감일').fill(dueDate);
  if (status) await form.getByLabel('상태').selectOption({ label: status });
  await form.getByRole('button', { name: '만들기' }).click();
  await expect(page.getByRole('form', { name: '일정 상세' })).toBeVisible();
  await page.getByRole('button', { name: '닫기' }).click();
}

test('첫 화면은 오늘이고, 일정을 밀린 일·오늘 할 일·다가오는 마감으로 나눈다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const nav = page.getByRole('navigation', { name: '메뉴' });
    await expect(nav.getByRole('button', { name: '오늘' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/\d+월 \d+일 .요일/);
    await expect(page.getByText('밀린 일이 없습니다.')).toBeVisible();

    await goTo(page, /전체 일정/);
    await createTask(page, '어제 마감 보고', { dueDate: dayFromToday(-1) });
    await createTask(page, '오늘 마감 서류', { dueDate: dayFromToday(0) });
    await createTask(page, '진행 중 안건', { status: '진행' });
    await createTask(page, '사흘 뒤 마감', { dueDate: dayFromToday(3) });
    await createTask(page, '한참 뒤 마감', { dueDate: dayFromToday(30) });

    await goTo(page, /오늘/);
    const section = (name) => page.getByRole('region', { name });
    await expect(section('밀린 일').getByRole('listitem')).toHaveCount(1);
    await expect(section('밀린 일').getByText('1일 지남')).toBeVisible();
    await expect(section('오늘 할 일').getByRole('listitem')).toHaveCount(2);
    await expect(section('다가오는 마감 (7일 안)').getByRole('listitem')).toHaveCount(1);
    await expect(page.getByText('챙길 일정 4건')).toBeVisible();
    await expect(page.getByText('한참 뒤 마감')).toHaveCount(0);
    await expect(nav.getByRole('button', { name: /밀림 1/ })).toBeVisible();

    // 완료하면 밀린 일에서 빠지고, 오늘 할 일 끝에 완료 모양으로 남는다(검토 수정 1-1)
    await page.getByLabel('어제 마감 보고 완료로 표시').check();
    await expect(page.getByText('밀린 일이 없습니다.')).toBeVisible();
    await expect(page.getByText('챙길 일정 3건')).toBeVisible();
    await expect(section('오늘 할 일').locator('li.is-done')).toHaveText(/어제 마감 보고/);
    await expect(section('오늘 할 일').getByRole('heading')).toHaveText(/2건/);
  } finally {
    await app.close();
  }
});

test('응답이 늦으면 세 칸 모두 스켈레톤을 보였다가 바꾼다', async () => {
  const { app, page } = await openApp(dataDir, { MY_SCHEDULE_TEST_IPC_DELAY_MS: '900' });
  try {
    for (const name of ['밀린 일', '오늘 할 일', '다가오는 마감 (7일 안)']) {
      await expect(page.getByRole('list', { name: `${name} 불러오는 중` })).toBeVisible();
    }
    await expect(page.getByText('밀린 일이 없습니다.')).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole('list', { name: /불러오는 중/ })).toHaveCount(0);
  } finally {
    await app.close();
  }
});
