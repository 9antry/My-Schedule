-- 0004_recurrence: 반복 칸과 뺀 회차 (계획 2026-11-30-calendar-events 5.3, D15)
-- - rrule: RFC 5545 반복 규칙(원본 행에만). 'RRULE:' 머리말·DTSTART 없이 저장한다. 첫 회차는 start_at(시간 일정) 또는 due_date(할 일 일정, D5)다.
-- - series_id: 반복 묶음. "이후 모두 바꾸기"로 나뉜 원본들과 반복 할 일 일정의 회차 행들이 같은 값을 가진다.
-- - recurrence_parent_id·recurrence_id: 바꾼 회차("이번만 바꾸기")가 대신하는 원본과 원래 회차 시작.
-- - task_recurrence_exceptions: 뺀 회차("이번만 지우기"). 되살리면 지운 표시만 한다(P9).
-- 회차는 DB에 미리 만들지 않고 src/shared/recurrence.js가 보는 범위만큼 펼친다.
-- 배포한 뒤에는 이 파일을 고치지 않는다. 바꿀 것은 새 번호 파일로 추가한다.

ALTER TABLE tasks ADD COLUMN rrule TEXT;
ALTER TABLE tasks ADD COLUMN series_id TEXT;
ALTER TABLE tasks ADD COLUMN recurrence_parent_id TEXT REFERENCES tasks (id);
ALTER TABLE tasks ADD COLUMN recurrence_id TEXT;
CREATE INDEX tasks_series ON tasks (series_id);
CREATE INDEX tasks_recurrence_parent ON tasks (recurrence_parent_id);
-- 살아 있는 바꾼 회차는 원본·원래 회차마다 하나뿐이다.
CREATE UNIQUE INDEX tasks_override_live ON tasks (recurrence_parent_id, recurrence_id)
  WHERE deleted_at IS NULL AND recurrence_parent_id IS NOT NULL;

CREATE TABLE task_recurrence_exceptions (
  id             TEXT PRIMARY KEY NOT NULL,
  task_id        TEXT NOT NULL REFERENCES tasks (id),
  recurrence_id  TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  deleted_at     TEXT
);
-- 살아 있는 뺀 회차는 원본·회차마다 하나뿐이다.
CREATE UNIQUE INDEX task_recurrence_exceptions_live
  ON task_recurrence_exceptions (task_id, recurrence_id) WHERE deleted_at IS NULL;
