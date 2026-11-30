// 앱 메뉴 틀과 개발용 단축키 판별 검사.
import { describe, expect, it } from 'vitest';
import { appMenuTemplate, devShortcut } from '../../src/main/menu.js';

const key = (k, mods = {}) => ({ type: 'keyDown', key: k, ...mods });

describe('앱 메뉴', () => {
  it('Windows·Linux는 메뉴를 두지 않는다', () => {
    expect(appMenuTemplate('win32')).toBeNull();
    expect(appMenuTemplate('linux')).toBeNull();
  });

  it('Mac은 앱 이름 메뉴와 편집 메뉴만 남긴다', () => {
    expect(appMenuTemplate('darwin')).toEqual([{ role: 'appMenu' }, { role: 'editMenu' }]);
  });
});

describe('개발용 단축키', () => {
  it('Windows: F12·Ctrl+Shift+I는 개발자 도구, Ctrl+R·F5는 새로 고침', () => {
    expect(devShortcut(key('F12'), 'win32')).toBe('devtools');
    expect(devShortcut(key('I', { control: true, shift: true }), 'win32')).toBe('devtools');
    expect(devShortcut(key('r', { control: true }), 'win32')).toBe('reload');
    expect(devShortcut(key('F5'), 'win32')).toBe('reload');
  });

  it('Mac: Cmd+Alt+I·Cmd+R', () => {
    expect(devShortcut(key('i', { meta: true, alt: true }), 'darwin')).toBe('devtools');
    expect(devShortcut(key('r', { meta: true }), 'darwin')).toBe('reload');
    expect(devShortcut(key('r', { control: true }), 'darwin')).toBeNull();
  });

  it('편집 단축키·글자 입력·키 뗌은 건드리지 않는다', () => {
    for (const k of ['a', 'c', 'v', 'x', 'z', 'y']) {
      expect(devShortcut(key(k, { control: true }), 'win32')).toBeNull();
    }
    expect(devShortcut(key('i', { control: true }), 'win32')).toBeNull();
    expect(devShortcut(key('r'), 'win32')).toBeNull();
    expect(devShortcut(key('r', { control: true, shift: true }), 'win32')).toBeNull();
    expect(devShortcut({ type: 'keyUp', key: 'F12' }, 'win32')).toBeNull();
  });
});
