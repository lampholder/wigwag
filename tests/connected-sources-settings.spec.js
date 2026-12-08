// Connected Sources: the Settings -> Context connectors UI itself --
// the add/edit form (Identity/Credential/Patterns/Macro/Test panels) for
// custom connectors, the built-in credential modal for GitHub/Jira/
// Salesforce, and the combined list. See
// /home/dev/.claude/plans/encapsulated-waddling-gizmo.md for the settings
// restructure this file reflects. Dispatch/macro-engine/chip-rendering
// are covered separately in tests/connected-sources.spec.js; this file is
// just the Settings-page UI that lets a user configure a connector
// without seeding localStorage by hand.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

// Custom connectors (the "+ Add source" affordance and custom rows
// themselves) still don't exist as a feature outside the real Tauri app
// -- no keychain, no unrestricted fetch there. The section ITSELF
// (built-ins, their credential forms, Google Drive rendering) is no
// longer Tauri-gated though, since all of that already works in a plain
// browser via the existing proxy pattern. Only the custom-connector-
// specific tests below need this stub.
async function stubTauri(page) {
  await page.addInitScript(() => {
    window.__TAURI__ = window.__TAURI__ || {};
    window.__TAURI__.core = window.__TAURI__.core || { invoke: () => Promise.resolve(null) };
  });
}

// "+ Add source" opens a type picker (Jira/GitHub/Salesforce/Blank
// custom) before the real form now -- most existing tests just want a
// blank draft, same as before the picker existed, so this helper
// reproduces that in one call.
async function openBlankConnectorForm(page) {
  await page.locator('[data-testid=btn-add-connected-source]').click();
  await page.waitForTimeout(100);
  await page.locator('[data-testid=source-type-option][data-kind=blank]').click();
  await page.waitForTimeout(100);
}

