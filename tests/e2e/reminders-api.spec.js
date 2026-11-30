// v0.2 2단계 화면 검사: 알림 설정·기록 IPC와 일정별 미리 알림 칸이 화면(preload)에서 메인·DB까지 이어지는지.
// 화면 칸은 4단계 검수 뒤에 만든다. 여기서는 window.api로 부른다.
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

test('알림 설정 기본값·저장·검사, 미리 알림 칸, 기록 목록', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    const result = await page.evaluate(async () => {
      const r = window.api.reminders;
      const before = await r.getSettings();
      const after = await r.setSettings({ eventMinutes: 15, allDayTime: '08:00' });
      let error = null;
      try {
        await r.setSettings({ dueTime: '25:00' });
      } catch (err) {
        error = err.fields;
      }
      const t = await window.api.tasks.create({
        title: '회의',
        startAt: '2030-03-04T10:00',
        reminderMinutes: 30,
      });
      return { before, after, error, minutes: t.reminderMinutes, missed: await r.list('missed') };
    });
    expect(result.before).toEqual({
      enabled: true,
      eventMinutes: 10,
      dueTime: '09:00',
      allDayTime: '09:00',
      lookbackDays: 7,
      sound: true,
    });
    expect(result.after).toMatchObject({ eventMinutes: 15, allDayTime: '08:00' });
    expect(result.error).toHaveProperty('dueTime');
    expect(result.minutes).toBe(30);
    expect(result.missed).toEqual([]);
  } finally {
    await app.close();
  }
});
