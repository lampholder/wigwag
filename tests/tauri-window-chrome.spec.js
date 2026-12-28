// Tracker b8f4ba10: Tauri windowed-mode chrome -- a native-feeling
// two-tier titlebar (drag region, platform-appropriate window controls)
// replacing the native OS decorations (decorations:false on Windows/
// Linux, titleBarStyle:"Overlay" keeping real traffic lights on macOS --
// see src-tauri/tauri.conf.json / tauri.macos.conf.json). This file
// covers the web-side logic (right calls fire, right conditional
// rendering) against a mocked window.__TAURI__.window -- it cannot
// verify the actual native chrome rendering, which genuinely needs a
// real Tauri build on each platform.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

async function stubTauriWindow(page, { version, updater = false, failFirstNSetTitleCalls = 0 } = {}) {
  await page.addInitScript(({ appVersion, withUpdater, failFirstN }) => {
    window.__windowCalls = { minimize: 0, toggleMaximize: 0, close: 0 };
    window.__titleCalls = []; // every ATTEMPT, including ones that go on to fail
    window.__titleCallAttempts = 0;
    window.__TAURI__ = window.__TAURI__ || {};
    window.__TAURI__.window = {
      getCurrentWindow: () => ({
        minimize: () => { window.__windowCalls.minimize++; },
        toggleMaximize: () => { window.__windowCalls.toggleMaximize++; },
        close: () => { window.__windowCalls.close++; },
        isFullscreen: () => Promise.resolve(!!window.__isFullscreen),
        setTitle: (t) => {
          window.__titleCallAttempts++;
          if (window.__titleCallAttempts <= failFirstN) return Promise.reject(new Error('simulated setTitle failure'));
          window.__titleCalls.push(t);
          return Promise.resolve();
        },
      })
    };
    if (appVersion) {
      window.__TAURI__.app = { getVersion: () => Promise.resolve(appVersion) };
    }
    if (withUpdater) {
      window.__updaterCheckCalls = 0;
      window.__TAURI__.updater = { check: () => { window.__updaterCheckCalls++; return Promise.resolve(null); } };
    }
  }, { appVersion: version, withUpdater: updater, failFirstN: failFirstNSetTitleCalls });
}
async function stubPlatform(page, platform) {
  await page.addInitScript((p) => {
    Object.defineProperty(navigator, 'platform', { get: () => p });
  }, platform);
}

// window.__TAURI__.core.invoke is the real call surface for any plain
// Rust #[tauri::command] (open_project_window included) -- see
// connected_source_* for the existing pattern this mirrors. Tracks
// every call so a test can assert the command name and args, without
// a real Rust process behind it.
async function stubTauriInvoke(page) {
  await page.addInitScript(() => {
    window.__invokeCalls = [];
    window.__TAURI__ = window.__TAURI__ || {};
    window.__TAURI__.core = { invoke: (cmd, args) => { window.__invokeCalls.push({ cmd, args }); return Promise.resolve(); } };
  });
}

