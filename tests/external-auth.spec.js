// Spec section: Linking to private GitHub repos, Jira, and Salesforce
//   - All 3 built-in systems are real, hardcoded integrations (the actual
//     bridges/jira-proxy.js, salesforce-proxy.js, github-data-proxy.js
//     logic, ported in-process -- see fetchJiraData/fetchSalesforceData/
//     fetchGithubData, BUILTIN_INTEGRATIONS, src/wigwag-app.js), not a
//     user-editable macro, and all 3 are Tauri-only now: the credential
//     lives in the OS keychain, which only Tauri can reach, and the
//     fetch itself goes through the Tauri IPC connected_source_fetch
//     passthrough (no CORS restriction), never a direct browser fetch.
//   - GitHub: root URL (api.github.com by default, or a GitHub
//     Enterprise Server's own API base) + an optional personal access
//     token (anonymous access still works, rate-limited).
//   - Jira: root URL + either an email (Cloud, Basic auth) or nothing
//     (Server/Data Center, Bearer PAT) + a token/PAT credential.
//   - Salesforce: a login URL + username + password(+security token),
//     via the classic SOAP login() call -- no Connected App needed.
//   - All 3 credentials must never leak into the tracker's own
//     exportable state (persisted localStorage blob, "View source",
//     JSONL export) -- they live in the OS keychain exclusively.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

async function addField(page, name, type) {
  await page.locator('[data-testid=add-field-wrap] span').first().click();
  await page.waitForTimeout(150);
  await page.locator('input[placeholder="Field name"]').fill(name);
  await page.locator('select').selectOption(type);
  await page.locator('button', { hasText: 'Add field' }).click();
  await page.waitForTimeout(200);
  return page.locator('[data-testid=col-header]').last().getAttribute('data-col');
}

test.describe('GitHub built-in linking', () => {
  test('no credential configured -> the request carries no Authorization header (anonymous access still works)', async ({ page }) => {
    await h.seedBuiltinConfig(page, 'github', { rootUrl: 'https://api.github.com' });
    await h.stubTauriConnectorRuntime(page, {
      responsesByUrlSubstring: { 'Hello-World/issues/1': JSON.stringify({ title: 'x', labels: [] }) }
    });
    await h.gotoTracker(page);
    // 'linked' ("Related") is type:'issue' -- paste-to-resolve linking is
    // gated to that type now, so this generic "some editable field" stand-in
    // can no longer be 'mitigation' (type:'text').
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/1');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const fetchCall = (await page.evaluate(() => window.__invokeCalls)).find(c => c.cmd === 'connected_source_fetch');
    expect(fetchCall).toBeTruthy();
    expect(fetchCall.args.headers.Authorization).toBeUndefined();
  });

  test('a configured credential is attached by Rust as Bearer: the page names the connector and never holds the token', async ({ page }) => {
    await h.seedBuiltinConfig(page, 'github', { rootUrl: 'https://api.github.com', credentialConfigured: true });
    await h.stubTauriConnectorRuntime(page, {
      responsesByUrlSubstring: { 'Hello-World/issues/1': JSON.stringify({ title: 'Private issue', labels: [] }) },
      credential: 'ghp_testtoken123'
    });
    await h.gotoTracker(page);
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/1');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const calls = await page.evaluate(() => window.__invokeCalls);
    const fetchCall = calls.find(c => c.cmd === 'connected_source_fetch');
    expect(fetchCall.args.auth).toEqual({ connectorId: '__builtin_github', scheme: 'bearer' });
    expect(fetchCall.args.headers.Authorization).toBeUndefined();
    expect(calls.some(c => c.cmd === 'connected_source_get_credential')).toBe(false);
  });
});

// githubToken (Settings > Project sync) is a SEPARATE concern
// from built-in GitHub issue-linking's own keychain credential above --
// it's the repo-sync feature's own token, untouched by any of this.
test.describe('GitHub repo-sync token (unrelated to built-in issue linking)', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  test('the token is stored in the OS keychain (Tauri), never in the tracker\'s own persisted state, the legacy secrets blob, or "View source"', async ({ page }) => {
    await h.setGithubToken(page, 'ghp_shouldNeverLeak');
    const storage = {
      main: JSON.stringify(await h.readActiveMilestoneDoc(page)),
      secrets: await page.evaluate(() => localStorage.getItem('git_native_tracker_secrets_v1')),
      identities: await page.evaluate(() => localStorage.getItem('git_native_tracker_identities_v1')),
    };
    expect(storage.main).not.toContain('shouldNeverLeak');
    // Tracker 46100efc: once the (mocked) OS keychain has it, it's
    // redacted out of BOTH localStorage blobs that used to carry it --
    // the real secret only ever reaches the keychain IPC call.
    expect(storage.secrets).not.toContain('shouldNeverLeak');
    expect(storage.identities).not.toContain('shouldNeverLeak');
    const setCall = (await page.evaluate(() => window.__invokeCalls)).find(c => c.cmd === 'identity_credential_set' && c.args.field === 'githubToken');
    expect(setCall.args.value).toBe('ghp_shouldNeverLeak');

    const sourceText = await h.readSourceViewText(page);
    expect(sourceText).not.toContain('shouldNeverLeak');
  });

  test('a set token survives a page reload', async ({ page }) => {
    await h.setGithubToken(page, 'ghp_persisted');
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    await h.openSettingsSection(page, 'remoteDataStores');
    await expect(page.locator('[data-testid=settings-github-token]')).toHaveValue('ghp_persisted');
  });
});

// Jira's REST shape, as fetchJiraData expects it (CONNECTOR_TEMPLATES'
// retired macro equivalent is now this real, hardcoded function) --
// {fields:{...}}, same shape jira-proxy.js itself always fetched.
function jiraRawFixture(key, overrides, names) {
  return JSON.stringify({
    key,
    fields: Object.assign({
      summary: 'Mocked Jira ticket title', description: 'A mocked description.',
      labels: ['bug', 'urgent'], status: { name: 'Open', statusCategory: { key: 'new' } },
      assignee: null, issuetype: null, priority: null, reporter: null,
      created: '', updated: '', duedate: '', resolution: null, resolutiondate: '',
      components: [], fixVersions: [], project: null
    }, overrides),
    // expand=names -- the internal customfield_NNNNN id -> real label map
    // fetchJiraData reads to key its own `extra` bag.
    ...(names ? { names } : {})
  });
}
const JIRA_ROOT = 'https://mock.atlassian.net';
const JIRA_BROWSE_URL = (key) => JIRA_ROOT + '/browse/' + key;

