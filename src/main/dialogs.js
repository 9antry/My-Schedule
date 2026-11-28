// 백업 파일 저장·열기 대화상자. 검사에서는 환경 변수로 경로를 주입한다(설치본에서는 무시).
import { BrowserWindow } from 'electron';
import { BACKUP_EXT } from '../shared/constants.js';

/** 검사에서만 쓰는 환경 변수: 저장 대화상자 대신 이 경로를 쓴다. */
export const TEST_SAVE_PATH_ENV = 'MY_SCHEDULE_TEST_SAVE_PATH';
/** 검사에서만 쓰는 환경 변수: 열기 대화상자 대신 이 경로를 쓴다. */
export const TEST_OPEN_PATH_ENV = 'MY_SCHEDULE_TEST_OPEN_PATH';

const FILTERS = [
  { name: 'My-Schedule 백업', extensions: [BACKUP_EXT] },
  { name: '모든 파일', extensions: ['*'] },
];

/**
 * @param {import('electron').Dialog} dialog
 * @param {Record<string, string | undefined>} env
 * @param {boolean} isPackaged
 * @returns {{ chooseSavePath: (defaultName: string) => Promise<string | null>, chooseOpenPath: () => Promise<string | null> }}
 */
export function createDialogs(dialog, env, isPackaged) {
  const testSave = isPackaged ? undefined : env[TEST_SAVE_PATH_ENV];
  const testOpen = isPackaged ? undefined : env[TEST_OPEN_PATH_ENV];
  const parent = () => BrowserWindow.getFocusedWindow() ?? undefined;
  return {
    async chooseSavePath(defaultName) {
      if (testSave) return testSave;
      const { canceled, filePath } = await dialog.showSaveDialog(parent(), {
        title: '백업 파일 저장',
        defaultPath: `${defaultName}.${BACKUP_EXT}`,
        filters: FILTERS.slice(0, 1),
      });
      return canceled || !filePath ? null : filePath;
    },
    async chooseOpenPath() {
      if (testOpen) return testOpen;
      const { canceled, filePaths } = await dialog.showOpenDialog(parent(), {
        title: '되살릴 백업 파일 고르기',
        properties: ['openFile'],
        filters: FILTERS,
      });
      return canceled || !filePaths.length ? null : filePaths[0];
    },
  };
}
