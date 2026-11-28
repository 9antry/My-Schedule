// 설정 화면: 백업 파일로 내보내기·되살리기, 자동 백업, 앱 정보(승인된 프로토타입 B).
import { Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AUTO_BACKUP_KEEP, BACKUP_ERRORS, BACKUP_EXT } from '../../shared/constants.js';
import ErrorNotice from '../components/ErrorNotice.jsx';
import { Skeleton } from '../components/skeleton/Skeleton.jsx';
import { useLoadedData } from '../hooks/useLoadedData.js';
import { useAppState } from '../state/AppState.jsx';

/** 되살릴 수 없는 파일 안내(제목, 본문) */
const REJECT_TEXT = {
  [BACKUP_ERRORS.BROKEN]: [
    '이 파일은 열 수 없습니다.',
    '파일이 깨졌거나 저장이 끝나지 않은 파일입니다. 지금 데이터는 바꾸지 않았습니다. 다른 백업 파일을 골라 주세요.',
  ],
  [BACKUP_ERRORS.FOREIGN]: [
    'My-Schedule 백업 파일이 아닙니다.',
    `지금 데이터는 바꾸지 않았습니다. .${BACKUP_EXT} 파일을 골라 주세요.`,
  ],
  [BACKUP_ERRORS.TOO_NEW]: [
    '더 새 버전 앱에서 만든 백업입니다.',
    '이 앱으로는 되살릴 수 없습니다. 앱을 새 버전으로 설치한 뒤 다시 시도해 주세요. 지금 데이터는 바꾸지 않았습니다.',
  ],
};

const KEEP_OPTIONS = Array.from(
  { length: AUTO_BACKUP_KEEP.max - AUTO_BACKUP_KEEP.min + 1 },
  (_, i) => AUTO_BACKUP_KEEP.min + i,
);

/**
 * ISO 시각을 '11월 28일 오전 9:00'으로 보여 준다.
 * @param {string} iso
 * @returns {string}
 */
function formatDateTime(iso) {
  const d = new Date(iso);
  const h = d.getHours();
  const ampm = h < 12 ? '오전' : '오후';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${ampm} ${h12}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * 파일 크기를 KB·MB로 보여 준다.
 * @param {number} bytes
 * @returns {string}
 */
function formatSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
  return `${Math.max(1, Math.round(bytes / 1024))}KB`;
}

/**
 * 결과 안내. 성공은 초록 줄, 실패는 빨간 줄.
 * @param {{ result: { kind: 'ok' | 'fail' | 'info', title?: string, body?: string, path?: string, pathLabel?: string } | null }} props
 */
function ResultNotice({ result }) {
  if (!result) return null;
  return (
    <div
      className={`result ${result.kind === 'info' ? '' : result.kind}`}
      role={result.kind === 'fail' ? 'alert' : 'status'}
    >
      {result.title && <strong>{result.title}</strong>}
      {result.body}
      {result.path && (
        <span className="path">
          {result.pathLabel ? `${result.pathLabel}: ` : ''}
          {result.path}
        </span>
      )}
    </div>
  );
}

/**
 * 되살리기 확인 창. 기본 포커스는 "취소", Esc로 닫는다. 되살리는 중에는 닫지 않는다.
 * @param {{ info: any, running: boolean, onCancel: () => void, onConfirm: () => void }} props
 */
