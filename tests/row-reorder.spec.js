// Manual row reordering, part 1 (tracker 1e575643,
// design_handoff_row_reorder.zip): the persisted rank, manual order as
// the no-sort state, rank as every field sort's tie-break, and the
// toolbar chips that name the current order.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');
const core = require('../wigwag-core.js');

// Rows are identified by a distinctive word from their title (some demo
// titles are links whose rendered text can vary; i6's title is blank).
const TITLE_KEYS = {
  i1: 'Sidebar sizing', i2: 'New rooms', i3: 'Presence indication', i4: 'track work',
  i5: 'Auto-link', i7: 'Multiselect field', i8: 'JSONL schema', i9: 'TRK-118'
};
async function rowOrder(page) {
  const texts = await page.locator('[data-testid=row] [data-testid=title-cell]').allInnerTexts();
  return texts.map(t => (Object.entries(TITLE_KEYS).find(([, k]) => t.includes(k)) || ['i6'])[0]);
}

// Seeds the demo project with explicit __rank__ entries (an ordinary
// history entry under the reserved field id, same as the app writes).
async function gotoWithRanks(page, ranks) {
  const doc = JSON.parse(JSON.stringify(h.demoDoc));
  for (const iss of doc.issues) {
    if (ranks[iss.id] === undefined) continue;
    h.pushFieldEntry(iss, core.RANK_FIELD_ID, ranks[iss.id], { sortKey: 1000 + Object.keys(ranks).indexOf(iss.id) });
  }
  await page.addInitScript(({ id, name, doc }) => {
    if (localStorage.getItem('git_native_tracker_milestones_v1')) return;
    localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify({ activeMilestoneId: id, milestones: [{ id, name }] }));
    localStorage.setItem('git_native_tracker_v1:' + id, JSON.stringify(doc));
  }, { id: 'demo-milestone', name: 'Delivery tracker', doc });
  await h.gotoTracker(page);
}

// i9 first ... i1 last: the exact reverse of creation order.
const REVERSED = { i1: 'A9', i2: 'A8', i3: 'A7', i4: 'A6', i5: 'A5', i6: 'A4', i7: 'A3', i8: 'A2', i9: 'A1' };

test.describe('Row reorder: rank keys (wigwag-core)', () => {
  test('rankKeyBetween always lands strictly between its neighbours, under random and adversarial inserts', () => {
    const keys = [core.implicitRankKey(1.7e12), core.implicitRankKey(1.7e12 + 5000)];
    for (let i = 0; i < 2000; i++) {
      const j = Math.floor(Math.random() * (keys.length + 1));
      const a = j ? keys[j - 1] : null, b = j < keys.length ? keys[j] : null;
      const k = core.rankKeyBetween(a, b);
      expect(core.isValidRankKey(k)).toBe(true);
      if (a !== null) expect(a < k).toBe(true);
      if (b !== null) expect(k < b).toBe(true);
      keys.splice(j, 0, k);
    }
    let top = [core.implicitRankKey(1.7e12)];
    for (let i = 0; i < 300; i++) { const k = core.rankKeyBetween(null, top[0]); expect(k < top[0]).toBe(true); top.unshift(k); }
  });

  test('two people dropping between the same neighbours get different keys (random suffix)', () => {
    const a = core.implicitRankKey(1000), b = core.implicitRankKey(2000);
    const seen = new Set();
    for (let i = 0; i < 50; i++) seen.add(core.rankKeyBetween(a, b));
    expect(seen.size).toBeGreaterThan(45);
  });

  test('moving to the bottom stays above issues created afterwards (new issues land at the bottom)', () => {
    const last = core.implicitRankKey(1.7e12);
    const moved = core.rankKeyBetween(last, null);
    expect(moved > last).toBe(true);
    expect(core.implicitRankKey(1.7e12 + 1) > moved).toBe(true);
  });

  test('a rank entry is silent: not activity for Created/Updated, not a merge notice, kept by squash', () => {
    const issue = { id: 'x', fields: { title: { history: [{ id: 't', value: 'T', sortKey: 5 }] } } };
    const ranked = { id: 'x', fields: { ...issue.fields, [core.RANK_FIELD_ID]: { history: [{ id: 'r', value: 'A1', sortKey: 99 }] } } };
    expect(core.issueTimestampValue(ranked, 'updated')).toBe(5);
    expect(core.issueRank(ranked)).toBe('A1');
    expect(core.issueRank(issue)).toBe(core.implicitRankKey(5));
    const defs = { title: { label: 'Title', type: 'text' } };
    const { touchedFields, overlappingFields, mergedIssue } = core.mergeIssuePair(issue, ranked, defs);
    expect(touchedFields).toEqual([]);
    expect(overlappingFields).toEqual([]);
    expect(core.issueRank(mergedIssue)).toBe('A1');
    const squashed = core.buildSourceText('squashed', { projectId: 'p', projectName: 'P', fieldDefs: defs, projectHistory: [], issues: [ranked] });
    expect(squashed).toContain('"A1"');
  });
});

