// D15 2단계 검사: 시간 일정 저장·검사, 회차 펼치기, 이번만·이후 모두 고치기, 회차 지우기, 휴지통.
// 계획: docs/plans/9antry/2026-11-30-calendar-events.md 5.3·5.4·7절
import { beforeEach, describe, expect, it } from 'vitest';
import { createTagRepository } from '../../../src/main/db/repositories/categories.js';
import { createTaskRepository } from '../../../src/main/db/repositories/tasks.js';
import { makeClock, makeIds, makeTestDb } from '../helpers/db.js';

let db;
let repo;

beforeEach(async () => {
  ({ db } = await makeTestDb());
  repo = createTaskRepository(db, { now: makeClock(), newId: makeIds('task') });
});

const catchErr = (fn) => {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error('오류가 나지 않았습니다.');
};

/** 매주 월·수 10:00~11:00 회의(2026-11-30 월요일 시작) */
const weekly = (extra = {}) =>
  repo.create({
    title: '주간 회의',
    startAt: '2026-11-30T10:00',
    endAt: '2026-11-30T11:00',
    location: '3층 회의실',
    rrule: 'FREQ=WEEKLY;BYDAY=MO,WE',
    ...extra,
  });

/** 범위 안 회차를 "원본id@시작" 목록으로 */
const occ = (from, to) => repo.occurrences(from, to).map((o) => `${o.taskId}@${o.startAt}`);

describe('시간 일정 저장', () => {
  it('시작·종료 시각, 종일, 장소를 저장하고 할 일 날짜는 비어 있다', () => {
    const t = repo.create({
      title: '외근',
      startAt: '2026-12-01T13:00',
      endAt: '2026-12-01T17:30',
      location: '  본사  ',
    });
    expect(t).toMatchObject({
      startAt: '2026-12-01T13:00',
      endAt: '2026-12-01T17:30',
      allDay: false,
      location: '본사',
      startDate: null,
      dueDate: null,
      status: 'todo',
      rrule: null,
      seriesId: null,
    });
    const allDay = repo.create({
      title: '워크숍',
      startAt: '2026-12-03',
      endAt: '2026-12-04',
      allDay: true,
    });
    expect(allDay).toMatchObject({ allDay: true, startAt: '2026-12-03', endAt: '2026-12-04' });
  });

  it('모양이 맞지 않으면 거부한다', () => {
    const bad = (input) => catchErr(() => repo.create({ title: 'x', ...input })).fields;
    expect(bad({ startAt: '2026-12-01T10:00', endAt: '2026-12-01T09:00' })).toHaveProperty('endAt');
    expect(bad({ startAt: '2026-12-01T10:00', dueDate: '2026-12-01' })).toHaveProperty('startAt');
    expect(bad({ startAt: '2026-12-01T10:00', status: 'done' })).toHaveProperty('status');
    expect(bad({ startAt: '2026-12-01', allDay: false })).toHaveProperty('startAt');
    expect(bad({ startAt: '2026-12-01T10:00', allDay: true })).toHaveProperty('startAt');
    expect(bad({ endAt: '2026-12-01T10:00' })).toHaveProperty('endAt');
    expect(bad({ location: '회의실' })).toHaveProperty('location');
    expect(bad({ allDay: true })).toHaveProperty('allDay');
    expect(bad({ startAt: '2026-12-01 10:00' })).toHaveProperty('startAt');
    expect(bad({ startAt: '2026-12-01T10:00', allDay: 'yes' })).toHaveProperty('allDay');
    expect(bad({ startAt: '2026-12-01T10:00', rrule: 'FREQ=HOURLY' })).toHaveProperty('rrule');
    expect(bad({ rrule: 'FREQ=DAILY' })).toHaveProperty('rrule');
    expect(bad({ startAt: '2026-12-01T10:00', location: 'a'.repeat(201) })).toHaveProperty(
      'location',
    );
  });

  it('고칠 때도 기존 값과 합쳐 검사한다(할 일 ↔ 시간 일정 바꾸기)', () => {
    const todo = repo.create({ title: '보고서', dueDate: '2026-12-01' });
    expect(
      catchErr(() => repo.update(todo.id, { startAt: '2026-12-01T10:00' })).fields,
    ).toHaveProperty('startAt');
    const changed = repo.update(todo.id, { dueDate: null, startAt: '2026-12-01T10:00' });
    expect(changed).toMatchObject({ startAt: '2026-12-01T10:00', dueDate: null });
    const back = repo.update(todo.id, { startAt: null, dueDate: '2026-12-02' });
    expect(back).toMatchObject({ startAt: null, dueDate: '2026-12-02' });
  });

  it('반복 원본은 자기 id를 묶음 id로 쓴다. 반복 할 일 일정은 마감일이 있어야 한다', () => {
    const m = weekly();
    expect(m.seriesId).toBe(m.id);
    const todo = repo.create({ title: '주간 보고', dueDate: '2026-12-04', rrule: 'FREQ=WEEKLY' });
    expect(todo).toMatchObject({ rrule: 'FREQ=WEEKLY', seriesId: todo.id });
  });

  it('시간 일정도 목록·건수에 들어가고, 오늘 화면 칸에는 들어가지 않는다(Q1)', () => {
    const e = repo.create({ title: '회의', startAt: '2026-11-30T10:00' });
    expect(repo.list({}).map((t) => t.id)).toContain(e.id);
    expect(repo.counts('2026-11-30').open).toBe(1);
    const sections = repo.today('2026-11-30');
    expect(sections.flatMap((s) => s.items)).toEqual([]);
  });
});