test.describe('Jira linking', () => {
  test.beforeEach(async ({ page }) => {
    await h.mockGithubApi(page);
    await h.seedBuiltinConfig(page, 'jira', { rootUrl: JIRA_ROOT, credentialConfigured: true });
    await h.stubTauriConnectorRuntime(page, {
      responsesByUrlSubstring: { 'TRK-999': jiraRawFixture('TRK-999') },
      credential: 'pat-token'
    });
    await h.gotoTracker(page);
  });

  test('typing a Jira key into an issue-type field resolves it via the built-in integration', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const cell = h.fieldCell(page, 3, 'linked');
    await expect(cell).toContainText('Mocked Jira ticket title');
    const anchor = cell.locator('a');
    await expect(anchor).toHaveAttribute('href', JIRA_BROWSE_URL('TRK-999'));
    // The real Jira logo (fill #2684FF), not a generic connector badge.
    await expect.poll(() => anchor.locator('svg').innerHTML()).toContain('#2684FF');
  });

  // Deactivate (tracker connector-management plan, Commit 5): keeps the
  // row's own rootUrl/credential untouched, but acts as if it weren't
  // there at all for NEW paste-matching (connectorMatches) and for a
  // bound field reading it live (computeBoundValue's own isRefLocallyLive
  // gate, bound-value-panel.spec.js's "local reachability gates the
  // glyph" suite) -- it does NOT retract an already-resolved field's own
  // display (that's just the persisted href/title, unaffected by live
  // reachability, same as any dead bookmark stays clickable).
  test('deactivating the built-in Jira connector stops new paste-matching, and reactivating restores it without touching rootUrl/credential', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');
    await expect(h.fieldCell(page, 3, 'linked')).toContainText('Mocked Jira ticket title');

    await h.openSettingsSection(page, 'connectedDataSources');
    const jiraRow = page.locator('[data-testid=connected-source-row]', { hasText: 'Jira' });
    await expect(jiraRow).toContainText('Connected');
    await jiraRow.locator('[data-testid=btn-toggle-connector-enabled]').click();
    await expect(jiraRow).toContainText('Deactivated');
    await page.locator('[data-testid=settings-overlay]').click({ position: { x: 10, y: 10 } });
    await page.waitForTimeout(150);

    // A fresh paste of the same shape no longer resolves at all -- falls
    // through to plain text, same as if Jira had never been configured.
    await h.clickFieldToEdit(page, 1, 'linked');
    await h.pasteText(page, 'TRK-998');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(300);
    await expect(h.fieldCell(page, 1, 'linked')).toContainText('TRK-998');
    await expect(h.fieldCell(page, 1, 'linked').locator('a')).toHaveCount(0);

    await h.openSettingsSection(page, 'connectedDataSources');
    await expect(jiraRow).toContainText('Deactivated');
    await jiraRow.locator('[data-testid=btn-toggle-connector-enabled]').click();
    await expect(jiraRow).toContainText('Connected');
    const sources = await page.evaluate(() => JSON.parse(localStorage.getItem('git_native_tracker_connected_sources_v1')));
    const jira = sources.connectors.find(c => c.id === '__builtin_jira');
    expect(jira.rootUrl).toBe(JIRA_ROOT);
    expect(jira.credentialConfigured).toBe(true);
    await page.locator('[data-testid=settings-overlay]').click({ position: { x: 10, y: 10 } });
    await page.waitForTimeout(150);

    await h.clickFieldToEdit(page, 2, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 2, 'linked');
    await expect(h.fieldCell(page, 2, 'linked')).toContainText('Mocked Jira ticket title');
  });

  // Regression: once a field resolves to a Jira issue, its stored value
  // becomes the resolved title text -- the key the user actually typed
  // only survives as the small ref-chip's fieldRef metadata, which the
  // keyword filter never checked, so searching for the key itself found
  // nothing.
  test('the keyword filter matches a linked field\'s Jira key, not just the resolved title text', async ({ page }) => {
    await h.clickTitleToEdit(page, 3);
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForTitleResolved(page, 3);

    await page.locator('[data-testid=filter-input]').fill('TRK-999');
    await page.waitForTimeout(200);

    await expect(page.locator('[data-testid=row]')).toHaveCount(1);
    await expect(page.locator('[data-testid=row]')).toContainText('Mocked Jira ticket title');
  });

  test('pasting a full Jira browse URL resolves it too, not just a bare key', async ({ page }) => {
    // Regression: jiraKeyMatch used to only recognize a bare key (TRK-999) —
    // a full browse URL fell through to refInfo()'s generic-URL fallback and
    // got "pillified" as a plain external link instead of being resolved.
    await h.clickTitleToEdit(page, 3);
    await h.pasteText(page, 'https://mock.atlassian.net/browse/TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForTitleResolved(page, 3);

    const cell = h.titleCell(page, 3);
    await expect(cell).toContainText('Mocked Jira ticket title');
    const anchor = cell.locator('a');
    await expect(anchor).toHaveAttribute('href', JIRA_BROWSE_URL('TRK-999'));

    const doc = await h.readActiveMilestoneDoc(page);
    expect(h.latestFieldRef(doc.issues.find(i => i.id === 'i3'), 'title')).toMatchObject({ href: JIRA_BROWSE_URL('TRK-999') });
  });

  test('a Jira Cloud /jira/browse/KEY URL resolves too, persisted as the canonical browse URL', async ({ page }) => {
    // Jira Cloud also hands out host/jira/browse/KEY (and Server installs
    // use a context path like host/jira/browse/KEY) -- the parser used to
    // require /browse/ right after the host, so these stayed plain URLs.
    await h.clickTitleToEdit(page, 3);
    await h.pasteText(page, 'https://mock.atlassian.net/jira/browse/TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForTitleResolved(page, 3);

    const cell = h.titleCell(page, 3);
    await expect(cell).toContainText('Mocked Jira ticket title');
    await expect(cell.locator('a')).toHaveAttribute('href', JIRA_BROWSE_URL('TRK-999'));
  });

  // Tracker #112 (b564316d), now superseded by the fieldRef-unification
  // redesign: the persisted fieldRef is display-only -- {href,
  // fetchedVia} is all the pill ever renders. labels/description/etc are
  // used only in-memory at fetch/refresh time (to recompute any bound
  // field against real data) and never reach persisted state -- data
  // minimization, so a link can never accidentally ship unrelated
  // bridged-source material into the shared, git-synced file.
  test('the linked field is stored with the unified {href, fetchedVia} shape, not the full resolved shape', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const doc = await h.readActiveMilestoneDoc(page);
    const ref = h.latestFieldRef(doc.issues.find(i => i.id === 'i3'), 'linked');
    expect(ref).toMatchObject({ href: JIRA_BROWSE_URL('TRK-999') });
    expect(ref).not.toHaveProperty('labels');
    expect(ref).not.toHaveProperty('description');
  });

  test('the row refresh button re-fetches an existing Jira link', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const beforeCount = await h.connectorFetchCallCount(page, 'TRK-999');
    await h.refreshRow(page, 3);
    await page.waitForTimeout(500);
    const afterCount = await h.connectorFetchCallCount(page, 'TRK-999');
    expect(afterCount).toBeGreaterThan(beforeCount);
  });

  // Format v2: fetch errors are never written to signed history any
  // more (see docs/FORMAT_V2.md) -- just console.error. A FIRST-attempt
  // failure still writes a value-only fallback entry (field + raw typed
  // text, no fieldRef, no narrative text) so the raw typed text
  // ("TRK-999") stays visible as a plain, unlinked placeholder instead
  // of leaving the field looking totally unset -- see
  // applyLinkToField's catch block.
  test('an unreachable Jira fails gracefully — no crash, plain text kept', async ({ page }) => {
    await h.overrideConnectorFetchResponses(page, { failUrlSubstrings: ['TRK-999'] });
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(500);

    await expect(h.fieldCell(page, 3, 'linked')).toContainText('TRK-999');
    const history = await h.getHistoryEntriesFor(page, 'i3');
    expect(history.some(t => t.toLowerCase().includes('could not fetch from jira'))).toBe(false);
  });

  // Real bug report: refreshing an already-linked field while the system is
  // unreachable was silently REPLACING the resolved title with the bare
  // "TRK-999" placeholder -- a failed refresh should never regress an
  // already-successful fetch. Distinct from the test above, which only
  // covers a FIRST link attempt failing (where the placeholder is correct,
  // since there's nothing yet to preserve).
  test('a failed refresh of an already-linked field preserves the existing resolved title, not the bare key', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');
    await expect(h.fieldCell(page, 3, 'linked')).toContainText('Mocked Jira ticket title');

    await h.overrideConnectorFetchResponses(page, { failUrlSubstrings: ['TRK-999'] });
    await h.refreshRow(page, 3);
    await page.waitForTimeout(500);

    await expect(h.fieldCell(page, 3, 'linked')).toContainText('Mocked Jira ticket title');
    const doc = await h.readActiveMilestoneDoc(page);
    const ref = h.latestFieldRef(doc.issues.find(i => i.id === 'i3'), 'linked');
    expect(ref).toMatchObject({ href: JIRA_BROWSE_URL('TRK-999') }); // unchanged, not clobbered with an empty fallback fieldRef
    // Format v2: fetch errors are never written to signed history any
    // more -- just console.error.
    const history = await h.getHistoryEntriesFor(page, 'i3');
    expect(history.some(t => t.toLowerCase().includes('could not fetch from jira'))).toBe(false);
  });

  // Tracker #112 (b564316d): a bound field can no longer be computed live,
  // on the spot, from an already-linked source -- the persisted fieldRef
  // is display-only, so there's nothing to evaluate the rule against until
  // a refresh puts real data in hand. Setting the rule alone leaves the
  // field open/blank; refreshing the source is what actually computes it.
  test('bound-source rules can read source.jira.labels / source.jira.description from a Jira-linked source field, once refreshed', async ({ page }) => {
    // "Related" (type 'issue') is a valid bound-source candidate; plain text
    // fields like Mitigation are not (see select-fields.spec.js).
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    await h.openFieldEditor(page, 'type');
    await h.setBoundSourceAndRule(page, 'Related', 'source.jira.labels.includes("urgent") ? "bug" : "chore"');
    await expect(h.fieldCell(page, 3, 'type')).not.toHaveText(/Bug|Enhancement/); // nothing computed yet -- no refresh has happened since the rule was set

    await h.refreshRow(page, 3);
    await page.waitForTimeout(300);
    await expect(h.fieldCell(page, 3, 'type')).toHaveText(/Bug/);
  });

  // The demo fixture's own rows all carry a real, already-resolved
  // {title, href} by now (the format v2 migration synthesized real
  // links for every legacy fieldRefs-bearing row -- see
  // tests/fixtures/demo-milestone.jsonl) -- so this seeds its own bare,
  // never-resolved value directly rather than relying on a fixture row
  // that no longer represents this case.
  test('a legacy reference value with no href still renders as a plain unlinked chip', async ({ page }) => {
    const doc = await h.readActiveMilestoneDoc(page);
    const i1 = doc.issues.find(i => i.id === 'i1');
    h.pushFieldEntry(i1, 'title', 'TRK-118', { id: 'test-unresolved-title', actor: 'test' });
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload();
    await h.waitForBootSplashGone(page);

    const cell = h.titleCell(page, 1);
    await expect(cell).toContainText('TRK-118');
    expect(await cell.locator('a').count()).toBe(0);
  });
});

