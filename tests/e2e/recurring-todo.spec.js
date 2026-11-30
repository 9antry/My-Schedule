// D15 7단계 화면 검사: 반복 할 일 일정(D5)을 목록에서 완료하면 다음 회차가 생기고, 완료를 풀면 거둔다.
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

test('목록에서 완료하면 다음 회차를 알리고 만든다. 완료를 풀면 다음 회차를 거둔다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    // 2030-03-08은 금요일. 검사하는 날보다 뒤라 다음 회차는 3월 15일이다
    await page.evaluate(() =>
      window.api.tasks.create({
        title: '주간 보고',
        dueDate: '2030-03-08',
        rrule: 'FREQ=WEEKLY;BYDAY=FR',
      }),
    );
    await goTo(page, /전체 일정/);
    const list = page.getByRole('list', { name: '일정 목록' });
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(list).toContainText('3월 8일 마감');

    // check()는 누른 직후 체크 상태를 확인하는데, 저장이 끝나고 목록을 다시 불러오기 전 잠깐 예전 상태가 보여
    // 가끔 실패한다. 누른 뒤 실제 결과(알림·줄)를 기다린다
    await list.getByRole('checkbox', { name: '주간 보고 완료로 표시' }).click();
    await expect(page.getByText('다음 회차를 만들었습니다(3월 15일 마감).')).toBeVisible();
    // 오늘 완료한 행은 목록에 남고(검토 수정 1-1), 다음 회차가 더해진다
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await expect(list).toContainText('3월 15일 마감');

    await list.getByRole('checkbox', { name: '주간 보고 완료로 표시' }).first().click();
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(list).toContainText('3월 8일 마감');
    const all = await page.evaluate(() => window.api.tasks.list({ includeDone: true }));
    expect(all.map((t) => [t.dueDate, t.status, t.rrule])).toEqual([
      ['2030-03-08', 'todo', 'FREQ=WEEKLY;BYDAY=FR'],
    ]);
  } finally {
    await app.close();
  }
});
