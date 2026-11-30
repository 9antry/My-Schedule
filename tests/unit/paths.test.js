// 단계 1 검사: 데이터 폴더 위치.
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DATA_DIR_ENV, getDataPaths, resolveBaseDir } from '../../src/main/paths.js';

describe('resolveBaseDir', () => {
  const userData = path.resolve('/Users/me/AppData/My-Schedule');

  it('환경 변수가 없으면 userData를 쓴다', () => {
    expect(resolveBaseDir(userData, {})).toBe(userData);
    expect(resolveBaseDir(userData, { [DATA_DIR_ENV]: '  ' })).toBe(userData);
  });

  it('환경 변수가 있으면 그 폴더를 쓴다', () => {
    const tmp = path.resolve('/tmp/test-data');
    expect(resolveBaseDir(userData, { [DATA_DIR_ENV]: tmp })).toBe(tmp);
  });
});

describe('getDataPaths', () => {
  it('DB는 data/, 백업은 backups/ 아래에 둔다', () => {
    const base = path.resolve('/base');
    expect(getDataPaths(base)).toEqual({
      baseDir: base,
      dataDir: path.join(base, 'data'),
      dbFile: path.join(base, 'data', 'my-schedule.db'),
      backupDir: path.join(base, 'backups'),
    });
  });
});
