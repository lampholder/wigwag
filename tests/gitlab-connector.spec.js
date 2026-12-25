// Tracker 97a460ae: GitLab as a 4th built-in connector kind.
//   - Added via "+ Add source" -> GitLab (no grandfathered fixed row).
//   - Instance URL (https://gitlab.com by default, or a self-hosted
//     instance) + an optional personal access token sent as PRIVATE-TOKEN.
//   - Pastes issue / merge request / work item URLs; a link only matches
//     the connector whose instance host it is on.
//   - Like GitHub, not Tauri-only: gitlab.com's API allows CORS, so public
//     projects resolve anonymously from a plain browser too.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

const TANUKI_FILL = '#FC6D26';

async function seedGitlab(page, { id = 'conn_gitlab1', key = 'gitlab', name = 'GitLab', rootUrl = 'https://gitlab.com', credentialConfigured = false } = {}) {
  await page.addInitScript(rec => {
    const k = 'git_native_tracker_connected_sources_v1';
    const raw = localStorage.getItem(k);
    const parsed = raw ? JSON.parse(raw) : { connectors: [] };
    if (!parsed.connectors.some(c => c.id === rec.id)) parsed.connectors.push(rec);
    localStorage.setItem(k, JSON.stringify(parsed));
  }, { id, key, kind: 'gitlab', name, builtin: true, rootUrl, username: '', credentialConfigured, enabled: true });
}

const ISSUE_JSON = JSON.stringify({
  title: 'Tanuki issue title', state: 'opened', labels: ['urgent', 'backend'], description: 'body text',
  web_url: 'https://gitlab.com/gitlab-org/gitlab/-/issues/123', issue_type: 'issue',
  assignees: [{ username: 'alice' }], author: { username: 'bob' }, milestone: { title: '17.0' }, due_date: '2026-12-31',
  created_at: '2026-01-01T00:00:00Z', updated_at: '2026-02-01T00:00:00Z'
});
const MR_JSON = JSON.stringify({
  title: 'Fix the flux capacitor', state: 'merged', labels: [], description: '',
  web_url: 'https://gitlab.com/gitlab-org/gitlab/-/merge_requests/45', author: { username: 'carol' }, merged_at: '2026-03-01T00:00:00Z'
});

async function pasteInto(page, text) {
  await h.clickFieldToEdit(page, 3, 'linked');
  await h.pasteText(page, text);
  await page.keyboard.press('Tab');
}

