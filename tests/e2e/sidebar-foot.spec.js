// 사이드바 하단 고정 화면 검사(prototypes/v01-sidebar-footer/).
// - 휴지통·설정은 스크롤 영역 밖 아래에 고정되어, 프로젝트가 많아도 항상 보인다(펼침·접힘, 최소 창 높이)
// - 가운데가 넘칠 때만 구분선, 아래로 더 있으면 그림자(라이트·다크)
// - 키보드 순서는 그대로: 가운데 마지막 항목 다음 Tab이 휴지통, 그다음 설정
// - 목록이 짧아도 아래 묶음은 창 바닥에 붙고, 스크롤 막대는 가운데 칸에만 생기며, 휠로 굴려도 아래 묶음은 움직이지 않는다
// 펼침·접힘 캡처는 test-results/sidebar-foot/에 남긴다(Git 제외 폴더).
// 설치본으로 돌리려면 MY_SCHEDULE_E2E_EXE에 dist/win-unpacked/My-Schedule.exe를 준다(helpers.js).
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { makeDataDir, openApp } from './helpers.js';

let dataDir;
test.beforeEach(() => {
  dataDir = makeDataDir();
});
test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const CAPTURE_DIR = 'test-results/sidebar-foot';
const nav = (page) => page.getByRole('navigation', { name: '메뉴' });

/** 창의 내용 영역 크기를 바꾼다. */
async function resize(app, page, width, height) {
  await app.evaluate(
    ({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h),
    [width, height],
  );
  await expect.poll(() => page.evaluate(() => window.innerHeight)).toBe(height);
}

/** 요소가 창 안에 다 보이는지 */
const inWindow = (locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= window.innerHeight && r.height > 0;
  });

/** 아래 묶음의 구분선 색·그림자(구분선 전환 transition이 끝난 뒤 읽는다) */
const footStyle = (page) =>
  page.getByTestId('sidebar-foot').evaluate(async (el) => {
    await Promise.all(document.getAnimations().map((a) => a.finished));
    const s = getComputedStyle(el);
    return { border: s.borderTopColor, shadow: s.boxShadow };
  });

/** 화면 모드를 바꾸고, 색 전환(transition)이 끝날 때까지 기다린다. */
async function setTheme(app, page, theme) {
  await page.evaluate((t) => window.api.ui.setPref('theme', t), theme);
  await expect
    .poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors))
    .toBe(theme === 'dark');
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
}

/** 아래 묶음이 창 바닥에 붙어 있는지(바닥과의 차이, px) */
const footGap = (page) =>
  page
    .getByTestId('sidebar-foot')
    .evaluate((el) => Math.round(window.innerHeight - el.getBoundingClientRect().bottom));

/** 가운데 칸 말고는 스크롤할 수 있는 곳이 없는지(사이드바 전체·문서) */
const onlyMiddleScrolls = (page) =>
  page.evaluate(() => {
    const nav = document.querySelector('.sidebar');
    const els = [nav, document.documentElement, document.body, document.getElementById('root')];
    return (
      getComputedStyle(nav).overflowY === 'hidden' &&
      els.every((el) => el.scrollHeight <= el.clientHeight && el.scrollTop === 0)
    );
  });

/** 프로젝트를 많이 만들고 다시 불러온다. */
async function addManyProjects(page, count) {
  await page.evaluate(async (n) => {
    for (let i = 1; i <= n; i += 1) {
      await window.api.projects.create({ name: `하단 고정 확인 ${i}` });
    }
  }, count);
  await page.reload();
  await nav(page)
    .getByRole('button', { name: `하단 고정 확인 ${count}` })
    .waitFor();
}

test('프로젝트가 적으면 스크롤도 구분선도 없다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await resize(app, page, 1000, 760);
    const scroll = page.getByTestId('sidebar-scroll');
    await expect(nav(page)).not.toHaveAttribute('data-scrollable');
    expect(await scroll.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    expect((await footStyle(page)).border).toBe('rgba(0, 0, 0, 0)');
    await expect(nav(page).getByRole('button', { name: '설정' })).toBeVisible();

    // 목록이 짧아도 가운데 칸이 남는 높이를 채워 아래 묶음은 창 바닥에 붙는다(펼침·접힘, 최소 높이)
    fs.mkdirSync(CAPTURE_DIR, { recursive: true });
    await setTheme(app, page, 'light');
    expect(await footGap(page)).toBe(0);
    await page.screenshot({ path: `${CAPTURE_DIR}/short-expanded-light.png` });
    await resize(app, page, 1000, 480);
    expect(await footGap(page)).toBe(0);
    await nav(page).getByRole('button', { name: '메뉴 접기' }).click();
    await expect(page.locator('.app')).toHaveClass(/sidebar-collapsed/);
    expect(await footGap(page)).toBe(0);
    await resize(app, page, 1000, 760);
    expect(await footGap(page)).toBe(0);
    expect(await onlyMiddleScrolls(page)).toBe(true);
    await page.screenshot({ path: `${CAPTURE_DIR}/short-collapsed-light.png` });
  } finally {
    await app.close();
  }
});

