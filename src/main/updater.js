// 업데이트 확인·받기·설치(P10). 사용자가 설정의 "업데이트 확인"을 누를 때만 동작한다(앱이 스스로 확인·받기 하지 않음).
// 공개 저장소의 최신 GitHub Release(latest.yml)와 설치된 버전을 비교하고, Windows는 받아서 설치 후 다시 실행한다.
// Mac은 서명이 없어 앱 안 설치가 안 되므로 새 버전 안내와 릴리스 페이지 열기까지만 한다.
// electron-updater는 이 파일 밖(index.js)에서 넣어 준다. 그래서 이 파일은 Electron 없이 단위 검사할 수 있다.
import { IPC, UPDATE_PROGRESS_EVENT, UPDATE_REPO } from '../shared/constants.js';
import { displayVersion, isNewerVersion } from '../shared/version.js';

/** 새 버전 안내·Mac 받기에 쓰는 릴리스 페이지 */
export const RELEASES_URL = `https://github.com/${UPDATE_REPO.owner}/${UPDATE_REPO.repo}/releases/latest`;

/** 검사에서만 쓰는 환경 변수: 가짜 업데이트 정보(JSON). 설치본에서는 읽지 않는다. */
export const TEST_UPDATE_ENV = 'MY_SCHEDULE_TEST_UPDATE';

/** 업데이트 오류. code: UPDATE_OFFLINE | UPDATE_NO_RELEASE | UPDATE_CANCELLED | UPDATE_FAILED */
export class UpdateError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'UpdateError';
    this.code = code;
  }
}

/**
 * electron-updater 오류를 종류로 나눈다.
 * @param {unknown} err
 * @returns {'cancelled' | 'offline' | 'no-release' | 'other'}
 */
export function classifyUpdateError(err) {
  const e = /** @type {any} */ (err);
  const text = `${e?.name || ''} ${e?.code || ''} ${e?.message || err || ''}`;
  if (/CancellationError|cancell?ed/i.test(text)) return 'cancelled';
  if (
    /ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_NETWORK|ERR_CONNECTION|ERR_TIMED_OUT|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN/i.test(
      text,
    )
  ) {
    return 'offline';
  }
  if (
    /\b404\b|No published versions|Unable to find latest version|Cannot find latest/i.test(text)
  ) {
    return 'no-release';
  }
  return 'other';
}

/**
 * 오류를 화면에 보일 UpdateError로 바꾼다.
 * @param {unknown} err
 * @param {'check' | 'download'} step
 * @returns {UpdateError}
 */
export function toUpdateError(err, step) {
  const kind = classifyUpdateError(err);
  const verb = step === 'check' ? '확인하지' : '받지';
  if (kind === 'cancelled')
    return new UpdateError('UPDATE_CANCELLED', '업데이트 받기를 취소했습니다.');
  if (kind === 'offline') {
    return new UpdateError(
      'UPDATE_OFFLINE',
      `인터넷에 연결되어 있지 않아 업데이트를 ${verb} 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.`,
    );
  }
  if (kind === 'no-release') {
    return new UpdateError(
      'UPDATE_NO_RELEASE',
      '배포된 버전 정보를 찾지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
    );
  }
  const detail = /** @type {any} */ (err)?.message || String(err);
  return new UpdateError('UPDATE_FAILED', `업데이트를 ${verb} 못했습니다. ${detail}`);
}

/**
 * 업데이트 처리기 묶음을 만든다.
 * @param {object} deps
 * @param {any} deps.autoUpdater electron-updater의 autoUpdater(또는 검사용 가짜)
 * @param {new () => { cancel: () => void }} deps.CancellationToken
 * @param {string} deps.currentVersion 설치된 버전
 * @param {boolean} deps.enabled 설치본(또는 검사용 가짜)일 때만 true. 개발 실행은 false
 * @param {string} deps.platform process.platform
 * @param {(url: string) => Promise<void> | void} deps.openExternal 릴리스 페이지 열기
 * @param {(channel: string, payload: unknown) => void} deps.send 화면에 진행률 보내기
 * @returns {Record<string, (...args: unknown[]) => unknown>} IPC 채널 → 처리기
 */
