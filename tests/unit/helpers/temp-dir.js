// 검사용 임시 폴더. 검사가 끝나면 지운다. 실제 사용자 데이터 폴더는 쓰지 않는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach } from 'vitest';

const created = [];

afterEach(() => {
  while (created.length) {
    fs.rmSync(created.pop(), { recursive: true, force: true });
  }
});

/**
 * 이 검사에서만 쓰는 빈 임시 폴더를 만든다.
 * @returns {string}
 */
export function makeTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'my-schedule-test-'));
  created.push(dir);
  return dir;
}
