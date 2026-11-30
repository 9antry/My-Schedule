// D15 4단계 화면 검사: 일정 상세의 시간 지정·종일·장소·반복 입력.
// 캡처는 test-results/event-detail/에 남긴다(Git 제외 폴더).
// 반복 회차 범위 선택 창은 캘린더에서 회차를 여는 5단계 검사(calendar-events.spec.js)에서 확인한다.
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { goTo, makeDataDir, openApp } from './helpers.js';

const CAPTURE_DIR = 'test-results/event-detail';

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

/** 새 일정 양식을 연다. */
async function openNew(page) {
  await goTo(page, /전체 일정/);
  await page.getByRole('button', { name: '새 일정' }).click();
  return page.getByRole('form', { name: '새 일정' });
}

const allTasks = (page) => page.evaluate(() => window.api.tasks.list({ includeDone: true }));

test('시간 지정으로 시간 일정을 만든다(시작·종료 시각, 장소). 할 일 칸은 숨는다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const form = await openNew(page);
    const timed = form.getByRole('switch', { name: '시간 지정' });
    await expect(timed).toHaveAttribute('aria-checked', 'false');
    await expect(form.getByLabel('마감일')).toBeVisible();

    await timed.click();
    await expect(timed).toHaveAttribute('aria-checked', 'true');
    // 시간 일정은 상태·우선순위·시작일·마감일을 쓰지 않는다(Q1)
    await expect(form.getByLabel('상태')).toHaveCount(0);
    await expect(form.getByLabel('마감일')).toHaveCount(0);

    await form.getByLabel('제목').fill('거래처 미팅');
    await form.getByLabel('시작', { exact: true }).fill('2030-03-04');
    await form.getByLabel('시작 시각').fill('13:30');
    await form.getByLabel('종료', { exact: true }).fill('2030-03-04');
    await form.getByLabel('종료 시각').fill('15:00');
    await form.getByLabel('장소').fill('본사 2층');
    await form.getByRole('button', { name: '만들기' }).click();
    await expect(page.getByRole('form', { name: '일정 상세' })).toBeVisible();

    const [saved] = await allTasks(page);
    expect(saved).toMatchObject({
      title: '거래처 미팅',
      startAt: '2030-03-04T13:30',
      endAt: '2030-03-04T15:00',
      allDay: false,
      location: '본사 2층',
      dueDate: null,
      rrule: null,
    });
    // 다시 열어도 값이 그대로 보인다
    const detail = page.getByRole('form', { name: '일정 상세' });
    await expect(detail.getByRole('switch', { name: '시간 지정' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(detail.getByLabel('시작 시각')).toHaveValue('13:30');
    await expect(detail.getByLabel('장소')).toHaveValue('본사 2층');
  } finally {
    await app.close();
  }
});

test('종일은 시각 칸을 숨기고 날짜만 저장한다. 종료가 시작보다 이르면 막는다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const form = await openNew(page);
    await form.getByRole('switch', { name: '시간 지정' }).click();
    await form.getByLabel('제목').fill('워크숍');
    await form.getByLabel('시작', { exact: true }).fill('2030-03-05');
    await form.getByLabel('시작 시각').fill('10:00');
    await form.getByLabel('종료', { exact: true }).fill('2030-03-05');
    await form.getByLabel('종료 시각').fill('09:00');
    await form.getByRole('button', { name: '만들기' }).click();
    await expect(form.getByText('종료가 시작보다 이릅니다')).toBeVisible();
    // 적은 내용은 남는다
    await expect(form.getByLabel('제목')).toHaveValue('워크숍');

    await form.getByRole('checkbox', { name: '종일' }).check();
    await expect(form.getByLabel('시작 시각')).toHaveCount(0);
    await form.getByLabel('종료', { exact: true }).fill('2030-03-06');
    await form.getByRole('button', { name: '만들기' }).click();
    await expect(page.getByRole('form', { name: '일정 상세' })).toBeVisible();
    const [saved] = await allTasks(page);
    expect(saved).toMatchObject({ allDay: true, startAt: '2030-03-05', endAt: '2030-03-06' });
  } finally {
    await app.close();
  }
});

