// 업데이트 확인의 버전 비교 검사.
import { describe, expect, it } from 'vitest';
import { displayVersion, isNewerVersion, parseVersion } from '../../../src/shared/version.js';

describe('version', () => {
  it('형식: v 접두사·표시 붙은 버전을 읽고, 틀린 형식은 null', () => {
    expect(parseVersion('v0.1.0')).toEqual({ parts: [0, 1, 0], pre: '' });
    expect(parseVersion('1.2.3-beta.1')).toEqual({ parts: [1, 2, 3], pre: 'beta.1' });
    expect(parseVersion('0.1')).toBeNull();
    expect(parseVersion('')).toBeNull();
    expect(parseVersion(undefined)).toBeNull();
  });

  it('주·부·수 순서로 비교한다(숫자로, 10 > 9)', () => {
    expect(isNewerVersion('0.1.1', '0.1.0')).toBe(true);
    expect(isNewerVersion('v0.2.0', '0.1.9')).toBe(true);
    expect(isNewerVersion('0.10.0', '0.9.0')).toBe(true);
    expect(isNewerVersion('1.0.0', '0.99.99')).toBe(true);
    expect(isNewerVersion('0.1.0', '0.1.0')).toBe(false);
    expect(isNewerVersion('0.0.9', '0.1.0')).toBe(false);
  });

  it('같은 번호면 정식 버전이 표시 붙은 버전보다 새 버전', () => {
    expect(isNewerVersion('0.2.0', '0.2.0-beta.1')).toBe(true);
    expect(isNewerVersion('0.2.0-beta.1', '0.2.0')).toBe(false);
  });

  it('형식이 틀리면 업데이트를 권하지 않는다', () => {
    expect(isNewerVersion('latest', '0.1.0')).toBe(false);
    expect(isNewerVersion('0.2.0', 'dev')).toBe(false);
  });

  it('화면 표시는 v를 붙인다', () => {
    expect(displayVersion('0.1.0')).toBe('v0.1.0');
    expect(displayVersion('v0.1.0')).toBe('v0.1.0');
  });
});
