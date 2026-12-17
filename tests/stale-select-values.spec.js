// Stale select values (tracker d678c744, design_handoff_stale_select_values):
// a select value whose option id is in none of the field's current options.
// Never rewritten; shown as a dashed "ghost" pill with its last known name,
// or -- when that name matches exactly one current option -- coerced to it.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

// Appends an old definition of colId carrying extraOptions, then the
// field's CURRENT definition again with a newer sortKey -- so the extra
// options' ids have a last known name but aren't current options.
function seedOldDefinition(doc, colId, extraOptions) {
  doc.projectHistory = doc.projectHistory || [];
  const maxKey = doc.projectHistory.reduce((m, e) => Math.max(m, e.sortKey || 0), 0);
  const current = doc.fieldDefs[colId];
  doc.projectHistory.push({ id: 'test-old-' + colId, field: colId, sortKey: maxKey + 1, actor: 'bob', text: 'old definition',
    value: { ...current, options: [...current.options, ...extraOptions] } });
  doc.projectHistory.push({ id: 'test-now-' + colId, field: colId, sortKey: maxKey + 2, actor: 'tom', text: 'current definition',
    value: { ...current } });
}

// Seeds an OLDER Priority definition that still had the given extra
// options, so their ids have a last known name in projectHistory, then
// points row 1's Priority at `value`. The current definition (newest
// entry) is untouched: P0/P1/P2.
async function seedPriority(page, extraOptions, value) {
  const pid = await h.activeMilestoneId(page);
  const doc = await h.idbGetProjectDoc(page, pid);
  seedOldDefinition(doc, 'priority', extraOptions);
  h.pushFieldEntry(doc.issues[0], 'priority', value);
  await h.idbSetProjectDoc(page, pid, doc);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  return doc.issues[0].id;
}

test.describe('Stale select values: coercion', () => {
  test('a stale id whose last known name matches one current option shows as that option', async ({ page }) => {
    await h.gotoTracker(page);
    await seedPriority(page, [{ id: 'zero', label: 'P0', color: 'red' }], 'zero');
    const cell = h.fieldCell(page, 1, 'priority');
    await expect(cell).toContainText('P0');
    await expect(cell.locator('[data-testid=stale-pill]')).toHaveCount(0);
    // The stored value is untouched: still the old id in history.
    const doc = await h.readActiveMilestoneDoc(page);
    expect(h.latestFieldValue(doc.issues[0], 'priority')).toBe('zero');
  });
});

test.describe('Stale select values: the ghost pill', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('a removed option shows as a stale pill with its last known name and an explanation', async ({ page }) => {
    await seedPriority(page, [{ id: 'p9', label: 'Someday', color: 'gray' }], 'p9');
    const pill = h.fieldCell(page, 1, 'priority').locator('[data-testid=stale-pill]');
    await expect(pill).toHaveText('Someday');
    await expect(pill).toHaveAttribute('aria-label', 'Someday, no longer an option');
    await expect(pill).toHaveAttribute('title', /"Someday" is no longer an option in Priority\nPick an option to replace it\./);
    // ...and the stored value is never rewritten.
    const doc = await h.readActiveMilestoneDoc(page);
    expect(h.latestFieldValue(doc.issues[0], 'priority')).toBe('p9');
  });

  test('a stale id with no known name shows its id, prettified', async ({ page }) => {
    await seedPriority(page, [], 'wont_fix');
    await expect(h.fieldCell(page, 1, 'priority').locator('[data-testid=stale-pill]')).toHaveText('wont fix');
  });

  test('the slide-over shows the large pill with a helper line', async ({ page }) => {
    await seedPriority(page, [{ id: 'p9', label: 'Someday', color: 'gray' }], 'p9');
    await h.openSlideover(page, 1);
    const field = h.slideoverField(page, 'priority');
    await expect(field.locator('[data-testid=stale-pill]')).toHaveText('Someday');
    await expect(field.locator('[data-testid=stale-helper]')).toHaveText('No longer an option in Priority. Pick one to replace it.');
  });

  test('multi-select: stale chips are ghosts and keep their stored position', async ({ page }) => {
    const pid = await h.activeMilestoneId(page);
    const doc = await h.idbGetProjectDoc(page, pid);
    seedOldDefinition(doc, 'teams', [{ id: 'growth', label: 'Growth', color: 'green' }]);
    h.pushFieldEntry(doc.issues[0], 'teams', ['web', 'growth', 'platform']);
    await h.idbSetProjectDoc(page, pid, doc);
    await page.reload({ waitUntil: 'networkidle' });
    const cell = h.fieldCell(page, 1, 'teams');
    await expect(cell.locator('[data-testid=stale-pill]')).toHaveText('Growth');
    // Current chips sort by option order (Platform before Web); the stale one stays in slot 2.
    await expect(cell).toHaveText(/Platform\s*Growth\s*Web/);
  });

  test('picking a current option replaces the stale value with no extra step', async ({ page }) => {
    await seedPriority(page, [{ id: 'p9', label: 'Someday', color: 'gray' }], 'p9');
    await h.clickFieldToEdit(page, 1, 'priority');
    await page.locator('[data-testid=select-option]', { hasText: 'P1' }).click();
    await expect(h.fieldCell(page, 1, 'priority')).toContainText('P1');
    await expect(h.fieldCell(page, 1, 'priority').locator('[data-testid=stale-pill]')).toHaveCount(0);
  });
});

