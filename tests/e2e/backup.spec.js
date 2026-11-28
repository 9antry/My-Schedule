// 단계 6 화면 검사: 내보내기 → 업무 추가 → 되살리기, 자동 백업 목록에서 되살리기, 거부되는 파일.
// 파일 대화상자는 검사용 환경 변수로 경로를 주입한다(설치본에서는 무시).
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

/** 전체 업무 화면에서 업무를 만든다. */
async function createTask(page, title) {
  await goTo(page, /전체 업무/);
  await page.getByRole('button', { name: '새 업무' }).click();
  const form = page.getByRole('form', { name: '새 업무' });
  await form.getByLabel('제목').fill(title);
  await form.getByRole('button', { name: '만들기' }).click();
  await expect(page.getByRole('form', { name: '업무 상세' })).toBeVisible();
  await page.getByRole('button', { name: '닫기' }).click();
}

/** 백업 폴더 파일 이름들 */
const backupFiles = () => fs.readdirSync(path.join(dataDir, 'backups'));

test('내보낸 파일로 되살리면 나중에 만든 업무는 사라지고 이전 업무가 남는다', async () => {
  const exported = path.join(dataDir, '내보낸 백업.msbackup');
  const { app, page } = await openApp(dataDir, {
    MY_SCHEDULE_TEST_SAVE_PATH: exported,
    MY_SCHEDULE_TEST_OPEN_PATH: exported,
  });
  try {
    await createTask(page, '남길 업무');

    await goTo(page, '설정');
    // 처음에는 문서 폴더에서 연다고 알리고, 내보낸 뒤에는 그 폴더를 기억한다(검토 수정 7).
    await expect(page.getByTestId('last-dir').first()).toHaveText('처음에는 문서 폴더에서 엽니다.');
    await page.getByRole('button', { name: '저장 위치 골라 내보내기…' }).click();
    await expect(page.getByText('백업 파일을 저장했습니다.')).toBeVisible();
    await expect(page.getByTestId('last-dir').first()).toHaveText(`최근 사용한 폴더: ${dataDir}`);
    await expect(page.getByText(exported)).toBeVisible();
    expect(fs.existsSync(exported)).toBe(true);

    await createTask(page, '사라질 업무');

    await goTo(page, '설정');
    await page.getByRole('button', { name: '백업 파일 고르기…' }).click();
    const dialog = page.getByRole('alertdialog', { name: '지금 데이터를 이 백업으로 바꿀까요?' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('내보낸 백업.msbackup')).toBeVisible();
    await expect(dialog.getByText(/업무 1건/)).toBeVisible();
    // 기본 포커스는 "취소"
    await expect(dialog.getByRole('button', { name: '취소' })).toBeFocused();
    await dialog.getByRole('button', { name: '되살리기' }).click();

    await expect(page.getByText('백업 파일로 되살렸습니다.')).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/되살리기 전 백업: .*pre-restore-\d{8}-\d{6}\.db/)).toBeVisible();
    expect(backupFiles().some((f) => f.startsWith('pre-restore-'))).toBe(true);

    await goTo(page, /전체 업무/);
    await expect(page.getByText('남길 업무')).toBeVisible();
    await expect(page.getByText('사라질 업무')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('자동 백업 목록에서 골라 되살린다(Esc로 확인 창 닫기 포함)', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    // 켤 때 빈 데이터로 자동 백업을 하나 만든다.
    await createTask(page, '자동 백업 뒤 업무');

    await goTo(page, '설정');
    const list = page.getByRole('list', { name: '자동 백업 목록' });
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(list.getByText(/auto-\d{8}-\d{6}\.msbackup/)).toBeVisible();

    const restoreButton = list.getByRole('button', { name: /자동 백업으로 되살리기/ });
    await restoreButton.click();
    const dialog = page.getByRole('alertdialog', { name: '지금 데이터를 이 백업으로 바꿀까요?' });
    await expect(dialog.getByText(/업무 0건/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    await restoreButton.click();
    await dialog.getByRole('button', { name: '되살리기' }).click();
    await expect(page.getByText('백업 파일로 되살렸습니다.')).toBeVisible({ timeout: 10000 });

    await goTo(page, /전체 업무/);
    await expect(page.getByText('자동 백업 뒤 업무')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('보관 개수를 바꾸면 안내하고, 다시 들어와도 유지된다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await goTo(page, '설정');
    const keep = page.getByLabel('보관 개수');
    await expect(keep).toHaveValue('7');
    await keep.selectOption('3');
    await expect(page.getByText('보관 개수를 3개로 바꿨습니다.')).toBeVisible();
    await page.getByLabel('자동 백업 켜기').uncheck();
    await expect(page.getByText('자동 백업이 꺼져 있습니다.', { exact: false })).toBeVisible();

    await goTo(page, /전체 업무/);
    await goTo(page, '설정');
    await expect(page.getByLabel('보관 개수')).toHaveValue('3');
    await expect(page.getByLabel('자동 백업 켜기')).not.toBeChecked();
  } finally {
    await app.close();
  }
});

test('백업이 아닌 파일은 거부하고 지금 데이터를 바꾸지 않는다', async () => {
  const notBackup = path.join(dataDir, '메모.msbackup');
  fs.writeFileSync(notBackup, '그냥 글자 파일');
  const { app, page } = await openApp(dataDir, { MY_SCHEDULE_TEST_OPEN_PATH: notBackup });
  try {
    await createTask(page, '그대로 있을 업무');
    await goTo(page, '설정');
    await page.getByRole('button', { name: '백업 파일 고르기…' }).click();
    const alert = page.getByRole('alert');
    await expect(alert.getByText('My-Schedule 백업 파일이 아닙니다.')).toBeVisible();
    await expect(alert.getByText(/지금 데이터는 바꾸지 않았습니다/)).toBeVisible();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    await goTo(page, /전체 업무/);
    await expect(page.getByText('그대로 있을 업무')).toBeVisible();
  } finally {
    await app.close();
  }
});
