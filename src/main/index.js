// 앱 시작점: 한 개만 실행, 보안 설정, DB 준비, IPC 등록, 창 생성.
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  Notification,
  powerMonitor,
  session,
  shell,
  Tray,
} from 'electron';
import electronUpdater from 'electron-updater';
import path from 'node:path';
import { createBackupService } from './backup/service.js';
import { initDatabase } from './db/index.js';
import { SNOOZE_MINUTES, createReminderRepository } from './db/repositories/reminders.js';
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
import { APP_USER_MODEL_ID, createNotifier } from './reminders/notifier.js';
import { createReminderScheduler } from './reminders/scheduler.js';
import { readReminderTestOptions } from './reminders/test-options.js';
import {
  IPC,
  REMINDER_CHANGED_EVENT,
  REMINDER_OPEN_EVENT,
  REMINDER_MISSED_EVENT,
} from '../shared/constants.js';
import { createMainWindow } from './window.js';
import {
  CLOSE_TO_TRAY_KEY,
  TRAY_HINT,
  TRAY_HINT_KEY,
  closeAction,
  createTrayController,
  readFlag,
} from './tray.js';
import { addMinutes, dateOf, localDateTimeString } from '../shared/time.js';
import { createLoginItem, startsHidden } from './login-item.js';
import { ValidationError } from '../shared/ipc-result.js';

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

// ── 알림(v0.2 3단계, 계획 docs/plans/9antry/2026-11-30-reminders-tray.md 4.2) ──
const reminderTest = readReminderTestOptions(process.env, app.isPackaged);
// 검사 실행은 지금 시각을 정해 시작하고, 검사가 앞당길 수 있게 어긋남(ms)을 둔다(설치본에서는 0 그대로)
let clockOffset = reminderTest.startAt ? reminderTest.startAt.getTime() - Date.now() : 0;
/** @type {Array<object> | null} 검사 실행에서 가로챈 알림 */
const capturedNotifications = reminderTest.capture ? [] : null;
let reminderRepoCache = { db: null, repo: null };
const reminderRepo = () => {
  if (!store.db) return null;
  if (reminderRepoCache.db !== store.db) {
    reminderRepoCache = { db: store.db, repo: createReminderRepository(store.db) };
  }
  return reminderRepoCache.repo;
};

// ── 트레이와 창 닫기(v0.2 6단계, 계획 4.5) ──
/** 앱을 끝내는 중(트레이 "종료", 업데이트 설치, OS 종료). 이때는 창 닫기를 숨기기로 바꾸지 않는다 */
let quitting = false;
const settingsRepo = () => (store.db ? createSettingsRepository(store.db) : null);
const closeToTray = () => readFlag(settingsRepo()?.get(CLOSE_TO_TRAY_KEY) ?? null, true);
// 트레이 아이콘: 설치본은 resources/icon.ico(extraResources), 개발·검사 실행은 build/icon.ico
const trayIcon = app.isPackaged
  ? path.join(process.resourcesPath, 'icon.ico')
  : path.join(app.getAppPath(), 'build', 'icon.ico');
const tray = createTrayController({
  Tray,
  Menu,
  icon: trayIcon,
  onOpen: () => revealWindow(),
  onQuit: () => app.quit(),
});

// ── 자동 실행(v0.2 9단계, 계획 4.7): 설치본에서만. 자동 실행으로 켜지면(--hidden) 창 없이 트레이로 시작한다 ──
const loginItem = createLoginItem({
  app,
  packaged: app.isPackaged,
  env: process.env,
  name: APP_USER_MODEL_ID,
});
const hiddenStart = startsHidden(process.argv);
/** 창과 시작 설정(설정 화면) */
const windowPrefs = () => ({ closeToTray: closeToTray(), ...loginItem.get() });

/** 트레이 툴팁·메뉴를 다음 알림으로 고친다 */
function updateTray() {
  tray.update({
    next: scheduler.next(),
    today: dateOf(localDateTimeString(new Date(Date.now() + clockOffset))),
    enabled: reminderRepo()?.getSettings().enabled ?? true,
  });
}

