// 이름 입력 칸의 자리표시 글자 검사(사이드바의 섹션·프로젝트·태그 추가, 섹션·프로젝트·태그 이름 바꾸기).
// - 섹션 추가는 "섹션 이름", 프로젝트 추가는 "프로젝트 이름", 태그 추가는 "태그 이름"이 흐리게(--ink-3) 보인다(라이트·다크)
// - 낭독기 이름(새 섹션 이름·새 프로젝트 이름·새 태그 이름)은 그대로이고 자리표시 글자와 같지 않다
// - 이름 바꾸기 칸은 지금 이름이 채워져 있어, 글자를 다 지웠을 때만 자리표시 글자가 보인다
// - 기본 창과 최소 창(640 × 480, 사이드바가 겹침 메뉴로 열림)에서 글자가 칸 안에 다 들어간다
// 캡처는 test-results/sidebar-placeholder/에 남긴다(Git 제외 폴더).
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { makeDataDir, openApp } from './helpers.js';

const CAPTURE_DIR = 'test-results/sidebar-placeholder';
const nav = (page) => page.getByRole('navigation', { name: '메뉴' });

const CASES = [
  { button: '프로젝트 섹션 추가', name: '새 섹션 이름', placeholder: '섹션 이름', file: 'section' },
  {
    button: '프로젝트 추가',
    name: '새 프로젝트 이름',
    placeholder: '프로젝트 이름',
    file: 'project',
  },
  { button: '태그 추가', name: '새 태그 이름', placeholder: '태그 이름', file: 'tag' },
];

let dataDir;
test.beforeEach(() => {
  dataDir = makeDataDir();
  fs.mkdirSync(CAPTURE_DIR, { recursive: true });
});
test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

/** 화면 모드를 바꾸고, 색 전환(transition)이 끝날 때까지 기다린다. */
async function setTheme(app, page, theme) {
  await page.evaluate((t) => window.api.ui.setPref('theme', t), theme);
  await expect
    .poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors))
    .toBe(theme === 'dark');
  // 화면이 바뀌며 취소되는 애니메이션(뼈대 등)도 있어 끝나거나 취소되기만 기다린다
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
}

