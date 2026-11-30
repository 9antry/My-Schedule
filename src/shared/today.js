// "오늘" 화면 칸 나누기(순수 함수). 규칙은 계획 단계 5(확정 9절 3번)를 따른다.
// 칸 목록 구조라서 v0.2에서는 일정 칸(schedule)을 만드는 함수만 더하면 된다(D1).
import { addDays } from './dates.js';

/** 다가오는 마감으로 보는 기간(일). 확정 값. */
export const UPCOMING_DAYS = 7;

/** v0.1 칸 순서 */
export const TODAY_SECTION_KEYS = Object.freeze(['overdue', 'today', 'upcoming']);

const TITLES = {
  overdue: '밀린 일',
  today: '오늘 할 일',
  upcoming: `다가오는 마감 (${UPCOMING_DAYS}일 안)`,
};

const byDueThenPriority = (a, b) =>
  (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99') ||
  a.priority - b.priority ||
  a.createdAt.localeCompare(b.createdAt);
const byPriorityThenDue = (a, b) => a.priority - b.priority || byDueThenPriority(a, b);

/**
 * 일정 하나가 어느 칸에 들어가는지 고른다. 완료·삭제된 일정과 어느 칸에도 안 맞는 일정은 null.
 * - 밀린 일: 마감일 < 오늘
 * - 오늘 할 일: 마감일 = 오늘, 또는 상태가 진행, 또는 시작일 ≤ 오늘이고 (마감일 없음 또는 마감일 > 오늘)
 * - 다가오는 마감: 오늘 < 마감일 ≤ 오늘 + 7일 (오늘 할 일과 겹치면 오늘 할 일에만)
 * @param {{ status: string, deletedAt?: string | null, startDate: string | null, dueDate: string | null }} task
 * @param {string} today 'YYYY-MM-DD'
 * @returns {'overdue' | 'today' | 'upcoming' | null}
 */
export function classifyTask(task, today) {
  if (task.status === 'done' || task.deletedAt) return null;
  const { startDate, dueDate } = task;
  if (dueDate && dueDate < today) return 'overdue';
  if (
    dueDate === today ||
    task.status === 'doing' ||
    (startDate && startDate <= today && (!dueDate || dueDate > today))
  ) {
    return 'today';
  }
  if (dueDate && dueDate > today && dueDate <= addDays(today, UPCOMING_DAYS)) return 'upcoming';
  return null;
}

/**
 * "오늘" 화면 칸 목록을 만든다. 각 항목에는 종류(kind: 'task')를 단다.
 * 오늘 완료한 일정(doneToday)는 "오늘 할 일" 칸 끝에 완료 모양으로 남긴다(검토 수정 1-1).
 * 칸의 openCount는 완료하지 않은 항목 수다.
 * @param {any[]} tasks 살아 있는 일정들
 * @param {string} today 'YYYY-MM-DD'
 * @param {any[]} [doneToday] 오늘 완료한 일정들
 * @returns {{ key: string, title: string, items: any[], openCount: number }[]}
 */
export function buildTodaySections(tasks, today, doneToday = []) {
  const buckets = { overdue: [], today: [], upcoming: [] };
  for (const task of tasks) {
    const key = classifyTask(task, today);
    if (key) buckets[key].push({ kind: 'task', ...task });
  }
  buckets.overdue.sort(byDueThenPriority);
  buckets.today.sort(byPriorityThenDue);
  buckets.upcoming.sort(byDueThenPriority);
  const openCounts = Object.fromEntries(TODAY_SECTION_KEYS.map((k) => [k, buckets[k].length]));
  for (const task of doneToday) {
    if (task.status === 'done' && !task.deletedAt) buckets.today.push({ kind: 'task', ...task });
  }
  return TODAY_SECTION_KEYS.map((key) => ({
    key,
    title: TITLES[key],
    items: buckets[key],
    openCount: openCounts[key],
  }));
}
