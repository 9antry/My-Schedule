// 단계 4 검사: 프로젝트·태그 저장·삭제, 일정 연결, 걸러 보기.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createProjectRepository,
  createSectionRepository,
  createTagRepository,
} from '../../../src/main/db/repositories/categories.js';
import { createTaskRepository } from '../../../src/main/db/repositories/tasks.js';
import { makeClock, makeIds, makeTestDb } from '../helpers/db.js';

let db;
let projects;
let tags;
let tasks;

beforeEach(async () => {
  ({ db } = await makeTestDb());
  const now = makeClock();
  projects = createProjectRepository(db, { now, newId: makeIds('p') });
  tags = createTagRepository(db, { now, newId: makeIds('g') });
  tasks = createTaskRepository(db, { now, newId: makeIds('t') });
});

const catchErr = (fn) => {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error('오류가 나지 않았습니다.');
};

describe('프로젝트·태그 저장', () => {
  it('만들고 이름을 바꾼다. 프로젝트는 색과 순서를 차례로 받는다', () => {
    const a = projects.create({ name: ' 연말 정산 ' });
    const b = projects.create({ name: '사내 교육' });
    expect(a).toMatchObject({ id: 'p-001', name: '연말 정산', color: '#2f5fd0' });
    expect(b.color).toBe('#2e7d5b');
    expect(projects.list().map((p) => p.name)).toEqual(['연말 정산', '사내 교육']);
    expect(projects.update(a.id, { name: '연말 정산 지원' }).name).toBe('연말 정산 지원');
  });

  it('태그는 이름순이다', () => {
    tags.create({ name: '회의' });
    tags.create({ name: '긴급' });
    expect(tags.list().map((t) => t.name)).toEqual(['긴급', '회의']);
  });

  it('빈 이름·긴 이름·모르는 칸을 거부한다', () => {
    expect(catchErr(() => projects.create({ name: ' ' })).fields).toHaveProperty('name');
    expect(catchErr(() => tags.create({ name: 'x'.repeat(51) })).fields).toHaveProperty('name');
    expect(catchErr(() => tags.create({ name: 'a', color: '#fff' })).fields).toHaveProperty(
      'color',
    );
  });

  it('살아 있는 것끼리 같은 이름은 거부하고, 지운 이름은 다시 쓸 수 있다', () => {
    const a = projects.create({ name: '보고' });
    expect(catchErr(() => projects.create({ name: '보고' })).fields.name).toMatch(/이미 있습니다/);
    const b = projects.create({ name: '정리' });
    expect(catchErr(() => projects.update(b.id, { name: '보고' })).code).toBe('VALIDATION');
    expect(projects.update(a.id, { name: '보고' }).name).toBe('보고'); // 자기 이름은 허용
    projects.remove(a.id);
    expect(projects.create({ name: '보고' }).name).toBe('보고');
  });

  it('지운 것은 목록에서 빠지고 다시 고치거나 지울 수 없다', () => {
    const g = tags.create({ name: '서류' });
    tags.remove(g.id);
    expect(tags.list()).toEqual([]);
    expect(catchErr(() => tags.update(g.id, { name: 'x' })).code).toBe('NOT_FOUND');
    expect(catchErr(() => tags.remove(g.id)).code).toBe('NOT_FOUND');
    expect(
      db.prepare('SELECT deleted_at FROM tags WHERE id = ?').get(g.id).deleted_at,
    ).not.toBeNull();
  });
});