/** 창의 내용 영역 크기를 바꾼다. */
async function resize(app, page, width, height) {
  await app.evaluate(
    ({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h),
    [width, height],
  );
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
}

/** 자리표시 글자 색·--ink-3 값·글자 폭·칸 안쪽 폭 */
const placeholderInfo = (input) =>
  input.evaluate((el) => {
    const s = getComputedStyle(el);
    const probe = document.createElement('span');
    probe.style.color = 'var(--ink-3)';
    el.parentElement.append(probe);
    const ink3 = getComputedStyle(probe).color;
    probe.remove();
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const inner = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    return {
      color: getComputedStyle(el, '::placeholder').color,
      ink3,
      textWidth: Math.ceil(ctx.measureText(el.placeholder).width),
      inner: Math.floor(inner),
    };
  });

for (const c of CASES) {
  test(`${c.button}: 자리표시 글자 "${c.placeholder}"`, async () => {
    const { app, page } = await openApp(dataDir);
    try {
      await nav(page).getByRole('button', { name: c.button, exact: true }).click();
      const input = nav(page).getByRole('textbox', { name: c.name, exact: true });
      await expect(input).toBeFocused();
      await expect(input).toHaveAttribute('placeholder', c.placeholder);
      await expect(input).toHaveValue('');
      // 낭독기 이름은 그대로이고, 자리표시 글자가 이름을 대신하지 않는다
      await expect(input).toHaveAccessibleName(c.name);
      expect(c.placeholder).not.toBe(c.name);

      let lastWidth = 0;
      for (const [theme, width, height] of [
        ['light', 1200, 800],
        ['dark', 1200, 800],
        ['light', 640, 480],
        ['dark', 640, 480],
      ]) {
        await setTheme(app, page, theme);
        await resize(app, page, width, height);
        // 좁은 창(900 미만)은 사이드바가 접히므로 펼쳐서(겹침 메뉴) 칸을 다시 연다
        if (width < 900 && width !== lastWidth) {
          const expand = page.getByRole('button', { name: '메뉴 펴기' });
          await expect(expand).toBeVisible();
          await expand.click();
          if (!(await input.isVisible())) {
            await nav(page).getByRole('button', { name: c.button, exact: true }).click();
          }
        }
        await expect(input).toBeVisible();
        lastWidth = width;
        const info = await placeholderInfo(input);
        expect(info.color, `${theme} ${width}`).toBe(info.ink3);
        expect(info.textWidth, `${theme} ${width}: 글자가 칸 안에 들어간다`).toBeLessThanOrEqual(
          info.inner,
        );
        await nav(page).screenshot({
          path: `${CAPTURE_DIR}/${c.file}-${theme}-${width}.png`,
        });
      }

      // 글자를 적으면 자리표시 글자는 사라지고, 지우면 다시 보인다
      await input.fill('총무팀');
      expect(await input.evaluate((el) => el.matches(':placeholder-shown'))).toBe(false);
      await input.fill('');
      expect(await input.evaluate((el) => el.matches(':placeholder-shown'))).toBe(true);
    } finally {
      await app.close();
    }
  });
}

// 이름 바꾸기 칸: 지금 이름이 채워져 있어 자리표시 글자는 글자를 다 지웠을 때만 보인다.
// 섹션은 사이드바, 프로젝트·태그는 분류 화면(CategoryPage) 머리의 칸이다.
const RENAMES = [
  {
    what: '섹션',
    name: '섹션 이름',
    placeholder: '섹션 이름',
    file: 'rename-section',
    where: nav,
    open: (page) =>
      nav(page).getByRole('button', { name: '총무팀 섹션 이름 바꾸기', exact: true }).click(),
  },
  {
    what: '프로젝트',
    name: '프로젝트 이름',
    placeholder: '프로젝트 이름',
    file: 'rename-project',
    where: (page) => page.locator('.page-head'),
    open: async (page) => {
      await nav(page)
        .getByRole('button', { name: /연말 결산/ })
        .click();
      await page.getByRole('button', { name: '이름 바꾸기', exact: true }).click();
    },
  },
  {
    what: '태그',
    name: '태그 이름',
    placeholder: '태그 이름',
    file: 'rename-tag',
    where: (page) => page.locator('.page-head'),
    open: async (page) => {
      await nav(page).getByRole('button', { name: /#회의/ }).click();
      await page.getByRole('button', { name: '이름 바꾸기', exact: true }).click();
    },
  },
];

for (const r of RENAMES) {
  test(`${r.what} 이름 바꾸기: 다 지우면 자리표시 글자 "${r.placeholder}"`, async () => {
    const { app, page } = await openApp(dataDir);
    try {
      await page.evaluate(async () => {
        await window.api.sections.create({ name: '총무팀' });
        await window.api.projects.create({ name: '연말 결산' });
        await window.api.tags.create({ name: '회의' });
      });
      await page.reload();
      await nav(page).getByRole('button', { name: /#회의/ }).waitFor();

      await r.open(page);
      const input = page.getByRole('textbox', { name: r.name, exact: true });
      await expect(input).toBeFocused();
      await expect(input).toHaveAttribute('placeholder', r.placeholder);
      await expect(input).toHaveAccessibleName(r.name);
      // 지금 이름이 채워져 있으면 자리표시 글자는 안 보인다
      await expect(input).not.toHaveValue('');
      expect(await input.evaluate((el) => el.matches(':placeholder-shown'))).toBe(false);
      await input.fill('');
      expect(await input.evaluate((el) => el.matches(':placeholder-shown'))).toBe(true);

      let lastWidth = 0;
      for (const [theme, width, height] of [
        ['light', 1200, 800],
        ['dark', 1200, 800],
        ['light', 640, 480],
        ['dark', 640, 480],
      ]) {
        await setTheme(app, page, theme);
        await resize(app, page, width, height);
        // 사이드바 칸은 좁은 창에서 겹침 메뉴를 펼쳐 다시 연다
        if (r.what === '섹션' && width < 900 && width !== lastWidth) {
          const expand = page.getByRole('button', { name: '메뉴 펴기' });
          await expect(expand).toBeVisible();
          await expand.click();
          if (!(await input.isVisible())) await r.open(page);
          await input.fill('');
        }
        await expect(input).toBeVisible();
        lastWidth = width;
        const info = await placeholderInfo(input);
        expect(info.color, `${theme} ${width}`).toBe(info.ink3);
        expect(info.textWidth, `${theme} ${width}: 글자가 칸 안에 들어간다`).toBeLessThanOrEqual(
          info.inner,
        );
        await r.where(page).screenshot({
          path: `${CAPTURE_DIR}/${r.file}-${theme}-${width}.png`,
        });
      }
    } finally {
      await app.close();
    }
  });
}