test.describe('Tauri windowed-mode titlebar', () => {
  test('outside the Tauri runtime, no window-control buttons render -- native OS chrome is still in play there', async ({ page }) => {
    await h.gotoTracker(page);
    await expect(page.locator('[data-testid=btn-window-minimize]')).toHaveCount(0);
    await expect(page.locator('[data-testid=btn-window-toggle-maximize]')).toHaveCount(0);
    await expect(page.locator('[data-testid=btn-window-close]')).toHaveCount(0);
  });

  test('the drag-region attribute is present unconditionally -- inert outside a real Tauri webview, nothing to gate', async ({ page }) => {
    await h.gotoTracker(page);
    expect(await page.locator('[data-tauri-drag-region]').count()).toBeGreaterThan(0);
  });

  test('Tauri on Windows/Linux: custom minimize/maximize/close buttons appear, each wired to the real window API', async ({ page }) => {
    await stubTauriWindow(page);
    await stubPlatform(page, 'Win32');
    await h.gotoTracker(page);

    await expect(page.locator('[data-testid=btn-window-minimize]')).toBeVisible();
    await expect(page.locator('[data-testid=btn-window-toggle-maximize]')).toBeVisible();
    await expect(page.locator('[data-testid=btn-window-close]')).toBeVisible();

    await page.locator('[data-testid=btn-window-minimize]').click();
    await page.locator('[data-testid=btn-window-toggle-maximize]').click();
    await page.locator('[data-testid=btn-window-close]').click();
    await expect.poll(() => page.evaluate(() => window.__windowCalls)).toEqual({ minimize: 1, toggleMaximize: 1, close: 1 });
  });

  test('Tauri on macOS: custom window-control buttons are absent -- real native traffic lights are used instead', async ({ page }) => {
    await stubTauriWindow(page);
    await stubPlatform(page, 'MacIntel');
    await h.gotoTracker(page);

    await expect(page.locator('[data-testid=btn-window-minimize]')).toHaveCount(0);
    await expect(page.locator('[data-testid=btn-window-toggle-maximize]')).toHaveCount(0);
    await expect(page.locator('[data-testid=btn-window-close]')).toHaveCount(0);
  });

  test('Tauri on macOS: fullscreen drops the traffic-light spacer so the logo moves left, and it comes back on leaving fullscreen', async ({ page }) => {
    await stubTauriWindow(page);
    await stubPlatform(page, 'MacIntel');
    await h.gotoTracker(page);
    const spacer = page.locator('[data-testid=mac-traffic-light-spacer]');
    await expect(spacer).toHaveCount(1);
    const wordmark = page.locator('[data-tauri-drag-region]').first().getByText('Wigwag', { exact: true });
    const leftBefore = (await wordmark.boundingBox()).x;

    // Entering fullscreen resizes the webview.
    await page.evaluate(() => { window.__isFullscreen = true; window.dispatchEvent(new Event('resize')); });
    await expect(spacer).toHaveCount(0);
    expect((await wordmark.boundingBox()).x).toBeLessThan(leftBefore - 40);

    await page.evaluate(() => { window.__isFullscreen = false; window.dispatchEvent(new Event('resize')); });
    await expect(spacer).toHaveCount(1);
  });

  test('Tauri on macOS: a fullscreen state reached without a final resize is still picked up once the transition settles', async ({ page }) => {
    await stubTauriWindow(page);
    await stubPlatform(page, 'MacIntel');
    await h.gotoTracker(page);
    // The window reports fullscreen only after its last resize event.
    await page.evaluate(() => { window.dispatchEvent(new Event('resize')); window.__isFullscreen = true; });
    await expect(page.locator('[data-testid=mac-traffic-light-spacer]')).toHaveCount(0, { timeout: 3000 });
  });

  // design_handoff_slideover_titlebar.zip, option 8a.
  test('Tauri: a full-page slide-over and its scrim start below the title bar, which stays on top with its contents dimmed and inert', async ({ page }) => {
    await stubTauriWindow(page);
    await stubPlatform(page, 'Win32');
    await h.gotoTracker(page);
    const bar = page.locator('[data-testid=app-titlebar]');
    const barBottom = (await bar.boundingBox()).height;
    await h.openSlideover(page, 1);
    expect(Math.round((await page.locator('[data-testid=slideover]').boundingBox()).y)).toBe(Math.round(barBottom));
    expect(Math.round((await page.locator('[data-testid=slideover-overlay]').boundingBox()).y)).toBe(Math.round(barBottom));
    // The slide-over still reaches the bottom of the window.
    const so = await page.locator('[data-testid=slideover]').boundingBox();
    expect(Math.round(so.y + so.height)).toBe(page.viewportSize().height);

    // The title bar is on top: what's at its centre is the bar, not the scrim.
    const box = await bar.boundingBox();
    const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).closest('[data-testid=app-titlebar]') !== null, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
    expect(hit).toBe(true);
    // Everything but the window controls is dimmed and inert...
    const dims = page.locator('[data-testid=app-titlebar] [data-titlebar-dim]');
    await expect(dims).toHaveCount(2);
    for (let i = 0; i < 2; i++) {
      await expect(dims.nth(i)).toHaveCSS('opacity', '0.45');
      expect(await dims.nth(i).evaluate(el => el.inert)).toBe(true);
    }
    // ...and a click on the bar doesn't close the slide-over.
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('[data-testid=slideover]')).toBeVisible();
    // The window controls stay fully working.
    await page.locator('[data-testid=btn-window-minimize]').click();
    await expect.poll(() => page.evaluate(() => window.__windowCalls.minimize)).toBe(1);

    // Closing restores the title bar.
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid=slideover]')).toHaveCount(0);
    for (let i = 0; i < 2; i++) {
      await expect(dims.nth(i)).toHaveCSS('opacity', '1');
      expect(await dims.nth(i).evaluate(el => el.inert)).toBe(false);
    }
  });

  test('Tauri: the project panel starts below the title bar too, and in fullscreen it is full height again, live', async ({ page }) => {
    await stubTauriWindow(page);
    await stubPlatform(page, 'MacIntel');
    await h.gotoTracker(page);
    const barHeight = Math.round((await page.locator('[data-testid=app-titlebar]').boundingBox()).height);
    await h.openProjectPanel(page);
    const panel = page.locator('[data-testid=notes-panel]');
    await expect.poll(async () => Math.round((await panel.boundingBox()).y)).toBe(barHeight);
    await page.evaluate(() => { window.__isFullscreen = true; window.dispatchEvent(new Event('resize')); });
    await expect.poll(async () => Math.round((await panel.boundingBox()).y)).toBe(0);
    await page.evaluate(() => { window.__isFullscreen = false; window.dispatchEvent(new Event('resize')); });
    await expect.poll(async () => Math.round((await panel.boundingBox()).y)).toBe(barHeight);
  });

  test('outside Tauri, a slide-over still starts at the very top, with the title bar untouched', async ({ page }) => {
    await h.gotoTracker(page);
    await h.openSlideover(page, 1);
    expect(Math.round((await page.locator('[data-testid=slideover]').boundingBox()).y)).toBe(0);
    await expect(page.locator('[data-testid=app-titlebar] [data-titlebar-dim]').first()).toHaveCSS('opacity', '1');
  });

  test('outside Tauri entirely, the header still renders its normal content (logo, search, appearance) unaffected', async ({ page }) => {
    await h.gotoTracker(page);
    await expect(page.getByText('Wigwag', { exact: true })).toBeVisible();
    await expect(page.locator('[data-testid=btn-global-search]')).toBeVisible();
    await expect(page.locator('[data-testid=btn-appearance]')).toBeVisible();
  });
});

