// v0.2 8단계 화면 검사: "10분 뒤 다시"(Q11). 알림 단추, 알림을 눌러 연 상세의 알림 줄, 지난 알림 목록.
// 알림은 가로채고(MY_SCHEDULE_TEST_NOTIFY=capture), 메인 시계는 앞당긴다. 실제 단추 누르기는 설치본에서 본다(10단계).
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { goTo, makeDataDir, openApp } from './helpers.js';

const CAPTURE_DIR = 'test-results/snooze';
const env = (now) => ({ MY_SCHEDULE_TEST_NOTIFY: 'capture', MY_SCHEDULE_TEST_NOW: now });

let dataDir;
test.beforeEach(() => {
  dataDir = makeDataDir();
  fs.mkdirSync(CAPTURE_DIR, { recursive: true });
});
test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const events = (app) =>
  app.evaluate(() =>
    globalThis.__myScheduleTest.notifications
      .filter((n) => n.kind === 'event')
      .map(({ title, body, actions, again }) => ({ title, body, actions, again })),
  );
const advance = (app, minutes) =>
  app.evaluate((_e, ms) => globalThis.__myScheduleTest.advance(ms), minutes * 60 * 1000);
const nextAt = (app) => app.evaluate(() => globalThis.__myScheduleTest.nextAt());

test('알림의 "10분 뒤 다시" 단추와 상세의 알림 줄로 다시 알린다', async () => {
  const { app, page } = await openApp(dataDir, env('2030-03-04T09:00'));
  try {
    await page.evaluate(() =>
      window.api.tasks.create({
        title: '주간 회의',
        startAt: '2030-03-04T10:00',
        endAt: '2030-03-04T11:00',
        location: '3층',
      }),
    );
    await expect.poll(() => nextAt(app)).toBe('2030-03-04T09:50');
    await advance(app, 50.1);
    await expect
      .poll(() => events(app))
      .toEqual([
        {
          title: '주간 회의',
          body: '10분 뒤 시작 · 10:00–11:00 · 3층',
          actions: ['10분 뒤 다시'],
          again: false,
        },
      ]);

    // 알림 단추를 누른다 → 10분 뒤(10:00)에 다시 뜬다
    await app.evaluate(() => globalThis.__myScheduleTest.notifications.at(-1).snooze());
    await expect.poll(() => nextAt(app)).toBe('2030-03-04T10:00');
    await advance(app, 10);
    await expect.poll(async () => (await events(app)).length).toBe(2);
    expect((await events(app))[1]).toEqual({
      title: '주간 회의',
      body: '다시 알림 · 지금 시작 · 10:00–11:00 · 3층',
      actions: ['10분 뒤 다시'],
      again: true,
    });

    // 다시 뜬 알림을 누르면 상세 맨 위에 알림 줄이 보이고, 거기서 또 미룰 수 있다
    await app.evaluate(() => globalThis.__myScheduleTest.notifications.at(-1).click());
    const detail = page.getByRole('complementary', { name: '일정 상세' });
    const bar = detail.getByRole('status');
    await expect(bar).toHaveText(/10:00 알림 · 다시 알림 · 지금 시작/);
    await page.screenshot({ path: `${CAPTURE_DIR}/detail-alert.png` });
    await bar.getByRole('button', { name: '10분 뒤 다시' }).click();
    await expect(bar).toHaveText('10:10에 다시 알립니다.');
    await expect.poll(() => nextAt(app)).toBe('2030-03-04T10:10');
  } finally {
    await app.close();
  }
});

test('지난 알림 목록에서 "10분 뒤 다시"를 누르면 목록에서 빠지고 10분 뒤에 다시 뜬다', async () => {
  const first = await openApp(dataDir, env('2030-03-04T09:00'));
  await first.page.evaluate(() =>
    window.api.tasks.create({ title: '점심 미팅', startAt: '2030-03-04T12:00' }),
  );
  await first.app.close();

  const { app, page } = await openApp(dataDir, env('2030-03-05T10:00'));
  try {
    await goTo(page, /오늘/);
    const missed = page.getByRole('region', { name: '지난 알림' });
    await expect(missed).toContainText('지난 알림 1건');
    await missed.getByRole('button', { name: '점심 미팅 10분 뒤 다시' }).click();
    await expect(missed.getByRole('listitem').first()).toContainText('10:10에 다시 알림');
    await expect(missed).toContainText('지난 알림 0건');
    await page.screenshot({ path: `${CAPTURE_DIR}/missed-snoozed.png` });
    expect(await page.evaluate(() => window.api.reminders.missed())).toEqual([]);
    await expect.poll(() => nextAt(app)).toBe('2030-03-05T10:10');

    await advance(app, 10.1);
    await expect
      .poll(() => events(app))
      .toEqual([
        {
          title: '점심 미팅',
          body: '다시 알림 · 지금 시작 · 12:00–12:00',
          actions: ['10분 뒤 다시'],
          again: true,
        },
      ]);
  } finally {
    await app.close();
  }
});
