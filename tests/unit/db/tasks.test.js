// 단계 3 검사: 일정 저장·수정·삭제(지운 표시)·되살리기·검색·걸러 보기·정렬.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createProjectRepository,
  createTagRepository,
} from '../../../src/main/db/repositories/categories.js';
import { createTaskRepository } from '../../../src/main/db/repositories/tasks.js';
import { makeClock, makeIds, makeTestDb } from '../helpers/db.js';

let db;
let repo;

beforeEach(async () => {
  ({ db } = await makeTestDb());
  repo = createTaskRepository(db, { now: makeClock(), newId: makeIds('task') });
});

/** 오류를 잡아 돌려준다. */
const catchErr = (fn) => {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error('오류가 나지 않았습니다.');
};

describe('create', () => {
  it('UUID 자리에 id와 시각을 채우고 기본값(대기·보통)을 쓴다', () => {
    const t = repo.create({ title: '  보고서 작성  ' });
    expect(t).toMatchObject({
      id: 'task-001',
      title: '보고서 작성',
      status: 'todo',
      priority: 2,
      startDate: null,
      dueDate: null,
      description: '',
      completedAt: null,
      deletedAt: null,
      tagIds: [],
    });
    expect(t.createdAt).toBe(t.updatedAt);
  });

  it('실제 앱에서는 UUID v4를 쓴다', () => {
    const real = createTaskRepository(db);
    expect(real.create({ title: 'x' }).id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('빈 제목·허용 밖 상태·우선순위·날짜 형식·모르는 칸을 거부한다', () => {
    expect(catchErr(() => repo.create({ title: '  ' })).fields).toHaveProperty('title');
    expect(catchErr(() => repo.create({ title: 'a', status: 'paused' })).fields).toHaveProperty(
      'status',
    );
    expect(catchErr(() => repo.create({ title: 'a', priority: 4 })).fields).toHaveProperty(
      'priority',
    );
    expect(
      catchErr(() => repo.create({ title: 'a', dueDate: '2026-02-30' })).fields,
    ).toHaveProperty('dueDate');
    expect(catchErr(() => repo.create({ title: 'a', hacked: 1 })).fields).toHaveProperty('hacked');
    expect(catchErr(() => repo.create(null)).code).toBe('VALIDATION');
    expect(db.prepare('SELECT count(*) AS n FROM tasks').get().n).toBe(0);
  });

  it('시작일이 마감일보다 늦으면 거부하고, 같은 날은 허용한다', () => {
    const err = catchErr(() =>
      repo.create({ title: 'a', startDate: '2026-12-02', dueDate: '2026-12-01' }),
    );
    expect(err.code).toBe('VALIDATION');
    expect(err.fields.dueDate).toMatch(/시작일이 마감일보다 늦습니다/);
    expect(
      repo.create({ title: 'b', startDate: '2026-12-01', dueDate: '2026-12-01' }).dueDate,
    ).toBe('2026-12-01');
  });

  it('설명의 줄바꿈을 그대로 저장하고 빈 설명은 비운다', () => {
    const t = repo.create({ title: 'a', description: '첫 줄\n둘째 줄' });
    expect(repo.get(t.id).description).toBe('첫 줄\n둘째 줄');
    const raw = db
      .prepare('SELECT description FROM tasks WHERE id = ?')
      .get(repo.create({ title: 'b', description: '' }).id);
    expect(raw.description).toBeNull();
  });

  it('완료로 만들면 완료 시각을 기록한다', () => {
    expect(repo.create({ title: 'a', status: 'done' }).completedAt).not.toBeNull();
  });
});

describe('update', () => {
  it('updated_at만 바뀌고 id·created_at은 그대로다', () => {
    const t = repo.create({ title: 'a' });
    const u = repo.update(t.id, { title: 'b', priority: 1 });
    expect(u).toMatchObject({ id: t.id, title: 'b', priority: 1, createdAt: t.createdAt });
    expect(u.updatedAt > t.updatedAt).toBe(true);
  });

  it('완료로 바꾸면 completed_at을 기록하고, 완료를 풀면 비운다', () => {
    const t = repo.create({ title: 'a' });
    const done = repo.update(t.id, { status: 'done' });
    expect(done.completedAt).not.toBeNull();
    expect(repo.update(t.id, { status: 'doing' }).completedAt).toBeNull();
  });

  it('기존 날짜와 합쳐서 시작일·마감일 순서를 검사한다', () => {
    const t = repo.create({ title: 'a', dueDate: '2026-12-01' });
    expect(catchErr(() => repo.update(t.id, { startDate: '2026-12-05' })).code).toBe('VALIDATION');
    expect(repo.get(t.id).startDate).toBeNull();
    expect(repo.update(t.id, { dueDate: null, startDate: '2026-12-05' }).startDate).toBe(
      '2026-12-05',
    );
  });

  it('모르는 칸과 없는 일정은 거부한다', () => {
    const t = repo.create({ title: 'a' });
    expect(catchErr(() => repo.update(t.id, { createdAt: 'x' })).code).toBe('VALIDATION');
    expect(catchErr(() => repo.update('nope', { title: 'b' })).code).toBe('NOT_FOUND');
  });
});

describe('remove / restore (휴지통)', () => {
  it('삭제는 행을 남기고 deleted_at만 채운다. 다른 일정은 그대로다', () => {
    const a = repo.create({ title: 'a', description: '내용' });
    const b = repo.create({ title: 'b' });
    repo.remove(a.id);
    const raw = db.prepare('SELECT * FROM tasks WHERE id = ?').get(a.id);
    expect(raw.title).toBe('a');
    expect(raw.description).toBe('내용');
    expect(raw.deleted_at).not.toBeNull();
    expect(repo.list({}).map((t) => t.id)).toEqual([b.id]);
    expect(catchErr(() => repo.get(a.id)).code).toBe('NOT_FOUND');
    expect(repo.listDeleted().map((t) => t.id)).toEqual([a.id]);
  });

  it('되살리면 deleted_at만 비고 나머지 칸은 지우기 전과 같다', () => {
    const a = repo.create({
      title: 'a',
      description: '설명\n둘째 줄',
      status: 'doing',
      priority: 1,
      startDate: '2026-11-20',
      dueDate: '2026-12-01',
    });
    repo.remove(a.id);
    const r = repo.restore(a.id);
    const { updatedAt: _u1, ...after } = r;
    const { updatedAt: _u2, ...before } = a;
    expect(after).toEqual(before);
    expect(repo.listDeleted()).toEqual([]);
  });

  it('살아 있는 일정 되살리기와 이미 지운 일정 삭제는 거부한다', () => {
    const a = repo.create({ title: 'a' });
    expect(catchErr(() => repo.restore(a.id)).code).toBe('VALIDATION');
    repo.remove(a.id);
    expect(catchErr(() => repo.remove(a.id)).code).toBe('NOT_FOUND');
  });

  it('휴지통은 지운 시각 최신순이다', () => {
    const ids = ['a', 'b', 'c'].map((title) => repo.create({ title }).id);
    ids.forEach((id) => repo.remove(id));
    expect(repo.listDeleted().map((t) => t.title)).toEqual(['c', 'b', 'a']);
  });
});

describe('list: 검색·걸러 보기·정렬', () => {
  beforeEach(() => {
    repo.create({ title: '주간 보고서', priority: 1, dueDate: '2026-12-03' });
    repo.create({ title: '월간 보고', priority: 3, dueDate: '2026-12-01' });
    repo.create({ title: '50% 달성 확인', priority: 2 });
    repo.create({ title: 'file_name 정리', status: 'doing', dueDate: '2026-12-02' });
    repo.create({ title: 'Weekly Report', status: 'done', dueDate: '2026-11-30' });
    const gone = repo.create({ title: '지운 보고' });
    repo.remove(gone.id);
  });

  const titles = (opts) => repo.list(opts).map((t) => t.title);

  it('완료 일정은 기본으로 빼고, "완료 포함"이나 상태=완료일 때 보인다', () => {
    expect(titles({})).not.toContain('Weekly Report');
    expect(titles({ includeDone: true })).toContain('Weekly Report');
    expect(titles({ status: 'done' })).toEqual(['Weekly Report']);
  });

  it('제목 부분 일치로 찾고 지운 일정은 빼다', () => {
    expect(titles({ query: '보고' }).sort()).toEqual(['월간 보고', '주간 보고서']);
  });

  it('%, _는 글자 그대로 찾는다', () => {
    expect(titles({ query: '50%' })).toEqual(['50% 달성 확인']);
    expect(titles({ query: '%' })).toEqual(['50% 달성 확인']);
    expect(titles({ query: 'e_n' })).toEqual(['file_name 정리']);
    expect(titles({ query: '_' })).toEqual(['file_name 정리']);
  });

  it('영문 대소문자를 구분하지 않는다', () => {
    expect(titles({ query: 'weekly', includeDone: true })).toEqual(['Weekly Report']);
  });

  it('검색과 걸러 보기를 함께 쓴다', () => {
    expect(titles({ query: '보고', priority: 1 })).toEqual(['주간 보고서']);
    expect(titles({ status: 'doing' })).toEqual(['file_name 정리']);
  });

  it('마감일 빠른 순은 마감 없는 일정을 맨 뒤에 둔다', () => {
    expect(titles({ sort: 'due-asc' })).toEqual([
      '월간 보고',
      'file_name 정리',
      '주간 보고서',
      '50% 달성 확인',
    ]);
    expect(titles({ sort: 'due-desc' })[3]).toBe('50% 달성 확인');
  });

  it('우선순위·최근 만든 순·제목순으로 정렬한다', () => {
    expect(titles({ sort: 'priority-asc' })[0]).toBe('주간 보고서');
    expect(titles({ sort: 'created-desc' })[0]).toBe('file_name 정리');
    expect(titles({ sort: 'title-asc' })).toEqual([
      '50% 달성 확인',
      'file_name 정리',
      '월간 보고',
      '주간 보고서',
    ]);
  });

  it('모르는 조건은 거부한다', () => {
    expect(catchErr(() => repo.list({ sort: 'random' })).code).toBe('VALIDATION');
    expect(catchErr(() => repo.list({ hacked: 1 })).code).toBe('VALIDATION');
  });
});

describe('counts', () => {
  it('열린 일정·밀린 일정·휴지통 건수를 센다', () => {
    repo.create({ title: 'a', dueDate: '2026-11-27' });
    repo.create({ title: 'b', dueDate: '2026-11-28' });
    repo.create({ title: 'c', status: 'done', dueDate: '2026-11-01' });
    repo.remove(repo.create({ title: 'd', dueDate: '2026-11-01' }).id);
    expect(repo.counts('2026-11-28')).toMatchObject({ open: 2, overdue: 1, trash: 1 });
  });
});

describe('검토 수정 1-1·4: 오늘 완료한 일정 유지, 프로젝트 이름', () => {
  it('오늘 날짜를 주면 오늘 완료한 일정은 "완료 포함" 없이도 남고, 어제 완료한 일정은 빠진다', async () => {
    const { db } = await makeTestDb();
    // 완료 시각을 정하려고 시계를 직접 바꾼다.
    let iso = new Date(2026, 10, 27, 18, 0).toISOString();
    const repo = createTaskRepository(db, { now: () => iso });
    const old = repo.create({ title: '어제 끝낸 일' });
    repo.update(old.id, { status: 'done' });
    iso = new Date(2026, 10, 28, 0, 30).toISOString();
    const fresh = repo.create({ title: '오늘 끝낸 일' });
    repo.update(fresh.id, { status: 'done' });
    repo.create({ title: '아직 할 일' });

    const titles = (opts) =>
      repo
        .list(opts)
        .map((t) => t.title)
        .sort();
    expect(titles({ today: '2026-11-28' })).toEqual(['아직 할 일', '오늘 끝낸 일']);
    expect(titles({})).toEqual(['아직 할 일']);
    expect(titles({ today: '2026-11-28', includeDone: true })).toHaveLength(3);
    // 체크를 풀면 다시 열린 일정
    repo.update(fresh.id, { status: 'todo' });
    expect(repo.get(fresh.id).completedAt).toBeNull();
  });

  it('오늘 화면은 오늘 완료한 일정을 오늘 할 일 끝에 두고, 건수는 열린 일정만 센다', async () => {
    const { db } = await makeTestDb();
    let iso = new Date(2026, 10, 28, 9, 0).toISOString();
    const repo = createTaskRepository(db, { now: () => iso });
    repo.create({ title: '오늘 마감', dueDate: '2026-11-28' });
    const done = repo.create({ title: '방금 끝낸 밀린 일', dueDate: '2026-11-20' });
    iso = new Date(2026, 10, 28, 10, 0).toISOString();
    repo.update(done.id, { status: 'done' });

    const [overdue, today] = repo.today('2026-11-28');
    expect(overdue.items).toEqual([]);
    expect(today.items.map((i) => i.title)).toEqual(['오늘 마감', '방금 끝낸 밀린 일']);
    expect(today.openCount).toBe(1);
    expect(repo.today('2026-11-29')[1].items.map((i) => i.title)).not.toContain(
      '방금 끝낸 밀린 일',
    );
  });

  it('일정에 프로젝트 이름과 색을 싣고, 프로젝트가 없으면 비운다', async () => {
    const { db } = await makeTestDb();
    const projects = createProjectRepository(db);
    const repo = createTaskRepository(db);
    const p = projects.create({ name: '연말 결산' });
    repo.create({ title: '분류된 일', projectId: p.id });
    repo.create({ title: '분류 없는 일' });
    const byTitle = Object.fromEntries(repo.list({}).map((t) => [t.title, t]));
    expect(byTitle['분류된 일']).toMatchObject({ projectName: '연말 결산', projectColor: p.color });
    expect(byTitle['분류 없는 일']).toMatchObject({ projectName: null, projectColor: null });
  });
});

describe('검토 수정 6: 휴지통 영구 삭제', () => {
  it('고른 휴지통 일정과 태그 연결만 지운다', async () => {
    const { db: d } = await makeTestDb();
    const r = createTaskRepository(d);
    const tags = createTagRepository(d);
    const g = tags.create({ name: '긴급' });
    const a = r.create({ title: '지울 1', tagIds: [g.id] });
    const b = r.create({ title: '지울 2' });
    const c = r.create({ title: '휴지통에 남길 것' });
    const live = r.create({ title: '살아 있는 일정', tagIds: [g.id] });
    for (const t of [a, b, c]) r.remove(t.id);

    expect(r.purge([a.id, b.id, a.id])).toEqual({ purged: 2 });
    expect(r.listDeleted().map((t) => t.title)).toEqual(['휴지통에 남길 것']);
    expect(d.prepare('SELECT count(*) AS n FROM task_tags WHERE task_id = ?').get(a.id).n).toBe(0);
    expect(r.get(live.id).tagIds).toEqual([g.id]);
  });

  it('살아 있는 일정이나 없는 id가 섞이면 아무것도 지우지 않는다', async () => {
    const { db: d } = await makeTestDb();
    const r = createTaskRepository(d);
    const a = r.create({ title: '휴지통 일정' });
    r.remove(a.id);
    const live = r.create({ title: '살아 있는 일정' });
    for (const bad of [[a.id, live.id], [a.id, 'missing'], [], 'x', null]) {
      expect(() => r.purge(bad)).toThrow();
    }
    expect(r.listDeleted()).toHaveLength(1);
    expect(r.get(live.id).title).toBe('살아 있는 일정');
  });
});

describe('검토 수정 3: 일정 캘린더', () => {
  it('마감은 그날 마감인 미완료, 완료는 마감일에 센다(실제로 끝낸 날과 상관없음)', async () => {
    const { db: d } = await makeTestDb();
    let iso = new Date(2026, 10, 20, 9, 0).toISOString();
    const r = createTaskRepository(d, { now: () => iso });
    r.create({ title: '28일 마감 1', dueDate: '2026-11-28' });
    r.create({ title: '28일 마감 2', dueDate: '2026-11-28' });
    const doneDue = r.create({ title: '28일 마감인데 끝냄', dueDate: '2026-11-28' });
    const gone = r.create({ title: '지운 일정', dueDate: '2026-11-28' });
    r.remove(gone.id);
    r.create({ title: '범위 밖', dueDate: '2027-01-15' });
    // 마감일 없이 끝낸 일정은 완료한 날(로컬)에 센다. 로컬 날짜 경계: 27일 23:59와 28일 00:01
    iso = new Date(2026, 10, 27, 23, 59).toISOString();
    r.update(doneDue.id, { status: 'done' });
    const lateNight = r.create({ title: '마감 없이 27일 밤 끝냄' });
    r.update(lateNight.id, { status: 'done' });
    const late = r.create({ title: '자정 넘어 끝냄' });
    iso = new Date(2026, 10, 28, 0, 1).toISOString();
    r.update(late.id, { status: 'done' });

    const cal = r.calendar('2026-11-01', '2026-12-12');
    expect(cal['2026-11-28']).toEqual({ planned: 0, due: 2, done: 2 });
    expect(cal['2026-11-27']).toEqual({ planned: 0, due: 0, done: 1 });
    expect(cal['2027-01-15']).toBeUndefined();

    const day = r.day('2026-11-28');
    expect(day.due.map((t) => t.title)).toEqual(['28일 마감 1', '28일 마감 2']);
    expect(day.done.map((t) => t.title)).toEqual(['28일 마감인데 끝냄', '자정 넘어 끝냄']);
    expect(r.day('2026-11-27').done.map((t) => t.title)).toEqual(['마감 없이 27일 밤 끝냄']);
  });

  it('예정은 시작일이 그날인 미완료, 같은 날 마감이면 마감에만. 완료하면 예정·마감에서 빠지고 마감일에 완료로 센다', async () => {
    const { db: d } = await makeTestDb();
    let iso = new Date(2026, 10, 20, 9, 0).toISOString();
    const r = createTaskRepository(d, { now: () => iso });
    r.create({ title: '28일 시작', startDate: '2026-11-28', dueDate: '2026-12-02', priority: 2 });
    r.create({ title: '28일 시작 마감 없음', startDate: '2026-11-28', priority: 3 });
    r.create({ title: '하루짜리', startDate: '2026-11-28', dueDate: '2026-11-28', priority: 1 });
    // 사용자 예: 1일 시작 ~ 5일 마감을 완료하면 1일 예정·5일 마감에서 빠지고 5일 완료
    const example = r.create({
      title: '1일~5일 일정',
      startDate: '2026-12-01',
      dueDate: '2026-12-05',
      priority: 1,
    });
    const gone = r.create({ title: '지운 일정', startDate: '2026-11-28' });
    r.remove(gone.id);
    // 시간 일정은 예정·마감·완료에 세지 않는다
    r.create({ title: '회의', startAt: '2026-11-28T10:00', endAt: '2026-11-28T11:00' });

    expect(r.calendar('2026-12-01', '2026-12-05')).toEqual({
      '2026-12-01': { planned: 1, due: 0, done: 0 },
      '2026-12-02': { planned: 0, due: 1, done: 0 },
      '2026-12-05': { planned: 0, due: 1, done: 0 },
    });
    iso = new Date(2026, 11, 3, 15, 0).toISOString();
    r.update(example.id, { status: 'done' });
    expect(r.calendar('2026-12-01', '2026-12-05')).toEqual({
      '2026-12-02': { planned: 0, due: 1, done: 0 },
      '2026-12-05': { planned: 0, due: 0, done: 1 },
    });
    expect(r.day('2026-12-01').planned).toEqual([]);
    expect(r.day('2026-12-03').done).toEqual([]);
    expect(r.day('2026-12-05').done.map((t) => t.title)).toEqual(['1일~5일 일정']);

    const cal = r.calendar('2026-11-01', '2026-11-30');
    expect(cal['2026-11-28']).toEqual({ planned: 2, due: 1, done: 0 });
    const day = r.day('2026-11-28');
    expect(day.planned.map((t) => t.title)).toEqual(['28일 시작', '28일 시작 마감 없음']);
    expect(day.due.map((t) => t.title)).toEqual(['하루짜리']);
  });
});
