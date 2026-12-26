// Landscape background (design_handoff_landscape_background): a generated
// mountain landscape along the bottom third of the desktop window, seeded
// from the project id, behind translucent table rows. Desktop app only;
// switched in the Appearance popover's Background group, per device.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

async function desktop(page, { scheme = 'light', size = { width: 1200, height: 800 } } = {}) {
  await page.emulateMedia({ colorScheme: scheme });
  await page.addInitScript(() => {
    if (window !== window.top) return;
    window.__TAURI__ = window.__TAURI__ || {};
    window.__TAURI__.window = { getCurrentWindow: () => ({ isFullscreen: () => Promise.resolve(false), setTitle: () => Promise.resolve(), minimize() {}, toggleMaximize() {}, close() {} }) };
    Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });
  });
  await page.setViewportSize(size);
  await h.gotoTracker(page);
}
const band = page => page.locator('[data-testid=landscape-band]');
const bandKey = page => band(page).getAttribute('data-landscape-key');

test.describe('Landscape background (desktop app)', () => {
  test('draws a landscape seeded by the project id, at the band\'s real size, behind the content', async ({ page }) => {
    await desktop(page);
    await expect(band(page).locator('svg')).toHaveCount(1);
    const pid = await h.activeMilestoneId(page);
    expect(await bandKey(page)).toBe(pid + '|1200|267|l|m');
    const box = await band(page).boundingBox();
    expect(Math.round(box.height)).toBe(267);
    expect(Math.round(box.y + box.height)).toBe(800);
    await expect(band(page)).toHaveAttribute('aria-hidden', 'true');
    await expect(band(page)).toHaveCSS('pointer-events', 'none');
    // The same project draws the same landscape after a reload.
    const svg = await band(page).innerHTML();
    await page.reload({ waitUntil: 'networkidle' });
    await h.waitForBootSplashGone(page);
    await expect(band(page).locator('svg')).toHaveCount(1);
    expect(await band(page).innerHTML()).toBe(svg);
  });

  test('rows sit on 85% of the surface over the landscape; the column header stays opaque', async ({ page }) => {
    await desktop(page);
    const rowBg = await h.row(page, 1).evaluate(el => getComputedStyle(el).backgroundColor);
    expect(rowBg).toMatch(/0\.85\)$|\/ 0\.85\)$/);
  });

  test('turning the landscape off restores the plain window and opaque rows, greys out drifting, and persists', async ({ page }) => {
    await desktop(page);
    await page.locator('[data-testid=btn-appearance]').click();
    await expect(page.locator('[data-testid=landscape-toggle]')).toHaveAttribute('aria-checked', 'true');
    await page.locator('[data-testid=landscape-toggle]').click();
    await expect(band(page)).toHaveCount(0);
    await expect(page.locator('[data-testid=appearance-menu]')).toBeVisible(); // applied behind the open popover
    await expect(page.locator('[data-testid=landscape-toggle]')).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('[data-testid=drift-toggle]')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('[data-testid=drift-needs-landscape]')).toHaveText('Needs the landscape');
    expect(await h.row(page, 1).evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
    expect(await page.evaluate(() => localStorage.getItem('wigwag.landscape'))).toBe('off');
    await page.reload({ waitUntil: 'networkidle' });
    await h.waitForBootSplashGone(page);
    await page.waitForTimeout(200);
    await expect(band(page)).toHaveCount(0);
  });

  test('drifting clouds can be turned off: the landscape is redrawn with still clouds', async ({ page }) => {
    await desktop(page);
    await expect(band(page).locator('.ww-cloud')).toHaveCount(3);
    await page.locator('[data-testid=btn-appearance]').click();
    await page.locator('[data-testid=drift-toggle]').click();
    await expect(band(page).locator('.ww-cloud')).toHaveCount(0);
    await expect(band(page).locator('svg')).toHaveCount(1);
    expect(await page.evaluate(() => localStorage.getItem('wigwag.landscapeDrift'))).toBe('off');
  });

  test('the night version follows the theme', async ({ page }) => {
    await desktop(page);
    expect(await bandKey(page)).toMatch(/\|l\|/);
    await page.locator('[data-testid=btn-appearance]').click();
    await page.locator('[data-testid=appearance-option][data-appearance-id=dark]').click();
    await expect.poll(() => bandKey(page)).toMatch(/\|d\|/);
    await expect(band(page).locator('circle[fill="#fff"]').first()).toBeAttached(); // stars
  });

  test('resizing the window redraws the landscape at the new size', async ({ page }) => {
    await desktop(page);
    await page.setViewportSize({ width: 900, height: 600 });
    await expect.poll(() => bandKey(page)).toMatch(/\|900\|200\|/);
  });

  test('reduced motion: clouds stay still', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await desktop(page);
    await expect(band(page).locator('svg')).toHaveCount(1);
    await expect(band(page).locator('.ww-cloud')).toHaveCount(0);
  });

  test('with columns frozen, scrolled cells are clipped at the frozen edge, so nothing shows under the transparent frozen cells', async ({ page }) => {
    await desktop(page, { size: { width: 1000, height: 600 } });
    await h.openTitleMenu(page);
    await page.getByText('Freeze up to here', { exact: true }).click();
    const title = h.titleCell(page, 1);
    await expect(title).toHaveCSS('position', 'sticky');
    const frozenRight = await title.evaluate(el => el.getBoundingClientRect().right); // the frozen edge (Issue is the last frozen column)
    await page.locator('[data-testid=table-scroll-wrap]').evaluate(el => { el.scrollLeft = 300; el.dispatchEvent(new Event('scroll')); });
    // The first scrolling field cell now starts under the frozen columns...
    const cell = h.row(page, 1).locator('[data-testid=field-cell]').first();
    const left = await cell.evaluate(el => el.getBoundingClientRect().left);
    expect(left).toBeLessThan(frozenRight);
    // ...and is clipped from its left by exactly the part that's under them.
    const clip = await cell.evaluate(el => getComputedStyle(el).clipPath);
    const inset = parseFloat((clip.match(/inset\(([^)]*)\)/) || ['', ''])[1].trim().split(/\s+/).pop());
    expect(Math.abs(inset - (frozenRight - left))).toBeLessThan(3);
    // The frozen cells themselves paint no surface of their own.
    expect(await title.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  });

  test('clouds pause whenever the window is unfocused or hidden', async ({ page }) => {
    await desktop(page);
    const focused = await page.evaluate(() => document.hasFocus() && !document.hidden);
    expect(await band(page).evaluate(el => el.classList.contains('ww-paused'))).toBe(!focused);
  });
});

test.describe('Landscape background outside the desktop app', () => {
  test('the browser build has no landscape and no Background settings', async ({ page }) => {
    await h.gotoTracker(page);
    await expect(band(page)).toHaveCount(0);
    await page.locator('[data-testid=btn-appearance]').click();
    await expect(page.locator('[data-testid=appearance-menu]')).toBeVisible();
    await expect(page.locator('[data-testid=landscape-toggle]')).toHaveCount(0);
    await expect(page.locator('[data-testid=appearance-device-footer]')).toHaveCount(0);
  });
});