test.describe('Stale select values: mobile', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('the list card and issue view show the stale pill', async ({ page }) => {
    await h.gotoTracker(page);
    const id = await seedPriority(page, [{ id: 'p9', label: 'Someday', color: 'gray' }], 'p9');
    const row = page.locator(`[data-testid=mobile-row][data-row-id="${id}"]`);
    await expect(row.locator('[data-testid=stale-pill]')).toHaveText('Someday');
    await row.click();
    const field = page.locator('[data-testid=mobile-row-detail-field][data-col=priority]');
    await expect(field.locator('[data-testid=stale-pill]')).toHaveText('Someday');
    await expect(field.locator('[data-testid=stale-helper]')).toHaveText('No longer an option in Priority. Tap to replace it.');
  });
});

test.describe('Stale select values: picker, filter, sort', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('the picker shows the stale current value as a header, not as a choice', async ({ page }) => {
    await seedPriority(page, [{ id: 'p9', label: 'Someday', color: 'gray' }], 'p9');
    await h.clickFieldToEdit(page, 1, 'priority');
    const header = page.locator('[data-testid=picker-current-stale]');
    await expect(header).toContainText('Current value');
    await expect(header).toContainText('Someday');
    await expect(header).toContainText('no longer an option');
    // Only "— No value —" and the three current options are choosable.
    await expect(page.locator('[data-testid=select-option]')).toHaveCount(4);
    await expect(page.locator('[data-testid=select-option]', { hasText: 'Someday' })).toHaveCount(0);
  });

  test('the column filter offers "Stale values" with a count and the names, and filters on it', async ({ page }) => {
    await seedPriority(page, [{ id: 'p9', label: 'Someday', color: 'gray' }], 'p9');
    await h.openColumnMenu(page, 'priority');
    const entry = page.locator('[data-testid=col-filter-stale]');
    await expect(entry).toBeVisible();
    await expect(entry.locator('[data-testid=col-filter-stale-count]')).toHaveText('1');
    await expect(entry.locator('[data-testid=col-filter-stale-names]')).toHaveText('Someday');
    await entry.click();
    await page.mouse.click(5, 5);
    await expect(page.locator('[data-testid=row]')).toHaveCount(1);
    await expect(h.fieldCell(page, 1, 'priority').locator('[data-testid=stale-pill]')).toHaveText('Someday');
  });

  test('no "Stale values" entry when nothing is stale', async ({ page }) => {
    await h.openColumnMenu(page, 'priority');
    await expect(page.locator('[data-testid=col-filter-option]').first()).toBeVisible();
    await expect(page.locator('[data-testid=col-filter-stale]')).toHaveCount(0);
  });

  test('sorting puts stale values after the current options and before empty ones', async ({ page }) => {
    const id = await seedPriority(page, [{ id: 'p9', label: 'Someday', color: 'gray' }], 'p9');
    await h.openColumnMenu(page, 'priority');
    await page.locator('[data-testid=col-menu]').last().getByText('Sort ascending').click();
    const keys = await page.evaluate(() => [...document.querySelectorAll('[data-testid=row]')].map(r => {
      const cell = r.querySelector('[data-testid=field-cell][data-col="priority"]');
      return cell.querySelector('[data-testid=stale-pill]') ? 'STALE' : (cell.textContent.includes('—') ? 'EMPTY' : 'OPT');
    }));
    const firstStale = keys.indexOf('STALE');
    expect(firstStale).toBeGreaterThan(-1);
    expect(keys.slice(0, firstStale).every(k => k === 'OPT')).toBe(true);
    expect(keys.slice(firstStale + 1).every(k => k === 'EMPTY')).toBe(true);
  });
});

