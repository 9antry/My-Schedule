// 설정의 "업데이트 확인" 상태 전환(순수 함수, 단위 검사).
// idle → checking → latest | dev | available → (예) downloading → installing
//                                            → (아니요·닫기) idle
// 확인·받기 실패나 받기 취소는 idle로 돌아가고, 안내는 알림(Toast)이 맡는다.

/**
 * @typedef {{
 *   phase: 'idle' | 'checking' | 'latest' | 'dev' | 'available' | 'downloading' | 'installing',
 *   current?: string,
 *   latest?: string,
 *   canInstall?: boolean,
 *   percent?: number,
 *   transferred?: number,
 *   total?: number,
 * }} UpdateState
 */

/** @type {UpdateState} */
export const UPDATE_INITIAL = Object.freeze({ phase: 'idle' });

/**
 * @param {UpdateState} state
 * @param {{ type: string, result?: any, percent?: number, transferred?: number, total?: number }} action
 * - check: 확인 시작 / checked: 확인 결과(result) / confirm: "예" / progress: 받기 진행률(percent, 받은 바이트)
 * - downloaded: 다 받음 / dismiss: "아니요"·닫기 / failed: 확인·받기 실패나 취소
 * @returns {UpdateState}
 */
export function updateReducer(state, action) {
  switch (action.type) {
    case 'check':
      // 받는 중·설치 중에는 다시 확인하지 않는다
      return state.phase === 'downloading' || state.phase === 'installing'
        ? state
        : { phase: 'checking' };
    case 'checked': {
      if (state.phase !== 'checking') return state;
      const { status, current, latest, canInstall } = action.result || {};
      if (status === 'available') return { phase: 'available', current, latest, canInstall };
      if (status === 'latest') return { phase: 'latest', current, latest };
      if (status === 'dev') return { phase: 'dev', current };
      return UPDATE_INITIAL;
    }
    case 'confirm':
      return state.phase === 'available' && state.canInstall
        ? { ...state, phase: 'downloading', percent: 0, transferred: 0, total: 0 }
        : state;
    case 'progress':
      return state.phase === 'downloading'
        ? {
            ...state,
            percent: Math.max(state.percent ?? 0, action.percent ?? 0),
            transferred: action.transferred ?? state.transferred,
            total: action.total ?? state.total,
          }
        : state;
    case 'downloaded':
      return state.phase === 'downloading'
        ? { ...state, phase: 'installing', percent: 100 }
        : state;
    case 'dismiss':
      return state.phase === 'available' ? UPDATE_INITIAL : state;
    case 'failed':
      return state.phase === 'installing' ? state : UPDATE_INITIAL;
    default:
      return state;
  }
}
