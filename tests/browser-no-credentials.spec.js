// The web and widget builds never hold credentials: they can only fetch
// public GitHub issues anonymously. GitHub project sync (a token, pushing
// and pulling a project's tracker.jsonl) and mention notifications are
// desktop-app only -- see githubSyncAvailable / notificationsAvailable in
// src/wigwag-app.js. Tokens an older browser build
// saved are deleted on load, with a one-time notice.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

const TOKEN = 'ghp_browserShouldNeverKeepThis0000000000';
const PROJECT_TOKEN = 'github_pat_projectOverrideShouldGoToo00000';

async function allStoredText(page) {
  const ls = await page.evaluate(() => Object.keys(localStorage).map(k => k + '=' + localStorage.getItem(k)).join('\n'));
  const doc = await h.readActiveMilestoneDoc(page);
  return ls + '\n' + JSON.stringify(doc);
}

test.describe('Web build: no credentials, no GitHub sync', () => {
  test('there is no GitHub sync UI: no Project sync settings, no repo/token fields, no Connect remote', async ({ page }) => {
    await h.gotoTracker(page);
    await h.openSettings(page);
    await expect(page.locator('[data-testid=settings-nav-item][data-section-id=identity]')).toHaveCount(1);
    await expect(page.locator('[data-testid=settings-nav-item][data-section-id=remoteDataStores]')).toHaveCount(0);
    await expect(page.locator('[data-testid=settings-nav-item][data-section-id=notifications]')).toHaveCount(0);
    await expect(page.locator('[data-testid=settings-github-token]')).toHaveCount(0);
    await page.mouse.click(10, 10);
    await page.waitForTimeout(150);

    await h.openProjectPanel(page);
    await expect(page.locator('[data-testid=project-panel-nav-item][data-section-id=sync]')).toContainText('Export');
    await h.selectProjectPanelSection(page, 'sync');
    await expect(page.locator('[data-testid=btn-export-csv]')).toBeVisible();
    await expect(page.locator('[data-testid=settings-github-repo]')).toHaveCount(0);
    await expect(page.locator('[data-testid=settings-github-token-override]')).toHaveCount(0);
    // Where it lives: local, and nowhere to connect from a browser.
    await h.selectProjectPanelSection(page, 'where');
    await expect(page.locator('[data-testid=where-title]')).toHaveText('Local project');
    await expect(page.locator('[data-testid=where-connect-github-btn]')).toHaveCount(0);
    await expect(page.locator('[data-testid=where-cant-connect]')).toBeVisible();
    await h.closeProjectPanel(page);

    await page.locator('[data-testid=btn-switcher]').click();
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=btn-connect-remote-appbar]')).toHaveCount(0);
  });

  test('tokens an older browser build saved are deleted on load, once, with a notice -- and a configured repo never syncs', async ({ page }) => {
    const githubCalls = [];
    await page.route('https://api.github.com/**', async route => {
      githubCalls.push(route.request().url());
      await route.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' });
    });
    await h.gotoTracker(page);
    await expect(page.locator('[data-testid=credentials-removed-notice]')).toHaveCount(0);

    // What an older browser build left behind: a token on the identity,
    // in the legacy secrets blob, a dead proxy secret, and a per-project
    // token on a project set up to sync.
    await page.evaluate(({ token }) => {
      const ids = JSON.parse(localStorage.getItem('git_native_tracker_identities_v1'));
      ids.identities = ids.identities.map(i => ({ ...i, githubToken: token, jiraProxySecret: 'old-proxy-secret', pushRelaySecret: 'old-relay-secret' }));
      localStorage.setItem('git_native_tracker_identities_v1', JSON.stringify(ids));
      const secrets = JSON.parse(localStorage.getItem('git_native_tracker_secrets_v1') || '{}');
      localStorage.setItem('git_native_tracker_secrets_v1', JSON.stringify({ ...secrets, githubToken: token }));
    }, { token: TOKEN });
    const doc = await h.readActiveMilestoneDoc(page);
    await h.writeActiveMilestoneDoc(page, { ...doc, githubRepo: 'someone/tracker', githubRepoPath: 'tracker.jsonl', githubTokenOverride: PROJECT_TOKEN });

    await page.reload({ waitUntil: 'networkidle' });
    await h.waitForBootSplashGone(page);
    await page.waitForTimeout(600);

    await expect(page.locator('[data-testid=credentials-removed-notice]')).toBeVisible();
    await expect(page.locator('[data-testid=credentials-removed-notice]')).toContainText('only available in the desktop app');
    const stored = await allStoredText(page);
    expect(stored).not.toContain(TOKEN);
    expect(stored).not.toContain(PROJECT_TOKEN);
    expect(stored).not.toContain('old-proxy-secret');
    expect(stored).not.toContain('old-relay-secret');
    // The repo setting itself isn't a credential and stays, but nothing syncs.
    expect((await h.readActiveMilestoneDoc(page)).githubRepo).toBe('someone/tracker');
    expect(githubCalls.filter(u => u.includes('/contents/') || u.includes('/user'))).toEqual([]);
    await expect(page.locator('[data-testid=footer-github-sync], [data-testid=status-bar-github-sync]')).toHaveCount(0);

    await page.locator('[data-testid=credentials-removed-notice-dismiss]').click();
    await expect(page.locator('[data-testid=credentials-removed-notice]')).toHaveCount(0);
    // Nothing left to delete, so no notice the next time.
    await page.reload({ waitUntil: 'networkidle' });
    await h.waitForBootSplashGone(page);
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=credentials-removed-notice]')).toHaveCount(0);
  });

  test('a link to a project this copy has never seen offers import only, not Connect remote', async ({ page }) => {
    await page.goto(h.TRACKER_PATH + '#/project/does-not-exist-xyz');
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid=unknown-project-cold-import-btn]')).toBeVisible();
    await expect(page.locator('[data-testid=unknown-project-cold-connect-btn]')).toHaveCount(0);
  });

  test('the desktop app still has GitHub sync and notifications', async ({ page }) => {
    await h.stubDesktopRuntime(page);
    await h.gotoTracker(page);
    await h.openSettings(page);
    await expect(page.locator('[data-testid=settings-nav-item][data-section-id=remoteDataStores]')).toHaveCount(1);
    await expect(page.locator('[data-testid=settings-nav-item][data-section-id=notifications]')).toHaveCount(1);
    await page.mouse.click(10, 10);
    await page.waitForTimeout(150);
    await page.locator('[data-testid=btn-switcher]').click();
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=btn-connect-remote-appbar]')).toHaveCount(1);
  });
});