// An incoming export (signed by a throwaway key) whose only change is a
// newer Priority definition without "P2".
async function buildIncomingWithoutP2(page) {
  const baseDoc = await h.readActiveMilestoneDoc(page);
  const pid = await h.activeMilestoneId(page);
  return page.evaluate(async ({ baseDoc, pid }) => {
    const cloned = JSON.parse(JSON.stringify(baseDoc));
    const maxKey = (cloned.projectHistory || []).reduce((m, e) => Math.max(m, e.sortKey || 0), 0);
    const cur = cloned.fieldDefs.priority;
    const next = { ...cur, options: cur.options.filter(o => o.id !== 'p2') };
    cloned.projectHistory.push({ id: 'bob-removes-p2', field: 'priority', sortKey: maxKey + 1, actor: 'bob', text: 'removed option "P2"', value: next });
    cloned.fieldDefs.priority = next;
    const kp = await crypto.subtle.generateKey(window.WigwagCore.SIGN_ALG, true, ['sign', 'verify']);
    const priv = await crypto.subtle.exportKey('jwk', kp.privateKey);
    const pub = await crypto.subtle.exportKey('jwk', kp.publicKey);
    const recordsBody = window.WigwagCore.buildSourceText('full', {
      projectId: pid, projectName: undefined, fieldDefs: cloned.fieldDefs,
      projectHistory: cloned.projectHistory, projectNotes: '', projectComments: [], issues: cloned.issues
    });
    const envelope = await window.WigwagCore.buildExportEnvelope({
      exportedBy: 'bob@example.com', exportedAt: new Date().toISOString(), project: 'Test', tracker: 'Issues', recordsBody, publicKeyJwk: pub, privateKeyJwk: priv
    });
    return JSON.stringify(envelope) + '\n' + recordsBody;
  }, { baseDoc, pid });
}

