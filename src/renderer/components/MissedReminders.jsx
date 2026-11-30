// "오늘" 화면 맨 위의 지난 알림 목록(v0.2 7단계, 계획 4.3).
// 앱이 꺼져 있던 동안(또는 절전 중) 지난 알림을 모아 보이고, 열기·10분 뒤 다시·확인·모두 확인을 둔다.
// 확인한 줄은 이 화면을 떠날 때까지 흐리게 남기고, 미룬 줄은 "HH:mm에 다시 알림"으로 남긴다.
// 프로토타입: prototypes/v02-reminders/preview-sample.html "오늘 · 지난 알림 목록"(승인 844957f)
import { useState } from 'react';
import { formatMonthDay } from '../../shared/dates.js';
import { whenLabel } from '../../shared/reminders.js';
import { useLoadedData } from '../hooks/useLoadedData.js';
import { useReminderSettings } from '../hooks/useReminderSettings.js';
import { useAppState } from '../state/AppState.jsx';
import ErrorNotice from './ErrorNotice.jsx';

/**
 * 일정 종류 설명: "10:00 시작", "종일", "3월 6일 마감"
 * @param {any} m
 */
function kindText(m) {
  if (m.kind === 'due') return `${formatMonthDay(m.dueDate)} 마감`;
  if (m.allDay) return `${formatMonthDay(m.startAt.slice(0, 10))} 종일`;
  return `${m.startAt.slice(11, 16)} 시작`;
}

/**
 * @param {{ today: string }} props
 * @returns {import('react').JSX.Element | null}
 */
export default function MissedReminders({ today }) {
  const { dataVersion, dataChanged, notify, selectTask } = useAppState();
  const { settings } = useReminderSettings();
  const { data, error, reload } = useLoadedData(() => window.api.reminders.missed(), [dataVersion]);
  // 이 화면에서 확인한 줄(흐리게 남긴다)
  const [seen, setSeen] = useState(/** @type {Record<string, any>} */ ({}));
  // 이 화면에서 미룬 줄(다시 알릴 시각과 함께 남긴다)
  const [snoozed, setSnoozed] = useState(/** @type {Record<string, any>} */ ({}));

  const snooze = async (m) => {
    try {
      const r = await window.api.reminders.snooze(m.id);
      setSnoozed((s) => ({ ...s, [m.id]: { ...m, snoozeUntil: r.snoozeUntil } }));
    } catch (err) {
      notify(`다시 알림을 걸지 못했습니다. ${err.message}`, { kind: 'error' });
    }
  };

  const markSeen = async (items) => {
    if (!items.length) return;
    setSeen((s) => ({ ...s, ...Object.fromEntries(items.map((m) => [m.id, m])) }));
    try {
      await window.api.reminders.markSeen(items.map((m) => m.id));
      dataChanged();
    } catch (err) {
      setSeen((s) => {
        const rest = { ...s };
        for (const m of items) delete rest[m.id];
        return rest;
      });
      notify(`확인 표시를 하지 못했습니다. ${err.message}`, { kind: 'error' });
    }
  };

  const open = (m) => {
    selectTask(m.taskId, m.open ? { occurrence: m.open } : null);
    markSeen([m]);
  };

  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return null;
  const pending = data.filter((m) => !seen[m.id] && !snoozed[m.id]);
  const rows = [...pending, ...Object.values(seen), ...Object.values(snoozed)].sort((a, b) =>
    a.fireAt < b.fireAt ? -1 : a.fireAt > b.fireAt ? 1 : 0,
  );
  if (!rows.length) return null;

  return (
    <section className="missed" aria-label="지난 알림">
      <div className="missed-head">
        <span>
          <b>지난 알림 {pending.length}건</b> · 앱이 꺼져 있던 동안(최근 {settings.lookbackDays}일)
          지난 알림입니다.
        </span>
        {pending.length > 0 && (
          <button type="button" className="ghost small" onClick={() => markSeen(pending)}>
            모두 확인
          </button>
        )}
      </div>
      <ul className="missed-rows">
        {rows.map((m) => {
          const done = Boolean(seen[m.id]);
          const later = snoozed[m.id];
          return (
            <li key={m.id} className={done ? 'missed-row seen' : 'missed-row'}>
              <span className="when">{whenLabel(m.fireAt, today)}</span>
              <span className="title">
                {m.title}
                <span className="kind">{kindText(m)}</span>
              </span>
              <span className="acts">
                {later ? (
                  <span className="snoozed">{later.snoozeUntil.slice(11, 16)}에 다시 알림</span>
                ) : done ? (
                  <span className="meta">확인함</span>
                ) : (
                  <>
                    <button
                      type="button"
                      className="small"
                      onClick={() => open(m)}
                      aria-label={`${m.title} 열기`}
                    >
                      열기
                    </button>
                    <button
                      type="button"
                      className="small"
                      onClick={() => snooze(m)}
                      aria-label={`${m.title} 10분 뒤 다시`}
                    >
                      10분 뒤 다시
                    </button>
                    <button
                      type="button"
                      className="ghost small"
                      onClick={() => markSeen([m])}
                      aria-label={`${m.title} 확인`}
                    >
                      확인
                    </button>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
