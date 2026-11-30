// 단계 0 검사: 검사 환경과 네이티브 모듈, 네트워크 차단 규칙.
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { isAllowedRequest } from '../../src/main/security.js';

describe('검사 환경', () => {
  it('Electron의 Node로 실행된다', () => {
    expect(process.versions.electron).toBeTruthy();
  });

  it('better-sqlite3를 열고 쓰고 읽는다', () => {
    const db = new Database(':memory:');
    db.exec('CREATE TABLE t (id TEXT PRIMARY KEY, v TEXT)');
    db.prepare('INSERT INTO t VALUES (?, ?)').run('a', '한글');
    expect(db.prepare('SELECT v FROM t WHERE id = ?').get('a')).toEqual({ v: '한글' });
    db.close();
  });
});

describe('isAllowedRequest', () => {
  const dev = 'http://localhost:5173';

  it('앱 파일과 개발 도구는 허용한다', () => {
    expect(isAllowedRequest('file:///C:/app/out/renderer/index.html')).toBe(true);
    expect(isAllowedRequest('devtools://devtools/bundled/inspector.html')).toBe(true);
  });

  it('정식 실행에서는 http(s)를 모두 막는다', () => {
    expect(isAllowedRequest('https://example.com/')).toBe(false);
    expect(isAllowedRequest('http://127.0.0.1:8080/')).toBe(false);
    expect(isAllowedRequest('http://localhost:5173/')).toBe(false);
  });

  it('개발 실행에서는 개발 서버만 허용한다', () => {
    expect(isAllowedRequest('http://localhost:5173/src/main.jsx', dev)).toBe(true);
    expect(isAllowedRequest('ws://localhost:5173/', dev)).toBe(true);
    expect(isAllowedRequest('http://localhost:3000/', dev)).toBe(false);
    expect(isAllowedRequest('https://example.com/', dev)).toBe(false);
  });

  it('잘못된 주소는 막는다', () => {
    expect(isAllowedRequest('not a url')).toBe(false);
  });
});
