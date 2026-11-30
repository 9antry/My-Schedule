// Vitest를 Electron에 들어 있는 Node로 실행한다.
// better-sqlite3는 Electron용으로 빌드되어 있어 일반 Node에서는 열 수 없기 때문이다(계획 R1).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
/** Electron 실행 파일 경로(electron 패키지가 돌려준다). */
const electronPath = require('electron');
// vitest는 실행 파일 경로를 exports로 열지 않아 package.json의 bin으로 찾는다.
const vitestPkgPath = require.resolve('vitest/package.json');
const vitestCli = path.join(path.dirname(vitestPkgPath), require(vitestPkgPath).bin.vitest);

const child = spawn(electronPath, [vitestCli, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
});
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
