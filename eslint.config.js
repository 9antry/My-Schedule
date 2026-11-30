// ESLint 설정(flat config). 형식은 Prettier가 맡고, 여기서는 코드 오류만 잡는다.
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

// 외부 라이브러리는 감싸는 한 곳에서만 부른다(화면 부품 원칙, 작업 계획 6.5).
// 라이브러리를 바꾸거나 뺄 때 고칠 곳이 한 파일이 되게 한다. 새 라이브러리를 들이면 아래 목록에 이름을 더한다.
// - 화면 부품(UI) 라이브러리: src/renderer/components/ui/ 안에서만
// - 날짜 계산 라이브러리(dayjs): src/shared/dates.js·time.js 안에서만(time.js가 dayjs를 감싼다)
// - 반복 규칙 라이브러리(rrule): src/shared/recurrence.js 안에서만
// 계획: docs/plans/9antry/2026-11-30-calendar-events.md 5.4·5.5
const UI_LIBS = {
  group: [
    'radix-ui',
    '@radix-ui/*',
    '@base-ui/*',
    '@base-ui-components/*',
    'react-aria',
    'react-aria-components',
    '@react-aria/*',
    '@floating-ui/*',
    '@dnd-kit/*',
    'sonner',
    'react-hot-toast',
    'react-day-picker',
    '@fullcalendar/*',
  ],
  message:
    '화면 부품 라이브러리는 src/renderer/components/ui/ 안에서만 부른다. 그 안에 감싼 부품을 쓴다.',
};
const DATE_LIBS = {
  group: ['dayjs', 'dayjs/*', 'date-fns', 'date-fns/*', '@date-fns/*', 'luxon', 'moment'],
  message: '날짜 라이브러리는 src/shared/dates.js·time.js 안에서만 부른다. 그 파일의 함수를 쓴다.',
};
const RRULE_LIBS = {
  group: ['rrule', 'rrule/*'],
  message:
    '반복 규칙 라이브러리는 src/shared/recurrence.js 안에서만 부른다. 그 파일의 함수를 쓴다.',
};
/** @param {object[]} groups */
const onlyInWrapper = (groups) => ({ 'no-restricted-imports': ['error', { patterns: groups }] });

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
    // 감싸는 파일 밖에서 외부 라이브러리를 직접 부르지 않는다(위 UI_LIBS·DATE_LIBS·RRULE_LIBS)
    files: ['src/**/*.{js,jsx}'],
    ignores: [
      'src/renderer/components/ui/**',
      'src/shared/dates.js',
      'src/shared/time.js',
      'src/shared/recurrence.js',
    ],
    rules: onlyInWrapper([UI_LIBS, DATE_LIBS, RRULE_LIBS]),
  },
  {
    files: ['src/renderer/components/ui/**/*.{js,jsx}'],
    rules: onlyInWrapper([DATE_LIBS, RRULE_LIBS]),
  },
  {
    files: ['src/shared/dates.js', 'src/shared/time.js'],
    rules: onlyInWrapper([UI_LIBS, RRULE_LIBS]),
  },
  {
    files: ['src/shared/recurrence.js'],
    rules: onlyInWrapper([UI_LIBS, DATE_LIBS]),
  },
  {
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  prettier,
];
