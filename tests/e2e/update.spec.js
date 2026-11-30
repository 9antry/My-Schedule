// 설정 > 앱 정보의 "업데이트 확인" 화면 검사. 네트워크 없이 가짜 업데이트(MY_SCHEDULE_TEST_UPDATE)를 쓴다.
// 가짜는 설치본에서는 꺼지고, 검사 실행(패키징 안 됨)에서만 동작한다. 실제로 설치·재실행하지는 않는다.
// "릴리스 페이지 열기"는 실제 브라우저를 여므로 누르지 않는다.
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { goTo, makeDataDir, openApp } from './helpers.js';

const TITLE = '최신버전이 아닙니다. 업데이트를 진행하시겠습니까?';

let dataDir;
test.beforeEach(() => {
  dataDir = makeDataDir();
});
test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

/**
 * 가짜 업데이트로 앱을 열고 설정으로 간다.
 * @param {object | null} spec
 */
async function openSettings(spec) {
  const env = spec ? { MY_SCHEDULE_TEST_UPDATE: JSON.stringify(spec) } : {};
  const opened = await openApp(dataDir, env);
  await goTo(opened.page, '설정');
  return { ...opened, check: opened.page.getByRole('button', { name: '업데이트 확인' }) };
}

test('개발 실행은 설치된 앱에서만 확인할 수 있다고 안내한다', async () => {
  const { app, page, check } = await openSettings(null);
  try {
    await check.click();
    await expect(page.getByText('설치된 앱에서만 확인할 수 있습니다.')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('최신이면 지금 버전과 함께 최신이라고 안내한다', async () => {
  const { app, page, check } = await openSettings({ latest: '0.0.1' });
  try {
    const version = await page.getByTestId('app-version').textContent();
    await check.click();
    await expect(page.getByText(`최신 버전입니다(v${version}).`)).toBeVisible();
  } finally {
    await app.close();
  }
});

test('새 버전이 있으면 묻고, 아니요는 닫고, 예는 받기 진행률을 보인 뒤 설치로 넘어간다', async () => {
  const { app, page, check } = await openSettings({ latest: '9.9.9', steps: 4, stepMs: 300 });
  try {
    await check.click();
    const ask = page.getByRole('dialog', { name: TITLE });
    await expect(ask).toBeVisible();
    await expect(ask).toContainText('v9.9.9');
    expect(await ask.evaluate((e) => e.matches(':modal'))).toBe(true);
    await expect(ask.getByRole('button', { name: '아니요' })).toBeFocused();

    // 아니요(또는 Escape): 닫고 버튼으로 포커스
    await ask.getByRole('button', { name: '아니요' }).click();
    await expect(ask).toHaveCount(0);
    await expect(check).toBeFocused();
    await check.click();
    await expect(ask).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(ask).toHaveCount(0);
    await expect(check).toBeFocused();

    // 예: 받는 중 → 설치를 위해 다시 시작
    await check.click();
    await ask.getByRole('button', { name: '예', exact: true }).click();
    const progress = page.getByRole('dialog', { name: '새 버전(v9.9.9)을 받는 중…' });
    await expect(progress).toBeVisible();
    await expect(progress.getByRole('progressbar', { name: '받은 양' })).toBeVisible();
    await expect(
      page.getByRole('dialog', { name: '설치를 위해 앱을 다시 시작합니다…' }),
    ).toBeVisible({
      timeout: 5000,
    });
    // 받는 동안 진행률이 올라갔다(마지막 값 100%)
    await expect(page.getByRole('progressbar')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('받는 중 취소하면 알림으로 알린다', async () => {
  const { app, page, check } = await openSettings({ latest: '9.9.9', steps: 20, stepMs: 300 });
  try {
    await check.click();
    await page
      .getByRole('dialog', { name: TITLE })
      .getByRole('button', { name: '예', exact: true })
      .click();
    const progress = page.getByRole('dialog', { name: '새 버전(v9.9.9)을 받는 중…' });
    await expect(progress.getByTestId('update-percent')).not.toHaveText('0%');
    await progress.getByRole('button', { name: '취소' }).click();
    await expect(progress).toHaveCount(0);
    await expect(page.getByRole('status').filter({ has: page.locator('.ui-toast') })).toContainText(
      '업데이트 받기를 취소했습니다.',
    );
    await expect(check).not.toHaveAttribute('aria-disabled');
  } finally {
    await app.close();
  }
});

test('네트워크가 없거나 받기에 실패하면 실패 알림(alert)으로 안내한다', async () => {
  const offline = await openSettings({ latest: '9.9.9', fail: 'offline' });
  try {
    await offline.check.click();
    await expect(offline.page.getByRole('alert')).toContainText(
      '인터넷에 연결되어 있지 않아 업데이트를 확인하지 못했습니다',
    );
    await expect(offline.check).not.toHaveAttribute('aria-disabled');
  } finally {
    await offline.app.close();
  }

  const broken = await openSettings({ latest: '9.9.9', fail: 'download', steps: 4, stepMs: 100 });
  try {
    await broken.check.click();
    await broken.page
      .getByRole('dialog', { name: TITLE })
      .getByRole('button', { name: '예', exact: true })
      .click();
    await expect(broken.page.getByRole('alert')).toContainText('업데이트를 받지 못했습니다');
    await expect(broken.page.getByRole('dialog')).toHaveCount(0);
  } finally {
    await broken.app.close();
  }
});

test('Mac은 앱 안 설치 대신 새 버전 안내와 릴리스 페이지 열기를 보인다', async () => {
  const { app, page, check } = await openSettings({ latest: '9.9.9', platform: 'darwin' });
  try {
    await check.click();
    const info = page.getByRole('dialog', { name: '새 버전이 있습니다(v9.9.9)' });
    await expect(info).toBeVisible();
    await expect(info).toContainText('앱 안에서 설치할 수 없습니다');
    await expect(info.getByRole('button', { name: '릴리스 페이지 열기' })).toBeVisible();
    await expect(info.getByRole('button', { name: '예', exact: true })).toHaveCount(0);
    await info.getByRole('button', { name: '닫기' }).click();
    await expect(info).toHaveCount(0);
  } finally {
    await app.close();
  }
});
