// 일정 상세 패널(오른쪽). 새 일정 만들기와 고치기를 같이 한다.
import { useEffect, useState } from 'react';
import { DEFAULT_PRIORITY, PRIORITY, TASK_STATUS } from '../../shared/constants.js';
import { isValidDateString } from '../../shared/dates.js';
import { ValidationError } from '../../shared/ipc-result.js';
import { assertDateOrder, normalizeTaskInput } from '../../shared/validation.js';
import { useCategories } from '../hooks/useCategories.js';
import { useLoadedData } from '../hooks/useLoadedData.js';
import { useTaskActions } from '../hooks/useTaskActions.js';
import { useAppState } from '../state/AppState.jsx';
import DatePicker from './ui/DatePicker.jsx';
import Checkbox from './ui/Checkbox.jsx';
import Select from './ui/Select.jsx';
import TextField from './ui/TextField.jsx';
import ErrorNotice from './ErrorNotice.jsx';
import { Skeleton } from './skeleton/Skeleton.jsx';

const EMPTY = {
  title: '',
  status: 'todo',
  priority: DEFAULT_PRIORITY,
  startDate: '',
  dueDate: '',
  description: '',
  projectId: '',
  tagIds: [],
};

/**
 * 저장된 일정을 입력칸 값으로 바꾼다.
 * @param {any} task
 */
const toDraft = (task) => ({
  title: task.title,
  status: task.status,
  priority: task.priority,
  startDate: task.startDate || '',
  dueDate: task.dueDate || '',
  description: task.description || '',
  // 지운 프로젝트는 이름이 오지 않는다 → "프로젝트 없음"으로 보인다(확정 9절 4번).
  projectId: task.projectName ? task.projectId : '',
  tagIds: task.tagIds,
});

/** 상세 양식에 칸이 있는 오류 이름. 나머지(id 등)는 양식 아래 일반 오류로 모은다. */
const FORM_FIELDS = new Set([
  'title',
  'status',
  'priority',
  'startDate',
  'dueDate',
  'projectId',
  'tagIds',
  'description',
]);

/**
 * 오류(화면 검사·메인 검사 모두)를 칸별 오류로 나눈다. 칸이 없는 오류는 `_`(양식 아래)로 모은다.
 * 메인 오류는 preload가 { code, message, fields } 그대로 넘겨 준다(src/shared/ipc-result.js toIpcError).
 * @param {{ message?: string, fields?: Record<string, string> }} err
 * @returns {Record<string, string>}
 */
export function formErrors(err) {
  if (!err?.fields || !Object.keys(err.fields).length)
    return { _: err?.message || '저장하지 못했습니다.' };
  const out = {};
  const rest = [];
  for (const [key, text] of Object.entries(err.fields)) {
    if (FORM_FIELDS.has(key)) out[key] = text;
    else rest.push(text);
  }
  if (rest.length) out._ = rest.join(' ');
  return out;
}

/**
 * 입력칸 값을 저장할 값으로 바꾼다. 문제가 있으면 칸별 안내를 던진다.
 * @param {typeof EMPTY} draft
 */
function draftToInput(draft) {
  const raw = {
    title: draft.title,
    status: draft.status,
    priority: Number(draft.priority),
    startDate: draft.startDate,
    dueDate: draft.dueDate,
    description: draft.description,
    projectId: draft.projectId || null,
    tagIds: draft.tagIds,
  };
  let input;
  try {
    input = normalizeTaskInput(raw);
  } catch (err) {
    // 다른 칸(예: 빈 제목) 오류가 있어도 날짜 순서 오류를 같이 보인다. 한 번 저장으로 고칠 곳을 모두 알린다
    const dates = { startDate: raw.startDate || null, dueDate: raw.dueDate || null };
    const datesValid = [dates.startDate, dates.dueDate].every((d) => !d || isValidDateString(d));
    if (err instanceof ValidationError && datesValid) {
      try {
        assertDateOrder(dates);
      } catch (dateErr) {
        if (dateErr instanceof ValidationError) {
          throw new ValidationError({ ...err.fields, ...dateErr.fields });
        }
      }
    }
    throw err;
  }
  assertDateOrder(input);
  return input;
}

/**
 * 입력 양식. 저장이 막혀도 적은 내용은 그대로 둔다.
 * @param {{ initial: typeof EMPTY, isNew: boolean, task?: any, onSaved: (task: any) => void }} props
 * @returns {import('react').JSX.Element}
 */
