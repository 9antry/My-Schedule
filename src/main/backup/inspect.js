// 되살리기 전에 백업 파일을 검사한다. 원본 파일은 열지 않고, 복사본(stage)만 연다.
import fs from 'node:fs';
import { BACKUP_ERRORS } from '../../shared/constants.js';
import { openDatabase } from '../db/connection.js';
import { getSchemaVersion } from '../db/migrate.js';

/** 이 앱 DB에 반드시 있어야 하는 테이블(스키마 1 기준) */
export const REQUIRED_TABLES = Object.freeze([
  'app_settings',
  'projects',
  'tags',
  'task_tags',
  'tasks',
]);

const SQLITE_HEADER = Buffer.from('SQLite format 3\0', 'latin1');

const MESSAGES = {
  [BACKUP_ERRORS.BROKEN]:
    '이 파일은 열 수 없습니다. 파일이 깨졌거나 저장이 끝나지 않은 파일입니다. 지금 데이터는 바꾸지 않았습니다.',
  [BACKUP_ERRORS.FOREIGN]: 'My-Schedule 백업 파일이 아닙니다. 지금 데이터는 바꾸지 않았습니다.',
  [BACKUP_ERRORS.TOO_NEW]:
    '더 새 버전 앱에서 만든 백업입니다. 앱을 새 버전으로 설치한 뒤 다시 시도해 주세요. 지금 데이터는 바꾸지 않았습니다.',
};

/** 되살릴 수 없는 백업 파일. code는 BACKUP_ERRORS 중 하나다. */
export class BackupRejectedError extends Error {
  /**
   * @param {string} code
   * @param {string} [detail]
   */
  constructor(code, detail) {
    super(MESSAGES[code]);
    this.name = 'BackupRejectedError';
    this.code = code;
    this.detail = detail;
  }
}

/**
 * 파일 앞부분이 SQLite 머리말인지 본다.
 * @param {string} file
 * @returns {boolean}
 */
function hasSqliteHeader(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(SQLITE_HEADER.length);
    const read = fs.readSync(fd, buf, 0, buf.length, 0);
    return read === buf.length && buf.equals(SQLITE_HEADER);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * DB 파일 옆의 -wal·-shm 파일을 지운다.
 * @param {string} file
 */
export function removeSidecars(file) {
  for (const suffix of ['-wal', '-shm', '-journal']) {
    fs.rmSync(`${file}${suffix}`, { force: true });
  }
}

/**
 * DB 파일과 옆 파일을 모두 지운다.
 * @param {string} file
 */
export function removeDbFile(file) {
  fs.rmSync(file, { force: true });
  removeSidecars(file);
}

/**
 * 백업 파일을 stage 경로로 복사하고 검사한다. 통과하지 못하면 stage를 지우고 오류를 던진다.
 * 원본 백업 파일과 지금 데이터는 바꾸지 않는다.
 * @param {string} source 사용자가 고른 백업 파일
 * @param {string} stage 복사본 경로
 * @param {number} latestVersion 이 앱이 아는 최신 스키마 버전
 * @returns {{ version: number, taskCount: number, needsMigration: boolean }}
 */
export function stageBackup(source, stage, latestVersion) {
  try {
    fs.copyFileSync(source, stage);
  } catch (err) {
    removeDbFile(stage);
    throw new BackupRejectedError(BACKUP_ERRORS.BROKEN, err.message);
  }
  try {
    if (!hasSqliteHeader(stage)) throw new BackupRejectedError(BACKUP_ERRORS.FOREIGN);
    let db;
    try {
      db = openDatabase(stage);
      const integrity = db.pragma('integrity_check', { simple: true });
      if (integrity !== 'ok') throw new BackupRejectedError(BACKUP_ERRORS.BROKEN, integrity);
      const version = getSchemaVersion(db);
      const tables = new Set(
        db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all()
          .map((r) => r.name),
      );
      if (version > latestVersion && tables.has('tasks')) {
        throw new BackupRejectedError(BACKUP_ERRORS.TOO_NEW);
      }
      if (version < 1 || !REQUIRED_TABLES.every((t) => tables.has(t))) {
        throw new BackupRejectedError(BACKUP_ERRORS.FOREIGN);
      }
      if (version > latestVersion) throw new BackupRejectedError(BACKUP_ERRORS.TOO_NEW);
      const { n } = db.prepare('SELECT count(*) AS n FROM tasks WHERE deleted_at IS NULL').get();
      return { version, taskCount: n, needsMigration: version < latestVersion };
    } catch (err) {
      if (err instanceof BackupRejectedError) throw err;
      // SQLite가 열지 못하거나 읽다가 실패하면 깨진 파일로 본다.
      throw new BackupRejectedError(BACKUP_ERRORS.BROKEN, err.message);
    } finally {
      if (db?.open) db.close();
    }
  } catch (err) {
    removeDbFile(stage);
    throw err;
  }
}
