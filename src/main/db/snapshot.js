// DB 복사본(백업 파일) 만들기. 마이그레이션 전 백업과 단계 6 백업이 같이 쓴다.
import fs from 'node:fs';
import path from 'node:path';

/**
 * 파일 이름에 쓸 로컬 시각 문자열을 만든다. 예: 20261128-093015
 * @param {Date} date
 * @returns {string}
 */
export function fileTimestamp(date) {
  const p = (n) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}` +
    `-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`
  );
}

/**
 * 폴더 안에서 겹치지 않는 파일 경로를 고른다. 같은 이름이 있으면 `-2`, `-3`…을 붙인다.
 * @param {string} dir
 * @param {string} baseName 확장자를 뺀 이름
 * @param {string} ext 점을 포함한 확장자
 * @returns {string}
 */
export function uniqueFilePath(dir, baseName, ext) {
  let candidate = path.join(dir, `${baseName}${ext}`);
  for (let i = 2; fs.existsSync(candidate); i += 1) {
    candidate = path.join(dir, `${baseName}-${i}${ext}`);
  }
  return candidate;
}

/**
 * 열린 DB의 일관된 복사본을 만든다. WAL에 남은 내용까지 포함된다.
 * @param {import('better-sqlite3').Database} db
 * @param {string} targetFile
 * @returns {Promise<string>} 만든 파일 경로
 */
export async function snapshotDatabase(db, targetFile) {
  fs.mkdirSync(path.dirname(targetFile), { recursive: true });
  await db.backup(targetFile);
  return targetFile;
}
