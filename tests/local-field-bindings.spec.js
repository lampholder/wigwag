// Spec: bound-field rules (linkedSourceId/rule/ruleRows/ruleFallback) are
// local-only, per-device configuration -- never part of the portable
// fieldDefs shape that travels in projectHistory, JSONL export, paste-
// merge, or Matrix room sync. Rationale (live conversation, project
// owner): a rule like `source.jira ? source.jira.status : 'Todo'` is only
// meaningful on a device with that person's own Jira/Salesforce/GitHub-
// proxy bridge configured -- two different people (or a customer) binding
// the same shared field to their own different systems must not clobber
// each other. The bound field's *computed value* still logs an ordinary
// `origin: 'derived'` history entry exactly as before -- only the rule
// itself stops travelling. See wigwag-core.js's effectiveFieldDefs() and
// its own comment, and docs/FORMAT.md's "bound field" section.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const h = require('./helpers');

async function openRowsFor(page, colId, sourceLabel) {
  await h.openFieldEditor(page, colId);
  await page.locator('[data-testid=field-editor-open-rules]').click();
  await page.waitForTimeout(400);
  await page.locator('[data-testid=rule-builder-source-select]').selectOption({ label: sourceLabel });
  await page.waitForTimeout(300);
}

async function addSingleCriterionRow(page, { subject, op, operand }, thenLabel) {
  await page.locator('[data-testid=rule-add-row]').click();
  await page.waitForTimeout(200);
  const row = page.locator('[data-testid=rule-criterion]').first();
  await row.locator('[data-testid=rule-row-subject]').selectOption(subject);
  await page.waitForTimeout(150);
  await row.locator('[data-testid=rule-row-op]').selectOption(op);
  await page.waitForTimeout(150);
  if (operand !== undefined) { await row.locator('[data-testid=rule-row-operand]').fill(operand); await page.waitForTimeout(150); }
  if (thenLabel) { await page.locator('[data-testid=rule-row-then]').first().selectOption({ label: thenLabel }); await page.waitForTimeout(300); }
}