/**
 * 창 닫기(X): 트레이로 숨김이면 숨기고, 처음이면 한 번 안내한다(Q4·Q5).
 * @param {BrowserWindow} win
 */
function handleWindowClose(win) {
  win.on('close', (event) => {
    const settings = settingsRepo();
    const decision = closeAction({
      quitting,
      closeToTray: closeToTray(),
      hintShown: readFlag(settings?.get(TRAY_HINT_KEY) ?? null, false),
    });
    if (decision.action === 'close') return;
    event.preventDefault();
    win.hide();
    if (decision.hint) {
      settings?.set(TRAY_HINT_KEY, '1');
      notifier.notice(TRAY_HINT);
    }
  });
}

/**
 * 창을 보이고 앞으로 가져온다(없으면 만든다). 다 그린 뒤 화면에 이벤트를 보낸다.
 * @param {string} [channel]
 * @param {unknown} [payload]
 */
function revealWindow(channel, payload) {
  let [win] = BrowserWindow.getAllWindows();
  const send = () => channel && win.webContents.send(channel, payload);
  if (!win) {
    win = openWindow();
    win.webContents.once('did-finish-load', send);
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  send();
}

const notifier = createNotifier({
  Notification,
  capture: capturedNotifications,
  onOpen: (payload) => revealWindow(REMINDER_OPEN_EVENT, payload),
  onOpenMissed: (count) => revealWindow(REMINDER_MISSED_EVENT, { count }),
  onOpenApp: () => revealWindow(),
  onSnooze: (logId) => snoozeReminder(logId),
});

/**
 * 다시 알림(8단계, Q11): 지금부터 10분 뒤에 다시 띄운다. 알림 단추·앱 안 단추가 부른다.
 * @param {string} logId
 */
function snoozeReminder(logId) {
  const repo = reminderRepo();
  if (!repo) return null;
  const until = addMinutes(localDateTimeString(new Date(Date.now() + clockOffset)), SNOOZE_MINUTES);
  const result = repo.snooze(logId, until);
  scheduler.refresh();
  // 열린 화면은 지난 알림 목록·건수를 다시 읽는다
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send(REMINDER_CHANGED_EVENT);
  return result;
}
const scheduler = createReminderScheduler({
  repo: reminderRepo,
  now: () => new Date(Date.now() + clockOffset),
  show: (r) => notifier.show(r, { sound: reminderRepo()?.getSettings().sound ?? true }),
  showMissed: (list) => {
    notifier.showMissed(list, { sound: reminderRepo()?.getSettings().sound ?? true });
    // 열린 화면은 지난 알림 목록·건수를 다시 읽는다
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send(REMINDER_CHANGED_EVENT);
  },
  onError: (err) => console.error('알림 스케줄러 오류', err),
  onArm: () => updateTray(),
});

/** 저장하면 알림을 다시 계산하는 IPC(일정·회차·설정·되살리기) */
const RESCHEDULE_CHANNELS = new Set([
  IPC.TASKS_CREATE,
  IPC.TASKS_UPDATE,
  IPC.TASKS_REMOVE,
  IPC.TASKS_RESTORE,
  IPC.TASKS_PURGE,
  IPC.TASKS_EDIT_OCCURRENCE,
  IPC.TASKS_REMOVE_OCCURRENCE,
  IPC.REMINDERS_SET_SETTINGS,
  IPC.BACKUP_RESTORE,
]);

/**
 * 처리기가 끝난 뒤 알림을 다시 계산하도록 감싼다.
 * @param {Record<string, (...args: unknown[]) => unknown>} handlers
 */
function withReschedule(handlers) {
  return Object.fromEntries(
    Object.entries(handlers).map(([channel, fn]) => [
      channel,
      RESCHEDULE_CHANNELS.has(channel)
        ? async (...args) => {
            const result = await fn(...args);
            scheduler.refresh();
            return result;
          }
        : fn,
    ]),
  );
}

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
  handleWindowClose(win);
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
    withReschedule(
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
    ),
    readTestOptions(process.env, app.isPackaged),
  );
  registerHandlers(ipcMain, updateHandlers(), readTestOptions(process.env, app.isPackaged));
  // 다음 알림(설정 화면의 "다음 알림" 줄). 스케줄러가 걸어 둔 값을 그대로 준다
  registerHandlers(
    ipcMain,
    {
      [IPC.REMINDERS_NEXT]: () => scheduler.next(),
      [IPC.REMINDERS_SNOOZE]: (logId) => snoozeReminder(logId),
      // 창과 시작 설정: 창 닫기(X) 동작(6단계), PC를 켤 때 자동 실행(9단계)
      [IPC.WINDOW_GET_PREFS]: () => windowPrefs(),
      [IPC.WINDOW_SET_PREF]: (key, value) => {
        if (key === 'closeToTray' && typeof value === 'boolean') {
          settingsRepo()?.set(CLOSE_TO_TRAY_KEY, value ? '1' : '0');
        } else if (key === 'openAtLogin' && typeof value === 'boolean') {
          if (!loginItem.set(value)) {
            throw new ValidationError({
              openAtLogin: '자동 실행은 설치된 앱에서만 바꿀 수 있습니다.',
            });
          }
        } else {
          throw new ValidationError({ [String(key)]: '창 설정 값이 올바르지 않습니다.' });
        }
        return windowPrefs();
      },
    },
    readTestOptions(process.env, app.isPackaged),
  );
}

