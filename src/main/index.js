// 앱 시작점: 한 개만 실행, 보안 설정, IPC 등록, 창 생성.
import { app, BrowserWindow, ipcMain, session } from 'electron';
import { IPC } from '../shared/constants.js';
import { blockExternalRequests } from './security.js';
import { createMainWindow } from './window.js';

// 개발 실행(electron-vite dev)일 때만 값이 있다.
const devServerUrl = process.env.ELECTRON_RENDERER_URL;

/** IPC 처리기를 등록한다. */
function registerIpcHandlers() {
  ipcMain.handle(IPC.APP_GET_INFO, () => ({
    name: app.getName(),
    version: app.getVersion(),
  }));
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

  app.whenReady().then(() => {
    blockExternalRequests(session.defaultSession, devServerUrl);
    registerIpcHandlers();
    createMainWindow({ devServerUrl });

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow({ devServerUrl });
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
