// D15 2단계 화면 검사: 시간 일정·반복 IPC가 화면(preload)에서 메인·DB까지 이어지는지.
// 화면은 3단계 검수 뒤에 만든다. 여기서는 window.api로 부르고, 결과와 기존 화면이 그대로인지 본다.
// 메인 빌드(Electron의 Node ESM)에서 rrule을 불러 회차를 펼치는 경로도 이 검사로 확인한다.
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

test('시간 일정·반복 회차를 만들고 이번만·이후 모두 고치고 지운다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const result = await page.evaluate(async () => {
      const t = window.api.tasks;
      const m = await t.create({
        title: '주간 회의',
        startAt: '2026-11-30T10:00',
        endAt: '2026-11-30T11:00',
        location: '3층',
        rrule: 'FREQ=WEEKLY;BYDAY=MO,WE',
      });
      const starts = async () =>
        (await t.occurrences('2026-11-29', '2026-12-12')).map((o) => `${o.startAt} ${o.title}`);
      const first = await starts();
      await t.editOccurrence(m.id, '2026-12-02T10:00', 'this', { title: '장소 바뀜' });
      await t.editOccurrence(m.id, '2026-12-07T10:00', 'following', {
        startAt: '2026-12-07T14:00',
        endAt: '2026-12-07T15:00',
      });
      await t.removeOccurrence(m.id, '2026-11-30T10:00', 'this');
      const after = await starts();
      // 잘못된 입력은 칸 오류로 돌아온다
      let error = null;
      try {
        await t.create({ title: 'x', startAt: '2026-12-01T10:00', endAt: '2026-12-01T09:00' });
      } catch (err) {
        error = { code: err.code, fields: err.fields };
      }
      return { first, after, error, list: (await t.list({})).map((x) => x.title) };
    });
    expect(result.first).toEqual([
      '2026-11-30T10:00 주간 회의',
      '2026-12-02T10:00 주간 회의',
      '2026-12-07T10:00 주간 회의',
      '2026-12-09T10:00 주간 회의',
    ]);
    expect(result.after).toEqual([
      '2026-12-02T10:00 장소 바뀜',
      '2026-12-07T14:00 주간 회의',
      '2026-12-09T14:00 주간 회의',
    ]);
    expect(result.error.fields).toHaveProperty('endAt');
    // 목록에는 원본 두 줄(이후 모두로 나뉜 같은 묶음)만, 바꾼 회차는 따로 나오지 않는다
    expect(result.list).toEqual(['주간 회의', '주간 회의']);

    // 기존 화면(전체 일정)은 그대로 열리고 시간 일정도 목록에 보인다
    await goTo(page, /전체 일정/);
    await page.reload();
    await goTo(page, /전체 일정/);
    await expect(page.getByRole('button', { name: /주간 회의/ }).first()).toBeVisible();
  } finally {
    await app.close();
  }
});
