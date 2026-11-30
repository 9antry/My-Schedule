// 공용 화면 부품 2단계 화면 검사.
// - Toast: 여러 개가 쌓이고(최대 3개), 마우스가 올라가 있으면 시간이 멈추며, 실패 알림은 role=alert 영역, 닫기 버튼
// - 사이드바: 프로젝트를 Alt+↑·↓로 옮긴다(섹션 넣고 빼기 포함), 포커스 유지, aria-live 알림
// - Popover(날짜 고르기): 입력 칸·여는 버튼 누름은 바깥으로 보지 않는다, 여는 버튼으로 닫기, top layer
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

const nav = (page) => page.getByRole('navigation', { name: '메뉴' });

/** 사이드바 프로젝트 묶음에서 이름 양식으로 하나 만든다. */
async function addInProjects(page, button, formName, name) {
  await nav(page).getByRole('button', { name: button, exact: true }).click();
  const form = nav(page).getByRole('form', { name: formName });
  await form.getByRole('textbox').fill(name);
  await form.getByRole('button', { name: '만들기' }).click();
  await expect(form).toHaveCount(0);
}

/** 사이드바 프로젝트 이름을 화면 순서대로 */
const projectOrder = (page) =>
  nav(page)
    .locator('[data-project-id]')
    .evaluateAll((els) => els.map((e) => e.querySelector('.label-text')?.textContent));

test('알림은 3개까지 쌓이고, 마우스가 있으면 멈추며, 닫기 버튼으로 닫는다', async () => {
  test.setTimeout(60000);
  const { app, page } = await openApp(dataDir);
  try {
    // 알림 시간(5초)은 화면 시계로 다룬다. 실제 시간에 기대면, 느린 PC에서 저장을 여러 번 하는 사이
    // 첫 알림이 마우스를 올리기 전에 닫혀 버린다(전체 검사에서 가끔 실패하던 원인).
    await page.clock.install();
    await goTo(page, '전체 일정');
    await page.getByRole('button', { name: '새 일정' }).click();
    const form = page.getByRole('form', { name: '새 일정' });
    await form.getByLabel('제목').fill('알림 쌓기');
    await form.getByRole('button', { name: '만들기' }).click();
    const detail = page.getByRole('form', { name: '일정 상세' });
    for (let i = 0; i < 3; i += 1) await detail.getByRole('button', { name: '저장' }).click();

    // 4번 알렸지만 3개만 남는다(가장 오래된 "일정을 만들었습니다."가 정리됨)
    const status = page.getByRole('status').filter({ has: page.locator('.ui-toast') });
    const toasts = page.locator('.ui-toasts .ui-toast');
    await expect(status).not.toContainText('일정을 만들었습니다.');
    await expect(status).toContainText('저장했습니다.');
    await expect(toasts).toHaveCount(3);
    // 여기서 화면 시계를 멈춘다. 이제 알림은 시계를 돌릴 때만 시간이 흐른다
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1));

    // 마우스를 올려 두면 5초가 지나도 남는다
    await toasts.first().hover();
    await expect(page.locator('.ui-toasts')).toHaveAttribute('data-paused', 'true');
    await page.clock.runFor(5600);
    await expect(toasts).toHaveCount(3);

    // 닫기 버튼으로 하나 닫기
    await toasts.first().getByRole('button', { name: '알림 숨기기' }).click();
    await expect(toasts).toHaveCount(2);

    // 마우스를 치우면 다시 흘러 닫힌다
    await page.mouse.move(5, 5);
    await expect(page.locator('.ui-toasts')).not.toHaveAttribute('data-paused', 'true');
    await page.clock.runFor(5600);
    await expect(toasts).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('실패 알림은 role=alert 영역에 뜬다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await addInProjects(page, '프로젝트 추가', '새 프로젝트 이름', '첫째');
    await addInProjects(page, '프로젝트 추가', '새 프로젝트 이름', '둘째');
    // 화면 모르게 "둘째"를 지운 뒤(사이드바는 아직 모른다) 키보드로 옮기면 저장이 실패한다
    const second = nav(page).locator('[data-project-id]').filter({ hasText: '둘째' });
    const id = await second.getAttribute('data-project-id');
    await page.evaluate((pid) => window.api.projects.remove(pid), id);
    await second.focus();
    await page.keyboard.press('Alt+ArrowUp');

    const alert = page.getByRole('alert').filter({ has: page.locator('.ui-toast') });
    await expect(alert).toContainText('프로젝트를 옮기지 못했습니다.');
    await expect(page.locator('.ui-toast.error')).toHaveCount(1);
  } finally {
    await app.close();
  }
});

