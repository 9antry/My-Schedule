// 단위 검사 설정. 실행은 `npm test`(tests/tools/run-vitest.js)로 한다.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.{js,jsx}'],
    environment: 'node',
    pool: 'forks',
  },
});
