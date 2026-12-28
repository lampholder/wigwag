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

  test('rows, the add-item bar and the project bar are opaque; the project bar is a shade of the sky with no mesh', async ({ page }) => {
    await desktop(page);
    expect(await h.row(page, 1).evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
    const bar = page.locator('[data-testid=project-bar]');
    await expect(bar).toHaveCSS('border-bottom-color', 'rgba(0, 0, 0, 0)'); // transparent, not removed
    expect(await bar.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgb(255, 255, 255)');
    await expect(bar.locator('[data-testid=header-pattern-mount]')).toHaveCSS('display', 'none');
  });

  test('toggling the landscape moves nothing below the project bar', async ({ page }) => {
    await desktop(page, { size: { width: 1100, height: 640 } });
    const wrap = page.locator('[data-testid=table-scroll-wrap]');
    const before = (await wrap.boundingBox()).y;
    await page.locator('[data-testid=btn-appearance]').click();
    await page.locator('[data-testid=landscape-toggle]').click();
    await expect(band(page)).toHaveCount(0);
    expect((await wrap.boundingBox()).y).toBe(before);
    await page.locator('[data-testid=landscape-toggle]').click();
    await expect(band(page)).toHaveCount(1);
    expect((await wrap.boundingBox()).y).toBe(before);
  });

  test('the calm palette: one hue, and no ridge darker than 58% lightness in light mode', async ({ page }) => {
    await desktop(page);
    const fills = await band(page).locator('path').evaluateAll(ps => ps.map(p => p.getAttribute('fill')));
    const ridge = fills.filter(f => /^hsl\(/.test(f));
    expect(ridge.length).toBeGreaterThan(5);
    for (const f of ridge) {
      const [hue, , l] = f.match(/[\d.]+/g).map(Number);
      expect(hue).toBe(230);
      expect(l).toBeGreaterThanOrEqual(58);
    }
  });

  test('a long table: shadows inside the card\'s edges, sky-coloured corner fillers, the pill straddling the bottom edge', async ({ page }) => {
    await desktop(page, { size: { width: 1100, height: 640 } });
    const wrap = page.locator('[data-testid=table-scroll-wrap]');
    const header = page.locator('[data-testid=header-row-number-gutter]');
    // A wide table still runs to the window's right edge (the scroll area spans the window).
    expect(Math.round((await wrap.boundingBox()).width)).toBe(1100);
    await expect(header).toHaveCSS('border-top-left-radius', '8px');
    await expect(page.locator('[data-testid=table-scroll-shadow-bottom]')).toBeVisible();
    await expect(page.locator('[data-testid=table-scroll-shadow-top]')).toHaveCount(0);
    // No fade into the scene.
    expect(await wrap.evaluate(el => getComputedStyle(el).webkitMaskImage || getComputedStyle(el).maskImage)).toBe('none');
    // The pill straddles the card's bottom edge.
    const wrapBox = await wrap.boundingBox();
    const pill = await page.locator('[data-testid=more-below-pill]').boundingBox();
    expect(Math.abs((pill.y + pill.height / 2) - (wrapBox.y + wrapBox.height))).toBeLessThan(3);
    // Scrolled down: the top shadow appears, the header keeps its rounded
    // corners, and the squares behind them paint the sky fixed to the
    // window, hiding rows that pass under the corners; at the end the
    // bottom shadow goes.
    await wrap.evaluate(el => { el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event('scroll')); });
    await expect(page.locator('[data-testid=table-scroll-shadow-top]')).toHaveCount(1);
    await expect(header).toHaveCSS('border-top-left-radius', '8px');
    const fillers = await page.evaluate(() => [...document.querySelectorAll('[aria-hidden=true]')]
      .filter(el => el.style.width === '12px' && el.style.height === '12px' && !el.style.borderTopLeftRadius && !el.style.borderTopRightRadius)
      .map(el => { const cs = getComputedStyle(el); return { image: cs.backgroundImage, attachment: cs.backgroundAttachment }; }));
    expect(fillers.length).toBe(2);
    for (const f of fillers) { expect(f.image).toContain('linear-gradient'); expect(f.attachment).toBe('fixed'); }
    await expect(page.locator('[data-testid=table-scroll-shadow-bottom]')).toHaveCount(0);
  });

  test('with the landscape off, a long table fades out at the bottom as before, with no scroll shadows', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('wigwag.landscape', 'off'));
    await desktop(page, { size: { width: 1100, height: 640 } });
    const wrap = page.locator('[data-testid=table-scroll-wrap]');
    expect(await wrap.evaluate(el => getComputedStyle(el).webkitMaskImage || getComputedStyle(el).maskImage)).toContain('linear-gradient');
    await expect(page.locator('[data-testid=table-scroll-shadow-bottom]')).toHaveCount(0);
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