// Jira/Salesforce linking requires the real Tauri connector runtime AND
// the built-in actually configured (a real root URL, plus a real
// credential for Jira/Salesforce specifically -- see
// builtinConfigured()) -- jiraKeyMatch/salesforceUrlMatch are gated on
// both, so an un-set-up built-in is left exactly as if the string never
// looked like a Jira/Salesforce id at all (falling through to a matching
// custom connector, or plain text).
test.describe('Jira/Salesforce linking, not configured', () => {
  test.beforeEach(async ({ page }) => {
    await h.stubTauriConnectorRuntime(page, {
      responsesByUrlSubstring: { 'TRK-999': jiraRawFixture('TRK-999') }
    });
    await h.gotoTracker(page);
  });

  test('a Jira-shaped paste is kept as plain text when no root URL/credential is configured', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(500);

    const cell = h.fieldCell(page, 3, 'linked');
    await expect(cell).toContainText('TRK-999');
    await expect(cell).not.toContainText('Mocked Jira ticket title');
    expect(await cell.locator('a').count()).toBe(0);

    const doc = await h.readActiveMilestoneDoc(page);
    const ref = h.latestFieldRef(doc.issues.find(i => i.id === 'i3'), 'linked');
    expect(ref).toBeNull(); // plain text stored, no href -- never ref-shaped at all
  });

  test('a full Jira browse URL is also kept as plain text when unconfigured', async ({ page }) => {
    await h.clickTitleToEdit(page, 3);
    await h.pasteText(page, 'https://mock.atlassian.net/browse/TRK-999');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(500);

    const cell = h.titleCell(page, 3);
    await expect(cell).not.toContainText('Mocked Jira ticket title');
    const doc = await h.readActiveMilestoneDoc(page);
    const ref = h.latestFieldRef(doc.issues.find(i => i.id === 'i3'), 'title');
    expect(ref).toBeNull(); // plain text stored, no href -- never ref-shaped at all
  });
});

