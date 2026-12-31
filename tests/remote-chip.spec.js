// "Where this project lives" chip (tracker bdcbd665, b4b8a51b, 3400c238,
// 588e4785, 747e6820; design handoff design_handoff_local_connected.zip).
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

const REPO = 'owner/chip-repo';
const chip = page => page.locator('[data-testid=remote-chip]');

test.describe('Remote chip: local projects', () => {
  test('a local project shows "Local", and its details explain it, with no Send button', async ({ page }) => {
    await h.gotoTracker(page);
    await expect(chip(page)).toHaveAttribute('data-kind', 'local');
    await expect(page.locator('[data-testid=remote-chip-label]')).toHaveText('Local');
    await expect(page.locator('[data-testid=remote-chip-suffix]')).toHaveCount(0); // never exported: no nagging
    await chip(page).click();
    await expect(page.locator('[data-testid=remote-chip-popover-body]')).toContainText('Only on this computer');
    await expect(page.locator('[data-testid=remote-chip-row-value]').first()).toHaveText('Never');
    // The browser build can't connect a project anywhere.
    await expect(page.locator('[data-testid=remote-chip-btn-connect]')).toHaveCount(0);
    // No Send here: Send stays in the band (Tom, 2026-12-29).
    await expect(page.locator('[data-testid=remote-chip-btn-send]')).toHaveCount(0);
  });

  test('after an export, changes since then are counted in the chip', async ({ page }) => {
    await h.gotoTracker(page);
    await page.locator('[data-testid=btn-export]').click();
    await Promise.all([page.waitForEvent('download'), page.locator('[data-testid=btn-export-jsonl]').click()]);
    await expect(page.locator('[data-testid=remote-chip-suffix]')).toHaveCount(0);
    await h.clickFieldToEdit(page, 1, 'rag');
    await page.locator('div[style*="z-index: 75"]').getByText('At risk').click();
    await expect(page.locator('[data-testid=remote-chip-suffix]')).toHaveText('1 change since export');
    // Survives a reload: kept per browser, not in the file.
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('[data-testid=remote-chip-suffix]')).toHaveText('1 change since export');
  });
});

test.describe('Remote chip: a project connected to a GitHub repo', () => {
  test.beforeEach(async ({ page }) => { await h.stubDesktopRuntime(page); await h.mockGithubApi(page); });

  test('shows the repo, a pending write with Undo, and Undo all puts things back', async ({ page }) => {
    const gh = h.mockGithubContentsApi(page, REPO);
    gh.getResponses = [{ status: 404 }];
    await h.gotoTracker(page);
    await h.setGithubRepoSync(page, { repo: REPO, token: 'ghp_faketoken' });
    await page.addInitScript(() => { window.__wigwagPushDebounceMs = 60000; });
    const pushesBeforeReload = gh.pushCount;
    await page.reload({ waitUntil: 'networkidle' });
    // The reload reconnects (pull, and a write since the mock never has
    // the file): wait for that write before taking any baseline.
    await h.waitUntil(() => Promise.resolve(gh.pushCount > pushesBeforeReload));
    await expect(chip(page)).toHaveAttribute('data-state', 'ok');
    await expect(chip(page)).toHaveAttribute('data-kind', 'github');
    await expect(page.locator('[data-testid=remote-chip-label]')).toHaveText(REPO);
    await h.waitUntil(() => Promise.resolve(gh.pushCount >= 1)); // initial commit
    await expect(chip(page)).toHaveAttribute('data-state', 'ok');
    const pushesBefore = gh.pushCount;
    const before = (await h.fieldCell(page, 1, 'rag').textContent()).trim();

    await h.clickFieldToEdit(page, 1, 'rag');
    await page.locator('div[style*="z-index: 75"]').getByText('At risk').click();
    await expect(chip(page)).toHaveAttribute('data-state', 'pending');
    await expect(page.locator('[data-testid=remote-chip-suffix]')).toContainText('Writing in 0:');
    await chip(page).click();
    await expect(page.locator('[data-testid=remote-chip-popover-body]')).toContainText('nobody else has seen them');
    await page.locator('[data-testid=remote-chip-btn-undo-all]').click();
    await expect(chip(page)).toHaveAttribute('data-state', 'ok');
    await expect(h.fieldCell(page, 1, 'rag')).toHaveText(before);
    await page.waitForTimeout(500);
    expect(gh.pushCount).toBe(pushesBefore); // never written
  });

  test('Write now writes straight away', async ({ page }) => {
    const gh = h.mockGithubContentsApi(page, REPO);
    gh.getResponses = [{ status: 404 }];
    await h.gotoTracker(page);
    await h.setGithubRepoSync(page, { repo: REPO, token: 'ghp_faketoken' });
    await page.addInitScript(() => { window.__wigwagPushDebounceMs = 60000; });
    const pushesBeforeReload = gh.pushCount;
    await page.reload({ waitUntil: 'networkidle' });
    // The reload reconnects (pull, and a write since the mock never has
    // the file): wait for that write before taking any baseline.
    await h.waitUntil(() => Promise.resolve(gh.pushCount > pushesBeforeReload));
    await expect(chip(page)).toHaveAttribute('data-state', 'ok');
    await h.waitUntil(() => Promise.resolve(gh.pushCount >= 1));
    const pushesBefore = gh.pushCount;
    await h.clickFieldToEdit(page, 1, 'rag');
    await page.locator('div[style*="z-index: 75"]').getByText('At risk').click();
    await chip(page).click();
    await page.locator('[data-testid=remote-chip-btn-write-now]').click();
    await expect.poll(() => gh.pushCount).toBe(pushesBefore + 1);
    await expect(chip(page)).toHaveAttribute('data-state', 'ok');
  });

  test('a repo that is gone shows lost access in red, not "waiting"', async ({ page }) => {
    // Every call to the repo is refused, as GitHub does for a repo that's
    // gone private or a token that lost access to it.
    await page.route(new RegExp('^https://api\\.github\\.com/repos/' + REPO.replace('/', '\\/') + '(/.*)?$'), route => route.fulfill({ status: 403, contentType: 'application/json', body: '{"message":"Resource not accessible"}' }));
    await h.gotoTracker(page);
    await h.setGithubRepoSync(page, { repo: REPO, token: 'ghp_faketoken' });
    await expect(chip(page)).toHaveAttribute('data-state', 'no-access');
    await expect(page.locator('[data-testid=remote-chip-suffix]')).toHaveText('No access');
    await chip(page).click();
    await expect(page.locator('[data-testid=remote-chip-popover-title]')).toHaveText('No access to ' + REPO);
    await page.locator('[data-testid=remote-chip-btn-keep-local]').click();
    await expect(chip(page)).toHaveAttribute('data-kind', 'local');
  });
});

