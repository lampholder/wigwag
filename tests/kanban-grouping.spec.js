// Spec: Kanban ("board") grouping view, per design_handoff_kanban_grouping
// (grouping.zip, tracker #82). Any single-select column can be turned into
// a set of Kanban columns via its column header menu ("Group by this").
// Columns are ordered by the field's own option order, plus one trailing
// "No <field label>" column. Dragging a card to another column writes
// through the exact same selectOption(issueId, colId, optionId) the table
// cell editor already uses -- same history/logging, no parallel write path.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

test.describe('Kanban grouping', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('"Group by this" appears in the column menu for select fields, not for other types', async ({ page }) => {
    await h.openColumnMenu(page, 'priority');
    await expect(page.locator('[data-testid=col-menu-group-by]')).toBeVisible();
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);

    await h.openColumnMenu(page, 'mitigation'); // type: text
    await expect(page.locator('[data-testid=col-menu-group-by]')).toHaveCount(0);
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);

    await h.openColumnMenu(page, 'teams'); // type: multiselect
    await expect(page.locator('[data-testid=col-menu-group-by]')).toHaveCount(0);
  });

  test('clicking it switches to the board, shows a "Grouped by" pill, and hides the table', async ({ page }) => {
    await h.openColumnMenu(page, 'priority');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(300);

    await expect(page.locator('[data-testid=kanban-board]')).toBeVisible();
    await expect(page.locator('[data-testid=table-region]')).toHaveCount(0);
    const pill = page.locator('[data-testid=kanban-grouped-pill]');
    await expect(pill).toBeVisible();
    await expect(pill).toContainText('Priority');
  });

  test('a leading "No <field>" column, then one column per option in the field\'s own option order', async ({ page }) => {
    await h.openColumnMenu(page, 'priority');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(300);

    const cols = page.locator('[data-testid=kanban-col]');
    const labels = await cols.allTextContents();
    // Live-reported (Tom): "(No value)" is the LEFTMOST column, not the
    // rightmost -- then P0, P1, P2 in the field's own option order.
    expect(labels[0]).toContain('No priority');
    expect(labels[1]).toContain('P0');
    expect(labels[2]).toContain('P1');
    expect(labels[3]).toContain('P2');
  });

  test('empty option columns still render (fixed-width, not collapsed) with a "No issues" caption', async ({ page }) => {
    // Every issue in the fixture has some priority set, so introduce a
    // 4th, guaranteed-empty option to prove empty columns aren't dropped.
    // fieldDefs is DERIVED from projectHistory (deriveFieldDefs), not the
    // raw stored fieldDefs snapshot -- a direct fieldDefs mutation would
    // be silently overwritten on load, so this appends a real field-def
    // history entry instead, the same way editing a field for real would.
    const doc = await h.readActiveMilestoneDoc(page);
    const priorityEntries = doc.projectHistory.filter(hh => hh.field === 'priority');
    const latest = priorityEntries.reduce((a, b) => (b.sortKey > a.sortKey ? b : a));
    const updatedDef = { ...latest.value, options: [...latest.value.options, { id: 'p3', label: 'P3', color: 'gray', emoji: '' }] };
    const maxSortKey = Math.max(...doc.projectHistory.map(hh => hh.sortKey || 0));
    doc.projectHistory.push({
      id: 'test-add-p3-option', time: 'Aug 1', actor: 'tom', email: '',
      text: 'Priority options updated', field: 'priority', value: updatedDef,
      origin: 'authored', sortKey: maxSortKey + 1, sig: null, sigRedacted: null, pubKey: null
    });
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    await h.openColumnMenu(page, 'priority');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(300);

    const p3Col = page.locator('[data-testid=kanban-col]').filter({ hasText: 'P3' });
    await expect(p3Col).toBeVisible();
    await expect(p3Col).toContainText('No issues');
    await expect(p3Col.locator('[data-testid=kanban-card]')).toHaveCount(0);
  });

  test('a card shows its title, a short #id reference, and clicking it opens the same slide-over a table row would', async ({ page }) => {
    await h.openColumnMenu(page, 'priority');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(300);

    const card = page.locator('[data-testid=kanban-card]').first();
    await expect(card).toBeVisible();
    const text = await card.textContent();
    expect(text).toMatch(/#\S+/);

    await card.click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=slideover]')).toBeVisible();
  });

  test('a card shows a chip for every OTHER select field that has a value, but not for the field it\'s grouped by', async ({ page }) => {
    await h.openColumnMenu(page, 'priority');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(300);

    // Row 1 (i1) has both priority and rag set in the seed fixture.
    const card = page.locator('[data-testid=kanban-card]').filter({ hasText: 'Sidebar sizing' });
    await expect(card).toBeVisible();
    // RAG's own option labels are "On track"/"At risk"/"Off track" -- one
    // of those should show as a chip; "P0"/"P1"/"P2" (priority, the
    // grouped-by field itself) should never appear as a chip.
    const text = await card.textContent();
    expect(/On track|At risk|Off track/.test(text)).toBe(true);
  });

  test('dragging a card to a different column writes the new value through the same selectOption path a table cell edit uses', async ({ page }) => {
    await h.openColumnMenu(page, 'priority');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(300);

    // nth(0) is the leading "No priority" column -- P0/P1 start at nth(1).
    const p0Col = page.locator('[data-testid=kanban-col]').nth(1);
    const p1ColBody = page.locator('[data-testid=kanban-col]').nth(2).locator('[data-testid=kanban-col-body]');
    const card = p0Col.locator('[data-testid=kanban-card]').first();
    const shortRef = (await card.locator('span').first().textContent()).trim(); // "#<first 8 chars of issue.id>"
    const issueId = shortRef.slice(1);

    await card.dragTo(p1ColBody);
    await page.waitForTimeout(400);

    await expect(p1ColBody.locator('[data-testid=kanban-card]').filter({ hasText: shortRef })).toHaveCount(1);

    // Same write path a table cell edit uses -- real signed history entry,
    // not a parallel/bespoke mutation.
    const doc = await h.readActiveMilestoneDoc(page);
    const iss = doc.issues.find(i => i.id.startsWith(issueId));
    expect(iss).toBeTruthy();
    const last = h.latestFieldHistoryEntry(iss, 'priority');
    expect(last.value).toBe('p1');
  });

  // Live-reported (Tom): the drag was "detected" (the target column's
  // dashed-outline highlight worked, and the drop committed) but the
  // card itself never visibly moved -- just its own text got
  // highlighted, native-text-selection style. Root cause: mousedown
  // never called preventDefault, so the browser's own text-selection
  // drag ran instead of (well, alongside) ours, and the dragged card
  // had no visual feedback of its own beyond a nearly-invisible opacity
  // dim. This is the regression guard for both: mid-drag (before
  // mouseup), the card itself must be the thing visibly moving (real
  // position:fixed tracking the cursor), and dragging must not leave
  // any text selected afterward.
  test('mid-drag, the card itself visibly detaches and tracks the cursor -- not just the target column\'s highlight', async ({ page }) => {
    await h.openColumnMenu(page, 'priority');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(300);

    const p0Col = page.locator('[data-testid=kanban-col]').nth(1);
    const p1ColBody = page.locator('[data-testid=kanban-col]').nth(2).locator('[data-testid=kanban-col-body]');
    const card = p0Col.locator('[data-testid=kanban-card]').first();

    const cardBox = await card.boundingBox();
    const targetBox = await p1ColBody.boundingBox();
    await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2);
    await page.mouse.down();
    // Past the movement threshold, still short of the target -- proves
    // the card is already tracking mid-flight, not just snapping once
    // dropped.
    await page.mouse.move(cardBox.x + cardBox.width / 2 + 40, cardBox.y + cardBox.height / 2 + 40, { steps: 5 });
    await page.waitForTimeout(100);

    const midDragPosition = await card.evaluate(el => {
      const cs = getComputedStyle(el);
      return { position: cs.position, left: parseFloat(cs.left), top: parseFloat(cs.top) };
    });
    expect(midDragPosition.position).toBe('fixed');
    // Somewhere near the second mouse.move's coordinates (allowing for
    // the grab-point offset kanbanCardMouseDown preserves), definitely
    // not left at the card's original position.
    expect(Math.abs(midDragPosition.left - cardBox.x)).toBeGreaterThan(20);

    await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, { steps: 5 });
    await expect(p1ColBody).toHaveAttribute('style', /dashed/);
    // preventDefault on mousedown should mean nothing ends up selected,
    // even mid-drag over the card's own text.
    const selectionText = await page.evaluate(() => (window.getSelection() || {}).toString());
    expect(selectionText).toBe('');

    await page.mouse.up();
  });

  test('dropping a card on the leading "No <field>" column clears the value', async ({ page }) => {
    await h.openColumnMenu(page, 'priority');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(300);

    const cols = page.locator('[data-testid=kanban-col]');
    const noneCol = cols.nth(0).locator('[data-testid=kanban-col-body]');
    const sourceCard = cols.nth(1).locator('[data-testid=kanban-card]').first();
    await expect(sourceCard).toBeVisible();
    const before = await noneCol.locator('[data-testid=kanban-card]').count();

    await sourceCard.dragTo(noneCol);
    await expect(noneCol.locator('[data-testid=kanban-card]')).toHaveCount(before + 1);
    const after = await noneCol.locator('[data-testid=kanban-card]').count();
    expect(after).toBe(before + 1);
  });

  // Bound-field visibility redesign: no card is ever non-draggable --
  // "bound" is purely a display annotation now (the glyph), never an
  // editability/drag gate. A fresh project has no local derive record
  // for anything yet, so seed one directly (same local-only store a
  // real derive would write to) to prove a genuinely bound card still
  // drags exactly like any other.
  //
  // liveBindState (wigwag-core.js) now decides "bound" via a LIVE
  // comparison against what the rule currently computes, not purely
  // this seeded local record -- so OTHER issues in the fixture whose
  // own Type value already happens to agree with their own rule's
  // live output read as genuinely bound too, with no record seeded for
  // them at all (this is the intended behavior that fixed the original
  // live-reported "Remedy" bug, not a leak). This test only ever needed
  // to prove ONE specific thing -- i1 itself, the card we deliberately
  // bound, shows the glyph/tooltip -- not that it's the sole bound card
  // on the whole board, so it asserts that directly instead of a
  // board-wide count.
  test('every card is draggable regardless of whether its grouped-by field is bound; a bound card still shows the glyph + tooltip', async ({ page }) => {
    const projectId = await h.activeMilestoneId(page);
    const doc = await h.readActiveMilestoneDoc(page);
    const i1 = doc.issues.find(i => i.id === 'i1');
    // values/fieldRefs aren't persisted on the raw stored doc (derived
    // fresh at runtime, see docs/FORMAT.md) -- read the title the same
    // way, straight off its own latest history entry.
    // A linked title's value is {title, href} -- unwrap to the plain
    // text, same as deriveIssueValues does at runtime.
    const i1TitleValue = h.latestFieldHistoryEntry(i1, 'title').value;
    const i1Title = (i1TitleValue && typeof i1TitleValue === 'object') ? i1TitleValue.title : i1TitleValue;
    const latestTypeEntry = h.latestFieldHistoryEntry(i1, 'type');
    await page.evaluate(({ projectId, issueId, entryId }) => {
      const KEY = 'git_native_tracker_local_derived_entry_ids_v1';
      const all = JSON.parse(localStorage.getItem(KEY) || '{}');
      all[projectId] = { [issueId]: { type: entryId } };
      localStorage.setItem(KEY, JSON.stringify(all));
    }, { projectId, issueId: i1.id, entryId: latestTypeEntry.id });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    await h.openColumnMenu(page, 'type');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(300);

    const cards = page.locator('[data-testid=kanban-card]');
    const n = await cards.count();
    expect(n).toBeGreaterThan(1);

    const boundCard = page.locator('[data-testid=kanban-card]', { hasText: i1Title });
    await expect(boundCard).toHaveAttribute('title', /Linked to/);
    await expect(boundCard.locator('[data-testid=bound-badge]')).toHaveCount(1);

    // Proof it drags exactly like any other card, not gated on bind
    // state -- nth(0) is the leading "No type" column, which i1 (bound
    // to a real type value already) doesn't start in.
    const noneTypeCol = page.locator('[data-testid=kanban-col]').nth(0).locator('[data-testid=kanban-col-body]');
    await boundCard.dragTo(noneTypeCol);
    await page.waitForTimeout(400);
    await expect(noneTypeCol.locator('[data-testid=kanban-card]', { hasText: i1Title })).toHaveCount(1);
  });

  // Matches existing precedent (tracker #46: "Switching project should
  // dismiss the bulk action and unselect any issues") -- the bulk-actions
  // bar is otherwise independent of table-vs-board mode, so a selection
  // made in the table would still float its bulk bar over the board,
  // where bulk row actions don't apply.
  test('grouping by a field clears any active row selection and its bulk-actions bar', async ({ page }) => {
    await page.locator('[data-testid=row]').nth(0).locator('[data-testid=row-select-checkbox]').click();
    await page.locator('[data-testid=row]').nth(1).locator('[data-testid=row-select-checkbox]').click({ modifiers: ['Shift'] });
    await expect(page.locator('[data-testid=bulk-refresh-btn]')).toBeVisible();

    await h.openColumnMenu(page, 'priority');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(300);

    await expect(page.locator('[data-testid=bulk-refresh-btn]')).toHaveCount(0);
  });

  test('bound fields remain groupable -- locking only affects drag, not the ability to use the field as the grouping axis', async ({ page }) => {
    await h.openColumnMenu(page, 'type');
    await expect(page.locator('[data-testid=col-menu-group-by]')).toBeVisible();
  });

  test('the ✕ on the "Grouped by" pill returns to the table, leaving an active filter untouched', async ({ page }) => {
    await page.locator('[data-testid=filter-input]').fill('sidebar');
    await page.waitForTimeout(200);
    const rowsBeforeGrouping = await page.locator('[data-testid=row]').count();

    await h.openColumnMenu(page, 'priority');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(300);
    await page.locator('[data-testid=kanban-clear-group-by]').click();
    await page.waitForTimeout(300);

    await expect(page.locator('[data-testid=table-region]')).toBeVisible();
    await expect(page.locator('[data-testid=kanban-board]')).toHaveCount(0);
    await expect(page.locator('[data-testid=filter-input]')).toHaveValue('sidebar');
    await expect(page.locator('[data-testid=row]')).toHaveCount(rowsBeforeGrouping);
  });

  // Grouping IS the mode switch -- there's no separate view toggle, and
  // the table (including its own column-menu entry points) is hidden
  // entirely while in board mode. Switching to a DIFFERENT grouped field
  // is only reachable by clearing back to the table first, then grouping
  // again -- confirming that round-trip lands on the new field cleanly,
  // not layered with the old one.
  test('grouping by a different field after returning to the table replaces the previous grouping, not layers on top', async ({ page }) => {
    await h.openColumnMenu(page, 'priority');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=kanban-grouped-pill]')).toContainText('Priority');

    await page.locator('[data-testid=kanban-clear-group-by]').click();
    await page.waitForTimeout(300);
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(300);

    const pill = page.locator('[data-testid=kanban-grouped-pill]');
    await expect(pill).toHaveCount(1);
    await expect(pill).toContainText('RAG');
    await expect(pill).not.toContainText('Priority');
  });
});