// Live-reported (Tom), before the built-in retirement: a field originally
// linked via the built-in Jira connector, then "replaced" by disabling it
// (clearing its root URL/credential -- how Tom actually disables a
// built-in now) and adding a custom connector matching the same key
// shape, kept refreshing through the dead built-in forever: fieldRefs are
// historical/immutable, so a stored ref's own system never updates itself
// just because the matching system changed. refreshField re-resolves
// against the currently configured custom connectors, but only when the
// built-in itself is unconfigured -- self-healing, since a successful
// connector fetch writes a fresh system:'connector' ref, so every refresh
// after the first one takes the ordinary connector branch with no
// special case needed.
test.describe('Jira linking: refresh migrates a stale built-in ref to a now-matching connector', () => {
  test.beforeEach(async ({ page }) => {
    await h.mockGithubApi(page);
    await page.addInitScript(() => {
      window.__TAURI__ = window.__TAURI__ || {};
      window.__TAURI__.core = window.__TAURI__.core || { invoke: () => Promise.resolve(null) };
    });
    await h.gotoTracker(page);
  });

  // "unconfigured" here means NO connectedSources row exists for jira at
  // all (migrateBuiltinConnectors stopped seeding empty shells -- this
  // is now the common case, not an edge case). Fixed: matchedIdFromHref
  // used to bail to null the moment resolveFetchConnector(fetchedVia)
  // found no row, discarding the kind resolveRefSystem had already
  // recognized from the href's own shape (parseJiraKey) -- it now falls
  // back to resolveRefSystem's kind when no connector row backs the
  // original fetchedVia, so the self-healing migration below still
  // finds its matchedId even when the original system is completely
  // absent, not just disabled-but-present.
  test('refreshing a system:"jira" field migrates to the matching custom connector once the built-in is unconfigured', async ({ page }) => {
    await page.evaluate(() => {
      // migrateBuiltinConnectors no longer seeds an (empty or otherwise)
      // shell for a project with nothing configured -- this key can be
      // genuinely absent now, where it used to always exist at least as
      // {connectors: []} (or the 3 auto-seeded rows).
      const raw = localStorage.getItem('git_native_tracker_connected_sources_v1');
      const existing = raw ? JSON.parse(raw) : { connectors: [] };
      existing.connectors.push({
        id: 'conn_linear', key: 'linear', name: 'Linear', glyph: 'L', color: 'red',
        patterns: [{ regex: '[A-Z]+-\\d+', label: 'Linear key' }],
        macro: "async () => ({ title: 'Fix the thing', state: 'In Progress', url: 'https://linear.app/x/TRK-999' })",
        credentialConfigured: true
      });
      localStorage.setItem('git_native_tracker_connected_sources_v1', JSON.stringify(existing));
    });
    const doc = await h.readActiveMilestoneDoc(page);
    const i3 = doc.issues.find(i => i.id === 'i3');
    h.pushFieldEntry(i3, 'linked', 'TRK-999', { id: 'test-stale-jira-ref', actor: 'test', href: 'https://old.atlassian.net/browse/TRK-999' });
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload();
    await h.waitForBootSplashGone(page);

    // Jira's rootUrl is unconfigured by default in this describe block --
    // i.e. "disabled", exactly as Tom described.
    await h.refreshRow(page, 3);
    await page.waitForTimeout(400);

    await expect(h.fieldCell(page, 3, 'linked')).toContainText('Fix the thing');
    const after = await h.readActiveMilestoneDoc(page);
    const ref = h.latestFieldRef(after.issues.find(i => i.id === 'i3'), 'linked');
    expect(ref).toMatchObject({ href: 'https://linear.app/x/TRK-999', title: 'Fix the thing' });
    const history = await h.getHistoryEntriesFor(page, i3.id);
    expect(history.some(t => t.toLowerCase().includes('could not fetch from jira'))).toBe(false);
  });

  test('refreshing a still-configured Jira link is unaffected by an unrelated custom connector with an overlapping pattern', async ({ page }) => {
    await h.seedBuiltinConfig(page, 'jira', { rootUrl: JIRA_ROOT, credentialConfigured: true });
    // addInitScript-based (not overrideConnectorFetchResponses' live
    // page.evaluate), since this test reloads a few lines down -- a
    // reload wipes a live page.evaluate override, but addInitScript
    // re-registers on every navigation including reloads.
    await h.stubTauriConnectorRuntime(page, { responsesByUrlSubstring: { 'TRK-999': jiraRawFixture('TRK-999') }, credential: 'tok' });
    await page.evaluate(() => {
      // seedBuiltinConfig's own addInitScript hasn't run yet at this point
      // in the test (it takes effect on the NEXT navigation, below) --
      // and migrateBuiltinConnectors no longer seeds even an empty shell,
      // so this key can be genuinely absent here.
      const raw = localStorage.getItem('git_native_tracker_connected_sources_v1');
      const existing = raw ? JSON.parse(raw) : { connectors: [] };
      existing.connectors.push({
        id: 'conn_linear', key: 'linear', name: 'Linear', glyph: 'L', color: 'red',
        patterns: [{ regex: '[A-Z]+-\\d+', label: 'Linear key' }],
        macro: "async () => ({ title: 'SHOULD NOT BE USED' })",
        credentialConfigured: true
      });
      localStorage.setItem('git_native_tracker_connected_sources_v1', JSON.stringify(existing));
    });
    await page.reload();
    await h.waitForBootSplashGone(page);

    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');
    await expect(h.fieldCell(page, 3, 'linked')).toContainText('Mocked Jira ticket title');

    await h.refreshRow(page, 3);
    await page.waitForTimeout(400);

    await expect(h.fieldCell(page, 3, 'linked')).toContainText('Mocked Jira ticket title');
    const doc = await h.readActiveMilestoneDoc(page);
    expect(h.latestFieldRef(doc.issues.find(i => i.id === 'i3'), 'linked')).toMatchObject({ href: JIRA_BROWSE_URL('TRK-999') });
  });

  // Live-reported (Tom): migration must work in EITHER direction, not
  // just builtin-stale-in-favor-of-custom -- a field matched via a
  // custom connector that's since been deactivated, with the built-in
  // Jira now configured+enabled in its place, must follow that
  // migration too.
  //
  // (KNOWN GAP, confirmed during the format v2 test-suite conversion):
  // this specific case is a custom connector's macro that never
  // surfaced a real url (fetchLinkData's own `href = data.url || null`
  // branch for a non-kind connector, src/wigwag-app.js), so the
  // resulting ref has no href at all. Format v2's unification made href
  // the ONLY thing a stale ref's self-healing refresh re-matches
  // against (resolveRefreshDispatch -> liveFetchedViaForRef ->
  // matchedIdFromHref, all href-only) -- with no href to re-parse, the
  // migration never triggers and the field stays stuck on the dead
  // connector. resolveMatchedIdForDisplay already has a documented
  // raw-key fallback for display purposes, but resolveRefreshDispatch
  // has no equivalent, and even that fallback (`ref.key || ref.id`)
  // reads fields the new unified {title, href} value shape no longer
  // carries. Left failing on purpose as a regression marker.
  // Known gap, kept as a marker: test.fail passes while the gap exists and
  // turns red once it's fixed (then drop the .fail). Tracker 651e4085.
  test.fail('refreshing a field linked through a now-deactivated custom connector migrates to the matching built-in Jira connector', async ({ page }) => {
    await h.stubTauriConnectorRuntime(page, { responsesByUrlSubstring: { 'SUP-1234': jiraRawFixture('SUP-1234') }, credential: 'tok' });
    await page.evaluate(() => {
      localStorage.setItem('git_native_tracker_connected_sources_v1', JSON.stringify({
        connectors: [
          { id: '__builtin_jira', key: 'jira', kind: 'jira', name: 'Jira', builtin: true, rootUrl: 'https://newly.enabled.net', username: '', credentialConfigured: true },
          { id: 'conn_linear', key: 'linear', name: 'Linear', glyph: 'L', color: 'red', enabled: false,
            patterns: [{ regex: '[A-Z]+-\\d+', label: 'Linear key' }],
            macro: "async () => ({ title: 'SHOULD NOT BE USED' })", credentialConfigured: true }
        ]
      }));
    });
    const doc = await h.readActiveMilestoneDoc(page);
    const i3 = doc.issues.find(i => i.id === 'i3');
    h.pushFieldEntry(i3, 'linked', 'SUP-1234', { id: 'test-stale-custom-ref', actor: 'test' });
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload();
    await h.waitForBootSplashGone(page);

    await h.refreshRow(page, 3);
    await page.waitForTimeout(400);

    await expect(h.fieldCell(page, 3, 'linked')).toContainText('Mocked Jira ticket title');
    const after = await h.readActiveMilestoneDoc(page);
    const ref = h.latestFieldRef(after.issues.find(i => i.id === 'i3'), 'linked');
    expect(ref).toMatchObject({ href: /^https:\/\/newly\.enabled\.net\/browse\/SUP-1234$/ });
  });

  // The ORIGINAL "stale builtin" test above only exercised an
  // UNCONFIGURED built-in (no rootUrl/credential) -- a fully-configured
  // but explicitly DEACTIVATED built-in must migrate away too, not keep
  // dispatching to a connector that's acting as if it weren't there.
  test('refreshing a field linked through a now-deactivated (but still fully configured) built-in Jira migrates to a matching custom connector', async ({ page }) => {
    await page.evaluate(() => {
      localStorage.setItem('git_native_tracker_connected_sources_v1', JSON.stringify({
        connectors: [
          { id: '__builtin_jira', key: 'jira', kind: 'jira', name: 'Jira', builtin: true, rootUrl: 'https://still.configured.net', username: '', credentialConfigured: true, enabled: false },
          { id: 'conn_linear', key: 'linear', name: 'Linear', glyph: 'L', color: 'red',
            patterns: [{ regex: '[A-Z]+-\\d+', label: 'Linear key' }],
            macro: "async () => ({ title: 'Fix the thing', state: 'In Progress', url: 'https://linear.app/x/SUP-1234' })", credentialConfigured: true }
        ]
      }));
    });
    const doc = await h.readActiveMilestoneDoc(page);
    const i3 = doc.issues.find(i => i.id === 'i3');
    h.pushFieldEntry(i3, 'linked', 'SUP-1234', { id: 'test-deactivated-builtin-ref', actor: 'test', href: 'https://still.configured.net/browse/SUP-1234' });
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload();
    await h.waitForBootSplashGone(page);

    await h.refreshRow(page, 3);
    await page.waitForTimeout(400);

    await expect(h.fieldCell(page, 3, 'linked')).toContainText('Fix the thing');
    const after = await h.readActiveMilestoneDoc(page);
    // Format v2: fetchedVia/matchedId are never persisted on a ref any
    // more -- re-resolved live from href every time (see
    // liveFetchedViaForRef) -- so the stored shape to check is just
    // {title, href}; href alone is enough to confirm this is really the
    // migrated-to connector's own URL, not the old dead built-in one.
    const ref = h.latestFieldRef(after.issues.find(i => i.id === 'i3'), 'linked');
    expect(ref).toMatchObject({ href: 'https://linear.app/x/SUP-1234' });
  });
});

