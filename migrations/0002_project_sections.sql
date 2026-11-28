-- 0002_project_sections: 프로젝트 섹션(폴더)과 프로젝트의 섹션 연결 (v0.1 검토 수정 2)
-- 섹션은 한 단계만 둔다. 섹션을 지우면 지운 표시만 하고, 안의 프로젝트는 섹션 없음(section_id NULL)으로 옮긴다.
-- 프로젝트 순서는 projects.sort_order(같은 섹션 안 순서)를 그대로 쓴다.
-- 배포한 뒤에는 이 파일을 고치지 않는다. 바꿀 것은 새 번호 파일로 추가한다.

CREATE TABLE project_sections (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
);
-- 살아 있는 섹션끼리 이름이 겹치지 않는다.
CREATE UNIQUE INDEX project_sections_name_live ON project_sections (name) WHERE deleted_at IS NULL;

ALTER TABLE projects ADD COLUMN section_id TEXT REFERENCES project_sections (id);
CREATE INDEX projects_section ON projects (section_id);