test.describe('Tauri windowed-mode status bar', () => {
  const REPO = 'acme/tracker-data';

  test('outside Tauri: normal footer still renders exactly as before, no status bar', async ({ page }) => {
    await h.gotoTracker(page);
    await expect(page.locator('[data-testid=app-footer]')).toBeVisible();
    await expect(page.locator('[data-testid=app-status-bar]')).toHaveCount(0);
  });

  // Tracker 1bf10151 (Tom's follow-up on 0ff73acf): the bar should show
  // ALL info items in a row, separated by middots -- same as the old
  // inline footer -- not just one item with everything else tucked
  // behind the (i) icon. The (i) button only exists at all once there
  // genuinely isn't room to show everything (see the next test).
  test('Tauri windowed, normal width: every item shows in one row (github sync, view source, format, version), no (i) button, never "Up to date"', async ({ page }) => {
    await h.stubDesktopRuntime(page); // the real desktop app always has __TAURI__.core too
    await stubTauriWindow(page, { version: '0.1.50', updater: true });
    const gh = h.mockGithubContentsApi(page, REPO);
    gh.getResponses = [{ status: 404 }];
    await page.setViewportSize({ width: 1600, height: 900 });
    await h.gotoTracker(page);
    await h.setGithubRepoSync(page, { repo: REPO, token: 'ghp_faketoken' });
    await page.waitForTimeout(400);

    await expect(page.locator('[data-testid=app-footer]')).toHaveCount(0);
    const row = page.locator('[data-testid=status-bar-info-row]');
    await expect(page.locator('[data-testid=status-bar-github-sync]')).toContainText(REPO);
    await expect(row).toContainText('View source');
    await expect(row).toContainText('Format');
    const versionSpan = page.locator('[data-testid=status-bar-app-version]');
    await expect(versionSpan).toContainText('0.1.50');
    await expect(versionSpan).not.toContainText('Up to date'); // never shown at rest, per Tom's own call
    await expect(page.locator('[data-testid=btn-status-bar-overflow]')).toHaveCount(0);

    // Clicking the version itself still triggers a check.
    const callsBefore = await page.evaluate(() => window.__updaterCheckCalls);
    await versionSpan.click();
    await page.waitForTimeout(300);
    await expect.poll(() => page.evaluate(() => window.__updaterCheckCalls)).toBeGreaterThan(callsBefore);
  });

  // Too narrow for everything: items leave the row one at a time, from
  // the right, into the (i) popover -- which holds exactly the hidden
  // ones (Tom, 2026-12-28; it used to hide everything at once). Still
  // never "Up to date".
  test('Tauri windowed, narrowing the window hides status bar items one by one into the (i) popover', async ({ page }) => {
    test.setTimeout(120000); // a sweep across widths
    await h.stubDesktopRuntime(page);
    await stubTauriWindow(page, { version: '0.1.50' });
    const gh = h.mockGithubContentsApi(page, REPO);
    gh.getResponses = [{ status: 404 }];
    await page.setViewportSize({ width: 1600, height: 900 });
    await h.gotoTracker(page);
    await h.setGithubRepoSync(page, { repo: REPO, token: 'ghp_faketoken' });
    await page.waitForTimeout(400);
    const order = ['github', 'source', 'updated', 'format', 'version'];
    const shownItems = () => page.locator('[data-testid=status-bar-info-row] [data-sb-item]').evaluateAll(els => els.filter(e => getComputedStyle(e).display !== 'none').map(e => e.getAttribute('data-sb-item')));
    const present = await page.locator('[data-testid=status-bar-info-row] [data-sb-item]').evaluateAll(els => els.map(e => e.getAttribute('data-sb-item')));
    expect(present).toEqual(order.filter(k => present.includes(k)));
    expect(await shownItems()).toEqual(present);
    await expect(page.locator('[data-testid=btn-status-bar-overflow]')).toHaveCount(0);

    const seenCounts = new Set();
    let last = present.length;
    // Down to just above the mobile layout (max-width: 640px), which has
    // no status bar.
    for (let w = 1500; w >= 650; w -= 10) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(60);
      const shown = await shownItems();
      // Always a prefix of the full row: items go from the right.
      expect(shown).toEqual(present.slice(0, shown.length));
      expect(shown.length).toBeLessThanOrEqual(last);
      last = shown.length;
      seenCounts.add(shown.length);
      // Nothing visible spills past the row.
      const fits = await page.locator('[data-testid=status-bar-info-row]').evaluate(el => el.scrollWidth <= el.clientWidth + 1);
      expect(fits).toBe(true);
      if (shown.length < present.length) {
        await expect(page.locator('[data-testid=btn-status-bar-overflow]')).toBeVisible();
      }
    }
    // One by one, not all at once: every count from all-shown down to the
    // fewest reached, with no jumps, and at least three items gone by the end.
    const fewest = Math.min(...seenCounts);
    expect(fewest).toBeLessThanOrEqual(present.length - 3);
    for (let n = fewest; n <= present.length; n++) expect(seenCounts.has(n)).toBe(true);

    // Partway: the popover holds exactly what's hidden.
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.waitForTimeout(100);
    for (let w = 1500; w >= 650; w -= 10) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(60);
      if ((await shownItems()).length === present.length - 2) break;
    }
    await page.locator('[data-testid=btn-status-bar-overflow]').click();
    const popover = page.locator('[data-testid=status-bar-overflow-popover]');
    await expect(popover).toBeVisible();
    await expect(popover.locator('[data-testid=status-bar-popover-app-version]')).toContainText('0.1.50');
    await expect(popover).toContainText('Format');
    await expect(popover).not.toContainText('View source');
    await expect(popover).not.toContainText(REPO);
    await expect(popover).not.toContainText('Up to date');
    await page.mouse.click(640, 400);
    await expect(popover).toHaveCount(0);
  });
});

