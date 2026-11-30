// Electron 화면 검사 설정. `npm run test:e2e`가 빌드한 뒤 실행한다.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  workers: 1,
  reporter: [['list']],
  outputDir: 'test-results',
});