export function createUpdateHandlers({
  autoUpdater,
  CancellationToken,
  currentVersion,
  enabled,
  platform,
  openExternal,
  send,
}) {
  // 누를 때만 확인하고, 받기도 "예"를 누른 뒤에만 한다. 끌 때 몰래 설치하지 않는다.
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = null;

  const canInstall = platform === 'win32';
  /** @type {{ cancel: () => void } | null} */
  let token = null;
  let available = /** @type {string | null} */ (null);
  let downloaded = false;

  autoUpdater.on('download-progress', (p) => {
    send(UPDATE_PROGRESS_EVENT, {
      percent: Math.max(0, Math.min(100, Math.round(p?.percent ?? 0))),
      transferred: p?.transferred ?? 0,
      total: p?.total ?? 0,
    });
  });

  return {
    /**
     * @returns {Promise<{ status: 'dev' | 'latest' | 'available', current: string, latest?: string, canInstall?: boolean, releaseUrl?: string }>}
     */
    [IPC.UPDATE_CHECK]: async () => {
      const current = displayVersion(currentVersion);
      if (!enabled) return { status: 'dev', current };
      let result;
      try {
        result = await autoUpdater.checkForUpdates();
      } catch (err) {
        throw toUpdateError(err, 'check');
      }
      const latestRaw = result?.updateInfo?.version;
      if (!latestRaw) throw toUpdateError(new Error('No published versions'), 'check');
      const latest = displayVersion(latestRaw);
      if (!isNewerVersion(latestRaw, currentVersion)) {
        available = null;
        return { status: 'latest', current, latest };
      }
      available = latestRaw;
      downloaded = false;
      return { status: 'available', current, latest, canInstall, releaseUrl: RELEASES_URL };
    },

    /** "예": 새 버전 받기. 진행률은 UPDATE_PROGRESS_EVENT로 보낸다. 취소하면 { status: 'cancelled' } */
    [IPC.UPDATE_DOWNLOAD]: async () => {
      if (!enabled || !available) {
        throw new UpdateError('UPDATE_FAILED', '먼저 업데이트를 확인해 주세요.');
      }
      if (!canInstall) {
        throw new UpdateError(
          'UPDATE_FAILED',
          '이 컴퓨터에서는 앱 안에서 설치할 수 없습니다. 릴리스 페이지에서 받아 주세요.',
        );
      }
      if (token) throw new UpdateError('UPDATE_FAILED', '이미 받는 중입니다.');
      token = new CancellationToken();
      try {
        await autoUpdater.downloadUpdate(token);
        downloaded = true;
        return { status: 'downloaded', version: displayVersion(available) };
      } catch (err) {
        const error = toUpdateError(err, 'download');
        // 취소는 실패가 아니므로 결과로 돌려준다(오류의 code는 contextBridge를 건너며 사라져 화면이 구분할 수 없다)
        if (error.code === 'UPDATE_CANCELLED')
          return { status: 'cancelled', message: error.message };
        throw error;
      } finally {
        token = null;
      }
    },

    /** 받기 취소. 받는 중이 아니면 아무것도 하지 않는다. */
    [IPC.UPDATE_CANCEL]: () => {
      token?.cancel();
      return { cancelled: Boolean(token) };
    },

    /** 다 받은 새 버전을 설치하고 다시 실행한다. 앱은 곧 닫힌다(DB는 will-quit에서 닫힌다). */
    [IPC.UPDATE_INSTALL]: () => {
      if (!downloaded) throw new UpdateError('UPDATE_FAILED', '받은 업데이트가 없습니다.');
      // 응답을 먼저 돌려준 뒤 닫는다. 설치 마법사 없이 설치하고(isSilent) 끝나면 다시 실행한다.
      setTimeout(() => autoUpdater.quitAndInstall(true, true), 300);
      return { status: 'installing' };
    },

    /** 릴리스 페이지를 기본 브라우저로 연다(Mac 받기, 새 버전 안내). */
    [IPC.UPDATE_OPEN_RELEASE]: async () => {
      await openExternal(RELEASES_URL);
      return { opened: true };
    },
  };
}

/**
 * 검사용 가짜 업데이트 설정을 읽는다. 설치본에서는 항상 null.
 * 예: {"latest":"0.2.0","platform":"win32","fail":"download","steps":4}
 * @param {Record<string, string | undefined>} env
 * @param {boolean} isPackaged
 * @returns {{ latest: string, platform?: string, fail?: 'check' | 'download' | 'offline', steps?: number } | null}
 */
export function readUpdateTestOptions(env, isPackaged) {
  if (isPackaged || !env[TEST_UPDATE_ENV]) return null;
  try {
    const spec = JSON.parse(env[TEST_UPDATE_ENV]);
    return spec && typeof spec.latest === 'string' ? spec : null;
  } catch {
    return null;
  }
}

/**
 * 검사용 가짜 autoUpdater. 네트워크 없이 정해진 버전·진행률·실패를 흉내 낸다.
 * @param {{ latest: string, fail?: 'check' | 'download' | 'offline', steps?: number, stepMs?: number, total?: number }} spec
 */
export function createFakeAutoUpdater(spec) {
  const listeners = new Map();
  const emit = (name, payload) => (listeners.get(name) || []).forEach((fn) => fn(payload));
  const fake = {
    installed: false,
    on(name, fn) {
      listeners.set(name, [...(listeners.get(name) || []), fn]);
      return fake;
    },
    async checkForUpdates() {
      if (spec.fail === 'offline') throw new Error('net::ERR_INTERNET_DISCONNECTED');
      if (spec.fail === 'check') throw new Error('HttpError: 404 Not Found');
      return { updateInfo: { version: spec.latest } };
    },
    /** @param {{ cancelled?: boolean }} token */
    async downloadUpdate(token) {
      const steps = spec.steps ?? 4;
      const total = spec.total ?? 115_000_000;
      for (let i = 1; i <= steps; i += 1) {
        await new Promise((r) => setTimeout(r, spec.stepMs ?? 250));
        if (token?.cancelled)
          throw Object.assign(new Error('cancelled'), { name: 'CancellationError' });
        if (spec.fail === 'download' && i === Math.ceil(steps / 2)) {
          throw new Error('net::ERR_CONNECTION_RESET');
        }
        emit('download-progress', {
          percent: (i / steps) * 100,
          transferred: (total * i) / steps,
          total,
        });
      }
      return ['fake-setup.exe'];
    },
    quitAndInstall() {
      fake.installed = true;
    },
  };
  return fake;
}

/** 검사용 가짜 취소 표시 */
export class FakeCancellationToken {
  cancelled = false;
  cancel() {
    this.cancelled = true;
  }
}
