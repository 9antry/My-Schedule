// ESLint 설정(flat config). 형식은 Prettier가 맡고, 여기서는 코드 오류만 잡는다.
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default [
  {
    ignores: [
      'node_modules/',
      'out/',
      'dist/',
      'test-results/',
      'playwright-report/',
      'prototypes/',
      'vendor/',
    ],
  },
  js.configs.recommended,
  {
    // 메인 프로세스, 설정 파일, 검사 도구: Node 환경
    files: ['src/main/**/*.js', '*.config.js', 'tests/**/*.js'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // preload: 화면과 같은 창에서 돌지만 electron 모듈을 쓴다
    files: ['src/preload/**/*.js'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // e2e 검사의 page.evaluate 안 코드는 화면에서 돈다
    files: ['tests/e2e/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    // 화면(React)
    files: ['src/renderer/**/*.{js,jsx}'],
    ...react.configs.flat.recommended,
    languageOptions: {
      ...react.configs.flat.recommended.languageOptions,
      globals: { ...globals.browser },
    },
    settings: { react: { version: 'detect' } },
    // 컴포넌트 props는 JSDoc으로 설명한다(P9). prop-types 패키지는 쓰지 않는다.
    rules: { ...react.configs.flat.recommended.rules, 'react/prop-types': 'off' },
  },
  {
    files: ['src/renderer/**/*.{js,jsx}'],
    ...react.configs.flat['jsx-runtime'],
  },
  {
    files: ['src/renderer/**/*.{js,jsx}'],
    ...reactHooks.configs.flat['recommended-latest'],
  },
  {
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  prettier,
];