test.describe('Stale select values: merge review', () => {
  test('warns about the stale values a merge would create, lists them on demand, and logs nothing to Merge History', async ({ page }) => {
    await h.gotoTracker(page);
    const incoming = await buildIncomingWithoutP2(page);
    // Our own edit, after Bob's copy diverged: row 1 is now P2.
    const pid = await h.activeMilestoneId(page);
    const doc = await h.idbGetProjectDoc(page, pid);
    h.pushFieldEntry(doc.issues[0], 'priority', 'p2');
    await h.idbSetProjectDoc(page, pid, doc);
    await page.reload({ waitUntil: 'networkidle' });

    await page.locator('[data-testid=btn-import-merge]').click();
    await page.locator('[data-testid=paste-merge-textarea]').fill(incoming);
    await page.locator('[data-testid=btn-submit-paste-merge]').click();
    const warning = page.locator('[data-testid=merge-stale-warning][data-field=priority]');
    await expect(warning).toBeVisible();
    await expect(warning.locator('[data-testid=merge-stale-warning-title]')).toHaveText(/^This merge leaves \d+ issues? with a stale Priority\.$/);
    await expect(warning.locator('[data-testid=merge-stale-warning-cause]')).toHaveText('"P2" is no longer an option in Priority on the incoming copy, and these issues still hold it.');
    await expect(warning.locator('[data-testid=merge-stale-warning-issue]')).toHaveCount(0); // collapsed by default
    await warning.locator('[data-testid=merge-stale-warning-toggle]').click();
    const row = warning.locator('[data-testid=merge-stale-warning-issue]', { hasText: doc.issues[0].id.slice(0, 8) });
    await expect(row.locator('[data-testid=stale-pill]')).toHaveText('P2');

    await page.locator('[data-testid=btn-merge-primary]').click();
    await expect(page.locator('[data-testid=merge-card]')).toHaveCount(0);
    await expect(h.fieldCell(page, 1, 'priority').locator('[data-testid=stale-pill]')).toHaveText('P2');

    // Merge History: nothing stale-related was logged; there's no warning box.
    const log = await page.evaluate(() => JSON.stringify(Object.keys(localStorage).filter(k => k.includes('merge_log')).map(k => localStorage.getItem(k))));
    expect(log).not.toMatch(/stale/i);
    await page.locator('[data-testid=btn-notes]').click();
    await page.locator('[data-testid=project-panel-nav-item][data-section-id=merge-history]').click();
    await expect(page.locator('[data-testid=merge-stale-warning]')).toHaveCount(0);
  });

  test('a merge that changes no options shows no stale warning', async ({ page }) => {
    await h.gotoTracker(page);
    const baseDoc = await h.readActiveMilestoneDoc(page);
    const pid = await h.activeMilestoneId(page);
    const text = await page.evaluate(({ baseDoc, pid }) => window.WigwagCore.buildSourceText('full', {
      projectId: pid, fieldDefs: baseDoc.fieldDefs, projectHistory: baseDoc.projectHistory, projectNotes: '', projectComments: [],
      issues: baseDoc.issues.map((iss, i) => i === 0 ? { ...iss, fields: { ...iss.fields, rag: { history: [...((iss.fields.rag && iss.fields.rag.history) || []), { id: 'x-rag', value: 'red', sortKey: 9e12, actor: 'bob' }] } } } : iss)
    }), { baseDoc, pid });
    await page.locator('[data-testid=btn-import-merge]').click();
    await page.locator('[data-testid=paste-merge-textarea]').fill(text);
    await page.locator('[data-testid=btn-submit-paste-merge]').click();
    await expect(page.locator('[data-testid=merge-card]')).toBeVisible();
    await expect(page.locator('[data-testid=merge-stale-warning]')).toHaveCount(0);
  });
});

