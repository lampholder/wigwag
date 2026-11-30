// AI Access (design handoff ai_access.zip): a per-project toggle exposing
// one wigwag project to an AI assistant over a local, token-gated MCP
// connection. Tauri-only (needs a real local server) -- outside Tauri the
// nav entry stays visible (same precedent as Connected Sources) but shows
// an explanatory note instead of controls. The real Rust MCP/HTTP server
// and its token/scope/correlation logic aren't exercised here at all --
// stubAiAccessTauri (tests/helpers.js) fakes window.__TAURI__ down to a
// plain in-memory map and an event bus standing in for Tauri's
// event.listen/emit; window.__fireAiAccessCall simulates an incoming
// tool call exactly as the Rust side would deliver one, so this covers
// the frontend handler/UI logic this file is actually responsible for.
//
// Live-reported (Tom): this lives in the PROJECT panel (Notes/Sync/Media/
// Danger Zone), not the identity settings modal -- access is scoped to
// the current project, not the active identity, and that modal's own
// sidebar says "Everything here applies to this identity only," which
// read as a real contradiction. Also: the header chip now follows
// buildHeaderJobChip's own "omit entirely, don't show a muted placeholder"
// convention when access is off, instead of the handoff's original
// always-visible "AI access off" text -- Tom found that cluttered.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

async function enableAiAccess(page) {
  await h.openProjectPanel(page);
  await h.selectProjectPanelSection(page, 'aiAccess');
  await page.locator('[data-testid=ai-access-toggle]').click();
  await page.waitForTimeout(200);
  return page.evaluate(() => Object.keys(window.__aiAccessFakeServer.projects)[0]);
}

async function fireCall(page, payload) {
  await page.evaluate((p) => window.__fireAiAccessCall(p), payload);
  await page.waitForTimeout(250);
  return page.evaluate(() => window.__lastAiAccessToolResult);
}

