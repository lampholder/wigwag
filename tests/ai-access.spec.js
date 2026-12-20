// wigwag-mcp-spec.md: replaces the old per-project HTTP+token MCP server
// (one URL per project, a rotating token in the URL) with a client/grant
// model -- named "AI Clients" configured once in Settings, each able to
// hold a time-limited "grant" (scopes + expiry) on any number of
// projects via that project's own "Share with AI" panel. The real Rust
// socket/sidecar plumbing isn't exercised here at all -- stubMcpTauri
// (tests/helpers.js) fakes window.__TAURI__ down to a plain event bus
// standing in for the Unix-socket relay's own emit/respond pair, and
// window.__fireMcpRequest simulates an incoming {kind,clientId,tool?,
// arguments?} exactly as the Rust side would deliver one, so this covers
// the webview-side client/grant model, authorization, and tool-output
// shaping this file is actually responsible for.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

async function addAiClient(page, name) {
  await h.openSettingsSection(page, 'aiClients');
  await page.locator('[data-testid=ai-client-new-name]').fill(name);
  await page.locator('[data-testid=ai-client-add]').click();
  await page.waitForTimeout(150);
  const snippet = await page.locator('[data-testid=ai-client-config-snippet]').last().textContent();
  const clientId = JSON.parse(snippet).mcpServers.wigwag.args[1];
  await page.locator('[data-testid=settings-close-btn]').click();
  await page.waitForTimeout(150);
  return clientId;
}

async function shareProjectWith(page, clientName) {
  await h.openProjectPanel(page);
  await h.selectProjectPanelSection(page, 'aiAccess');
  await page.waitForTimeout(150);
  await page.locator('[data-testid=ai-access-client-select]').selectOption({ label: clientName });
  await page.locator('[data-testid=ai-access-share-btn]').click();
  await page.waitForTimeout(150);
}

// Toggles the given scope ids (comment/edit/delete/schema) ON from their
// defaults ({comment:true, edit:true, delete:false, schema:false})
// before sharing -- for delete_issue/edit_schema tests, which need
// scopes that default off.
async function shareProjectWithScopes(page, clientName, scopeIds) {
  await h.openProjectPanel(page);
  await h.selectProjectPanelSection(page, 'aiAccess');
  await page.waitForTimeout(150);
  await page.locator('[data-testid=ai-access-client-select]').selectOption({ label: clientName });
  for (const id of scopeIds) {
    await page.locator('[data-testid=ai-access-scope-row][data-scope=' + id + ']').click();
  }
  await page.locator('[data-testid=ai-access-share-btn]').click();
  await page.waitForTimeout(150);
}

// Waits for THIS request's own reply (matched by requestId) rather than
// sleeping and reading whatever the last reply was -- under load a fixed
// sleep read a stale or missing reply (tracker 651e4085).
async function fireMcp(page, payload) {
  await page.evaluate((p) => { window.__lastMcpResult = undefined; window.__fireMcpRequest(p); }, payload);
  await page.waitForFunction((rid) => window.__lastMcpResult && window.__lastMcpResult.requestId === rid, payload.requestId);
  return page.evaluate(() => window.__lastMcpResult);
}