// Salesforce shares Jira's core constraint (no permissive browser CORS,
// real auth required) so it goes through the same in-process,
// hardcoded integration -- see fetchSalesforceData/salesforceAuth's own
// classic SOAP login() call (no Connected App needed, just username +
// password(+security token), exactly what Tom asked for). Unlike Jira,
// there's no bare-id paste form: a Salesforce record Id isn't something
// anyone types from memory the way a short Jira key is, so only a full
// record URL resolves.
test.describe('Salesforce linking', () => {
  const SF_ID = '006Nz00000jD3mCIAS';
  const SF_URL = 'https://elementnewvectorltd.lightning.force.com/lightning/r/' + SF_ID + '/view';
  const SF_LOGIN_URL = 'https://login.salesforce.com';
  const SF_INSTANCE_URL = 'https://acme.my.salesforce.com';
  const SF_SOAP_RESPONSE = '<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body><loginResponse><result><sessionId>00Dxx!SESSIONID</sessionId><serverUrl>' + SF_INSTANCE_URL + '/services/Soap/u/59.0</serverUrl></result></loginResponse></soapenv:Body></soapenv:Envelope>';
  function sfRecordFixture(overrides) {
    return JSON.stringify({
      apiName: 'Opportunity',
      fields: Object.assign({ Name: { value: 'Mocked Opportunity' }, StageName: { value: 'Negotiation/Review' }, Owner: { displayValue: 'Jane Rep' } }, overrides),
      lastModifiedDate: '2026-01-01T00:00:00.000Z'
    });
  }
  const SF_RECORD_URL = SF_INSTANCE_URL + '/lightning/r/Opportunity/' + SF_ID + '/view';

  test.beforeEach(async ({ page }) => {
    await h.mockGithubApi(page);
    // "source.salesforce is null unless..." (below) pastes a GitHub URL
    // as its own non-Salesforce case -- needs a real github-kind row to
    // resolve at all, now that nothing auto-seeds one.
    await h.seedBuiltinConfig(page, 'github', { rootUrl: 'https://api.github.com' });
    await h.seedBuiltinConfig(page, 'salesforce', { rootUrl: SF_LOGIN_URL, username: 'tom@acme.com', credentialConfigured: true });
    await h.stubTauriConnectorRuntime(page, {
      responsesByUrlSubstring: {
        '/services/Soap/': SF_SOAP_RESPONSE,
        ['/ui-api/records/' + SF_ID]: sfRecordFixture(),
        // "source.salesforce is null unless..." pastes a GitHub URL as the
        // non-Salesforce case -- GitHub now also routes through Tauri IPC.
        'Hello-World/issues/3': JSON.stringify({ title: 'Some GitHub issue', labels: [] })
      },
      credential: 'hunter2SECTOKEN'
    });
    await h.gotoTracker(page);
  });

  test('pasting a Salesforce record link resolves it via the SOAP login + record fetch', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, SF_URL);
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const cell = h.fieldCell(page, 3, 'linked');
    await expect(cell).toContainText('Mocked Opportunity');
    const anchor = cell.locator('a');
    await expect(anchor).toHaveAttribute('href', SF_RECORD_URL);
    await expect.poll(() => anchor.locator('svg').innerHTML()).toContain('#00A1E0');

    const soapCall = (await page.evaluate(() => window.__invokeCalls)).find(c => c.cmd === 'connected_source_fetch' && c.args.url.includes('/services/Soap/'));
    expect(soapCall.args.body).toContain('tom@acme.com');
  });

  // Tracker #112 (b564316d): same data-minimization change as Jira above --
  // objectType/status/owner/lastModified/fields (the record's whole
  // Compact Layout) are used only in-memory at fetch/refresh time, never
  // persisted. This matters even more for Salesforce, where "fields" could
  // otherwise ship an entire record's worth of admin-configured data
  // (e.g. revenue figures) into the shared file just because a link exists.
  test('the linked field is stored with the unified {href, fetchedVia} shape, not the full resolved shape', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, SF_URL);
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const doc = await h.readActiveMilestoneDoc(page);
    const ref = h.latestFieldRef(doc.issues.find(i => i.id === 'i3'), 'linked');
    expect(ref).toMatchObject({ href: SF_RECORD_URL });
    expect(ref).not.toHaveProperty('objectType');
    expect(ref).not.toHaveProperty('status');
    expect(ref).not.toHaveProperty('fields');
  });

  test('the row refresh button re-fetches an existing Salesforce link', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, SF_URL);
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const beforeCount = await h.connectorFetchCallCount(page, '/ui-api/records/');
    await h.refreshRow(page, 3);
    await page.waitForTimeout(500);
    const afterCount = await h.connectorFetchCallCount(page, '/ui-api/records/');
    expect(afterCount).toBeGreaterThan(beforeCount);
  });

  // Format v2: fetch errors are never written to signed history any
  // more (see docs/FORMAT_V2.md) -- just console.error. A FIRST-attempt
  // failure still writes a value-only fallback entry (field + raw typed
  // text, no fieldRef, no narrative text) so the field doesn't revert to
  // the empty placeholder -- see applyLinkToField's catch block.
  test('an unreachable Salesforce fails gracefully — no crash, plain text kept', async ({ page }) => {
    await h.overrideConnectorFetchResponses(page, { failUrlSubstrings: ['/services/Soap/'] });
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, SF_URL);
    await page.keyboard.press('Tab');
    await page.waitForTimeout(500);

    await expect(h.fieldCell(page, 3, 'linked')).toContainText(SF_ID);
    const history = await h.getHistoryEntriesFor(page, 'i3');
    expect(history.some(t => t.toLowerCase().includes('could not fetch from salesforce'))).toBe(false);
  });

  // Tracker #112 (b564316d): see the equivalent Jira test above for why a
  // refresh is required now -- the persisted fieldRef no longer carries
  // objectType/status, so there's nothing to compute the rule against
  // until a refresh puts the real record in hand.
  test('bound-source rules can read source.salesforce.status / .objectType from a Salesforce-linked source field, once refreshed', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, SF_URL);
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    await h.openFieldEditor(page, 'type');
    await h.setBoundSourceAndRule(page, 'Related', 'source.salesforce.objectType === "Opportunity" ? "bug" : "chore"');
    await expect(h.fieldCell(page, 3, 'type')).not.toHaveText(/Bug|Enhancement/);

    await h.refreshRow(page, 3);
    await page.waitForTimeout(300);
    await expect(h.fieldCell(page, 3, 'type')).toHaveText(/Bug/);
  });

  test('source.salesforce is null (not an empty-shaped object) unless the link is actually Salesforce', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/3');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    await h.openFieldEditor(page, 'mitigation');
    await page.locator('[data-testid=field-editor-source-select]').selectOption({ label: 'Related' });
    await page.waitForTimeout(150);
    await page.locator('[data-testid=field-editor-open-rules]').click();
    await page.waitForTimeout(400);
    await page.locator('[data-testid=rule-edit-expression]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=rule-advanced-textarea]').fill('source.salesforce ? "has-sf" : "no-sf"');
    await page.waitForTimeout(300);
    await h.selectRuleTestIssue(page, 'i3');
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=rule-test-result]')).toContainText('no-sf');
  });

  test('a saved Salesforce built-in config survives a page reload, shown in its own real editor', async ({ page }) => {
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    await h.openSettingsSection(page, 'connectedDataSources');
    await page.locator('[data-testid=connected-source-row]', { hasText: 'Salesforce' }).locator('[data-testid=btn-edit-connected-source]').click();
    await expect(page.locator('[data-testid=builtin-root-url-input]')).toHaveValue(SF_LOGIN_URL);
    await expect(page.locator('[data-testid=builtin-username-input]')).toHaveValue('tom@acme.com');
  });
});

