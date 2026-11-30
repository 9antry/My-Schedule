// 검토 수정 2 화면 검사: 사이드바 접기(다시 켜도 유지), 프로젝트 섹션, 끌어서 순서 바꾸기·섹션에 넣기.
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { makeDataDir, openApp } from './helpers.js';

let dataDir;
test.beforeEach(() => {
  dataDir = makeDataDir();
});
test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const nav = (page) => page.getByRole('navigation', { name: '메뉴' });

/** 사이드바에서 프로젝트나 섹션을 만든다. */
async function add(page, buttonName, formName, name) {
  await nav(page).getByRole('button', { name: buttonName }).click();
  const form = nav(page).getByRole('form', { name: formName });
  await form.getByRole('textbox').fill(name);
  await form.getByRole('button', { name: '만들기' }).click();
  await expect(form).toHaveCount(0);
}

/** 사이드바의 프로젝트 이름 순서 */
const projectOrder = (scope) => scope.locator('[data-project-id] .label-text').allTextContents();

test('사이드바를 접고 펴며, 접힌 상태는 다시 켜도 유지된다', async () => {
  let { app, page } = await openApp(dataDir);
  try {
    await nav(page).getByRole('button', { name: '메뉴 접기' }).click();
    await expect(page.locator('.app')).toHaveClass(/sidebar-collapsed/);
    // 접혀도 메뉴 이름은 남아 있어 누를 수 있다
    await nav(page).getByRole('button', { name: '전체 일정' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '전체 일정' })).toBeVisible();
    const width = await nav(page).evaluate((el) => el.getBoundingClientRect().width);
    expect(width).toBeLessThan(80);
  } finally {
    await app.close();
  }

  ({ app, page } = await openApp(dataDir));
  try {
    await expect(page.locator('.app')).toHaveClass(/sidebar-collapsed/);
    await nav(page).getByRole('button', { name: '메뉴 펴기' }).click();
    await expect(page.locator('.app')).not.toHaveClass(/sidebar-collapsed/);
    await expect(nav(page).getByText('My-Schedule')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('섹션을 만들고, 프로젝트를 끌어 섹션에 넣고 순서를 바꾸며, 섹션을 지운다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    for (const name of ['연말 결산', '사무실 이전', '자격증 공부']) {
      await add(page, '프로젝트 추가', '새 프로젝트 이름', name);
    }
    await add(page, '프로젝트 섹션 추가', '새 섹션 이름', '총무팀');
    const section = nav(page).getByRole('group', { name: '총무팀 섹션' });
    await expect(section).toBeVisible();
    const loose = nav(page).getByTestId('loose-projects');
    expect(await projectOrder(loose)).toEqual(['연말 결산', '사무실 이전', '자격증 공부']);

    // 섹션 이름 위에 놓으면 그 섹션 끝으로
    const item = (name) => nav(page).locator('[data-project-id]').filter({ hasText: name });
    await item('사무실 이전').dragTo(section.locator('.section-head'));
    await expect(section.locator('[data-project-id]')).toHaveCount(1);
    await item('연말 결산').dragTo(section.locator('.section-head'));
    expect(await projectOrder(section)).toEqual(['사무실 이전', '연말 결산']);
    expect(await projectOrder(loose)).toEqual(['자격증 공부']);

    // 다른 프로젝트 위에 놓으면 그 앞으로(섹션 안 순서 바꾸기)
    await item('연말 결산').dragTo(item('사무실 이전'));
    await expect.poll(() => projectOrder(section)).toEqual(['연말 결산', '사무실 이전']);

    // 섹션 밖(섹션 없음)으로 빼기: 섹션 없는 프로젝트 앞에 놓는다
    await item('사무실 이전').dragTo(item('자격증 공부'));
    await expect.poll(() => projectOrder(loose)).toEqual(['사무실 이전', '자격증 공부']);

    // 키보드로도: 프로젝트 화면 머리의 "섹션" 고르기
    await item('자격증 공부').click();
    await page
      .getByRole('main')
      .getByLabel('섹션', { exact: true })
      .selectOption({ label: '총무팀' });
    await expect.poll(() => projectOrder(section)).toEqual(['연말 결산', '자격증 공부']);

    // 섹션 접기·펴기
    await section.getByRole('button', { name: '총무팀 섹션 접기' }).click();
    await expect(section.locator('[data-project-id]')).toHaveCount(0);
    await section.getByRole('button', { name: '총무팀 섹션 펴기' }).click();

    // 섹션 이름 바꾸기
    await section.getByRole('button', { name: '총무팀 섹션 이름 바꾸기' }).click();
    const rename = nav(page).getByRole('form', { name: '섹션 이름' });
    await rename.getByRole('textbox').fill('총무');
    await rename.getByRole('button', { name: '저장' }).click();
    const renamed = nav(page).getByRole('group', { name: '총무 섹션' });
    await expect(renamed).toBeVisible();

    // 섹션 지우기: 프로젝트는 섹션 없음으로
    await renamed.getByRole('button', { name: '총무 섹션 지우기' }).click();
    const dialog = page.getByRole('alertdialog', { name: '"총무" 섹션을 지울까요?' });
    await expect(dialog.getByRole('button', { name: '취소' })).toBeFocused();
    await dialog.getByRole('button', { name: '섹션 지우기' }).click();
    await expect(renamed).toHaveCount(0);
    await expect.poll(async () => (await projectOrder(loose)).length).toBe(3);
  } finally {
    await app.close();
  }
});
