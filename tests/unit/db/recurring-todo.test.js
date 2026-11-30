// D15 7단계 검사: 반복 할 일 일정(D5) — 완료하면 다음 회차, 완료한 날 이후 첫 회차 하나(Q4), 완료 풀기.
// 가짜 시계는 2026-11-28이다. 마감을 그 뒤(12월)로 두어 PC 시간대와 상관없이 같은 결과가 나오게 한다.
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

const live = () =>
  repo
    .list({ includeDone: true })
    .map((t) => [t.title, t.status, t.dueDate, t.rrule])
    .sort((a, b) => (a[2] < b[2] ? -1 : 1));

describe('반복 할 일 완료 → 다음 회차', () => {
  it('완료한 행은 지난 회차로 남고(규칙 뗌), 같은 내용의 다음 회차가 생긴다', () => {
    const projects = createProjectRepository(db, { now: makeClock(), newId: makeIds('p') });
    const tags = createTagRepository(db, { now: makeClock(), newId: makeIds('g') });
    const p = projects.create({ name: '운영' });
    const g = tags.create({ name: '보고' });
    const head = repo.create({
      title: '주간 보고',
      description: '양식 첨부',
      priority: 1,
      dueDate: '2026-12-04',
      projectId: p.id,
      tagIds: [g.id],
      rrule: 'FREQ=WEEKLY;BYDAY=FR',
    });
    const done = repo.update(head.id, { status: 'done' });
    expect(done).toMatchObject({ status: 'done', rrule: null, seriesId: head.id });
    expect(done.nextOccurrence.dueDate).toBe('2026-12-11');
    const next = repo.get(done.nextOccurrence.id);
    expect(next).toMatchObject({
      title: '주간 보고',
      description: '양식 첨부',
      priority: 1,
      status: 'todo',
      dueDate: '2026-12-11',
      projectId: p.id,
      tagIds: [g.id],
      rrule: 'FREQ=WEEKLY;BYDAY=FR',
      seriesId: head.id,
    });
  });

  it('시작일이 있으면 마감과의 간격을 그대로 옮긴다', () => {
    const head = repo.create({
      title: '월말 정산',
      startDate: '2026-12-28',
      dueDate: '2026-12-31',
      rrule: 'FREQ=MONTHLY;BYMONTHDAY=-1',
    });
    const done = repo.update(head.id, { status: 'done' });
    expect(repo.get(done.nextOccurrence.id)).toMatchObject({
      startDate: '2027-01-28',
      dueDate: '2027-01-31',
    });
  });

  it('밀린 회차가 여럿이어도 완료한 날 이후 첫 회차 하나만 만든다(Q4)', () => {
    const head = repo.create({
      title: '점검',
      dueDate: '2026-10-02',
      rrule: 'FREQ=WEEKLY;BYDAY=FR',
    });
    const done = repo.update(head.id, { status: 'done' });
    // 가짜 시계 2026-11-28(토) 기준 → 12월 4일(금). 그 사이 회차는 만들지 않는다
    expect(['2026-11-27', '2026-12-04']).toContain(done.nextOccurrence.dueDate);
    expect(repo.list({ includeDone: true })).toHaveLength(2);
  });

  it('회차 수(COUNT)는 첫 마감부터 세고, 다 쓰면 더 만들지 않는다', () => {
    const head = repo.create({
      title: '교육 3회',
      dueDate: '2026-12-04',
      rrule: 'FREQ=WEEKLY;BYDAY=FR;COUNT=2',
    });
    const first = repo.update(head.id, { status: 'done' });
    expect(first.nextOccurrence.dueDate).toBe('2026-12-11');
    const second = repo.update(first.nextOccurrence.id, { status: 'done' });
    expect(second.nextOccurrence).toBeUndefined();
    expect(live()).toEqual([
      ['교육 3회', 'done', '2026-12-04', null],
      ['교육 3회', 'done', '2026-12-11', null],
    ]);
  });

  it('반복 없는 할 일·이미 완료한 일정은 다음 회차를 만들지 않는다', () => {
    const plain = repo.create({ title: '한 번', dueDate: '2026-12-04' });
    expect(repo.update(plain.id, { status: 'done' }).nextOccurrence).toBeUndefined();
    const head = repo.create({ title: '반복', dueDate: '2026-12-04', rrule: 'FREQ=DAILY' });
    const done = repo.update(head.id, { status: 'done' });
    // 완료 상태에서 다시 완료로 저장해도 더 만들지 않는다
    expect(
      repo.update(head.id, { status: 'done', title: '반복(이름)' }).nextOccurrence,
    ).toBeUndefined();
    expect(repo.list({ includeDone: true }).filter((t) => t.title.startsWith('반복'))).toHaveLength(
      2,
    );
    expect(done.nextOccurrence).toBeTruthy();
  });
});

describe('완료 풀기', () => {
  it('다음 회차를 손대지 않았으면 거두고, 규칙을 이 행으로 되돌린다', () => {
    const head = repo.create({
      title: '주간 보고',
      dueDate: '2026-12-04',
      rrule: 'FREQ=WEEKLY;BYDAY=FR',
    });
    const done = repo.update(head.id, { status: 'done' });
    const back = repo.update(head.id, { status: 'todo' });
    expect(back).toMatchObject({ status: 'todo', rrule: 'FREQ=WEEKLY;BYDAY=FR' });
    expect(live()).toEqual([['주간 보고', 'todo', '2026-12-04', 'FREQ=WEEKLY;BYDAY=FR']]);
    // 거둔 행은 지운 표시만(휴지통)
    expect(repo.listDeleted().map((t) => t.id)).toEqual([done.nextOccurrence.id]);
    // 다시 완료하면 다시 다음 회차가 생긴다
    expect(repo.update(head.id, { status: 'done' }).nextOccurrence.dueDate).toBe('2026-12-11');
  });

  it('다음 회차를 고쳤으면 그대로 두고, 이 행만 대기로 돌린다(겹쳐 만들지 않는다)', () => {
    const head = repo.create({
      title: '주간 보고',
      dueDate: '2026-12-04',
      rrule: 'FREQ=WEEKLY;BYDAY=FR',
    });
    const done = repo.update(head.id, { status: 'done' });
    repo.update(done.nextOccurrence.id, { title: '주간 보고(양식 변경)' });
    const back = repo.update(head.id, { status: 'todo' });
    expect(back).toMatchObject({ status: 'todo', rrule: null });
    expect(live()).toEqual([
      ['주간 보고', 'todo', '2026-12-04', null],
      ['주간 보고(양식 변경)', 'todo', '2026-12-11', 'FREQ=WEEKLY;BYDAY=FR'],
    ]);
  });
});
