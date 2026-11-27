// 앱 시작점: 한 개만 실행, 보안 설정, DB 준비, IPC 등록, 창 생성.
import { app, BrowserWindow, dialog, ipcMain, session } from 'electron';
import { initDatabase } from './db/index.js';
import { DbTooNewError } from './db/migrate.js';
import { createHandlers } from './ipc/handlers.js';
import { readTestOptions, registerHandlers } from './ipc/register.js';
import { getDataPaths, resolveBaseDir } from './paths.js';
import { blockExternalRequests } from './security.js';
import { createMainWindow } from './window.js';

// 개발 실행(electron-vite dev)일 때만 값이 있다.
const devServerUrl = process.env.ELECTRON_RENDERER_URL;

// 개발 실행은 실제 데이터와 섞이지 않게 다른 폴더를 쓴다.
if (devServerUrl) app.setPath('userData', `${app.getPath('userData')}-dev`);

const paths = getDataPaths(resolveBaseDir(app.getPath('userData'), process.env));
/** @type {import('better-sqlite3').Database | null} */
let db = null;

/**
 * DB를 연다. 실패하면 안내를 띄우고 앱을 끝낸다. 이때 데이터 파일은 바꾸지 않는다.
 * @returns {Promise<boolean>} 성공 여부
 */
async function prepareDatabase() {
  try {
    ({ db } = await initDatabase(paths));
    return true;
  } catch (err) {
    const detail =
      err instanceof DbTooNewError
        ? err.message
        : `데이터를 여는 중 오류가 났습니다. 데이터는 바꾸지 않았습니다.\n\n${err.message}`;
    dialog.showErrorBox(
      'My-Schedule을 시작할 수 없습니다',
      `${detail}\n\n데이터 위치: ${paths.dbFile}`,
    );
    app.exit(1);
    return false;
  }
}

/** IPC 처리기를 등록한다. */
function registerIpcHandlers() {
  registerHandlers(
    ipcMain,
    createHandlers({
      db,
      appInfo: () => ({
        name: app.getName(),
        version: app.getVersion(),
        dataDir: paths.baseDir,
      }),
    }),
    readTestOptions(process.env, app.isPackaged),
  );
}

// 같은 DB를 두 프로세스가 동시에 쓰지 않도록 앱은 한 개만 실행한다.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    blockExternalRequests(session.defaultSession, devServerUrl);
    if (!(await prepareDatabase())) return;
    registerIpcHandlers();
    createMainWindow({ devServerUrl });

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow({ devServerUrl });
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  // 끝낼 때 DB를 닫아 WAL 내용을 본 파일에 반영한다.
  app.on('will-quit', () => {
    db?.close();
    db = null;
  });
}