// Tracker 0ff73acf, Tom's resolution after the initial implementation
// conflicted with interaction.spec.js's "Keep add an item reachable"
// suite (a short table deliberately stays content-height there, add-
// item box close to the last row): fill-to-bottom is Tauri-windowed-
// only. "It feels natural for a webpage to end high up the page, but
// for a native window it feels unnatural" -- web/widget/mobile keep
// the existing reachability behavior unchanged.
test.describe('Tauri windowed-mode: table region fills the window', () => {
  test('outside Tauri: a short table still stays content-height (unchanged, interaction.spec.js owns this)', async ({ page }) => {
    await h.gotoTracker(page);
    await expect.poll(() => page.locator('[data-testid=table-region]').evaluate(el => getComputedStyle(el).flexGrow)).toBe('0');
    const flexGrow = await page.locator('[data-testid=table-region]').evaluate(el => getComputedStyle(el).flexGrow);
    expect(flexGrow).toBe('0');
  });

  test('Tauri windowed: a short table grows to fill the window, anchoring the add-item bar to the bottom', async ({ page }) => {
    await stubTauriWindow(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await h.gotoTracker(page);
    await expect.poll(() => page.locator('[data-testid=table-region]').evaluate(el => getComputedStyle(el).flexGrow)).toBe('1');
    const flexGrow = await page.locator('[data-testid=table-region]').evaluate(el => getComputedStyle(el).flexGrow);
    expect(flexGrow).toBe('1');
    const tableBox = await page.locator('[data-testid=table-scroll-wrap]').boundingBox();
    expect(tableBox.height).toBeGreaterThan(600);
  });
});

// Tracker: multiple independent windows, same underlying data (Tom:
// "look at two projects simultaneously/on different desktops"). The
// new window itself (a real OS window, a real second webview) can't be
// spawned or observed in this sandbox -- no display server, and no
// Tauri test harness exists for this suite regardless. What IS fully
// testable here: that right-click on a switcher project row invokes
// the real Rust command with the right args when in Tauri, and is a
// complete no-op (native browser menu, untouched) everywhere else. The
// underlying "two independent contexts, same live-synced data" behavior
// this new window relies on is already proven by the full
// cross-tab-sync.spec.js suite (same mechanism, via tabs) -- not
// re-tested here.
test.describe('"Open in new window" (switcher project row right-click)', () => {
  test('outside the Tauri runtime, right-click does nothing custom -- no popover, no preventDefault (native menu stays in play)', async ({ page }) => {
    await h.gotoTracker(page);
    await h.openTrackerSwitcher(page);
    const row = page.locator('[data-testid=switcher-project-row]').first();
    await row.click({ button: 'right' });
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=switcher-row-context-menu]')).toHaveCount(0);
  });

  test('in Tauri, right-clicking a project row opens a popover; "Open in new window" invokes open_project_window with that project\'s id and name', async ({ page }) => {
    await stubTauriWindow(page);
    await stubTauriInvoke(page);
    await h.gotoTracker(page);
    await h.openTrackerSwitcher(page);
    await h.createNamedBlankProject(page, 'Second project for right-click');
    await h.openTrackerSwitcher(page);

    const row = h.milestoneRow(page, 'Second project for right-click');
    const projectId = await row.getAttribute('data-project-id');
    await row.click({ button: 'right' });

    const menu = page.locator('[data-testid=switcher-row-context-menu]');
    await expect(menu).toBeVisible();
    await expect(menu).toContainText('Open in new window');

    await page.locator('[data-testid=switcher-row-context-open-new-window]').click();
    await expect(menu).toHaveCount(0); // closes itself after firing

    // media_store_list is a real, unrelated boot-time call (tracker
    // e16588b6's refreshMediaStoreIndex, componentDidMount) that fires
    // any time window.__TAURI__.core exists, same gate as every other
    // native-only feature here -- filtered out since this test is about
    // open_project_window specifically, not that.
    const calls = (await page.evaluate(() => window.__invokeCalls)).filter(c => c.cmd === 'open_project_window'); // only the call under test -- boot makes unrelated native calls (media store, MCP)
    expect(calls).toEqual([{ cmd: 'open_project_window', args: { projectId, projectName: 'Second project for right-click' } }]);
  });

  test('the popover dismisses on outside click, same as every other overlay', async ({ page }) => {
    await stubTauriWindow(page);
    await stubTauriInvoke(page);
    await h.gotoTracker(page);
    await h.openTrackerSwitcher(page);
    const row = page.locator('[data-testid=switcher-project-row]').first();
    await row.click({ button: 'right' });
    await expect(page.locator('[data-testid=switcher-row-context-menu]')).toBeVisible();

    await page.mouse.click(640, 400);
    await expect(page.locator('[data-testid=switcher-row-context-menu]')).toHaveCount(0);
  });
});

