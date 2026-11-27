// 화면에 여는 API. 화면은 window.api로만 메인과 주고받는다(P9).
import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/constants.js';

const api = Object.freeze({
  app: Object.freeze({
    /**
     * 앱 정보를 받는다.
     * @returns {Promise<{ name: string, version: string }>}
     */
    getInfo: () => ipcRenderer.invoke(IPC.APP_GET_INFO),
  }),
});

contextBridge.exposeInMainWorld('api', api);
