// v0.2 5단계 화면 검사: 설정의 알림 칸과 일정 상세의 미리 알림 칸.
// 시각은 정해 시작한다(MY_SCHEDULE_TEST_NOW). 알림은 가로챈다(실제로 띄우지 않는다).
// 캡처는 test-results/reminder-ui/에 남긴다(Git 제외 폴더).
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { goTo, makeDataDir, openApp } from './helpers.js';

const CAPTURE_DIR = 'test-results/reminder-ui';
const env = { MY_SCHEDULE_TEST_NOTIFY: 'capture', MY_SCHEDULE_TEST_NOW: '2030-03-04T09:00' };

let dataDir;
test.beforeEach(() => {
  dataDir = makeDataDir();
  fs.mkdirSync(CAPTURE_DIR, { recursive: true });
});
test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const settingsOf = (page) => page.evaluate(() => window.api.reminders.getSettings());

test('설정의 알림 칸: 바꾸면 바로 저장하고 다음 알림 줄이 따라 바뀐다', async () => {
  const { app, page } = await openApp(dataDir, env);
  try {
    await page.evaluate(() =>
      window.api.tasks.create({
        title: '주간 회의',
        startAt: '2030-03-04T10:00',
        endAt: '2030-03-04T11:00',
      }),
    );
    await goTo(page, /설정/);
    const block = page.getByRole('region', { name: '알림' });
    const next = block.getByTestId('next-reminder');
    await expect(next).toHaveText('다음 알림: 3월 4일 09:50 주간 회의');
    await block.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${CAPTURE_DIR}/settings.png` });

    await block.getByLabel('시간 일정 기본 미리 알림').selectOption('30');
    await expect(next).toHaveText('다음 알림: 3월 4일 09:30 주간 회의');
    expect((await settingsOf(page)).eventMinutes).toBe(30);

    await block.getByLabel('할 일 마감 알림 시각').fill('08:30');
    await expect.poll(async () => (await settingsOf(page)).dueTime).toBe('08:30');

    await block.getByLabel('지난 알림 찾는 범위').selectOption('14');
    await expect.poll(async () => (await settingsOf(page)).lookbackDays).toBe(14);

    const sound = block.getByRole('switch', { name: '알림 소리' });
    await sound.click();
    await expect(sound).toHaveAttribute('aria-checked', 'false');
    await expect.poll(async () => (await settingsOf(page)).sound).toBe(false);

    const enabled = block.getByRole('switch', { name: '알림 받기' });
    await enabled.click();
    await expect(enabled).toHaveAttribute('aria-checked', 'false');
    await expect(next).toHaveText(/알림을 끄면 시간이 되어도 알림이 뜨지 않습니다/);
    await expect(block.getByLabel('시간 일정 기본 미리 알림')).toBeDisabled();
    expect((await settingsOf(page)).enabled).toBe(false);
    await page.screenshot({ path: `${CAPTURE_DIR}/settings-off.png` });
  } finally {
    await app.close();
  }
});

test('일정 상세의 미리 알림: 고른 값과 알림 시각 안내, 종류를 바꾸면 기본값', async () => {
  const { app, page } = await openApp(dataDir, env);
  try {
    await goTo(page, /전체 일정/);
    await page.getByRole('button', { name: '새 일정' }).click();
    const form = page.getByRole('form', { name: '새 일정' });
    await form.getByLabel('제목').fill('거래처 미팅');
    await form.getByLabel('마감일').fill('2030-03-06');
    const reminder = form.getByLabel('미리 알림');
    const hint = form.locator('#d-reminder-hint');
    await expect(reminder).toHaveValue('default');
    await expect(reminder.locator('option').first()).toHaveText('기본값(마감 당일 09:00)');
    await expect(hint).toHaveText('알림: 3월 6일 09:00');
    await reminder.selectOption('1440');
    await expect(hint).toHaveText('알림: 3월 5일 09:00');

    await form.getByRole('switch', { name: '시간 지정' }).click();
    // 1일 전은 시간 일정에도 있어 그대로 둔다
    await expect(reminder).toHaveValue('1440');
    await form.getByLabel('시작 시각').fill('13:30');
    await form.getByLabel('종료 시각').fill('14:30');
    await reminder.selectOption('30');
    await expect(hint).toHaveText('알림: 3월 6일 13:00');
    await page.screenshot({ path: `${CAPTURE_DIR}/detail.png` });
    await form.getByRole('button', { name: '만들기' }).click();
    await expect(page.getByRole('form', { name: '일정 상세' })).toBeVisible();
    const [saved] = await page.evaluate(() => window.api.tasks.list({ includeDone: true }));
    expect(saved.reminderMinutes).toBe(30);

    // 할 일로 바꾸면 30분 전은 선택지에 없어 기본값으로
    const detail = page.getByRole('form', { name: '일정 상세' });
    await detail.getByRole('switch', { name: '시간 지정' }).click();
    await expect(detail.getByLabel('미리 알림')).toHaveValue('default');
    await detail.getByLabel('미리 알림').selectOption('-1');
    await expect(detail.locator('#d-reminder-hint')).toHaveText('이 일정은 알리지 않습니다.');
  } finally {
    await app.close();
  }
});