describe('일정 연결', () => {
  it('일정에 프로젝트와 태그를 붙인다', () => {
    const p = projects.create({ name: '주간 보고' });
    const g1 = tags.create({ name: '회의' });
    const g2 = tags.create({ name: '긴급' });
    const t = tasks.create({ title: '안건 정리', projectId: p.id, tagIds: [g1.id, g2.id] });
    expect(t).toMatchObject({ projectId: p.id, projectName: '주간 보고' });
    expect(t.tagIds.sort()).toEqual([g1.id, g2.id].sort());
  });

  it('없는·지운 프로젝트와 태그는 거부하고 일정을 만들지 않는다', () => {
    const p = projects.create({ name: 'x' });
    projects.remove(p.id);
    expect(catchErr(() => tasks.create({ title: 'a', projectId: p.id })).fields).toHaveProperty(
      'projectId',
    );
    expect(catchErr(() => tasks.create({ title: 'a', tagIds: ['nope'] })).fields).toHaveProperty(
      'tagIds',
    );
    expect(db.prepare('SELECT count(*) AS n FROM tasks').get().n).toBe(0);
  });

  it('태그를 떼면 연결에 지운 표시만 하고, 다시 붙이면 새 연결을 만든다', () => {
    const g = tags.create({ name: '회의' });
    const t = tasks.create({ title: 'a', tagIds: [g.id] });
    expect(tasks.update(t.id, { tagIds: [] }).tagIds).toEqual([]);
    const links = () =>
      db
        .prepare('SELECT deleted_at FROM task_tags WHERE task_id = ? ORDER BY created_at')
        .all(t.id);
    expect(links()).toHaveLength(1);
    expect(links()[0].deleted_at).not.toBeNull();
    expect(tasks.update(t.id, { tagIds: [g.id] }).tagIds).toEqual([g.id]);
    expect(links()).toHaveLength(2);
    expect(links()[1].deleted_at).toBeNull();
  });

  it('태그 목록을 그대로 보내면 연결을 새로 만들지 않는다', () => {
    const g = tags.create({ name: '회의' });
    const t = tasks.create({ title: 'a', tagIds: [g.id] });
    tasks.update(t.id, { tagIds: [g.id], title: 'b' });
    expect(db.prepare('SELECT count(*) AS n FROM task_tags').get().n).toBe(1);
  });

  it('프로젝트를 영구 삭제하면 행이 사라지고, 일정(휴지통 포함)는 남아 "프로젝트 없음"이 된다(검토 수정 5)', () => {
    const p = projects.create({ name: '사내 교육' });
    const t = tasks.create({ title: '자료 검토', projectId: p.id });
    const gone = tasks.create({ title: '휴지통 일정', projectId: p.id });
    tasks.remove(gone.id);
    const other = projects.create({ name: '다른 프로젝트' });
    const keep = tasks.create({ title: '다른 일정', projectId: other.id });

    expect(projects.usage(p.id)).toEqual({ taskCount: 1 });
    expect(projects.remove(p.id)).toMatchObject({ id: p.id, purged: true, detachedTasks: 2 });
    expect(db.prepare('SELECT count(*) AS n FROM projects WHERE id = ?').get(p.id).n).toBe(0);
    expect(tasks.get(t.id)).toMatchObject({ projectId: null, projectName: null });
    expect(
      db.prepare('SELECT project_id FROM tasks WHERE id = ?').get(gone.id).project_id,
    ).toBeNull();
    expect(tasks.get(keep.id).projectId).toBe(other.id);
    expect(catchErr(() => projects.remove(p.id)).code).toBe('NOT_FOUND');
    expect(catchErr(() => projects.usage(p.id)).code).toBe('NOT_FOUND');
    // 같은 이름으로 다시 만들 수 있다
    expect(projects.create({ name: '사내 교육' }).name).toBe('사내 교육');
  });

  it('예전 방식으로 지운 표시만 된 프로젝트가 붙은 일정도 고칠 수 있다', () => {
    const p = projects.create({ name: '옛 프로젝트' });
    const t = tasks.create({ title: '자료 검토', projectId: p.id });
    db.prepare("UPDATE projects SET deleted_at = '2026-11-01T00:00:00.000Z' WHERE id = ?").run(
      p.id,
    );
    expect(tasks.get(t.id).projectName).toBeNull();
    expect(tasks.update(t.id, { title: '자료 검토 완료' }).title).toBe('자료 검토 완료');
    expect(tasks.update(t.id, { projectId: null }).projectId).toBeNull();
  });

  it('태그를 지우면 같은 트랜잭션에서 일정 연결도 지운 표시한다', () => {
    const g = tags.create({ name: '긴급' });
    const keep = tags.create({ name: '회의' });
    const t = tasks.create({ title: 'a', tagIds: [g.id, keep.id] });
    tags.remove(g.id);
    expect(tasks.get(t.id).tagIds).toEqual([keep.id]);
    const raw = db.prepare('SELECT tag_id, deleted_at FROM task_tags WHERE task_id = ?').all(t.id);
    expect(raw.find((r) => r.tag_id === g.id).deleted_at).not.toBeNull();
    expect(raw.find((r) => r.tag_id === keep.id).deleted_at).toBeNull();
  });

  it('일정을 지웠다 되살려도 태그 연결이 그대로다', () => {
    const g = tags.create({ name: '서류' });
    const t = tasks.create({ title: 'a', tagIds: [g.id] });
    tasks.remove(t.id);
    expect(tasks.restore(t.id).tagIds).toEqual([g.id]);
  });
});

