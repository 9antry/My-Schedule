// 백업·되살리기·자동 백업(계획 단계 6). DB 연결은 store.db로 주고받아, 되살린 뒤 새 연결로 바꾼다.
import fs from 'node:fs';
import path from 'node:path';
import { AUTO_BACKUP_KEEP, BACKUP_EXT } from '../../shared/constants.js';
import { NotFoundError, ValidationError } from '../../shared/ipc-result.js';
import { openDatabase } from '../db/connection.js';
import { migrate } from '../db/migrate.js';
import { MIGRATIONS } from '../db/migrations.js';
import { createSettingsRepository } from '../db/repositories/settings.js';
import { fileTimestamp, snapshotDatabase, uniqueFilePath } from '../db/snapshot.js';
import { removeDbFile, removeSidecars, stageBackup } from './inspect.js';

/** 자동 백업 간격: 마지막 자동 백업에서 24시간이 지나면 새로 만든다. */
export const AUTO_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** 앱이 만든 자동 백업 파일 이름. 자동 정리는 이 이름에 맞는 파일만 지운다. */
export const AUTO_FILE_PATTERN = new RegExp(`^auto-(\\d{8})-(\\d{6})(-\\d+)?\\.${BACKUP_EXT}$`);

/** app_settings 키 */
export const SETTING_KEYS = Object.freeze({
  enabled: 'backup.auto.enabled',
  keep: 'backup.auto.keep',
  lastAt: 'backup.auto.lastAt',
  lastDir: 'backup.lastDir',
});

/** 되살려도 바꾸지 않는 이 PC의 설정(화면 모드·사이드바 접기·최근 폴더) */
const LOCAL_SETTING_KEYS = ['ui.theme', 'ui.sidebarCollapsed', 'backup.lastDir'];

/**
 * 저장·열기 창을 처음 열 폴더. 마지막으로 쓴 폴더가 남아 있으면 그곳, 아니면 문서 폴더.
 * @param {string | null} lastDir
 * @param {string} documentsDir
 * @returns {string}
 */
export function startDir(lastDir, documentsDir) {
  return lastDir && fs.statSync(lastDir, { throwIfNoEntry: false })?.isDirectory()
    ? lastDir
    : documentsDir;
}

/**
 * 자동 백업 파일 이름에서 만든 시각을 읽는다.
 * @param {string} name
 * @returns {Date}
 */
function autoFileDate(name) {
  const [, d, t] = AUTO_FILE_PATTERN.exec(name);
  return new Date(
    Number(d.slice(0, 4)),
    Number(d.slice(4, 6)) - 1,
    Number(d.slice(6, 8)),
    Number(t.slice(0, 2)),
    Number(t.slice(2, 4)),
    Number(t.slice(4, 6)),
  );
}

/** 자동 백업 이름을 새것부터 정렬하는 열쇠(확장자 앞까지) */
const sortKey = (name) => name.slice(0, -(BACKUP_EXT.length + 1));

/**
 * 보관 개수 값을 검사한다.
 * @param {unknown} value
 * @returns {number}
 */
function assertKeep(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < AUTO_BACKUP_KEEP.min || n > AUTO_BACKUP_KEEP.max) {
    throw new ValidationError({
      keep: `보관 개수는 ${AUTO_BACKUP_KEEP.min}~${AUTO_BACKUP_KEEP.max} 사이로 정해 주세요.`,
    });
  }
  return n;
}

/**
 * 백업 기능을 만든다.
 * @param {object} deps
 * @param {{ db: import('better-sqlite3').Database }} deps.store 지금 열린 DB 연결을 담는 곳
 * @param {{ dbFile: string, backupDir: string }} deps.paths
 * @param {import('../db/migrations.js').Migration[]} [deps.migrations]
 * @param {() => Date} [deps.now]
 * @param {{ beforeSwap?: () => void, afterSwap?: () => void }} [deps.hooks] 검사에서 교체 도중 실패를 흉내 낼 때만 쓴다
 */
