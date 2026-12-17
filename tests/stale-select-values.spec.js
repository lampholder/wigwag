// Stale select values (tracker d678c744, design_handoff_stale_select_values):
// a select value whose option id is in none of the field's current options.
// Never rewritten; shown as a dashed "ghost" pill with its last known name,
// or -- when that name matches exactly one current option -- coerced to it.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

// Seeds an OLDER Priority definition that still had the given extra
// options, so their ids have a last known name in projectHistory, then
// points row 1's Priority at `value`. The current definition (newest
// entry) is untouched: P0/P1/P2.
async function seedPriority(page, extraOptions, value) {
  const pid = await h.activeMilestoneId(page);
  const doc = await h.idbGetProjectDoc(page, pid);
  doc.projectHistory = doc.projectHistory || [];
  doc.projectHistory.push({
    id: 'test-old-priority-def', field: 'priority', sortKey: 1, actor: 'bob', text: 'old Priority definition',
    value: { label: 'Priority', type: 'select', options: extraOptions }
  });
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