describe('분류로 걸러 보기·건수', () => {
  it('프로젝트·태그로 걸러 보고, 다른 조건과 AND로 합친다', () => {
    const p = projects.create({ name: '보고' });
    const g = tags.create({ name: '긴급' });
    tasks.create({ title: 'a', projectId: p.id, tagIds: [g.id], priority: 1 });
    tasks.create({ title: 'b', projectId: p.id });
    tasks.create({ title: 'c', tagIds: [g.id] });
    tasks.create({ title: 'd' });
    const titles = (o) =>
      tasks
        .list(o)
        .map((t) => t.title)
        .sort();
    expect(titles({ projectId: p.id })).toEqual(['a', 'b']);
    expect(titles({ tagId: g.id })).toEqual(['a', 'c']);
    expect(titles({ projectId: p.id, tagId: g.id })).toEqual(['a']);
    expect(titles({ projectId: p.id, priority: 2 })).toEqual(['b']);
  });

  it('메뉴 건수: 프로젝트·태그별 열린 일정 수(완료·삭제·뗀 연결 제외)', () => {
    const p = projects.create({ name: '보고' });
    const g = tags.create({ name: '긴급' });
    tasks.create({ title: 'a', projectId: p.id, tagIds: [g.id] });
    tasks.create({ title: 'b', projectId: p.id, status: 'done', tagIds: [g.id] });
    tasks.remove(tasks.create({ title: 'c', projectId: p.id, tagIds: [g.id] }).id);
    const d = tasks.create({ title: 'd', tagIds: [g.id] });
    tasks.update(d.id, { tagIds: [] });
    const c = tasks.counts('2026-11-28');
    expect(c.byProject).toEqual({ [p.id]: 1 });
    expect(c.byTag).toEqual({ [g.id]: 1 });
  });
});

describe('검토 수정 2: 프로젝트 섹션과 옮기기', () => {
  let sections;
  beforeEach(() => {
    sections = createSectionRepository(db, { now: makeClock(), newId: makeIds('s') });
  });
  const layout = () => {
    const bySection = {};
    for (const p of projects.list()) (bySection[p.sectionId ?? '-'] ??= []).push(p.name);
    return bySection;
  };

  it('섹션을 만들고 이름을 바꾸며, 같은 이름은 거부한다', () => {
    const a = sections.create({ name: '총무팀' });
    sections.create({ name: '개인' });
    expect(sections.list().map((x) => x.name)).toEqual(['총무팀', '개인']);
    expect(sections.update(a.id, { name: '총무' }).name).toBe('총무');
    expect(catchErr(() => sections.create({ name: '개인' })).fields.name).toBe(
      '같은 이름의 섹션이 이미 있습니다.',
    );
  });

  it('프로젝트를 섹션에 넣고, 다른 프로젝트 앞에 끼우고, 섹션 밖으로 뺀다', () => {
    const s = sections.create({ name: '총무팀' });
    const a = projects.create({ name: 'A' });
    const b = projects.create({ name: 'B' });
    const c = projects.create({ name: 'C' });
    expect(layout()).toEqual({ '-': ['A', 'B', 'C'] });

    projects.move(a.id, { sectionId: s.id });
    projects.move(c.id, { sectionId: s.id, beforeId: a.id });
    expect(layout()).toEqual({ '-': ['B'], [s.id]: ['C', 'A'] });

    projects.move(b.id, { sectionId: s.id, beforeId: a.id });
    expect(layout()).toEqual({ [s.id]: ['C', 'B', 'A'] });

    expect(projects.move(c.id, { sectionId: null }).sectionId).toBeNull();
    expect(layout()).toEqual({ '-': ['C'], [s.id]: ['B', 'A'] });
  });

  it('없는 섹션·다른 섹션의 프로젝트 앞으로는 옮기지 않는다', () => {
    const s = sections.create({ name: '총무팀' });
    const a = projects.create({ name: 'A' });
    const b = projects.create({ name: 'B' });
    expect(catchErr(() => projects.move(a.id, { sectionId: 'missing' })).code).toBe('VALIDATION');
    expect(catchErr(() => projects.move(a.id, { sectionId: s.id, beforeId: b.id })).code).toBe(
      'VALIDATION',
    );
    expect(catchErr(() => projects.move(a.id, null)).code).toBe('VALIDATION');
    expect(layout()).toEqual({ '-': ['A', 'B'] });
  });

  it('섹션을 지우면 지운 표시만 하고 안의 프로젝트는 섹션 없음으로 옮긴다', () => {
    const s = sections.create({ name: '총무팀' });
    const a = projects.create({ name: 'A' });
    projects.move(a.id, { sectionId: s.id });
    sections.remove(s.id);
    expect(sections.list()).toEqual([]);
    expect(
      db.prepare('SELECT deleted_at FROM project_sections WHERE id = ?').get(s.id).deleted_at,
    ).not.toBeNull();
    expect(projects.list()[0].sectionId).toBeNull();
  });

  it('새 프로젝트는 맨 뒤에 붙는다(영구 삭제 뒤에도 순서가 겹치지 않음)', () => {
    const a = projects.create({ name: 'A' });
    projects.create({ name: 'B' });
    projects.remove(a.id);
    projects.create({ name: 'C' });
    expect(projects.list().map((p) => p.name)).toEqual(['B', 'C']);
  });
});
