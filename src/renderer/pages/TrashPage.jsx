// 휴지통. 지운 업무를 보고 되살린다(D4).
// 검토 수정 6: 줄마다 체크·전체 선택 후, 확인 창을 거쳐 선택한 업무를 영구 삭제한다.
import { useState } from 'react';
import { formatMonthDay, localDateString } from '../../shared/dates.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ErrorNotice from '../components/ErrorNotice.jsx';
import { SkeletonList } from '../components/skeleton/Skeleton.jsx';
import { useLoadedData } from '../hooks/useLoadedData.js';
import { useAppState } from '../state/AppState.jsx';

/**
 * @returns {import('react').JSX.Element}
 */
export default function TrashPage() {
  const { dataVersion, dataChanged, notify } = useAppState();
  const { data, error, showSkeleton, reload } = useLoadedData(
    () => window.api.tasks.listDeleted(),
    [dataVersion],
  );
  const [picked, setPicked] = useState(() => new Set());
  const [confirming, setConfirming] = useState(false);

  // 목록에 없는(되살렸거나 지운) 업무는 선택에서 뺀다.
  const ids = (data || []).map((t) => t.id);
  const selected = ids.filter((id) => picked.has(id));
  const allPicked = ids.length > 0 && selected.length === ids.length;

  const toggle = (id, on) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const restore = async (task) => {
    try {
      await window.api.tasks.restore(task.id);
      toggle(task.id, false);
      dataChanged();
      notify(`"${task.title}"을(를) 되살렸습니다.`);
    } catch (err) {
      notify(`되살리지 못했습니다. ${err.message}`);
    }
  };

  const purge = async () => {
    try {
      const { purged } = await window.api.tasks.purge(selected);
      setPicked(new Set());
      setConfirming(false);
      dataChanged();
      notify(`업무 ${purged}건을 영구 삭제했습니다.`);
    } catch (err) {
      setConfirming(false);
      notify(`영구 삭제하지 못했습니다. ${err.message}`);
    }
  };

  let body;
  if (showSkeleton) body = <SkeletonList rows={3} label="휴지통 불러오는 중" />;
  else if (error) body = <ErrorNotice error={error} onRetry={reload} />;
  else if (!data) body = null;
  else if (!data.length) body = <div className="empty">휴지통이 비어 있습니다.</div>;
  else {
    body = (
      <>
        <div className="select-bar">
          <label className="inline">
            <input
              type="checkbox"
              checked={allPicked}
              ref={(el) => {
                if (el) el.indeterminate = selected.length > 0 && !allPicked;
              }}
              onChange={(e) => setPicked(e.target.checked ? new Set(ids) : new Set())}
            />
            전체 선택
          </label>
          <span className="meta">{selected.length}건 선택</span>
          <button
            type="button"
            className="danger-ghost"
            disabled={!selected.length}
            onClick={() => setConfirming(true)}
          >
            선택한 {selected.length}건 영구 삭제
          </button>
        </div>
        <ul className="rows" aria-label="휴지통 목록">
          {data.map((task) => (
            <li key={task.id} className={`row trash-row${picked.has(task.id) ? ' selected' : ''}`}>
              <input
                type="checkbox"
                className="check"
                checked={picked.has(task.id)}
                aria-label={`${task.title} 고르기`}
                onChange={(e) => toggle(task.id, e.target.checked)}
              />
              <span className="title">{task.title}</span>
              <span className="meta">
                {formatMonthDay(localDateString(new Date(task.deletedAt)))} 지움
              </span>
              <button type="button" className="ghost" onClick={() => restore(task)}>
                되살리기
              </button>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>휴지통</h1>
      </div>
      <p className="page-note">
        지운 업무는 여기에 남습니다. 되살리면 원래 내용 그대로 돌아갑니다. 영구 삭제한 업무는 되돌릴
        수 없습니다.
      </p>
      <section aria-busy={showSkeleton}>{body}</section>
      {confirming && (
        <ConfirmDialog
          title={`선택한 업무 ${selected.length}건을 영구 삭제할까요?`}
          warning="영구 삭제한 업무는 되돌릴 수 없습니다."
          confirmLabel={`${selected.length}건 영구 삭제`}
          onCancel={() => setConfirming(false)}
          onConfirm={purge}
        >
          <p>업무에 붙은 태그 연결도 함께 지웁니다. 남겨 둘 업무가 있으면 취소하고 되살리세요.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
