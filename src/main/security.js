// 앱 전체의 네트워크 차단 설정. 앱은 외부 네트워크를 쓰지 않는다(P9).

/**
 * 요청 주소를 허용할지 판단한다.
 * 앱 파일(file:), 개발 도구, 개발 서버(개발 실행일 때만)만 허용한다.
 * @param {string} url 요청 주소
 * @param {string | undefined} devServerUrl 개발 서버 주소(개발 실행일 때만)
 * @returns {boolean}
 */
export function isAllowedRequest(url, devServerUrl) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (['file:', 'devtools:', 'data:', 'blob:'].includes(parsed.protocol)) return true;
  if (devServerUrl) {
    const dev = new URL(devServerUrl);
    const sameHost = parsed.hostname === dev.hostname && parsed.port === dev.port;
    if (sameHost && ['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) return true;
  }
  return false;
}

/**
 * 세션의 모든 요청을 검사해 허용 목록 밖의 요청을 취소한다.
 * @param {import('electron').Session} session
 * @param {string | undefined} devServerUrl
 */
export function blockExternalRequests(session, devServerUrl) {
  session.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !isAllowedRequest(details.url, devServerUrl) });
  });
  // 카메라·알림 같은 권한 요청은 모두 거절한다(v0.3 알림은 메인 프로세스 Notification을 쓴다).
  session.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
}