test('사이드바 프로젝트를 Alt+↑·↓로 옮기고 섹션에 넣고 뺀다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await addInProjects(page, '프로젝트 섹션 추가', '새 섹션 이름', '총무');
    await addInProjects(page, '프로젝트 추가', '새 프로젝트 이름', '가나');
    await addInProjects(page, '프로젝트 추가', '새 프로젝트 이름', '다라');
    await expect.poll(() => projectOrder(page)).toEqual(['가나', '다라']);

    const item = nav(page).locator('[data-project-id]').filter({ hasText: '다라' });
    const live = nav(page).locator('[aria-live="polite"]');
    await expect(item).toHaveAccessibleDescription('Alt+↑·↓로 순서 바꾸기');
    // 키보드로 들어간다(Shift+Tab 뒤 Tab). 키보드 포커스일 때만 안내가 보인다
    await item.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(item).toBeFocused();

    // 섹션 없음 안에서 위로
    await page.keyboard.press('Alt+ArrowUp');
    await expect.poll(() => projectOrder(page)).toEqual(['다라', '가나']);
    await expect(live).toHaveText('"다라"을(를) 섹션 없음의 1번째로 옮겼습니다.');
    await expect(item).toBeFocused();
    await expect(nav(page).getByText('Alt+↑·↓로 순서 바꾸기')).toBeVisible();
    await expect(item).toHaveClass(/kb-moved/);

    // 한 번 더 위로: 빈 섹션 "총무"에 들어간다
    await page.keyboard.press('Alt+ArrowUp');
    const section = nav(page).getByRole('group', { name: '총무 섹션' });
    await expect(section.getByText('다라')).toBeVisible();
    await expect(live).toHaveText('"다라"을(를) 총무의 1번째로 옮겼습니다.');
    await expect(item).toBeFocused();
    await page.keyboard.press('Alt+ArrowUp');
    await expect(live).toHaveText('"다라"은(는) 이미 맨 위입니다.');

    // 아래로 두 번: 섹션에서 나와 섹션 없음 맨 앞 → 가나 뒤
    await page.keyboard.press('Alt+ArrowDown');
    await expect(live).toHaveText('"다라"을(를) 섹션 없음의 1번째로 옮겼습니다.');
    await expect(section.getByText('다라')).toHaveCount(0);
    await page.keyboard.press('Alt+ArrowDown');
    await expect.poll(() => projectOrder(page)).toEqual(['가나', '다라']);
    await expect(item).toBeFocused();

    // 순서는 저장된다(다시 불러와도 같다)
    await page.reload();
    await expect.poll(() => projectOrder(page)).toEqual(['가나', '다라']);
  } finally {
    await app.close();
  }
});

test('팝업 틀: 입력 칸 누름은 닫지 않고, 여는 버튼으로 닫으며, top layer에 뜬다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await goTo(page, '전체 일정');
    await page.getByRole('button', { name: '새 일정' }).click();
    const form = page.getByRole('form', { name: '새 일정' });
    const start = form.getByLabel('시작일', { exact: true });
    const openBtn = form.getByRole('button', { name: '달력 열기' }).first();
    const dialog = page.getByRole('dialog', { name: '시작일 고르기' });

    await openBtn.click();
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((e) => e.matches(':popover-open'))).toBe(true);
    await expect(openBtn).toHaveAttribute('aria-expanded', 'true');

    await start.click();
    await expect(dialog).toBeVisible();
    await openBtn.click();
    await expect(dialog).toHaveCount(0);
    await expect(openBtn).toHaveAttribute('aria-expanded', 'false');

    // Escape: 팝업만 닫고 포커스는 여는 버튼으로, 양식은 남는다
    await openBtn.click();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(openBtn).toBeFocused();
    await expect(form).toBeVisible();
  } finally {
    await app.close();
  }
});
