// 단계 3 화면 검사: 업무 추가·수정·삭제·되살리기, 검색, 완료 표시, 다시 켜도 유지, 스켈레톤.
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

/**
 * 전체 업무 화면에서 새 업무를 만든다.
 * @param {import('@playwright/test').Page} page
 * @param {{ title: string, dueDate?: string, startDate?: string, description?: string }} t
 */
async function createTask(page, t) {
  await page.getByRole('button', { name: '새 업무' }).click();
  const form = page.getByRole('form', { name: '새 업무' });
  await form.getByLabel('제목').fill(t.title);
  if (t.startDate) await form.getByLabel('시작일').fill(t.startDate);
  if (t.dueDate) await form.getByLabel('마감일').fill(t.dueDate);
  if (t.description) await form.getByLabel('설명').fill(t.description);
  await form.getByRole('button', { name: '만들기' }).click();
  await expect(page.getByRole('form', { name: '업무 상세' })).toBeVisible();
}

const list = (page) => page.getByRole('list', { name: '업무 목록' });

test('업무를 만들고 고치고 휴지통에 넣었다가 되살린다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await goTo(page, '전체 업무');
    await expect(page.getByText('조건에 맞는 업무가 없습니다')).toBeVisible();

    await createTask(page, {
      title: '주간 보고서 작성',
      dueDate: '2030-01-10',
      description: '첫 줄\n둘째 줄',
    });
    await expect(list(page).getByRole('button', { name: '주간 보고서 작성' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('업무를 만들었습니다.');

    // 고치기
    const form = page.getByRole('form', { name: '업무 상세' });
    await form.getByLabel('제목').fill('주간 보고서 제출');
    await form.getByLabel('우선순위').selectOption('1');
    await form.getByRole('button', { name: '저장' }).click();
    await expect(list(page).getByRole('button', { name: '주간 보고서 제출' })).toBeVisible();
    await expect(list(page).getByText('높음')).toBeVisible();
    await expect(form.getByLabel('설명')).toHaveValue('첫 줄\n둘째 줄');

    // 휴지통으로 옮기기
    await form.getByRole('button', { name: '휴지통으로 옮기기' }).click();
    await expect(page.getByRole('status')).toContainText('휴지통으로 옮겼습니다');
    await expect(list(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /휴지통 1/ })).toBeVisible();

    // 휴지통에서 되살리기
    await goTo(page, /휴지통/);
    const trash = page.getByRole('list', { name: '휴지통 목록' });
    await expect(trash.getByText('주간 보고서 제출')).toBeVisible();
    await trash.getByRole('button', { name: '되살리기' }).click();
    await expect(page.getByText('휴지통이 비어 있습니다.')).toBeVisible();
    await goTo(page, /전체 업무/);
    await list(page).getByRole('button', { name: '주간 보고서 제출' }).click();
    await expect(page.getByRole('form', { name: '업무 상세' }).getByLabel('설명')).toHaveValue(
      '첫 줄\n둘째 줄',
    );
  } finally {
    await app.close();
  }
});

test('삭제 알림의 되돌리기로 바로 되살린다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await goTo(page, '전체 업무');
    await createTask(page, { title: '복합기 토너 신청' });
    await page.getByRole('button', { name: '휴지통으로 옮기기' }).click();
    await page.getByRole('status').getByRole('button', { name: '되돌리기' }).click();
    await expect(list(page).getByRole('button', { name: '복합기 토너 신청' })).toBeVisible();
  } finally {
    await app.close();
  }
});

test('시작일이 마감일보다 늦으면 저장을 막고 적은 내용은 남긴다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await goTo(page, '전체 업무');
    await page.getByRole('button', { name: '새 업무' }).click();
    const form = page.getByRole('form', { name: '새 업무' });
    await form.getByLabel('제목').fill('교육 자료 검토');
    await form.getByLabel('시작일').fill('2030-01-05');
    await form.getByLabel('마감일').fill('2030-01-01');
    await form.getByLabel('설명').fill('남아 있어야 하는 메모');
    await form.getByRole('button', { name: '만들기' }).click();
    await expect(form.getByText('시작일이 마감일보다 늦습니다')).toBeVisible();
    await expect(form.getByLabel('설명')).toHaveValue('남아 있어야 하는 메모');
    await expect(form.getByLabel('시작일')).toHaveValue('2030-01-05');
    await expect(page.getByText('조건에 맞는 업무가 없습니다')).toBeVisible();

    await form.getByLabel('시작일').fill('2029-12-30');
    await form.getByRole('button', { name: '만들기' }).click();
    await expect(list(page).getByRole('button', { name: '교육 자료 검토' })).toBeVisible();
  } finally {
    await app.close();
  }
});

