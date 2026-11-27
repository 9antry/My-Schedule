// 단계 4 검사: 프로젝트·태그 저장·삭제, 업무 연결, 걸러 보기.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createProjectRepository,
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

describe('업무 연결', () => {
  it('업무에 프로젝트와 태그를 붙인다', () => {
    const p = projects.create({ name: '주간 보고' });
    const g1 = tags.create({ name: '회의' });
    const g2 = tags.create({ name: '긴급' });
    const t = tasks.create({ title: '안건 정리', projectId: p.id, tagIds: [g1.id, g2.id] });
    expect(t).toMatchObject({ projectId: p.id, projectName: '주간 보고' });
    expect(t.tagIds.sort()).toEqual([g1.id, g2.id].sort());
  });

  it('없는·지운 프로젝트와 태그는 거부하고 업무를 만들지 않는다', () => {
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

  it('프로젝트를 지워도 업무는 남고 "프로젝트 없음"(이름 없음)으로 보인다', () => {
    const p = projects.create({ name: '사내 교육' });
    const t = tasks.create({ title: '자료 검토', projectId: p.id });
    projects.remove(p.id);
    const after = tasks.get(t.id);
    expect(after.projectId).toBe(p.id);
    expect(after.projectName).toBeNull();
    expect(tasks.list({}).map((x) => x.id)).toEqual([t.id]);
    // 지운 프로젝트가 그대로 붙어 있는 업무도 다른 칸을 고칠 수 있다
    expect(tasks.update(t.id, { title: '자료 검토 완료' }).title).toBe('자료 검토 완료');
    // "프로젝트 없음"으로 저장하면 연결이 풀린다
    expect(tasks.update(t.id, { projectId: null }).projectId).toBeNull();
  });

  it('태그를 지우면 같은 트랜잭션에서 업무 연결도 지운 표시한다', () => {
    const g = tags.create({ name: '긴급' });
    const keep = tags.create({ name: '회의' });
    const t = tasks.create({ title: 'a', tagIds: [g.id, keep.id] });
    tags.remove(g.id);
    expect(tasks.get(t.id).tagIds).toEqual([keep.id]);
    const raw = db.prepare('SELECT tag_id, deleted_at FROM task_tags WHERE task_id = ?').all(t.id);
    expect(raw.find((r) => r.tag_id === g.id).deleted_at).not.toBeNull();
    expect(raw.find((r) => r.tag_id === keep.id).deleted_at).toBeNull();
  });

  it('업무를 지웠다 되살려도 태그 연결이 그대로다', () => {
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

  it('메뉴 건수: 프로젝트·태그별 열린 업무 수(완료·삭제·뗀 연결 제외)', () => {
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
