// 반복 회차 계산 검사(계획 2026-11-30-calendar-events 5.4).
import { describe, expect, it } from 'vitest';
import {
  MAX_OCCURRENCES,
  expandOccurrences,
  isEventOver,
  nextOccurrence,
  nextTodoOccurrence,
  occurrencesBetween,
  planEditFollowing,
  planEditThis,
  planRemove,
  ruleError,
  ruleStarts,
} from '../../../src/shared/recurrence.js';

const starts = (master, from, to, related) =>
  expandOccurrences(master, related, { from, to }).map((o) => o.startAt);

/** 매주 월·수 10:00~11:00 회의 */
const weekly = {
  id: 'm1',
  title: '주간 회의',
  startAt: '2026-11-30T10:00',
  endAt: '2026-11-30T11:00',
  allDay: false,
  rrule: 'FREQ=WEEKLY;BYDAY=MO,WE',
  seriesId: null,
};

let seq = 0;
const newId = () => `new${++seq}`;

describe('규칙 검사', () => {
  it('허용한 항목만 받는다', () => {
    expect(ruleError('FREQ=WEEKLY;BYDAY=MO')).toBeNull();
    expect(ruleError('FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=3')).toBeNull();
    expect(ruleError('')).not.toBeNull();
    expect(ruleError('BYDAY=MO')).toMatch('주기');
    expect(ruleError('FREQ=HOURLY')).toMatch('주기');
    expect(ruleError('RRULE:FREQ=DAILY')).not.toBeNull();
    expect(ruleError('FREQ=DAILY;DTSTART=20260101T000000')).toMatch('DTSTART');
    expect(ruleError('FREQ=DAILY;BYHOUR=9')).toMatch('BYHOUR');
    expect(ruleError('FREQ=DAILY;COUNT=2;UNTIL=20261231T235959')).toMatch('하나만');
    expect(ruleError('FREQ=DAILY;FREQ=WEEKLY')).toMatch('겹칩니다');
    expect(ruleError('FREQ=DAILY;INTERVAL')).not.toBeNull();
  });
});