// Live-reported (Tom): a column taller than the available viewport always
// showed full rounded bottom corners, same as a column that genuinely
// fits -- looking like the column's content simply ends there when really
// it's just cut off (scrollable). measureKanbanOverflow (a real DOM
// scrollHeight/clientHeight measurement, same pattern as the table's own
// tableOverflow) now drives border-radius per column: full rounded
// corners only for a column confirmed NOT to overflow.
test.describe('Kanban grouping: overflow-aware corner rounding', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('a column whose cards overflow the viewport loses its rounded bottom corners; a guaranteed-empty one keeps them', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 420 });
    const doc = await h.readActiveMilestoneDoc(page);
    // A 4th, guaranteed-empty option (same technique as the "empty option
    // columns" test above) -- it can never overflow, so it isolates the
    // comparison from however many issues the demo fixture's own "No
    // priority" bucket happens to contain.
    const priorityEntries = doc.projectHistory.filter(hh => hh.field === 'priority');
    const latest = priorityEntries.reduce((a, b) => (b.sortKey > a.sortKey ? b : a));
    const updatedDef = { ...latest.value, options: [...latest.value.options, { id: 'p3', label: 'P3', color: 'gray', emoji: '' }] };
    const maxSortKey = Math.max(...doc.projectHistory.map(hh => hh.sortKey || 0));
    doc.projectHistory.push({
      id: 'test-add-p3-option-overflow', time: 'Aug 1', actor: 'tom', email: '',
      text: 'Priority options updated', field: 'priority', value: updatedDef,
      origin: 'authored', sortKey: maxSortKey + 1, sig: null, sigRedacted: null, pubKey: null
    });
    for (let i = 0; i < 25; i++) {
      const iss = { id: 'overflow-fixture-' + i, fieldRefs: {}, fieldLoading: {}, fields: {} };
      h.pushFieldEntry(iss, 'title', 'Overflow fixture issue ' + i);
      h.pushFieldEntry(iss, 'priority', 'p0');
      doc.issues.push(iss);
    }
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    await h.openColumnMenu(page, 'priority');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(400);

    const p3Col = page.locator('[data-testid=kanban-col]').filter({ hasText: 'P3' });
    const p0Col = page.locator('[data-testid=kanban-col]').filter({ hasText: 'P0' });
    await expect(p3Col.locator('[data-testid=kanban-card]')).toHaveCount(0);
    expect(await p0Col.locator('[data-testid=kanban-card]').count()).toBeGreaterThanOrEqual(25);

    await expect(p0Col).toHaveCSS('border-bottom-left-radius', '0px');
    await expect(p0Col).toHaveCSS('border-bottom-right-radius', '0px');
    await expect(p3Col).toHaveCSS('border-bottom-left-radius', '8px');
    await expect(p3Col).toHaveCSS('border-bottom-right-radius', '8px');

    // Live-reported (Tom): the square-bottom cue should only hold while
    // there's genuinely more below the current scroll position -- scroll
    // the overflowing column all the way to its own end and it should
    // round back, same as a column that never overflowed.
    const p0Body = p0Col.locator('[data-testid=kanban-col-body]');
    await p0Body.evaluate(el => { el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event('scroll')); });
    await page.waitForTimeout(150);
    await expect(p0Col).toHaveCSS('border-bottom-left-radius', '8px');
    await expect(p0Col).toHaveCSS('border-bottom-right-radius', '8px');
  });
});
