// 프로젝트·태그 화면: 그 분류의 업무 목록 + 이름 바꾸기·지우기.
import { useState } from 'react';
import NameForm from '../components/NameForm.jsx';
import { useCategories } from '../hooks/useCategories.js';
import { useAppState } from '../state/AppState.jsx';
import TaskListPage from './TaskListPage.jsx';

/**
 * @param {{ kind: 'project' | 'tag', id: string }} props
 * @returns {import('react').JSX.Element}
 */
export default function CategoryPage({ kind, id }) {
  const { navigate, dataChanged, notify } = useAppState();
  const { projects, tags, loaded } = useCategories();
  const [mode, setMode] = useState(/** @type {'view' | 'rename' | 'confirm'} */ ('view'));
  const label = kind === 'project' ? '프로젝트' : '태그';
  const api = kind === 'project' ? window.api.projects : window.api.tags;
  const item = (kind === 'project' ? projects : tags).find((x) => x.id === id);

  if (loaded && !item) {
    return <div className="empty">{label}를 찾을 수 없습니다. 이미 지웠을 수 있습니다.</div>;
  }
  const title = item ? (kind === 'tag' ? `#${item.name}` : item.name) : '';

  const remove = async () => {
    try {
      await api.remove(id);
      dataChanged();
      notify(
        kind === 'project'
          ? `프로젝트 "${item.name}"을(를) 지웠습니다. 업무는 "프로젝트 없음"으로 남습니다.`
          : `태그 "${item.name}"을(를) 지웠습니다. 업무에서도 떨어졌습니다.`,
      );
      navigate({ kind: 'all' });
    } catch (err) {
      notify(`지우지 못했습니다. ${err.message}`);
    }
  };

  let headActions;
  if (mode === 'rename') {
    headActions = (
      <NameForm
        label={`${label} 이름`}
        initial={item?.name}
        submitLabel="저장"
        onCancel={() => setMode('view')}
        onSubmit={async (name) => {
          await api.update(id, { name });
          setMode('view');
          dataChanged();
          notify('이름을 바꿨습니다.');
        }}
      />
    );
  } else if (mode === 'confirm') {
    headActions = (
      <div className="confirm" role="alertdialog" aria-label={`${label} 지우기 확인`}>
        <span>
          {kind === 'project'
            ? '지워도 업무는 남고 "프로젝트 없음"이 됩니다.'
            : '지우면 모든 업무에서 이 태그가 떨어집니다.'}
        </span>
        <button type="button" className="danger-button small" onClick={remove}>
          지우기
        </button>
        <button type="button" className="ghost small" onClick={() => setMode('view')}>
          취소
        </button>
      </div>
    );
  } else {
    headActions = (
      <>
        <button type="button" className="ghost" onClick={() => setMode('rename')}>
          이름 바꾸기
        </button>
        <button type="button" className="ghost" onClick={() => setMode('confirm')}>
          {label} 지우기
        </button>
      </>
    );
  }

  return (
    <TaskListPage
      title={title}
      scope={kind === 'project' ? { projectId: id } : { tagId: id }}
      headActions={headActions}
    />
  );
}
