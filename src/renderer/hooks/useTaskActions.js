// 목록 여러 곳에서 쓰는 일정 동작(완료 표시, 휴지통으로 옮기기·되돌리기).
import { useCallback } from 'react';
import { formatMonthDay } from '../../shared/dates.js';
import { useAppState } from '../state/AppState.jsx';

/**
 * toggleDone은 저장에 성공하면 true, 실패하면 false를 돌려준다(목록 줄이 체크 표시를 되돌릴지 정한다).
 * @returns {{ toggleDone: (task: any, done: boolean) => Promise<boolean>, removeTask: (task: any) => Promise<void> }}
 */
export function useTaskActions() {
  const { dataChanged, notify, selectedTaskId, selectTask } = useAppState();

  const toggleDone = useCallback(
    async (task, done) => {
      try {
        const saved = await window.api.tasks.update(task.id, { status: done ? 'done' : 'todo' });
        dataChanged();
        // 반복 할 일 일정(D5): 완료하면 다음 회차가 생긴다
        if (saved?.nextOccurrence) {
          notify(`다음 회차를 만들었습니다(${formatMonthDay(saved.nextOccurrence.dueDate)} 마감).`);
        }
        return true;
      } catch (err) {
        notify(`완료 표시를 바꾸지 못했습니다. ${err.message}`, { kind: 'error' });
        return false;
      }
    },
    [dataChanged, notify],
  );

  const removeTask = useCallback(
    async (task) => {
      try {
        await window.api.tasks.remove(task.id);
        if (selectedTaskId === task.id) selectTask(null);
        dataChanged();
        notify(`"${task.title}"을(를) 휴지통으로 옮겼습니다.`, async () => {
          try {
            await window.api.tasks.restore(task.id);
            dataChanged();
          } catch (err) {
            notify(`되돌리지 못했습니다. ${err.message}`, { kind: 'error' });
          }
        });
      } catch (err) {
        notify(`휴지통으로 옮기지 못했습니다. ${err.message}`, { kind: 'error' });
      }
    },
    [dataChanged, notify, selectedTaskId, selectTask],
  );

  return { toggleDone, removeTask };
}
