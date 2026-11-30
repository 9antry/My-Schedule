# common 작업 이력

> 저장소 공통 작업(작업 절차·운영 규칙·개발 도구)의 작업 이력이다. 작업이 끝날 때마다 맨 아래에 항목을 추가한다. 다른 사용자가 쓴 항목은 고치거나 지우지 않는다([WORKFLOW.md](../agents/common/WORKFLOW.md) 2절).

### 2026-11-28 · workflow · 9antry
- 작업: v0.1.0 구현 계획 문서 작성과 확정 (`docs/plans/9antry/2026-11-28-workflow.md`)
  - 초안 → 로드맵 결정 D1~D10 반영 → 스켈레톤 UI 반영·계획 값 8건 확정 → Editor 연동 검증 보류(D11)·자동 백업 값 확정
- 커밋: a0f8b2d, 850c249, 6c74958, d1f8b39
- 검증: 문서 작업이라 검사 대상 없음
- 남은 일·한계: Editor 관련 단계 7은 보류(D11)
- 다음에 이어서 진행할 작업 (Next TODOs):
  - [ ] 계획 단계 0부터 차례로 구현

### 2026-11-28 · tooling · 9antry
- 작업: v0.1 계획 단계 0(초기 설정)
  - `package.json`과 P7 명령(`dev`, `build`, `lint`, `format`, `test`, `test:e2e`), 의존성 버전 고정(Electron 45.5.0, better-sqlite3 13.2.0, React 19.3.1, electron-vite 6.0.0 등)
  - electron-vite 설정: preload를 CommonJS(`out/preload/index.cjs`)로 빌드(sandbox 조건), 정식 빌드 화면에 CSP `default-src 'self'` 삽입
  - 최소 앱: 보안 설정(`contextIsolation`·`sandbox` 켬, `nodeIntegration` 끔), 페이지 이동·새 창 차단, 세션에서 http(s) 요청 차단(개발 실행은 개발 서버만 허용), 권한 요청 거절, 앱 한 개만 실행, `window.api.app.getInfo()`
  - ESLint(flat config)·Prettier·Vitest·Playwright 설정
  - 계획 R1 해결: better-sqlite3가 Electron용으로 빌드되므로 `npm test`는 `tests/tools/run-vitest.js`로 Vitest를 Electron의 Node(`ELECTRON_RUN_AS_NODE`)에서 실행한다. 새 라이브러리는 더하지 않았다
  - ESLint는 9.x를 쓴다. `eslint-plugin-react` 7.37.5가 ESLint 10을 아직 지원한다고 밝히지 않아서다
- 커밋: (이 항목과 같은 커밋)
- 검증: `npm run lint` 통과 / `npm test` 6건 통과·실패 0 / `npm run test:e2e` 7건 통과·실패 0 (Windows 11)
  - 화면 검사 항목: 창 표시와 preload API, 창 보안 설정 값, 화면에 `require`·`process` 없음, CSP 적용, 화면·메인 양쪽의 http 요청 차단(이 PC 안의 임시 서버로 확인), 새 창 차단
- 남은 일·한계:
  - `npm run dev`(개발 실행)는 창이 뜨는지 눈으로 확인하지 않았다. 빌드와 화면 검사는 정식 빌드 기준이다
  - `.gitignore`에 `node_modules/`·`out/`·`dist/`·`test-results/`·`playwright-report/` 추가가 필요하다. 담당표(P4)에 없는 파일이라 관리자에게 확인을 요청했다
  - `npm install` 결과 moderate 취약점 6건 보고가 있다(개발 도구 의존성). 단계 8(설치 파일) 전에 다시 확인한다
  - 검수 서버(`.claude/launch.json`)는 Python `http.server`로 저장소 루트를 띄운다. 프로토타입 주소는 `http://127.0.0.1:18080/prototypes/<후보>/preview-sample.html`이 된다
- 다음에 이어서 진행할 작업 (Next TODOs):
  - [ ] 단계 1 DB 기반(`app : db`): 경로, 연결, 마이그레이션과 적용 전 백업, `0001_init.sql`, 작업 이력 `docs/process/app-process.md` 생성

### 2026-11-28 · workflow · 9antry
- 작업: v0.1 계획 단계 9(전체 회귀 검사와 푸시 준비). 관리자 지시로 진행(등급 1)
  - 최신 변경 받기(GIT.md 4.5): `git fetch origin` 뒤 `origin/integration`(a002a43)을 보니 이미 이 브랜치에 들어 있어 받을 변경이 없었다. 병합 커밋은 만들지 않았다
  - 검사 시작 때 브랜치 끝은 e636d73, `origin/user/9antry`보다 4커밋 앞서 있었다(49b9dfc, 980957f, 54fd639, e636d73)
  - 지시는 작업 영역을 "app : regression"으로 적었지만 P5 표에 없는 값이라, 절차 단계로 보고 `common : workflow`로 기록했다
- 커밋: (이 항목과 같은 커밋)
- 검증 (Windows 11)
  - `npm run lint`: 통과(ESLint 오류 0, Prettier 형식 맞음)
  - `npm test`: 파일 11개, 135건 통과·실패 0
  - `npm run test:e2e`: 29건 통과·실패 0
- 남은 일·한계
  - 사람이 확인할 것: 받은 설치 파일로 SmartScreen 문구가 README와 맞는지, 네트워크를 끊고 설치본이 동작하는지
  - 사용자가 정할 것: 확인용 데이터(%APPDATA%\My-Schedule) 삭제 여부, 980957f 커밋 타입 "build" 처리 방법. 이번 작업에서는 손대지 않았다
  - 푸시는 사용자가 직접 한다
