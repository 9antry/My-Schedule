// 화면 모드(라이트·다크·시스템 따르기). 선택은 app_settings에 두고, 메인이 nativeTheme.themeSource로 적용한다.
// 화면 CSS는 prefers-color-scheme으로 바뀌므로, 메인에서 한 번 바꾸면 화면도 함께 바뀐다.

/** 고를 수 있는 화면 모드 */
export const THEMES = Object.freeze(['system', 'light', 'dark']);
/** 기본은 시스템 따르기 */
export const DEFAULT_THEME = 'system';
/** app_settings 키 */
export const THEME_SETTING_KEY = 'ui.theme';

/** 창 배경색. 화면이 그려지기 전 번쩍임을 막으려고 CSS의 --paper와 같은 값을 쓴다. */
export const WINDOW_BACKGROUNDS = Object.freeze({ light: '#ffffff', dark: '#17191c' });

/**
 * 저장된 값을 화면 모드로 바꾼다. 모르는 값이면 기본값.
 * @param {unknown} value
 * @returns {'system' | 'light' | 'dark'}
 */
export function normalizeTheme(value) {
  return THEMES.includes(/** @type {string} */ (value))
    ? /** @type {any} */ (value)
    : DEFAULT_THEME;
}

/**
 * 지금 다크로 그리는지에 맞는 창 배경색
 * @param {boolean} dark
 * @returns {string}
 */
export function windowBackground(dark) {
  return dark ? WINDOW_BACKGROUNDS.dark : WINDOW_BACKGROUNDS.light;
}
