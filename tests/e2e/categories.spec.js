// 단계 4 화면 검사: 프로젝트·태그 만들기, 일정에 지정, 걸러 보기, 이름 바꾸기, 지우기.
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
const list = (page) => page.getByRole('list', { name: '일정 목록' });

/** 사이드바에서 프로젝트·태그를 만든다. */
async function addCategory(page, group, name) {
  await nav(page)
    .getByRole('button', { name: `${group} 추가` })
    .click();
  const form = nav(page).getByRole('form', { name: `새 ${group} 이름` });
  await form.getByRole('textbox').fill(name);
  await form.getByRole('button', { name: '만들기' }).click();
  await expect(form).toHaveCount(0);
}

/** 지금 화면에서 새 일정을 만든다. */
async function createTask(page, title, { project, tags = [] } = {}) {
  await page.getByRole('button', { name: '새 일정' }).click();
  const form = page.getByRole('form', { name: '새 일정' });
  await form.getByLabel('제목').fill(title);
  if (project) await form.getByLabel('프로젝트').selectOption({ label: project });
  for (const t of tags) await form.getByLabel(`#${t}`).check();
  await form.getByRole('button', { name: '만들기' }).click();
  await expect(page.getByRole('form', { name: '일정 상세' })).toBeVisible();
}

test('프로젝트·태그를 만들고 일정에 붙여 걸러 본다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await addCategory(page, '프로젝트', '연말 정산 지원');
    await expect(page.getByRole('heading', { level: 1, name: '연말 정산 지원' })).toBeVisible();
    await addCategory(page, '태그', '긴급');
    await expect(page.getByRole('heading', { level: 1, name: '#긴급' })).toBeVisible();

    // 같은 이름은 거부
    await nav(page).getByRole('button', { name: '태그 추가' }).click();
    const dup = nav(page).getByRole('form', { name: '새 태그 이름' });
    await dup.getByRole('textbox').fill('긴급');
    await dup.getByRole('button', { name: '만들기' }).click();
    await expect(dup.getByText('같은 이름의 태그가 이미 있습니다.')).toBeVisible();
    await dup.getByRole('button', { name: '취소' }).click();

    await goTo(page, /전체 일정/);
    await createTask(page, '공제 서류 취합', { project: '연말 정산 지원', tags: ['긴급'] });
    await createTask(page, '복합기 토너 신청');
    await expect(list(page).getByText('#긴급')).toHaveCount(1);
    // 목록에 프로젝트 칸: 있으면 이름, 없으면 빈칸(검토 수정 4)
    const projectCell = (title) =>
      list(page).getByRole('listitem').filter({ hasText: title }).getByTestId('task-project');
    await expect(projectCell('공제 서류 취합')).toHaveText('연말 정산 지원');
    await expect(projectCell('복합기 토너 신청')).toHaveText('');
    await goTo(page, /오늘/);
    await goTo(page, /전체 일정/);

    // 프로젝트 화면: 그 프로젝트 일정만
    await nav(page)
      .getByRole('button', { name: /연말 정산 지원/ })
      .click();
    await expect(list(page).getByRole('listitem')).toHaveCount(1);
    await expect(list(page).getByRole('button', { name: /공제 서류 취합/ })).toBeVisible();
    await expect(nav(page).getByRole('button', { name: /연말 정산 지원 1/ })).toBeVisible();

    // 프로젝트 화면에서 만들면 그 프로젝트가 미리 들어간다
    await page.getByRole('button', { name: '새 일정' }).click();
    await expect(page.getByRole('form', { name: '새 일정' }).getByLabel('프로젝트')).toHaveValue(
      /.+/,
    );
    await page.getByRole('button', { name: '닫기' }).click();

    // 태그 화면
    await nav(page).getByRole('button', { name: /#긴급/ }).click();
    await expect(list(page).getByRole('listitem')).toHaveCount(1);
  } finally {
    await app.close();
  }
});

test('프로젝트 이름을 바꾸고, 영구 삭제하면 일정은 "프로젝트 없음"으로 남는다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await addCategory(page, '프로젝트', '사내 교육');
    await createTask(page, '교육 장소 예약', { project: '사내 교육' });

    await page.getByRole('button', { name: '이름 바꾸기' }).click();
    const rename = page.getByRole('form', { name: '프로젝트 이름' });
    await rename.getByRole('textbox').fill('신입 교육');
    await rename.getByRole('button', { name: '저장' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '신입 교육' })).toBeVisible();

    // 영구 삭제 확인 창(검토 수정 5): 안내 문구, 기본 포커스 취소, Esc·취소로 닫기
    await page.getByRole('button', { name: '프로젝트 영구 삭제' }).click();
    const dialog = page.getByRole('alertdialog', {
      name: '"신입 교육" 프로젝트를 영구 삭제할까요?',
    });
    await expect(dialog).toContainText('프로젝트는 보존되지 않고 영구 삭제됩니다.');
    await expect(dialog).toContainText('안의 일정 1건은 지우지 않고 남기며');
    await expect(dialog.getByRole('button', { name: '취소' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button', { name: '프로젝트 영구 삭제' }).click();
    await dialog.getByRole('button', { name: '취소' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '신입 교육' })).toBeVisible();
    await page.getByRole('button', { name: '프로젝트 영구 삭제' }).click();
    await dialog.getByRole('button', { name: '영구 삭제' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '전체 일정' })).toBeVisible();
    await expect(nav(page).getByText('신입 교육')).toHaveCount(0);

    await list(page).getByRole('button', { name: '교육 장소 예약' }).click();
    await expect(page.getByRole('form', { name: '일정 상세' }).getByLabel('프로젝트')).toHaveValue(
      '',
    );
  } finally {
    await app.close();
  }
});

test('태그를 지우면 일정에서도 떨어진다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await addCategory(page, '태그', '회의');
    await createTask(page, '안건 정리', { tags: ['회의'] });
    await page.getByRole('button', { name: '태그 지우기' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: '지우기' }).click();
    await expect(list(page).getByRole('button', { name: '안건 정리' })).toBeVisible();
    await expect(list(page).getByText('#회의')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('응답이 늦으면 걸러 보기를 바꿀 때 스켈레톤이 보인다', async () => {
  const { app, page } = await openApp(dataDir, { MY_SCHEDULE_TEST_IPC_DELAY_MS: '700' });
  try {
    await goTo(page, /전체 일정/);
    await expect(page.getByText('조건에 맞는 일정이 없습니다')).toBeVisible({ timeout: 5000 });
    await page.getByLabel('우선순위').selectOption('1');
    await expect(page.getByRole('list', { name: '일정 목록 불러오는 중' })).toBeVisible();
    await expect(page.getByText('조건에 맞는 일정이 없습니다')).toBeVisible({ timeout: 5000 });
  } finally {
    await app.close();
  }
});
