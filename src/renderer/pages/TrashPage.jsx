// 휴지통. 지운 업무를 보고 되살린다(D4). 영구 삭제는 없다.
import { formatMonthDay, localDateString } from '../../shared/dates.js';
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

  const restore = async (task) => {
    try {
      await window.api.tasks.restore(task.id);
      dataChanged();
      notify(`"${task.title}"을(를) 되살렸습니다.`);
    } catch (err) {
      notify(`되살리지 못했습니다. ${err.message}`);
    }
  };

  let body;
  if (showSkeleton) body = <SkeletonList rows={3} label="휴지통 불러오는 중" />;
  else if (error) body = <ErrorNotice error={error} onRetry={reload} />;
  else if (!data) body = null;
  else if (!data.length) body = <div className="empty">휴지통이 비어 있습니다.</div>;
  else {
    body = (
      <ul className="rows" aria-label="휴지통 목록">
        {data.map((task) => (
          <li key={task.id} className="row trash-row">
            <span />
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
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>휴지통</h1>
      </div>
      <p className="page-note">
        지운 업무는 여기에 남습니다. 되살리면 원래 내용 그대로 돌아갑니다.
      </p>
      <section aria-busy={showSkeleton}>{body}</section>
    </>
  );
}
