// 데이터·백업 폴더 위치.
import path from 'node:path';

/** 검사에서 데이터 폴더를 임시 폴더로 바꿀 때 쓰는 환경 변수 이름. */
export const DATA_DIR_ENV = 'MY_SCHEDULE_DATA_DIR';

/**
 * 데이터 기준 폴더를 정한다. 환경 변수가 있으면 그것을, 없으면 Electron의 userData 폴더를 쓴다.
 * @param {string} userDataDir Electron `app.getPath('userData')`
 * @param {Record<string, string | undefined>} env 환경 변수
 * @returns {string}
 */
export function resolveBaseDir(userDataDir, env) {
  const override = env[DATA_DIR_ENV];
  return override && override.trim() ? path.resolve(override) : userDataDir;
}

/**
 * 기준 폴더에서 DB 파일과 백업 폴더 경로를 만든다.
 * @param {string} baseDir
 * @returns {{ baseDir: string, dataDir: string, dbFile: string, backupDir: string }}
 */
export function getDataPaths(baseDir) {
  const dataDir = path.join(baseDir, 'data');
  return {
    baseDir,
    dataDir,
    dbFile: path.join(dataDir, 'my-schedule.db'),
    backupDir: path.join(baseDir, 'backups'),
  };
}
