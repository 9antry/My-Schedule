// 앱 시작점: 한 개만 실행, 보안 설정, DB 준비, IPC 등록, 창 생성.
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, session, shell } from 'electron';
import electronUpdater from 'electron-updater';
import path from 'node:path';
import { createBackupService } from './backup/service.js';
import { initDatabase } from './db/index.js';
import { createSettingsRepository } from './db/repositories/settings.js';
import { DbTooNewError } from './db/migrate.js';
import { createHandlers } from './ipc/handlers.js';
import { readTestOptions, registerHandlers } from './ipc/register.js';
import { getDataPaths, resolveBaseDir } from './paths.js';
import { blockExternalRequests } from './security.js';
import { createDialogs } from './dialogs.js';
import { normalizeTheme, THEME_SETTING_KEY, windowBackground } from './theme.js';
import {
  createFakeAutoUpdater,
  createUpdateHandlers,
  FakeCancellationToken,
  readUpdateTestOptions,
} from './updater.js';
import { appMenuTemplate, attachDevShortcuts } from './menu.js';
import { createMainWindow } from './window.js';

// 개발 실행(electron-vite dev)일 때만 값이 있다.
const devServerUrl = process.env.ELECTRON_RENDERER_URL;

// 개발 실행은 실제 데이터와 섞이지 않게 다른 폴더를 쓴다.
if (devServerUrl) app.setPath('userData', `${app.getPath('userData')}-dev`);

const paths = getDataPaths(resolveBaseDir(app.getPath('userData'), process.env));
// 데이터 폴더를 따로 지정한 실행(검사)은 Electron 프로필도 그 안에 둔다.
// 그래야 설치본이 켜져 있어도 한 개만 실행 잠금에 막히지 않고, 화면 저장소도 섞이지 않는다.
if (paths.baseDir !== app.getPath('userData')) {
  app.setPath('userData', path.join(paths.baseDir, 'electron-profile'));
}
// 되살리기 뒤 연결이 바뀌므로 연결은 store.db 하나로만 주고받는다.
/** @type {{ db: import('better-sqlite3').Database | null }} */
const store = { db: null };
const backup = createBackupService({ store, paths });
/** 켜 둔 동안 자동 백업이 필요한지 한 시간마다 본다. */
const AUTO_CHECK_MS = 60 * 60 * 1000;
/** @type {NodeJS.Timeout | null} */
let autoTimer = null;

/**
 * DB를 연다. 실패하면 안내를 띄우고 앱을 끝낸다. 이때 데이터 파일은 바꾸지 않는다.
 * @returns {Promise<boolean>} 성공 여부
 */
async function prepareDatabase() {
  try {
    ({ db: store.db } = await initDatabase(paths));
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

/**
 * 화면 모드를 적용한다. 열린 창의 배경색도 맞춘다.
 * @param {string} theme
 */
function applyTheme(theme) {
  nativeTheme.themeSource = normalizeTheme(theme);
  const color = windowBackground(nativeTheme.shouldUseDarkColors);
  for (const win of BrowserWindow.getAllWindows()) win.setBackgroundColor(color);
}

/** 창 만들기(화면 모드에 맞춘 배경색으로). 개발 실행에서만 개발자 도구·새로 고침 단축키를 붙인다. */
function openWindow() {
  const win = createMainWindow({
    devServerUrl,
    backgroundColor: windowBackground(nativeTheme.shouldUseDarkColors),
  });
  if (!app.isPackaged) attachDevShortcuts(win.webContents, process.platform);
  return win;
}

/**
 * 업데이트 확인 처리기(P10). 설치본은 electron-updater(GitHub Release, 토큰 없음)를 쓰고,
 * 개발 실행은 확인하지 않는다. 검사 실행은 환경 변수로 가짜 업데이트를 쓴다(설치본에서는 무시).
 * 업데이트 요청은 메인 프로세스에서만 하며, 화면 세션의 외부 네트워크 차단(security.js)은 그대로다.
 */
function updateHandlers() {
  const fake = readUpdateTestOptions(process.env, app.isPackaged);
  return createUpdateHandlers({
    autoUpdater: fake ? createFakeAutoUpdater(fake) : electronUpdater.autoUpdater,
    CancellationToken: fake ? FakeCancellationToken : electronUpdater.CancellationToken,
    currentVersion: app.getVersion(),
    enabled: app.isPackaged || Boolean(fake),
    platform: fake?.platform || process.platform,
    openExternal: (url) => shell.openExternal(url),
    send: (channel, payload) => {
      for (const win of BrowserWindow.getAllWindows()) win.webContents.send(channel, payload);
    },
  });
}

/** IPC 처리기를 등록한다. */
function registerIpcHandlers() {
  registerHandlers(
    ipcMain,
    createHandlers({
      store,
      backup,
      dialogs: createDialogs(dialog, process.env, app.isPackaged, app.getPath('documents')),
      onThemeChange: applyTheme,
      appInfo: () => ({
        name: app.getName(),
        version: app.getVersion(),
        dataDir: paths.baseDir,
      }),
    }),
    readTestOptions(process.env, app.isPackaged),
  );
  registerHandlers(ipcMain, updateHandlers(), readTestOptions(process.env, app.isPackaged));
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
    // 창 위 메뉴 막대를 없앤다(Mac은 앱 이름·편집 메뉴만). menu.js 참고
    const menu = appMenuTemplate(process.platform);
    Menu.setApplicationMenu(menu ? Menu.buildFromTemplate(menu) : null);
    blockExternalRequests(session.defaultSession, devServerUrl);
    if (!(await prepareDatabase())) return;
    registerIpcHandlers();
    // 저장된 화면 모드를 창을 만들기 전에 적용한다. 시스템 모드가 바뀌면 창 배경색도 맞춘다.
    applyTheme(createSettingsRepository(store.db).get(THEME_SETTING_KEY));
    nativeTheme.on('updated', () => {
      const color = windowBackground(nativeTheme.shouldUseDarkColors);
      for (const win of BrowserWindow.getAllWindows()) win.setBackgroundColor(color);
    });
    // 자동 백업은 실패해도 앱을 막지 않는다(결과는 설정 화면·알림으로 보여 준다).
    await backup.runAutoBackup();
    autoTimer = setInterval(() => backup.runAutoBackup(), AUTO_CHECK_MS);
    openWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) openWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  // 끝낼 때 DB를 닫아 WAL 내용을 본 파일에 반영한다.
  app.on('will-quit', () => {
    if (autoTimer) clearInterval(autoTimer);
    if (store.db?.open) store.db.close();
    store.db = null;
  });
}