export function createBackupService({
  store,
  paths,
  migrations = MIGRATIONS,
  now = () => new Date(),
  hooks = {},
}) {
  const { dbFile, backupDir } = paths;
  const dataDir = path.dirname(dbFile);
  const latest = migrations.length;
  /** @type {{ message: string, at: string } | null} */
  let lastAutoError = null;
  let busy = false;

  const settings = () => createSettingsRepository(store.db);

  /**
   * 백업 작업은 한 번에 하나만 한다.
   * @template T
   * @param {() => Promise<T>} fn
   * @returns {Promise<T>}
   */
  async function exclusive(fn) {
    if (busy) throw new Error('다른 백업 작업이 진행 중입니다. 잠시 뒤 다시 시도해 주세요.');
    busy = true;
    try {
      return await fn();
    } finally {
      busy = false;
    }
  }

  /** 자동 백업 설정 */
  function getAutoSettings() {
    const s = settings();
    const enabled = s.get(SETTING_KEYS.enabled);
    const keep = Number(s.get(SETTING_KEYS.keep));
    return {
      enabled: enabled == null ? true : enabled === '1',
      keep:
        Number.isInteger(keep) && keep >= AUTO_BACKUP_KEEP.min && keep <= AUTO_BACKUP_KEEP.max
          ? keep
          : AUTO_BACKUP_KEEP.default,
      lastAt: s.get(SETTING_KEYS.lastAt),
    };
  }

  /**
   * 자동 백업 설정을 바꾼다. 보관 개수를 줄여도 바로 지우지 않고 다음 자동 백업 때 정리한다.
   * @param {{ enabled?: boolean, keep?: number }} patch
   */
  function setAutoSettings(patch) {
    if (!patch || typeof patch !== 'object')
      throw new ValidationError({ keep: '설정 값이 없습니다.' });
    const s = settings();
    if ('keep' in patch) s.set(SETTING_KEYS.keep, String(assertKeep(patch.keep)));
    if ('enabled' in patch) {
      if (typeof patch.enabled !== 'boolean') {
        throw new ValidationError({ enabled: '켜기·끄기 값이 올바르지 않습니다.' });
      }
      s.set(SETTING_KEYS.enabled, patch.enabled ? '1' : '0');
    }
    return getAutoSettings();
  }

  /** 자동 백업 파일 이름 목록(새것부터) */
  function autoFileNames() {
    if (!fs.statSync(backupDir, { throwIfNoEntry: false })?.isDirectory()) return [];
    return fs
      .readdirSync(backupDir)
      .filter((name) => AUTO_FILE_PATTERN.test(name))
      .sort((a, b) => sortKey(b).localeCompare(sortKey(a)));
  }

  /** 자동 백업 목록 */
  function listAutoBackups() {
    return autoFileNames().map((name) => ({
      name,
      at: autoFileDate(name).toISOString(),
      size: fs.statSync(path.join(backupDir, name)).size,
    }));
  }

  /**
   * 보관 개수를 넘는 오래된 자동 백업을 지운다. auto-* 이름이 아닌 파일은 건드리지 않는다.
   * @param {number} keep
   * @returns {string[]} 지운 파일 이름
   */
  function pruneAutoBackups(keep) {
    const removed = autoFileNames().slice(keep);
    for (const name of removed) fs.rmSync(path.join(backupDir, name), { force: true });
    return removed;
  }

  /**
   * 자동 백업이 필요하면 만든다. 실패해도 던지지 않고 결과에 담는다(앱 사용을 막지 않음).
   * @returns {Promise<{ created: string | null, removed: string[], skipped?: 'off' | 'recent' | 'busy', error?: string }>}
   */
  async function runAutoBackup() {
    if (busy) return { created: null, removed: [], skipped: 'busy' };
    const at = now();
    try {
      const { enabled, keep, lastAt } = getAutoSettings();
      if (!enabled) return { created: null, removed: [], skipped: 'off' };
      if (lastAt && at.getTime() - Date.parse(lastAt) < AUTO_INTERVAL_MS) {
        return { created: null, removed: [], skipped: 'recent' };
      }
      return await exclusive(async () => {
        const file = uniqueFilePath(backupDir, `auto-${fileTimestamp(at)}`, `.${BACKUP_EXT}`);
        await snapshotDatabase(store.db, file);
        settings().set(SETTING_KEYS.lastAt, at.toISOString());
        const removed = pruneAutoBackups(keep);
        lastAutoError = null;
        return { created: file, removed };
      });
    } catch (err) {
      lastAutoError = { message: err.message, at: at.toISOString() };
      return { created: null, removed: [], error: err.message };
    }
  }

  /** 자동 백업 상태(설정·목록·마지막 실패) */
  function autoStatus() {
    return {
      ...getAutoSettings(),
      lastError: lastAutoError,
      lastDir: getLastDir(),
      items: listAutoBackups(),
    };
  }

  /** 내보내기·되살리기에 마지막으로 쓴 폴더. 없으면 null */
  function getLastDir() {
    return settings().get(SETTING_KEYS.lastDir);
  }

  /**
   * 내보내기·되살리기에 쓴 파일의 폴더를 기억한다.
   * @param {string} file
   */
  function rememberDir(file) {
    settings().set(SETTING_KEYS.lastDir, path.dirname(file));
  }

  /**
   * 지금 데이터를 파일로 내보낸다.
   * @param {string} file
   * @returns {Promise<{ file: string }>}
   */
  function exportTo(file) {
    return exclusive(async () => {
      await snapshotDatabase(store.db, file);
      return { file };
    });
  }

  /**
   * 자동 백업 이름을 경로로 바꾼다. 목록에 있는 이름만 받는다.
   * @param {unknown} name
   * @returns {string}
   */
  function autoBackupPath(name) {
    if (typeof name !== 'string' || !AUTO_FILE_PATTERN.test(name)) {
      throw new NotFoundError('자동 백업을 찾을 수 없습니다.');
    }
    const file = path.join(backupDir, name);
    if (!fs.existsSync(file)) throw new NotFoundError('자동 백업을 찾을 수 없습니다.');
    return file;
  }

  /** 되살리기용 임시 파일 경로(DB와 같은 폴더라 이름 바꾸기로 교체할 수 있다) */
  function stagePath() {
    fs.mkdirSync(dataDir, { recursive: true });
    return uniqueFilePath(dataDir, `restore-${fileTimestamp(now())}`, '.tmp');
  }

  /**
   * 백업 파일을 검사만 한다. 되살릴 수 없으면 BackupRejectedError를 던진다.
   * @param {string} file
   * @returns {{ name: string, backupAt: string, taskCount: number, needsMigration: boolean }}
   */
  function inspect(file) {
    const stage = stagePath();
    try {
      const info = stageBackup(file, stage, latest);
      return {
        name: path.basename(file),
        backupAt: fs.statSync(file).mtime.toISOString(),
        taskCount: info.taskCount,
        needsMigration: info.needsMigration,
      };
    } finally {
      removeDbFile(stage);
    }
  }

  /** DB를 다시 열고 최신 스키마로 맞춘다. */
  async function reopen() {
    const db = openDatabase(dbFile);
    try {
      await migrate(db, { migrations, backupDir, now });
    } catch (err) {
      db.close();
      throw err;
    }
    store.db = db;
  }

  /**
   * 파일을 DB 자리로 옮긴다(같은 폴더 안 이름 바꾸기).
   * @param {string} from
   */
  function swapIn(from) {
    hooks.beforeSwap?.();
    removeSidecars(dbFile);
    fs.renameSync(from, dbFile);
    hooks.afterSwap?.();
  }

  /**
   * 백업 파일로 되살린다.
   * 1) 복사본을 검사·마이그레이션 2) 지금 DB를 pre-restore로 백업 3) 연결을 닫고 교체 4) 다시 연다.
   * 1)에서 실패하면 지금 데이터를 건드리지 않고 오류를 던진다.
   * 3)~4)에서 실패하면 pre-restore 백업으로 되돌리고 restored: false를 돌려준다.
   * @param {string} file
   * @returns {Promise<{ restored: boolean, preRestoreFile: string, message?: string }>}
   */
  function restore(file) {
    return exclusive(async () => {
      const stage = stagePath();
      try {
        stageBackup(file, stage, latest);
        const staged = openDatabase(stage);
        try {
          await migrate(staged, { migrations, backupDir, now });
        } finally {
          staged.close();
        }
        removeSidecars(stage);
      } catch (err) {
        removeDbFile(stage);
        throw err;
      }

      // 자동 백업 설정은 이 PC의 설정이라 되살린 뒤에도 그대로 둔다.
      const keepSettings = getAutoSettings();
      // 화면 설정과 최근 폴더도 이 PC의 설정이라 그대로 둔다.
      const keepLocal = Object.fromEntries(
        LOCAL_SETTING_KEYS.map((k) => [k, settings().get(k)]).filter(([, v]) => v != null),
      );
      let preRestoreFile;
      try {
        const name = `pre-restore-${fileTimestamp(now())}`;
        preRestoreFile = await snapshotDatabase(store.db, uniqueFilePath(backupDir, name, '.db'));
      } catch (err) {
        removeDbFile(stage);
        throw new Error(
          `되살리기 전 백업을 만들지 못해 되살리지 않았습니다. 지금 데이터는 바꾸지 않았습니다. (${err.message})`,
        );
      }

      try {
        store.db.close();
        swapIn(stage);
        await reopen();
        const s = settings();
        s.set(SETTING_KEYS.enabled, keepSettings.enabled ? '1' : '0');
        s.set(SETTING_KEYS.keep, String(keepSettings.keep));
        if (keepSettings.lastAt) s.set(SETTING_KEYS.lastAt, keepSettings.lastAt);
        for (const [k, v] of Object.entries(keepLocal)) s.set(k, v);
        return { restored: true, preRestoreFile };
      } catch (err) {
        await rollback(preRestoreFile);
        removeDbFile(stage);
        return {
          restored: false,
          preRestoreFile,
          message: `파일을 바꾸는 중에 문제가 생겨 되살리기 전 데이터로 돌려놓았습니다. 데이터는 그대로입니다. (${err.message})`,
        };
      }
    });
  }

  /**
   * pre-restore 백업으로 되돌린다.
   * @param {string} preRestoreFile
   */
  async function rollback(preRestoreFile) {
    if (store.db?.open) store.db.close();
    const temp = uniqueFilePath(dataDir, `rollback-${fileTimestamp(now())}`, '.tmp');
    try {
      fs.copyFileSync(preRestoreFile, temp);
      removeSidecars(dbFile);
      fs.renameSync(temp, dbFile);
      await reopen();
    } catch (err) {
      removeDbFile(temp);
      throw new Error(
        `되살리기에 실패했고 되돌리지도 못했습니다. 앱을 다시 켜 주세요. 되살리기 전 백업: ${preRestoreFile} (${err.message})`,
      );
    }
  }

  return {
    exportTo,
    inspect,
    restore,
    runAutoBackup,
    autoStatus,
    getAutoSettings,
    setAutoSettings,
    listAutoBackups,
    autoBackupPath,
    getLastDir,
    rememberDir,
  };
}
