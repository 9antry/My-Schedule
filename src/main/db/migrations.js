// migrations/ 폴더의 SQL 파일 목록. 빌드할 때 파일 내용을 코드에 넣어, 설치본에서도 파일 경로를 찾지 않게 한다.

/**
 * @typedef {{ version: number, name: string, sql: string }} Migration
 */

const MIGRATION_FILE = /(?:^|\/)(\d{4})_([a-z0-9_]+)\.sql$/;

/**
 * 파일 경로→SQL 내용 목록을 버전 순서의 마이그레이션 목록으로 바꾼다.
 * 이름은 `0001_init.sql`처럼 네 자리 번호로 시작해야 하고, 번호는 1부터 빠짐없이 이어져야 한다.
 * @param {Record<string, string>} files
 * @returns {Migration[]}
 */
export function parseMigrations(files) {
  const list = Object.entries(files).map(([file, sql]) => {
    const match = MIGRATION_FILE.exec(file.replaceAll('\\', '/'));
    if (!match) throw new Error(`마이그레이션 파일 이름이 규칙에 맞지 않습니다: ${file}`);
    return { version: Number(match[1]), name: match[2], sql };
  });
  list.sort((a, b) => a.version - b.version);
  list.forEach((m, i) => {
    if (m.version !== i + 1) {
      throw new Error(`마이그레이션 번호가 ${i + 1}이어야 하는데 ${m.version}입니다(${m.name}).`);
    }
  });
  return list;
}

/** 앱에 들어 있는 마이그레이션 목록(버전 순서). */
export const MIGRATIONS = parseMigrations(
  import.meta.glob('../../../migrations/*.sql', { query: '?raw', import: 'default', eager: true }),
);

/** 앱이 아는 최신 스키마 버전. */
export const LATEST_SCHEMA_VERSION = MIGRATIONS.length;
