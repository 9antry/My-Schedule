// 메인 오류의 code·fields가 화면까지 오는지 검사(contextBridge가 Error의 추가 속성을 버리던 문제).
// - 메인에서만 걸리는 칸 오류(지운 프로젝트·태그)가 일정 상세의 해당 칸에 붙는다
// - 백업 되살리기 거절은 code별 제목(REJECT_TEXT)으로 안내한다
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { goTo, makeDataDir, openApp } from './helpers.js';

let dataDir;
test.beforeEach(() => {
  dataDir = makeDataDir();
});
test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const nav = (page) => page.getByRole('navigation', { name: '메뉴' });

/** 사이드바에서 프로젝트·태그를 만든다. */
async function addCategory(page, group, name) {
  await nav(page)
    .getByRole('button', { name: `${group} 추가`, exact: true })
    .click();
  const form = nav(page).getByRole('form', { name: `새 ${group} 이름` });
  await form.getByRole('textbox').fill(name);
  await form.getByRole('button', { name: '만들기' }).click();
  await expect(form).toHaveCount(0);
}

test('메인에서만 걸리는 오류(지운 프로젝트·태그)가 해당 칸에 붙는다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await addCategory(page, '프로젝트', '곧 지울 프로젝트');
    await addCategory(page, '태그', '곧지울태그');
    await goTo(page, /전체 일정/);
    await page.getByRole('button', { name: '새 일정' }).click();
    const form = page.getByRole('form', { name: '새 일정' });
    await form.getByLabel('제목').fill('지운 분류 확인');
    const project = form.getByLabel('프로젝트');
    await project.selectOption({ label: '곧 지울 프로젝트' });
    await form.getByLabel('#곧지울태그').check();

    // 화면 모르게 메인에서 프로젝트·태그를 지운다(화면 검사는 통과하고 메인 검사에서만 걸린다)
    await page.evaluate(async () => {
      const [p] = await window.api.projects.list();
      const [t] = await window.api.tags.list();
      await window.api.projects.remove(p.id);
      await window.api.tags.remove(t.id);
    });

    await form.getByRole('button', { name: '만들기' }).click();
    await expect(project).toHaveAttribute('aria-invalid', 'true');
    await expect(project).toHaveAccessibleDescription('프로젝트를 찾을 수 없습니다.');
    // 칸에 붙었으니 양식 아래 일반 오류(role=alert)로는 나오지 않는다
    await expect(form.getByRole('alert')).toHaveCount(0);

    // 프로젝트를 비우면 다음 메인 오류(태그)가 태그 칸에 붙는다
    await project.selectOption('');
    await form.getByRole('button', { name: '만들기' }).click();
    const tags = form.getByRole('group', { name: '태그' });
    await expect(tags).toHaveAccessibleDescription('태그를 찾을 수 없습니다.');
    await expect(project).not.toHaveAttribute('aria-invalid');
  } finally {
    await app.close();
  }
});

/**
 * 고를 파일을 정해 앱을 열고, 설정에서 "백업 파일 고르기"를 누른 뒤 거절 안내를 돌려준다.
 * @param {string} file
 */
async function rejectNotice(file) {
  const opened = await openApp(dataDir, { MY_SCHEDULE_TEST_OPEN_PATH: file });
  await goTo(opened.page, '설정');
  await opened.page.getByRole('button', { name: '백업 파일 고르기…' }).click();
  return {
    ...opened,
    alert: opened.page.getByRole('alert').filter({ has: opened.page.locator('strong') }),
  };
}

test('되살리기 거절은 code별 제목으로 안내한다(백업 아님·깨짐·새 버전)', async () => {
  // 앱을 한 번 켜서 자동 백업(진짜 백업 파일)을 만든다
  const first = await openApp(dataDir);
  await first.app.close();
  const backups = path.join(dataDir, 'backups');
  const real = path.join(
    backups,
    fs.readdirSync(backups).find((f) => f.startsWith('auto-')),
  );

  const foreign = path.join(dataDir, '메모.msbackup');
  fs.writeFileSync(foreign, '그냥 글자 파일');
  // SQLite 머리말은 있지만 뒤가 깨진 파일
  const broken = path.join(dataDir, '깨짐.msbackup');
  const head = fs.readFileSync(real).subarray(0, 100);
  fs.writeFileSync(broken, Buffer.concat([head, Buffer.alloc(4096, 0xab)]));
  // 스키마 버전(user_version, 머리말 60번째 바이트부터 4바이트)을 아주 크게 바꾼 백업
  const tooNew = path.join(dataDir, '새버전.msbackup');
  const copy = Buffer.from(fs.readFileSync(real));
  copy.writeUInt32BE(999, 60);
  fs.writeFileSync(tooNew, copy);

  for (const [file, title, body] of [
    [foreign, 'My-Schedule 백업 파일이 아닙니다.', '.msbackup 파일을 골라 주세요.'],
    [broken, '이 파일은 열 수 없습니다.', '다른 백업 파일을 골라 주세요.'],
    [tooNew, '더 새 버전 앱에서 만든 백업입니다.', '앱을 새 버전으로 설치한 뒤'],
  ]) {
    const { app, page, alert } = await rejectNotice(file);
    try {
      await expect(alert.locator('strong')).toHaveText(title);
      await expect(alert).toContainText(body);
      // code를 못 받으면 나오던 기본 제목은 나오지 않는다
      await expect(page.getByText('파일을 확인하지 못했습니다.')).toHaveCount(0);
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
    } finally {
      await app.close();
    }
  }
});
