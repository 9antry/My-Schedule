// 트레이와 창 닫기 검사(v0.2 6단계).
import { describe, expect, it } from 'vitest';
import {
  closeAction,
  createTrayController,
  nextReminderLine,
  readFlag,
  trayMenuTemplate,
  trayTooltip,
  whenLabel,
} from '../../src/main/tray.js';

const next = { fireAt: '2026-12-02T09:50', title: '주간 회의' };

describe('문구', () => {
  it('알림 시각은 오늘·내일·날짜로', () => {
    expect(whenLabel('2026-12-02T09:50', '2026-12-02')).toBe('오늘 09:50');
    expect(whenLabel('2026-12-03T08:00', '2026-12-02')).toBe('내일 08:00');
    expect(whenLabel('2026-12-04T08:00', '2026-12-02')).toBe('12월 4일 08:00');
    expect(whenLabel('2026-12-01T08:00', '2026-12-02')).toBe('어제 08:00');
  });

  it('다음 알림 줄과 툴팁', () => {
    expect(nextReminderLine(next, '2026-12-02')).toBe('다음 알림: 오늘 09:50 주간 회의');
    expect(nextReminderLine(null, '2026-12-02')).toBeNull();
    expect(trayTooltip(next, '2026-12-02')).toBe('My-Schedule — 다음 알림 오늘 09:50 주간 회의');
    expect(trayTooltip(null, '2026-12-02')).toBe('My-Schedule');
    expect(trayTooltip(next, '2026-12-02', false)).toBe('My-Schedule — 알림 꺼짐');
    const long = trayTooltip({ ...next, title: '가'.repeat(200) }, '2026-12-02');
    expect(long.length).toBe(120);
    expect(long.endsWith('…')).toBe(true);
  });

  it('메뉴: 열기, 다음 알림(누를 수 없음), 구분선, 종료', () => {
    const t = trayMenuTemplate({ next, today: '2026-12-02', onOpen: () => {}, onQuit: () => {} });
    expect(t.map((i) => i.label ?? i.type)).toEqual([
      'My-Schedule 열기',
      '다음 알림: 오늘 09:50 주간 회의',
      'separator',
      '종료',
    ]);
    expect(t[1].enabled).toBe(false);
    const none = trayMenuTemplate({ next: null, today: '2026-12-02', onOpen() {}, onQuit() {} });
    expect(none.map((i) => i.id ?? i.type)).toEqual(['open', 'separator', 'quit']);
    const off = trayMenuTemplate({
      next,
      today: '2026-12-02',
      enabled: false,
      onOpen() {},
      onQuit() {},
    });
    expect(off[1].label).toBe('알림이 꺼져 있습니다');
  });
});

describe('창 닫기', () => {
  it('트레이로 숨김이면 숨기고 처음에만 안내한다', () => {
    expect(closeAction({ quitting: false, closeToTray: true, hintShown: false })).toEqual({
      action: 'hide',
      hint: true,
    });
    expect(closeAction({ quitting: false, closeToTray: true, hintShown: true })).toEqual({
      action: 'hide',
      hint: false,
    });
  });

  it('끝내는 중이거나 "앱 종료"면 그대로 닫는다', () => {
    expect(closeAction({ quitting: true, closeToTray: true, hintShown: false }).action).toBe(
      'close',
    );
    expect(closeAction({ quitting: false, closeToTray: false, hintShown: false }).action).toBe(
      'close',
    );
  });

  it('설정 값 읽기', () => {
    expect(readFlag(null, true)).toBe(true);
    expect(readFlag('0', true)).toBe(false);
    expect(readFlag('1', false)).toBe(true);
  });
});

describe('트레이 만들기', () => {
  it('아이콘·툴팁·메뉴를 걸고, 누르면 열고, 없앤다', () => {
    const made = [];
    class FakeTray {
      constructor(icon) {
        this.icon = icon;
        this.handlers = {};
        this.destroyed = false;
        made.push(this);
      }
      on(name, fn) {
        this.handlers[name] = fn;
      }
      setToolTip(t) {
        this.tooltip = t;
      }
      setContextMenu(m) {
        this.menu = m;
      }
      isDestroyed() {
        return this.destroyed;
      }
      destroy() {
        this.destroyed = true;
      }
    }
    const Menu = { buildFromTemplate: (t) => ({ items: t }) };
    const calls = [];
    const tray = createTrayController({
      Tray: FakeTray,
      Menu,
      icon: 'icon.ico',
      onOpen: () => calls.push('open'),
      onQuit: () => calls.push('quit'),
    });
    tray.update({ next, today: '2026-12-02' }); // 만들기 전에는 아무것도 안 한다
    tray.create();
    tray.create();
    expect(made).toHaveLength(1);
    tray.update({ next, today: '2026-12-02' });
    expect(made[0].tooltip).toBe('My-Schedule — 다음 알림 오늘 09:50 주간 회의');
    expect(made[0].menu.items).toHaveLength(4);
    made[0].handlers.click();
    tray.click('quit');
    expect(calls).toEqual(['open', 'quit']);
    tray.destroy();
    expect(made[0].destroyed).toBe(true);
    expect(tray.state().exists).toBe(false);
  });
});
