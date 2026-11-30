// 프로젝트·태그 화면: 그 분류의 일정 목록 + 이름 바꾸기·지우기.
// 프로젝트 지우기는 영구 삭제이며 확인 창을 거친다(검토 수정 5). 태그 지우기도 같은 공용 확인 창으로 묻는다.
import { useState } from 'react';
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx';
import NameForm from '../components/NameForm.jsx';
import Select from '../components/ui/Select.jsx';
import { useCategories } from '../hooks/useCategories.js';
import { useAppState } from '../state/AppState.jsx';
import TaskListPage from './TaskListPage.jsx';

/**
 * @param {{ kind: 'project' | 'tag', id: string }} props
 * @returns {import('react').JSX.Element}
 */
export default function CategoryPage({ kind, id }) {
  const { navigate, dataChanged, notify } = useAppState();
  const { projects, tags, sections, loaded } = useCategories();
  const [mode, setMode] = useState(/** @type {'view' | 'rename' | 'confirm'} */ ('view'));
  // 프로젝트 영구 삭제 확인 창에 보일 일정 수. null이면 창을 닫은 상태
  const [usage, setUsage] = useState(/** @type {{ taskCount: number } | null} */ (null));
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
          ? `프로젝트 "${item.name}"를 영구 삭제했습니다. 일정은 "프로젝트 없음"으로 남았습니다.`
          : `태그 "${item.name}"을(를) 지웠습니다. 일정에서도 떨어졌습니다.`,
      );
      navigate({ kind: 'all' });
    } catch (err) {
      notify(`지우지 못했습니다. ${err.message}`, { kind: 'error' });
    }
  };

  let headActions;
  if (mode === 'rename') {
    headActions = (
      <NameForm
        label={`${label} 이름`}
        placeholder={`${label} 이름`}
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
  } else {
    headActions = (
      <>
        {kind === 'project' && item && (
          <Select
            label="섹션"
            labelMode="inline"
            className="inline section-pick"
            value={item.sectionId || ''}
            onChange={async (e) => {
              try {
                await window.api.projects.move(id, { sectionId: e.target.value || null });
                dataChanged();
              } catch (err) {
                notify(`프로젝트를 옮기지 못했습니다. ${err.message}`, { kind: 'error' });
              }
            }}
          >
            <option value="">섹션 없음</option>
            {sections.map((sec) => (
              <option key={sec.id} value={sec.id}>
                {sec.name}
              </option>
            ))}
          </Select>
        )}
        <button type="button" className="ghost" onClick={() => setMode('rename')}>
          이름 바꾸기
        </button>
        {kind === 'project' ? (
          <button
            type="button"
            className="danger-ghost"
            onClick={async () => {
              try {
                setUsage(await window.api.projects.usage(id));
              } catch (err) {
                notify(`지우지 못했습니다. ${err.message}`, { kind: 'error' });
              }
            }}
          >
            프로젝트 영구 삭제
          </button>
        ) : (
          <button type="button" className="ghost" onClick={() => setMode('confirm')}>
            {label} 지우기
          </button>
        )}
      </>
    );
  }

  return (
    <>
      <TaskListPage
        title={title}
        scope={kind === 'project' ? { projectId: id } : { tagId: id }}
        headActions={headActions}
      />
      {usage && item && (
        <ConfirmDialog
          title={`"${item.name}" 프로젝트를 영구 삭제할까요?`}
          warning="프로젝트는 보존되지 않고 영구 삭제됩니다. 되돌릴 수 없습니다."
          confirmLabel="영구 삭제"
          onCancel={() => setUsage(null)}
          onConfirm={async () => {
            setUsage(null);
            await remove();
          }}
        >
          <p>
            안의 일정 {usage.taskCount}건은 지우지 않고 남기며, &quot;프로젝트 없음&quot;이 됩니다.
          </p>
        </ConfirmDialog>
      )}
      {mode === 'confirm' && kind === 'tag' && item && (
        <ConfirmDialog
          title={`"${item.name}" 태그를 지울까요?`}
          confirmLabel="지우기"
          onCancel={() => setMode('view')}
          onConfirm={async () => {
            setMode('view');
            await remove();
          }}
        >
          <p>지우면 모든 일정에서 이 태그가 떨어집니다.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