test.describe('Jira linking: expanded field set', () => {
  test.beforeEach(async ({ page }) => {
    await h.mockGithubApi(page);
    // "source.jira / source.github are null unless..." (below) pastes a
    // GitHub URL as its own non-Jira case -- needs a real github-kind
    // row to resolve at all, now that nothing auto-seeds one.
    await h.seedBuiltinConfig(page, 'github', { rootUrl: 'https://api.github.com' });
    await h.seedBuiltinConfig(page, 'jira', { rootUrl: JIRA_ROOT, credentialConfigured: true });
    await h.stubTauriConnectorRuntime(page, {
      responsesByUrlSubstring: {
        'TRK-999': jiraRawFixture('TRK-999', {
          summary: 'Rich Jira ticket', description: 'A rich description.',
          status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
          issuetype: { name: 'Bug' }, priority: { name: 'High' },
          assignee: { displayName: 'Priya Sharma' }, reporter: { displayName: 'Jordan Lee' },
          created: '2026-01-01T00:00:00.000Z', updated: '2026-02-01T00:00:00.000Z', duedate: '2026-03-01',
          components: [{ name: 'backend' }, { name: 'api' }], fixVersions: [{ name: 'v2.0' }], project: { key: 'TRK' }
        }),
        // "source.jira / source.github are null..." pastes a GitHub URL
        // as the non-Jira case first -- GitHub now also routes through
        // Tauri IPC.
        'Hello-World/issues/3': JSON.stringify({ title: 'Some GitHub issue', labels: [] })
      },
      credential: 'pat-token'
    });
    await h.gotoTracker(page);
  });

  // Tracker #112 (b564316d): this is now the opposite assertion -- the
  // whole point of the fix is that this expanded field set (status,
  // priority, assignee, dates, components, ...) is available to a bound
  // rule ONLY in-memory, at the moment of fetch/refresh, and never
  // persisted into fieldRefs at all.
  test('the full field set (status, priority, assignee, dates, components, ...) is NOT persisted into fieldRefs', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const doc = await h.readActiveMilestoneDoc(page);
    const ref = h.latestFieldRef(doc.issues.find(i => i.id === 'i3'), 'linked');
    expect(ref).toMatchObject({ href: JIRA_BROWSE_URL('TRK-999') });
    for (const key of ['status', 'statusCategory', 'issueType', 'priority', 'assignee', 'reporter', 'dueDate', 'components', 'fixVersions', 'project', 'description', 'labels']) {
      expect(ref).not.toHaveProperty(key);
    }
  });

  // See the equivalent test in "Jira linking" above for why a refresh is
  // required now, not just setting the rule.
  test('a bound-source rule can branch on source.jira.status, once refreshed', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    await h.openFieldEditor(page, 'type');
    await h.setBoundSourceAndRule(page, 'Related', 'source.jira.status === "In Progress" ? "bug" : "chore"');
    await expect(h.fieldCell(page, 3, 'type')).not.toHaveText(/Bug|Enhancement/);

    await h.refreshRow(page, 3);
    await page.waitForTimeout(300);
    await expect(h.fieldCell(page, 3, 'type')).toHaveText(/Bug/);
  });

  // Live-reported (Tom): an issue-type field bound to a plain Jira
  // attribute (not a whole-container copy, see the test right below this
  // one) rendered the literal text "[object Object]" with a real Jira
  // pill underneath once refreshed -- applyComputedToField's generic
  // String(computed) fallback had no guard against computed ever being a
  // plain object, which a mistyped or in-progress rule (e.g. `source.jira`
  // before refining it to `source.jira.assignee`) can genuinely produce.
  // Once that happens for ANY rule, the field's own bound ref gets
  // attached via computeBoundFieldRef (a separate function, unaffected by
  // this fix) and never automatically clears even after the rule is
  // fixed -- but the VALUE itself must still resolve correctly on the
  // next refresh, which this covers for the field's whole lifecycle:
  // broken rule -> fixed rule -> refresh -> correct text, no stale
  // "[object Object]" surviving the fix.
  test('a bound issue-type field reading a plain Jira attribute (source.jira.assignee) shows the real value as text, not "[object Object]"', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const colId = await addField(page, 'Assignee', 'issue');
    await h.openFieldEditor(page, colId);
    await h.setBoundSourceAndRule(page, 'Related', 'source.jira.assignee');
    // This describe block's own beforeEach fixture already carries a real
    // assignee (Priya Sharma) -- no override needed.
    await h.refreshRow(page, 3);
    await page.waitForTimeout(300);

    const cell = h.fieldCell(page, 3, colId);
    await expect(cell).toContainText('Priya Sharma');
    await expect(cell).not.toContainText('[object Object]');
    expect(await cell.locator('a').count()).toBe(0); // a plain attribute, not a copied link -- no pill
  });

  // Companion to the test above: the OTHER real, intentional meaning of a
  // rule evaluating to a plain object for an issue-type field -- returning
  // the whole `source.jira` container (not a sub-property) is
  // computeBoundFieldRef's own documented shorthand for "copy this
  // field's bound-source ref," and must still resolve to the linked
  // issue's real title + working link, not get corrupted into
  // "[object Object]" by this same fix.
  test('a bound issue-type field copying the whole source container (source.jira) resolves to the linked issue\'s real title and link', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const colId = await addField(page, 'Copy of related', 'issue');
    await h.openFieldEditor(page, colId);
    await h.setBoundSourceAndRule(page, 'Related', 'source.jira');
    await h.refreshRow(page, 3);
    await page.waitForTimeout(300);

    const cell = h.fieldCell(page, 3, colId);
    await expect(cell).toContainText('Rich Jira ticket'); // this describe block's own fixture summary
    await expect(cell).not.toContainText('[object Object]');
    await expect(cell.locator('a')).toHaveAttribute('href', JIRA_BROWSE_URL('TRK-999'));
  });

  // This is the EXACT mechanism behind the live report above, pinned down
  // after the fact: ruleNeedsSourceData's own regex (\bsource\.\w+\??\.\w+)
  // requires a SECOND dot to count a rule as "reads a specific field" --
  // a bare `source.jira` (no further property access) doesn't match it,
  // so computeBoundValue's "not fetched yet, don't guess" gate never
  // applies to it at all. That rule gets evaluated immediately on commit
  // (recomputeAndLogDerived's own settle pass), with no refresh of any
  // kind -- explicit button or implicit paste-resolution -- involved.
  // Before the fix, this alone was enough to write "[object Object]" the
  // instant such a rule was committed against an already-linked source.
  test('binding a field with a bare source.jira rule against an already-linked source never shows "[object Object]", even with zero refreshes', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const colId = await addField(page, 'Assignee', 'issue');
    await h.openFieldEditor(page, colId);
    await h.setBoundSourceAndRule(page, 'Related', 'source.jira');
    // Deliberately no refreshRow call anywhere in this test.
    await page.waitForTimeout(400);

    const cell = h.fieldCell(page, 3, colId);
    await expect(cell).not.toContainText('[object Object]');
  });

  // Tracker 7dd22899: this is now the OPPOSITE assertion from before --
  // the single-issue preview auto-fetches the moment the panel opens (and
  // again on every test-issue switch), reusing the real per-field refresh
  // dispatch, so an advanced expression sees REAL field values immediately
  // rather than the persisted (deliberately trimmed) fieldRef's empty
  // defaults. That used to be a documented, permanent limitation of the
  // old scanning table (tracker #112) -- the whole point of this rework
  // is that it no longer is.
  test('the preview auto-fetches the moment the panel opens, so an advanced expression sees real Jira field values immediately, not empty defaults', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    await h.openFieldEditor(page, 'mitigation');
    await page.locator('[data-testid=field-editor-source-select]').selectOption({ label: 'Related' });
    await page.waitForTimeout(150);
    await page.locator('[data-testid=field-editor-open-rules]').click();
    await page.waitForTimeout(400);
    await page.locator('[data-testid=rule-edit-expression]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=rule-advanced-textarea]').fill(
      '(source.github ? "gh" : "no-gh") + "|" + [source.jira.status, source.jira.priority, source.jira.assignee, source.jira.reporter, source.jira.dueDate, source.jira.project].join(",")'
    );
    await page.waitForTimeout(300);
    await h.selectRuleTestIssue(page, 'i3'); // issue num 3 is the seed's 3rd row
    await page.waitForTimeout(500); // let the auto-fetch resolve
    await expect(page.locator('[data-testid=rule-test-result]')).toContainText('no-gh|In Progress,High,Priya Sharma,Jordan Lee,2026-03-01,TRK');
  });

  test('source.jira / source.github are null (not an empty-shaped object) unless the link is actually that system', async ({ page }) => {
    // GitHub-linked: source.jira must be falsey, so a rule can branch with
    // a plain truthy check instead of needing to know which system a
    // field is linked to. The expression here only reads the boolean
    // existence of each container, not specific field values -- those now
    // auto-populate from a real fetch the moment the panel opens (see the
    // test above), so asserting a particular value here would just be
    // testing this fixture's own content, not the structural null-vs-
    // populated guarantee this test is actually about.
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/3');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    await h.openFieldEditor(page, 'mitigation');
    await page.locator('[data-testid=field-editor-source-select]').selectOption({ label: 'Related' });
    await page.waitForTimeout(150);
    await page.locator('[data-testid=field-editor-open-rules]').click();
    await page.waitForTimeout(400);
    await page.locator('[data-testid=rule-edit-expression]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=rule-advanced-textarea]').fill('(source.github ? "gh" : "no-gh") + "|" + (source.jira ? "jira" : "no-jira")');
    await page.waitForTimeout(300);
    await h.selectRuleTestIssue(page, 'i3');
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid=rule-test-result]')).toContainText('gh|no-jira');

    await page.locator('[data-testid=rule-builder] >> text=✕').first().click();
    await page.waitForTimeout(400);

    // A Jira-linked row (a different one: pasting into a cell that's
    // already linked no longer replaces its link) -- github is null, jira
    // is the object.
    await h.clickFieldToEdit(page, 4, 'linked');
    await h.pasteText(page, 'TRK-999');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 4, 'linked');

    await h.openFieldEditor(page, 'mitigation');
    await page.locator('[data-testid=field-editor-open-rules]').click();
    await page.waitForTimeout(400);
    await h.selectRuleTestIssue(page, 'i4');
    await expect(page.locator('[data-testid=rule-test-result]')).toContainText('no-gh|jira');
  });

  // Tracker #112 (b564316d): the persisted ref is display-only regardless
  // of API shape now, so "does it default cleanly" only remains a live
  // question for the IN-MEMORY payload a bound rule evaluates against at
  // refresh time -- confirmed below via a rule that reads a field this
  // old-shaped response never sends at all.
  test('an old-shaped fixture missing the new fields still resolves cleanly (backward compatible)', async ({ page }) => {
    // A deployment someone hasn't touched since this change only ever
    // sends a bare-minimum fields object -- confirm a rule reading a
    // field the real response simply never set (status) degrades to an
    // empty default, not a crash.
    await h.overrideConnectorFetchResponses(page, {
      responsesByUrlSubstring: { 'TRK-1000': JSON.stringify({ key: 'TRK-1000', fields: { summary: 'Old-shaped ticket', status: { name: '' } } }) },
      credential: 'pat-token'
    });
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-1000');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const doc = await h.readActiveMilestoneDoc(page);
    const ref = h.latestFieldRef(doc.issues.find(i => i.id === 'i3'), 'linked');
    expect(ref).toMatchObject({ href: JIRA_BROWSE_URL('TRK-1000') });
    expect(ref).not.toHaveProperty('status'); // display-only shape -- never persisted regardless of API response

    await h.openFieldEditor(page, 'type');
    await h.setBoundSourceAndRule(page, 'Related', 'source.jira.status === "" ? "bug" : "chore"');
    await h.refreshRow(page, 3);
    await page.waitForTimeout(300);
    await expect(h.fieldCell(page, 3, 'type')).toHaveText(/Bug/); // no crash, empty default matched
  });

  // Jira custom fields into .extra: a real org-defined field (keyed
  // customfield_NNNNN, resolved to its real label via expand=names)
  // reads directly off source.jira.<Label>, same as any curated field.
  test('a bound-source rule can read a Jira custom field by its real label via source.jira.<Label>, once refreshed', async ({ page }) => {
    await h.overrideConnectorFetchResponses(page, {
      responsesByUrlSubstring: {
        'TRK-2001': jiraRawFixture('TRK-2001', { customfield_10042: { value: 'Gold' } }, { customfield_10042: 'Tier' })
      },
      credential: 'pat-token'
    });
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-2001');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    await h.openFieldEditor(page, 'mitigation');
    await page.locator('[data-testid=field-editor-source-select]').selectOption({ label: 'Related' });
    await page.waitForTimeout(150);
    await page.locator('[data-testid=field-editor-open-rules]').click();
    await page.waitForTimeout(400);
    await page.locator('[data-testid=rule-edit-expression]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=rule-advanced-textarea]').fill('source.jira.Tier');
    await page.waitForTimeout(300);
    await h.selectRuleTestIssue(page, 'i3');
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid=rule-test-result]')).toContainText('Gold');
  });

  // Live-reported (Tom): the email alongside the name, not instead of it
  // -- assignee/reporter keep their existing displayName-only behavior,
  // assigneeEmail/reporterEmail are new, separate fields.
  test('a bound-source rule can read source.jira.assigneeEmail / reporterEmail, once refreshed', async ({ page }) => {
    await h.overrideConnectorFetchResponses(page, {
      responsesByUrlSubstring: {
        'TRK-2003': jiraRawFixture('TRK-2003', {
          assignee: { displayName: 'Priya Sharma', emailAddress: 'priya@example.com' },
          reporter: { displayName: 'Jordan Lee', emailAddress: 'jordan@example.com' }
        })
      },
      credential: 'pat-token'
    });
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-2003');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    await h.openFieldEditor(page, 'mitigation');
    await page.locator('[data-testid=field-editor-source-select]').selectOption({ label: 'Related' });
    await page.waitForTimeout(150);
    await page.locator('[data-testid=field-editor-open-rules]').click();
    await page.waitForTimeout(400);
    await page.locator('[data-testid=rule-edit-expression]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=rule-advanced-textarea]').fill('source.jira.assigneeEmail + "|" + source.jira.reporterEmail');
    await page.waitForTimeout(300);
    await h.selectRuleTestIssue(page, 'i3');
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid=rule-test-result]')).toContainText('priya@example.com|jordan@example.com');
  });

  test('an empty/unset custom field is absent from source.jira entirely, not present-but-blank', async ({ page }) => {
    await h.overrideConnectorFetchResponses(page, {
      responsesByUrlSubstring: {
        'TRK-2002': jiraRawFixture('TRK-2002', { customfield_10099: null }, { customfield_10099: 'Ghost Field' })
      },
      credential: 'pat-token'
    });
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-2002');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    await h.openFieldEditor(page, 'mitigation');
    await page.locator('[data-testid=field-editor-source-select]').selectOption({ label: 'Related' });
    await page.waitForTimeout(150);
    await page.locator('[data-testid=field-editor-open-rules]').click();
    await page.waitForTimeout(400);
    await page.locator('[data-testid=rule-edit-expression]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=rule-advanced-textarea]').fill("Object.keys(source.jira).includes('Ghost Field') ? 'present' : 'absent'");
    await page.waitForTimeout(300);
    await h.selectRuleTestIssue(page, 'i3');
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid=rule-test-result]')).toContainText('absent');
  });

  // *all also returns a long noisy tail of built-in fields (comment,
  // attachment, worklog, ...) -- only the customfield_ prefix (Jira's
  // own hard convention for user-defined fields) should ever reach extra.
  test('a noisy built-in field returned by *all (e.g. comment) never leaks into source.jira', async ({ page }) => {
    await h.overrideConnectorFetchResponses(page, {
      responsesByUrlSubstring: {
        'TRK-2003': jiraRawFixture('TRK-2003', { comment: { comments: [{ body: 'hi' }], total: 1 } })
      },
      credential: 'pat-token'
    });
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-2003');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    await h.openFieldEditor(page, 'mitigation');
    await page.locator('[data-testid=field-editor-source-select]').selectOption({ label: 'Related' });
    await page.waitForTimeout(150);
    await page.locator('[data-testid=field-editor-open-rules]').click();
    await page.waitForTimeout(400);
    await page.locator('[data-testid=rule-edit-expression]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=rule-advanced-textarea]').fill("Object.keys(source.jira).includes('comment') ? 'leaked' : 'clean'");
    await page.waitForTimeout(300);
    await h.selectRuleTestIssue(page, 'i3');
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid=rule-test-result]')).toContainText('clean');
  });

  // Tracker fad55d95: the preview's LIVE SOURCE FIELDS grid couldn't list
  // a custom field at all (subjectGroups() only ever has the curated,
  // hardcoded 8-item Jira list) -- it now appends one row per key
  // actually present in source.jira's live-fetched extra, with the exact
  // path a rule would paste (bracket form for a label that isn't a bare
  // identifier, e.g. one with a space).
  test('the preview\'s LIVE SOURCE FIELDS grid lists a Jira custom field by its real label and real, pasteable path', async ({ page }) => {
    await h.overrideConnectorFetchResponses(page, {
      responsesByUrlSubstring: {
        'TRK-2004': jiraRawFixture('TRK-2004', {
          customfield_10050: { value: 'Gold' }, customfield_10051: { value: 42 }
        }, { customfield_10050: 'Tier', customfield_10051: 'Story Points' })
      },
      credential: 'pat-token'
    });
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'TRK-2004');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    await h.openFieldEditor(page, 'mitigation');
    await page.locator('[data-testid=field-editor-source-select]').selectOption({ label: 'Related' });
    await page.waitForTimeout(150);
    await page.locator('[data-testid=field-editor-open-rules]').click();
    await page.waitForTimeout(400);
    await h.selectRuleTestIssue(page, 'i3');
    await page.waitForTimeout(500);

    const rows = page.locator('[data-testid=rule-test-source-field-row]');
    const tierRow = rows.filter({ hasText: 'Tier' });
    await expect(tierRow.locator('[data-testid=rule-test-source-field-path]')).toHaveText('source.jira?.Tier');
    await expect(tierRow).toContainText('Gold');
    const spRow = rows.filter({ hasText: 'Story Points' });
    await expect(spRow.locator('[data-testid=rule-test-source-field-path]')).toHaveText('source.jira?.["Story Points"]');
    await expect(spRow).toContainText('42');
  });
});
