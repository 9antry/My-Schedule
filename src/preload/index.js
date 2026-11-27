// 화면에 여는 API. 화면은 window.api로만 메인과 주고받는다(P9).
import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/constants.js';
import { unwrapResult } from '../shared/ipc-result.js';

/**
 * 메인에 요청하고 봉투를 풀어 돌려준다. 실패하면 code·fields가 붙은 Error를 던진다.
 * @param {string} channel
 * @param {...unknown} args
 * @returns {Promise<unknown>}
 */
const call = async (channel, ...args) => unwrapResult(await ipcRenderer.invoke(channel, ...args));

const api = Object.freeze({
  app: Object.freeze({
    /**
     * 앱 정보를 받는다.
     * @returns {Promise<{ name: string, version: string, dataDir: string }>}
     */
    getInfo: () => call(IPC.APP_GET_INFO),
  }),
});

contextBridge.exposeInMainWorld('api', api);