test('휠로 굴려도 가운데 칸만 움직이고 휴지통·설정은 그 자리에 있다(펼침·접힘)', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await addManyProjects(page, 30);
    await resize(app, page, 1000, 480);
    const scroll = page.getByTestId('sidebar-scroll');
    const foot = page.getByTestId('sidebar-foot');
    const footTop = () => foot.evaluate((el) => Math.round(el.getBoundingClientRect().top));

    for (const collapsed of [false, true]) {
      if (collapsed) {
        await nav(page).getByRole('button', { name: '메뉴 접기' }).click();
        await expect(page.locator('.app')).toHaveClass(/sidebar-collapsed/);
      }
      await scroll.evaluate((el) => el.scrollTo(0, 0));
      const before = await footTop();
      expect(await footGap(page)).toBe(0);

      // 가운데 칸 위에서 굴리면 가운데만 내려간다
      const box = await scroll.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 600);
      await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      expect(await footTop()).toBe(before);

      // 아래 묶음 위에서 굴려도 아래 묶음·사이드바 전체·문서는 움직이지 않는다
      const fb = await foot.boundingBox();
      await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
      await page.mouse.wheel(0, 600);
      await page.mouse.wheel(0, -300);
      expect(await footTop()).toBe(before);
      expect(await footGap(page)).toBe(0);
      expect(await onlyMiddleScrolls(page)).toBe(true);

      // 스크롤 막대는 가운데 칸 안에만 있다(막대 바닥이 아래 묶음 위에서 끝난다)
      const bar = await scroll.evaluate((el) => ({
        bottom: Math.round(el.getBoundingClientRect().bottom),
        width: el.offsetWidth - el.clientWidth,
      }));
      expect(bar.width).toBeGreaterThan(0);
      expect(bar.bottom).toBeLessThanOrEqual(before);
    }
  } finally {
    await app.close();
  }
});

test('프로젝트가 많아도 휴지통·설정은 아래에 고정되고, 넘칠 때 경계가 보인다(최소 높이·라이트·다크·접힘)', async () => {
  fs.mkdirSync(CAPTURE_DIR, { recursive: true });
  const { app, page } = await openApp(dataDir);
  try {
    await addManyProjects(page, 30);
    await resize(app, page, 1000, 480);
    const scroll = page.getByTestId('sidebar-scroll');
    const trash = nav(page).getByRole('button', { name: /휴지통/ });
    const settings = nav(page).getByRole('button', { name: '설정' });

    // 가운데만 스크롤하고, 사이드바 전체와 창은 스크롤하지 않는다
    await expect(nav(page)).toHaveAttribute('data-scrollable', 'true');
    await expect(nav(page)).toHaveAttribute('data-more-below', 'true');
    expect(await scroll.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    expect(await nav(page).evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    expect(await inWindow(trash)).toBe(true);
    expect(await inWindow(settings)).toBe(true);

    // 라이트: 구분선(--rule)과 그림자(시스템 화면 모드와 상관없이 라이트로 정한다)
    await setTheme(app, page, 'light');
    const light = await footStyle(page);
    expect(light.border).not.toBe('rgba(0, 0, 0, 0)');
    expect(light.shadow).not.toBe('none');
    await page.screenshot({ path: `${CAPTURE_DIR}/expanded-light.png` });

    // 끝까지 내리면 그림자는 사라지고 구분선은 남는다. 그래도 아래 메뉴는 그대로 보인다
    await scroll.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(nav(page)).not.toHaveAttribute('data-more-below');
    await expect(nav(page)).toHaveAttribute('data-scrollable', 'true');
    expect(await inWindow(settings)).toBe(true);
    await scroll.evaluate((el) => el.scrollTo(0, 0));
    await expect(nav(page)).toHaveAttribute('data-more-below', 'true');

    // 다크에서도 구분선·그림자가 있다
    await setTheme(app, page, 'dark');
    await expect.poll(async () => (await footStyle(page)).border).not.toBe(light.border);
    const dark = await footStyle(page);
    expect(dark.border).not.toBe('rgba(0, 0, 0, 0)');
    expect(dark.shadow).not.toBe('none');
    await page.screenshot({ path: `${CAPTURE_DIR}/expanded-dark.png` });

    // 접힘: 아이콘만 남아도 휴지통·설정은 아래에 보이고 누를 수 있다
    await nav(page).getByRole('button', { name: '메뉴 접기' }).click();
    await expect(page.locator('.app')).toHaveClass(/sidebar-collapsed/);
    await expect(nav(page)).toHaveAttribute('data-scrollable', 'true');
    expect(await inWindow(trash)).toBe(true);
    expect(await inWindow(settings)).toBe(true);
    await page.screenshot({ path: `${CAPTURE_DIR}/collapsed-dark.png` });
    await setTheme(app, page, 'light');
    await page.screenshot({ path: `${CAPTURE_DIR}/collapsed-light.png` });
    await settings.click();
    await expect(page.getByRole('heading', { level: 1, name: '설정' })).toBeVisible();

    // 최소 창(640 × 480, 사이드바 자동 접힘)에서도 보인다
    await resize(app, page, 640, 480);
    expect(await inWindow(trash)).toBe(true);
    expect(await inWindow(settings)).toBe(true);
  } finally {
    await app.close();
  }
});

test('키보드 순서: 가운데 마지막 항목 다음이 휴지통, 그다음이 설정이다', async () => {
  const { app, page } = await openApp(dataDir);
  try {
    await addManyProjects(page, 30);
    await resize(app, page, 1000, 480);
    // 가운데 영역의 마지막 포커스 가능 요소에서 시작한다
    await page.getByTestId('sidebar-scroll').evaluate((el) => {
      const all = el.querySelectorAll('button, input, [tabindex]:not([tabindex="-1"])');
      all[all.length - 1].focus();
    });
    await page.keyboard.press('Tab');
    await expect(nav(page).getByRole('button', { name: /휴지통/ })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(nav(page).getByRole('button', { name: '설정' })).toBeFocused();
    // 거꾸로도 같다
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    expect(
      await page
        .getByTestId('sidebar-scroll')
        .evaluate((el) => el.contains(document.activeElement)),
    ).toBe(true);
  } finally {
    await app.close();
  }
});
