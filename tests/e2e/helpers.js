// 화면 검사 공용 도구. 앱은 항상 임시 데이터 폴더로 실행한다(실제 데이터 보호).
import { _electron as electron } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * 검사용 빈 데이터 폴더를 만든다.
 * @returns {string}
 */
export function makeDataDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'my-schedule-e2e-'));
}

/**
 * 정식 빌드(out/)를 지정한 데이터 폴더로 실행한다.
 * @param {string} dataDir
 * @returns {Promise<import('@playwright/test').ElectronApplication>}
 */
export function launchApp(dataDir) {
  return electron.launch({
    args: ['.'],
    env: { ...process.env, MY_SCHEDULE_DATA_DIR: dataDir },
  });
}

/**
 * SQLite 파일 머리말에서 user_version(스키마 버전)을 읽는다. 앱을 닫은 뒤에 읽는다.
 * 검사 쪽 Node에서는 Electron용 better-sqlite3를 열 수 없어 파일 머리말을 직접 읽는다.
 * @param {string} dbFile
 * @returns {number}
 */
export function readUserVersion(dbFile) {
  const fd = fs.openSync(dbFile, 'r');
  try {
    const buf = Buffer.alloc(4);
    fs.readSync(fd, buf, 0, 4, 60);
    return buf.readUInt32BE(0);
  } finally {
    fs.closeSync(fd);
  }
}
