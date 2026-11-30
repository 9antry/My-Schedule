// DB 연결 열기. DB는 메인 프로세스만 연다(P9).
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

/**
 * DB 파일을 열고 기본 설정을 적용한다. 폴더가 없으면 만든다.
 * @param {string} file DB 파일 경로
 * @param {{ readonly?: boolean }} [options]
 * @returns {import('better-sqlite3').Database}
 */
export function openDatabase(file, { readonly = false } = {}) {
  if (!readonly) fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file, { readonly, fileMustExist: readonly });
  try {
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');
    if (!readonly) db.pragma('journal_mode = WAL');
  } catch (err) {
    // 깨진 파일이면 여기서 실패한다. 연결을 닫아 파일 잠금을 풀어 준다.
    db.close();
    throw err;
  }
  return db;
}