// Tracker: multiple independent windows. The OS-level window title must
// always reflect whatever project THIS window currently has open --
// every window, including the first/main one (set once at boot here,
// not just at creation time for a window opened via "Open in new
// window"), and kept in sync afterward.
test.describe('Tauri windowed-mode: OS window title tracks the active project', () => {
  test('the title reflects the active project right from boot, not just after opening a new window', async ({ page }) => {
    await stubTauriWindow(page);
    await h.gotoTracker(page);
    await expect.poll(() => page.evaluate(() => window.__titleCalls)).toEqual(['Wigwag — Delivery tracker']);
  });

  test('switching the active project in this window updates its title', async ({ page }) => {
    await stubTauriWindow(page);
    await h.gotoTracker(page);
    await h.openTrackerSwitcher(page);
    // createNamedBlankProject is create-then-rename as two real, separate
    // steps -- the title correctly tracks the switch to the new (still
    // default-named) project first, then the rename, rather than only
    // the final state.
    await h.createNamedBlankProject(page, 'Second Project');
    await page.waitForTimeout(400);
    // Dedupe adjacent repeats before comparing -- the cache only updates
    // on a CONFIRMED successful setTitle (see persistProjectIndex's own
    // comment on why that matters for retrying a failed attempt), so two
    // renders computing the same title in the same tick can both fire
    // before either resolves. Harmless (an identical title set twice),
    // but means the exact call count isn't the thing worth asserting --
    // the real sequence of DISTINCT titles is.
    const calls = await page.evaluate(() => window.__titleCalls);
    const distinct = calls.filter((c, i) => c !== calls[i - 1]);
    expect(distinct).toEqual(['Wigwag — Delivery tracker', 'Wigwag — Untitled Project 1', 'Wigwag — Second Project']);
  });

  // Live-reported (Tom): an earlier version of this deduped on projectId
  // alone -- renaming the CURRENTLY-active project without switching
  // away from it left the title stale forever, since the id never
  // changes. Dedupes on the computed title string itself instead.
  test('renaming the currently-active project updates its title too, even with no switch involved', async ({ page }) => {
    await stubTauriWindow(page);
    await h.gotoTracker(page);
    await page.waitForTimeout(400);
    await h.renameActiveProject(page, 'Renamed Without Switching');
    await expect.poll(() => page.evaluate(() => window.__titleCalls)).toEqual(['Wigwag — Delivery tracker', 'Wigwag — Renamed Without Switching']);
  });

  test('outside the Tauri runtime, no setTitle call is ever attempted', async ({ page }) => {
    await h.gotoTracker(page);
    await h.openTrackerSwitcher(page);
    await h.createNamedBlankProject(page, 'Second Project');
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.__titleCalls)).toBeUndefined();
  });

  // Live-reported (Tom): the name didn't show on first load, only after
  // an explicit switch/rename -- see persistProjectIndex's own comment
  // for the full root-cause story. Boot genuinely produces more than one
  // componentDidUpdate call with the SAME computed title (the boot
  // splash's own fade-phase state transitions) even with zero user
  // interaction -- forcing the very first attempt to fail simulates the
  // real race, and a later same-title render during that same boot
  // sequence must retry it rather than treating the failed attempt as
  // done.
  test('a failed first setTitle attempt at boot is retried by a later render, not left stuck forever', async ({ page }) => {
    await stubTauriWindow(page, { failFirstNSetTitleCalls: 1 });
    await h.gotoTracker(page);
    await expect.poll(() => page.evaluate(() => window.__titleCallAttempts)).toBeGreaterThan(1); // at least one retry beyond the forced failure
    const calls = await page.evaluate(() => window.__titleCalls);
    expect(calls.length).toBeGreaterThan(0); // it DID land eventually, just not on attempt 1
    expect(calls.every(c => c === 'Wigwag — Delivery tracker')).toBe(true);
  });

  // Live-reported (Tom), a second time, after the fix above already
  // shipped: the boot splash's own two fade-phase renders (+260ms/
  // +680ms) are the ONLY retry opportunities on a genuinely idle boot --
  // this test's mock (unlike the one above) fails BOTH of those, with
  // zero further interaction, simulating a real native setTitle() IPC
  // round-trip that's still racing window creation past that whole
  // window on a slower boot. scheduleWindowTitleBootRetries' own
  // schedule (1s/3s/8s, decoupled from the splash entirely) is what
  // must land it here -- without that backstop this reproduces the
  // exact original report a second time: nothing left to retry.
  test('even if BOTH of the boot splash\'s own fade-phase attempts fail, the independent 1s/3s/8s backstop still lands the title with zero further interaction', async ({ page }) => {
    await stubTauriWindow(page, { failFirstNSetTitleCalls: 2 });
    await h.gotoTracker(page);
    // Forcing BOTH of the splash's own two attempts to fail means
    // nothing but the independent backstop schedule could possibly
    // land this -- without it, __titleCalls would stay empty forever
    // with zero further interaction.
    await h.waitUntil(async () => (await page.evaluate(() => window.__titleCalls)).length > 0, 9000);
    await expect.poll(() => page.evaluate(() => window.__titleCallAttempts)).toBeGreaterThan(2); // at least one retry beyond both forced failures
    const calls = await page.evaluate(() => window.__titleCalls);
    expect(calls).toEqual(['Wigwag — Delivery tracker']);
  });
});