test.describe('Connected Sources (Phase 1): Settings UI', () => {
  // All 3 built-ins retired their own proxy-relay bridges in favour of
  // the in-process keychain mechanism, Tauri-only (same CORS/keychain
  // constraint custom connectors already have) -- see
  // ensureBuiltinConnectors, BUILTIN_INTEGRATIONS, docs/EDITING.md.
  // GitHub is the one built-in that isn't Tauri-gated -- api.github.com
  // sends CORS headers permitting a direct, anonymous browser fetch
  // (same reach it always had pre-retirement), so its row stays enabled
  // with a real Edit affordance even outside Tauri; only Jira/Salesforce
  // (no general CORS allowance, and both require a keychain credential
  // to do anything at all) show disabled with the note.
  test('outside Tauri, all 3 built-ins still show (not hidden); GitHub stays enabled (anonymous access works), Jira/Salesforce are disabled with a note, and there\'s no "+ Add source" affordance', async ({ page }) => {
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    const rows = page.locator('[data-testid=connected-source-row]');
    await expect(rows).toHaveCount(3);
    const githubRow = rows.nth(0), jiraRow = rows.nth(1), salesforceRow = rows.nth(2);
    await expect(githubRow).toContainText('GitHub');
    await expect(jiraRow).toContainText('Jira');
    await expect(salesforceRow).toContainText('Salesforce');
    for (const row of [githubRow, jiraRow, salesforceRow]) await expect(row).toContainText('Built-in');

    await expect(githubRow.locator('[data-testid=btn-edit-connected-source]')).not.toHaveCount(0);
    await expect(githubRow.locator('[data-testid=connected-source-disabled-note]')).toHaveCount(0);

    for (const row of [jiraRow, salesforceRow]) {
      await expect(row.locator('[data-testid=btn-edit-connected-source]')).toHaveCount(0);
      await expect(row.locator('[data-testid=connected-source-disabled-note]')).toHaveText('Requires the desktop app');
    }
    await expect(page.locator('[data-testid=btn-add-connected-source]')).toHaveCount(0);
  });

  // Built-ins get the same row shape in the list as a custom connector,
  // but a plain small modal (not the custom connector editor's bigger
  // sliding chrome -- too little content here to earn that treatment)
  // with their own FIELDS -- root URL/username/credential, a real brand
  // logo instead of a glyph/color picker, no macro/patterns/test/delete
  // (they're real, hardcoded integrations, not user-authored JS).
  test('editing the built-in Jira connector opens its own real-config editor (root URL/username/credential, real logo, no macro), and changes persist with the key unchanged', async ({ page }) => {
    await stubTauri(page);
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    const jiraRow = page.locator('[data-testid=connected-source-row]', { hasText: 'Jira' });
    await expect(jiraRow).not.toHaveCount(0);
    await jiraRow.locator('[data-testid=btn-edit-connected-source]').click();
    const modal = page.locator('[data-testid=connector-form-modal]');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Jira');
    await expect(page.locator('[data-testid=connector-name-input]')).toHaveCount(0);
    await expect(page.locator('[data-testid=connector-macro-textarea]')).toHaveCount(0);
    await expect(page.locator('[data-testid=btn-delete-connector]')).toHaveCount(0);
    await expect(page.locator('[data-testid=builtin-root-url-input]')).toBeVisible();
    await expect(page.locator('[data-testid=builtin-username-input]')).toBeVisible();
    await expect(page.locator('[data-testid=builtin-credential-input]')).toBeVisible();

    await page.locator('[data-testid=builtin-root-url-input]').fill('https://acme.atlassian.net');
    await page.locator('[data-testid=builtin-username-input]').fill('tom@acme.com');
    await page.locator('[data-testid=builtin-credential-input]').fill('a-real-secret');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(modal).toBeHidden();

    const sources = await page.evaluate(() => JSON.parse(localStorage.getItem('git_native_tracker_connected_sources_v1')));
    const jira = sources.connectors.find(c => c.id === '__builtin_jira');
    expect(jira.key).toBe('jira'); // immutable -- existing source.jira rules must keep resolving
    expect(jira.rootUrl).toBe('https://acme.atlassian.net');
    expect(jira.username).toBe('tom@acme.com');
    expect(jira.credentialConfigured).toBe(true);
    await expect(page.locator('[data-testid=connected-source-row]', { hasText: 'Jira' })).toContainText('Connected');
  });

  test('editing the built-in GitHub connector shows no username field (not needed for PAT auth), same small-modal chrome as Jira/Salesforce', async ({ page }) => {
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page); // no Tauri needed -- GitHub's own row is enabled either way
    await h.openSettingsSection(page, 'connectedDataSources');
    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toContainText('GitHub');
    await expect(page.locator('[data-testid=builtin-root-url-input]')).toBeVisible();
    await expect(page.locator('[data-testid=builtin-username-input]')).toHaveCount(0);
    await expect(page.locator('[data-testid=builtin-credential-input]')).toBeVisible();
    const box = await page.locator('[data-testid=connector-form-modal]').boundingBox();
    expect(box.width).toBeLessThan(600); // small, not the custom connector editor's bigger sliding modal
  });

  // A built-in connector's kind ("GitHub") and its own display name used
  // to be the same fixed string -- fine with one instance, useless once
  // you have two (both just say "GitHub" everywhere, with no way to tell
  // which is which when wigwag has to ask you to disambiguate a dispatch).
  // The name is now its own editable field, independent of the kind badge
  // AND independent of the connector's key (source.<key> rules must keep
  // resolving across a rename).
  test('a built-in connector\'s name is editable, defaults sensibly, and renaming never touches its stable key', async ({ page }) => {
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();
    const modal = page.locator('[data-testid=connector-form-modal]');
    await expect(page.locator('[data-testid=builtin-name-input]')).toHaveValue('GitHub');

    await page.locator('[data-testid=builtin-name-input]').fill('matrix-org');
    await page.locator('[data-testid=builtin-root-url-input]').fill('https://api.github.com');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(modal).toBeHidden();

    await expect(page.locator('[data-testid=connected-source-row]', { hasText: 'matrix-org' })).toHaveCount(1);
    const sources = await page.evaluate(() => JSON.parse(localStorage.getItem('git_native_tracker_connected_sources_v1')));
    const gh = sources.connectors.find(c => c.id === '__builtin_github');
    expect(gh.name).toBe('matrix-org');
    expect(gh.key).toBe('github'); // the reserved key never follows a rename
  });

  test('a built-in connector\'s name can\'t be saved blank', async ({ page }) => {
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();
    await page.locator('[data-testid=builtin-name-input]').fill('   ');
    await page.locator('[data-testid=builtin-root-url-input]').fill('https://api.github.com');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeVisible(); // refused to close/save
    const sources = await page.evaluate(() => JSON.parse(localStorage.getItem('git_native_tracker_connected_sources_v1')));
    expect(sources.connectors.find(c => c.id === '__builtin_github').name).toBe('GitHub'); // unchanged
  });

  test('two GitHub connector instances can be given distinct names, so they\'re no longer both just labeled "GitHub" in the list', async ({ page }) => {
    await stubTauri(page);
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();
    await page.locator('[data-testid=builtin-name-input]').fill('element-io');
    await page.locator('[data-testid=builtin-root-url-input]').fill('https://api.github.com');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();

    await page.locator('[data-testid=btn-add-connected-source]').click();
    await page.locator('[data-testid=source-type-option][data-kind=github]').click();
    await page.waitForTimeout(100);
    await expect(page.locator('[data-testid=builtin-name-input]')).toHaveValue('GitHub'); // sensible default for a brand-new instance
    await page.locator('[data-testid=builtin-name-input]').fill('matrix-org');
    await page.locator('[data-testid=builtin-root-url-input]').fill('https://api.github.com');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();

    await expect(page.locator('[data-testid=connected-source-row]', { hasText: 'element-io' })).toHaveCount(1);
    await expect(page.locator('[data-testid=connected-source-row]', { hasText: 'matrix-org' })).toHaveCount(1);
  });

  test('a custom connector only shows up, and "+ Add source" only appears, inside the real Tauri app', async ({ page }) => {
    await stubTauri(page);
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await expect(page.locator('[data-testid=btn-add-connected-source]')).toBeVisible();
    await expect(page.locator('[data-testid=connected-source-row]')).toHaveCount(3);
  });

  test('adding a connector: fill every panel, test the real macro, save, and see it appear in the list', async ({ page }) => {
    await stubTauri(page);
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    await openBlankConnectorForm(page);
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeVisible();
    await expect(page.locator('[data-testid=connector-form-modal]')).toContainText('Add a source');

    await page.locator('[data-testid=connector-name-input]').fill('Linear');
    await page.locator('[data-testid=connector-glyph-input]').fill('L');
    await page.locator('[data-testid=connector-color-swatch]').nth(2).click();
    await page.locator('[data-testid=connector-pattern-regex-input]').first().fill('https://linear\\.app/[^/]+/issue/([A-Z0-9]+-\\d+)');
    await page.locator('[data-testid=connector-pattern-label-input]').first().fill('Issue URL');
    await page.locator('[data-testid=connector-macro-textarea]').fill("async (id, credential) => ({ title: 'Resolved: ' + id, url: 'https://linear.app/x/' + id, state: 'Open', labels: ['bug'], assignee: 'jane', extra: { priority: 2 } })");

    // The Test panel runs the real macro, not a dry-run -- a genuine bug
    // in a pasted macro still throws for real here.
    await page.locator('[data-testid=connector-test-id-input]').fill('ENG-512');
    await page.locator('[data-testid=btn-run-connector-test]').click();
    await expect(page.locator('[data-testid=connector-test-result]')).toBeVisible();
    await expect(page.locator('[data-testid=connector-test-result]')).toContainText('Shaped successfully');
    await expect(page.locator('[data-testid=connector-test-output]')).toContainText('Resolved: ENG-512');

    await page.locator('[data-testid=btn-save-connector]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();

    const rows = page.locator('[data-testid=connected-source-row]');
    await expect(rows).toHaveCount(4);
    const linearRow = page.locator('[data-testid=connected-source-row]', { hasText: 'Linear' });
    await expect(linearRow).toContainText('1 pattern');
    await expect(linearRow).toContainText('Needs API key'); // no credential was ever typed
    await expect(linearRow).not.toContainText('Built-in');
  });

  test('"+ Add source" opens a type picker with Jira/GitHub/GitLab/Salesforce/Blank options', async ({ page }) => {
    await stubTauri(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await page.locator('[data-testid=btn-add-connected-source]').click();
    await expect(page.locator('[data-testid=source-type-picker]')).toBeVisible();
    const kinds = await page.locator('[data-testid=source-type-option]').evaluateAll(els => els.map(e => e.getAttribute('data-kind')));
    expect(kinds).toEqual(['jira', 'github', 'gitlab', 'salesforce', 'blank']);
  });

  test('the type picker shows each platform\'s real logo, not a letter tile; Blank custom keeps its + tile', async ({ page }) => {
    await stubTauri(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await page.locator('[data-testid=btn-add-connected-source]').click();
    for (const kind of ['jira', 'github', 'gitlab', 'salesforce']) {
      const opt = page.locator('[data-testid=source-type-option][data-kind=' + kind + ']');
      await expect(opt.locator('[data-testid=source-type-logo] svg')).toHaveCount(1);
      await expect(opt.locator('[data-testid=source-type-logo]')).toHaveAttribute('data-logo', kind);
      // No leftover letter glyph next to the logo.
      expect((await opt.locator('[data-testid=source-type-logo]').innerText()).trim()).toBe('');
    }
    const blank = page.locator('[data-testid=source-type-option][data-kind=blank]');
    await expect(blank.locator('[data-testid=source-type-logo]')).toHaveCount(0);
    await expect(blank).toContainText('+');
  });

  // Superseded by the connector-management redesign (confirmed with
  // Tom): "+ Add source" -> Jira/GitHub/Salesforce no longer seeds a
  // macro-shaped template -- it opens the exact same real root-url/
  // username/credential small-modal editor a grandfathered row's own
  // "Edit" uses (see "editing the built-in Jira connector..." above),
  // just for a brand-new instance (draft id: null) instead of an
  // existing one. The new instance gets its own conn_<...> id/key, fully
  // independent of (and able to coexist with) the legacy built-in row.
  test('picking the Jira type opens the real root-url/username/credential editor for a NEW instance, independent of the legacy built-in Jira row', async ({ page }) => {
    await stubTauri(page);
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await page.locator('[data-testid=btn-add-connected-source]').click();
    await page.locator('[data-testid=source-type-option][data-kind=jira]').click();
    await page.waitForTimeout(100);

    const modal = page.locator('[data-testid=connector-form-modal]');
    await expect(modal).toContainText('Jira');
    await expect(page.locator('[data-testid=connector-name-input]')).toHaveCount(0);
    await expect(page.locator('[data-testid=connector-macro-textarea]')).toHaveCount(0);
    await expect(page.locator('[data-testid=builtin-root-url-input]')).toHaveValue('');
    await expect(page.locator('[data-testid=builtin-username-input]')).toHaveValue('');
    await expect(page.locator('[data-testid=builtin-credential-input]')).toHaveValue('');

    await page.locator('[data-testid=builtin-root-url-input]').fill('https://second.atlassian.net');
    await page.locator('[data-testid=builtin-username-input]').fill('tom@second.com');
    await page.locator('[data-testid=builtin-credential-input]').fill('a-second-secret');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(modal).toBeHidden();

    const rows = page.locator('[data-testid=connected-source-row]', { hasText: 'Jira' });
    await expect(rows).toHaveCount(2); // the legacy built-in + this new independent instance
    const sources = await page.evaluate(() => JSON.parse(localStorage.getItem('git_native_tracker_connected_sources_v1')));
    const jiraEntries = sources.connectors.filter(c => c.kind === 'jira');
    expect(jiraEntries).toHaveLength(2);
    expect(jiraEntries.find(c => c.id === '__builtin_jira')).toBeTruthy();
    const second = jiraEntries.find(c => c.id !== '__builtin_jira');
    expect(second).toBeTruthy();
    expect(second.key).not.toBe('jira'); // the reserved key stays unique to the grandfathered row
    expect(second.rootUrl).toBe('https://second.atlassian.net');
    expect(second.username).toBe('tom@second.com');
    expect(second.credentialConfigured).toBe(true);
  });

  test('picking the GitHub or Salesforce type opens the same real editor, pre-filled with each kind\'s own default root URL', async ({ page }) => {
    await stubTauri(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    await page.locator('[data-testid=btn-add-connected-source]').click();
    await page.locator('[data-testid=source-type-option][data-kind=github]').click();
    await page.waitForTimeout(100);
    await expect(page.locator('[data-testid=connector-form-modal]')).toContainText('GitHub');
    await expect(page.locator('[data-testid=builtin-root-url-input]')).toHaveValue('https://api.github.com');
    await expect(page.locator('[data-testid=builtin-username-input]')).toHaveCount(0);
    await page.locator('[data-testid=btn-cancel-connector-form]').click();
    await page.waitForTimeout(100);

    await page.locator('[data-testid=btn-add-connected-source]').click();
    await page.locator('[data-testid=source-type-option][data-kind=salesforce]').click();
    await page.waitForTimeout(100);
    await expect(page.locator('[data-testid=connector-form-modal]')).toContainText('Salesforce');
    await expect(page.locator('[data-testid=builtin-root-url-input]')).toHaveValue('https://login.salesforce.com');
  });

  test('"Blank custom" reproduces today\'s empty-form behavior exactly', async ({ page }) => {
    await stubTauri(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await openBlankConnectorForm(page);

    await expect(page.locator('[data-testid=connector-name-input]')).toHaveValue('');
    await expect(page.locator('[data-testid=connector-glyph-input]')).toHaveValue('');
    await expect(page.locator('[data-testid=connector-macro-textarea]')).toHaveValue('');
    expect(await page.locator('[data-testid=connector-pattern-regex-input]').count()).toBe(1);
  });

  test('an invalid pattern shows an inline error and blocks Save, without blocking the rest of the form', async ({ page }) => {
    await stubTauri(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await openBlankConnectorForm(page);

    await page.locator('[data-testid=connector-name-input]').fill('Broken');
    await page.locator('[data-testid=connector-pattern-regex-input]').first().fill('[unterminated(');
    await page.locator('[data-testid=connector-macro-textarea]').fill("async (id) => ({ title: id, url: '', state: '', labels: [], assignee: '', extra: {} })");
    await expect(page.locator('[data-testid=connector-pattern-error]')).toBeVisible();

    const disabledBg = await page.locator('[data-testid=btn-save-connector]').evaluate(el => getComputedStyle(el).backgroundColor);
    await page.locator('[data-testid=btn-save-connector]').click();
    await page.waitForTimeout(200);
    // Still open -- the bad pattern blocked the save (guarded in the
    // handler itself, same no-real-disabled-attribute convention as
    // deleteProject/onConfirmDeleteProject).
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeVisible();

    // The name field (an unrelated, valid part of the same form) stayed
    // fully editable the whole time -- the bad pattern never locked the form.
    await expect(page.locator('[data-testid=connector-name-input]')).toHaveValue('Broken');

    await page.locator('[data-testid=connector-pattern-regex-input]').first().fill('^BRK-\\d+$');
    await expect.poll(() => page.locator('[data-testid=btn-save-connector]').evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(disabledBg);
    const enabledBg = await page.locator('[data-testid=btn-save-connector]').evaluate(el => getComputedStyle(el).backgroundColor);
    expect(enabledBg).not.toBe(disabledBg);
  });

  test('editing an existing connector: credential is never redisplayed, and leaving it blank keeps the stored one', async ({ page }) => {
    await stubTauri(page);
    await page.addInitScript((c) => {
      localStorage.setItem('git_native_tracker_connected_sources_v1', JSON.stringify({ connectors: [c] }));
    }, {
      id: 'conn_test_edit', key: 'edittest', name: 'EditTest', glyph: 'E', color: 'oklch(0.55 0.13 20)',
      patterns: [{ regex: '^ET-\\d+$', label: 'Short ID' }],
      macro: "async (id) => ({ title: id, url: '', state: '', labels: [], assignee: '', extra: {} })",
      credentialConfigured: true
    });
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    const row = page.locator('[data-testid=connected-source-row]', { hasText: 'EditTest' });
    await expect(row).toContainText('Connected'); // credentialConfigured: true
    await row.locator('[data-testid=btn-edit-connected-source]').click();

    await expect(page.locator('[data-testid=connector-form-modal]')).toContainText('Edit source');
    await expect(page.locator('[data-testid=connector-name-input]')).toHaveValue('EditTest');
    await expect(page.locator('[data-testid=connector-credential-input]')).toHaveValue('');
    await expect(page.locator('[data-testid=connector-credential-input]')).toHaveAttribute('placeholder', /unchanged/);

    // Rename without touching the credential field at all.
    await page.locator('[data-testid=connector-name-input]').fill('EditTest Renamed');
    await page.locator('[data-testid=btn-save-connector]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();

    const renamedRow = page.locator('[data-testid=connected-source-row]', { hasText: 'EditTest Renamed' });
    await expect(renamedRow).toContainText('Connected'); // never clobbered by the blank credential field
  });

  // Live-reported (Tom): a connector's chip always showed the resolved
  // title underneath, with no way to show something else (e.g. a bare
  // Jira-shaped ticket id). This is the Settings-side half -- the field
  // exists, defaults to blank (today's unchanged {{title}} behavior), and
  // round-trips through edit; tests/connected-sources.spec.js covers the
  // rendering half (a custom template actually changing the chip).
  test('the Link text field defaults to blank and round-trips through edit', async ({ page }) => {
    await stubTauri(page);
    await page.addInitScript((c) => {
      localStorage.setItem('git_native_tracker_connected_sources_v1', JSON.stringify({ connectors: [c] }));
    }, {
      id: 'conn_test_linktext', key: 'linktexttest', name: 'LinkTextTest', glyph: 'L', color: 'oklch(0.55 0.13 20)',
      patterns: [{ regex: '^LT-\\d+$', label: 'Short ID' }],
      macro: "async (id) => ({ title: id, url: '', state: '', labels: [], assignee: '', extra: {} })",
      credentialConfigured: true
      // linkTextTemplate deliberately absent -- every connector saved before this feature existed
    });
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    const row = page.locator('[data-testid=connected-source-row]', { hasText: 'LinkTextTest' });
    await row.locator('[data-testid=btn-edit-connected-source]').click();
    await expect(page.locator('[data-testid=connector-link-text-input]')).toHaveValue('');

    await page.locator('[data-testid=connector-link-text-input]').fill('{{id}}: {{title}}');
    await page.locator('[data-testid=btn-save-connector]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();

    await row.locator('[data-testid=btn-edit-connected-source]').click();
    await expect(page.locator('[data-testid=connector-link-text-input]')).toHaveValue('{{id}}: {{title}}');
  });

  // Live-reported (Tom): a custom connector whose macro resolves to a URL
  // that happens to look like a canonical GitHub/Jira/Salesforce link (e.g.
  // a plain github.com issue URL) gets silently reclassified as that
  // built-in by resolveRefSystem -- which is purely a structural read of
  // the href's own shape, and always wins regardless of which connector
  // actually produced it. rootUrl is the opt-in escape hatch: when the
  // custom connector's own href no longer parses as the built-in's
  // canonical shape (callers are expected to break that collision
  // themselves, e.g. by appending a #fragment), resolveRefSystem's
  // generic custom-connector branch picks it up by host instead -- see
  // the matching wigwag-core.test.js coverage for the resolution logic
  // itself; this is just the Settings-side field existing and round-
  // tripping through edit, same shape as the Link text test just above.
  test('the Root URL field defaults to blank and round-trips through edit', async ({ page }) => {
    await stubTauri(page);
    await page.addInitScript((c) => {
      localStorage.setItem('git_native_tracker_connected_sources_v1', JSON.stringify({ connectors: [c] }));
    }, {
      id: 'conn_test_rooturl', key: 'rooturltest', name: 'RootUrlTest', glyph: 'R', color: 'oklch(0.55 0.13 20)',
      patterns: [{ regex: '^RU-\\d+$', label: 'Short ID' }],
      macro: "async (id) => ({ title: id, url: '', state: '', labels: [], assignee: '', extra: {} })",
      credentialConfigured: true
      // rootUrl deliberately absent -- every connector saved before this feature existed
    });
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    const row = page.locator('[data-testid=connected-source-row]', { hasText: 'RootUrlTest' });
    await row.locator('[data-testid=btn-edit-connected-source]').click();
    await expect(page.locator('[data-testid=connector-root-url-input]')).toHaveValue('');

    await page.locator('[data-testid=connector-root-url-input]').fill('https://github.com');
    await page.locator('[data-testid=btn-save-connector]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();

    await row.locator('[data-testid=btn-edit-connected-source]').click();
    await expect(page.locator('[data-testid=connector-root-url-input]')).toHaveValue('https://github.com');
  });

  // Found live-debugging a real "custom connector isn't working" report:
  // saveConnectorForm built its saved record from scratch, field by field,
  // rather than starting from the existing one -- `enabled` (set only via
  // the separate deactivate toggle below, never surfaced on this form) had
  // no slot in that object at all, so ANY edit-and-save of a deactivated
  // connector silently dropped the field, which reads as "enabled" by
  // default -- reactivating it without the user ever touching the toggle.
  test('editing and saving a deactivated custom connector leaves it deactivated', async ({ page }) => {
    await stubTauri(page);
    await page.addInitScript((c) => {
      localStorage.setItem('git_native_tracker_connected_sources_v1', JSON.stringify({ connectors: [c] }));
    }, {
      id: 'conn_test_deactivate_edit', key: 'deactedit', name: 'DeactivateEditTest', glyph: 'D', color: 'oklch(0.55 0.13 20)',
      patterns: [{ regex: '^DE-\\d+$', label: 'Short ID' }],
      macro: "async (id) => ({ title: id, url: '', state: '', labels: [], assignee: '', extra: {} })",
      credentialConfigured: true, rootUrl: 'https://example.com'
    });
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    const row = page.locator('[data-testid=connected-source-row]', { hasText: 'DeactivateEditTest' });
    await row.locator('[data-testid=btn-toggle-connector-enabled]').click();
    await expect(row).toContainText('Deactivated');

    await row.locator('[data-testid=btn-edit-connected-source]').click();
    await page.locator('[data-testid=connector-link-text-input]').fill('{{id}}');
    await page.locator('[data-testid=btn-save-connector]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();

    await expect(row).toContainText('Deactivated');
    const sources = await page.evaluate(() => JSON.parse(localStorage.getItem('git_native_tracker_connected_sources_v1')));
    const saved = sources.connectors.find(c => c.id === 'conn_test_deactivate_edit');
    expect(saved.enabled).toBe(false);
    expect(saved.rootUrl).toBe('https://example.com'); // untouched field also still round-trips
  });

  test('deleting a custom connector removes it from the list and closes the form', async ({ page }) => {
    await stubTauri(page);
    await h.seedAllBuiltinConnectors(page);
    // Merges with whatever seedAllBuiltinConnectors's own addInitScript
    // calls already wrote (registered first, runs first on the same
    // navigation) -- a blind overwrite here would wipe the 3 builtin
    // rows it just seeded.
    await page.addInitScript((c) => {
      const raw = localStorage.getItem('git_native_tracker_connected_sources_v1');
      const existing = raw ? JSON.parse(raw) : { connectors: [] };
      existing.connectors.push(c);
      localStorage.setItem('git_native_tracker_connected_sources_v1', JSON.stringify(existing));
    }, {
      id: 'conn_test_delete', key: 'deltest', name: 'DeleteMe', glyph: 'D', color: 'oklch(0.55 0.13 20)',
      patterns: [{ regex: '^DM-\\d+$', label: 'Short ID' }],
      macro: "async (id) => ({ title: id, url: '', state: '', labels: [], assignee: '', extra: {} })",
      credentialConfigured: false
    });
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    const rowsBefore = page.locator('[data-testid=connected-source-row]');
    await expect(rowsBefore).toHaveCount(4); // 3 built-ins + DeleteMe

    await page.locator('[data-testid=connected-source-row]', { hasText: 'DeleteMe' }).locator('[data-testid=btn-edit-connected-source]').click();
    await page.locator('[data-testid=btn-delete-connector]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();

    await expect(page.locator('[data-testid=connected-source-row]')).toHaveCount(3);
    await expect(page.locator('[data-testid=connected-source-row]', { hasText: 'DeleteMe' })).toHaveCount(0);
  });

  // deleteConnectorSource is already fully generic -- a deleted
  // built-in-kind row behaves exactly like a deleted custom connector
  // (isBuiltin is "does a row exist", not a fixed-id special case).
  test('deleting the built-in GitHub connector removes it from the list; an issue already linked through it keeps its display text, with the link no longer treated as live', async ({ page }) => {
    await h.seedBuiltinConfig(page, 'github', { rootUrl: 'https://api.github.com' });
    await h.gotoTracker(page);
    const doc = await h.readActiveMilestoneDoc(page);
    const issue = doc.issues[0];
    h.pushFieldEntry(issue, 'linked', 'octocat/Hello-World#1', { id: 'h-gh-delete-test', href: 'https://github.com/octocat/Hello-World/issues/1', sortKey: 9301 });
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await h.waitForBootSplashGone(page);
    await page.waitForTimeout(300);

    await expect(h.fieldCell(page, 1, 'linked')).toContainText('octocat/Hello-World#1');

    await h.openSettingsSection(page, 'connectedDataSources');
    await expect(page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' })).toHaveCount(1);
    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();
    await page.locator('[data-testid=btn-delete-builtin-source]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();
    await expect(page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' })).toHaveCount(0);
    await page.locator('[data-testid=settings-overlay]').click({ position: { x: 10, y: 10 } });
    await page.waitForTimeout(150);

    // The already-linked field still shows its persisted display text --
    // no crash, no blank cell -- same graceful degrade a deleted custom
    // connector's own linked field already had.
    await expect(h.fieldCell(page, 1, 'linked')).toContainText('octocat/Hello-World#1');
    const sources = await page.evaluate(() => JSON.parse(localStorage.getItem('git_native_tracker_connected_sources_v1')));
    expect(sources.connectors.find(c => c.id === '__builtin_github')).toBeUndefined();
  });

  test('deleting one of 2 Jira instances leaves the other fully functional, including a field already linked through it', async ({ page }) => {
    await stubTauri(page);
    await h.seedBuiltinConfig(page, 'jira', { rootUrl: 'https://first.atlassian.net', credentialConfigured: true });
    // Idempotent (existence-checked) the same way seedBuiltinConfig's
    // own addInitScript is -- this test reloads later, which re-runs
    // every registered addInitScript again, and a blind push would
    // duplicate this row on that second run.
    await page.addInitScript(() => {
      const raw = localStorage.getItem('git_native_tracker_connected_sources_v1');
      const existing = raw ? JSON.parse(raw) : { connectors: [] };
      if (!existing.connectors.some(c => c.id === 'conn_second_jira')) {
        existing.connectors.push({ id: 'conn_second_jira', key: 'jira2', kind: 'jira', name: 'Jira', builtin: true, rootUrl: 'https://second.atlassian.net', username: '', credentialConfigured: true });
        localStorage.setItem('git_native_tracker_connected_sources_v1', JSON.stringify(existing));
      }
    });
    await h.gotoTracker(page);
    const doc = await h.readActiveMilestoneDoc(page);
    const issue = doc.issues[0];
    h.pushFieldEntry(issue, 'linked', 'SEC-1', { id: 'h-jira2-delete-test', href: 'https://second.atlassian.net/browse/SEC-1', sortKey: 9401 });
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await h.waitForBootSplashGone(page);
    await page.waitForTimeout(300);

    await h.openSettingsSection(page, 'connectedDataSources');
    const jiraRows = page.locator('[data-testid=connected-source-row]', { hasText: 'Jira' });
    await expect(jiraRows).toHaveCount(2);
    await jiraRows.filter({ hasText: 'first.atlassian.net' }).locator('[data-testid=btn-edit-connected-source]').click();
    await page.locator('[data-testid=btn-delete-builtin-source]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();
    await expect(jiraRows).toHaveCount(1);
    await expect(jiraRows).toContainText('second.atlassian.net');
    await page.locator('[data-testid=settings-overlay]').click({ position: { x: 10, y: 10 } });
    await page.waitForTimeout(150);

    // The second instance's own already-linked field is unaffected.
    await expect(h.fieldCell(page, 1, 'linked')).toContainText('SEC-1');
    const sources = await page.evaluate(() => JSON.parse(localStorage.getItem('git_native_tracker_connected_sources_v1')));
    expect(sources.connectors.find(c => c.id === '__builtin_jira')).toBeUndefined();
    expect(sources.connectors.find(c => c.id === 'conn_second_jira')).toBeTruthy();
  });

  test('Cancel discards an in-progress draft without saving anything', async ({ page }) => {
    await stubTauri(page);
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await openBlankConnectorForm(page);
    await page.locator('[data-testid=connector-name-input]').fill('Abandoned');
    await page.locator('[data-testid=btn-cancel-connector-form]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();
    await expect(page.locator('[data-testid=connected-source-row]')).toHaveCount(3);
    await expect(page.locator('[data-testid=connected-source-row]', { hasText: 'Abandoned' })).toHaveCount(0);
  });

  // Live-reported (Tom): connector-form-modal only had max-height:88vh
  // with no base height, so it auto-sized to content -- a long macro-
  // error test result could legitimately make it taller than its own
  // 640px-tall "parent" (settings-modal), which has an explicit
  // height:640px. Confirmed exactly: at a typical 1280x800 window,
  // 88vh=704px > 640px. Now pinned to the same height.
  // The custom-connector editor was briefly a full-screen takeover, then
  // became a bigger (~92vw/88vh) modal with a slide transition per
  // Tom's follow-up feedback (see docs/EDITING.md) -- either way there's
  // no fixed-height "parent" for a long error to overflow (the editor
  // isn't nested inside settings-modal's box at all). This guards that
  // the editor still renders at its intended large size (not still the
  // original ~720px small modal, which would mean the resize silently
  // regressed), and a long error still doesn't push Save off-screen.
  test('the connector editor renders as a big (not small, not edge-to-edge) modal, even with a long multi-line error', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await stubTauri(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    await openBlankConnectorForm(page);
    await page.waitForTimeout(350); // past the slide-in transition
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeVisible();

    const formModalBox = await page.locator('[data-testid=connector-form-modal]').boundingBox();
    expect(formModalBox.width).toBeGreaterThan(1280 * 0.85); // big...
    expect(formModalBox.width).toBeLessThan(1280 * 0.98); // ...but not edge-to-edge

    await page.locator('[data-testid=connector-name-input]').fill('Jira');
    await page.locator('[data-testid=connector-pattern-regex-input]').fill('^https://element-io\\.atlassian\\.net/browse/([A-Z]+-\\d+)$');
    const longError = 'Jira 404 undefined for https://element-io.atlassian.net/browse/SUP-124: {"type":"about:blank","title":"Not Found","status":404,"detail":"No endpoint GET /rest/api/3/issue/https:/element-io.atlassian.net/browse/SUP-124.","instance":"/rest/api/3/issue/https:/element-io.atlassian.net/browse/SUP-124"}';
    await page.locator('[data-testid=connector-macro-textarea]').fill(`async (id, credential) => { throw new Error(${JSON.stringify(longError)}); }`);
    await page.locator('[data-testid=connector-test-id-input]').fill('https://element-io.atlassian.net/browse/SUP-124');
    await page.locator('[data-testid=btn-run-connector-test]').click();
    await page.waitForTimeout(300);

    await expect(page.locator('[data-testid=btn-save-connector]')).toBeVisible();
  });

  // Tom's follow-up feedback on the first (full-screen) version: he
  // wanted a bigger modal instead, with Settings sliding off to the
  // left while the editor slides in from the right to replace it (and
  // reverse on close) -- not an edge-to-edge takeover. Both panels
  // share one dual-state slide idiom already used elsewhere in this
  // codebase (slide-over, rule-builder, project-notes panel): opening
  // mounts off-screen then flips visible a tick later so the transform
  // actually animates; closing flips invisible immediately (starting
  // the CSS transition) then unmounts after it finishes.
  test('opening the editor slides Settings off-screen left while the editor slides in from the right; closing reverses it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await stubTauri(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    const settingsBefore = await page.locator('[data-testid=settings-modal]').boundingBox();

    await openBlankConnectorForm(page);
    await expect.poll(async () => (await page.locator('[data-testid=settings-modal]').boundingBox()).x).toBeLessThan(-100); // slide finished
    await expect.poll(async () => { const b = await page.locator('[data-testid=connector-form-modal]').boundingBox(); return Math.abs(b.x + b.width / 2 - 1280 / 2); }).toBeLessThan(10);
    const settingsDuring = await page.locator('[data-testid=settings-modal]').boundingBox();
    const editorSettled = await page.locator('[data-testid=connector-form-modal]').boundingBox();
    expect(settingsDuring.x).toBeLessThan(-100); // shifted fully off-screen left
    expect(Math.abs(editorSettled.x + editorSettled.width / 2 - 1280 / 2)).toBeLessThan(10); // editor centered

    await page.locator('[data-testid=btn-cancel-connector-form]').click();
    await page.waitForTimeout(350);
    const settingsAfter = await page.locator('[data-testid=settings-modal]').boundingBox();
    expect(Math.abs(settingsAfter.x - settingsBefore.x)).toBeLessThan(5); // back to its original spot
    await expect(page.locator('[data-testid=connector-form-overlay]')).toHaveCount(0);
  });

  test('Escape closes only the connector editor, not the whole Settings modal', async ({ page }) => {
    await stubTauri(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await openBlankConnectorForm(page);
    await expect(page.locator('[data-testid=connector-form-overlay]')).toBeVisible();

    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=connector-form-overlay]')).toHaveCount(0);
    await expect(page.locator('[data-testid=settings-modal]')).toBeVisible();
    await expect(page.locator('[data-testid=btn-add-connected-source]')).toBeVisible();
  });

  test('the back-link discards the draft and returns to the connected-sources list', async ({ page }) => {
    await stubTauri(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await openBlankConnectorForm(page);
    await page.locator('[data-testid=connector-name-input]').fill('Should be discarded');

    await page.locator('[data-testid=btn-back-to-sources]').click();
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=connector-form-overlay]')).toHaveCount(0);
    await expect(page.locator('[data-testid=settings-modal]')).toBeVisible();
    await expect(page.locator('[data-testid=connected-source-row]', { hasText: 'Should be discarded' })).toHaveCount(0);
  });

  // Live-reported (Tom): pasting a full URL into the Test field threw a
  // confusing error -- the field handed the raw typed value straight to
  // the macro, never running the connector's own pattern on it the way
  // a real field-cell paste does. Tom's own call: "we should be testing
  // the input here, not just the lookup."
  test.describe('Test field runs the input through the draft patterns first, like a real paste', () => {
    test('a pasted URL matching a pattern resolves to the captured id before the macro runs', async ({ page }) => {
      await stubTauri(page);
      await h.gotoTracker(page);
      await h.openSettingsSection(page, 'connectedDataSources');
      await openBlankConnectorForm(page);

      await page.locator('[data-testid=connector-name-input]').fill('Jira');
      await page.locator('[data-testid=connector-pattern-regex-input]').fill('^https://element-io\\.atlassian\\.net/browse/([A-Z]+-\\d+)$');
      await page.locator('[data-testid=connector-macro-textarea]').fill('async (id, credential) => ({ title: id, url: "", state: "" })');
      await page.locator('[data-testid=connector-test-id-input]').fill('https://element-io.atlassian.net/browse/SUP-124');
      await page.locator('[data-testid=btn-run-connector-test]').click();
      await page.waitForTimeout(300);

      await expect(page.locator('[data-testid=connector-test-resolved-id]')).toContainText('Pattern matched');
      await expect(page.locator('[data-testid=connector-test-resolved-id]')).toContainText('SUP-124');
      await expect(page.locator('[data-testid=connector-test-output]')).toContainText('"title": "SUP-124"');
    });

    test('a bare id matching no pattern still falls back to the raw typed value, unchanged', async ({ page }) => {
      await stubTauri(page);
      await h.gotoTracker(page);
      await h.openSettingsSection(page, 'connectedDataSources');
      await openBlankConnectorForm(page);

      await page.locator('[data-testid=connector-name-input]').fill('Jira');
      await page.locator('[data-testid=connector-pattern-regex-input]').fill('^https://element-io\\.atlassian\\.net/browse/([A-Z]+-\\d+)$');
      await page.locator('[data-testid=connector-macro-textarea]').fill('async (id, credential) => ({ title: id, url: "", state: "" })');
      await page.locator('[data-testid=connector-test-id-input]').fill('SUP-124');
      await page.locator('[data-testid=btn-run-connector-test]').click();
      await page.waitForTimeout(300);

      await expect(page.locator('[data-testid=connector-test-resolved-id]')).toContainText('No pattern matched');
      await expect(page.locator('[data-testid=connector-test-output]')).toContainText('"title": "SUP-124"');
    });
  });
});

// GitHub token provisioning Commit 2 (tracker 1e557816): confirming what
// a newly-typed GitHub credential can actually see, via one real
// GET /user/repos call through connected_source_fetch -- see
// confirmGithubCredentialRepos, src/wigwag-app.js. Mirrors
// connected-sources.spec.js's own stubTauriInvoke shape, but keyed on
// command name since this flow calls set_credential, get_credential AND
// fetch in sequence (saveBuiltinForm), not just fetch.
async function stubTauriWithGithubRepos(page, { repoFullNames = null, fetchStatus = 200, expirationHeader = null } = {}) {
  await page.addInitScript(({ repoFullNames, fetchStatus, expirationHeader }) => {
    window.__invokeCalls = [];
    window.__TAURI__ = window.__TAURI__ || {};
    window.__TAURI__.core = {
      invoke: (cmd, args) => {
        window.__invokeCalls.push({ cmd, args });
        if (cmd === 'connected_source_set_credential') return Promise.resolve();
        if (cmd === 'connected_source_get_credential') return Promise.resolve('a-real-secret');
        if (cmd === 'connected_source_fetch') {
          const body = fetchStatus === 200 ? JSON.stringify((repoFullNames || []).map(full_name => ({ full_name }))) : JSON.stringify({ message: 'Bad credentials' });
          const headers = expirationHeader ? { 'github-authentication-token-expiration': expirationHeader } : {};
          return Promise.resolve({ status: fetchStatus, headers, body });
        }
        return Promise.resolve(null);
      }
    };
  }, { repoFullNames, fetchStatus, expirationHeader });
}

test.describe('GitHub Alias (internal ticket id for a repo, resolved with this connector\'s own credential)', () => {
  test('the Alias section only shows on the GitHub builtin editor, not Jira/Salesforce', async ({ page }) => {
    await stubTauri(page); // Jira's own edit affordance needs this outside Tauri (disabled otherwise)
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();
    await expect(page.locator('[data-testid=builtin-github-alias-pattern-input]')).toBeVisible();
    await expect(page.locator('[data-testid=builtin-github-alias-repo-input]')).toBeVisible();
    await page.locator('[data-testid=btn-cancel-connector-form]').click();

    await page.locator('[data-testid=connected-source-row]', { hasText: 'Jira' }).locator('[data-testid=btn-edit-connected-source]').click();
    await expect(page.locator('[data-testid=builtin-github-alias-pattern-input]')).toHaveCount(0);
  });

  test('setting an alias pattern + repo round-trips through edit', async ({ page }) => {
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();
    await page.locator('[data-testid=builtin-github-alias-pattern-input]').fill('TICKET-\\d+-(\\d+)');
    await page.locator('[data-testid=builtin-github-alias-repo-input]').fill('acme/internal-tools');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();

    const sources = await page.evaluate(() => JSON.parse(localStorage.getItem('git_native_tracker_connected_sources_v1')));
    const gh = sources.connectors.find(c => c.id === '__builtin_github');
    expect(gh.aliasPattern).toBe('TICKET-\\d+-(\\d+)');
    expect(gh.aliasRepo).toBe('acme/internal-tools');

    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();
    await expect(page.locator('[data-testid=builtin-github-alias-pattern-input]')).toHaveValue('TICKET-\\d+-(\\d+)');
    await expect(page.locator('[data-testid=builtin-github-alias-repo-input]')).toHaveValue('acme/internal-tools');
  });

  test('an alias pattern with no capturing group shows an inline error and blocks Save, without blocking the rest of the form', async ({ page }) => {
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();

    await page.locator('[data-testid=builtin-github-alias-pattern-input]').fill('TICKET-\\d+-\\d+'); // no capturing group
    await page.locator('[data-testid=builtin-github-alias-repo-input]').fill('acme/internal-tools');
    await expect(page.locator('[data-testid=builtin-github-alias-error]')).toBeVisible();
    await expect(page.locator('[data-testid=builtin-github-alias-error]')).toContainText('capturing group');

    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeVisible(); // still open -- blocked

    // An unrelated, valid part of the same form (root URL) stays fully
    // editable -- the bad alias pattern never locks the whole form.
    await page.locator('[data-testid=builtin-root-url-input]').fill('https://api.github.com');
    await expect(page.locator('[data-testid=builtin-root-url-input]')).toHaveValue('https://api.github.com');

    await page.locator('[data-testid=builtin-github-alias-pattern-input]').fill('TICKET-\\d+-(\\d+)');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();
  });

  test('only one of alias pattern/repo filled in shows an inline error and blocks Save', async ({ page }) => {
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();

    await page.locator('[data-testid=builtin-github-alias-pattern-input]').fill('TICKET-\\d+-(\\d+)');
    await expect(page.locator('[data-testid=builtin-github-alias-error]')).toContainText('needed together');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeVisible(); // still open -- blocked
  });

  test('leaving both alias fields blank (the ordinary case) is valid and saves normally', async ({ page }) => {
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');
    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();
    await expect(page.locator('[data-testid=builtin-github-alias-error]')).toHaveCount(0);
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();
  });
});

test.describe('GitHub token provisioning: confirmation fetch on credential save', () => {
  test('saving a new GitHub credential confirms what it can see and shows the repo list on the row', async ({ page }) => {
    await stubTauriWithGithubRepos(page, { repoFullNames: ['acme/app', 'acme/infra'] });
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();
    await page.locator('[data-testid=builtin-credential-input]').fill('a-new-token');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();

    const row = page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' });
    await expect(row.locator('[data-testid=connected-source-confirmed-repos]')).toHaveText('Can see 2 repositories · No expiry');

    const calls = await page.evaluate(() => window.__invokeCalls);
    const fetchCall = calls.find(c => c.cmd === 'connected_source_fetch');
    expect(fetchCall.args.url).toContain('https://api.github.com/user/repos');
    // Live-reported (Tom): the identical token/endpoint 200s via plain
    // curl (which sends its own default User-Agent) but 403s here --
    // GitHub's edge rejects any request with none at all, and this
    // call never set one.
    expect(fetchCall.args.headers['User-Agent']).toBeTruthy();
  });

  // Tracker follow-up: /user/repos?per_page=100 alone silently dropped
  // everything past a token's first 100 repos, with no error or
  // indication at all -- confirmGithubCredentialRepos now walks every
  // page via the real Link response header (parseGithubNextLink,
  // wigwag-core.js) until there's no rel="next" left.
  test('a credential that can see more than one page of repos has every page walked via the Link header, not just the first 100', async ({ page }) => {
    await page.addInitScript(() => {
      window.__invokeCalls = [];
      window.__TAURI__ = window.__TAURI__ || {};
      window.__TAURI__.core = {
        invoke: (cmd, args) => {
          window.__invokeCalls.push({ cmd, args });
          if (cmd === 'connected_source_set_credential') return Promise.resolve();
          if (cmd === 'connected_source_get_credential') return Promise.resolve('a-real-secret');
          if (cmd === 'connected_source_fetch') {
            const onPage2 = args.url.includes('page=2');
            const body = onPage2 ? JSON.stringify([{ full_name: 'acme/second-page-repo' }]) : JSON.stringify([{ full_name: 'acme/app' }]);
            const headers = onPage2 ? {} : { link: '<https://api.github.com/user/repos?per_page=100&page=2>; rel="next", <https://api.github.com/user/repos?per_page=100&page=2>; rel="last"' };
            return Promise.resolve({ status: 200, headers, body });
          }
          return Promise.resolve(null);
        }
      };
    });
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();
    await page.locator('[data-testid=builtin-credential-input]').fill('a-new-token');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();

    const row = page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' });
    await expect(row.locator('[data-testid=connected-source-confirmed-repos]')).toHaveText('Can see 2 repositories · No expiry');

    const calls = await page.evaluate(() => window.__invokeCalls);
    const fetchCalls = calls.filter(c => c.cmd === 'connected_source_fetch');
    expect(fetchCalls.length).toBe(2); // one per page, not just the first
  });

  test('a credential confirmation call that fails (e.g. a bad token) shows a clear note instead of a stale/silent repo list', async ({ page }) => {
    const consoleErrors = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
    await stubTauriWithGithubRepos(page, { fetchStatus: 401 });
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();
    await page.locator('[data-testid=builtin-credential-input]').fill('a-bad-token');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();

    const row = page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' });
    await expect(row.locator('[data-testid=connected-source-confirmed-repos]')).toHaveText('Couldn\'t verify this token\'s access');

    // "Couldn't verify" on its own gives no indication of WHY -- this
    // is the only place that explains it: the real HTTP status and
    // GitHub's own error body, logged rather than swallowed.
    const logged = consoleErrors.find(e => e.includes('repo-list confirmation failed'));
    expect(logged).toBeTruthy();
    expect(logged).toContain('401');
    expect(logged).toContain('Bad credentials');
  });

  // Follow-up to Commit 2 (tracker 1e557816): GitHub's own real
  // GitHub-Authentication-Token-Expiration response header, read off
  // the same confirmation call, not a second request or a guess.
  test('a confirmed credential with a real expiry shows the actual date GitHub reports', async ({ page }) => {
    await stubTauriWithGithubRepos(page, { repoFullNames: ['acme/app'], expirationHeader: '2026-12-31 23:59:59 UTC' });
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();
    await page.locator('[data-testid=builtin-credential-input]').fill('a-new-token');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();

    const row = page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' });
    await expect(row.locator('[data-testid=connected-source-confirmed-repos]')).toHaveText('Can see 1 repository · Expires Dec 31, 2026');
  });

  test('editing a connector WITHOUT typing a new credential never re-confirms (no fetch call at all)', async ({ page }) => {
    await stubTauriWithGithubRepos(page, { repoFullNames: ['acme/app'] });
    await h.seedAllBuiltinConnectors(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    await page.locator('[data-testid=connected-source-row]', { hasText: 'GitHub' }).locator('[data-testid=btn-edit-connected-source]').click();
    await page.locator('[data-testid=builtin-root-url-input]').fill('https://api.github.com'); // a no-op edit, no credential typed
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(page.locator('[data-testid=connector-form-modal]')).toBeHidden();

    await expect(page.locator('[data-testid=connected-source-confirmed-repos]')).toHaveCount(0);
    const calls = await page.evaluate(() => window.__invokeCalls);
    expect(calls.find(c => c.cmd === 'connected_source_fetch')).toBeUndefined();
  });
});