test('제목 검색, 완료 표시와 "완료 포함"', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await goTo(page, '전체 업무');
    await createTask(page, { title: '연말 정산 서류 취합' });
    await createTask(page, { title: '팀장 회의 안건 정리' });

    await page.getByLabel('제목으로 찾기').fill('정산');
    await expect(list(page).getByRole('listitem')).toHaveCount(1);
    await page.getByLabel('제목으로 찾기').fill('없는 제목');
    await expect(page.getByText('"없는 제목"이(가) 들어간 업무가 없습니다.')).toBeVisible();
    await page.getByLabel('제목으로 찾기').fill('');
    await expect(list(page).getByRole('listitem')).toHaveCount(2);

    // 오늘 완료한 업무는 체크해도 목록에 완료 모양으로 남는다(검토 수정 1-1)
    await page.getByLabel('팀장 회의 안건 정리 완료로 표시').check();
    await expect(list(page).getByRole('listitem')).toHaveCount(2);
    await expect(list(page).locator('li.is-done')).toHaveText(/팀장 회의 안건 정리/);
    await page.getByLabel('팀장 회의 안건 정리 완료로 표시').uncheck();
    await expect(list(page).locator('li.is-done')).toHaveCount(0);
    await page.getByLabel('팀장 회의 안건 정리 완료로 표시').check();
    await goTo(page, /오늘/);
    await goTo(page, /전체 업무/);
    await expect(list(page).locator('li.is-done')).toHaveCount(1);
    await page.getByLabel('완료 포함').check();
    await expect(list(page).getByRole('listitem')).toHaveCount(2);
    await expect(page.getByLabel('팀장 회의 안건 정리 완료로 표시')).toBeChecked();
  } finally {
    await app.close();
  }
});

test('앱을 껐다 켜도 업무가 남는다', async () => {
  let { app, page } = await openApp(dataDir);
  await goTo(page, '전체 업무');
  await createTask(page, { title: '법인카드 사용 내역 제출', dueDate: '2030-02-01' });
  await app.close();

  ({ app, page } = await openApp(dataDir));
  try {
    await goTo(page, '전체 업무');
    await expect(list(page).getByRole('button', { name: '법인카드 사용 내역 제출' })).toBeVisible();
  } finally {
    await app.close();
  }
});

test('응답이 늦으면 목록·휴지통에 스켈레톤이 보였다가 바뀐다', async () => {
  const { app, page } = await openApp(dataDir, { MY_SCHEDULE_TEST_IPC_DELAY_MS: '800' });
  try {
    await goTo(page, '전체 업무');
    await expect(page.getByRole('list', { name: '업무 목록 불러오는 중' })).toBeVisible();
    await expect(page.getByText('조건에 맞는 업무가 없습니다')).toBeVisible({ timeout: 5000 });
    await goTo(page, /휴지통/);
    await expect(page.getByRole('list', { name: '휴지통 불러오는 중' })).toBeVisible();
    await expect(page.getByText('휴지통이 비어 있습니다.')).toBeVisible({ timeout: 5000 });
  } finally {
    await app.close();
  }
});

test('휴지통에서 골라 영구 삭제한다(전체 선택·확인 창)', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await goTo(page, '전체 업무');
    for (const title of ['지울 업무 1', '지울 업무 2', '남길 업무']) {
      await createTask(page, { title });
      await list(page).getByRole('button', { name: title }).click();
      await page
        .getByRole('form', { name: '업무 상세' })
        .getByRole('button', { name: '휴지통으로 옮기기' })
        .click();
    }
    await goTo(page, /휴지통/);
    const trash = page.getByRole('list', { name: '휴지통 목록' });
    await expect(trash.getByRole('listitem')).toHaveCount(3);
    const purgeButton = page.getByRole('button', { name: /영구 삭제/ });
    await expect(purgeButton).toBeDisabled();

    // 전체 선택 후 하나 빼기
    await page.getByLabel('전체 선택').check();
    await expect(purgeButton).toHaveText('선택한 3건 영구 삭제');
    await page.getByLabel('남길 업무 고르기').uncheck();
    await expect(purgeButton).toHaveText('선택한 2건 영구 삭제');

    await purgeButton.click();
    const dialog = page.getByRole('alertdialog', { name: '선택한 업무 2건을 영구 삭제할까요?' });
    await expect(dialog).toContainText('되돌릴 수 없습니다');
    await expect(dialog.getByRole('button', { name: '취소' })).toBeFocused();
    await dialog.getByRole('button', { name: '2건 영구 삭제' }).click();

    await expect(page.getByRole('status')).toContainText('업무 2건을 영구 삭제했습니다.');
    await expect(trash.getByRole('listitem')).toHaveCount(1);
    await expect(trash.getByText('남길 업무')).toBeVisible();
    await expect(page.getByRole('button', { name: /휴지통 1/ })).toBeVisible();
  } finally {
    await app.close();
  }
});

test('업무 줄과 위험 버튼은 마우스를 올리면 색이 바뀌고, 사용 불가 버튼은 그대로다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    // 색 값은 라이트 모드 기준이다(검사 PC가 다크 모드여도 같게).
    await page.evaluate(() => window.api.ui.setPref('theme', 'light'));
    const bg = (locator) => locator.evaluate((el) => getComputedStyle(el).backgroundColor);
    await goTo(page, '전체 업무');
    await createTask(page, { title: '마우스 오버 확인' });
    await page.getByRole('button', { name: '닫기' }).click();
    const row = list(page).getByRole('listitem').first();
    await row.hover();
    await expect.poll(() => bg(row)).toBe('rgb(241, 244, 248)');

    await row.getByRole('button', { name: '마우스 오버 확인' }).click();
    await page
      .getByRole('form', { name: '업무 상세' })
      .getByRole('button', { name: '휴지통으로 옮기기' })
      .click();
    await goTo(page, /휴지통/);
    const purge = page.getByRole('button', { name: /영구 삭제/ });
    await expect(purge).toBeDisabled();
    const disabledBg = await bg(purge);
    await purge.hover({ force: true });
    expect(await bg(purge)).toBe(disabledBg);

    await page.getByLabel('전체 선택').check();
    await purge.hover();
    await expect.poll(() => bg(purge)).toBe('rgb(251, 238, 237)');
  } finally {
    await app.close();
  }
});
