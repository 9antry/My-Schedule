// IPC 처리기 등록. 모든 응답은 봉투(src/shared/ipc-result.js)에 담는다.
import { wrapResult } from '../../shared/ipc-result.js';

/** 검사에서만 쓰는 환경 변수: IPC 응답을 늦춘다(스켈레톤 확인용). */
export const TEST_DELAY_ENV = 'MY_SCHEDULE_TEST_IPC_DELAY_MS';
/** 검사에서만 쓰는 환경 변수: 쉼표로 나열한 채널을 실패하게 한다(오류 안내 확인용). */
export const TEST_FAIL_ENV = 'MY_SCHEDULE_TEST_IPC_FAIL';

/**
 * 검사용 설정을 읽는다. 설치본(isPackaged)에서는 항상 끈다.
 * @param {Record<string, string | undefined>} env
 * @param {boolean} isPackaged
 * @returns {{ delayMs: number, failChannels: Set<string> }}
 */
export function readTestOptions(env, isPackaged) {
  if (isPackaged) return { delayMs: 0, failChannels: new Set() };
  const delay = Number(env[TEST_DELAY_ENV]);
  return {
    delayMs: Number.isFinite(delay) && delay > 0 ? delay : 0,
    failChannels: new Set(
      (env[TEST_FAIL_ENV] || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  };
}

/**
 * 채널별 처리기를 등록한다. 처리기는 화면이 보낸 인자만 받는다(이벤트 객체는 넘기지 않음).
 * @param {import('electron').IpcMain} ipcMain
 * @param {Record<string, (...args: unknown[]) => unknown>} handlers
 * @param {{ delayMs?: number, failChannels?: Set<string> }} [testOptions]
 */
export function registerHandlers(
  ipcMain,
  handlers,
  { delayMs = 0, failChannels = new Set() } = {},
) {
  for (const [channel, fn] of Object.entries(handlers)) {
    ipcMain.handle(channel, async (_event, ...args) => {
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
      return wrapResult(() => {
        if (failChannels.has(channel)) throw new Error(`검사용 실패: ${channel}`);
        return fn(...args);
      });
    });
  }
}