- 다음에 이어서 진행할 작업 (Next TODOs):
  - [ ] 패치노트·버전 번호(v0.1.0)는 등급 3이라 별도 지시를 기다린다

### 2026-11-28 · workflow · 9antry
- 작업: v0.1 최종 검토 수정 요청 1~7번 작업 계획 `docs/plans/9antry/2026-11-28-review-fixes.md` 작성(관리자 지시, 사용자 원문·관리자 해석 기준)
  - 순서 7 → 4 → 1-1 → 5·6 → 2 → 3 → 1-2, 항목별 작업 영역과 프로토타입 위치
  - 해석을 구체화한 점: 완료 표시 유지는 "오늘 완료한 업무는 완료 포함 없이도 남는다"로 정했다. 최소 창 크기는 640 × 480
- 커밋: b5dfad3(계획), 이 항목은 다음 커밋
- 검증: 문서만 바뀌어 검사 대상 없음
- 다음에 이어서 진행할 작업 (Next TODOs):
  - [ ] 요청 7(`app : backup`)부터 차례로 구현

### 2026-11-30 · tooling · 9antry
- 작업: `.claude/` 폴더를 Git에서 빼기(관리자 지시, 사용자 "개발 사용자마다 쓰는 에이전트나 환경이 다르기 때문에 .gitignore에 포함")
  - `.gitignore`: `.claude/settings.local.json` 줄을 `.claude/` 한 줄로 바꿨다(에이전트 도구 설정은 사용자마다 달라 공유하지 않는다)
  - `git rm --cached .claude/launch.json`: Git 추적에서만 뺐다. 이 PC의 파일은 남아 있어 검수 서버 실행 설정은 그대로 쓴다. 검수 서버 명령은 PROJECT.md P7에 적혀 있다(관리자)
  - 루트 `CLAUDE.md`는 그대로 둔다
  - `.claude/launch.json`을 공유 설정처럼 가리키는 문장: `docs/plans/9antry/2026-11-28-workflow.md` 68행, `docs/process/common-process.md`의 지난 항목(29행). 둘 다 지난 기록이라 고치지 않았다
- 커밋: (이 항목과 같은 커밋)
- 검증: `git ls-files .claude` 결과 없음, 로컬 `.claude/launch.json`·`.claude/settings.local.json` 그대로, `npm run lint` 통과
- 남은 일·한계: 다른 사용자가 이 커밋을 받으면 그 사용자의 로컬 `.claude/launch.json`이 지워진다(Git이 추적을 그만둔 파일을 지움). 필요하면 각자 다시 만들어야 한다(내용은 PROJECT.md P7의 검수 서버 명령)
- 바로잡음: 위 커밋(7921725)은 `.gitignore`만 바꾸고 `.claude/launch.json` 추적 해제는 빠졌다. 경로를 지정한 커밋(`git commit -- <경로>`)은 그 경로의 작업 폴더 내용을 쓰므로, 로컬에 남아 있는 파일을 다시 넣어 버렸다. 다음 커밋에서 추적 해제(`git rm --cached`)만 담아 따로 커밋했다(그 커밋은 준비 영역에 이 두 변경만 있는 것을 확인하고 경로 없이 커밋)

### 2026-11-30 · tooling · 9antry
- 작업: 시점 때문에 가끔 실패하던 화면 검사 3건을 고쳤다(관리자 지시, 범위 밖 추가 작업, 사용자 원문 "고쳐줘"). 앱 코드는 바꾸지 않고 검사만 고쳤다. 앱 쪽 문제는 찾지 못했다
  - 원인
    - `tests/e2e/tasks.spec.js`·`ui-shell.spec.js`(마우스 오버 색)
      - 라이트 모드로 바꾼 직후 적용과 색 전환(120ms)을 기다리지 않았다
      - 마우스를 한 번만 올렸다. 그 사이 다시 그려지거나 위치가 바뀐 요소에서 오버 상태가 풀려, 기본 색(`rgba(0, 0, 0, 0)`)을 읽었다
    - `tests/e2e/ui-kit2.spec.js`(알림 쌓기)
      - 알림 시간(5초)을 실제 시간으로 쟀다
      - 느린 PC에서는 저장을 세 번 하는 사이 첫 "저장했습니다" 알림이 마우스를 올리기 전에 닫혀, 5.6초 뒤 남은 알림이 3개보다 적었다
  - 고친 방법
    - `tests/e2e/helpers.js`에 공용 도구 둘을 더했다
      - `applyTheme`: 화면 모드를 바꾸고, 적용과 색 전환이 끝날 때까지 기다린다
      - `expectHoverBackground`: 오버 색을 기다리는 동안 매번 다시 마우스를 올린다
    - 마우스 오버 색 두 검사가 이 도구를 쓴다. 선택된 줄 색도 조건으로 기다린다
    - 알림 검사는 Playwright 화면 시계(`page.clock`)를 쓴다. 알림이 쌓인 뒤 시계를 멈추고, 시간은 `runFor`로만 흐르게 했다. 고정 대기(`waitForTimeout`)를 없애 13초에서 2초로 줄었다
- 커밋: (이 항목과 같은 커밋)
- 검증: 세 파일 단독 10회 반복이 모두 통과했다(`tasks` 80건, `ui-kit2` 40건, `ui-shell` 50건) / `npm run lint` 통과 / `npm test` 304건 통과 / `npm run test:e2e` 93건 통과·실패 0 (Windows 11)
- 남은 일·한계: 없음
