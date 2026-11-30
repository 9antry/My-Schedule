// 채널별 IPC 처리기 목록. 입력 검사는 저장소가 shared/validation.js로 한다.
import { randomUUID } from 'node:crypto';
import { IPC } from '../../shared/constants.js';
import { addDays, isValidDateString } from '../../shared/dates.js';
import { NotFoundError, ValidationError } from '../../shared/ipc-result.js';
import {
  createProjectRepository,
  createSectionRepository,
  createTagRepository,
} from '../db/repositories/categories.js';
import { createReminderRepository } from '../db/repositories/reminders.js';
import { createSettingsRepository } from '../db/repositories/settings.js';
import { createTaskRepository } from '../db/repositories/tasks.js';
import { fileTimestamp } from '../db/snapshot.js';
import { normalizeTheme, THEME_SETTING_KEY, THEMES } from '../theme.js';

/**
 * 화면이 보낸 '오늘' 날짜를 검사한다.
 * @param {unknown} today
 * @returns {string}
 */
function assertToday(today) {
  if (!isValidDateString(today)) throw new ValidationError({ today: '날짜가 올바르지 않습니다.' });
  return today;
}

/**
 * 처리기 목록을 만든다. DB 연결은 되살리기 뒤 바뀔 수 있어 store.db에서 그때그때 꺼낸다.
 * @param {object} deps
 * @param {{ db: import('better-sqlite3').Database }} deps.store
 * @param {() => object} deps.appInfo
 * @param {(theme: string) => void} [deps.onThemeChange] 화면 모드를 바꿨을 때 메인이 적용한다
 * @param {ReturnType<typeof import('../backup/service.js').createBackupService>} deps.backup
 * @param {{ chooseSavePath: (defaultName: string, lastDir: string | null) => Promise<string | null>, chooseOpenPath: (lastDir: string | null) => Promise<string | null> }} deps.dialogs
 * @returns {Record<string, (...args: unknown[]) => unknown>}
 */
