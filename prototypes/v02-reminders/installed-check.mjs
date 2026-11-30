// v0.2 10단계 설치본 확인: 새 설치본(dist/win-unpacked)을 검사용 데이터 폴더로 띄워 실제 Windows 알림을 확인한다.
// 사용자 PC의 설치본·데이터(%APPDATA%\My-Schedule)는 건드리지 않는다(MY_SCHEDULE_DATA_DIR로 따로 실행).
// 로그인 항목(자동 실행)은 레지스트리를 바꾸므로 여기서는 읽기만 한다. 켜고 끄기는 사용자가 설치본에서 확인한다.
// 실행: node prototypes/v02-reminders/installed-check.mjs <캡처 폴더>
// - 1분 뒤 울릴 일정을 만들고 실제 알림이 뜨는지(기록 shown), 화면 오른쪽 아래를 캡처한다
// - 창 닫기(X) → 숨김과 처음 닫을 때 안내 알림을 캡처한다
// 캡처는 화면 오른쪽 아래(알림 자리)만 찍는다. 외부 접속은 없다.
import { _electron as electron } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const exe = path.resolve(process.env.MY_SCHEDULE_E2E_EXE || 'dist/win-unpacked/My-Schedule.exe');
const outDir = path.resolve(process.argv[2] || 'test-results/installed-check');
fs.mkdirSync(outDir, { recursive: true });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'my-schedule-installed-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');
const local = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** 화면 오른쪽 아래(알림 자리)만 캡처한다 */
function captureCorner(name) {
  const file = path.join(outDir, name);
  const ps = `
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace W -Name D -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[W.D]::SetProcessDPIAware() | Out-Null
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$w = [Math]::Min(760, $b.Width); $h = [Math]::Min(560, $b.Height)
$bmp = New-Object System.Drawing.Bitmap $w, $h
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Right - $w, $b.Bottom - $h, 0, 0, $bmp.Size)
$bmp.Save('${file.replaceAll("'", "''")}', [System.Drawing.Imaging.ImageFormat]::Png)
`;
  execFileSync('powershell.exe', ['-NoProfile', '-Command', ps]);
  return file;
}

const result = {};
const app = await electron.launch({
  executablePath: exe,
  args: [],
  env: { ...process.env, MY_SCHEDULE_DATA_DIR: dataDir },
});
try {
  const page = await app.firstWindow();
  await page.getByRole('navigation', { name: '메뉴' }).waitFor();
  result.app = await app.evaluate(({ app: a }) => ({
    packaged: a.isPackaged,
    version: a.getVersion(),
    // 메인은 ESM이라 require가 없다. 내장 모듈은 getBuiltinModule로 읽는다
    trayIcon: process
      .getBuiltinModule('node:fs')
      .existsSync(process.getBuiltinModule('node:path').join(process.resourcesPath, 'icon.ico')),
  }));
  result.windowPrefs = await page.evaluate(() => window.api.appWindow.getPrefs());

  // 1분 남짓 뒤에 울릴 일정(10분 전 알림)
  const now = new Date();
  const fire = new Date(now.getTime() + 90 * 1000);
  fire.setSeconds(0, 0);
  const start = new Date(fire.getTime() + 10 * 60 * 1000);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  await page.evaluate(
    (t) => window.api.tasks.create(t),
    { title: '설치본 알림 확인', startAt: local(start), endAt: local(end), location: '회의실' },
  );
  result.next = await page.evaluate(() => window.api.reminders.next());
  const waitMs = fire.getTime() - Date.now() + 6000;
  await sleep(Math.max(0, waitMs));
  result.toastCapture = captureCorner('installed-toast.png');
  result.shown = (await page.evaluate(() => window.api.reminders.list('shown'))).length;

  // 창 닫기(X) → 숨김, 처음 닫을 때 안내
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await sleep(2500);
  result.afterClose = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((w) => w.isVisible()),
  );
  result.hintCapture = captureCorner('installed-tray-hint.png');
} finally {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
console.log(JSON.stringify(result, null, 2));