function RestoreDialog({ info, running, onCancel, onConfirm }) {
  const cancelRef = useRef(null);
  const confirmRef = useRef(null);

  useEffect(() => {
    if (!running) cancelRef.current?.focus();
  }, [running]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !running) onCancel();
      // 두 버튼 사이에서만 Tab이 돈다.
      if (e.key === 'Tab' && !running) {
        const [first, last] = [cancelRef.current, confirmRef.current];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [running, onCancel]);

  if (running) {
    return (
      <div className="backdrop">
        <div className="dialog" role="alertdialog" aria-modal="true" aria-label="되살리는 중">
          <h3>되살리는 중…</h3>
          <p className="progress">
            지금 데이터를 백업하고 파일을 바꾸고 있습니다. 앱을 끄지 마세요.
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="backdrop">
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="restore-dialog-title"
        aria-describedby="restore-dialog-desc"
      >
        <h3 id="restore-dialog-title">지금 데이터를 이 백업으로 바꿀까요?</h3>
        <p id="restore-dialog-desc">
          지금 있는 업무·프로젝트·태그가 백업 시점의 내용으로 바뀝니다. 바꾸기 전에 지금 데이터를
          자동으로 백업해 둡니다.
        </p>
        <dl>
          <dt>고른 파일</dt>
          <dd>{info.name}</dd>
          <dt>백업 시점</dt>
          <dd>
            {formatDateTime(info.backupAt)} · 업무 {info.taskCount}건
          </dd>
          {info.needsMigration && (
            <>
              <dt>안내</dt>
              <dd>옛 버전 백업이라 되살린 뒤 최신 구조로 맞춥니다.</dd>
            </>
          )}
        </dl>
        <div className="buttons">
          <button type="button" className="ghost" ref={cancelRef} onClick={onCancel}>
            취소
          </button>
          <button type="button" className="danger-button" ref={confirmRef} onClick={onConfirm}>
            되살리기
          </button>
        </div>
      </div>
    </div>
  );
}

const THEME_OPTIONS = [
  { value: 'light', label: '라이트', Icon: Sun },
  { value: 'dark', label: '다크', Icon: Moon },
  { value: 'system', label: '시스템 따르기', Icon: Monitor },
];

/** 화면 모드(라이트·다크·시스템 따르기). 고르면 바로 바뀌고 다시 켜도 유지된다. */
function ThemeBlock() {
  const { notify } = useAppState();
  const { data } = useLoadedData(() => window.api.ui.getPrefs(), []);
  const [picked, setPicked] = useState(/** @type {string | null} */ (null));
  const theme = picked ?? data?.theme ?? 'system';

  const choose = async (value) => {
    setPicked(value);
    try {
      await window.api.ui.setPref('theme', value);
    } catch (err) {
      setPicked(null);
      notify(`화면 모드를 바꾸지 못했습니다. ${err.message}`);
    }
  };

  return (
    <section className="block" aria-labelledby="h-theme">
      <h2 id="h-theme">화면 모드</h2>
      <p>라이트·다크를 고르거나 Windows 설정을 따릅니다.</p>
      <div className="segmented" role="radiogroup" aria-labelledby="h-theme">
        {THEME_OPTIONS.map(({ value, label, Icon }) => (
          <label key={value} className="segment">
            <input
              type="radio"
              name="theme"
              value={value}
              checked={theme === value}
              disabled={!data}
              onChange={() => choose(value)}
            />
            <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
            {label}
          </label>
        ))}
      </div>
    </section>
  );
}

/**
 * 저장·열기 창을 처음 여는 폴더 안내
 * @param {{ lastDir: string | null | undefined }} props
 */
function FolderNote({ lastDir }) {
  if (lastDir === undefined) return null;
  return (
    <p className="folder-note" data-testid="last-dir">
      {lastDir ? `최근 사용한 폴더: ${lastDir}` : '처음에는 문서 폴더에서 엽니다.'}
    </p>
  );
}

/**
 * 백업 파일로 내보내기
 * @param {{ lastDir: string | null | undefined, onFolderUsed: () => void }} props
 */
function ExportBlock({ lastDir, onFolderUsed }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const onExport = async () => {
    setBusy(true);
    setResult({ kind: 'info', body: <span className="progress">저장하는 중…</span> });
    try {
      const saved = await window.api.backup.exportFile();
      if (saved) onFolderUsed();
      setResult(
        saved ? { kind: 'ok', title: '백업 파일을 저장했습니다.', path: saved.file } : null,
      );
    } catch (err) {
      setResult({ kind: 'fail', title: '백업 파일을 저장하지 못했습니다.', body: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="block" aria-labelledby="h-export">
      <h2 id="h-export">백업 파일로 내보내기</h2>
      <p>
        모든 업무·프로젝트·태그(휴지통 포함)를 파일 하나(.{BACKUP_EXT})로 저장합니다. 다른 PC나 새로
        설치한 앱에서 이 파일로 되살릴 수 있습니다.
      </p>
      <div className="actions">
        <button type="button" className="primary" onClick={onExport} disabled={busy}>
          저장 위치 골라 내보내기…
        </button>
      </div>
      <FolderNote lastDir={lastDir} />
      <div aria-live="polite">
        <ResultNotice result={result} />
      </div>
    </section>
  );
}

/**
 * 자동 백업 설정과 목록
 * @param {{ onRestore: (name: string) => void }} props
 */
function AutoBackupBlock({ onRestore }) {
  const { dataVersion } = useAppState();
  const { data, error, showSkeleton, reload } = useLoadedData(
    () => window.api.backup.autoStatus(),
    [dataVersion],
  );
  const [notice, setNotice] = useState(null);
  // 저장 응답을 기다리지 않고 바로 바뀐 값을 보여 준다. 실패하면 되돌린다.
  const [pending, setPending] = useState(null);
  // 마지막으로 저장에 성공한 값. 목록을 다시 불러오기 전에도 이 값을 보여 준다.
  const [saved, setSaved] = useState(null);
  const enabled = pending?.enabled ?? saved?.enabled ?? data?.enabled ?? true;
  const keep = pending?.keep ?? saved?.keep ?? data?.keep ?? AUTO_BACKUP_KEEP.default;

  const change = async (patch) => {
    setPending((p) => ({ ...p, ...patch }));
    try {
      const next = await window.api.backup.setAuto(patch);
      setSaved(next);
      if ('keep' in patch) {
        const extra = (data?.items.length ?? 0) + 1 - next.keep;
        setNotice({
          kind: 'info',
          body:
            `보관 개수를 ${next.keep}개로 바꿨습니다.` +
            (extra > 0 ? ` 다음 자동 백업 때 가장 오래된 자동 백업 ${extra}개를 정리합니다.` : ''),
        });
      } else {
        setNotice(null);
      }
      reload();
    } catch (err) {
      setNotice({ kind: 'fail', title: '설정을 바꾸지 못했습니다.', body: err.message });
    } finally {
      setPending(null);
    }
  };

  let list = null;
  if (showSkeleton) {
    list = (
      <ul
        className="rows backup-rows"
        data-testid="skeleton"
        aria-label="자동 백업 목록 불러오는 중"
      >
        {[0, 1, 2].map((i) => (
          <li key={i} className="backup-row" aria-hidden="true">
            <Skeleton width="60%" />
            <Skeleton width="60%" />
            <Skeleton width="70px" />
          </li>
        ))}
      </ul>
    );
  } else if (error) {
    list = <ErrorNotice error={error} onRetry={reload} />;
  } else if (data) {
    list = (
      <>
        {!enabled && (
          <div className="empty">
            자동 백업이 꺼져 있습니다. 이미 만든 자동 백업은 그대로 남아 있습니다.
          </div>
        )}
        {data.items.length ? (
          <ul className="rows backup-rows" aria-label="자동 백업 목록">
            {data.items.map((b) => (
              <li key={b.name} className="backup-row">
                <span>
                  {formatDateTime(b.at)}
                  <span className="meta"> · {b.name}</span>
                </span>
                <span className="meta">{formatSize(b.size)}</span>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => onRestore(b.name)}
                  aria-label={`${formatDateTime(b.at)} 자동 백업으로 되살리기`}
                >
                  이 백업으로 되살리기
                </button>
              </li>
            ))}
          </ul>
        ) : (
          enabled && (
            <div className="empty">
              아직 자동 백업이 없습니다. 앱을 다시 켜면 처음 자동 백업을 만듭니다.
            </div>
          )
        )}
      </>
    );
  }

  return (
    <section className="block" aria-labelledby="h-auto">
      <h2 id="h-auto">자동 백업</h2>
      <p>
        앱을 켤 때와 켜 둔 동안 하루에 한 번 자동으로 백업합니다. 정한 개수를 넘으면 가장 오래된
        자동 백업부터 지웁니다. 직접 저장한 백업 파일과 되살리기·업데이트 전 백업은 지우지 않습니다.
      </p>
      <div className="settings-row">
        <label>
          <input
            type="checkbox"
            checked={enabled}
            disabled={!data}
            onChange={(e) => change({ enabled: e.target.checked })}
          />{' '}
          자동 백업 켜기
        </label>
        <label>
          보관 개수
          <select
            value={keep}
            disabled={!data}
            onChange={(e) => change({ keep: Number(e.target.value) })}
          >
            {KEEP_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}개
              </option>
            ))}
          </select>
        </label>
      </div>
      {data?.lastError && (
        <ResultNotice
          result={{
            kind: 'fail',
            title: '최근 자동 백업을 만들지 못했습니다.',
            body: `${formatDateTime(data.lastError.at)} · ${data.lastError.message}`,
          }}
        />
      )}
      <div aria-live="polite">
        <ResultNotice result={notice} />
      </div>
      <h3 className="sub-head">자동 백업 목록</h3>
      <div aria-busy={showSkeleton}>{list}</div>
    </section>
  );
}

