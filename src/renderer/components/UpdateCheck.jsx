// 설정 > 앱 정보의 "업데이트 확인"(P10, 프로토타입 prototypes/v01-update-check/).
// 누를 때만 확인한다. 새 버전이 있으면 공용 Dialog로 묻고, "예"면 받기 진행률을 보인 뒤 설치하고 다시 실행한다.
// 실패·네트워크 없음·받기 취소는 공용 알림(Toast)으로 안내한다. 상태 전환은 state/update-state.js.
import { useEffect, useReducer, useRef } from 'react';
import { useAppState } from '../state/AppState.jsx';
import { UPDATE_INITIAL, updateReducer } from '../state/update-state.js';
import Dialog from './ui/Dialog.jsx';

/**
 * 바이트 수를 '36.8MB'처럼
 * @param {number} bytes
 * @returns {string}
 */
function formatMB(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

/**
 * @returns {import('react').JSX.Element}
 */
export default function UpdateCheck() {
  const { notify } = useAppState();
  const [state, dispatch] = useReducer(updateReducer, UPDATE_INITIAL);
  const noRef = useRef(null);

  // 받는 동안만 진행률을 듣는다
  const downloading = state.phase === 'downloading';
  useEffect(() => {
    if (!downloading) return undefined;
    return window.api.update.onProgress((p) =>
      dispatch({
        type: 'progress',
        percent: p.percent,
        transferred: p.transferred,
        total: p.total,
      }),
    );
  }, [downloading]);

  const busy = state.phase === 'checking' || downloading || state.phase === 'installing';
  const check = async () => {
    if (busy) return;
    dispatch({ type: 'check' });
    try {
      dispatch({ type: 'checked', result: await window.api.update.check() });
    } catch (err) {
      dispatch({ type: 'failed' });
      notify(err.message, { kind: 'error' });
    }
  };

  const download = async () => {
    dispatch({ type: 'confirm' });
    try {
      const result = await window.api.update.download();
      if (result?.status === 'cancelled') {
        dispatch({ type: 'failed' });
        notify(result.message);
        return;
      }
      dispatch({ type: 'downloaded' });
      await window.api.update.install();
    } catch (err) {
      dispatch({ type: 'failed' });
      notify(err.message, { kind: 'error' });
    }
  };

  const openRelease = async () => {
    dispatch({ type: 'dismiss' });
    try {
      await window.api.update.openReleasePage();
    } catch (err) {
      notify(`릴리스 페이지를 열지 못했습니다. ${err.message}`, { kind: 'error' });
    }
  };

  let note = null;
  if (state.phase === 'latest') {
    note = <span className="update-note ok">최신 버전입니다({state.current}).</span>;
  } else if (state.phase === 'dev') {
    note = <span className="update-note">설치된 앱에서만 확인할 수 있습니다.</span>;
  }

  const versions = (
    <dl>
      <dt>지금 버전</dt>
      <dd>{state.current}</dd>
      <dt>새 버전</dt>
      <dd>{state.latest}</dd>
    </dl>
  );

  let dialog = null;
  if (state.phase === 'available' && state.canInstall) {
    dialog = (
      <Dialog
        title="최신버전이 아닙니다. 업데이트를 진행하시겠습니까?"
        description={
          <p>
            &quot;예&quot;를 누르면 새 버전을 받은 뒤 앱을 닫고 설치해 다시 엽니다. 데이터는 그대로
            남습니다.
          </p>
        }
        initialFocus={noRef}
        onCancel={() => dispatch({ type: 'dismiss' })}
        actions={
          <>
            <button
              type="button"
              className="ghost"
              ref={noRef}
              onClick={() => dispatch({ type: 'dismiss' })}
            >
              아니요
            </button>
            <button type="button" className="primary" onClick={download}>
              예
            </button>
          </>
        }
      >
        {versions}
      </Dialog>
    );
  } else if (state.phase === 'available') {
    dialog = (
      <Dialog
        title={`새 버전이 있습니다(${state.latest})`}
        description={
          <p>
            이 컴퓨터에서는 앱 안에서 설치할 수 없습니다. 릴리스 페이지에서 새 설치 파일을 받아
            주세요.
          </p>
        }
        initialFocus={noRef}
        onCancel={() => dispatch({ type: 'dismiss' })}
        actions={
          <>
            <button
              type="button"
              className="ghost"
              ref={noRef}
              onClick={() => dispatch({ type: 'dismiss' })}
            >
              닫기
            </button>
            <button type="button" className="primary" onClick={openRelease}>
              릴리스 페이지 열기
            </button>
          </>
        }
      >
        {versions}
      </Dialog>
    );
  } else if (state.phase === 'downloading') {
    const { transferred = 0, total = 0 } = state;
    dialog = (
      <Dialog
        title={`새 버전(${state.latest})을 받는 중…`}
        initialFocus={noRef}
        actions={
          <button
            type="button"
            className="ghost"
            ref={noRef}
            onClick={() => window.api.update.cancel().catch(() => {})}
          >
            취소
          </button>
        }
      >
        <progress className="ui-progress" max={100} value={state.percent} aria-label="받은 양">
          {state.percent}%
        </progress>
        <div className="ui-progress-label">
          <span data-testid="update-percent">{state.percent}%</span>
          <span>{total ? `${formatMB(transferred)} / ${formatMB(total)}` : ''}</span>
        </div>
      </Dialog>
    );
  } else if (state.phase === 'installing') {
    dialog = (
      <Dialog
        title="설치를 위해 앱을 다시 시작합니다…"
        description={<p>잠시 뒤 앱이 닫히고 새 버전이 설치된 다음 다시 열립니다.</p>}
      />
    );
  }

  return (
    <div className="update-row">
      <button
        type="button"
        className="ghost"
        onClick={check}
        // disabled 대신 aria-disabled: 확인하는 동안에도 포커스가 버튼에 남아, 확인 창을 닫으면 여기로 돌아온다
        aria-disabled={busy || undefined}
      >
        {state.phase === 'checking' ? '확인하는 중…' : '업데이트 확인'}
      </button>
      <div aria-live="polite">{note}</div>
      {dialog}
    </div>
  );
}