describe('회차 펼치기(occurrences)', () => {
  it('반복 없는 일정은 범위와 겹칠 때, 반복 원본은 회차마다 나온다', () => {
    const one = repo.create({
      title: '야간 점검',
      startAt: '2026-12-01T22:00',
      endAt: '2026-12-02T02:00',
    });
    const m = weekly();
    expect(occ('2026-12-02', '2026-12-02')).toEqual([
      `${one.id}@2026-12-01T22:00`,
      `${m.id}@2026-12-02T10:00`,
    ]);
    expect(occ('2026-11-29', '2026-12-05')).toEqual([
      `${m.id}@2026-11-30T10:00`,
      `${one.id}@2026-12-01T22:00`,
      `${m.id}@2026-12-02T10:00`,
    ]);
    expect(occ('2026-11-01', '2026-11-29')).toEqual([]);
  });

  it('회차에 원본의 제목·장소·태그가 실리고 원래 회차가 표시된다', async () => {
    const tags = createTagRepository(db, { now: makeClock(), newId: makeIds('tag') });
    const tag = tags.create({ name: '회의' });
    const m = weekly({ tagIds: [tag.id] });
    const [first] = repo.occurrences('2026-12-02', '2026-12-02');
    expect(first).toMatchObject({
      id: m.id,
      taskId: m.id,
      recurrenceId: '2026-12-02T10:00',
      startAt: '2026-12-02T10:00',
      endAt: '2026-12-02T11:00',
      title: '주간 회의',
      location: '3층 회의실',
      tagIds: [tag.id],
      overridden: false,
      rrule: 'FREQ=WEEKLY;BYDAY=MO,WE',
    });
  });

  it('지운 일정은 나오지 않는다', () => {
    const m = weekly();
    repo.remove(m.id);
    expect(occ('2026-11-29', '2026-12-05')).toEqual([]);
  });
});