/** 앱 정보 */
function AppInfoBlock() {
  const { data, error, showSkeleton, reload } = useLoadedData(() => window.api.app.getInfo(), []);

  let body = null;
  if (showSkeleton) {
    body = (
      <dl className="info-list" data-testid="skeleton" aria-hidden="true">
        <dt>앱 버전</dt>
        <dd>
          <Skeleton width="80px" />
        </dd>
        <dt>데이터 위치</dt>
        <dd>
          <Skeleton width="320px" />
        </dd>
      </dl>
    );
  } else if (error) {
    body = <ErrorNotice error={error} onRetry={reload} />;
  } else if (data) {
    body = (
      <dl className="info-list">
        <dt>앱 버전</dt>
        <dd data-testid="app-version">{data.version}</dd>
        <dt>데이터 위치</dt>
        <dd data-testid="data-dir">{data.dataDir}</dd>
      </dl>
    );
  }
  return (
    <section className="block settings" aria-labelledby="h-info" aria-busy={showSkeleton}>
      <h2 id="h-info">앱 정보</h2>
      {body}
    </section>
  );
}

/**
 * @returns {import('react').JSX.Element}
 */
export default function SettingsPage() {
  const { dataChanged, selectTask } = useAppState();
  const restoreRef = useRef(null);
  // 저장·열기 창을 처음 여는 폴더. 내보내기·파일 고르기를 하면 다시 읽는다.
  const [folderVersion, setFolderVersion] = useState(0);
  const { data: lastDir } = useLoadedData(
    () => window.api.backup.autoStatus().then((s) => s.lastDir),
    [folderVersion],
  );
  const onFolderUsed = () => setFolderVersion((v) => v + 1);
  // idle → checking → confirm → running → idle(결과)
  const [phase, setPhase] = useState('idle');
  const [info, setInfo] = useState(null);
  const [result, setResult] = useState(null);

  /**
   * 되살릴 파일을 고르고(또는 자동 백업 하나를) 검사한다.
   * @param {string} [autoName]
   */
  const startRestore = async (autoName) => {
    if (autoName) restoreRef.current?.scrollIntoView({ block: 'start' });
    setPhase('checking');
    setResult({ kind: 'info', body: <span className="progress">파일을 확인하는 중…</span> });
    try {
      const checked = autoName
        ? await window.api.backup.inspectAuto(autoName)
        : await window.api.backup.pickRestoreFile();
      if (!autoName) onFolderUsed();
      setResult(null);
      if (!checked) {
        setPhase('idle');
        return;
      }
      setInfo(checked);
      setPhase('confirm');
    } catch (err) {
      if (!autoName) onFolderUsed();
      const [title, body] = REJECT_TEXT[err.code] || ['파일을 확인하지 못했습니다.', err.message];
      setResult({ kind: 'fail', title, body });
      setPhase('idle');
    }
  };

  const runRestore = async () => {
    setPhase('running');
    try {
      const r = await window.api.backup.restore(info.token);
      setResult(
        r.restored
          ? {
              kind: 'ok',
              title: '백업 파일로 되살렸습니다.',
              body: '화면을 새로 불러왔습니다. 되살리기 전 데이터는 따로 보관했습니다.',
              pathLabel: '되살리기 전 백업',
              path: r.preRestoreFile,
            }
          : {
              kind: 'fail',
              title: '되살리지 못했습니다.',
              body: r.message,
              pathLabel: '되살리기 전 백업',
              path: r.preRestoreFile,
            },
      );
      if (r.restored) {
        selectTask(null);
        dataChanged();
      }
    } catch (err) {
      const [title, body] = REJECT_TEXT[err.code] || ['되살리지 못했습니다.', err.message];
      setResult({ kind: 'fail', title, body });
    } finally {
      setInfo(null);
      setPhase('idle');
    }
  };

  return (
    <>
      <div className="page-head">
        <h1>설정</h1>
      </div>
      <ThemeBlock />
      <ExportBlock lastDir={lastDir} onFolderUsed={onFolderUsed} />
      <section className="block" aria-labelledby="h-restore" ref={restoreRef}>
        <h2 id="h-restore">백업 파일로 되살리기</h2>
        <p>
          고른 백업 파일의 내용으로 지금 데이터를 바꿉니다. 바꾸기 전에 지금 데이터를 자동으로
          백업해 두므로, 잘못 골랐을 때 그 백업으로 돌아갈 수 있습니다.
        </p>
        <div className="actions">
          <button
            type="button"
            className="ghost"
            onClick={() => startRestore()}
            disabled={phase !== 'idle'}
          >
            백업 파일 고르기…
          </button>
        </div>
        <FolderNote lastDir={lastDir} />
        <div aria-live="polite">
          <ResultNotice result={result} />
        </div>
      </section>
      <AutoBackupBlock onRestore={(name) => phase === 'idle' && startRestore(name)} />
      <AppInfoBlock />
      {(phase === 'confirm' || phase === 'running') && info && (
        <RestoreDialog
          info={info}
          running={phase === 'running'}
          onCancel={() => {
            setInfo(null);
            setPhase('idle');
          }}
          onConfirm={runRestore}
        />
      )}
    </>
  );
}