test.describe('Row reorder: manual order in the table', () => {
  test('with no sort, rows follow their rank; unranked issues keep creation order', async ({ page }) => {
    await gotoWithRanks(page, REVERSED);
    expect(await rowOrder(page)).toEqual(['i9', 'i8', 'i7', 'i6', 'i5', 'i4', 'i3', 'i2', 'i1']);
  });

  test('a ranked issue mixes with unranked ones by position (implicit rank = creation time)', async ({ page }) => {
    // i5 moved to the very top: a key before i1's implicit (creation) key.
    await gotoWithRanks(page, { i5: core.rankKeyBetween(null, core.implicitRankKey(1)) });
    expect(await rowOrder(page)).toEqual(['i5', 'i1', 'i2', 'i3', 'i4', 'i6', 'i7', 'i8', 'i9']);
  });

  test('a field sort breaks ties by manual order, ascending either way, and the chip clears it back to manual order', async ({ page }) => {
    await gotoWithRanks(page, REVERSED);
    await expect(page.locator('[data-testid=manual-order-chip]')).toBeVisible();
    await expect(page.locator('[data-testid=sorted-chip]')).toHaveCount(0);

    await h.sortByColumn(page, 'priority', 'ascending');
    // p0: i5 | p1: i9 i4 i2 | p2: i8 i7 i1 | unset: i6 i3
    expect(await rowOrder(page)).toEqual(['i5', 'i9', 'i4', 'i2', 'i8', 'i7', 'i1', 'i6', 'i3']);
    await expect(page.locator('[data-testid=manual-order-chip]')).toHaveCount(0);
    await expect(page.locator('[data-testid=sorted-chip]')).toContainText('Sorted by Priority ↑');

    await h.sortByColumn(page, 'priority', 'descending');
    expect(await rowOrder(page)).toEqual(['i6', 'i3', 'i8', 'i7', 'i1', 'i9', 'i4', 'i2', 'i5']);
    await expect(page.locator('[data-testid=sorted-chip]')).toContainText('Sorted by Priority ↓');

    await page.locator('[data-testid=sorted-chip-clear]').click();
    await expect(page.locator('[data-testid=sorted-chip]')).toHaveCount(0);
    await expect(page.locator('[data-testid=manual-order-chip]')).toBeVisible();
    expect(await rowOrder(page)).toEqual(['i9', 'i8', 'i7', 'i6', 'i5', 'i4', 'i3', 'i2', 'i1']);
  });

  test("a rank entry never shows in the issue's activity log", async ({ page }) => {
    await gotoWithRanks(page, REVERSED);
    const slideover = await h.openSlideover(page, 1);
    await expect(slideover).toBeVisible();
    await expect(slideover).not.toContainText('__rank__');
    await expect(slideover).not.toContainText('A1'); // row 1 is i9, rank 'A1'
  });
});
