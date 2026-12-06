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
    await expect.poll(() => rowOrder(page)).toEqual(['i9', 'i8', 'i7', 'i6', 'i5', 'i4', 'i3', 'i2', 'i1']);
  });

  test('a ranked issue mixes with unranked ones by position (implicit rank = creation time)', async ({ page }) => {
    // i5 moved to the very top: a key before i1's implicit (creation) key.
    await gotoWithRanks(page, { i5: core.rankKeyBetween(null, core.implicitRankKey(1)) });
    await expect.poll(() => rowOrder(page)).toEqual(['i5', 'i1', 'i2', 'i3', 'i4', 'i6', 'i7', 'i8', 'i9']);
  });

  test('a field sort breaks ties by manual order, ascending either way, and the chip clears it back to manual order', async ({ page }) => {
    await gotoWithRanks(page, REVERSED);
    await expect(page.locator('[data-testid=manual-order-chip]')).toBeVisible();
    await expect(page.locator('[data-testid=sorted-chip]')).toHaveCount(0);

    await h.sortByColumn(page, 'priority', 'ascending');
    // p0: i5 | p1: i9 i4 i2 | p2: i8 i7 i1 | unset: i6 i3
    await expect.poll(() => rowOrder(page)).toEqual(['i5', 'i9', 'i4', 'i2', 'i8', 'i7', 'i1', 'i6', 'i3']);
    await expect(page.locator('[data-testid=manual-order-chip]')).toHaveCount(0);
    await expect(page.locator('[data-testid=sorted-chip]')).toContainText('Sorted by Priority ↑');

    await h.sortByColumn(page, 'priority', 'descending');
    await expect.poll(() => rowOrder(page)).toEqual(['i6', 'i3', 'i8', 'i7', 'i1', 'i9', 'i4', 'i2', 'i5']);
    await expect(page.locator('[data-testid=sorted-chip]')).toContainText('Sorted by Priority ↓');

    await page.locator('[data-testid=sorted-chip-clear]').click();
    await expect(page.locator('[data-testid=sorted-chip]')).toHaveCount(0);
    await expect(page.locator('[data-testid=manual-order-chip]')).toBeVisible();
    await expect.poll(() => rowOrder(page)).toEqual(['i9', 'i8', 'i7', 'i6', 'i5', 'i4', 'i3', 'i2', 'i1']);
  });

  test("a rank entry never shows in the issue's activity log", async ({ page }) => {
    await gotoWithRanks(page, REVERSED);
    const slideover = await h.openSlideover(page, 1);
    await expect(slideover).toBeVisible();
    await expect(slideover).not.toContainText('__rank__');
    await expect(slideover).not.toContainText('A1'); // row 1 is i9, rank 'A1'
  });
});

