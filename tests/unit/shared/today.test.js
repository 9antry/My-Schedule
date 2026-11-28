// 단계 5 검사: "오늘" 칸 나누기(확정 규칙, 날짜 고정).
import { describe, expect, it } from 'vitest';
import {
  buildTodaySections,
  classifyTask,
  TODAY_SECTION_KEYS,
  UPCOMING_DAYS,
} from '../../../src/shared/today.js';

const TODAY = '2026-11-28';
let seq = 0;
/** 검사용 업무 */
const task = (fields = {}) => ({
  id: `t${++seq}`,
  title: `업무 ${seq}`,
  status: 'todo',
  priority: 2,
  startDate: null,
  dueDate: null,
  deletedAt: null,
  createdAt: `2026-11-01T00:00:${String(seq % 60).padStart(2, '0')}.000Z`,
  ...fields,
});

describe('classifyTask', () => {
  it.each([
    ['마감 어제 → 밀린 일', { dueDate: '2026-11-27' }, 'overdue'],
    ['마감 한참 전 → 밀린 일', { dueDate: '2025-01-01' }, 'overdue'],
    ['마감 오늘 → 오늘 할 일', { dueDate: '2026-11-28' }, 'today'],
    ['마감 내일 → 다가오는 마감', { dueDate: '2026-11-29' }, 'upcoming'],
    ['마감 7일 뒤 → 다가오는 마감', { dueDate: '2026-12-05' }, 'upcoming'],
    ['마감 8일 뒤 → 어느 칸도 아님', { dueDate: '2026-12-06' }, null],
    ['날짜 없음 → 어느 칸도 아님', {}, null],
    ['진행 중이면 날짜가 없어도 오늘 할 일', { status: 'doing' }, 'today'],
    [
      '진행 중이어도 마감이 지났으면 밀린 일',
      { status: 'doing', dueDate: '2026-11-27' },
      'overdue',
    ],
    [
      '진행 중이고 마감 7일 뒤면 오늘 할 일(겹치면 오늘)',
      { status: 'doing', dueDate: '2026-12-05' },
      'today',
    ],
    ['시작일 오늘·마감 없음 → 오늘 할 일', { startDate: '2026-11-28' }, 'today'],
    [
      '시작일 지남·마감 3일 뒤 → 오늘 할 일(겹치면 오늘)',
      { startDate: '2026-11-25', dueDate: '2026-12-01' },
      'today',
    ],
    ['시작일 내일 → 어느 칸도 아님', { startDate: '2026-11-29' }, null],
    [
      '시작일 내일·마감 3일 뒤 → 다가오는 마감',
      { startDate: '2026-11-29', dueDate: '2026-12-01' },
      'upcoming',
    ],
    ['완료는 마감이 지나도 제외', { status: 'done', dueDate: '2026-11-01' }, null],
    ['지운 업무는 제외', { deletedAt: '2026-11-27T00:00:00Z', dueDate: '2026-11-28' }, null],
  ])('%s', (_name, fields, expected) => {
    expect(classifyTask(task(fields), TODAY)).toBe(expected);
  });

  it('다가오는 마감 기간은 7일이다(확정 값)', () => {
    expect(UPCOMING_DAYS).toBe(7);
  });

  it('달·해가 바뀌는 경계도 맞게 센다', () => {
    expect(classifyTask(task({ dueDate: '2027-01-07' }), '2026-12-31')).toBe('upcoming');
    expect(classifyTask(task({ dueDate: '2027-01-08' }), '2026-12-31')).toBeNull();
    expect(classifyTask(task({ dueDate: '2026-12-31' }), '2027-01-01')).toBe('overdue');
  });
});

describe('buildTodaySections', () => {
  it('칸 목록 구조(키·순서)는 고정되어 있다', () => {
    const sections = buildTodaySections([], TODAY);
    expect(sections.map((s) => s.key)).toEqual(['overdue', 'today', 'upcoming']);
    expect(TODAY_SECTION_KEYS).toEqual(['overdue', 'today', 'upcoming']);
    expect(sections.map((s) => s.title)).toEqual([
      '밀린 일',
      '오늘 할 일',
      '다가오는 마감 (7일 안)',
    ]);
    expect(sections.every((s) => Array.isArray(s.items) && s.items.length === 0)).toBe(true);
  });

  it('한 업무는 한 칸에만 들어가고, 항목에 종류(kind)를 단다', () => {
    const tasks = [
      task({ dueDate: '2026-11-27' }),
      task({ dueDate: '2026-11-28' }),
      task({ status: 'doing', dueDate: '2026-12-01' }),
      task({ dueDate: '2026-12-01' }),
      task({ dueDate: '2026-12-20' }),
    ];
    const sections = buildTodaySections(tasks, TODAY);
    const all = sections.flatMap((s) => s.items.map((i) => i.id));
    expect(new Set(all).size).toBe(all.length);
    expect(sections.map((s) => s.items.length)).toEqual([1, 2, 1]);
    expect(sections.flatMap((s) => s.items).every((i) => i.kind === 'task')).toBe(true);
  });

  it('밀린 일·다가오는 마감은 마감일 순, 오늘 할 일은 우선순위 순이다', () => {
    const tasks = [
      task({ title: '밀림-늦게', dueDate: '2026-11-27' }),
      task({ title: '밀림-먼저', dueDate: '2026-11-20' }),
      task({ title: '오늘-보통', dueDate: '2026-11-28', priority: 2 }),
      task({ title: '오늘-높음', status: 'doing', priority: 1 }),
      task({ title: '오늘-낮음', startDate: '2026-11-20', priority: 3 }),
      task({ title: '다가옴-12/3', dueDate: '2026-12-03' }),
      task({ title: '다가옴-11/30', dueDate: '2026-11-30' }),
    ];
    const [overdue, today, upcoming] = buildTodaySections(tasks, TODAY);
    expect(overdue.items.map((i) => i.title)).toEqual(['밀림-먼저', '밀림-늦게']);
    expect(today.items.map((i) => i.title)).toEqual(['오늘-높음', '오늘-보통', '오늘-낮음']);
    expect(upcoming.items.map((i) => i.title)).toEqual(['다가옴-11/30', '다가옴-12/3']);
  });
});

describe('검토 수정 1-1: 오늘 완료한 업무', () => {
  it('오늘 할 일 칸 끝에 붙고, openCount는 열린 업무만 센다', () => {
    const open = [task({ title: '열린 일', dueDate: TODAY })];
    const done = [task({ title: '끝낸 일', status: 'done', dueDate: '2026-11-20' })];
    const sections = buildTodaySections(open, TODAY, done);
    expect(sections.map((s) => s.openCount)).toEqual([0, 1, 0]);
    expect(sections[1].items.map((i) => i.title)).toEqual(['열린 일', '끝낸 일']);
    expect(sections[1].items[1].kind).toBe('task');
  });
});
