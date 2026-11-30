// 알림 설정(v0.2 5단계)을 읽는 훅. 일정 상세의 미리 알림 선택지·안내와 설정 화면이 같이 쓴다.
// 불러오기 전이나 실패하면 기본값을 쓴다(안내 문구가 비지 않게).
import { REMINDER_DEFAULTS } from '../../shared/reminders.js';
import { useAppState } from '../state/AppState.jsx';
import { useLoadedData } from './useLoadedData.js';

/**
 * @returns {{ settings: typeof REMINDER_DEFAULTS, loaded: boolean, error: Error | null, reload: () => void }}
 */
export function useReminderSettings() {
  const { dataVersion } = useAppState();
  const { data, loaded, error, reload } = useLoadedData(
    () => window.api.reminders.getSettings(),
    [dataVersion],
  );
  return { settings: data ?? REMINDER_DEFAULTS, loaded, error, reload };
}
