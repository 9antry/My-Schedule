// 메인 업데이트 처리기 검사(가짜 autoUpdater, 네트워크 없음).
import { describe, expect, it, vi } from 'vitest';
import { IPC, UPDATE_PROGRESS_EVENT } from '../../src/shared/constants.js';
import {
  classifyUpdateError,
  createFakeAutoUpdater,
  createUpdateHandlers,
  FakeCancellationToken,
  readUpdateTestOptions,
  RELEASES_URL,
  TEST_UPDATE_ENV,
  toUpdateError,
} from '../../src/main/updater.js';

/** @param {object} [over] */
function setup({
  latest = '0.1.1',
  fail,
  platform = 'win32',
  enabled = true,
  current = '0.1.0',
} = {}) {
  const autoUpdater = createFakeAutoUpdater({ latest, fail, stepMs: 1, total: 1000 });
  const sent = [];
  const openExternal = vi.fn();
  const h = createUpdateHandlers({
    autoUpdater,
    CancellationToken: FakeCancellationToken,
    currentVersion: current,
    enabled,
    platform,
    openExternal,
    send: (channel, payload) => sent.push([channel, payload]),
  });
  return { h, autoUpdater, sent, openExternal };
}

describe('createUpdateHandlers', () => {
  it('자동 확인·자동 받기·끌 때 설치를 끈다', () => {
    const { autoUpdater } = setup();
    expect(autoUpdater.autoDownload).toBe(false);
    expect(autoUpdater.autoInstallOnAppQuit).toBe(false);
  });

  it('개발 실행은 확인하지 않는다', async () => {
    const { h } = setup({ enabled: false });
    expect(await h[IPC.UPDATE_CHECK]()).toEqual({ status: 'dev', current: 'v0.1.0' });
  });

  it('최신이면 latest, 새 버전이 있으면 available(Windows만 앱 안 설치)', async () => {
    expect(await setup({ latest: '0.1.0' }).h[IPC.UPDATE_CHECK]()).toMatchObject({
      status: 'latest',
      current: 'v0.1.0',
    });
    expect(await setup().h[IPC.UPDATE_CHECK]()).toEqual({
      status: 'available',
      current: 'v0.1.0',
      latest: 'v0.1.1',
      canInstall: true,
      releaseUrl: RELEASES_URL,
    });
    expect(await setup({ platform: 'darwin' }).h[IPC.UPDATE_CHECK]()).toMatchObject({
      canInstall: false,
    });
    // 낮은 버전으로는 내리지 않는다
    expect(await setup({ latest: '0.0.9' }).h[IPC.UPDATE_CHECK]()).toMatchObject({
      status: 'latest',
    });
  });

  it('받기: 진행률을 화면에 보내고, 다 받은 뒤에만 설치한다', async () => {
    vi.useFakeTimers();
    try {
      const { h, autoUpdater, sent } = setup();
      expect(() => h[IPC.UPDATE_INSTALL]()).toThrow('받은 업데이트가 없습니다');
      await expect(h[IPC.UPDATE_DOWNLOAD]()).rejects.toThrow('먼저 업데이트를 확인해 주세요');
      await h[IPC.UPDATE_CHECK]();
      const done = h[IPC.UPDATE_DOWNLOAD]();
      await vi.runAllTimersAsync();
      expect(await done).toEqual({ status: 'downloaded', version: 'v0.1.1' });
      expect(sent.map(([c]) => c)).toEqual(Array(4).fill(UPDATE_PROGRESS_EVENT));
      expect(sent.at(-1)[1]).toEqual({ percent: 100, transferred: 1000, total: 1000 });
      expect(h[IPC.UPDATE_INSTALL]()).toEqual({ status: 'installing' });
      expect(autoUpdater.installed).toBe(false);
      await vi.runAllTimersAsync();
      expect(autoUpdater.installed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('받기 취소·받기 실패는 종류별 안내가 붙은 오류', async () => {
    const a = setup();
    await a.h[IPC.UPDATE_CHECK]();
    const pending = a.h[IPC.UPDATE_DOWNLOAD]();
    expect(a.h[IPC.UPDATE_CANCEL]()).toEqual({ cancelled: true });
    expect(await pending).toEqual({
      status: 'cancelled',
      message: '업데이트 받기를 취소했습니다.',
    });

    const b = setup({ fail: 'download' });
    await b.h[IPC.UPDATE_CHECK]();
    await expect(b.h[IPC.UPDATE_DOWNLOAD]()).rejects.toMatchObject({ code: 'UPDATE_OFFLINE' });
  });

  it('확인 실패: 네트워크 없음·배포 없음', async () => {
    await expect(setup({ fail: 'offline' }).h[IPC.UPDATE_CHECK]()).rejects.toMatchObject({
      code: 'UPDATE_OFFLINE',
      message: expect.stringContaining(
        '인터넷에 연결되어 있지 않아 업데이트를 확인하지 못했습니다',
      ),
    });
    await expect(setup({ fail: 'check' }).h[IPC.UPDATE_CHECK]()).rejects.toMatchObject({
      code: 'UPDATE_NO_RELEASE',
    });
  });

  it('Mac은 받지 않고 릴리스 페이지를 연다', async () => {
    const { h, openExternal } = setup({ platform: 'darwin' });
    await h[IPC.UPDATE_CHECK]();
    await expect(h[IPC.UPDATE_DOWNLOAD]()).rejects.toThrow('앱 안에서 설치할 수 없습니다');
    await h[IPC.UPDATE_OPEN_RELEASE]();
    expect(openExternal).toHaveBeenCalledWith(RELEASES_URL);
  });
});

describe('업데이트 오류 종류', () => {
  it('취소·네트워크·배포 없음·그 밖', () => {
    expect(classifyUpdateError(Object.assign(new Error('x'), { name: 'CancellationError' }))).toBe(
      'cancelled',
    );
    expect(classifyUpdateError(new Error('net::ERR_INTERNET_DISCONNECTED'))).toBe('offline');
    expect(classifyUpdateError(new Error('getaddrinfo ENOTFOUND github.com'))).toBe('offline');
    expect(classifyUpdateError(new Error('HttpError: 404 "Not Found"'))).toBe('no-release');
    expect(classifyUpdateError(new Error('Unable to find latest version on GitHub'))).toBe(
      'no-release',
    );
    expect(classifyUpdateError(new Error('sha512 checksum mismatch'))).toBe('other');
    expect(toUpdateError(new Error('sha512 checksum mismatch'), 'download')).toMatchObject({
      code: 'UPDATE_FAILED',
      message: '업데이트를 받지 못했습니다. sha512 checksum mismatch',
    });
  });
});

describe('readUpdateTestOptions', () => {
  it('설치본에서는 읽지 않고, 틀린 값은 무시한다', () => {
    const env = { [TEST_UPDATE_ENV]: '{"latest":"0.2.0"}' };
    expect(readUpdateTestOptions(env, false)).toEqual({ latest: '0.2.0' });
    expect(readUpdateTestOptions(env, true)).toBeNull();
    expect(readUpdateTestOptions({ [TEST_UPDATE_ENV]: 'nope' }, false)).toBeNull();
    expect(readUpdateTestOptions({}, false)).toBeNull();
  });
});
