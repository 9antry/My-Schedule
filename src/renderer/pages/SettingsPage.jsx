// 설정 화면: 백업 파일로 내보내기·되살리기, 자동 백업, 앱 정보(승인된 프로토타입 B).
import { Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AUTO_BACKUP_KEEP, BACKUP_ERRORS, BACKUP_EXT } from '../../shared/constants.js';
import ErrorNotice from '../components/ErrorNotice.jsx';
import UpdateCheck from '../components/UpdateCheck.jsx';
import Checkbox from '../components/ui/Checkbox.jsx';
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx';
import Dialog from '../components/ui/Dialog.jsx';
import Select from '../components/ui/Select.jsx';
import Switch from '../components/ui/Switch.jsx';
import { Skeleton } from '../components/skeleton/Skeleton.jsx';
import { useLoadedData } from '../hooks/useLoadedData.js';
import { useReminderSettings } from '../hooks/useReminderSettings.js';
import { formatMonthDay } from '../../shared/dates.js';
import { formatLead } from '../../shared/reminders.js';
import { dateOf, timeOf } from '../../shared/time.js';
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
 * 되살리기 확인 창(공용 ConfirmDialog). 기본 포커스는 "취소", Escape로 닫는다.
 * 되살리는 중에는 진행 안내 창으로 바뀌고 Escape로도 닫지 않는다.
 * @param {{ info: any, running: boolean, onCancel: () => void, onConfirm: () => void }} props
 */