test.describe('Stale select values: removing an option that is in use', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('asks first, then removes the option and leaves the values as stale', async ({ page }) => {
    const pid = await h.activeMilestoneId(page);
    const doc = await h.idbGetProjectDoc(page, pid);
    h.pushFieldEntry(doc.issues[0], 'priority', 'p2');
    await h.idbSetProjectDoc(page, pid, doc);
    await page.reload({ waitUntil: 'networkidle' });
    const before = await h.readActiveMilestoneDoc(page);
    const usersOfP2 = before.issues.filter(i => h.latestFieldValue(i, 'priority') === 'p2').length;

    const editor = await h.openFieldEditor(page, 'priority');
    const p2Row = editor.locator('[data-testid=option-row]').filter({ has: page.locator('input[value="P2"]') });
    await p2Row.locator('[data-testid=option-remove]').click();
    const dialog = page.locator('[data-testid=confirm-dialog-modal]');
    await expect(dialog).toContainText('Remove "P2" from Priority? ' + (usersOfP2 === 1 ? '1 issue uses it.' : usersOfP2 + ' issues use it.') + ' They’ll keep it, shown as stale, until someone changes them.');
    await page.locator('[data-testid=btn-confirm-dialog-confirm]').click();
    await expect(editor.locator('input[value="P2"]')).toHaveCount(0);

    const after = await h.readActiveMilestoneDoc(page);
    expect(after.issues.filter(i => h.latestFieldValue(i, 'priority') === 'p2').length).toBe(usersOfP2); // nothing rewritten
    await page.keyboard.press('Escape');
    await page.mouse.click(5, 5);
    await expect(h.fieldCell(page, 1, 'priority').locator('[data-testid=stale-pill]')).toHaveText('P2');
  });

  test('an option nobody uses is removed with no dialog', async ({ page }) => {
    // Add an unused, current "P3" option.
    const pid = await h.activeMilestoneId(page);
    const doc = await h.idbGetProjectDoc(page, pid);
    const maxKey = doc.projectHistory.reduce((m, e) => Math.max(m, e.sortKey || 0), 0);
    const cur = doc.fieldDefs.priority;
    const next = { ...cur, options: [...cur.options, { id: 'p3', label: 'P3', color: 'gray', emoji: '' }] };
    doc.projectHistory.push({ id: 'test-add-p3', field: 'priority', sortKey: maxKey + 1, actor: 'tom', text: 'added P3', value: next });
    doc.fieldDefs.priority = next;
    await h.idbSetProjectDoc(page, pid, doc);
    await page.reload({ waitUntil: 'networkidle' });
    const editor = await h.openFieldEditor(page, 'priority');
    await expect(editor.locator('[data-testid=option-row]')).toHaveCount(4);
    await editor.locator('[data-testid=option-row]').filter({ has: page.locator('input[value="P3"]') }).locator('[data-testid=option-remove]').click();
    await expect(page.locator('[data-testid=confirm-dialog-modal]')).toHaveCount(0);
    await expect(editor.locator('[data-testid=option-row]')).toHaveCount(3);
  });
});

test.describe('Stale select values: field settings', () => {
  test('field settings count stale values, and "Show them" applies the Stale values filter', async ({ page }) => {
    await h.gotoTracker(page);
    await seedPriority(page, [{ id: 'p9', label: 'Someday', color: 'gray' }], 'p9');
    const editor = await h.openFieldEditor(page, 'priority');
    await expect(editor.locator('[data-testid=field-editor-stale-count]')).toContainText('1 issue has a stale value');
    await editor.locator('[data-testid=field-editor-show-stale]').click();
    await expect(page.locator('[data-testid=field-editor]')).toHaveCount(0);
    await expect(page.locator('[data-testid=row]')).toHaveCount(1);
    await expect(h.fieldCell(page, 1, 'priority').locator('[data-testid=stale-pill]')).toHaveText('Someday');
  });
});

test.describe('Stale select values: exports', () => {
  test('Copy (Markdown and HTML) and CSV write the last known name, never the raw id', async ({ page }) => {
    await h.gotoTracker(page);
    await seedPriority(page, [{ id: 'p9', label: 'Someday', color: 'gray' }], 'p9');
    await page.locator('[data-testid=row]').nth(0).locator('[data-testid=row-select-checkbox]').click();
    await page.locator('[data-testid=bulk-copy-btn]').click();
    await page.locator('[data-testid=bulk-copy-markdown]').click();
    const md = await page.evaluate(() => navigator.clipboard.readText());
    expect(md).toContain('Someday');
    expect(md).not.toContain('p9');
    await page.locator('[data-testid=bulk-copy-btn]').click();
    await page.locator('[data-testid=bulk-copy-html]').click();
    const html = await page.evaluate(() => navigator.clipboard.readText());
    expect(html).toMatch(/<td>Someday<\/td>/); // plain text: not an option, so no option colour
    await page.keyboard.press('Escape');
    await page.locator('[data-testid=btn-notes]').click();
    await h.selectProjectPanelSection(page, 'sync');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-testid=btn-export-csv]').click()]);
    const csv = require('fs').readFileSync(await dl.path(), 'utf8');
    expect(csv).toContain('Someday');
    expect(csv).not.toMatch(/,p9(,|\r|$)/);
  });
});