test.describe('Project switcher: where each project lives (tracker 8a8b210e)', () => {
  test('the left heading reads Identity, and each project shows Local', async ({ page }) => {
    await h.gotoTracker(page);
    await page.locator('[data-testid=btn-switcher]').first().click();
    const menu = page.locator('[data-testid=switcher-menu]').first();
    await expect(menu).toContainText('IDENTITY');
    await expect(menu).not.toContainText('WHERE');
    const row = menu.locator('[data-testid=switcher-project-row]').first();
    await expect(row.locator('[data-testid=switcher-project-remote]')).toHaveText('Local');
  });

  test('the open project\u2019s tick doesn\u2019t push its remote mark out of line with the others', async ({ page }) => {
    await h.seedTwoIdentities(page, { projects: [{ id: 'project-a', name: 'Project A', identityId: 'identity-a' }, { id: 'project-a2', name: 'Project A2', identityId: 'identity-a' }] });
    await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
    await page.locator('[data-testid=btn-switcher]').first().click();
    const rows = page.locator('[data-testid=switcher-menu]').first().locator('[data-testid=switcher-project-row]');
    await expect(rows).toHaveCount(2);
    const rights = [];
    for (let i = 0; i < 2; i++) {
      const box = await rows.nth(i).locator('[data-testid=switcher-project-remote]').boundingBox();
      rights.push(Math.round(box.x + box.width));
    }
    expect(rights[0]).toBe(rights[1]);
    await expect(rows.locator('[data-testid=switcher-project-tick]')).toHaveCount(2); // both rows keep the slot, filled on one
  });

  test.describe('desktop', () => {
    test.beforeEach(async ({ page }) => { await h.stubDesktopRuntime(page); await h.mockGithubApi(page); });
    test('Connect\u2026 in a local project\u2019s details opens Where it lives', async ({ page }) => {
      await h.gotoTracker(page);
      await chip(page).click();
      await page.locator('[data-testid=remote-chip-btn-connect]').click();
      await expect(page.locator('[data-testid=where-connect-room-btn]')).toBeVisible();
    });
    test('a connected project shows its repo name, and a problem shows in amber or red', async ({ page }) => {
      await page.route(new RegExp('^https://api\\.github\\.com/repos/' + REPO.replace('/', '\\/') + '(/.*)?$'), route => route.fulfill({ status: 403, contentType: 'application/json', body: '{}' }));
      await h.gotoTracker(page);
      await h.setGithubRepoSync(page, { repo: REPO, token: 'ghp_faketoken' });
      await expect(chip(page)).toHaveAttribute('data-state', 'no-access');
      await page.locator('[data-testid=btn-switcher]').first().click();
      const active = page.locator('[data-testid=switcher-menu]').first().locator('[data-testid=switcher-project-row]', { hasText: '✓' });
      await expect(active.locator('[data-testid=switcher-project-remote]')).toHaveText('chip-repo · No access');
    });
  });
});

