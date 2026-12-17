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
