// 앱 메뉴와 개발용 단축키.
// - Windows·Linux: 창 위 메뉴 막대(File·Edit·View·Window·Help)를 없앤다. Alt를 눌러도 나오지 않는다.
//   글자 칸의 복사·붙여넣기·잘라내기·실행 취소·전체 선택은 메뉴 없이도 Chromium이 처리한다.
// - Mac: 화면 맨 위 메뉴는 OS 규칙이라 앱 이름 메뉴와 편집 메뉴만 남긴다(편집 메뉴가 없으면 Cmd+C·V가 안 된다).
// - 기본 메뉴가 주던 새로 고침·개발자 도구 단축키는 설치본에서 사라진다. 개발 실행에서만 따로 켠다.

/**
 * 플랫폼별 앱 메뉴 틀. null이면 메뉴를 두지 않는다.
 * @param {NodeJS.Platform} platform
 * @returns {Array<{ role: string }> | null}
 */
export function appMenuTemplate(platform) {
  if (platform !== 'darwin') return null;
  return [{ role: 'appMenu' }, { role: 'editMenu' }];
}

/**
 * 개발 실행에서 쓰는 단축키를 알아본다(F12·Ctrl+Shift+I: 개발자 도구, Ctrl+R·F5: 새로 고침).
 * Mac은 Ctrl 대신 Cmd(+Alt+I)를 쓴다.
 * @param {{ type: string, key: string, control?: boolean, meta?: boolean, shift?: boolean, alt?: boolean }} input
 * @param {NodeJS.Platform} platform
 * @returns {'devtools' | 'reload' | null}
 */
export function devShortcut(input, platform) {
  if (input.type !== 'keyDown') return null;
  const key = input.key.toLowerCase();
  const mod = platform === 'darwin' ? input.meta : input.control;
  if (key === 'f12') return 'devtools';
  if (mod && key === 'i' && (platform === 'darwin' ? input.alt : input.shift)) return 'devtools';
  if (key === 'f5' || (mod && key === 'r' && !input.shift && !input.alt)) return 'reload';
  return null;
}

/**
 * 개발 실행 창에 개발자 도구·새로 고침 단축키를 붙인다(설치본에서는 부르지 않는다).
 * @param {import('electron').WebContents} webContents
 * @param {NodeJS.Platform} platform
 */
export function attachDevShortcuts(webContents, platform) {
  webContents.on('before-input-event', (event, input) => {
    const action = devShortcut(input, platform);
    if (!action) return;
    event.preventDefault();
    if (action === 'devtools') webContents.toggleDevTools();
    else webContents.reload();
  });
}