// 같은 DB를 두 프로세스가 동시에 쓰지 않도록 앱은 한 개만 실행한다.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // 두 번째 실행은 숨긴 창(트레이)도 보이게 한다. 창이 없으면 만든다
  app.on('second-instance', () => {
    if (app.isReady() && store.db) revealWindow();
  });
  // 트레이 "종료"·업데이트 설치(quitAndInstall)·OS 종료: 창 닫기를 막지 않는다
  app.on('before-quit', () => {
    quitting = true;
  });

  // Windows 알림에 앱 이름·아이콘이 나오도록 앱 ID를 정한다(설치본 바로 가기와 같은 ID)
  if (process.platform === 'win32') app.setAppUserModelId(APP_USER_MODEL_ID);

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
    // 자동 실행으로 켜졌으면 창을 만들지 않는다. 트레이 "열기"·알림 누르기·두 번째 실행 때 만든다
    if (!hiddenStart) openWindow();
    // 트레이는 스케줄러보다 먼저 만든다(스케줄러가 다음 알림을 걸면 툴팁을 고친다)
    tray.create();

    // 알림 스케줄러: 지난 알림을 찾고 다음 알림을 건다. 절전에서 깨거나 잠금을 풀면 다시 계산한다
    scheduler.start();
    powerMonitor.on('resume', () => scheduler.refresh());
    powerMonitor.on('unlock-screen', () => scheduler.refresh());
    // 검사 실행에서만: 가로챈 알림과 시계 앞당기기를 메인에 둔다(app.evaluate로 쓴다)
    // app.evaluate는 디버거 연결로 들어와 다른 처리(화면 IPC의 DB 조회 등) 중간에 끼어들 수 있다.
    // 그러면 DB가 "다른 조회 중"이라 실패한다. 그래서 바꾸는 동작은 이벤트 루프에서 차례로 부른다(later)
    if (capturedNotifications) {
      const later = (fn) =>
        new Promise((resolve, reject) =>
          setImmediate(() => {
            try {
              resolve(fn());
            } catch (err) {
              reject(err);
            }
          }),
        );
      globalThis.__myScheduleTest = {
        notifications: capturedNotifications,
        advance: (ms) =>
          later(() => {
            clockOffset += ms;
            scheduler.refresh();
          }),
        nextAt: () => scheduler.nextAt(),
        // 가로챈 알림 누르기(what = 'click') · "10분 뒤 다시" 단추(what = 'snooze'). index가 음수면 뒤에서부터
        press: (index, what = 'click') => later(() => capturedNotifications.at(index)[what]()),
        tray: { state: () => tray.state(), click: (id) => later(() => tray.click(id)) },
      };
    }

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
    scheduler.stop();
    tray.destroy();
    if (store.db?.open) store.db.close();
    store.db = null;
  });
}
