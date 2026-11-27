-- 0001_init: v0.1 첫 스키마 (프로젝트, 태그, 업무, 업무-태그 연결, 앱 설정)
-- 규칙(P9): 모든 테이블에 id(UUID), created_at, updated_at, deleted_at을 둔다. 삭제는 deleted_at만 채운다.
-- 시각은 UTC ISO 8601 문자열, 업무 날짜(start_date, due_date)는 로컬 날짜 'YYYY-MM-DD' 문자열이다.
-- 배포한 뒤에는 이 파일을 고치지 않는다. 바꿀 것은 새 번호 파일로 추가한다.

CREATE TABLE projects (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  color       TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
);
-- 살아 있는 프로젝트끼리 이름이 겹치지 않는다. 지운 프로젝트의 이름은 다시 쓸 수 있다.
CREATE UNIQUE INDEX projects_name_live ON projects (name) WHERE deleted_at IS NULL;

CREATE TABLE tags (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  color       TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
);
CREATE UNIQUE INDEX tags_name_live ON tags (name) WHERE deleted_at IS NULL;

CREATE TABLE tasks (
  id            TEXT PRIMARY KEY NOT NULL,
  title         TEXT NOT NULL CHECK (length(trim(title)) > 0),
  -- 일반 텍스트 설명(D2). 다른 형식은 넣지 않는다.
  description   TEXT,
  status        TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')),
  -- 1 높음, 2 보통, 3 낮음
  priority      INTEGER NOT NULL DEFAULT 2 CHECK (priority IN (1, 2, 3)),
  start_date    TEXT,
  due_date      TEXT,
  completed_at  TEXT,
  project_id    TEXT REFERENCES projects (id),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  deleted_at    TEXT,
  CHECK (start_date IS NULL OR due_date IS NULL OR start_date <= due_date)
);
CREATE INDEX tasks_live_status ON tasks (deleted_at, status);
CREATE INDEX tasks_live_due ON tasks (deleted_at, due_date);
CREATE INDEX tasks_project ON tasks (project_id);
CREATE INDEX tasks_title ON tasks (title);

CREATE TABLE task_tags (
  id          TEXT PRIMARY KEY NOT NULL,
  task_id     TEXT NOT NULL REFERENCES tasks (id),
  tag_id      TEXT NOT NULL REFERENCES tags (id),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
);
-- 살아 있는 연결은 업무·태그 한 쌍에 하나뿐이다. 태그를 떼면 deleted_at을 채운다.
CREATE UNIQUE INDEX task_tags_live ON task_tags (task_id, tag_id) WHERE deleted_at IS NULL;
CREATE INDEX task_tags_tag ON task_tags (tag_id);

-- 앱 설정(정기 자동 백업 설정, 마지막 자동 백업 시각 등).
CREATE TABLE app_settings (
  id          TEXT PRIMARY KEY NOT NULL,
  key         TEXT NOT NULL UNIQUE,
  value       TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
);
