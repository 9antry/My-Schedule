// 화면 모드 값 검사(라이트·다크·시스템 따르기).
import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, normalizeTheme, THEMES, windowBackground } from '../../src/main/theme.js';

describe('화면 모드', () => {
  it('세 가지 값만 받고, 모르는 값은 시스템 따르기다', () => {
    expect(THEMES).toEqual(['system', 'light', 'dark']);
    expect(DEFAULT_THEME).toBe('system');
    for (const t of THEMES) expect(normalizeTheme(t)).toBe(t);
    for (const bad of [null, undefined, '', 'blue', 1]) expect(normalizeTheme(bad)).toBe('system');
  });

  it('창 배경색은 화면 CSS의 --paper와 같다(라이트 흰색)', () => {
    expect(windowBackground(false)).toBe('#ffffff');
    expect(windowBackground(true)).toBe('#17191c');
  });
});