function TaskForm({ initial, isNew, task, onSaved }) {
  const { notify, dataChanged } = useAppState();
  const { removeTask } = useTaskActions();
  const { projects, tags } = useCategories();
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setDraft((d) => ({ ...d, [key]: e.target.value }));
  const setValue = (key) => (value) => setDraft((d) => ({ ...d, [key]: value }));
  const toggleTag = (tagId, on) =>
    setDraft((d) => ({
      ...d,
      tagIds: on ? [...d.tagIds, tagId] : d.tagIds.filter((x) => x !== tagId),
    }));

  const submit = async (e) => {
    e.preventDefault();
    let input;
    try {
      input = draftToInput(draft);
    } catch (err) {
      setErrors(formErrors(err));
      return;
    }
    setSaving(true);
    try {
      const saved = isNew
        ? await window.api.tasks.create(input)
        : await window.api.tasks.update(task.id, input);
      setErrors({});
      dataChanged();
      notify(isNew ? '일정을 만들었습니다.' : '저장했습니다.');
      onSaved(saved);
    } catch (err) {
      setErrors(formErrors(err));
    } finally {
      setSaving(false);
    }
  };

  const dateError = errors.startDate || errors.dueDate;
  return (
    <form onSubmit={submit} noValidate aria-label={isNew ? '새 일정' : '일정 상세'}>
      <TextField
        id="d-title"
        label="제목"
        className="field"
        value={draft.title}
        onChange={set('title')}
        error={errors.title}
        autoFocus
      />
      <div className="field">
        <div className="row2">
          <Select
            id="d-status"
            label="상태"
            value={draft.status}
            onChange={set('status')}
            error={errors.status}
          >
            {Object.entries(TASK_STATUS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
          <Select
            id="d-priority"
            label="우선순위"
            value={draft.priority}
            onChange={set('priority')}
            error={errors.priority}
          >
            {Object.entries(PRIORITY).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <div className="field">
        <div className="row2">
          <div>
            <label htmlFor="d-start">시작일</label>
            <DatePicker
              id="d-start"
              label="시작일"
              value={draft.startDate}
              onChange={setValue('startDate')}
              invalid={Boolean(dateError)}
              describedBy={dateError ? 'd-date-error' : undefined}
            />
          </div>
          <div>
            <label htmlFor="d-due">마감일</label>
            <DatePicker
              id="d-due"
              label="마감일"
              value={draft.dueDate}
              onChange={setValue('dueDate')}
              invalid={Boolean(dateError)}
              describedBy={dateError ? 'd-date-error' : undefined}
            />
          </div>
        </div>
        {dateError && (
          <div id="d-date-error" className="field-error">
            {dateError}
          </div>
        )}
      </div>
      <Select
        id="d-project"
        label="프로젝트"
        className="field"
        value={draft.projectId}
        onChange={set('projectId')}
        error={errors.projectId}
      >
        <option value="">프로젝트 없음</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
      <fieldset className="field" aria-describedby={errors.tagIds ? 'd-tags-error' : undefined}>
        <legend className="label">태그</legend>
        {tags.length ? (
          <div className="tag-picks">
            {tags.map((g) => (
              <Checkbox
                key={g.id}
                label={`#${g.name}`}
                checked={draft.tagIds.includes(g.id)}
                onChange={(e) => toggleTag(g.id, e.target.checked)}
              />
            ))}
          </div>
        ) : (
          <p className="meta">태그가 없습니다. 왼쪽 메뉴의 태그 +로 만들 수 있습니다.</p>
        )}
        {errors.tagIds && (
          <div id="d-tags-error" className="field-error">
            {errors.tagIds}
          </div>
        )}
      </fieldset>
      <TextField
        id="d-desc"
        label="설명"
        className="field"
        multiline
        value={draft.description}
        onChange={set('description')}
        placeholder="메모를 자유롭게 적습니다."
        error={errors.description}
      />
      {errors._ && (
        <div className="field-error" role="alert">
          {errors._}
        </div>
      )}
      <div className="detail-actions">
        {isNew ? (
          <span />
        ) : (
          <button type="button" className="danger" onClick={() => removeTask(task)}>
            휴지통으로 옮기기
          </button>
        )}
        <button type="submit" className="primary" disabled={saving}>
          {isNew ? '만들기' : '저장'}
        </button>
      </div>
    </form>
  );
}

/**
 * 상세 패널. 기존 일정은 불러오는 동안 스켈레톤을 보여 준다.
 * @returns {import('react').JSX.Element | null}
 */
export default function TaskDetail() {
  const { selectedTaskId, selectTask, view } = useAppState();
  const isNew = selectedTaskId === 'new';
  // 프로젝트·태그 화면에서 만들면 그 분류를 미리 넣는다.
  const newInitial = {
    ...EMPTY,
    projectId: view.kind === 'project' ? view.id : '',
    tagIds: view.kind === 'tag' ? [view.id] : [],
  };
  const { data, error, showSkeleton, reload } = useLoadedData(
    () => (isNew ? Promise.resolve(null) : window.api.tasks.get(selectedTaskId)),
    [selectedTaskId],
  );

  useEffect(() => {
    const onKey = (e) => {
      // 날짜 팝업 등 안쪽에서 Escape를 처리했으면(preventDefault) 상세는 두고 그것만 닫는다
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // 펼친 선택 상자 목록을 Escape로 닫을 때는 목록만 닫고 상세는 둔다(base-select 목록은 화면 안에 그린다)
      if (e.target instanceof Element && e.target.closest('select')?.matches(':open')) return;
      selectTask(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectTask]);

  let body = null;
  if (isNew) {
    body = <TaskForm key="new" initial={newInitial} isNew onSaved={(t) => selectTask(t.id)} />;
  } else if (showSkeleton) {
    body = (
      <div data-testid="skeleton" aria-hidden="true">
        {[100, 60, 60, 60, 180].map((h, i) => (
          <div className="field" key={i}>
            <Skeleton width="30%" />
            <Skeleton height={i === 4 ? h : 30} />
          </div>
        ))}
      </div>
    );
  } else if (error) {
    body = <ErrorNotice error={error} onRetry={reload} />;
  } else if (data && data.id === selectedTaskId) {
    body = (
      <TaskForm
        key={data.id + data.updatedAt}
        initial={toDraft(data)}
        isNew={false}
        task={data}
        onSaved={() => reload()}
      />
    );
  }

  return (
    <aside className="detail" aria-label="일정 상세" aria-busy={showSkeleton}>
      <h2>
        {isNew ? '새 일정' : '일정 상세'}
        <button type="button" className="ghost" onClick={() => selectTask(null)}>
          닫기
        </button>
      </h2>
      {body}
    </aside>
  );
}
