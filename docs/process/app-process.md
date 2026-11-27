# app 작업 이력

> 앱 본체(업무, 일정, 알림, 분류, 백업, DB, 화면, 설치 파일)의 작업 이력이다. 작업이 끝날 때마다 맨 아래에 항목을 추가한다. 다른 사용자가 쓴 항목은 고치거나 지우지 않는다([WORKFLOW.md](../agents/common/WORKFLOW.md) 2절).

### 2026-11-28 · db · 9antry
- 작업: v0.1 계획 단계 1(DB 기반)
  - `src/main/paths.js`: 데이터 위치는 `<userData>/data/my-schedule.db`, 백업은 `<userData>/backups/`. 검사는 `MY_SCHEDULE_DATA_DIR`로 임시 폴더를 쓰고, 개발 실행(`npm run dev`)은 `<userData>-dev`를 쓴다
  - `src/main/db/connection.js`: `foreign_keys = ON`, `busy_timeout = 5000`, `journal_mode = WAL`
  - `src/main/db/migrations.js`: `migrations/NNNN_이름.sql`을 빌드할 때 코드에 넣는다(설치본에서 파일 경로를 찾지 않음). 번호가 1부터 빠짐없이 이어지는지 검사
  - `src/main/db/migrate.js`: 스키마 버전은 `PRAGMA user_version`. 앱보다 새 버전 DB는 열기를 거부(`DbTooNewError`). 기존 데이터가 있으면 적용 전에 `pre-migration-v<이전>-to-v<새>-<시각>.db`로 백업. 밀린 파일 전부를 한 트랜잭션으로 적용해, 하나라도 실패하면 모두 되돌린다
  - `src/main/db/snapshot.js`: better-sqlite3 `backup()`으로 일관된 복사본 만들기, 같은 이름이 있으면 `-2`… 붙이기(단계 6에서 재사용)
  - `migrations/0001_init.sql`: `projects`, `tags`, `tasks`, `task_tags`, `app_settings`(계획 4.3). 시작일 > 마감일 거부(계획 9절 5번)를 DB 제약으로도 걸었다
  - 앱 시작 때 DB를 열고 마이그레이션을 적용한다. 실패하면 오류 안내를 띄우고 데이터를 바꾸지 않은 채 끝낸다. 끝낼 때 DB를 닫는다
  - 화면 검사는 이제 항상 임시 데이터 폴더로 앱을 실행한다(`tests/e2e/helpers.js`)
- 커밋: (이 항목과 같은 커밋)
- 검증: `npm run lint` 통과 / `npm test` 34건 통과·실패 0 / `npm run test:e2e` 9건 통과·실패 0 (Windows 11)
  - 단위 검사: 새 DB에는 백업 없이 전부 적용, 이미 최신이면 그대로, 기존 데이터가 있으면 적용 전 백업이 생기고 그 내용이 적용 전과 같음, 백업 이름 겹침 처리, 실패 시 DB·데이터 그대로이고 백업은 남음, 여러 파일 중 뒤 파일이 실패해도 전부 되돌림, 더 새 DB 거부, 모든 테이블에 네 칸(P9) 있음, 상태·우선순위·제목·날짜·외래 키·이름 중복·연결 중복 제약, 설명 줄바꿈 보존, 경로 계산
  - 화면 검사: 처음 실행 때 최신 스키마 DB 생성·백업 없음, 다시 실행해도 같은 DB 사용·백업 없음
- 남은 일·한계:
  - 더 새 버전 DB 거부와 마이그레이션 실패 안내 창은 단위 검사로만 확인했다(오류 창이 떠 있으면 화면 검사가 멈추므로)
  - 계획의 선택 항목인 "배포된 마이그레이션 해시 검사"(`migrations/checksums.json`)는 넣지 않았다. v0.1 개발 중에는 `0001_init.sql`을 고칠 수 있어서다. 첫 배포 직전(단계 9)에 넣는 것을 검토한다
  - Electron은 데이터 폴더를 바꿔도 자체 캐시를 기본 userData 폴더(`%APPDATA%/my-schedule`)에 만든다. 업무 데이터는 아니다
- 다음에 이어서 진행할 작업 (Next TODOs):
  - [ ] 단계 2 화면 틀(`app : ui`): 프로토타입 A(`prototypes/v01-main/preview-sample.html`)를 만들어 검수 서버로 띄우고 사용자 승인(등급 2)을 기다린다

### 2026-11-28 · ui · 9antry
- 작업: v0.1 계획 단계 2(화면 틀). 프로토타입 A는 2026-11-28 사용자 승인(등급 2)을 받았다
  - 프로토타입 A `prototypes/v01-main/preview-sample.html`(단계 2~5 공용)을 이 커밋에 넣었다
  - 화면 틀: 사이드바(오늘·전체 업무·휴지통·설정), 화면 전환(`AppState` Context), 알림(5초, 되돌리기 지원), 불러오기 실패 안내(`ErrorNotice`, 다시 불러오기)
  - 공용 스켈레톤(P9 "화면"): `Skeleton`·`SkeletonList`(`components/skeleton/`), 동작 줄이기 설정을 따름, `aria-busy` 표시
  - `useLoadedData` 훅과 `loading-controller.js`: 150ms 안에 끝나면 스켈레톤을 띄우지 않고, 띄우면 최소 300ms 유지(프로토타입 A 승인 값)
  - IPC 결과 봉투(`src/shared/ipc-result.js`): 메인은 `{ ok, data | error }`로 돌려주고 preload가 풀어 준다. 입력 검사 오류는 칸별 안내(`fields`)를 유지한다
  - 검사 전용 환경 변수 `MY_SCHEDULE_TEST_IPC_DELAY_MS`(응답 지연), `MY_SCHEDULE_TEST_IPC_FAIL`(채널 실패). 설치본(`app.isPackaged`)에서는 무시한다
  - 설정 화면: 앱 버전과 데이터 위치(불러오는 동안 스켈레톤)
  - 창 최소 너비(800px)에서도 사이드바를 유지하도록 좁은 화면 규칙을 조정했다
  - ESLint: props 설명은 JSDoc으로 하므로 `react/prop-types`를 껐다
  - 처리: 2026-11-28 · tooling(common-process) 이후 `.gitignore`에 빌드·검사 산출물 무시 줄 추가(커밋 33e6f79, 사용자 승인)
- 커밋: (이 항목과 같은 커밋)
- 검증: `npm run lint` 통과 / `npm test` 46건 통과·실패 0 / `npm run test:e2e` 13건 통과·실패 0 (Windows 11)
  - 단위: 스켈레톤 표시 지연·최소 유지·취소(가짜 시계), IPC 봉투, 검사용 설정이 설치본에서 꺼짐
  - 화면: 메뉴 전환, 늦은 불러오기에서 스켈레톤이 보였다가 데이터로 바뀜, 빠른 불러오기에서는 스켈레톤이 안 뜸, 실패 시 오류 안내로 바뀜
- 남은 일·한계: 오늘·전체 업무·휴지통 화면 본문은 단계 3~5에서 채운다
- 다음에 이어서 진행할 작업 (Next TODOs):
  - [ ] 단계 3 업무(`app : task`): 저장소·IPC·목록·상세·검색·휴지통