test.describe('GitLab built-in connector (desktop app)', () => {
  test('a gitlab.com issue URL resolves via the API, shows the tanuki and group/project#N, and sends no token when none is set', async ({ page }) => {
    await seedGitlab(page);
    await h.stubTauriConnectorRuntime(page, { responsesByUrlSubstring: { '/api/v4/projects/gitlab-org%2Fgitlab/issues/123': ISSUE_JSON } });
    await h.gotoTracker(page);
    await pasteInto(page, 'https://gitlab.com/gitlab-org/gitlab/-/issues/123');
    await h.waitForFieldResolved(page, 3, 'linked');

    const cell = h.fieldCell(page, 3, 'linked');
    await expect(cell).toContainText('Tanuki issue title');
    await expect(cell).toContainText('gitlab-org/gitlab#123');
    const anchor = cell.locator('a');
    await expect(anchor).toHaveAttribute('href', 'https://gitlab.com/gitlab-org/gitlab/-/issues/123');
    await expect.poll(() => anchor.locator('svg').innerHTML()).toContain(TANUKI_FILL);

    const fetchCall = (await page.evaluate(() => window.__invokeCalls)).find(c => c.cmd === 'connected_source_fetch');
    expect(fetchCall.args.url).toBe('https://gitlab.com/api/v4/projects/gitlab-org%2Fgitlab/issues/123');
    expect(fetchCall.args.headers['PRIVATE-TOKEN']).toBeUndefined();
  });

  test('a configured token is attached by Rust as PRIVATE-TOKEN; the page never holds it', async ({ page }) => {
    await seedGitlab(page, { credentialConfigured: true });
    await h.stubTauriConnectorRuntime(page, { responsesByUrlSubstring: { 'gitlab-org%2Fgitlab/issues/123': ISSUE_JSON }, credential: 'glpat-test123' });
    await h.gotoTracker(page);
    await pasteInto(page, 'https://gitlab.com/gitlab-org/gitlab/-/issues/123');
    await h.waitForFieldResolved(page, 3, 'linked');
    const calls = await page.evaluate(() => window.__invokeCalls);
    const fetchCall = calls.find(c => c.cmd === 'connected_source_fetch');
    expect(fetchCall.args.auth).toEqual({ connectorId: expect.any(String), scheme: 'header', header: 'PRIVATE-TOKEN' });
    expect(fetchCall.args.headers['PRIVATE-TOKEN']).toBeUndefined();
    expect(calls.some(c => c.cmd === 'connected_source_get_credential')).toBe(false);
  });

  test('a merge request URL fetches the merge_requests endpoint and is labelled group/project!N', async ({ page }) => {
    await seedGitlab(page);
    await h.stubTauriConnectorRuntime(page, { responsesByUrlSubstring: { 'gitlab-org%2Fgitlab/merge_requests/45': MR_JSON } });
    await h.gotoTracker(page);
    await pasteInto(page, 'https://gitlab.com/gitlab-org/gitlab/-/merge_requests/45');
    await h.waitForFieldResolved(page, 3, 'linked');
    const cell = h.fieldCell(page, 3, 'linked');
    await expect(cell).toContainText('Fix the flux capacitor');
    await expect(cell).toContainText('gitlab-org/gitlab!45');
  });

  test('a self-hosted instance only claims links on its own host, and fetches from its own API', async ({ page }) => {
    await seedGitlab(page, { rootUrl: 'https://git.acme.io' });
    await h.stubTauriConnectorRuntime(page, {
      responsesByUrlSubstring: { 'git.acme.io/api/v4/projects/team%2Fsub%2Fsvc/issues/7': JSON.stringify({ title: 'Self-hosted issue', state: 'opened', labels: [] }) }
    });
    await h.gotoTracker(page);
    await pasteInto(page, 'https://git.acme.io/team/sub/svc/-/issues/7');
    await h.waitForFieldResolved(page, 3, 'linked');
    await expect(h.fieldCell(page, 3, 'linked')).toContainText('Self-hosted issue');

    // A gitlab.com link has no connector on its host -- stays plain text,
    // never fetched with the self-hosted instance's credential.
    await h.clickFieldToEdit(page, 4, 'linked');
    await h.pasteText(page, 'https://gitlab.com/gitlab-org/gitlab/-/issues/123');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(400);
    const calls = (await page.evaluate(() => window.__invokeCalls)).filter(c => c.cmd === 'connected_source_fetch');
    expect(calls.map(c => c.args.url).some(u => u.includes('gitlab-org'))).toBe(false);
    await expect(h.fieldCell(page, 4, 'linked')).toContainText('gitlab.com/gitlab-org/gitlab/-/issues/123');
  });

  test('a bound rule can read source.gitlab fields after a refresh', async ({ page }) => {
    await seedGitlab(page);
    await h.stubTauriConnectorRuntime(page, { responsesByUrlSubstring: { 'gitlab-org%2Fgitlab/issues/123': ISSUE_JSON } });
    await h.gotoTracker(page);
    await pasteInto(page, 'https://gitlab.com/gitlab-org/gitlab/-/issues/123');
    await h.waitForFieldResolved(page, 3, 'linked');

    await h.openFieldEditor(page, 'type');
    await h.setBoundSourceAndRule(page, 'Related', 'source.gitlab?.labels.includes("urgent") && source.gitlab?.milestone === "17.0" ? "bug" : "chore"');
    await h.refreshRow(page, 3);
    await page.waitForTimeout(300);
    await expect(h.fieldCell(page, 3, 'type')).toHaveText(/Bug/);
  });

  test('"+ Add source" -> GitLab creates a connector with gitlab.com prefilled, listed with the tanuki', async ({ page }) => {
    await h.stubTauriConnectorRuntime(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await page.locator('[data-testid=btn-add-connected-source]').click();
    const opt = page.locator('[data-testid=source-type-option][data-kind=gitlab]');
    await expect.poll(() => opt.locator('svg').innerHTML()).toContain(TANUKI_FILL);
    await opt.click();
    const rootInput = page.locator('[data-testid=builtin-root-url-input]');
    await expect(rootInput).toHaveValue('https://gitlab.com');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    const row = page.locator('[data-testid=connected-source-row]', { hasText: 'GitLab' });
    await expect(row).toContainText('Connected');
    await expect.poll(() => row.locator('svg').first().innerHTML()).toContain(TANUKI_FILL);
  });
});

test.describe('GitLab built-in connector (plain browser)', () => {
  // Context connectors are desktop-only: a browser build reaches public
  // GitHub issues and nothing else, even with GitLab configuration left
  // in storage by an older build (deleted at boot).
  test('a gitlab.com link pasted in the browser makes no request to GitLab', async ({ page }) => {
    await seedGitlab(page);
    let requests = 0;
    await page.route('https://gitlab.com/**', route => { requests++; route.fulfill({ status: 200, contentType: 'application/json', body: ISSUE_JSON }); });
    await h.gotoTracker(page);
    await pasteInto(page, 'https://gitlab.com/gitlab-org/gitlab/-/issues/123');
    await page.waitForTimeout(1000);
    expect(requests).toBe(0);
    await expect(h.fieldCell(page, 3, 'linked')).not.toContainText('Tanuki issue title');
  });
});