test.describe('Where this project lives (tracker c7957f47, 3b5a72da, bf63e3c0, 6e0f400a)', () => {
  test.beforeEach(async ({ page }) => { await h.stubDesktopRuntime(page); await h.mockGithubApi(page); });

  test('a local project lists the remotes it can connect to, one at a time', async ({ page }) => {
    await h.gotoTracker(page);
    await h.openProjectPanel(page);
    await h.selectProjectPanelSection(page, 'where');
    await expect(page.locator('[data-testid=where-title]')).toHaveText('Local project');
    await expect(page.locator('[data-testid=where-connect-github]')).toContainText('A file in a repo you can write to.');
    await expect(page.locator('[data-testid=where-connect-room]')).toBeVisible();
    await expect(page.locator('[data-testid=where-connect-webdav]')).toBeVisible();
    await expect(page.locator('[data-testid=where-section]')).toContainText('A project connects to one remote at a time.');
  });

  test('the connect dialog shows who is connecting, the history note, and single-commit mode (off by default)', async ({ page }) => {
    const gh = h.mockGithubContentsApi(page, REPO);
    gh.getResponses = [{ status: 404 }];
    await h.gotoTracker(page);
    await h.openProjectPanel(page);
    await h.selectProjectPanelSection(page, 'where');
    await page.locator('[data-testid=where-connect-github-btn]').click();
    await expect(page.locator('[data-testid=github-connect-identity]')).toContainText('Connecting Personal / Delivery tracker as');
    await expect(page.locator('[data-testid=github-connect-history-note]')).toContainText('history keeps everything ever written');
    await expect(page.locator('[data-testid=github-connect-single-commit]')).toHaveAttribute('aria-checked', 'false');
    await page.locator('[data-testid=github-connect-btn]').click();
    await expect(page.locator('[data-testid=github-connect-error]')).toHaveText('Enter the repo as owner/name.');
    await page.locator('[data-testid=settings-github-repo]').fill('https://github.com/' + REPO);
    await page.locator('[data-testid=github-connect-btn]').click();
    await expect(page.locator('[data-testid=github-connect-modal]')).toHaveCount(0);
    await expect(page.locator('[data-testid=where-title]')).toHaveText('Connected to a GitHub repo');
    await expect(page.locator('[data-testid=where-row-value]').first()).toHaveText(REPO);
    await expect(chip(page)).toHaveAttribute('data-kind', 'github');
  });

  test('disconnecting asks first, then leaves a local project with everything it had', async ({ page }) => {
    const gh = h.mockGithubContentsApi(page, REPO);
    gh.getResponses = [{ status: 404 }];
    await h.gotoTracker(page);
    await h.setGithubRepoSync(page, { repo: REPO, token: 'ghp_faketoken' });
    await h.waitUntil(() => Promise.resolve(gh.pushCount >= 1));
    const rows = await page.locator('[data-testid=row]').count();
    await h.openProjectPanel(page);
    await h.selectProjectPanelSection(page, 'where');
    await page.locator('[data-testid=where-disconnect-btn]').click();
    await expect(page.locator('[data-testid=where-disconnect-confirm]')).toContainText('The repo keeps its last state');
    await page.locator('[data-testid=where-disconnect-confirm-btn]').click();
    await expect(page.locator('[data-testid=where-title]')).toHaveText('Local project');
    await h.closeProjectPanel(page);
    await expect(chip(page)).toHaveAttribute('data-kind', 'local');
    await expect(page.locator('[data-testid=row]')).toHaveCount(rows);
  });
});

