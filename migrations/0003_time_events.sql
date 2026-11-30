-- 0003_time_events: 시간 일정 칸 (계획 2026-11-30-calendar-events 5.3, D15)
-- start_at이 있으면 시간 일정, 없으면 할 일 일정이다(D13: 같은 "일정", 속성으로만 구분).
-- 시각은 시간대 없는 로컬 시각 'YYYY-MM-DDTHH:mm'(유동 시각, Q9)이고, 종일이면 날짜 'YYYY-MM-DD'만 둔다.
-- 종일 일정의 end_at은 그날까지 포함한다.
-- 여러 칸에 걸친 규칙(시간 일정은 start_date·due_date 없음, 끝 ≥ 시작 등)은 src/shared/validation.js와 저장소가 검사한다.
-- 배포한 뒤에는 이 파일을 고치지 않는다. 바꿀 것은 새 번호 파일로 추가한다.

ALTER TABLE tasks ADD COLUMN start_at TEXT;
ALTER TABLE tasks ADD COLUMN end_at TEXT;
ALTER TABLE tasks ADD COLUMN all_day INTEGER NOT NULL DEFAULT 0 CHECK (all_day IN (0, 1));
ALTER TABLE tasks ADD COLUMN location TEXT;
CREATE INDEX tasks_live_start ON tasks (deleted_at, start_at);
