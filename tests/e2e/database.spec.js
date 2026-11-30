// 단계 1 화면 검사: 앱을 켜면 데이터 폴더에 DB가 만들어지고, 다시 켜도 유지된다.
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launchApp, makeDataDir, readUserVersion } from './helpers.js';

/** 백업 폴더의 마이그레이션 전 백업 파일 */
const preMigrationBackups = (dir) =>
  (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter((f) => f.startsWith('pre-migration-'));

// 앱에 들어 있는 마이그레이션 수(= 최신 스키마 버전)
const LATEST = fs
  .readdirSync(path.resolve('migrations'))
  .filter((f) => /^\d{4}_.+\.sql$/.test(f)).length;

test('처음 실행하면 최신 스키마의 DB를 만들고, 마이그레이션 전 백업은 만들지 않는다', async () => {
  const dataDir = makeDataDir();
  try {
    const app = await launchApp(dataDir);
    await (await app.firstWindow()).getByRole('navigation', { name: '메뉴' }).waitFor();
    await app.close();

    const dbFile = path.join(dataDir, 'data', 'my-schedule.db');
    expect(fs.existsSync(dbFile)).toBe(true);
    expect(readUserVersion(dbFile)).toBe(LATEST);
    const backups = path.join(dataDir, 'backups');
    // 자동 백업(auto-*)은 단계 6부터 켤 때 만든다. 여기서는 마이그레이션 전 백업만 본다.
    expect(preMigrationBackups(backups)).toEqual([]);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('다시 실행해도 같은 DB를 쓰고 마이그레이션 전 백업을 새로 만들지 않는다', async () => {
  const dataDir = makeDataDir();
  try {
    for (let i = 0; i < 2; i += 1) {
      const app = await launchApp(dataDir);
      await (await app.firstWindow()).getByRole('navigation', { name: '메뉴' }).waitFor();
      await app.close();
    }
    const dbFile = path.join(dataDir, 'data', 'my-schedule.db');
    expect(readUserVersion(dbFile)).toBe(LATEST);
    const backups = path.join(dataDir, 'backups');
    // 자동 백업(auto-*)은 단계 6부터 켤 때 만든다. 여기서는 마이그레이션 전 백업만 본다.
    expect(preMigrationBackups(backups)).toEqual([]);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