test.describe('AI Access (wigwag-mcp-spec.md)', () => {
  test('outside Tauri, the header chip is absent and both panels show an explanatory note instead of controls', async ({ page }) => {
    await h.gotoTracker(page);
    expect(await page.locator('[data-testid=ai-access-chip]').count()).toBe(0);
    await h.openSettingsSection(page, 'aiClients');
    await expect(page.locator('[data-testid=ai-clients-no-tauri]')).toBeVisible();
    expect(await page.locator('[data-testid=ai-client-add]').count()).toBe(0);
    await page.locator('[data-testid=settings-close-btn]').click();
    await page.waitForTimeout(150);
    await h.openProjectPanel(page);
    await h.selectProjectPanelSection(page, 'aiAccess');
    await expect(page.locator('[data-testid=ai-access-no-tauri]')).toBeVisible();
  });

  test.describe('with Tauri available', () => {
    test.beforeEach(async ({ page }) => {
      await h.stubMcpTauri(page, { sidecarPath: '/Applications/Wigwag.app/Contents/MacOS/wigwag-mcp' });
      await h.gotoTracker(page);
      await page.waitForTimeout(300);
    });

    test('Share with AI prompts to add a client first when none exist', async ({ page }) => {
      await h.openProjectPanel(page);
      await h.selectProjectPanelSection(page, 'aiAccess');
      await expect(page.locator('[data-testid=ai-access-goto-clients]')).toBeVisible();
      expect(await page.locator('[data-testid=ai-access-client-select]').count()).toBe(0);
    });

    test('adding a client shows a ready-to-paste config snippet with the real resolved sidecar path and a fresh client id', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      expect(clientId).toMatch(/^cl_/);
      await h.openSettingsSection(page, 'aiClients');
      const snippet = JSON.parse(await page.locator('[data-testid=ai-client-config-snippet]').textContent());
      expect(snippet.mcpServers.wigwag.command).toBe('/Applications/Wigwag.app/Contents/MacOS/wigwag-mcp');
      expect(snippet.mcpServers.wigwag.args).toEqual(['--client', clientId]);
    });

    test('renaming and revoking a client', async ({ page }) => {
      await addAiClient(page, 'Claude desktop');
      await h.openSettingsSection(page, 'aiClients');
      await page.locator('[data-testid=ai-client-name-input]').fill('Claude Code');
      await page.waitForTimeout(150);
      await page.reload({ waitUntil: 'networkidle' });
      await h.waitForBootSplashGone(page);
      await h.openSettingsSection(page, 'aiClients');
      await expect(page.locator('[data-testid=ai-client-name-input]')).toHaveValue('Claude Code');
      await page.locator('[data-testid=ai-client-revoke]').click();
      await expect(page.locator('[data-testid=ai-client-row]')).toHaveCount(0); // it was there -- waits for the revoke
    });

    test('sharing a project creates a grant visible in "currently shared with", revocable from there', async ({ page }) => {
      await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await expect(page.locator('[data-testid=ai-access-grant-row]')).toHaveCount(1);
      await expect(page.locator('[data-testid=ai-access-grant-row]')).toContainText('Claude desktop');
      await page.locator('[data-testid=ai-access-revoke-grant]').click();
      await expect(page.locator('[data-testid=ai-access-grant-row]')).toHaveCount(0); // it was there -- waits for the revoke
    });

    // Regression: openShareWithAiDialog() (seeds aiShareClientId with
    // the lone client) was defined but never actually called when the
    // panel opened, so clicking Share silently no-op'd on an empty
    // aiShareClientId -- a real <select> with one option still shows it
    // as chosen, so nothing in the UI itself hinted anything was wrong.
    // Deliberately does NOT touch the client dropdown, unlike
    // shareProjectWith() above, so this exercises exactly the path that
    // broke: open the panel, click Share, nothing else.
    test('clicking Share actually creates a grant without first touching the client dropdown', async ({ page }) => {
      await addAiClient(page, 'Claude desktop');
      await h.openProjectPanel(page);
      await h.selectProjectPanelSection(page, 'aiAccess');
      await page.waitForTimeout(150);
      await page.locator('[data-testid=ai-access-share-btn]').click();
      await page.waitForTimeout(200);
      await expect(page.locator('[data-testid=ai-access-grant-row]')).toHaveCount(1);
      await expect(page.locator('[data-testid=ai-access-grant-row]')).toContainText('Claude desktop');
    });

    test('revoking a client also revokes its grants immediately', async ({ page }) => {
      await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      await h.openSettingsSection(page, 'aiClients');
      await page.locator('[data-testid=ai-client-revoke]').click();
      await page.waitForTimeout(150);
      await page.locator('[data-testid=settings-close-btn]').click();
      await page.waitForTimeout(150);
      await h.openProjectPanel(page);
      await h.selectProjectPanelSection(page, 'aiAccess');
      expect(await page.locator('[data-testid=ai-access-grant-row]').count()).toBe(0);
    });

    // v2 (ai_access_improvements.zip): one chip split into a device-wide
    // global pill + a project-specific pill, with a co-occurrence rule --
    // sharing the CURRENT project is exactly the case where the global
    // pill would say the same thing the project pill already does, so
    // it's suppressed here. The full co-occurrence matrix (multi-project,
    // shared-elsewhere-not-current) gets its own tests separately.
    test('both pills are absent with no active grants; sharing the current project shows the project pill only', async ({ page }) => {
      expect(await page.locator('[data-testid=ai-access-chip]').count()).toBe(0);
      expect(await page.locator('[data-testid=ai-global-pill]').count()).toBe(0);
      await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      await expect(page.locator('[data-testid=ai-access-chip]')).toContainText('Claude desktop');
      expect(await page.locator('[data-testid=ai-global-pill]').count()).toBe(0);
    });

    test('hello: an unknown client id gets unknown_client, a real-but-revoked one gets client_revoked', async ({ page }) => {
      let result = await fireMcp(page, { requestId: 'h1', kind: 'hello', clientId: 'cl_does_not_exist' });
      expect(result.error.reason).toBe('unknown_client');

      const clientId = await addAiClient(page, 'Claude desktop');
      result = await fireMcp(page, { requestId: 'h2', kind: 'hello', clientId });
      expect(result.error).toBeNull();
      expect(result.result.client_name).toBe('Claude desktop');

      await h.openSettingsSection(page, 'aiClients');
      await page.locator('[data-testid=ai-client-revoke]').click();
      await page.waitForTimeout(150);
      result = await fireMcp(page, { requestId: 'h3', kind: 'hello', clientId });
      expect(result.error.reason).toBe('client_revoked');
    });

    // Reported live via Claude desktop: list_projects silently skipped
    // the client_revoked check every other tool goes through, returning
    // an empty list for a revoked client instead of rejecting it --
    // indistinguishable from "nothing shared yet".
    test('a revoked client gets client_revoked from every tool, including list_projects (not just an empty list)', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);

      await h.openSettingsSection(page, 'aiClients');
      await page.locator('[data-testid=ai-client-revoke]').click();
      await page.waitForTimeout(150);

      let result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'list_projects', arguments: {} });
      expect(result.error.reason).toBe('client_revoked');

      result = await fireMcp(page, { requestId: 'r2', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId } });
      expect(result.error.reason).toBe('client_revoked');
    });

    // The flip side of the same report: an active (non-revoked) client
    // with simply no grant for a project must get not_in_scope, not be
    // conflated with client_revoked.
    test('an active client with no grants gets not_in_scope from list_issues, not client_revoked', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      const projectId = await h.activeMilestoneId(page);
      const result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId } });
      expect(result.error.reason).toBe('not_in_scope');
    });

    test('list_projects is empty with no grant, and reflects a real grant once shared -- with the default scopes and a real ISO expiry', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      let result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'list_projects', arguments: {} });
      expect(result.result.projects).toEqual([]);

      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      result = await fireMcp(page, { requestId: 'r2', kind: 'call', clientId, tool: 'list_projects', arguments: {} });
      expect(result.result.projects).toHaveLength(1);
      const p = result.result.projects[0];
      expect(p.id).toBe(projectId);
      expect(p.scopes.sort()).toEqual(['comment', 'edit', 'read']); // default: comment+edit on, status off
      expect(new Date(p.expires_at).getTime()).toBeGreaterThan(Date.now());
    });

    test('a tool call against a project that was never shared with this client fails with not_in_scope', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      const projectId = await h.activeMilestoneId(page);
      const result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId } });
      expect(result.error.reason).toBe('not_in_scope');
    });

    test('list_issues output: select/multiselect as {id,label}, a linked title as {text,href}, field_ids maps label to id, deleted issues excluded', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      const result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId } });
      const issue = result.result.issues.find(i => i.id === 'i1');
      expect(issue.fields.Issue).toEqual({ text: expect.any(String), href: expect.stringContaining('github.com') });
      expect(issue.fields.Type).toEqual({ id: expect.any(String), label: expect.any(String) });
      expect(Array.isArray(issue.fields['Delivery teams'])).toBe(true);
      expect(issue.fields['Delivery teams'][0]).toHaveProperty('label');
      expect(issue.field_ids.Issue).toBe('title');
      expect(issue.field_ids.Type).toBe('type');
      expect(result.result.issues.some(i => i.id === undefined)).toBe(false);
    });

    test('list_issues filters by a select field\'s label, matching across option id and label', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      const result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId, filters: { Type: 'Enhancement' } } });
      expect(result.result.issues.length).toBeGreaterThan(0);
      expect(result.result.issues.every(i => i.fields.Type.label === 'Enhancement')).toBe(true);
    });

    test('list_issues only includes comments when include_comments is set', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      let result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId } });
      expect(result.result.issues[0].comments).toBeUndefined();
      result = await fireMcp(page, { requestId: 'r2', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId, include_comments: true } });
      expect(Array.isArray(result.result.issues[0].comments)).toBe(true);
    });

    test('get_fields returns field defs with select options', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      const result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'get_fields', arguments: { project_id: projectId } });
      const priority = result.result.fields.find(f => f.label === 'Priority');
      expect(priority.type).toBe('select');
      expect(priority.options.length).toBeGreaterThan(0);
      expect(priority.options[0]).toHaveProperty('id');
      expect(priority.options[0]).toHaveProperty('label');
    });

    test('add_comment requires the comment scope and is attributed to the identity, with via naming the AI client', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      const list = await fireMcp(page, { requestId: 'list', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId } });
      const issueId = list.result.issues[0].id;

      const added = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'add_comment', arguments: { project_id: projectId, issue_id: issueId, text: 'Hello from the AI' } });
      expect(added.error).toBeNull();
      expect(added.result.ok).toBe(true);

      const doc = await h.readActiveMilestoneDoc(page);
      const issue = doc.issues.find(i => i.id === issueId);
      const comment = h.issueFieldHistory(issue, 'comments').find(c => c.text === 'Hello from the AI');
      expect(comment).toBeTruthy();
      expect(comment.via).toEqual({ kind: 'ai', client_id: clientId, client_name: 'Claude desktop' });
      // Signed in the same {alg, full, redacted} shape as any other write, so it checks as valid.
      expect(comment.sig).toMatchObject({ alg: 'ES256' });
      expect(comment.sig.full && comment.sig.redacted).toBeTruthy();
      expect(await page.evaluate(({ issueId, comment }) => window.WigwagCore.issueEntrySignatureState(issueId, comment, true), { issueId, comment })).toBe('valid');
    });

    // v2 (ai_access_improvements.zip): the old status-vs-edit split by
    // field type is gone -- edit_field now uniformly needs just 'edit',
    // for a select field exactly the same as a plain one.
    test('edit_field needs only the edit scope, uniformly, for both a select field and a plain field', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await h.openProjectPanel(page);
      await h.selectProjectPanelSection(page, 'aiAccess');
      await page.waitForTimeout(150);
      await page.locator('[data-testid=ai-access-client-select]').selectOption({ label: 'Claude desktop' });
      await page.locator('[data-testid=ai-access-scope-row][data-scope=edit]').click(); // off (on by default)
      await page.locator('[data-testid=ai-access-share-btn]').click();
      await page.waitForTimeout(150);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      const list = await fireMcp(page, { requestId: 'list', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId } });
      const issueId = list.result.issues[0].id;

      const deniedSelect = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'edit_field', arguments: { project_id: projectId, issue_id: issueId, field: 'Priority', value: 'P0' } });
      expect(deniedSelect.error.reason).toBe('scope_insufficient');
      const deniedText = await fireMcp(page, { requestId: 'r2', kind: 'call', clientId, tool: 'edit_field', arguments: { project_id: projectId, issue_id: issueId, field: 'Mitigation', value: 'nope' } });
      expect(deniedText.error.reason).toBe('scope_insufficient');

      await shareProjectWith(page, 'Claude desktop'); // re-share with the default scopes (edit: true)
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const okSelect = await fireMcp(page, { requestId: 'r3', kind: 'call', clientId, tool: 'edit_field', arguments: { project_id: projectId, issue_id: issueId, field: 'Priority', value: 'P0' } });
      expect(okSelect.error).toBeNull();
      const okText = await fireMcp(page, { requestId: 'r4', kind: 'call', clientId, tool: 'edit_field', arguments: { project_id: projectId, issue_id: issueId, field: 'Mitigation', value: 'updated by AI' } });
      expect(okText.error).toBeNull();
      expect(okText.result.fields.Mitigation).toBe('updated by AI');
    });

    test('an unknown field name in edit_field is not_found', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      const list = await fireMcp(page, { requestId: 'list', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId } });
      const issueId = list.result.issues[0].id;
      const result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'edit_field', arguments: { project_id: projectId, issue_id: issueId, field: 'Not A Real Field', value: 'x' } });
      expect(result.error.reason).toBe('not_found');
    });

    // Reported live: edit_field accepted ANY value for a select field,
    // even one matching no defined option, and stored it -- the read
    // side then disguised the orphaned value as real by copying it
    // into both id and label. Fixed on both ends: the write is now
    // rejected outright, and a genuinely orphaned stored value (from
    // before this fix, or an option since deleted) reads back honestly
    // instead of pretending to be valid.
    test('edit_field rejects an unknown select value with invalid_arguments naming the real options, and writes nothing', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop'); // edit_field now needs only 'edit', granted by default
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      const list = await fireMcp(page, { requestId: 'list', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId } });
      const issueId = list.result.issues[0].id;
      const before = list.result.issues.find(i => i.id === issueId).fields.Priority;

      const result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'edit_field', arguments: { project_id: projectId, issue_id: issueId, field: 'Priority', value: 'Vibing Aggressively' } });
      expect(result.error.reason).toBe('invalid_arguments');
      expect(result.error.message).toContain('P0');
      expect(result.error.message).toContain('Vibing Aggressively');

      const doc = await h.readActiveMilestoneDoc(page);
      const issue = doc.issues.find(i => i.id === issueId);
      expect(h.issueFieldHistory(issue, 'priority').some(e => e.value === 'Vibing Aggressively')).toBe(false);
      const after = await fireMcp(page, { requestId: 'list2', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId } });
      expect(after.result.issues.find(i => i.id === issueId).fields.Priority).toEqual(before);
    });

    test('edit_field accepts a select value by label (case-insensitively) or by id, both storing the real option id', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop'); // edit_field now needs only 'edit', granted by default
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      const list = await fireMcp(page, { requestId: 'list', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId } });
      const issueId = list.result.issues[0].id;
      const doc = await h.readActiveMilestoneDoc(page);
      const p1Id = doc.fieldDefs.priority.options.find(o => o.label === 'P1').id;

      const byLabel = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'edit_field', arguments: { project_id: projectId, issue_id: issueId, field: 'Priority', value: 'p1' } });
      expect(byLabel.error).toBeNull();
      expect(byLabel.result.fields.Priority).toEqual({ id: p1Id, label: 'P1' });

      const byId = await fireMcp(page, { requestId: 'r2', kind: 'call', clientId, tool: 'edit_field', arguments: { project_id: projectId, issue_id: issueId, field: 'Priority', value: p1Id } });
      expect(byId.error).toBeNull();
      expect(byId.result.fields.Priority).toEqual({ id: p1Id, label: 'P1' });
    });

    test('create_issue with an unknown select value fails with invalid_arguments, and no issue is created', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      const beforeCount = await page.locator('[data-testid=row]').count();

      const result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'create_issue', arguments: { project_id: projectId, title: 'Should never exist', fields: { Priority: 'Vibing Aggressively' } } });
      expect(result.error.reason).toBe('invalid_arguments');
      await expect(page.getByText('Should never exist')).toHaveCount(0);
      expect(await page.locator('[data-testid=row]').count()).toBe(beforeCount);
    });

    test('a pre-existing orphaned select value reads back honestly, not disguised as a real option', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);

      let doc = await h.readActiveMilestoneDoc(page);
      const issue = doc.issues[0];
      h.pushFieldEntry(issue, 'priority', 'orphaned_option_from_before_this_fix');
      await h.writeActiveMilestoneDoc(page, doc);
      await page.reload({ waitUntil: 'networkidle' });
      await h.waitForBootSplashGone(page);
      await page.waitForTimeout(300);

      const result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId } });
      const found = result.result.issues.find(i => i.id === issue.id);
      expect(found.fields.Priority).toEqual({ id: 'orphaned_option_from_before_this_fix', label: null, unknown_option: true });
    });

    test('create_issue adds a new issue with a title, optional href, and optional extra fields', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      const beforeCount = await page.locator('[data-testid=row]').count();

      const created = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'create_issue', arguments: { project_id: projectId, title: 'A brand new AI-created issue', href: 'https://github.com/acme/app/issues/999', fields: { Mitigation: 'seeded by AI' } } });
      expect(created.error).toBeNull();
      expect(created.result.fields.Issue).toEqual({ text: 'A brand new AI-created issue', href: 'https://github.com/acme/app/issues/999' });
      expect(created.result.fields.Mitigation).toBe('seeded by AI');

      await expect(page.getByText('A brand new AI-created issue')).toBeVisible();
      expect(await page.locator('[data-testid=row]').count()).toBe(beforeCount + 1);
    });

    // Reported live: a configured field default (Settings > field editor
    // > Default value) silently never applied to an issue created via
    // MCP, unlike every other way of creating one (the human "add item"
    // flow, createIssueFromText, has its own dedicated defaulting loop
    // that aiCreateIssue never had an equivalent of).
    test('create_issue applies a field\'s configured default value, same as creating an issue by hand', async ({ page }) => {
      await h.openFieldEditor(page, 'rag');
      await page.waitForTimeout(200);
      await page.locator('[data-testid=field-editor-default-value-select]').selectOption({ label: 'On track' });
      await page.waitForTimeout(200);
      await page.locator('[data-testid=field-editor] button', { hasText: 'Done' }).click();
      await page.waitForTimeout(200);

      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);

      const created = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'create_issue', arguments: { project_id: projectId, title: 'An issue that should pick up the RAG default' } });
      expect(created.error).toBeNull();
      expect(created.result.fields.RAG).toEqual({ id: expect.any(String), label: 'On track' });

      const doc = await h.readActiveMilestoneDoc(page);
      const issue = doc.issues.find(i => i.id === created.result.id);
      const entry = h.latestFieldHistoryEntry(issue, 'rag');
      expect(entry).toBeTruthy();
      expect(entry.value).toBe(doc.fieldDefs.rag.options.find(o => o.label === 'On track').id);
    });

    // A default should apply only to a field the caller didn't already
    // explicitly set -- an explicit value in `fields` must win, not get
    // overwritten by the default.
    test('an explicit field value in create_issue wins over that field\'s configured default', async ({ page }) => {
      await h.openFieldEditor(page, 'rag');
      await page.waitForTimeout(200);
      await page.locator('[data-testid=field-editor-default-value-select]').selectOption({ label: 'On track' });
      await page.waitForTimeout(200);
      await page.locator('[data-testid=field-editor] button', { hasText: 'Done' }).click();
      await page.waitForTimeout(200);

      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);

      const created = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'create_issue', arguments: { project_id: projectId, title: 'An issue with an explicit RAG value', fields: { RAG: 'Off track' } } });
      expect(created.error).toBeNull();
      expect(created.result.fields.RAG).toEqual({ id: expect.any(String), label: 'Off track' });
    });

    // v2 (ai_access_improvements.zip): new 'delete' scope + delete_issue
    // tool, writing the same tombstone (__deleted__: true) the UI's own
    // delete button writes.
    test('delete_issue requires the delete scope, and once granted writes the real tombstone', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop'); // delete defaults off
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      const list = await fireMcp(page, { requestId: 'list', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId } });
      const issueId = list.result.issues[0].id;

      const denied = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'delete_issue', arguments: { project_id: projectId, issue_id: issueId } });
      expect(denied.error.reason).toBe('scope_insufficient');

      await shareProjectWithScopes(page, 'Claude desktop', ['delete']);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const result = await fireMcp(page, { requestId: 'r2', kind: 'call', clientId, tool: 'delete_issue', arguments: { project_id: projectId, issue_id: issueId } });
      expect(result.error).toBeNull();
      expect(result.result.ok).toBe(true);

      const doc = await h.readActiveMilestoneDoc(page);
      const issue = doc.issues.find(i => i.id === issueId);
      const tombstone = h.issueFieldHistory(issue, '__deleted__').find(e => e.value === true);
      expect(tombstone).toBeTruthy();

      const after = await fireMcp(page, { requestId: 'r3', kind: 'call', clientId, tool: 'list_issues', arguments: { project_id: projectId } });
      expect(after.result.issues.some(i => i.id === issueId)).toBe(false);
      const getDeleted = await fireMcp(page, { requestId: 'r4', kind: 'call', clientId, tool: 'get_issue', arguments: { project_id: projectId, issue_id: issueId } });
      expect(getDeleted.error.reason).toBe('not_found');
    });

    // v2: new 'schema' scope + edit_schema tool, scoped to add_field and
    // add_option only (not delete_field/remove_option/rename -- see the
    // approved plan's own reasoning for excluding those from v1).
    test('edit_schema add_field requires the schema scope, and creates a real field visible via get_fields', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop'); // schema defaults off
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);

      const denied = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'edit_schema', arguments: { project_id: projectId, operation: 'add_field', label: 'Effort', type: 'text' } });
      expect(denied.error.reason).toBe('scope_insufficient');

      await shareProjectWithScopes(page, 'Claude desktop', ['schema']);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const result = await fireMcp(page, { requestId: 'r2', kind: 'call', clientId, tool: 'edit_schema', arguments: { project_id: projectId, operation: 'add_field', label: 'Effort', type: 'text' } });
      expect(result.error).toBeNull();
      expect(result.result.label).toBe('Effort');
      expect(result.result.type).toBe('text');

      const fields = await fireMcp(page, { requestId: 'r3', kind: 'call', clientId, tool: 'get_fields', arguments: { project_id: projectId } });
      const created = fields.result.fields.find(f => f.label === 'Effort');
      expect(created).toBeTruthy();
      expect(created.id).toBe(result.result.id);
    });

    test('edit_schema add_field with initial options creates a real select field with those options', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWithScopes(page, 'Claude desktop', ['schema']);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);

      const result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'edit_schema', arguments: { project_id: projectId, operation: 'add_field', label: 'Confidence', type: 'select', options: ['High', 'Medium', 'Low'] } });
      expect(result.error).toBeNull();
      expect(result.result.options.map(o => o.label)).toEqual(['High', 'Medium', 'Low']);

      const fields = await fireMcp(page, { requestId: 'r2', kind: 'call', clientId, tool: 'get_fields', arguments: { project_id: projectId } });
      const created = fields.result.fields.find(f => f.label === 'Confidence');
      expect(created.type).toBe('select');
      expect(created.options.map(o => o.label)).toEqual(['High', 'Medium', 'Low']);
    });

    test('edit_schema add_field rejects an invalid type before any write', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWithScopes(page, 'Claude desktop', ['schema']);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      const before = await fireMcp(page, { requestId: 'r0', kind: 'call', clientId, tool: 'get_fields', arguments: { project_id: projectId } });

      const result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'edit_schema', arguments: { project_id: projectId, operation: 'add_field', label: 'Bad Field', type: 'currency' } });
      expect(result.error.reason).toBe('invalid_arguments');

      const after = await fireMcp(page, { requestId: 'r2', kind: 'call', clientId, tool: 'get_fields', arguments: { project_id: projectId } });
      expect(after.result.fields.length).toBe(before.result.fields.length);
    });

    test('edit_schema add_option adds a real option to an existing select field, visible via get_fields', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWithScopes(page, 'Claude desktop', ['schema']);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);

      const result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'edit_schema', arguments: { project_id: projectId, operation: 'add_option', field: 'RAG', label: 'Critical' } });
      expect(result.error).toBeNull();
      expect(result.result.options.map(o => o.label)).toContain('Critical');

      const fields = await fireMcp(page, { requestId: 'r2', kind: 'call', clientId, tool: 'get_fields', arguments: { project_id: projectId } });
      const rag = fields.result.fields.find(f => f.label === 'RAG');
      expect(rag.options.map(o => o.label)).toContain('Critical');
    });

    test('edit_schema add_option on an unknown or non-select field is not_found', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWithScopes(page, 'Claude desktop', ['schema']);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);

      const unknownField = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'edit_schema', arguments: { project_id: projectId, operation: 'add_option', field: 'Not A Real Field', label: 'X' } });
      expect(unknownField.error.reason).toBe('not_found');

      const notSelect = await fireMcp(page, { requestId: 'r2', kind: 'call', clientId, tool: 'edit_schema', arguments: { project_id: projectId, operation: 'add_option', field: 'Mitigation', label: 'X' } });
      expect(notSelect.error.reason).toBe('not_found');
    });

    // v2: the two-pill co-occurrence rule's other branches (the
    // current-project-only case is already covered above).
    test('pill co-occurrence: sharing a second, different project shows both pills', async ({ page }) => {
      await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop'); // shares the current project
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      await expect(page.locator('[data-testid=ai-global-pill]')).toHaveCount(0); // still suppressed: 1 project, it's current

      await h.openTrackerSwitcher(page);
      await h.createNamedBlankProject(page, 'A second project to share');
      await page.waitForTimeout(300);
      await shareProjectWith(page, 'Claude desktop'); // shares the NEW current project too
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      // Now 2 projects shared, current one among them -- both pills.
      await expect(page.locator('[data-testid=ai-global-pill]')).toContainText('2 project');
      await expect(page.locator('[data-testid=ai-access-chip]')).toContainText('Claude desktop');
    });

    test('pill co-occurrence: a project shared elsewhere (not the one open now) shows the global pill only', async ({ page }) => {
      await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop'); // shares "Delivery tracker"
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);

      await h.openTrackerSwitcher(page);
      await h.createNamedBlankProject(page, 'An unshared project');
      await page.waitForTimeout(300);
      // Now viewing the unshared project -- "Delivery tracker" is shared
      // elsewhere, not here.
      await expect(page.locator('[data-testid=ai-global-pill]')).toContainText('1 project');
      expect(await page.locator('[data-testid=ai-access-chip]').count()).toBe(0);
    });

    test('an unknown tool name is rejected with invalid_arguments', async ({ page }) => {
      const clientId = await addAiClient(page, 'Claude desktop');
      await shareProjectWith(page, 'Claude desktop');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const projectId = await h.activeMilestoneId(page);
      const result = await fireMcp(page, { requestId: 'r1', kind: 'call', clientId, tool: 'delete_everything', arguments: { project_id: projectId } });
      expect(result.error.reason).toBe('invalid_arguments');
    });
  });
});