export function createHandlers({ store, appInfo, backup, dialogs, onThemeChange }) {
  let cache = { db: null, repos: null };
  const repos = () => {
    if (cache.db !== store.db) {
      cache = {
        db: store.db,
        repos: {
          tasks: createTaskRepository(store.db),
          projects: createProjectRepository(store.db),
          tags: createTagRepository(store.db),
          sections: createSectionRepository(store.db),
          settings: createSettingsRepository(store.db),
          reminders: createReminderRepository(store.db),
        },
      };
    }
    return cache.repos;
  };
  const tasks = () => repos().tasks;
  const projects = () => repos().projects;
  const tags = () => repos().tags;
  const sections = () => repos().sections;

  /** 화면 설정(검토 수정 2). 정해 둔 키만 받는다. */
  const UI_PREFS = { sidebarCollapsed: 'ui.sidebarCollapsed', theme: THEME_SETTING_KEY };
  const getUiPrefs = () => ({
    sidebarCollapsed: repos().settings.get(UI_PREFS.sidebarCollapsed) === '1',
    theme: normalizeTheme(repos().settings.get(UI_PREFS.theme)),
  });

  // 되살릴 파일은 메인이 고른 경로만 쓴다. 화면에는 표(token)만 준다.
  /** @type {Map<string, string>} */
  const restoreTokens = new Map();
  const issueToken = (file) => {
    restoreTokens.clear();
    const token = randomUUID();
    restoreTokens.set(token, file);
    return token;
  };

  return {
    [IPC.APP_GET_INFO]: appInfo,
    [IPC.TASKS_LIST]: (options) => tasks().list(options ?? {}),
    [IPC.TASKS_GET]: (id) => tasks().get(id),
    [IPC.TASKS_CREATE]: (input) => tasks().create(input),
    [IPC.TASKS_UPDATE]: (id, patch) => tasks().update(id, patch),
    [IPC.TASKS_REMOVE]: (id) => tasks().remove(id),
    [IPC.TASKS_RESTORE]: (id) => tasks().restore(id),
    [IPC.TASKS_LIST_DELETED]: () => tasks().listDeleted(),
    [IPC.TASKS_COUNTS]: (today) => tasks().counts(assertToday(today)),
    [IPC.TASKS_TODAY]: (today) => tasks().today(assertToday(today)),
    [IPC.TASKS_PURGE]: (ids) => tasks().purge(ids),
    [IPC.TASKS_CALENDAR]: (from, to) => {
      const [a, b] = [assertToday(from), assertToday(to)];
      if (a > b || b > addDays(a, 62))
        throw new ValidationError({ to: '기간이 올바르지 않습니다.' });
      return tasks().calendar(a, b);
    },
    [IPC.TASKS_DAY]: (date) => tasks().day(assertToday(date)),
    [IPC.TASKS_OCCURRENCES]: (from, to) => {
      const [a, b] = [assertToday(from), assertToday(to)];
      if (a > b || b > addDays(a, 62))
        throw new ValidationError({ to: '기간이 올바르지 않습니다.' });
      return tasks().occurrences(a, b);
    },
    [IPC.TASKS_EDIT_OCCURRENCE]: (id, recurrenceId, scope, patch) =>
      tasks().editOccurrence(id, recurrenceId, scope, patch),
    [IPC.TASKS_REMOVE_OCCURRENCE]: (id, recurrenceId, scope) =>
      tasks().removeOccurrence(id, recurrenceId, scope),
    // 알림(v0.2): 설정, 기록 목록(지난 알림 등), 확인 표시
    [IPC.REMINDERS_GET_SETTINGS]: () => repos().reminders.getSettings(),
    [IPC.REMINDERS_SET_SETTINGS]: (input) => repos().reminders.setSettings(input),
    [IPC.REMINDERS_LIST]: (status) => {
      if (!['shown', 'missed', 'seen', 'snoozed'].includes(status)) {
        throw new ValidationError({ status: '알림 상태가 올바르지 않습니다.' });
      }
      return repos().reminders.listByStatus(status);
    },
    [IPC.REMINDERS_MARK_SEEN]: (ids) => repos().reminders.setStatus(ids, 'seen'),
    [IPC.REMINDERS_MISSED]: () => repos().reminders.missedItems(),
    [IPC.PROJECTS_LIST]: () => projects().list(),
    [IPC.PROJECTS_CREATE]: (input) => projects().create(input),
    [IPC.PROJECTS_UPDATE]: (id, patch) => projects().update(id, patch),
    [IPC.PROJECTS_REMOVE]: (id) => projects().remove(id),
    [IPC.PROJECTS_USAGE]: (id) => projects().usage(id),
    [IPC.PROJECTS_MOVE]: (id, target) => projects().move(id, target),
    [IPC.SECTIONS_LIST]: () => sections().list(),
    [IPC.SECTIONS_CREATE]: (input) => sections().create(input),
    [IPC.SECTIONS_UPDATE]: (id, patch) => sections().update(id, patch),
    [IPC.SECTIONS_REMOVE]: (id) => sections().remove(id),
    [IPC.UI_GET_PREFS]: () => getUiPrefs(),
    [IPC.UI_SET_PREF]: (key, value) => {
      if (key === 'sidebarCollapsed' && typeof value === 'boolean') {
        repos().settings.set(UI_PREFS.sidebarCollapsed, value ? '1' : '0');
      } else if (key === 'theme' && THEMES.includes(value)) {
        // 화면 모드(라이트·다크·시스템 따르기). 메인이 바로 적용한다.
        repos().settings.set(UI_PREFS.theme, value);
        onThemeChange?.(value);
      } else {
        throw new ValidationError({ [String(key)]: '화면 설정 값이 올바르지 않습니다.' });
      }
      return getUiPrefs();
    },
    [IPC.TAGS_LIST]: () => tags().list(),
    [IPC.TAGS_CREATE]: (input) => tags().create(input),
    [IPC.TAGS_UPDATE]: (id, patch) => tags().update(id, patch),
    [IPC.TAGS_REMOVE]: (id) => tags().remove(id),
    [IPC.BACKUP_EXPORT]: async () => {
      const name = `My-Schedule-백업-${fileTimestamp(new Date()).slice(0, 8)}`;
      const file = await dialogs.chooseSavePath(name, backup.getLastDir());
      if (!file) return null;
      const result = await backup.exportTo(file);
      backup.rememberDir(file);
      return result;
    },
    [IPC.BACKUP_PICK_RESTORE]: async () => {
      const file = await dialogs.chooseOpenPath(backup.getLastDir());
      if (!file) return null;
      // 되살릴 수 없는 파일이어도 고른 폴더는 기억한다(다시 고를 때 같은 폴더에서 연다).
      backup.rememberDir(file);
      return { ...backup.inspect(file), token: issueToken(file) };
    },
    [IPC.BACKUP_INSPECT_AUTO]: (name) => {
      const file = backup.autoBackupPath(name);
      return { ...backup.inspect(file), token: issueToken(file) };
    },
    [IPC.BACKUP_RESTORE]: (token) => {
      const file = typeof token === 'string' ? restoreTokens.get(token) : undefined;
      if (!file) throw new NotFoundError('되살릴 파일을 다시 골라 주세요.');
      restoreTokens.delete(token);
      return backup.restore(file);
    },
    [IPC.BACKUP_AUTO_STATUS]: () => backup.autoStatus(),
    [IPC.BACKUP_SET_AUTO]: (patch) => backup.setAutoSettings(patch),
  };
}