describe('회차 펼치기', () => {
  it('매일·평일·매주 여러 요일·격주', () => {
    const base = { id: 'x', startAt: '2026-11-30T09:00', endAt: '2026-11-30T09:30' };
    expect(starts({ ...base, rrule: 'FREQ=DAILY' }, '2026-11-30', '2026-12-02')).toEqual([
      '2026-11-30T09:00',
      '2026-12-01T09:00',
      '2026-12-02T09:00',
    ]);
    expect(
      starts({ ...base, rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' }, '2026-12-04', '2026-12-07'),
    ).toEqual(['2026-12-04T09:00', '2026-12-07T09:00']);
    expect(starts(weekly, '2026-11-29', '2026-12-05')).toEqual([
      '2026-11-30T10:00',
      '2026-12-02T10:00',
    ]);
    expect(
      starts({ ...base, rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO' }, '2026-11-30', '2026-12-28'),
    ).toEqual(['2026-11-30T09:00', '2026-12-14T09:00', '2026-12-28T09:00']);
  });

  it('매월 날짜·N번째 요일·말일, 매년, 윤년', () => {
    const base = { id: 'x', startAt: '2026-01-31', endAt: '2026-01-31', allDay: true };
    expect(
      starts({ ...base, rrule: 'FREQ=MONTHLY;BYMONTHDAY=-1' }, '2026-01-01', '2026-04-30'),
    ).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    // 매월 31일은 31일이 없는 달을 건너뛴다(RFC 5545)
    expect(
      starts({ ...base, rrule: 'FREQ=MONTHLY;BYMONTHDAY=31' }, '2026-01-01', '2026-04-30'),
    ).toEqual(['2026-01-31', '2026-03-31']);
    const second = { id: 'y', startAt: '2026-12-08T14:00', endAt: '2026-12-08T15:00' };
    expect(
      starts({ ...second, rrule: 'FREQ=MONTHLY;BYDAY=2TU' }, '2026-12-01', '2027-02-28'),
    ).toEqual(['2026-12-08T14:00', '2027-01-12T14:00', '2027-02-09T14:00']);
    const leap = { id: 'z', startAt: '2028-02-29', endAt: '2028-02-29', allDay: true };
    expect(starts({ ...leap, rrule: 'FREQ=YEARLY' }, '2028-01-01', '2033-01-01')).toEqual([
      '2028-02-29',
      '2032-02-29',
    ]);
  });

  it('COUNT·UNTIL', () => {
    expect(
      starts({ ...weekly, rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;COUNT=3' }, '2026-11-01', '2027-12-31'),
    ).toEqual(['2026-11-30T10:00', '2026-12-02T10:00', '2026-12-07T10:00']);
    expect(
      starts(
        { ...weekly, rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261207T235959' },
        '2026-11-01',
        '2027-12-31',
      ),
    ).toEqual(['2026-11-30T10:00', '2026-12-02T10:00', '2026-12-07T10:00']);
  });

  it('회차는 원본 길이를 지키고, 범위 앞에서 시작해 넘어오는 회차도 잡는다', () => {
    const night = {
      id: 'n',
      startAt: '2026-11-30T22:00',
      endAt: '2026-12-01T02:00',
      rrule: 'FREQ=DAILY',
    };
    const occ = expandOccurrences(night, {}, { from: '2026-12-03', to: '2026-12-03' });
    expect(occ.map((o) => [o.startAt, o.endAt])).toEqual([
      ['2026-12-02T22:00', '2026-12-03T02:00'],
      ['2026-12-03T22:00', '2026-12-04T02:00'],
    ]);
    const trip = {
      id: 't',
      startAt: '2026-11-30',
      endAt: '2026-12-02',
      allDay: true,
      rrule: 'FREQ=WEEKLY',
    };
    const t = expandOccurrences(trip, {}, { from: '2026-12-08', to: '2026-12-08' });
    expect(t.map((o) => [o.startAt, o.endAt, o.allDay])).toEqual([
      ['2026-12-07', '2026-12-09', true],
    ]);
  });

  it('반복 없는 일정은 범위와 겹칠 때 하나', () => {
    const one = { id: 'o', startAt: '2026-12-01T10:00', endAt: '2026-12-01T11:00' };
    expect(starts(one, '2026-12-01', '2026-12-01')).toEqual(['2026-12-01T10:00']);
    expect(starts(one, '2026-12-02', '2026-12-09')).toEqual([]);
  });

  it('뺀 회차는 빠지고, 바꾼 회차는 원래 회차를 대신한다', () => {
    const related = {
      exceptions: [{ taskId: 'm1', recurrenceId: '2026-12-02T10:00' }],
      overrides: [
        {
          id: 'o1',
          recurrenceParentId: 'm1',
          recurrenceId: '2026-11-30T10:00',
          startAt: '2026-11-30T15:00',
          endAt: '2026-11-30T16:00',
        },
        // 다음 주 월요일 회차를 이번 주 일요일 범위 밖으로 옮김
        {
          id: 'o2',
          recurrenceParentId: 'm1',
          recurrenceId: '2026-12-07T10:00',
          startAt: '2026-12-12T10:00',
          endAt: '2026-12-12T11:00',
        },
      ],
    };
    const occ = expandOccurrences(weekly, related, { from: '2026-11-29', to: '2026-12-12' });
    expect(occ.map((o) => [o.startAt, o.recurrenceId, o.overridden])).toEqual([
      ['2026-11-30T15:00', '2026-11-30T10:00', true],
      ['2026-12-09T10:00', '2026-12-09T10:00', false],
      ['2026-12-12T10:00', '2026-12-07T10:00', true],
    ]);
  });

  it(`끝없는 규칙도 범위만큼, 최대 ${MAX_OCCURRENCES}개까지만 펼친다`, () => {
    const daily = {
      id: 'd',
      startAt: '2000-01-01T09:00',
      endAt: '2000-01-01T09:10',
      rrule: 'FREQ=DAILY',
    };
    expect(ruleStarts(daily, { from: '2026-12-01', to: '2026-12-01' })).toContain(
      '2026-12-01T09:00',
    );
    expect(ruleStarts(daily, { from: '2000-01-01', to: '2030-12-31' })).toHaveLength(
      MAX_OCCURRENCES,
    );
  });

  it('여러 일정의 회차를 시작 순서로 모은다(바꾼 회차는 원본에 붙인다)', () => {
    const events = [
      weekly,
      { id: 'single', startAt: '2026-12-02T09:00', endAt: '2026-12-02T09:30' },
      { id: 'allday', startAt: '2026-12-02', endAt: '2026-12-02', allDay: true },
      {
        id: 'o1',
        recurrenceParentId: 'm1',
        recurrenceId: '2026-11-30T10:00',
        startAt: '2026-11-30T08:00',
        endAt: '2026-11-30T09:00',
      },
    ];
    const occ = occurrencesBetween({ events, exceptions: [] }, '2026-11-30', '2026-12-02');
    expect(occ.map((o) => `${o.taskId}@${o.startAt}`)).toEqual([
      'm1@2026-11-30T08:00',
      'allday@2026-12-02',
      'single@2026-12-02T09:00',
      'm1@2026-12-02T10:00',
    ]);
  });
});

describe('다음 회차', () => {
  it('기준보다 뒤의 첫 회차, 끝났으면 null', () => {
    expect(nextOccurrence(weekly.rrule, weekly.startAt, '2026-11-30T10:00')).toBe(
      '2026-12-02T10:00',
    );
    expect(nextOccurrence('FREQ=DAILY;COUNT=2', '2026-12-01', '2026-12-02')).toBeNull();
  });

  it('반복 할 일(Q4): 완료한 날 이후 첫 회차 하나', () => {
    const task = {
      rrule: 'FREQ=WEEKLY;BYDAY=FR',
      seriesStart: '2026-11-27',
      current: '2026-12-04',
    };
    // 마감 날 완료 → 다음 주
    expect(nextTodoOccurrence(task, '2026-12-04')).toBe('2026-12-11');
    // 미리 완료해도 같은 마감이 다시 생기지 않는다
    expect(nextTodoOccurrence(task, '2026-12-02')).toBe('2026-12-11');
    // 밀린 회차가 여럿이어도 완료한 날 이후 하나만
    expect(nextTodoOccurrence(task, '2026-12-23')).toBe('2026-12-25');
    // 회차 수가 끝났으면 null(첫 회차부터 센다)
    expect(
      nextTodoOccurrence({ ...task, rrule: 'FREQ=WEEKLY;BYDAY=FR;COUNT=2' }, '2026-12-04'),
    ).toBeNull();
  });
});

describe('이번만 바꾸기', () => {
  it('바꾼 회차 행을 새로 만든다(원본 내용 + 바꾼 칸, 원래 회차 표시)', () => {
    const plan = planEditThis(
      { master: weekly },
      '2026-12-02T10:00',
      { startAt: '2026-12-02T14:00', endAt: '2026-12-02T15:00', title: '장소 바뀜' },
      { newId: () => 'o9' },
    );
    expect(plan.tasks.create).toHaveLength(1);
    expect(plan.tasks.create[0]).toMatchObject({
      id: 'o9',
      title: '장소 바뀜',
      startAt: '2026-12-02T14:00',
      endAt: '2026-12-02T15:00',
      rrule: null,
      recurrenceParentId: 'm1',
      recurrenceId: '2026-12-02T10:00',
    });
    expect(plan.tasks.update).toEqual([]);
  });

  it('시각을 안 바꾸면 원래 회차 시각과 길이를 쓴다', () => {
    const plan = planEditThis({ master: weekly }, '2026-12-07T10:00', { title: '휴가' }, { newId });
    expect(plan.tasks.create[0]).toMatchObject({
      startAt: '2026-12-07T10:00',
      endAt: '2026-12-07T11:00',
    });
  });

  it('이미 바꾼 회차면 그 행만 고친다', () => {
    const overrides = [
      {
        id: 'o1',
        recurrenceParentId: 'm1',
        recurrenceId: '2026-12-02T10:00',
        startAt: '2026-12-02T14:00',
      },
    ];
    const plan = planEditThis(
      { master: weekly, overrides },
      '2026-12-02T10:00',
      { title: 'x', rrule: 'FREQ=DAILY' },
      { newId },
    );
    expect(plan.tasks.create).toEqual([]);
    expect(plan.tasks.update).toEqual([{ id: 'o1', changes: { title: 'x' } }]);
  });

  it('규칙에 없는 회차는 거절한다', () => {
    expect(() => planEditThis({ master: weekly }, '2026-12-01T10:00', {}, { newId })).toThrow(
      '회차',
    );
    expect(() =>
      planEditThis({ master: { ...weekly, rrule: null } }, '2026-11-30T10:00', {}, { newId }),
    ).toThrow('반복');
  });
});

describe('이후 모두 바꾸기', () => {
  it('원본은 앞 회차에서 끝내고, 고른 회차부터 새 원본(같은 묶음)을 만든다', () => {
    const plan = planEditFollowing(
      { master: weekly },
      '2026-12-07T10:00',
      { startAt: '2026-12-07T13:00', endAt: '2026-12-07T14:00' },
      { newId: () => 'm2' },
    );
    expect(plan.tasks.update).toEqual([
      {
        id: 'm1',
        changes: { rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261202T100000', seriesId: 'm1' },
      },
    ]);
    expect(plan.tasks.create[0]).toMatchObject({
      id: 'm2',
      startAt: '2026-12-07T13:00',
      endAt: '2026-12-07T14:00',
      rrule: 'FREQ=WEEKLY;BYDAY=MO,WE',
      seriesId: 'm1',
      recurrenceParentId: null,
    });
    // 나눈 두 원본의 회차를 합치면 고른 회차부터 시각만 바뀌어 이어진다
    const head = { ...weekly, rrule: plan.tasks.update[0].changes.rrule };
    const tail = plan.tasks.create[0];
    const all = occurrencesBetween({ events: [head, tail] }, '2026-11-29', '2026-12-12');
    expect(all.map((o) => o.startAt)).toEqual([
      '2026-11-30T10:00',
      '2026-12-02T10:00',
      '2026-12-07T13:00',
      '2026-12-09T13:00',
    ]);
  });

  it('COUNT는 앞뒤로 나눈다', () => {
    const counted = { ...weekly, rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;COUNT=6', seriesId: 's1' };
    const plan = planEditFollowing(
      { master: counted },
      '2026-12-07T10:00',
      { title: '새 이름' },
      { newId: () => 'm2' },
    );
    expect(plan.tasks.update[0].changes.rrule).toBe('FREQ=WEEKLY;BYDAY=MO,WE;COUNT=2');
    expect(plan.tasks.create[0]).toMatchObject({
      rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4',
      seriesId: 's1',
      title: '새 이름',
    });
  });

  it('원래 UNTIL은 새 원본이 이어받는다', () => {
    const until = { ...weekly, rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261231T235959' };
    const plan = planEditFollowing(
      { master: until },
      '2026-12-07T10:00',
      {},
      { newId: () => 'm2' },
    );
    expect(plan.tasks.create[0].rrule).toBe('FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261231T235959');
  });

  it('시각이 그대로면 뒤의 바꾼 회차·뺀 회차를 새 원본으로 옮긴다', () => {
    const overrides = [
      {
        id: 'oA',
        recurrenceParentId: 'm1',
        recurrenceId: '2026-12-02T10:00',
        startAt: '2026-12-02T12:00',
      },
      {
        id: 'oB',
        recurrenceParentId: 'm1',
        recurrenceId: '2026-12-09T10:00',
        startAt: '2026-12-09T12:00',
      },
    ];
    const exceptions = [
      { id: 'xA', taskId: 'm1', recurrenceId: '2026-11-30T10:00' },
      { id: 'xB', taskId: 'm1', recurrenceId: '2026-12-14T10:00' },
    ];
    let n = 0;
    const plan = planEditFollowing(
      { master: weekly, overrides, exceptions },
      '2026-12-07T10:00',
      { title: '이름만' },
      { newId: () => `id${++n}` },
    );
    expect(plan.tasks.update).toContainEqual({ id: 'oB', changes: { recurrenceParentId: 'id1' } });
    expect(plan.tasks.update.find((u) => u.id === 'oA')).toBeUndefined();
    expect(plan.tasks.remove).toEqual([]);
    expect(plan.exceptions.remove).toEqual(['xB']);
    expect(plan.exceptions.create).toEqual([
      { id: 'id2', taskId: 'id1', recurrenceId: '2026-12-14T10:00' },
    ]);
  });

  it('시각이 바뀌면 뒤의 바꾼 회차·뺀 회차는 지운다', () => {
    const overrides = [
      {
        id: 'oB',
        recurrenceParentId: 'm1',
        recurrenceId: '2026-12-09T10:00',
        startAt: '2026-12-09T12:00',
      },
    ];
    const exceptions = [{ id: 'xB', taskId: 'm1', recurrenceId: '2026-12-14T10:00' }];
    const plan = planEditFollowing(
      { master: weekly, overrides, exceptions },
      '2026-12-07T10:00',
      { startAt: '2026-12-07T09:00' },
      { newId },
    );
    expect(plan.tasks.remove).toEqual(['oB']);
    expect(plan.exceptions.remove).toEqual(['xB']);
    expect(plan.exceptions.create).toEqual([]);
  });

  it('첫 회차를 고르면 원본 전체를 바꾼다', () => {
    const plan = planEditFollowing(
      { master: weekly },
      '2026-11-30T10:00',
      { title: '전체' },
      { newId },
    );
    expect(plan.tasks.update).toEqual([{ id: 'm1', changes: { title: '전체' } }]);
    expect(plan.tasks.create).toEqual([]);
  });
});

describe('반복 일정 지우기', () => {
  it('이번만: 뺀 회차를 더한다(바꾼 회차가 있으면 그 행도 지운다)', () => {
    const overrides = [
      {
        id: 'o1',
        recurrenceParentId: 'm1',
        recurrenceId: '2026-12-02T10:00',
        startAt: '2026-12-02T12:00',
      },
    ];
    const plan = planRemove({ master: weekly, overrides }, '2026-12-02T10:00', 'this', {
      newId: () => 'x1',
    });
    expect(plan.tasks.remove).toEqual(['o1']);
    expect(plan.exceptions.create).toEqual([
      { id: 'x1', taskId: 'm1', recurrenceId: '2026-12-02T10:00' },
    ]);
  });

  it('이후 모두: 원본을 앞 회차에서 끝내고 뒤의 바꾼 회차·뺀 회차를 지운다', () => {
    const overrides = [{ id: 'o1', recurrenceParentId: 'm1', recurrenceId: '2026-12-09T10:00' }];
    const exceptions = [{ id: 'x1', taskId: 'm1', recurrenceId: '2026-12-14T10:00' }];
    const plan = planRemove(
      { master: weekly, overrides, exceptions },
      '2026-12-07T10:00',
      'following',
      { newId },
    );
    expect(plan.tasks.update).toEqual([
      { id: 'm1', changes: { rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261202T100000' } },
    ]);
    expect(plan.tasks.remove).toEqual(['o1']);
    expect(plan.exceptions.remove).toEqual(['x1']);
  });

  it('첫 회차부터 이후 모두 = 모두 지우기', () => {
    const overrides = [{ id: 'o1', recurrenceParentId: 'm1', recurrenceId: '2026-12-09T10:00' }];
    const plan = planRemove({ master: weekly, overrides }, '2026-11-30T10:00', 'following', {
      newId,
    });
    expect(plan.tasks.remove).toEqual(['m1', 'o1']);
  });
});

describe('isEventOver(Q10)', () => {
  it('할 일 일정은 끝나지 않는다', () => {
    expect(isEventOver({ dueDate: '2020-01-01' }, '2026-12-02')).toBe(false);
  });
  it('반복 없는 시간 일정: 오늘 0시 전에 끝났으면 끝남', () => {
    const t = (startAt, endAt, allDay = false) =>
      isEventOver({ startAt, endAt, allDay }, '2026-12-02');
    expect(t('2026-12-01T10:00', '2026-12-01T11:00')).toBe(true);
    expect(t('2026-12-01T23:00', '2026-12-02T00:00')).toBe(true);
    expect(t('2026-12-01T23:00', '2026-12-02T01:00')).toBe(false);
    expect(t('2026-12-02T08:00', '2026-12-02T09:00')).toBe(false);
    expect(t('2026-12-02T00:00', '2026-12-02T00:00')).toBe(false);
    expect(t('2026-12-01', '2026-12-01', true)).toBe(true);
    expect(t('2026-11-30', '2026-12-02', true)).toBe(false);
  });
  it('반복 원본: 오늘 이후 회차가 남으면 끝나지 않음', () => {
    expect(isEventOver(weekly, '2027-05-01')).toBe(false);
    const counted = { ...weekly, rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;COUNT=2' };
    expect(isEventOver(counted, '2026-12-02')).toBe(false);
    expect(isEventOver(counted, '2026-12-03')).toBe(true);
    const nightly = {
      startAt: '2026-11-30T23:00',
      endAt: '2026-12-01T01:00',
      rrule: 'FREQ=DAILY;COUNT=1',
    };
    expect(isEventOver(nightly, '2026-12-01')).toBe(false);
    expect(isEventOver(nightly, '2026-12-02')).toBe(true);
    const allDay = {
      startAt: '2026-11-30',
      endAt: '2026-11-30',
      allDay: true,
      rrule: 'FREQ=DAILY;COUNT=2',
    };
    expect(isEventOver(allDay, '2026-12-01')).toBe(false);
    expect(isEventOver(allDay, '2026-12-02')).toBe(true);
  });
});