describe('이번만 바꾸기', () => {
  it('그 회차만 바뀌고 나머지 회차는 그대로다. 바꾼 회차는 목록·건수에 따로 나오지 않는다', () => {
    const m = weekly();
    const { taskId } = repo.editOccurrence(m.id, '2026-12-02T10:00', 'this', {
      startAt: '2026-12-02T15:00',
      endAt: '2026-12-02T16:00',
      location: '2층',
    });
    expect(taskId).not.toBe(m.id);
    const list = repo.occurrences('2026-11-29', '2026-12-09');
    expect(list.map((o) => [o.startAt, o.location, o.overridden])).toEqual([
      ['2026-11-30T10:00', '3층 회의실', false],
      ['2026-12-02T15:00', '2층', true],
      ['2026-12-07T10:00', '3층 회의실', false],
      ['2026-12-09T10:00', '3층 회의실', false],
    ]);
    expect(list[1]).toMatchObject({ taskId: m.id, recurrenceId: '2026-12-02T10:00', id: taskId });
    expect(repo.list({}).map((t) => t.id)).toEqual([m.id]);
    expect(repo.counts('2026-11-30').open).toBe(1);

    // 같은 회차를 다시 고치면 바꾼 회차 행 하나만 고친다
    const again = repo.editOccurrence(m.id, '2026-12-02T10:00', 'this', {
      title: '회의(장소 변경)',
    });
    expect(again.taskId).toBe(taskId);
    expect(
      db.prepare('SELECT count(*) AS n FROM tasks WHERE recurrence_parent_id = ?').get(m.id).n,
    ).toBe(1);
  });

  it('규칙에 없는 회차·반복 아닌 일정·잘못된 범위·반복 바꾸기는 거부한다', () => {
    const m = weekly();
    const single = repo.create({ title: '단발', startAt: '2026-12-01T10:00' });
    expect(
      catchErr(() => repo.editOccurrence(m.id, '2026-12-01T10:00', 'this', {})).fields,
    ).toHaveProperty('recurrenceId');
    expect(
      catchErr(() => repo.editOccurrence(single.id, '2026-12-01T10:00', 'this', {})).fields,
    ).toHaveProperty('id');
    expect(
      catchErr(() => repo.editOccurrence(m.id, '2026-12-02T10:00', 'some', {})).fields,
    ).toHaveProperty('scope');
    expect(catchErr(() => repo.editOccurrence(m.id, 'x', 'this', {})).fields).toHaveProperty(
      'recurrenceId',
    );
    expect(
      catchErr(() => repo.editOccurrence(m.id, '2026-12-02T10:00', 'this', { rrule: 'FREQ=DAILY' }))
        .fields,
    ).toHaveProperty('rrule');
    expect(
      catchErr(() =>
        repo.editOccurrence(m.id, '2026-12-02T10:00', 'this', { endAt: '2026-12-02T09:00' }),
      ).fields,
    ).toHaveProperty('endAt');
  });
});

