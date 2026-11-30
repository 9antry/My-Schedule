// 완료 체크 깜빡임 검사(v0.2, 4단계 검수 때 사용자 결정으로 같이 고침).
// 누르면 바로 바뀐 표시를 보이고, 저장·다시 불러오기가 끝날 때까지 옛 상태로 돌아가지 않는다. 저장이 실패하면 되돌린다.
// 응답을 일부러 늦춰(MY_SCHEDULE_TEST_IPC_DELAY_MS) 저장 응답과 목록 다시 불러오기 사이의 틈을 넓힌다.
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

const NAME = '보고서 완료로 표시';

/** 누른 뒤 체크 상태를 50ms마다 적어 둔다 */
const watchChecks = (page) =>
  page.evaluate((name) => {
    window.__checks = [];
    const box = () => document.querySelector(`input[aria-label="${name}"]`);
    window.__watch = setInterval(() => window.__checks.push(box()?.checked ?? null), 50);
  }, NAME);
const stopWatch = (page) =>
  page.evaluate(() => {
    clearInterval(window.__watch);
    return window.__checks;
  });

test('완료 체크는 누르는 즉시 바뀌고, 저장·다시 불러오기 동안 옛 상태로 깜빡이지 않는다', async () => {
  const { app, page } = await openApp(dataDir, { MY_SCHEDULE_TEST_IPC_DELAY_MS: '500' });
  try {
    await page.evaluate(() => window.api.tasks.create({ title: '보고서', dueDate: '2030-03-08' }));
    await goTo(page, /전체 일정/);
    const box = page.getByRole('checkbox', { name: NAME });
    await expect(box).not.toBeChecked();
    await watchChecks(page);
    await box.click();
    await expect(box).toBeChecked();
    // 저장(0.5초) + 다시 불러오기(0.5초)가 끝나 줄이 완료 모양이 될 때까지 기다린다
    await expect(page.locator('li.row.is-done')).toHaveCount(1, { timeout: 5000 });
    const checks = await stopWatch(page);
    const afterFirstCheck = checks.slice(checks.indexOf(true));
    expect(afterFirstCheck.length).toBeGreaterThan(5);
    // 늦은 다시 불러오기 동안은 스켈레톤이 목록을 대신해 줄이 없다(null). 옛 상태(false)로는 돌아가지 않는다
    expect(afterFirstCheck).not.toContain(false);
    expect(afterFirstCheck.at(-1)).toBe(true);
  } finally {
    await app.close();
  }
});

test('저장이 실패하면 체크를 되돌리고 알린다', async () => {
  const { app, page } = await openApp(dataDir, { MY_SCHEDULE_TEST_IPC_FAIL: 'tasks:update' });
  try {
    await page.evaluate(() => window.api.tasks.create({ title: '보고서', dueDate: '2030-03-08' }));
    await goTo(page, /전체 일정/);
    const box = page.getByRole('checkbox', { name: NAME });
    await box.click();
    await expect(page.getByRole('alert')).toContainText('완료 표시를 바꾸지 못했습니다');
    await expect(box).not.toBeChecked();
  } finally {
    await app.close();
  }
});
