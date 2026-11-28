// 공용 화면 부품(src/renderer/components/ui/) 화면 검사.
// - Dialog(네이티브 dialog 모달): 뒤 화면을 누를 수 없고, Tab은 창 안에서 돌고, Escape는 창만 닫고 연 곳으로 포커스를 돌려준다
// - TextField·오류 문구: 오류가 있으면 aria-invalid와 오류 문구(aria-describedby)가 칸에 이어진다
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

/** 사이드바에서 태그를 만든다. 이름 양식을 돌려준다(닫혔으면 이미 사라짐). */
async function addTag(page, name) {
  await nav(page).getByRole('button', { name: '태그 추가' }).click();
  const form = nav(page).getByRole('form', { name: '새 태그 이름' });
  await form.getByRole('textbox').fill(name);
  await form.getByRole('button', { name: '만들기' }).click();
  return form;
}

test('확인 창은 모달이다: 뒤 화면은 눌리지 않고 Tab은 창 안에서 돌며, Escape는 창만 닫고 포커스를 돌려준다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await expect(await addTag(page, '회의')).toHaveCount(0);
    // 태그 화면에서 업무 하나를 만들어 상세 패널을 열어 둔다
    await page.getByRole('button', { name: '새 업무' }).click();
    const form = page.getByRole('form', { name: '새 업무' });
    await form.getByLabel('제목').fill('안건 정리');
    await form.getByLabel('#회의').check();
    await form.getByRole('button', { name: '만들기' }).click();
    const detail = page.getByRole('form', { name: '업무 상세' });
    await expect(detail).toBeVisible();

    const newTask = page.getByRole('button', { name: '새 업무' });
    const box = await newTask.boundingBox();
    const opener = page.getByRole('button', { name: '태그 지우기' });
    await opener.click();

    const dialog = page.getByRole('alertdialog', { name: '"회의" 태그를 지울까요?' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAccessibleDescription('지우면 모든 업무에서 이 태그가 떨어집니다.');
    expect(await dialog.evaluate((e) => e.tagName === 'DIALOG' && e.matches(':modal'))).toBe(true);
    const cancel = dialog.getByRole('button', { name: '취소' });
    const confirm = dialog.getByRole('button', { name: '지우기' });
    await expect(cancel).toBeFocused();

    // Tab·Shift+Tab은 두 버튼 사이에서만 돈다
    await page.keyboard.press('Tab');
    await expect(confirm).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(confirm).toBeFocused();

    // 뒤 화면("새 업무" 버튼 자리)을 눌러도 아무 일이 없다
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(dialog).toBeVisible();
    await expect(page.getByRole('form', { name: '새 업무' })).toHaveCount(0);

    // Escape: 창만 닫고 상세 패널은 남는다. 포커스는 연 버튼으로
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(detail).toBeVisible();
    await expect(opener).toBeFocused();

    // 지우기
    await opener.click();
    await dialog.getByRole('button', { name: '지우기' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(nav(page).getByText('회의')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('입력 오류 문구는 칸에 이어진다(aria-invalid·aria-describedby)', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    // 이름 양식(TextField, 이름은 화면에서 숨김): 빈 이름, 같은 이름
    await expect(await addTag(page, '회의')).toHaveCount(0);
    const tagForm = await addTag(page, '');
    const tagName = tagForm.getByRole('textbox', { name: '새 태그 이름' });
    await expect(tagName).toHaveAttribute('aria-invalid', 'true');
    await expect(tagName).toHaveAccessibleDescription('이름을 적어 주세요.');
    await tagName.fill('회의');
    await expect(tagName).not.toHaveAttribute('aria-invalid');
    await tagForm.getByRole('button', { name: '만들기' }).click();
    await expect(tagName).toHaveAccessibleDescription(/같은 이름의 태그/);
    await tagForm.getByRole('button', { name: '취소' }).click();
    await expect(tagForm).toHaveCount(0);

    // 업무 상세 제목(TextField)
    await nav(page)
      .getByRole('button', { name: /전체 업무/ })
      .click();
    await page.getByRole('button', { name: '새 업무' }).click();
    const form = page.getByRole('form', { name: '새 업무' });
    await form.getByRole('button', { name: '만들기' }).click();
    const title = form.getByLabel('제목');
    await expect(title).toHaveAttribute('aria-invalid', 'true');
    await expect(title).toHaveAccessibleDescription('제목을 적어 주세요.');

    // 날짜 순서 오류는 시작일·마감일 두 칸에 모두 이어지고, 제목 오류와 한 번에 같이 보인다
    await form.getByLabel('시작일', { exact: true }).fill('2030-02-01');
    await form.getByLabel('마감일', { exact: true }).fill('2030-01-01');
    await form.getByRole('button', { name: '만들기' }).click();
    await expect(title).toHaveAccessibleDescription('제목을 적어 주세요.');
    for (const name of ['시작일', '마감일']) {
      const input = form.getByLabel(name, { exact: true });
      await expect(input).toHaveAttribute('aria-invalid', 'true');
      await expect(input).toHaveAccessibleDescription(/시작일이 마감일보다 늦습니다/);
    }
    // 제목을 고치면 날짜 오류만 남는다
    await title.fill('날짜 순서 확인');
    await form.getByRole('button', { name: '만들기' }).click();
    await expect(form.getByLabel('시작일', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(title).not.toHaveAttribute('aria-invalid');
    await expect(title).toHaveAccessibleDescription('');
  } finally {
    await app.close();
  }
});