test('반복: 선택지·요일·끝을 고르면 요약이 보이고 규칙으로 저장된다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const form = await openNew(page);
    await form.getByRole('switch', { name: '시간 지정' }).click();
    await form.getByLabel('제목').fill('주간 회의');
    // 2030-03-04는 월요일
    await form.getByLabel('시작', { exact: true }).fill('2030-03-04');
    await form.getByLabel('시작 시각').fill('10:00');
    await form.getByLabel('종료 시각').fill('11:00');
    const repeat = form.getByRole('combobox', { name: '반복', exact: true });
    await expect(repeat.locator('option')).toHaveText([
      '반복 안 함',
      '매일',
      '평일(월~금)',
      '매주',
      '격주',
      '매월 4일',
      '매월 1번째 월요일',
      '매월 말',
      '매년 3월 4일',
    ]);
    await repeat.selectOption({ label: '매주' });
    const days = form.getByRole('group', { name: '반복 요일' });
    await expect(days.getByRole('button', { name: '월요일' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await days.getByRole('button', { name: '수요일' }).click();
    await form.getByRole('combobox', { name: '반복 끝' }).selectOption({ label: '횟수' });
    await form.getByLabel('반복 횟수').fill('8');
    await expect(form.getByText('↻ 매주 월·수, 8회')).toBeVisible();
    await setTheme(app, page, 'light');
    await page.screenshot({ path: `${CAPTURE_DIR}/new-repeat-light.png` });
    await setTheme(app, page, 'dark');
    await page.screenshot({ path: `${CAPTURE_DIR}/new-repeat-dark.png` });
    await setTheme(app, page, 'light');

    await form.getByRole('button', { name: '만들기' }).click();
    await expect(page.getByRole('form', { name: '일정 상세' })).toBeVisible();
    const [saved] = await allTasks(page);
    expect(saved).toMatchObject({ rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;COUNT=8' });
    // 펼친 회차 확인(8회)
    const occ = await page.evaluate(() => window.api.tasks.occurrences('2030-03-01', '2030-04-30'));
    expect(occ).toHaveLength(8);
  } finally {
    await app.close();
  }
});

test('반복 할 일 일정: 마감일이 없으면 막고, 안내 문구를 보인다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const form = await openNew(page);
    await form.getByLabel('제목').fill('주간 업무 보고');
    await form.getByRole('combobox', { name: '반복', exact: true }).selectOption({ label: '매주' });
    await expect(form.getByText('완료하면 다음 회차를 만듭니다')).toBeVisible();
    await form.getByRole('button', { name: '만들기' }).click();
    await expect(form.getByText('반복하는 할 일 일정에는 마감일이 있어야 합니다.')).toBeVisible();
    await form.getByLabel('마감일').fill('2030-03-08');
    await form.getByRole('button', { name: '만들기' }).click();
    await expect(page.getByRole('form', { name: '일정 상세' })).toBeVisible();
    const [saved] = await allTasks(page);
    expect(saved).toMatchObject({ dueDate: '2030-03-08', rrule: 'FREQ=WEEKLY;BYDAY=FR' });
  } finally {
    await app.close();
  }
});

test('저장된 시간 일정을 할 일 일정으로 바꾼다(시간 지정 끔)', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await page.evaluate(() =>
      window.api.tasks.create({
        title: '바꿀 일정',
        startAt: '2030-03-04T10:00',
        endAt: '2030-03-04T11:00',
        location: '회의실',
      }),
    );
    await goTo(page, /전체 일정/);
    await page
      .getByRole('button', { name: /바꿀 일정/ })
      .first()
      .click();
    const detail = page.getByRole('form', { name: '일정 상세' });
    await detail.getByRole('switch', { name: '시간 지정' }).click();
    // 마감일은 시작 날짜에서 가져온다
    await expect(detail.getByLabel('마감일')).toHaveValue('2030-03-04');
    await setTheme(app, page, 'light');
    await page.screenshot({ path: `${CAPTURE_DIR}/switch-to-task-light.png` });
    await detail.getByRole('button', { name: '저장' }).click();
    await expect.poll(async () => (await allTasks(page))[0].startAt).toBeNull();
    expect((await allTasks(page))[0]).toMatchObject({ dueDate: '2030-03-04', location: null });
  } finally {
    await app.close();
  }
});