function RestoreDialog({ info, running, onCancel, onConfirm }) {
  if (running) {
    return (
      <Dialog
        role="alertdialog"
        tone="danger"
        title="되살리는 중…"
        description={
          <p className="progress">
            지금 데이터를 백업하고 파일을 바꾸고 있습니다. 앱을 끄지 마세요.
          </p>
        }
      />
    );
  }
  return (
    <ConfirmDialog
      title="지금 데이터를 이 백업으로 바꿀까요?"
      confirmLabel="되살리기"
      onCancel={onCancel}
      onConfirm={onConfirm}
      details={
        <dl>
          <dt>고른 파일</dt>
          <dd>{info.name}</dd>
          <dt>백업 시점</dt>
          <dd>
            {formatDateTime(info.backupAt)} · 일정 {info.taskCount}건
          </dd>
          {info.needsMigration && (
            <>
              <dt>안내</dt>
              <dd>옛 버전 백업이라 되살린 뒤 최신 구조로 맞춥니다.</dd>
            </>
          )}
        </dl>
      }
    >
      <p>
        지금 있는 일정·프로젝트·태그가 백업 시점의 내용으로 바뀝니다. 바꾸기 전에 지금 데이터를
        자동으로 백업해 둡니다.
      </p>
    </ConfirmDialog>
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
      notify(`화면 모드를 바꾸지 못했습니다. ${err.message}`, { kind: 'error' });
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
        모든 일정·프로젝트·태그(휴지통 포함)를 파일 하나(.{BACKUP_EXT})로 저장합니다. 다른 PC나 새로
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
        <Checkbox
          label="자동 백업 켜기"
          checked={enabled}
          disabled={!data}
          onChange={(e) => change({ enabled: e.target.checked })}
        />
        <Select
          label="보관 개수"
          labelMode="inline"
          value={keep}
          disabled={!data}
          onChange={(e) => change({ keep: Number(e.target.value) })}
        >
          {KEEP_OPTIONS.map((n) => (
            <option key={n} value={n}>
              {n}개
            </option>
          ))}
        </Select>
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

/** 시간 일정 기본 미리 알림 선택지(분) */
const EVENT_MINUTES = [0, 5, 10, 15, 30, 60, 1440];
/** 지난 알림 찾는 범위(일) */
const LOOKBACK_DAYS = [1, 3, 7, 14, 30];

/**
 * 다음 알림 줄 문구. 예: "다음 알림: 12월 2일 09:50 주간 회의"
 * @param {{ fireAt: string, title: string } | null | undefined} next
 */
function nextLine(next) {
  if (!next) return '앞으로 48시간 안에 울릴 알림이 없습니다.';
  return `다음 알림: ${formatMonthDay(dateOf(next.fireAt))} ${timeOf(next.fireAt)} ${next.title}`;
}

/**
 * 설정 한 줄: 왼쪽에 이름·설명, 오른쪽에 칸. 켬·끔 줄(Switch)과 모양을 맞춘다.
 * @param {{ id: string, label: string, desc: string, children: import('react').ReactNode }} props
 */
function SettingLine({ id, label, desc, children }) {
  return (
    <div className="ui-switch-row">
      <span className="ui-switch-text">
        <label htmlFor={id}>{label}</label>
        <span id={`${id}-desc`} className="ui-switch-desc">
          {desc}
        </span>
      </span>
      {children}
    </div>
  );
}

/**
 * 알림 설정(v0.2 5단계). 바꾸면 바로 저장한다(자동 백업 칸과 같이 먼저 보이고 실패하면 되돌린다).
 * 프로토타입: prototypes/v02-reminders/preview-sample.html "설정 · 알림 칸"
 */
function ReminderBlock() {
  const { dataChanged, dataVersion } = useAppState();
  const { settings, loaded } = useReminderSettings();
  const [pending, setPending] = useState(null);
  const [notice, setNotice] = useState(null);
  // 시각 칸은 입력하는 동안 화면 값만 바꾸고, 형식이 맞으면 저장한다
  const [times, setTimes] = useState({ dueTime: null, allDayTime: null });
  const [next, setNext] = useState(undefined);
  const s = { ...settings, ...pending };

  useEffect(() => {
    let alive = true;
    window.api.reminders.next().then(
      (v) => alive && setNext(v),
      () => alive && setNext(null),
    );
    return () => {
      alive = false;
    };
  }, [dataVersion]);

  const change = async (patch) => {
    setPending((p) => ({ ...p, ...patch }));
    try {
      await window.api.reminders.setSettings(patch);
      setNotice(null);
      dataChanged();
    } catch (err) {
      setNotice({ kind: 'fail', title: '알림 설정을 바꾸지 못했습니다.', body: err.message });
    } finally {
      setPending((p) => {
        if (!p) return null;
        const rest = { ...p };
        for (const k of Object.keys(patch)) delete rest[k];
        return Object.keys(rest).length ? rest : null;
      });
    }
  };

  const changeTime = (key) => (e) => {
    const value = e.target.value;
    setTimes((t) => ({ ...t, [key]: value }));
    if (/^\d{2}:\d{2}$/.test(value)) {
      change({ [key]: value }).then(() => setTimes((t) => ({ ...t, [key]: null })));
    }
  };

  return (
    <section className="block" aria-labelledby="h-reminder">
      <h2 id="h-reminder">알림</h2>
      <div className="setting-lines" role="group" aria-label="알림 설정">
        <Switch
          id="r-enabled"
          label="알림 받기"
          description="일정 시작 전, 할 일 마감 날에 Windows 알림을 띄웁니다."
          checked={s.enabled}
          onChange={(on) => loaded && change({ enabled: on })}
        />
        <SettingLine
          id="r-event"
          label="시간 일정 기본 미리 알림"
          desc="일정마다 따로 정하지 않은 시간·종일 일정에 씁니다."
        >
          <select
            id="r-event"
            aria-describedby="r-event-desc"
            value={s.eventMinutes}
            disabled={!loaded || !s.enabled}
            onChange={(e) => change({ eventMinutes: Number(e.target.value) })}
          >
            {EVENT_MINUTES.map((m) => (
              <option key={m} value={m}>
                {m === 0 ? '정시' : `${formatLead(m)} 전`}
              </option>
            ))}
          </select>
        </SettingLine>
        <SettingLine
          id="r-due"
          label="할 일 마감 알림 시각"
          desc='마감일 이 시각에 알립니다(일정에서 "1일 전"을 고르면 전날 이 시각).'
        >
          <input
            id="r-due"
            type="time"
            aria-describedby="r-due-desc"
            value={times.dueTime ?? s.dueTime}
            disabled={!loaded || !s.enabled}
            onChange={changeTime('dueTime')}
          />
        </SettingLine>
        <SettingLine
          id="r-allday"
          label="종일 일정 기준 시각"
          desc="종일 일정은 시작일 이 시각에서 미리 알림 시간을 뺍니다."
        >
          <input
            id="r-allday"
            type="time"
            aria-describedby="r-allday-desc"
            value={times.allDayTime ?? s.allDayTime}
            disabled={!loaded || !s.enabled}
            onChange={changeTime('allDayTime')}
          />
        </SettingLine>
        <Switch
          id="r-sound"
          label="알림 소리"
          description="Windows 기본 알림 소리를 냅니다."
          checked={s.sound}
          onChange={(on) => loaded && change({ sound: on })}
        />
        <SettingLine
          id="r-lookback"
          label="지난 알림 찾는 범위"
          desc="앱이 꺼져 있던 동안 지난 알림을 켤 때 이만큼까지 모아 보여 줍니다."
        >
          <select
            id="r-lookback"
            aria-describedby="r-lookback-desc"
            value={s.lookbackDays}
            disabled={!loaded}
            onChange={(e) => change({ lookbackDays: Number(e.target.value) })}
          >
            {LOOKBACK_DAYS.map((d) => (
              <option key={d} value={d}>
                최근 {d}일
              </option>
            ))}
          </select>
        </SettingLine>
      </div>
      <p className="next-reminder" aria-live="polite" data-testid="next-reminder">
        {s.enabled
          ? next === undefined
            ? ' '
            : nextLine(next)
          : '알림을 끄면 시간이 되어도 알림이 뜨지 않습니다. 지난 알림도 모으지 않습니다.'}
      </p>
      <div aria-live="polite">
        <ResultNotice result={notice} />
      </div>
    </section>
  );
}

/**
 * 창과 시작: 창 닫기(X) 동작(v0.2 6단계), PC를 켤 때 자동 실행(9단계, 설치본에서만).
 * 프로토타입: prototypes/v02-reminders/preview-sample.html "설정 · 알림 칸"의 "창과 시작"
 */
function WindowBlock() {
  const { data, error, reload } = useLoadedData(() => window.api.appWindow.getPrefs(), []);
  // 저장 응답을 기다리지 않고 바로 보이고(pending), 실패하면 되돌린다
  const [pending, setPending] = useState(/** @type {Record<string, boolean>} */ ({}));
  const [saved, setSaved] = useState(null);
  const [notice, setNotice] = useState(null);
  const prefs = { closeToTray: true, openAtLogin: false, canSetLogin: false, ...data, ...saved };
  const closeToTray = pending.closeToTray ?? prefs.closeToTray;
  const openAtLogin = pending.openAtLogin ?? prefs.openAtLogin;

  const change = async (key, value) => {
    setPending((p) => ({ ...p, [key]: value }));
    try {
      setSaved(await window.api.appWindow.setPref(key, value));
      setNotice(null);
    } catch (err) {
      setNotice({ kind: 'fail', title: '창과 시작 설정을 바꾸지 못했습니다.', body: err.message });
    } finally {
      setPending((p) => {
        const rest = { ...p };
        delete rest[key];
        return rest;
      });
    }
  };

  return (
    <section className="block" aria-labelledby="h-window">
      <h2 id="h-window">창과 시작</h2>
      {error ? (
        <ErrorNotice error={error} onRetry={reload} />
      ) : (
        <div className="setting-lines">
          <div
            className="ui-switch-row close-choice"
            role="radiogroup"
            aria-labelledby="w-close-label"
            aria-describedby="w-close-desc"
          >
            <span className="ui-switch-text">
              <span id="w-close-label" className="close-label">
                창을 닫으면(X)
              </span>
              <span id="w-close-desc" className="ui-switch-desc">
                {closeToTray
                  ? '창만 숨기고 알림은 계속 받습니다. 끝내려면 트레이 아이콘의 "종료"를 누르세요.'
                  : '앱을 끝냅니다. 앱이 꺼져 있는 동안에는 알림이 뜨지 않습니다(다음에 켤 때 지난 알림으로 보여 줍니다).'}
              </span>
            </span>
            <span className="radios">
              <label>
                <input
                  type="radio"
                  name="close-action"
                  checked={closeToTray}
                  disabled={!data}
                  onChange={() => change('closeToTray', true)}
                />
                트레이로 숨김
              </label>
              <label>
                <input
                  type="radio"
                  name="close-action"
                  checked={!closeToTray}
                  disabled={!data}
                  onChange={() => change('closeToTray', false)}
                />
                앱 종료
              </label>
            </span>
          </div>
          <Switch
            id="w-login"
            label="PC를 켤 때 자동으로 실행"
            description={
              prefs.canSetLogin || !data
                ? '켜면 로그인할 때 창 없이 트레이에서 시작해 알림을 받습니다.'
                : '켜면 로그인할 때 창 없이 트레이에서 시작해 알림을 받습니다. 개발 실행에서는 바꿀 수 없고 설치된 앱에서만 됩니다.'
            }
            checked={openAtLogin}
            disabled={!data || !prefs.canSetLogin}
            onChange={(on) => change('openAtLogin', on)}
          />
        </div>
      )}
      <div aria-live="polite">
        <ResultNotice result={notice} />
      </div>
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
  // 업데이트 확인은 앱 정보를 못 읽어도 쓸 수 있게 따로 둔다
  return (
    <section className="block settings" aria-labelledby="h-info" aria-busy={showSkeleton}>
      <h2 id="h-info">앱 정보</h2>
      {body}
      <UpdateCheck />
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
      <ReminderBlock />
      <WindowBlock />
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
