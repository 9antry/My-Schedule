// 메인 창 만들기와 창 단위 보안 설정.
import { BrowserWindow } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

/** 창의 보안 설정(P9). 검사에서도 이 값을 기준으로 확인한다. */
export const SECURE_WEB_PREFERENCES = Object.freeze({
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  webSecurity: true,
  allowRunningInsecureContent: false,
  webviewTag: false,
});

/**
 * 메인 창을 만든다. 다른 페이지로 이동하거나 새 창을 여는 것은 막는다.
 * @param {{ devServerUrl?: string, backgroundColor?: string }} [options]
 * @returns {BrowserWindow}
 */
export function createMainWindow({ devServerUrl, backgroundColor = '#ffffff' } = {}) {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    // 최소 창 크기(검토 수정 1-2). 좁으면 화면이 반응형으로 바뀐다.
    minWidth: 640,
    minHeight: 480,
    title: 'My-Schedule',
    show: false,
    // 화면 모드에 맞춘 배경색. 화면이 그려지기 전에도 흰색이 번쩍이지 않는다.
    backgroundColor,
    webPreferences: {
      ...SECURE_WEB_PREFERENCES,
      preload: path.join(currentDir, '../preload/index.cjs'),
    },
  });

  win.once('ready-to-show', () => win.show());

  // 앱 화면 밖으로 이동하지 않는다(링크 클릭·끌어다 놓기 등).
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  // 새 창은 열지 않는다.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  if (devServerUrl) {
    win.loadURL(devServerUrl);
  } else {
    win.loadFile(path.join(currentDir, '../renderer/index.html'));
  }
  return win;
}