describe('이후 모두 바꾸기', () => {
  it('원본은 앞 회차에서 끝나고 새 원본(같은 묶음)이 고른 회차부터 이어진다', () => {
    const m = weekly();
    const { taskId } = repo.editOccurrence(m.id, '2026-12-07T10:00', 'following', {
      startAt: '2026-12-07T14:00',
      endAt: '2026-12-07T15:00',
    });
    expect(taskId).not.toBe(m.id);
    expect(repo.get(m.id)).toMatchObject({
      rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261202T100000',
      seriesId: m.id,
    });
    expect(repo.get(taskId)).toMatchObject({
      seriesId: m.id,
      rrule: 'FREQ=WEEKLY;BYDAY=MO,WE',
      location: '3층 회의실',
    });
    expect(repo.occurrences('2026-11-29', '2026-12-12').map((o) => o.startAt)).toEqual([
      '2026-11-30T10:00',
      '2026-12-02T10:00',
      '2026-12-07T14:00',
      '2026-12-09T14:00',
    ]);
    // 목록에는 원본 두 줄(같은 묶음)
    expect(
      repo
        .list({})
        .map((t) => t.id)
        .sort(),
    ).toEqual([m.id, taskId].sort());
  });

  it('첫 회차를 고르면 원본 전체를 바꾼다(all과 같다)', () => {
    const m = weekly();
    const r = repo.editOccurrence(m.id, '2026-11-30T10:00', 'following', { title: '전체 이름' });
    expect(r.taskId).toBe(m.id);
    expect(repo.list({}).map((t) => t.title)).toEqual(['전체 이름']);
  });

  it('all: 원본을 고치고, 시각이 바뀌면 바꾼 회차·뺀 회차를 지운다', () => {
    const m = weekly();
    repo.editOccurrence(m.id, '2026-12-02T10:00', 'this', { title: '바꾼 회차' });
    repo.removeOccurrence(m.id, '2026-12-07T10:00', 'this');
    repo.editOccurrence(m.id, '2026-12-07T10:00', 'all', { title: '새 이름' });
    // 시각이 그대로면 바꾼 회차·뺀 회차가 남는다
    expect(occ('2026-12-01', '2026-12-08')).toEqual([`${m.id}@2026-12-02T10:00`]);
    expect(repo.occurrences('2026-12-02', '2026-12-02')[0].title).toBe('바꾼 회차');
    repo.editOccurrence(m.id, '2026-12-07T10:00', 'all', {
      startAt: '2026-11-30T09:00',
      endAt: '2026-11-30T10:00',
    });
    expect(repo.occurrences('2026-12-01', '2026-12-08').map((o) => [o.startAt, o.title])).toEqual([
      ['2026-12-02T09:00', '새 이름'],
      ['2026-12-07T09:00', '새 이름'],
    ]);
  });
});

describe('회차 지우기', () => {
  it('이번만: 그 회차만 빠지고, 원본은 휴지통에 가지 않는다', () => {
    const m = weekly();
    repo.removeOccurrence(m.id, '2026-12-02T10:00', 'this');
    expect(occ('2026-11-29', '2026-12-05')).toEqual([`${m.id}@2026-11-30T10:00`]);
    expect(repo.listDeleted()).toEqual([]);
    // 같은 회차를 또 지워도 뺀 회차는 하나
    repo.removeOccurrence(m.id, '2026-12-02T10:00', 'this');
    expect(db.prepare('SELECT count(*) AS n FROM task_recurrence_exceptions').get().n).toBe(1);
  });

  it('이후 모두: 고른 회차부터 빠진다', () => {
    const m = weekly();
    repo.removeOccurrence(m.id, '2026-12-07T10:00', 'following');
    expect(occ('2026-11-29', '2026-12-31')).toEqual([
      `${m.id}@2026-11-30T10:00`,
      `${m.id}@2026-12-02T10:00`,
    ]);
  });

  it('모두 / 첫 회차부터 이후 모두: 원본째 휴지통으로 가고, 되살리면 바꾼 회차도 같이 돌아온다', () => {
    const m = weekly();
    repo.editOccurrence(m.id, '2026-12-02T10:00', 'this', { title: '바꾼 회차' });
    repo.removeOccurrence(m.id, '2026-11-30T10:00', 'following');
    expect(repo.listDeleted().map((t) => t.id)).toEqual([m.id]);
    expect(repo.counts('2026-11-30').trash).toBe(1);
    expect(occ('2026-11-29', '2026-12-05')).toEqual([]);
    repo.restore(m.id);
    expect(repo.occurrences('2026-12-02', '2026-12-02')[0].title).toBe('바꾼 회차');

    repo.removeOccurrence(m.id, '2026-12-02T10:00', 'all');
    expect(repo.listDeleted().map((t) => t.id)).toEqual([m.id]);
  });

  it('바꾼 회차를 바로 지우거나 되살릴 수 없다(회차 지우기로만)', () => {
    const m = weekly();
    const { taskId } = repo.editOccurrence(m.id, '2026-12-02T10:00', 'this', { title: 'x' });
    expect(catchErr(() => repo.remove(taskId)).fields).toHaveProperty('id');
    repo.removeOccurrence(m.id, '2026-12-02T10:00', 'this');
    expect(catchErr(() => repo.restore(taskId)).fields).toHaveProperty('id');
  });
});

