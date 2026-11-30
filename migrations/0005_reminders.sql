-- 0005_reminders: 일정별 미리 알림과 보낸 알림 기록 (v0.2 계획 docs/plans/9antry/2026-11-30-reminders-tray.md 4.4)
-- - tasks.reminder_minutes: NULL = 설정 기본값(시간·종일 일정 10분 전, 할 일 마감 당일), -1 = 알림 없음,
--   0 이상 = 기준 시각(시작, 종일·마감은 그날 09:00)보다 몇 분 전. 반복 회차는 원본 값을 따른다(Q9)
-- - reminder_log: 보낸·지난·미룬 알림 기록. 같은 알림(task_id, occurrence_key, fire_at)이 두 번 뜨지 않게 한다
-- 알림 설정은 app_settings의 reminder.* 키에 둔다(새 테이블 없음).
-- 배포한 뒤에는 이 파일을 고치지 않는다. 바꿀 것은 새 번호 파일로 추가한다.

ALTER TABLE tasks ADD COLUMN reminder_minutes INTEGER;

CREATE TABLE reminder_log (
  id              TEXT PRIMARY KEY NOT NULL,
  task_id         TEXT NOT NULL REFERENCES tasks (id),
  occurrence_key  TEXT NOT NULL,
  fire_at         TEXT NOT NULL,
  kind            TEXT NOT NULL CHECK (kind IN ('event', 'due')),
  status          TEXT NOT NULL CHECK (status IN ('shown', 'missed', 'seen', 'snoozed')),
  snooze_until    TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT
);
-- 살아 있는 기록은 알림마다 하나뿐이다(같은 알림을 두 번 띄우지 않는다).
CREATE UNIQUE INDEX reminder_log_live
  ON reminder_log (task_id, occurrence_key, fire_at) WHERE deleted_at IS NULL;
CREATE INDEX reminder_log_status ON reminder_log (deleted_at, status);
