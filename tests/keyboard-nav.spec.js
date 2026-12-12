// Keyboard shortcuts, live-requested by Tom:
// - Tracker de4e6784: vim-style list keys (j/k and plain Up/Down move a
//   focused row, J/K extend the selection, gg/G top/bottom, Enter/o open),
//   only while no issue is open. Esc closes the open issue and focus stays
//   on its row.
// - Tracker 73842aae: "/" focuses the project filter on desktop (and
//   Cmd/Ctrl+F in the desktop app).
// - Tracker 62b84b58: in the desktop app every Esc is claimed by the page,
//   so macOS doesn't treat an unclaimed Esc as "leave fullscreen".
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

const focused = page => page.locator('[data-testid=row][data-keyboard-focused=true]');

async function pressOnBody(page, key) {
  await page.keyboard.press(key);
  await page.waitForTimeout(80);
}

test.describe('Keyboard: issue list', () => {
  test.beforeEach(async ({ page }) => {
    await h.gotoTracker(page);
    await page.locator('body').click({ position: { x: 5, y: 5 } });
  });

  test('j/k and plain Down/Up move a visible focused row; gg and G jump to the ends', async ({ page }) => {
    await expect(focused(page)).toHaveCount(0);
    await pressOnBody(page, 'j');
    await expect(focused(page)).toHaveAttribute('data-row-num', '1');
    await pressOnBody(page, 'j');
    await expect(focused(page)).toHaveAttribute('data-row-num', '2');
    await pressOnBody(page, 'k');
    await expect(focused(page)).toHaveAttribute('data-row-num', '1');
    await pressOnBody(page, 'ArrowDown');
    await expect(focused(page)).toHaveAttribute('data-row-num', '2');
    await pressOnBody(page, 'ArrowUp');
    await expect(focused(page)).toHaveAttribute('data-row-num', '1');

    await page.keyboard.press('Shift+G');
    await expect(focused(page)).toHaveAttribute('data-row-num', String(await page.locator('[data-testid=row]').count()));
    await page.keyboard.press('g');
    await page.keyboard.press('g');
    await expect(focused(page)).toHaveAttribute('data-row-num', '1');

    // A mouse press hides the keyboard highlight.
    await page.mouse.click(5, 5);
    await expect(focused(page)).toHaveCount(0);
  });

  test('Enter opens the focused issue; j/k do nothing while it is open; Esc closes it and j carries on from that row', async ({ page }) => {
    await pressOnBody(page, 'j');
    await pressOnBody(page, 'j');
    await pressOnBody(page, 'Enter');
    await expect(page.locator('[data-testid=slideover]')).toBeVisible();
    const openId = await page.locator('[data-testid=row][data-row-num="2"]').getAttribute('data-issue-id');
    expect(page.url()).toContain(encodeURIComponent(openId));

    await page.locator('[data-testid=slideover]').click({ position: { x: 5, y: 5 } });
    await pressOnBody(page, 'j');
    expect(page.url()).toContain(encodeURIComponent(openId)); // still the same issue

    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=slideover]')).toHaveCount(0);
    await pressOnBody(page, 'j');
    await expect(focused(page)).toHaveAttribute('data-row-num', '3');
    await pressOnBody(page, 'o');
    await expect(page.locator('[data-testid=slideover]')).toBeVisible();
  });

  test('J/K extend the selection from the focused row', async ({ page }) => {
    await pressOnBody(page, 'j');
    await page.keyboard.press('Shift+J');
    await page.keyboard.press('Shift+J');
    await page.waitForTimeout(100);
    await expect(page.locator('[data-testid=bulk-action-bar]')).toContainText('3 selected');
  });

  test('"/" focuses the project filter, and list keys typed there stay in the filter', async ({ page }) => {
    await pressOnBody(page, '/');
    await expect(page.locator('[data-testid=filter-input]')).toBeFocused();
    await page.keyboard.type('jk');
    await expect(page.locator('[data-testid=filter-input]')).toHaveValue('jk');
    await expect(focused(page)).toHaveCount(0);
  });
});

test.describe('Keyboard: Esc in the desktop app', () => {
  async function escDefaultPrevented(page) {
    return page.evaluate(() => {
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      document.body.dispatchEvent(ev);
      return ev.defaultPrevented;
    });
  }

  test('in a browser, Esc is left alone', async ({ page }) => {
    await h.gotoTracker(page);
    expect(await escDefaultPrevented(page)).toBe(false);
  });

  test('in the desktop app every Esc is claimed, so macOS never sees an unclaimed one (no fullscreen exit)', async ({ page }) => {
    await page.addInitScript(() => {
      window.__TAURI__ = window.__TAURI__ || {};
      window.__TAURI__.window = { getCurrentWindow: () => ({ isFullscreen: () => Promise.resolve(true), setTitle: () => Promise.resolve(), minimize() {}, toggleMaximize() {}, close() {} }) };
    });
    await h.gotoTracker(page);
    expect(await escDefaultPrevented(page)).toBe(true);
  });

  test('in the desktop app Cmd/Ctrl+F focuses the project filter', async ({ page }) => {
    await page.addInitScript(() => {
      window.__TAURI__ = window.__TAURI__ || {};
      window.__TAURI__.window = { getCurrentWindow: () => ({ isFullscreen: () => Promise.resolve(false), setTitle: () => Promise.resolve(), minimize() {}, toggleMaximize() {}, close() {} }) };
    });
    await h.gotoTracker(page);
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('ControlOrMeta+f');
    await expect(page.locator('[data-testid=filter-input]')).toBeFocused();
  });
});

test.describe('Keyboard: project panel', () => {
  test('"p" opens the project panel and "p" again closes it; typing p in a field does not', async ({ page }) => {
    await h.gotoTracker(page);
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('p');
    await expect(page.locator('[data-testid=notes-panel]')).toBeVisible();
    await page.waitForTimeout(350);
    await page.locator('[data-testid=project-panel-section-heading]').click();
    await page.keyboard.press('p');
    await expect(page.locator('[data-testid=notes-panel]')).toHaveCount(0);

    await page.keyboard.press('/');
    await page.keyboard.type('p');
    await expect(page.locator('[data-testid=filter-input]')).toHaveValue('p');
    await expect(page.locator('[data-testid=notes-panel]')).toHaveCount(0);
  });
});