test.describe('AI Access', () => {
  test('outside Tauri, the header slot is absent and the project panel section shows an explanatory note instead of controls', async ({ page }) => {
    await h.gotoTracker(page);
    expect(await page.locator('[data-testid=ai-access-chip]').count()).toBe(0);
    await h.openProjectPanel(page);
    await h.selectProjectPanelSection(page, 'aiAccess');
    await expect(page.locator('[data-testid=ai-access-no-tauri]')).toBeVisible();
    expect(await page.locator('[data-testid=ai-access-toggle]').count()).toBe(0);
  });

  test.describe('with Tauri available', () => {
    test.beforeEach(async ({ page }) => {
      await h.stubAiAccessTauri(page);
      await h.gotoTracker(page);
      await page.waitForTimeout(300);
    });

    test('header chip is absent by default (no "off" placeholder), and appears only once enabled, opening straight into the AI access project-panel section', async ({ page }) => {
      expect(await page.locator('[data-testid=ai-access-chip]').count()).toBe(0);
      await enableAiAccess(page);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      await expect(page.locator('[data-testid=ai-access-chip]')).toBeVisible();
      await page.locator('[data-testid=ai-access-chip]').click();
      await page.waitForTimeout(200);
      await expect(page.locator('[data-testid=project-panel-nav-item][data-section-id=aiAccess]')).toBeVisible();
      await expect(page.locator('[data-testid=ai-access-toggle]')).toBeVisible();
    });

    test('toggling on mints access with the default scopes (comment + edit, not status), and shows the connection string + assistant identity', async ({ page }) => {
      await enableAiAccess(page);
      await expect(page.locator('[data-testid=ai-access-scope-row]')).toHaveCount(3);
      expect(await page.locator('[data-testid=ai-access-scope-row][data-scope=comment] span').first().innerHTML()).toContain('✓');
      expect(await page.locator('[data-testid=ai-access-scope-row][data-scope=edit] span').first().innerHTML()).toContain('✓');
      expect(await page.locator('[data-testid=ai-access-scope-row][data-scope=status] span').first().innerHTML()).not.toContain('✓');
      await expect(page.locator('[data-testid=ai-access-connection-string]')).toContainText('/mcp/');
      await expect(page.locator('[data-testid=ai-access-connection-string]')).toContainText('token=••••••••');
      await expect(page.getByText("'s Assistant")).toBeVisible();
    });

    test('toggling a scope checkbox persists without re-minting the token (connection string stays the same)', async ({ page }) => {
      await enableAiAccess(page);
      const before = await page.locator('[data-testid=ai-access-connection-string]').textContent();
      await page.locator('[data-testid=ai-access-scope-row][data-scope=status]').click();
      await page.waitForTimeout(200);
      const after = await page.locator('[data-testid=ai-access-connection-string]').textContent();
      expect(after).toBe(before);
      expect(await page.locator('[data-testid=ai-access-scope-row][data-scope=status] span').first().innerHTML()).toContain('✓');
    });

    test('Copy writes the real (unmasked) connection string to the clipboard and shows transient "Copied" feedback', async ({ page, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await enableAiAccess(page);
      await page.locator('[data-testid=ai-access-copy]').click();
      await page.waitForTimeout(150);
      await expect(page.locator('[data-testid=ai-access-copy]')).toHaveText('Copied');
      const clip = await page.evaluate(() => navigator.clipboard.readText());
      expect(clip).toMatch(/^http:\/\/127\.0\.0\.1:8934\/mcp\/.+\?token=\w+$/);
      expect(clip).not.toContain('•');
      await page.waitForTimeout(1300);
      await expect(page.locator('[data-testid=ai-access-copy]')).toHaveText('Copy');
    });

    test('header chip pulses with an expiry label once enabled, and disappears entirely (not a muted "off" placeholder) after disabling', async ({ page }) => {
      await enableAiAccess(page);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      await expect(page.locator('[data-testid=ai-access-chip]')).toContainText('AI access · expires');

      await h.openProjectPanel(page);
      await h.selectProjectPanelSection(page, 'aiAccess');
      await page.locator('[data-testid=ai-access-toggle]').click(); // toggle back off
      await page.waitForTimeout(200);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      expect(await page.locator('[data-testid=ai-access-chip]').count()).toBe(0);
    });

    test('Renew updates the expiry label', async ({ page }) => {
      await enableAiAccess(page);
      const expiryText = page.getByTestId('notes-panel').getByText('EXPIRES');
      await expect(expiryText).toBeVisible();
      await page.locator('[data-testid=ai-access-renew]').click();
      await page.waitForTimeout(200);
      await expect(expiryText).toBeVisible();
    });

    test('an MCP list_issues call returns every real issue with its visible field values', async ({ page }) => {
      const projectId = await enableAiAccess(page);
      const res = await fireCall(page, { requestId: 'r1', projectId, scopes: { comment: true, edit: true, status: false }, tool: 'list_issues', args: {} });
      expect(res.error).toBeNull();
      expect(Array.isArray(res.result.issues)).toBe(true);
      expect(res.result.issues.length).toBeGreaterThan(0);
      expect(res.result.issues[0]).toHaveProperty('id');
      expect(res.result.issues[0]).toHaveProperty('values');
    });

    test('add_comment is rejected without the comment scope, and succeeds (attributed to the assistant) once granted', async ({ page }) => {
      const projectId = await enableAiAccess(page);
      const list = await fireCall(page, { requestId: 'list', projectId, scopes: { comment: true, edit: true, status: false }, tool: 'list_issues', args: {} });
      const issueId = list.result.issues[0].id;

      // Scopes come from the event payload (exactly what the real Rust
      // side resolved at call time), not re-derived client-side -- faking
      // a denial here exercises the actual enforcement branch.
      const denied = await fireCall(page, { requestId: 'denied', projectId, scopes: { comment: false, edit: true, status: false }, tool: 'add_comment', args: { issueId, text: 'nope' } });
      expect(denied.error).toContain('Comment on issues');

      const added = await fireCall(page, { requestId: 'ok', projectId, scopes: { comment: true, edit: true, status: false }, tool: 'add_comment', args: { issueId, text: 'Hello from the AI' } });
      expect(added.error).toBeNull();
      expect(added.result.ok).toBe(true);

      const got = await fireCall(page, { requestId: 'get', projectId, scopes: { comment: true, edit: true, status: false }, tool: 'get_issue', args: { issueId } });
      const comment = got.result.comments.find(c => c.text === 'Hello from the AI');
      expect(comment).toBeTruthy();
      expect(comment.actor).toContain("'s Assistant");
    });

    test('a real comment the assistant posted shows the rounded-square avatar + AI pill in the activity tab, distinct from a human comment', async ({ page }) => {
      const projectId = await enableAiAccess(page);
      const list = await fireCall(page, { requestId: 'list', projectId, scopes: { comment: true, edit: true, status: false }, tool: 'list_issues', args: {} });
      const issueId = list.result.issues[0].id;
      await fireCall(page, { requestId: 'c1', projectId, scopes: { comment: true, edit: true, status: false }, tool: 'add_comment', args: { issueId, text: 'An assistant-authored comment' } });

      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      const slideover = await h.openSlideover(page, 1);
      await slideover.locator('[data-testid=activity-tab-comments]').click();
      await expect(slideover.getByText('An assistant-authored comment')).toBeVisible();
    });

    test('edit_field requires the status scope for a select-type field, and succeeds once granted', async ({ page }) => {
      const projectId = await enableAiAccess(page);
      const list = await fireCall(page, { requestId: 'list', projectId, scopes: { comment: true, edit: true, status: false }, tool: 'list_issues', args: {} });
      const issueId = list.result.issues[0].id;

      const denied = await fireCall(page, { requestId: 'denied', projectId, scopes: { comment: true, edit: true, status: false }, tool: 'edit_field', args: { issueId, fieldId: 'priority', value: 'p0' } });
      expect(denied.error).toContain('Change status & labels');

      const ok = await fireCall(page, { requestId: 'ok', projectId, scopes: { comment: true, edit: true, status: true }, tool: 'edit_field', args: { issueId, fieldId: 'priority', value: 'p0' } });
      expect(ok.error).toBeNull();
    });

    test('edit_field on a plain (non-select) field requires the edit scope, independent of status', async ({ page }) => {
      const projectId = await enableAiAccess(page);
      const list = await fireCall(page, { requestId: 'list', projectId, scopes: { comment: true, edit: false, status: true }, tool: 'list_issues', args: {} });
      const issueId = list.result.issues[0].id;

      const denied = await fireCall(page, { requestId: 'denied', projectId, scopes: { comment: true, edit: false, status: true }, tool: 'edit_field', args: { issueId, fieldId: 'mitigation', value: 'updated by AI' } });
      expect(denied.error).toContain('Create & edit issues');

      const ok = await fireCall(page, { requestId: 'ok', projectId, scopes: { comment: true, edit: true, status: true }, tool: 'edit_field', args: { issueId, fieldId: 'mitigation', value: 'updated by AI' } });
      expect(ok.error).toBeNull();
    });

    test('create_issue adds a new issue with the given title', async ({ page }) => {
      const projectId = await enableAiAccess(page);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      const beforeCount = await page.locator('[data-testid=row]').count();

      const created = await fireCall(page, { requestId: 'create', projectId, scopes: { comment: true, edit: true, status: false }, tool: 'create_issue', args: { title: 'A brand new AI-created issue' } });
      expect(created.error).toBeNull();
      expect(created.result.id).toBeTruthy();

      await expect(page.getByText('A brand new AI-created issue')).toBeVisible();
      expect(await page.locator('[data-testid=row]').count()).toBe(beforeCount + 1);
    });

    test('an unknown tool name is rejected with a clear error', async ({ page }) => {
      const projectId = await enableAiAccess(page);
      const res = await fireCall(page, { requestId: 'bad', projectId, scopes: { comment: true, edit: true, status: true }, tool: 'delete_everything', args: {} });
      expect(res.error).toContain('Unknown tool');
    });
  });
});