describe('휴지통 영구 삭제', () => {
  it('원본을 지우면 바꾼 회차·뺀 회차·태그 연결까지 모두 지운다', () => {
    const tags = createTagRepository(db, { now: makeClock(), newId: makeIds('tag') });
    const tag = tags.create({ name: '회의' });
    const m = weekly({ tagIds: [tag.id] });
    const keep = repo.create({ title: '남을 일정', startAt: '2026-12-01T10:00' });
    repo.editOccurrence(m.id, '2026-12-02T10:00', 'this', { title: '바꾼 회차' });
    repo.removeOccurrence(m.id, '2026-12-07T10:00', 'this');
    repo.remove(m.id);
    expect(repo.purge([m.id])).toEqual({ purged: 1 });
    expect(db.prepare('SELECT id FROM tasks').all()).toEqual([{ id: keep.id }]);
    expect(db.prepare('SELECT count(*) AS n FROM task_recurrence_exceptions').get().n).toBe(0);
    expect(db.prepare('SELECT count(*) AS n FROM task_tags').get().n).toBe(0);
  });
});

describe('5단계: 지난 시간 일정 숨김(Q10)·오늘 건수(Q8)·날짜 정렬', () => {
  it('오늘 날짜를 주면 끝난 시간 일정은 목록에서 빠지고, includePast면 보인다', () => {
    const past = repo.create({
      title: '지난 회의',
      startAt: '2026-11-27T10:00',
      endAt: '2026-11-27T11:00',
    });
    const todayEv = repo.create({
      title: '오늘 회의',
      startAt: '2026-11-30T08:00',
      endAt: '2026-11-30T09:00',
    });
    const m = weekly();
    const todo = repo.create({ title: '할 일', dueDate: '2026-11-01' });
    const ids = (o) =>
      repo
        .list(o)
        .map((t) => t.id)
        .sort();
    expect(ids({ today: '2026-11-30' })).toEqual([todayEv.id, m.id, todo.id].sort());
    expect(ids({ today: '2026-11-30', includePast: true })).toEqual(
      [past.id, todayEv.id, m.id, todo.id].sort(),
    );
    // 오늘을 주지 않으면 가리지 않는다(예전 호출 그대로)
    expect(ids({})).toHaveLength(4);
  });

  it('건수: 끝난 시간 일정은 열린 일정·프로젝트·태그 건수에서 빠지고, 오늘 시간 일정 회차 수를 센다', () => {
    const tags = createTagRepository(db, { now: makeClock(), newId: makeIds('tag') });
    const tag = tags.create({ name: '회의' });
    repo.create({ title: '지난 회의', startAt: '2026-11-27T10:00', tagIds: [tag.id] });
    weekly({ tagIds: [tag.id] });
    repo.create({ title: '오늘 외근', startAt: '2026-11-30T14:00', endAt: '2026-11-30T17:00' });
    repo.create({ title: '할 일', dueDate: '2026-11-01' });
    const c = repo.counts('2026-11-30');
    expect(c.open).toBe(3);
    expect(c.byTag[tag.id]).toBe(1);
    // 11-30(월): 주간 회의 회차 + 오늘 외근
    expect(c.todayEvents).toBe(2);
    expect(repo.counts('2026-12-01').todayEvents).toBe(0);
  });

  it('마감일 정렬에서 시간 일정은 시작 날짜로 끼어든다', () => {
    repo.create({ title: '할 일 12-01', dueDate: '2026-12-01' });
    repo.create({ title: '회의 11-30', startAt: '2026-11-30T15:00' });
    repo.create({ title: '할 일 11-29', dueDate: '2026-11-29' });
    repo.create({ title: '회의 11-30 아침', startAt: '2026-11-30T09:00' });
    expect(repo.list({}).map((t) => t.title)).toEqual([
      '할 일 11-29',
      '회의 11-30 아침',
      '회의 11-30',
      '할 일 12-01',
    ]);
  });
});
