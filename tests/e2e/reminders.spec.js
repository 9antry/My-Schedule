// v0.2 3단계 화면 검사: 메인 스케줄러가 정한 시각에 알림을 띄우고, 누르면 그 일정(회차)을 연다.
// 앱을 끈 동안 지난 알림은 켤 때 하나로 모아 알린다.
// 알림은 가로채고(MY_SCHEDULE_TEST_NOTIFY=capture), 시각은 정해 시작한 뒤(MY_SCHEDULE_TEST_NOW) 메인에서 앞당긴다.
// 실제 Windows 알림 모양은 설치본에서 따로 본다(계획 4.8).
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

const env = (now) => ({ MY_SCHEDULE_TEST_NOTIFY: 'capture', MY_SCHEDULE_TEST_NOW: now });

/** 가로챈 알림(누르기 함수 빼고) */
const captured = (app) =>
  app.evaluate(() =>
    globalThis.__myScheduleTest.notifications.map(({ click: _click, ...rest }) => rest),
  );
/** 메인 시계를 앞당긴다(분) */
const advance = (app, minutes) =>
  app.evaluate((_e, ms) => globalThis.__myScheduleTest.advance(ms), minutes * 60 * 1000);

test('정한 시각에 알림이 뜨고 한 번만 뜬다. 누르면 그 회차 상세가 열린다', async () => {
  const { app, page } = await openApp(dataDir, env('2030-03-04T09:00'));
  try {
    // 2030-03-04는 월요일. 매주 월 10:00 회의(기본 10분 전 알림)
    await page.evaluate(() =>
      window.api.tasks.create({
        title: '주간 회의',
        startAt: '2030-03-04T10:00',
        endAt: '2030-03-04T11:00',
        location: '3층',
        rrule: 'FREQ=WEEKLY;BYDAY=MO',
      }),
    );
    await expect
      .poll(() => app.evaluate(() => globalThis.__myScheduleTest.nextAt()))
      .toBe('2030-03-04T09:50');
    await advance(app, 49);
    expect(await captured(app)).toEqual([]);
    await advance(app, 1.1);
    await expect.poll(() => captured(app)).toHaveLength(1);
    expect((await captured(app))[0]).toMatchObject({
      title: '주간 회의',
      body: '10분 뒤 시작 · 10:00–11:00 · 3층',
      kind: 'event',
      fireAt: '2030-03-04T09:50',
    });
    // 다시 계산해도(저장) 또 뜨지 않는다
    await page.evaluate(() => window.api.reminders.setSettings({ allDayTime: '08:00' }));
    await advance(app, 5);
    expect(await captured(app)).toHaveLength(1);

    // 알림을 누르면 그 회차 상세가 열린다
    await app.evaluate(() => globalThis.__myScheduleTest.notifications[0].click());
    const detail = page.getByRole('form', { name: '일정 상세' });
    await expect(detail.getByText(/반복 일정의 3월 4일 회차입니다/)).toBeVisible();
    await expect(detail.getByLabel('제목')).toHaveValue('주간 회의');
  } finally {
    await app.close();
  }
});

test('앱이 꺼져 있던 동안 지난 알림은 켤 때 하나로 모아 알리고, 누르면 지난 알림 목록을 연다', async () => {
  const first = await openApp(dataDir, env('2030-03-04T09:00'));
  await first.page.evaluate(async () => {
    await window.api.tasks.create({ title: '점심 미팅', startAt: '2030-03-04T12:00' });
    await window.api.tasks.create({ title: '보고서', dueDate: '2030-03-05' });
  });
  await first.app.close();

  // 다음 날 10:00에 다시 켬: 11:50 미팅 알림, 3/5 09:00 마감 알림이 지났다
  const { app, page } = await openApp(dataDir, env('2030-03-05T10:00'));
  try {
    await expect.poll(() => captured(app)).toHaveLength(1);
    expect((await captured(app))[0]).toMatchObject({
      title: '지난 알림 2건',
      kind: 'missed',
      count: 2,
    });
    expect((await page.evaluate(() => window.api.reminders.list('missed'))).length).toBe(2);

    // 다른 화면에 있다가 요약 알림을 누르면 "오늘" 화면의 지난 알림 목록이 열린다(7단계)
    await goTo(page, /설정/);
    await app.evaluate(() => globalThis.__myScheduleTest.notifications[0].click());
    const missed = page.getByRole('region', { name: '지난 알림' });
    await expect(missed).toContainText('지난 알림 2건');
    await expect(missed).toContainText('최근 7일');
    await expect(missed.getByRole('listitem')).toHaveText([
      /3월 4일 11:50\s*점심 미팅\s*12:00 시작/,
      /3월 5일 09:00\s*보고서\s*3월 5일 마감/,
    ]);
    const todayNav = page.getByRole('navigation', { name: '메뉴' }).getByRole('button', {
      name: /오늘/,
    });
    await expect(todayNav).toContainText('지난 알림 2');
    fs.mkdirSync('test-results/reminder-ui', { recursive: true });
    await page.screenshot({ path: 'test-results/reminder-ui/missed.png' });

    // 열기: 상세를 열고 확인함으로 바꾼다(줄은 흐리게 남는다)
    await missed.getByRole('button', { name: '점심 미팅 열기' }).click();
    await expect(page.getByRole('form', { name: '일정 상세' }).getByLabel('제목')).toHaveValue(
      '점심 미팅',
    );
    await expect(missed).toContainText('지난 알림 1건');
    await expect(missed.getByRole('listitem').first()).toContainText('확인함');
    await expect(todayNav).toContainText('지난 알림 1');

    // 모두 확인
    await missed.getByRole('button', { name: '모두 확인' }).click();
    await expect(missed).toContainText('지난 알림 0건');
    await expect(missed.getByRole('button', { name: '모두 확인' })).toHaveCount(0);
    await expect(todayNav).not.toContainText('지난 알림');
    await page.screenshot({ path: 'test-results/reminder-ui/missed-seen.png' });
    expect(await page.evaluate(() => window.api.reminders.missed())).toEqual([]);
  } finally {
    await app.close();
  }
});