test.describe('Row reorder: keyboard (Alt+Up/Down, Alt+Shift+Up/Down)', () => {
  const focusRow = (page, idx) => page.locator('[data-testid=row]').nth(idx).locator('[data-testid=row-select-checkbox]').click();
  const live = page => page.locator('[data-testid=row-move-live]');

  test('moves the focused row one place or to the ends, announces it, and the order survives a reload', async ({ page }) => {
    await h.gotoTracker(page);
    await expect.poll(() => rowOrder(page)).toEqual(['i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9']);
    await focusRow(page, 2); // i3

    await page.keyboard.press('Alt+ArrowUp');
    await expect(live(page)).toHaveText('Moved to position 2 of 9');
    await expect.poll(() => rowOrder(page)).toEqual(['i1', 'i3', 'i2', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9']);

    await page.keyboard.press('Alt+Shift+ArrowDown');
    await expect(live(page)).toHaveText('Moved to position 9 of 9');
    await expect.poll(() => rowOrder(page)).toEqual(['i1', 'i2', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9', 'i3']);

    await page.keyboard.press('Alt+Shift+ArrowUp');
    await expect(live(page)).toHaveText('Moved to position 1 of 9');
    await expect.poll(() => rowOrder(page)).toEqual(['i3', 'i1', 'i2', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9']);

    // One rank write per move, on the moved issue only; nothing else bumped.
    await expect(async () => {
      const doc = await h.readActiveMilestoneDoc(page);
      const ranked = doc.issues.filter(i => i.fields[core.RANK_FIELD_ID]);
      expect(ranked.map(i => i.id)).toEqual(['i3']);
      expect(ranked[0].fields[core.RANK_FIELD_ID].history).toHaveLength(3);
    }).toPass();

    await page.reload();
    await h.waitForBootSplashGone(page);
    await expect.poll(() => rowOrder(page)).toEqual(['i3', 'i1', 'i2', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9']);
  });

  test('while sorted, a row moves only within its group, and keeps its manual-order neighbourhood', async ({ page }) => {
    await h.gotoTracker(page);
    await h.sortByColumn(page, 'priority', 'ascending');
    // p0: i5 | p1: i2 i4 i9 | p2: i1 i7 i8 | unset: i3 i6
    await expect.poll(() => rowOrder(page)).toEqual(['i5', 'i2', 'i4', 'i9', 'i1', 'i7', 'i8', 'i3', 'i6']);
    await focusRow(page, 3); // i9

    await page.keyboard.press('Alt+Shift+ArrowUp');
    await expect(live(page)).toHaveText('Moved to position 1 of 3 in P1');
    await expect.poll(() => rowOrder(page)).toEqual(['i5', 'i9', 'i2', 'i4', 'i1', 'i7', 'i8', 'i3', 'i6']);

    // Already at the top of its group: stays put, never crosses into P0.
    await page.keyboard.press('Alt+ArrowUp');
    await expect(live(page)).toHaveText('Moved to position 1 of 3 in P1');
    await expect.poll(() => rowOrder(page)).toEqual(['i5', 'i9', 'i2', 'i4', 'i1', 'i7', 'i8', 'i3', 'i6']);

    // Back in manual order, i9 sits just above i2 -- not flung to the top.
    await page.locator('[data-testid=sorted-chip-clear]').click();
    await expect.poll(() => rowOrder(page)).toEqual(['i1', 'i9', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8']);
  });

  test("a row alone in its sorted group doesn't move, and says why", async ({ page }) => {
    await h.gotoTracker(page);
    await h.sortByColumn(page, 'priority', 'ascending');
    await focusRow(page, 0); // i5, the only P0
    await page.keyboard.press('Alt+ArrowDown');
    await expect(live(page)).toHaveText('Sorted by Priority. Clear the sort to reorder.');
    await expect.poll(() => rowOrder(page)).toEqual(['i5', 'i2', 'i4', 'i9', 'i1', 'i7', 'i8', 'i3', 'i6']);
  });

  test('Shift+Up/Down still extends the selection, unchanged', async ({ page }) => {
    await h.gotoTracker(page);
    await focusRow(page, 2);
    await page.keyboard.press('Shift+ArrowDown');
    await expect(page.locator('[data-testid=bulk-action-bar]')).toContainText('2');
    await expect.poll(() => rowOrder(page)).toEqual(['i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9']);
  });
});

test.describe('Row reorder: grip and drag (handoff 2a/2b)', () => {
  const grip = (page, idx) => page.locator('[data-testid=row]').nth(idx).locator('[data-testid=row-drag-grip]');
  const rowBox = async (page, idx) => page.locator('[data-testid=row]').nth(idx).boundingBox();
  // Presses the grip of row `from`, moves past the 4px threshold, then to
  // y within the target row (fraction 0..1 of its height), returning
  // with the mouse still down so the caller can inspect or release.
  async function dragGripTo(page, from, toIdx, frac) {
    await page.locator('[data-testid=row]').nth(from).hover();
    const g = await grip(page, from).boundingBox();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + 6, { steps: 2 });
    const t = await rowBox(page, toIdx);
    await page.mouse.move(g.x + 200, t.y + t.height * frac, { steps: 6 });
  }

  test('the grip is a real labelled button, hidden at rest and shown on row hover', async ({ page }) => {
    await h.gotoTracker(page);
    const g = grip(page, 1);
    await expect(g).toHaveAttribute('aria-label', 'Drag to reorder');
    await expect(g).toHaveAttribute('title', 'Drag to reorder · Alt+↑/↓ to move');
    await expect.poll(() => g.evaluate(el => el.tagName)).toBe('BUTTON');
    await page.mouse.move(5, 5);
    await expect(g).toHaveCSS('opacity', '0');
    await page.locator('[data-testid=row]').nth(1).hover();
    await expect(g).toHaveCSS('opacity', '1');
    const box = await g.boundingBox();
    expect(Math.round(box.width)).toBe(20);
    expect(Math.round(box.height)).toBe(28);
  });

  test('dragging shows the lifted card, a dimmed source row and an insertion line; dropping moves the row', async ({ page }) => {
    await h.gotoTracker(page);
    await dragGripTo(page, 0, 3, 0.8); // i1, aimed at the lower half of i4 -> between i4 and i5
    await expect(page.locator('[data-testid=row-drag-card]')).toContainText('Sidebar sizing');
    await expect(page.locator('[data-testid=row-drop-line]')).toBeVisible();
    await expect(page.locator('[data-testid=row]').nth(0)).toHaveCSS('opacity', '0.38');
    const line = await page.locator('[data-testid=row-drop-line]').boundingBox();
    const r5 = await rowBox(page, 4);
    expect(Math.abs(line.y + 1.5 - r5.y)).toBeLessThan(3);
    // Nothing reflows mid-drag.
    await expect.poll(() => rowOrder(page)).toEqual(['i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9']);

    await page.mouse.up();
    await expect(page.locator('[data-testid=row-drag-card]')).toHaveCount(0);
    await expect.poll(() => rowOrder(page)).toEqual(['i2', 'i3', 'i4', 'i1', 'i5', 'i6', 'i7', 'i8', 'i9']);
    await expect(page.locator('[data-testid=row-move-live]')).toHaveText('Moved to position 4 of 9');
  });

  test('a drop settles the rows with a short slide (FLIP), and none under reduced motion', async ({ page }) => {
    // Record each row animation as it STARTS (its starting offset), rather
    // than catching it mid-flight -- under load a 160ms slide can finish
    // before the test gets to look.
    await page.addInitScript(() => {
      const orig = Element.prototype.animate;
      window.__rowAnims = [];
      Element.prototype.animate = function (keyframes, opts) {
        if (this.matches && this.matches('[data-testid="row"]')) {
          const m = /translateY\((-?[\d.]+)px\)/.exec((keyframes && keyframes[0] && keyframes[0].transform) || '');
          window.__rowAnims.push({ i: [...document.querySelectorAll('[data-testid="row"]')].indexOf(this), dy: m ? Math.round(parseFloat(m[1])) : 0 });
        }
        return orig.call(this, keyframes, opts);
      };
    });
    const startOffsets = async () => {
      const anims = await page.evaluate(() => window.__rowAnims);
      const offs = Array(9).fill(0);
      anims.forEach(a => { if (a.i >= 0) offs[a.i] = a.dy; });
      return offs;
    };
    await h.gotoTracker(page);
    await dragGripTo(page, 0, 3, 0.8); // i1 -> between i4 and i5
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => window.__rowAnims.length)).toBeGreaterThan(0);
    await expect.poll(() => rowOrder(page)).toEqual(['i2', 'i3', 'i4', 'i1', 'i5', 'i6', 'i7', 'i8', 'i9']);
    const offs = await startOffsets();
    // i2..i4 each slide up one row: they start one row-height lower.
    for (const k of [0, 1, 2]) expect(offs[k]).toBeGreaterThan(25);
    // Rows below the drop don't move.
    expect(offs.slice(4).every(o => o === 0)).toBe(true);

    // Let the settle finish: the next drag aims at live row positions.
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="row"]')].every(el => !el.getAnimations().length));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => { window.__rowAnims = []; });
    await dragGripTo(page, 3, 0, 0.2);
    await page.mouse.up();
    await expect.poll(() => rowOrder(page)).toEqual(['i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9']);
    await page.waitForTimeout(400); // past when a settle would have started
    expect(await page.evaluate(() => window.__rowAnims.length)).toBe(0);
  });

  test('Esc cancels the drag: nothing moves, nothing is written, the selection is untouched', async ({ page }) => {
    await h.gotoTracker(page);
    await page.locator('[data-testid=row]').nth(5).locator('[data-testid=row-select-checkbox]').click();
    await dragGripTo(page, 0, 6, 0.8);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid=row-drag-card]')).toHaveCount(0);
    await page.mouse.up();
    await expect.poll(() => rowOrder(page)).toEqual(['i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9']);
    await expect(page.locator('[data-testid=bulk-action-bar]')).toBeVisible();
    await page.waitForTimeout(300);
    const doc = await h.readActiveMilestoneDoc(page);
    expect(doc.issues.some(i => i.fields[core.RANK_FIELD_ID])).toBe(false);
  });

  test('a press without moving focuses the row (for Alt+Up/Down) and never starts a drag', async ({ page }) => {
    await h.gotoTracker(page);
    await page.locator('[data-testid=row]').nth(4).hover();
    await grip(page, 4).click();
    await expect(page.locator('[data-testid=row-drag-card]')).toHaveCount(0);
    await page.keyboard.press('Alt+ArrowUp');
    await expect.poll(() => rowOrder(page)).toEqual(['i1', 'i2', 'i3', 'i5', 'i4', 'i6', 'i7', 'i8', 'i9']);
  });

  test('holding near the bottom edge auto-scrolls the table, and the drop lands where the line is', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 420 });
    await h.gotoTracker(page);
    const wrap = page.locator('[data-testid=table-scroll-wrap]');
    const canScroll = await wrap.evaluate(el => el.scrollHeight > el.clientHeight + 40);
    test.skip(!canScroll, 'table fits the viewport; nothing to auto-scroll');
    const wb = await wrap.boundingBox();
    await page.locator('[data-testid=row]').nth(0).hover();
    const g = await grip(page, 0).boundingBox();
    await page.mouse.move(g.x + 10, g.y + 14);
    await page.mouse.down();
    await page.mouse.move(g.x + 10, g.y + 22, { steps: 2 });
    await page.mouse.move(g.x + 200, wb.y + wb.height - 6, { steps: 8 });
    await expect.poll(() => wrap.evaluate(el => el.scrollTop), { timeout: 4000 }).toBeGreaterThan(30);
    await page.waitForTimeout(1500); // keep scrolling to the end
    await page.mouse.up();
    const order = await rowOrder(page);
    expect(order.indexOf('i1')).toBeGreaterThan(4);
  });

  test('while sorted, the drop is limited to the row\'s own group', async ({ page }) => {
    await h.gotoTracker(page);
    await h.sortByColumn(page, 'priority', 'ascending');
    // p0: i5 | p1: i2 i4 i9 | p2: i1 i7 i8 | unset: i3 i6
    await dragGripTo(page, 3, 6, 0.8); // i9 aimed deep into P2 -> clamps to the end of P1
    await page.mouse.up();
    await expect.poll(() => rowOrder(page)).toEqual(['i5', 'i2', 'i4', 'i9', 'i1', 'i7', 'i8', 'i3', 'i6']);
    await dragGripTo(page, 3, 0, 0.2); // aimed above P1 -> top of P1
    await page.mouse.up();
    await expect.poll(() => rowOrder(page)).toEqual(['i5', 'i9', 'i2', 'i4', 'i1', 'i7', 'i8', 'i3', 'i6']);
    await expect(page.locator('[data-testid=row-move-live]')).toHaveText('Moved to position 1 of 3 in P1');
  });
});