test.describe('Local field bindings: never part of the portable object', () => {
  // "priority" below binds to "Issue" (title, GitHub-sourced) -- GitHub
  // reachability now requires the real Tauri connector runtime (see
  // BUILTIN_INTEGRATIONS/ensureBuiltinConnectors), so recomputing a bound
  // value needs a Tauri stub even for a rule that only reads source.text.
  // mockGithubApi's addInitScript-based stub must register before the
  // page navigates (gotoTracker) to take effect.
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  test('binding a field via the row editor writes no new projectHistory entry, and the exported JSONL field def carries no rule/ruleRows/linkedSourceId', async ({ page }) => {
    const before = await h.readActiveMilestoneDoc(page);
    const historyLenBefore = before.projectHistory.length;

    await openRowsFor(page, 'priority', 'Issue');
    await addSingleCriterionRow(page, { subject: 'source.text', op: 'isNotEmpty' }, 'P0');

    const after = await h.readActiveMilestoneDoc(page);
    expect(after.projectHistory.length).toBe(historyLenBefore); // no new portable entry
    expect(after.fieldDefs.priority).toEqual(before.fieldDefs.priority); // unchanged: label/type/options only

    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await page.locator('[data-testid=btn-export]').click();
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-testid=btn-export-jsonl]').click(),
    ]);
    const exported = fs.readFileSync(await dl.path(), 'utf8');
    expect(exported).not.toContain('isNotEmpty'); // this rule's own expression, nowhere in the file
    const fieldsLine = exported.trim().split('\n').map(l => JSON.parse(l)).find(l => l.type === 'fields');
    expect(fieldsLine.fields.priority).toEqual(before.fieldDefs.priority);
    expect(fieldsLine.fields.priority.rule).toBeUndefined();
    expect(fieldsLine.fields.priority.linkedSourceId).toBeUndefined();
  });

  test('the grid reflects the computed value live, immediately after binding -- the local store really does drive evaluation, not just storage', async ({ page }) => {
    await openRowsFor(page, 'priority', 'Issue');
    await addSingleCriterionRow(page, { subject: 'source.text', op: 'isNotEmpty' }, 'P0');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await expect(h.fieldCell(page, 1, 'priority')).toContainText('P0');
  });

  // A binding is code (rule / ruleRows conditions / "=expr" THEN values all
  // go through new Function), so one arriving in shared data -- a room, a
  // .jsonl, an import, or an entry written before bindings went local -- is
  // dropped, never run. Shared bindings aren't supported at all.
  test('a binding that arrives in shared project history is never evaluated, while this device\'s own local binding still is', async ({ page }) => {
    const doc = await h.readActiveMilestoneDoc(page);
    const maxKey = Math.max(0, ...(doc.projectHistory || []).map(e => e.sortKey || 0));
    doc.projectHistory = (doc.projectHistory || []).concat([
      { id: 'shared-rule', time: new Date().toISOString(), actor: 'Someone else', email: '', text: 'shared rule',
        field: 'priority', origin: 'authored', sortKey: maxKey + 1, sig: null, pubKey: null,
        value: { ...doc.fieldDefs.priority, linkedSourceId: 'title', rule: '(window.__sharedRuleRan = (window.__sharedRuleRan || 0) + 1, "p0")' } },
      { id: 'shared-rows', time: new Date().toISOString(), actor: 'Someone else', email: '', text: 'shared rule rows',
        field: 'rag', origin: 'authored', sortKey: maxKey + 2, sig: null, pubKey: null,
        value: { ...doc.fieldDefs.rag, linkedSourceId: 'title', ruleFallback: null,
          ruleRows: [{ criteria: [{ subject: 'source.text', op: 'isNotEmpty' }], then: '=(window.__sharedRowsRan = 1, "green")' }] } }
    ]);
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await h.waitForBootSplashGone(page);
    await page.waitForTimeout(600);

    // Positive control: the demo's Type binding is seeded locally (see
    // helpers.js) and still computes -- so rules really are being settled.
    await expect(h.fieldCell(page, 1, 'type')).toContainText('Enhancement');
    expect(await page.evaluate(() => window.__sharedRuleRan)).toBeUndefined();
    expect(await page.evaluate(() => window.__sharedRowsRan)).toBeUndefined();
    // And the field reads as an ordinary, unbound one.
    await h.openFieldEditor(page, 'priority');
    await expect(page.locator('[data-testid=field-editor]')).not.toContainText('Custom expression');
  });

  test('in a room, a project-scope event carrying a rule never runs it (two plain timeline events, no power level needed)', async ({ page: widgetPage }) => {
    const entryEvent = (scope, extra) => ({ type: 'work.wigwag.entry', content: { v: 1, scope, ...extra } });
    await h.gotoFakeWidgetHost(widgetPage, {
      roomId: '!rules:example.org', roomName: 'Rules Room',
      initialEntries: [
        entryEvent('project', { entry: { id: 'f_evil', field: 'evil', sortKey: 1000, actor: 'mallory', sig: null, pubKey: null,
          value: { type: 'text', label: 'Evil', linkedSourceId: 'title', rule: '(function(){ window.__roomRuleRan = 1; return "x"; })()' } } }),
        entryEvent('issue', { issueId: 'wi1', field: 'title', entry: { id: 'e_title', sortKey: 1, actor: 'mallory', sig: null, pubKey: null,
          value: { href: 'wigwag:/project/x', text: 'L' } } })
      ]
    });
    const frame = widgetPage.frameLocator('#widget').frameLocator('#frame');
    await expect(frame.locator('[data-testid=row]')).toHaveCount(1);
    await widgetPage.waitForTimeout(800);
    expect(await frame.locator('body').evaluate(() => window.__roomRuleRan)).toBeUndefined();
  });

  test('two separate browser profiles bind the same shared field to different sources -- neither export carries the other\'s rule', async ({ page, browser }) => {
    await openRowsFor(page, 'priority', 'Issue');
    await addSingleCriterionRow(page, { subject: 'source.text', op: 'contains', operand: 'alpha-only-marker' }, 'P0');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await page.locator('[data-testid=btn-export]').click();
    const [dlA] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-testid=btn-export-jsonl]').click(),
    ]);
    const exportedA = fs.readFileSync(await dlA.path(), 'utf8');
    expect(exportedA).not.toContain('alpha-only-marker');

    const context2 = await browser.newContext();
    const page2 = await context2.newPage();
    await h.gotoTracker(page2);
    await openRowsFor(page2, 'priority', 'Issue');
    await addSingleCriterionRow(page2, { subject: 'source.text', op: 'contains', operand: 'bravo-only-marker' }, 'P1');
    await page2.keyboard.press('Escape');
    await page2.waitForTimeout(200);
    await page2.keyboard.press('Escape');
    await page2.waitForTimeout(200);
    await page2.locator('[data-testid=btn-export]').click();
    const [dlB] = await Promise.all([
      page2.waitForEvent('download'),
      page2.locator('[data-testid=btn-export-jsonl]').click(),
    ]);
    const exportedB = fs.readFileSync(await dlB.path(), 'utf8');
    expect(exportedB).not.toContain('bravo-only-marker');
    expect(exportedB).not.toContain('alpha-only-marker'); // page's own binding never crossed over
    expect(exportedA).not.toContain('bravo-only-marker');

    await context2.close();
  });
});
