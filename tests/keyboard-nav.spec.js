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

test.describe('Keyboard: hover and filter hand-off', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('while moving by keyboard, a row under a still cursor shows no hover highlight; moving the mouse brings hover back', async ({ page }) => {
    const row3 = page.locator('[data-testid=row][data-row-num="3"]');
    const box = await row3.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(100);
    const hoverBg = await row3.evaluate(el => getComputedStyle(el).backgroundColor);

    await page.keyboard.press('j');
    await page.waitForTimeout(150);
    const kbBg = await row3.evaluate(el => getComputedStyle(el).backgroundColor);
    expect(kbBg).not.toBe(hoverBg);
    expect(await page.evaluate(() => document.body.hasAttribute('data-keyboard-nav'))).toBe(true);

    await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2);
    await page.waitForTimeout(150);
    await expect(focused(page)).toHaveCount(0);
    expect(await row3.evaluate(el => getComputedStyle(el).backgroundColor)).toBe(hoverBg);
  });

  test('Enter or Down in the filter leaves it applied and puts focus on the first matching row, ready for j/k', async ({ page }) => {
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('/');
    await page.keyboard.type('sidebar');
    await page.waitForTimeout(200);
    const matches = await page.locator('[data-testid=row]').count();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=filter-input]')).not.toBeFocused();
    await expect(page.locator('[data-testid=filter-input]')).toHaveValue('sidebar');
    await expect(page.locator('[data-testid=row]')).toHaveCount(matches);
    await expect(focused(page)).toHaveAttribute('data-row-num', '1');

    await page.keyboard.press('/');
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=filter-input]')).not.toBeFocused();
    await expect(focused(page)).toHaveAttribute('data-row-num', '1');
  });
});

test.describe('Keyboard: leaving the filter', () => {
  test('Esc clears the filter, a second Esc leaves the box; Enter leaves it even with no matches', async ({ page }) => {
    await h.gotoTracker(page);
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    const input = page.locator('[data-testid=filter-input]');
    await page.keyboard.press('/');
    await page.keyboard.type('sidebar');
    await page.keyboard.press('Escape');
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(input).not.toBeFocused();

    await page.keyboard.press('/');
    await page.keyboard.type('zzzznomatch');
    await page.waitForTimeout(200);
    await page.keyboard.press('Enter');
    await expect(input).not.toBeFocused();
    await expect(input).toHaveValue('zzzznomatch');
  });
});

test.describe('Keyboard: scrolling the focused row into view', () => {
  test('j to the last row shows it fully and clears "N more below"; k back to the top clears the header', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 500 });
    await h.gotoTracker(page);
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=more-below-pill]')).toBeVisible(); // the list really overflows here
    const n = await page.locator('[data-testid=row]').count();

    for (let i = 0; i < n; i++) await page.keyboard.press('j');
    await page.waitForTimeout(300);
    await expect(focused(page)).toHaveAttribute('data-row-num', String(n));
    await expect(page.locator('[data-testid=more-below-pill]')).not.toBeVisible();
    const fullyShown = async (rowNum) => page.evaluate((num) => {
      const row = document.querySelector('[data-testid=row][data-row-num="' + num + '"]');
      const wrap = row.closest('[data-testid=table-scroll-wrap]');
      const r = row.getBoundingClientRect(), w = wrap.getBoundingClientRect();
      const header = wrap.querySelector('[data-testid=col-header]').getBoundingClientRect();
      return r.bottom <= w.bottom - 22 + 1 && r.top >= header.bottom - 1;
    }, rowNum);
    expect(await fullyShown(n)).toBe(true);

    for (let i = 0; i < n; i++) await page.keyboard.press('k');
    await page.waitForTimeout(300);
    await expect(focused(page)).toHaveAttribute('data-row-num', '1');
    expect(await fullyShown(1)).toBe(true);
  });
});

// Live-requested (Tom): hover and keyboard focus are one highlight. The
// keyboard row looks exactly like a hovered row, the cursor hides while
// moving by keyboard, and keys carry on from the last row the mouse
// highlighted.
test.describe('Keyboard: one highlight for mouse and keyboard', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });
  const bgOf = (page, num) => page.locator('[data-testid=row][data-row-num="' + num + '"]').evaluate(el => getComputedStyle(el).backgroundColor);

  test('j starts from the hovered row; the keyboard row looks like a hovered one, grip included; the cursor hides', async ({ page }) => {
    const row3 = page.locator('[data-testid=row][data-row-num="3"]');
    const box = await row3.boundingBox();
    await page.mouse.move(box.x + 200, box.y + box.height / 2);
    await page.waitForTimeout(100);
    const hoverBg = await bgOf(page, 3);
    expect(hoverBg).not.toBe(await bgOf(page, 5));

    await page.keyboard.press('j');
    await expect(focused(page)).toHaveAttribute('data-row-num', '4');
    expect(await bgOf(page, 4)).toBe(hoverBg);
    expect(await bgOf(page, 3)).toBe(await bgOf(page, 5)); // the row under the hidden cursor is plain
    await expect(page.locator('[data-testid=row][data-row-num="4"] [data-testid=row-drag-grip]')).toHaveCSS('opacity', '1');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=row]')).cursor)).toBe('none');

    // Moving the mouse hands the highlight back to it, and the cursor returns.
    await page.mouse.move(box.x + 240, box.y + box.height / 2);
    await expect(focused(page)).toHaveCount(0);
    expect(await bgOf(page, 3)).toBe(hoverBg);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=row]')).cursor)).not.toBe('none');
  });

  test('keys carry on from the last row the mouse highlighted, even after the mouse leaves the table', async ({ page }) => {
    await page.keyboard.press('j');
    await page.keyboard.press('j');
    await expect(focused(page)).toHaveAttribute('data-row-num', '2');
    const row5 = page.locator('[data-testid=row][data-row-num="5"]');
    const box = await row5.boundingBox();
    await page.mouse.move(box.x + 200, box.y + box.height / 2, { steps: 4 });
    await page.mouse.move(5, 5, { steps: 1 });
    await page.keyboard.press('k');
    await expect(focused(page)).toHaveAttribute('data-row-num', '4');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid=slideover]')).toBeVisible();
    const id4 = await page.locator('[data-testid=row][data-row-num="4"]').getAttribute('data-issue-id');
    expect(page.url()).toContain(encodeURIComponent(id4));
  });
});
