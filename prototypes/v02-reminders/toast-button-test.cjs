// 알림 단추 직접 확인용(v0.2 4단계 검수, 정식 코드 아님).
// 실행: 저장소 루트에서  npx electron prototypes/v02-reminders/toast-button-test.cjs
// 1) "주간 회의" 알림이 뜬다. 오른쪽 아래 알림의 "10분 뒤 다시" 단추를 누른다.
//    → "단추를 눌렀습니다" 알림이 새로 뜨면 단추가 동작하는 것이다.
// 2) 알림 본문을 누르면 "알림을 눌렀습니다" 알림이 뜬다(앱에서는 그 일정 상세가 열리는 자리).
// 알림이 화면에서 사라졌으면 작업 표시줄 오른쪽 끝(알림 센터)에서 눌러도 된다. 2분 뒤 저절로 끝난다.
// 외부 접속은 하지 않는다(P9). 앱 데이터도 건드리지 않는다.
const { app, Notification } = require('electron');

// 설치본과 같은 앱 ID(build/electron-builder.yml appId)
app.setAppUserModelId('com.my-schedule.desktop');

const say = (title, body) => {
  console.log(`[${new Date().toLocaleTimeString()}] ${title} - ${body}`);
  new Notification({ title, body, silent: true }).show();
};

const keep = [];
app.whenReady().then(() => {
  const n = new Notification({
    title: '주간 회의',
    body: '10분 뒤 시작 · 10:00–11:00 · 3층 회의실 (단추 확인용)',
    actions: [{ type: 'button', text: '10분 뒤 다시' }],
  });
  keep.push(n);
  n.on('show', () => console.log('알림을 띄웠습니다. "10분 뒤 다시" 단추를 눌러 보세요.'));
  n.on('failed', (_e, err) => console.log(`알림을 띄우지 못했습니다: ${err}`));
  n.on('action', (e) => say('단추를 눌렀습니다', `"10분 뒤 다시"(단추 ${e.actionIndex}) — 앱에서는 10분 뒤 다시 알립니다.`));
  n.on('click', () => say('알림을 눌렀습니다', '앱에서는 이때 그 일정 상세가 열립니다.'));
  n.show();
  setTimeout(() => app.quit(), 2 * 60 * 1000);
});
// 창이 없어도 끝나지 않게 한다(2분 뒤 끝남)
app.on('window-all-closed', () => {});