test.describe('Connected projects: delete wording, quitting (d579153d, 566aba19)', () => {
  test('deleting in a local project shows no notice', async ({ page }) => {
    await h.gotoTracker(page);
    await h.clickTitleToPeek(page, 1);
    await page.locator('[data-testid=slideover-delete-btn]').click();
    await page.locator('[data-testid=btn-confirm-dialog-confirm]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=delete-notice]')).toHaveCount(0);
  });

  test.describe('desktop', () => {
    test.beforeEach(async ({ page }) => { await h.stubDesktopRuntime(page); await h.mockGithubApi(page); });

    async function connect(page, gh) {
      gh.getResponses = [{ status: 404 }];
      await h.gotoTracker(page);
      await h.setGithubRepoSync(page, { repo: REPO, token: 'ghp_faketoken' });
      await h.waitUntil(() => Promise.resolve(gh.pushCount >= 1));
      await expect(chip(page)).toHaveAttribute('data-state', 'ok');
    }

    test('deleting a written issue says earlier commits still have it, and offers to remove it from history', async ({ page }) => {
      const gh = h.mockGithubContentsApi(page, REPO);
      await connect(page, gh);
      await h.clickTitleToPeek(page, 1);
      await page.locator('[data-testid=slideover-delete-btn]').click();
      await page.locator('[data-testid=btn-confirm-dialog-confirm]').click();
      await expect(page.locator('[data-testid=delete-notice-text]')).toHaveText('Deleted from tracker.jsonl. Earlier commits in ' + REPO + ' still contain it.');
      await page.locator('[data-testid=delete-notice-action]').click();
      await expect(page.locator('[data-testid=squash-history-modal]')).toBeVisible();
      await page.locator('[data-testid=squash-history-cancel-btn]').click();
      await expect(page.locator('[data-testid=squash-history-modal]')).toHaveCount(0);
    });

    test('closing the window with changes waiting asks first (Quit now closes)', async ({ page }) => {
      // Only this test pretends to be a real desktop window: the close
      // request goes through Tauri's onCloseRequested.
      await page.addInitScript(() => {
        window.__closeHandlers = [];
        window.__closed = 0;
        window.__TAURI__ = window.__TAURI__ || {};
        window.__TAURI__.window = { getCurrentWindow: () => ({
          label: 'main',
          onCloseRequested: async fn => { window.__closeHandlers.push(fn); return () => {}; },
          close: async () => { let prevented = false; for (const fn of window.__closeHandlers) await fn({ preventDefault: () => { prevented = true; } }); if (!prevented) window.__closed++; },
          setTitle: async () => {}, isFullscreen: async () => false, isMaximized: async () => false, listen: async () => () => {}, onResized: async () => () => {}
        }) };
      });
      const gh = h.mockGithubContentsApi(page, REPO);
      await page.addInitScript(() => { window.__wigwagPushDebounceMs = 60000; });
      await connect(page, gh);
      await h.clickFieldToEdit(page, 1, 'rag');
      await page.locator('div[style*="z-index: 75"]').getByText('At risk').click();
      await expect(chip(page)).toHaveAttribute('data-state', 'pending');
      await page.evaluate(() => window.__TAURI__.window.getCurrentWindow().close());
      await expect(page.locator('[data-testid=quit-warning-title]')).toHaveText("1 change hasn’t been written yet");
      await expect(page.locator('[data-testid=quit-warning-modal]')).toContainText(REPO);
      expect(await page.evaluate(() => window.__closed)).toBe(0);
      await page.locator('[data-testid=quit-warning-quit-btn]').click();
      await expect.poll(() => page.evaluate(() => window.__closed)).toBe(1);
    });
  });
});

test.describe('Single-commit mode survives a launch', () => {
  test.beforeEach(async ({ page }) => { await h.stubDesktopRuntime(page); await h.mockGithubApi(page); });
  test('turned on in the connect dialog, still on after a reload', async ({ page }) => {
    const gh = h.mockGithubContentsApi(page, REPO);
    gh.getResponses = [{ status: 404 }];
    await h.gotoTracker(page);
    await h.openProjectPanel(page);
    await h.selectProjectPanelSection(page, 'where');
    await page.locator('[data-testid=where-connect-github-btn]').click();
    await page.locator('[data-testid=settings-github-repo]').fill(REPO);
    await page.locator('[data-testid=github-connect-single-commit]').click();
    await page.locator('[data-testid=github-connect-btn]').click();
    await expect(page.locator('[data-testid=where-section]')).toContainText('Only the latest version is kept');
    await page.waitForTimeout(500);
    await page.reload({ waitUntil: 'networkidle' });
    await h.openProjectPanel(page);
    await h.selectProjectPanelSection(page, 'where');
    await expect(page.locator('[data-testid=where-section]')).toContainText('Only the latest version is kept');
  });
});
