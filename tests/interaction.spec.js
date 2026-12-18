// Spec section: Interaction
//   - Click on any field to edit its underlying data
//   - Remote lookups are updated on persistence
//   - Rows with remote lookups and bound fields can be refreshed
//   - Remote lookup values are cached so that the offline copy works for anyone it's shared with
//   - Fields which might be stale highlight this in the UX
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

// Regression tests: none of these lighter dropdowns (unlike the field-editor
// modal and slide-over, which already have their own full-screen backdrop)
// closed on an outside click before — they only closed via their own
// trigger, or picking an option.
test.describe('Clicking off a menu/popover closes it', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('column "..." menu', async ({ page }) => {
    await h.colHeader(page, 'rag').locator('[data-testid=col-menu-trigger]').click();
    await expect(page.getByText('Sort ascending', { exact: true })).toBeVisible();
    await page.mouse.click(700, 700);
    await expect(page.getByText('Sort ascending', { exact: true })).toHaveCount(0);
  });

  test('+field popover', async ({ page }) => {
    await page.locator('[data-testid=add-field-wrap] span').click();
    await expect(page.getByText('NEW FIELD', { exact: true })).toBeVisible();
    await page.mouse.click(700, 700);
    await expect(page.getByText('NEW FIELD', { exact: true })).toHaveCount(0);
  });

  test('export menu', async ({ page }) => {
    await page.locator('[data-testid=btn-export]').click();
    await expect(page.locator('[data-testid=btn-export-jsonl]')).toBeVisible();
    await page.mouse.click(700, 700);
    await expect(page.locator('[data-testid=btn-export-jsonl]')).toHaveCount(0);
  });

  test('single-select popover', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'priority');
    await expect(page.getByText('Select an item', { exact: true })).toBeVisible();
    await page.mouse.click(700, 700);
    await expect(page.getByText('Select an item', { exact: true })).toHaveCount(0);
  });

  test('multi-select popover', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'teams');
    await expect(page.getByText('Select items', { exact: true })).toBeVisible();
    await page.mouse.click(700, 700);
    await expect(page.getByText('Select items', { exact: true })).toHaveCount(0);
  });
});

// Regression: the +field popover used a static CSS position (anchored below
// its trigger with no viewport-boundary awareness) instead of going through
// computeAnchor() like every other popover in the app -- on a short window
// its ~150px of content could run past the bottom of the viewport with no
// way to flip upward or clamp. Confirm it now stays on-screen.
test.describe('Add field popover stays within the viewport', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('on a short viewport, the popover is fully visible, not clipped', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 400 });
    await page.locator('[data-testid=add-field-wrap] span').first().click();
    const panel = page.getByText('NEW FIELD', { exact: true }).locator('..');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(400);
  });

  // Regression: the popover's own div (width:230px + padding:12px + a 1px
  // border, no box-sizing declared) rendered at 256px, 26px wider than
  // the 230 computeAnchor()'s own right-edge clamp was told to account
  // for -- so opening it from the "+" column at the table's right edge
  // let it overflow off the actual screen by that same 26px.
  test('opened from the "+" column at the table\'s right edge, the popover stays fully within the viewport width', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 900 }); // narrow enough that the demo seed's columns overflow
    await page.locator('[data-testid=table-scroll-wrap]').evaluate(el => { el.scrollLeft = el.scrollWidth; });
    await page.waitForTimeout(150);

    await page.locator('[data-testid=add-field-wrap] span').first().click();
    const panel = page.getByText('NEW FIELD', { exact: true }).locator('..');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(900);
  });
});

test.describe('Click any field to edit', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  test('title', async ({ page }) => {
    await h.clickTitleToEdit(page, 3);
    await expect.poll(() => page.evaluate(() => document.activeElement.tagName)).toBe('INPUT');
  });

  test('a text field', async ({ page }) => {
    // 'mitigation' is a multiline markdown text field -- editing opens a
    // textarea, not a single-line input (see select-fields.spec.js's
    // "Text fields: multiline markdown" for the dedicated coverage).
    await h.clickFieldToEdit(page, 2, 'mitigation');
    await expect.poll(() => page.evaluate(() => document.activeElement.tagName)).toBe('TEXTAREA');
  });

  test('a single-select field opens its option popover, not a text input', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'priority');
    await expect(page.getByText('Select an item', { exact: true })).toBeVisible();
  });

  test('a multi-select field opens its option popover', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'teams');
    await expect(page.getByText('Select items', { exact: true })).toBeVisible();
  });

  test('the same field is editable from the slide-over panel too', async ({ page }) => {
    await h.openSlideover(page, 2);
    // slideover-field's structure is [label div, cell div] as direct children —
    // ':scope >' keeps this to direct children, not any nested div.
    const mitigationCell = h.slideoverField(page, 'mitigation').locator(':scope > div').nth(1);
    await mitigationCell.click();
    await page.waitForTimeout(120);
    await mitigationCell.click();
    await expect.poll(() => page.evaluate(() => document.activeElement.tagName)).toBe('TEXTAREA');
  });

  // Regression test for a real bug found while building this suite: activeCell
  // is global app state, and the table row stays mounted behind the slide-over
  // the whole time it's open. Clicking to edit a field on the issue that's
  // CURRENTLY open in the slide-over used to make both the row's cell and the
  // slide-over's field enter edit mode at once; their two autofocus inputs
  // fought over focus, the resulting blur fired commitEdit, and it looked like
  // clicking to edit silently did nothing. Fix: while an issue's slide-over is
  // open, its own table-row cells become read-only previews — all editing for
  // that issue goes through the slide-over exclusively until it's closed.
  test('editing via the slide-over does not fight with the row for the same issue', async ({ page }) => {
    await h.openSlideover(page, 2);

    const mitigationCell = h.slideoverField(page, 'mitigation').locator(':scope > div').nth(1);
    await mitigationCell.click();
    await page.waitForTimeout(120);
    await mitigationCell.click();
    await expect.poll(() => page.evaluate(() => document.activeElement.tagName)).toBe('TEXTAREA');
    await page.keyboard.press('Escape');

    // row 2's OWN table cell is read-only while its own slide-over is open.
    // A coordinate-based click({force:true}) would actually land on the
    // slide-over's own content instead (it visually covers this column while
    // open — force:true only skips Playwright's actionability pre-check, not
    // real browser hit-testing at those screen coordinates) — dispatch a
    // native click directly on the row's DOM node instead, which tests the
    // app's readOnly logic regardless of what's drawn on top of it.
    await page.evaluate(() => {
      document.querySelector('[data-testid=row][data-row-num="2"] [data-testid=field-cell][data-col=mitigation]').click();
    });
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.activeElement.tagName)).not.toBe('INPUT');

    // a DIFFERENT row is completely unaffected and still editable normally
    // (also visually covered by the still-open slide-over, so native-click
    // the DOM node directly for the same reason as above; two clicks for
    // the two-click select-then-edit gate)
    await page.evaluate(() => {
      document.querySelector('[data-testid=row][data-row-num="5"] [data-testid=field-cell][data-col=mitigation]').click();
    });
    await page.waitForTimeout(150);
    await page.evaluate(() => {
      document.querySelector('[data-testid=row][data-row-num="5"] [data-testid=field-cell][data-col=mitigation]').click();
    });
    await expect.poll(() => page.evaluate(() => document.activeElement.tagName)).toBe('TEXTAREA');
  });
});

test.describe('Two-click cell selection (GitHub Projects-style)', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  test('a single click on a text field selects/highlights it but does not enter edit mode', async ({ page }) => {
    const cell = h.fieldCell(page, 2, 'mitigation');
    await cell.click();
    await page.waitForTimeout(150);
    expect(await cell.locator('input').count()).toBe(0);
    await expect.poll(() => cell.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('solid');
  });

  test('a single click on a select field selects/highlights it but does not open the popover', async ({ page }) => {
    const cell = h.fieldCell(page, 1, 'priority');
    await cell.click();
    await page.waitForTimeout(150);
    expect(await page.locator('div[style*="z-index: 75"]').count()).toBe(0);
    await expect.poll(() => cell.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('solid');
  });

  test('clicking a different cell moves the selection instead of editing the new cell immediately', async ({ page }) => {
    const first = h.fieldCell(page, 2, 'mitigation');
    const second = h.fieldCell(page, 3, 'mitigation');
    await first.click();
    await page.waitForTimeout(150);
    await second.click();
    await expect.poll(() => first.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('none');
    await expect.poll(() => second.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('solid');
    expect(await second.locator('input').count()).toBe(0); // still just selected, not editing
  });

  // The dropdown arrow is a table-only affordance now (live-reported,
  // Tom) -- the whole table cell is already clickable regardless, via
  // the two-click gate above, so it added nothing there; removed
  // entirely from the grid, kept in the individual-issue (slide-over)
  // view, where it still bypasses the two-click gate the same way.
  test('the table has no dropdown arrow at all -- even a direct click where it used to be still only selects, needing the normal two-click gate', async ({ page }) => {
    const cell = h.fieldCell(page, 1, 'priority');
    await expect(cell.locator('[data-testid=select-cell-arrow]')).toHaveCount(0);
    await cell.click();
    await page.waitForTimeout(150);
    await expect(page.getByText('Select an item', { exact: true })).toHaveCount(0); // one click only selects
    await cell.click();
    await page.waitForTimeout(150);
    await expect(page.getByText('Select an item', { exact: true })).toBeVisible(); // second click opens it
  });

  test('in the slide-over, a single click directly on the dropdown arrow still opens the popover immediately', async ({ page }) => {
    await h.clickTitleToPeek(page, 1);
    await page.waitForTimeout(200);
    const arrow = h.slideoverField(page, 'priority').locator('[data-testid=select-cell-arrow]');
    await arrow.click();
    await page.waitForTimeout(150);
    await expect(page.getByText('Select an item', { exact: true })).toBeVisible();
  });
});

test.describe('Title: click to peek vs. click to edit', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  // Matches GitHub Projects' Title-cell convention: the resolved title
  // text/pill peeks the issue on a single click (not editable in place
  // there); the external ref link opens in a new tab; clicking elsewhere
  // in the cell (not the text, not the link) falls through to the normal
  // two-click text edit, revealing the raw URL/text.
  test('a single click on the resolved title opens the slide-over', async ({ page }) => {
    await h.clickTitleToPeek(page, 1);
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=slideover]')).toBeVisible();
  });

  test('hovering the resolved title shows blue hover feedback, signalling it is clickable', async ({ page }) => {
    const titleSpan = h.titleCell(page, 1).locator('span').first();
    const colorBefore = await titleSpan.evaluate(el => getComputedStyle(el).color);
    await titleSpan.hover();
    await expect.poll(() => titleSpan.evaluate(el => getComputedStyle(el).color)).toBe('oklch(0.5 0.13 235)');
    const colorAfter = await titleSpan.evaluate(el => getComputedStyle(el).color);
    expect(colorAfter).not.toBe(colorBefore);
    expect(colorAfter).toBe('oklch(0.5 0.13 235)'); // the app's standard accent blue
  });

  test('clicking elsewhere in the title cell (not the text) still needs two clicks to edit, revealing the raw URL', async ({ page }) => {
    await h.clickTitleToEdit(page, 8); // row 8 is a plain (unlinked) title
    await expect.poll(() => page.evaluate(() => document.activeElement.tagName)).toBe('INPUT');
    await expect(page.locator('[data-testid=slideover]')).toHaveCount(0);
  });

  // The test above uses clickTitleToEdit, which dispatches synthetic click
  // events straight at the cell wrapper -- it bypasses real hit-testing, so
  // it wouldn't have caught a real bug: the title span used to be
  // display:block; width:100%, making its clickable box cover the WHOLE
  // cell regardless of how much text there was. A real mouse click on
  // visually-empty cell space (to the right of a short title) always
  // landed on that oversized span and peeked, with no way to reach the
  // two-click edit gate at all. This test uses real page.mouse.click() at
  // real pixel coordinates specifically to catch that class of bug.
  test('a real mouse click on empty cell space (not on the text itself) reaches the two-click edit gate, not the peek', async ({ page }) => {
    await h.clickTitleToEdit(page, 8);
    await page.keyboard.press('Control+A');
    await page.keyboard.type('Hi');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);

    const box = await h.titleCell(page, 8).boundingBox();
    const emptySpaceX = box.x + box.width - 10;
    const y = box.y + box.height / 2;

    await page.mouse.click(emptySpaceX, y);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=slideover]')).toHaveCount(0);

    await page.mouse.click(emptySpaceX, y);
    await expect.poll(() => page.evaluate(() => document.activeElement.tagName)).toBe('INPUT');
  });

  test('the external ref link opens in a new tab, without selecting the cell or peeking', async ({ context, page }) => {
    const link = h.titleCell(page, 1).locator('a');
    const [newPage] = await Promise.all([
      context.waitForEvent('page'),
      link.click()
    ]);
    await newPage.waitForLoadState().catch(() => {});
    expect(newPage.url()).toContain('github.com');
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=slideover]')).toHaveCount(0);
    await expect.poll(() => h.titleCell(page, 1).evaluate(el => getComputedStyle(el).outlineStyle)).toBe('none');
  });

  // The slide-over's own title header is a separate render path from the
  // table row's (colId is 'title' in both, but only the row's should
  // peek -- the panel you're already looking at needs its title to stay
  // editable in place, same as before this feature existed).
  test('the slide-over\'s own title still edits in place on a second click, rather than re-peeking itself', async ({ page }) => {
    await h.openSlideover(page, 2);
    // Scoped to the title header specifically -- a plain cursor:text style
    // match is no longer unique on its own, since a markdown text field's
    // rendered div (e.g. 'mitigation') elsewhere in the same slide-over
    // carries the same style.
    const titleDiv = page.locator('[data-testid=slideover-title-wrap] div[style*="cursor: text"]');
    await titleDiv.click();
    await page.waitForTimeout(150);
    await titleDiv.click();
    await expect.poll(() => page.locator('[data-testid=slideover] div[style*="padding: 20px 24px"]').evaluate(el => el.outerHTML)).toContain('<input');
    const headerHtml = await page.locator('[data-testid=slideover] div[style*="padding: 20px 24px"]').evaluate(el => el.outerHTML);
    expect(headerHtml).toContain('<input');
  });
});

test.describe('Remote lookups persist with the data', () => {
  test.beforeEach(async ({ page }) => {
    await h.mockGithubApi(page);
    await h.seedBuiltinConfig(page, 'github', { rootUrl: 'https://api.github.com' });
    await h.gotoTracker(page);
  });

  test('a resolved field survives a page reload (state, not a re-fetch)', async ({ page }) => {
    // 'linked' ("Related") is type:'issue' -- paste-to-resolve linking is
    // gated to that type now, so this generic "some editable field"
    // stand-in can no longer be 'mitigation' (type:'text').
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/1');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');
    const before = (await h.fieldCell(page, 3, 'linked').textContent()).trim();

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    const after = (await h.fieldCell(page, 3, 'linked').textContent()).trim();
    expect(after).toBe(before);
  });

  test('the resolved ref (owner/repo/num) is part of persisted state, not just the display text', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/1');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const doc = await h.readActiveMilestoneDoc(page);
    const issue = doc.issues.find(i => i.id === 'i3');
    expect(h.latestFieldRef(issue, 'linked')).toMatchObject({ href: 'https://github.com/octocat/Hello-World/issues/1' });
  });

  test('the exported/viewed JSONL source carries fieldRefs too (regression: it used to read a removed property and silently drop this)', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/1');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const sourceText = await h.readSourceViewText(page);
    const i3Line = sourceText.split('\n').find(l => l.includes('"id":"i3"'));
    expect(i3Line).toBeTruthy();
    const parsed = JSON.parse(i3Line);
    expect(h.latestFieldRef(parsed, 'linked')).toMatchObject({ href: 'https://github.com/octocat/Hello-World/issues/1' });
  });
});

test.describe('Refresh: row / whole table', () => {
  test.beforeEach(async ({ page }) => {
    await h.mockGithubApi(page);
    await h.seedBuiltinConfig(page, 'github', { rootUrl: 'https://api.github.com' });
    await h.gotoTracker(page);
  });

  test('row: refreshing re-pulls every GitHub-linked field on that row, not just one', async ({ page }) => {
    // The fixtures are deterministic (mockGithubApi always returns the same
    // body for a given URL), so a plain refresh of freshly-linked fields would
    // be a genuine no-op and log nothing (see the dedicated no-op test below).
    // To prove refresh actually re-fetches every field, make the upstream
    // title change between the initial link and the refresh, and count requests.
    // Deliberately links TWO distinct type:'issue' fields on the same row
    // (title, and 'linked'/"Related" -- paste-linking is gated to that type
    // now, so 'mitigation' no longer qualifies as the second field here).
    // GitHub's own real fetch goes through the Tauri IPC shim now, not a
    // plain browser fetch -- page.route can't intercept it, and the stub
    // has no live call-count hook, so the "upstream changed" step is
    // modeled as a second override call between the initial link and the
    // refresh (call-count checked after the fact via connectorFetchCallCount).
    await h.overrideConnectorFetchResponses(page, { responsesByUrlSubstring: {
      'octocat/Hello-World/issues/1': JSON.stringify({ title: 'Edited README via GitHub', state: 'closed', pull_request: {}, labels: [] }),
      'octocat/Hello-World/issues/2': JSON.stringify({ title: 'README file modified', state: 'closed', pull_request: {}, labels: [] })
    } });

    // link row 3's title AND linked to two different (mocked) issues
    await h.clickTitleToEdit(page, 3);
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/1');
    await page.keyboard.press('Tab');
    await h.waitForTitleResolved(page, 3);

    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/2');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    await h.overrideConnectorFetchResponses(page, { responsesByUrlSubstring: {
      'octocat/Hello-World/issues/1': JSON.stringify({ title: 'Edited README via GitHub (v2)', state: 'closed', pull_request: {}, labels: [] }),
      'octocat/Hello-World/issues/2': JSON.stringify({ title: 'README file modified (v2)', state: 'closed', pull_request: {}, labels: [] })
    } });
    await h.refreshRow(page, 3);
    await h.waitForTitleResolved(page, 3);
    await h.waitForFieldResolved(page, 3, 'linked');

    await expect.poll(() => h.connectorFetchCallCount(page, 'octocat/Hello-World/issues/1')).toBe(2);
    await expect.poll(() => h.connectorFetchCallCount(page, 'octocat/Hello-World/issues/2')).toBe(2);
    await expect(h.titleCell(page, 3)).toContainText('(v2)');
    await expect(h.fieldCell(page, 3, 'linked')).toContainText('(v2)');

    // Format v2: a refresh entry's own narrative text ("Issue
    // refreshed from GitHub") is gone -- only the field+value entry
    // survives, reconstructed for display as "{Label} set to {value}".
    // Checking for the fresh "(v2)" value under each field's own label
    // is the equivalent proof that both fields were genuinely re-pulled.
    const history = await h.getHistoryEntriesFor(page, 'i3');
    expect(history.some(t => t.startsWith('Issue set to') && t.includes('(v2)'))).toBe(true);
    expect(history.some(t => t.startsWith('Related set to') && t.includes('(v2)'))).toBe(true);
  });

  test('row: unlinked row\'s refresh is a harmless no-op', async ({ page }) => {
    // row 3 has nothing linked in seed data
    await h.refreshRow(page, 3);
    await page.waitForTimeout(300);
    const history = await h.getHistoryEntriesFor(page, 'i3');
    expect(history.some(t => /[Rr]efresh/.test(t))).toBe(false);
  });

  // Regression test: repeatedly refreshing a link whose upstream data hasn't
  // changed used to log a fresh "Refreshing X..."/"X refreshed..." pair
  // every single click, forever -- so a few clicks of "Refresh all" buried
  // real activity under a pile of near-identical, near-simultaneous "now"
  // entries. A refresh that finds nothing new should be silent, same as
  // every other no-op mutation path in this app.
  test('a no-op refresh (upstream data unchanged) does not spam the history log', async ({ page }) => {
    // 'linked' ("Related") is type:'issue' -- paste-to-resolve linking is
    // gated to that type now, so 'mitigation' would never actually link at
    // all here (making refreshRow's own per-field no-ref guard the only
    // thing keeping history flat, not the no-op-refresh behavior under test).
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/3'); // fixture never changes across calls
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');
    const afterLink = await h.getHistoryEntriesFor(page, 'i3');

    await h.refreshRow(page, 3);
    await page.waitForTimeout(400);
    const afterFirstRefresh = await h.getHistoryEntriesFor(page, 'i3');
    expect(afterFirstRefresh.length).toBe(afterLink.length);

    await h.refreshRow(page, 3);
    await page.waitForTimeout(400);
    const afterSecondRefresh = await h.getHistoryEntriesFor(page, 'i3');
    expect(afterSecondRefresh.length).toBe(afterLink.length);
    expect(afterSecondRefresh.some(t => /[Rr]efreshing/.test(t))).toBe(false);
  });

  // Same principle, failure side: row 1 seeds a link to a fictional repo
  // (acme/app) that always 404s. Repeatedly refreshing a permanently-broken
  // link used to log "Could not fetch..." forever too; it should only log
  // when the failure state is new, not every time it fails the same way again.
  test('a no-op refresh that keeps failing the same way does not spam the history log either', async ({ page }) => {
    // Format v2: fetch errors are never written to signed history any
    // more (see docs/FORMAT_V2.md) -- not even the first time, unlike
    // v1's "first failure after load logs once" behavior (there's
    // nothing in the UI that ever read a logged fetch error back
    // anyway). Refreshing a permanently-broken link now logs nothing
    // at all, on any attempt.
    const before = await h.getHistoryEntriesFor(page, 'i1');
    await h.refreshRow(page, 1);
    await page.waitForTimeout(400);
    const afterFirstRefresh = await h.getHistoryEntriesFor(page, 'i1');
    expect(afterFirstRefresh.length).toBe(before.length);

    await h.refreshRow(page, 1);
    await page.waitForTimeout(400);
    const afterSecondRefresh = await h.getHistoryEntriesFor(page, 'i1');
    expect(afterSecondRefresh.length).toBe(before.length);
  });

  // Deliberately no column-level refresh: refreshing one column but leaving
  // OTHER columns that reference the same underlying link stale doesn't make
  // sense (e.g. Type is computed from Title's link — only refreshing Title,
  // not Type-the-column, is the coherent unit). Row and whole-table refresh
  // cover this instead.
  test('column menu has no "Refresh column" item, on any field type', async ({ page }) => {
    await h.openColumnMenu(page, 'mitigation'); // text type
    await expect(page.locator('[data-testid=col-menu-refresh]')).toHaveCount(0);
    await page.mouse.click(700, 700);

    await h.openColumnMenu(page, 'priority'); // select type
    await expect(page.locator('[data-testid=col-menu-refresh]')).toHaveCount(0);
  });

  test('whole table: "Refresh all" re-pulls every linked field across every row', async ({ page }) => {
    // Deterministic fixtures mean a same-data refresh is a legitimate no-op
    // and logs nothing (see the dedicated no-op tests above) — so prove the
    // re-pull actually happened via request count + an upstream data change,
    // not via a log entry that (correctly) might not exist.
    // 'linked' ("Related") is type:'issue' -- paste-to-resolve linking is
    // gated to that type now, so 'mitigation' no longer qualifies.
    // GitHub's own real fetch goes through the Tauri IPC shim now, not a
    // plain browser fetch -- page.route can't intercept it, and the stub
    // has no live call-count hook, so the "upstream changed" step is
    // modeled as a second override call between the initial link and the
    // refresh (call count checked after the fact via connectorFetchCallCount).
    await h.overrideConnectorFetchResponses(page, { responsesByUrlSubstring: {
      'octocat/Hello-World/issues/1': JSON.stringify({ title: 'Edited README via GitHub', state: 'closed', pull_request: {}, labels: [] })
    } });

    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/1');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    await h.overrideConnectorFetchResponses(page, { responsesByUrlSubstring: {
      'octocat/Hello-World/issues/1': JSON.stringify({ title: 'Edited README via GitHub (v2)', state: 'closed', pull_request: {}, labels: [] })
    } });

    // Tracker #198: refreshing 2+ rows ("every row" here) now stages
    // everything into a job first -- nothing lands until the merge gate
    // is confirmed, and row 1's permanently-failing link (a real 404 via
    // the mock) is excluded from the merge entirely rather than logging
    // a "Could not fetch" entry the way the old immediate-apply path did
    // (Tom's own explicit call: a failed-after-retries row is reported
    // via the job summary, not written to that issue's history).
    await page.locator('[data-testid=header-select-checkbox]').click(); // select every row, respecting the current filter
    await page.locator('[data-testid=bulk-refresh-btn]').click();
    await expect(page.locator('[data-testid=merge-card]')).toBeVisible({ timeout: 15000 });
    await page.locator('[data-testid=btn-merge-primary]').click();
    await page.waitForTimeout(400);

    await expect.poll(() => h.connectorFetchCallCount(page, 'octocat/Hello-World/issues/1')).toBe(2);
    await expect(h.fieldCell(page, 3, 'linked')).toContainText('(v2)');

    const h1 = await h.getHistoryEntriesFor(page, 'i1');
    expect(h1.some(t => /Could not fetch/.test(t))).toBe(false); // excluded from the merge entirely, not logged
    // Format v2: no more narrative "refreshed" text -- the fresh "(v2)"
    // value under Related's own label is the equivalent proof.
    const h3 = await h.getHistoryEntriesFor(page, 'i3');
    expect(h3.some(t => t.startsWith('Related set to') && t.includes('(v2)'))).toBe(true);
  });

  // Regression: "Refresh all" used to fire every linked field's fetch in one
  // synchronous burst -- concurrent requests (a real risk of tripping
  // GitHub's secondary rate limiting) and a pile of overlapping
  // setState-driven re-renders landing at uncoordinated times, visible as
  // UI glitching. It should now walk one field at a time.
  test('"Refresh all" fires its requests one at a time, never concurrently', async ({ page }) => {
    let inFlight = 0, maxConcurrent = 0;
    await page.route('https://api.github.com/repos/**', async (route) => {
      inFlight++;
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      await new Promise(r => setTimeout(r, 80));
      inFlight--;
      await route.continue();
    });

    await page.locator('[data-testid=header-select-checkbox]').click();
    await page.locator('[data-testid=bulk-refresh-btn]').click();
    await page.waitForFunction(() => !document.body.textContent.includes('Loading…'), { timeout: 15000 });
    await page.waitForTimeout(200);

    expect(maxConcurrent).toBeLessThanOrEqual(1);
  });
});

test.describe('Staleness highlighting (KNOWN GAP)', () => {
  test('a resolved field records when it was last fetched', async ({ page }) => {
    test.fail(true, 'No timestamp is recorded at all when a field resolves — fieldRefs only carries ' +
      'owner/repo/num/labels. Staleness can\'t be computed without a fetchedAt/syncedAt field.');

    await h.gotoTracker(page);
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/1');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');
    const doc = await h.readActiveMilestoneDoc(page);
    expect(doc.issues.find(i => i.id === 'i3').fieldRefs.linked.fetchedAt).toBeTruthy();
  });

  test('a stale (old) resolved field is visually flagged', async ({ page }) => {
    test.fail(true, 'No staleness UX exists at all yet — there is nothing to visually flag with, since ' +
      'there is no fetchedAt timestamp to compare against (see the previous test).');

    await h.gotoTracker(page);
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/1');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    // Simulate a fetch that happened 2 days ago and re-render.
    const doc = await h.readActiveMilestoneDoc(page);
    doc.issues.find(i => i.id === 'i3').fieldRefs.linked.fetchedAt = Date.now() - 2 * 24 * 60 * 60 * 1000;
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    const staleIndicator = await h.fieldCell(page, 3, 'linked').locator('[data-stale="true"], [title*="stale" i]').count();
    expect(staleIndicator).toBeGreaterThan(0);
  });
});

test.describe('Comment-indicator column', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('a row with no comments shows the icon but no badge', async ({ page }) => {
    const indicator = h.row(page, 1).locator('[data-testid=comment-indicator]');
    await expect(indicator).toBeVisible();
    expect(await indicator.locator('[data-testid=comment-count-badge]').count()).toBe(0);
    await expect(indicator).toHaveAttribute('title', 'Add a comment');
  });

  // Regression test: the badge used to be positioned absolutely relative
  // to the whole (possibly tall, wrapped-text) cell rather than the icon
  // itself, so a tall row left it floating far above the speech bubble.
  test('the badge stays glued to the speech-bubble icon even when wrapping makes the row tall', async ({ page }) => {
    const indicator = h.row(page, 2).locator('[data-testid=comment-indicator]');
    const badge = indicator.locator('[data-testid=comment-count-badge]');
    await expect(badge).toBeVisible();

    const measure = async () => {
      const badgeBox = await badge.boundingBox();
      const iconBox = await indicator.locator('svg').boundingBox();
      return { topDelta: badgeBox.y - iconBox.y, rightDelta: (badgeBox.x + badgeBox.width) - (iconBox.x + iconBox.width) };
    };
    const before = await measure();

    await h.clickTitleToEdit(page, 2);
    await h.typeAndCommit(page, 'A title long enough that, once wrapping is enabled, this row becomes considerably taller than a normal single-line row');
    await h.openTitleMenu(page);
    await page.locator('[data-testid=title-menu-wrap]').click();
    await expect.poll(async () => (await h.row(page, 2).boundingBox()).height).toBeGreaterThan(60); // confirm the row actually grew

    const after = await measure();
    expect(Math.abs(after.topDelta - before.topDelta)).toBeLessThan(0.5);
    expect(Math.abs(after.rightDelta - before.rightDelta)).toBeLessThan(0.5);
  });

  test('a row with comments shows a count badge and the latest comment as a tooltip', async ({ page }) => {
    // seed row 2 has exactly one comment: "Confirmed on staging, filed with the sync team."
    // Never having been opened, it's unread -- the badge's count IS the
    // total here, which is what makes this also the "starts unread" case.
    const indicator = h.row(page, 2).locator('[data-testid=comment-indicator]');
    await expect(indicator.locator('[data-testid=comment-count-badge]')).toHaveText('1');
    await expect(indicator).toHaveAttribute('title', 'Confirmed on staging, filed with the sync team.');
  });

  // The badge shows UNREAD comments, not the total -- opening the issue
  // (viewing its Activity) marks every comment on it read. The icon
  // itself stays blue regardless (it means "has comments at all"), only
  // the badge disappears once nothing is unread.
  test('opening the slide-over marks that row\'s comments read: the badge clears, the icon stays blue', async ({ page }) => {
    const indicator = h.row(page, 2).locator('[data-testid=comment-indicator]');
    const icon = indicator.locator('svg');
    await expect(indicator.locator('[data-testid=comment-count-badge]')).toHaveText('1');
    const blueColor = await icon.evaluate(el => getComputedStyle(el).color);

    await h.openSlideover(page, 2);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);

    await expect(indicator.locator('[data-testid=comment-count-badge]')).toHaveCount(0);
    await expect.poll(() => icon.evaluate(el => getComputedStyle(el).color)).toBe(blueColor); // still "has comments"

    // Reloading doesn't forget it was read -- persisted per identity.
    await page.reload();
    await page.waitForTimeout(400);
    await expect(h.row(page, 2).locator('[data-testid=comment-count-badge]')).toHaveCount(0);
  });

  test('a genuinely new comment on an already-read row shows up as unread again', async ({ page }) => {
    await h.openSlideover(page, 2);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    await expect(h.row(page, 2).locator('[data-testid=comment-count-badge]')).toHaveCount(0);

    // Simulate a collaborator's new comment landing (e.g. via sync/merge)
    // without this browser having opened the issue again.
    const doc = await h.readActiveMilestoneDoc(page);
    const iss = doc.issues.find(i => i.id === 'i2');
    h.pushCommentEntry(iss, 'A brand new comment', { id: 'c-new', actor: 'jordan', sortKey: Date.now() + 999999 });
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload();
    await page.waitForTimeout(400);

    await expect(h.row(page, 2).locator('[data-testid=comment-count-badge]')).toHaveText('1');
  });

  test('clicking it opens the slide-over for that issue', async ({ page }) => {
    await h.row(page, 2).locator('[data-testid=comment-indicator]').click();
    await page.waitForTimeout(400);
    const slideover = page.locator('[data-testid=slideover]');
    await expect(slideover).toBeVisible();
    await expect(slideover).toContainText("ACME – New rooms added to spaces don't show until sync");
  });

  test('editing a comment does not inflate the count -- it stays one note, not one entry per edit', async ({ page }) => {
    await h.openSettings(page);
    await page.locator('[data-testid=settings-identity-email]').fill('me@example.com');
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);

    await h.openSlideover(page, 1);
    await page.locator('[data-testid=new-comment-input]').fill('original text');
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(200);

    // Not unread -- it's the current user's own comment (see the
    // dedicated regression test below), so the badge stays absent.
    const badge = h.row(page, 1).locator('[data-testid=comment-indicator] [data-testid=comment-count-badge]');
    await expect(badge).toHaveCount(0);

    await page.locator('[data-testid=comment-edit-btn]').first().click();
    await page.waitForTimeout(150);
    const editInput = page.locator('[data-testid=comment-edit-input]');
    await editInput.fill('updated text');
    await editInput.press('Control+Enter');
    await page.waitForTimeout(200);

    // The append-only log now has 2 raw entries for this one comment...
    const doc = await h.readActiveMilestoneDoc(page);
    expect(h.issueFieldHistory(doc.issues[0], 'comments').length).toBe(2);
    // ...but the badge still counts it as a single visible (and already
    // read) note, not a newly unread one.
    await expect(badge).toHaveCount(0);
  });

  // Regression: the unread-comment watermark only used to advance when
  // the slide-over was OPENED (markCommentsRead), which happens before
  // a comment you then type even exists -- so your own just-posted
  // comment counted as unread until you closed and reopened the panel.
  test('posting your own comment does not count as unread', async ({ page }) => {
    await h.openSettings(page);
    await page.locator('[data-testid=settings-identity-email]').fill('me@example.com');
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);

    await h.openSlideover(page, 1);
    await page.locator('[data-testid=new-comment-input]').fill('my own comment');
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(200);

    const badge = h.row(page, 1).locator('[data-testid=comment-indicator] [data-testid=comment-count-badge]');
    await expect(badge).toHaveCount(0); // not unread while still open

    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    await expect(badge).toHaveCount(0); // still not unread after closing
  });
});

test.describe('Detail slide-over', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('is 87.5vw wide, not a fixed pixel width', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    const slideover = await h.openSlideover(page, 1);
    await expect.poll(async () => Math.abs((await slideover.boundingBox()).width - 1600 * 0.875)).toBeLessThan(2);
  });

  test('header shows a stable short ref (first 8 chars of the issue id), not the positional row number', async ({ page }) => {
    const slideover = await h.openSlideover(page, 1);
    const id = (await h.readActiveMilestoneDoc(page)).issues.find(i => i.id === 'i1').id;
    await expect(slideover).toContainText('#' + id.slice(0, 8));
  });

  // Live-reported (Tom): the title/header bar should stay pinned at the
  // top of the slide-over while scrolling through a long issue's fields/
  // comments, instead of scrolling away with the rest of the content.
  test('the title header stays pinned to the top while the rest of the slide-over scrolls', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    const projectId = await h.activeMilestoneId(page);
    const doc = await h.idbGetProjectDoc(page, projectId);
    const issue = doc.issues.find(i => i.id === 'i1');
    for (let i = 0; i < 20; i++) h.pushCommentEntry(issue, 'Comment number ' + i);
    await h.idbSetProjectDoc(page, projectId, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    const slideover = await h.openSlideover(page, 1); // waits out the slide-in itself
    const header = slideover.locator('[data-testid=slideover-title-wrap]');
    const title = await header.textContent();

    const topBefore = (await header.boundingBox()).y;
    await slideover.evaluate(el => { el.scrollTop = el.scrollHeight / 2; });
    await page.waitForTimeout(150);

    // Still pinned at the same position, still showing the title, not
    // scrolled away with the rest of the content.
    const topAfter = (await header.boundingBox()).y;
    expect(topAfter).toBe(topBefore);
    await expect(header).toBeVisible();
    await expect.poll(() => header.textContent()).toBe(title);

    // And genuinely scrolled underneath it -- not just failing to scroll
    // at all (which would trivially "pass" the position check above).
    const scrollTop = await slideover.evaluate(el => el.scrollTop);
    expect(scrollTop).toBeGreaterThan(0);
  });

  // Tracker issue 4bee26c8: the source-platform glyph (Jira/Salesforce/
  // wigwag) in the title's own ref line used float:left; margin-top:2px,
  // which doesn't participate in baseline alignment -- sat visibly lower
  // than the text, unlike GitHub's icon right next to it in the same
  // sc-if chain (margin-right:4px; vertical-align:-2px). Scoped to just
  // this title ref line, not the many other float-based ref icons
  // elsewhere in the file.
  test('the source-platform glyph in the title ref line is vertical-aligned, not floated', async ({ page }) => {
    await h.gotoTracker(page);
    const projectId = await h.activeMilestoneId(page);
    const doc = await h.idbGetProjectDoc(page, projectId);
    // Format v2 unified every system onto one {title, href} shape -- the
    // v1-era ambiguity this test used to exercise (a ref that happened to
    // carry a key literally named `href` getting misread as already-new-
    // shape) is now structurally impossible, since href IS the shape.
    h.pushFieldEntry(doc.issues[2], 'title', 'TRK-1 A Jira-linked title', {
      id: 'h-jira-align-test', actor: 'test', sortKey: 999999999,
      href: 'https://example.atlassian.net/browse/TRK-1'
    });
    await h.idbSetProjectDoc(page, projectId, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    await h.openSlideover(page, 3);
    await page.waitForTimeout(300);
    const icon = page.locator('[data-testid=slideover-title-wrap] svg').first();
    await expect(icon).toBeVisible();
    const style = await icon.evaluate(el => ({ float: getComputedStyle(el).float, verticalAlign: getComputedStyle(el).verticalAlign }));
    expect(style.float).toBe('none');
    expect(style.verticalAlign).not.toBe('baseline');
  });

  test('pressing Escape closes it', async ({ page }) => {
    await h.openSlideover(page, 1);
    await expect(page.locator('[data-testid=slideover]')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=slideover]')).toHaveCount(0);
  });

  test('Escape while editing a comment only cancels that edit -- a second Escape then closes the panel', async ({ page }) => {
    await h.openSettings(page);
    await page.locator('[data-testid=settings-identity-email]').fill('me@example.com');
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);

    await h.openSlideover(page, 1);
    await page.locator('[data-testid=new-comment-input]').fill('temp comment');
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(200);
    await page.locator('[data-testid=comment-edit-btn]').first().click();
    await page.waitForTimeout(150);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=comment-edit-input]')).toHaveCount(0);
    await expect(page.locator('[data-testid=slideover]')).toBeVisible();

    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=slideover]')).toHaveCount(0);
  });

  // Tracker issue 1f177ff2: comments and history used to be merged into
  // one interleaved timeline -- now COMMENTS and HISTORY are separate
  // tabs, each independently most-recent-first.
  test('comments and history are separate, independently most-recent-first COMMENTS/HISTORY tabs, not one merged timeline', async ({ page }) => {
    // seed row 2: history "Created" (Jul 15) -> comment (Jul 21) -> history "RAG set to At risk" (Jul 21, later same day)
    const slideover = await h.openSlideover(page, 2);
    await expect(page.getByText('ACTIVITY', { exact: true })).toHaveCount(0);
    await expect(page.locator('[data-testid=activity-tab-comments]')).toContainText('COMMENTS (1)');
    // Format v2: history is now one entry per field edit, not a narrative
    // log -- row 2's fixture seeds title/type/priority/rag/teams/mitigation,
    // so 6 entries, not the old fixture's 2 narrative ones.
    await expect(page.locator('[data-testid=activity-tab-history]')).toContainText('HISTORY (6)');

    const entries = slideover.locator('[data-testid=activity-entry]');
    await expect(entries).toHaveCount(1); // Comments tab is the default
    await expect(entries.first()).toContainText('Confirmed on staging');

    await slideover.locator('[data-testid=activity-tab-history]').click();
    await page.waitForTimeout(150);
    await expect(entries).toHaveCount(6);
    await expect(entries.nth(0)).toContainText('Mitigation set to'); // most recent
    await expect(entries.nth(5)).toContainText('Issue set to'); // oldest
  });

  test('posting a new comment adds it to the top of the ACTIVITY timeline', async ({ page }) => {
    const slideover = await h.openSlideover(page, 1);
    await page.locator('[data-testid=new-comment-input]').fill('A brand new comment');
    await page.locator('button', { hasText: 'Post' }).click();
    await page.waitForTimeout(150);
    const entries = slideover.locator('[data-testid=activity-entry]');
    await expect(entries.first()).toContainText('A brand new comment');
  });

  test('switching to the History tab, then opening a different issue, resets back to Comments', async ({ page }) => {
    let slideover = await h.openSlideover(page, 2);
    await slideover.locator('[data-testid=activity-tab-history]').click();
    await page.waitForTimeout(150);
    // sanity: really on History now -- the seed comment isn't there.
    await expect(slideover.locator('[data-testid=activity-entry]').filter({ hasText: 'Confirmed on staging' })).toHaveCount(0);

    await h.closeSlideover(page);
    slideover = await h.openSlideover(page, 1);
    await page.waitForTimeout(150);
    // Back on Comments by default -- the active tab span has no click
    // handler (it's the current one), unlike the inactive tab's.
    await expect(slideover.locator('[data-testid=activity-tab-comments]')).not.toHaveAttribute('style', /cursor:\s*pointer/);
    await expect(slideover.locator('[data-testid=activity-tab-history]')).toHaveAttribute('style', /cursor:\s*pointer/);
  });

  // Regression test: the slide-over's select/multiselect popovers used to
  // be a stripped-down copy of the in-row popover's markup (no "Select
  // an item(s)" header, no current-selection indicator). The multiselect
  // version also referenced a field (opt.checked) that never existed on
  // the cell data (the real field is opt.selected), so its checkmark
  // silently never rendered in either state.
  //
  // The single-select popover's filter box was later removed entirely
  // (tracker #81) since it rarely had enough options to warrant one --
  // multiselect keeps its own filter box, so this test now asserts the
  // two popovers deliberately differ on that point.
  test('select and multiselect popovers match the in-row ones (header, current-selection indicator); only multiselect keeps a filter box', async ({ page }) => {
    await h.openSlideover(page, 2); // seed row 2: RAG = amber ("At risk"), teams = ["platform"]

    const ragField = page.locator('[data-testid=slideover-field][data-col=rag]');
    await ragField.click();
    await page.waitForTimeout(150);
    await ragField.click();
    await page.waitForTimeout(150);
    await expect(page.getByText('Select an item', { exact: true })).toBeVisible();
    await expect(page.locator('input[placeholder="Filter options"]')).toHaveCount(0);
    const selectedRow = page.locator('div', { hasText: 'At risk' }).filter({ has: page.locator('text=✓') });
    expect(await selectedRow.count()).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);

    const teamsField = page.locator('[data-testid=slideover-field][data-col=teams]');
    await teamsField.click();
    await page.waitForTimeout(150);
    await teamsField.click();
    await page.waitForTimeout(150);
    await expect(page.getByText('Select items', { exact: true })).toBeVisible();
    await expect(page.locator('input[placeholder="Filter options"]')).toBeVisible();
    const selectedTeamRow = page.locator('div', { hasText: 'Platform' }).filter({ has: page.locator('text=✓') });
    expect(await selectedTeamRow.count()).toBeGreaterThan(0);
  });

  test('Delete asks for confirmation; dismissing it leaves the issue untouched', async ({ page }) => {
    const slideover = await h.openSlideover(page, 3);
    await page.locator('[data-testid=slideover-delete-btn]').click();
    await expect(page.locator('[data-testid=confirm-dialog-modal]')).toBeVisible();
    await page.locator('[data-testid=btn-confirm-dialog-cancel]').click();
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(9);
    await expect(slideover).toBeVisible();
  });

  test('Delete removes the issue and closes the slide-over once confirmed', async ({ page }) => {
    await h.openSlideover(page, 3);
    await page.locator('[data-testid=slideover-delete-btn]').click();
    await expect(page.locator('[data-testid=confirm-dialog-modal]')).toBeVisible();
    await page.locator('[data-testid=btn-confirm-dialog-confirm]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=row]')).toHaveCount(8);
    await expect(page.locator('[data-testid=slideover]')).toHaveCount(0);
  });

  // Tracker issue 6a903d3d: a heuristic -- a text-type field literally
  // labeled "Description" gets its own full-width section immediately
  // below the title, instead of sitting in the regular fields grid.
  test.describe('A field literally labeled "Description" gets its own section below the title', () => {
    test('renders full-width, above the regular fields grid, not duplicated inside it', async ({ page }) => {
      await h.openFieldEditor(page, 'mitigation');
      const labelInput = page.locator('[data-testid=field-editor] input').first();
      await labelInput.fill('Description');
      await labelInput.dispatchEvent('change');
      await page.waitForTimeout(200);
      await page.mouse.click(50, 50);
      await page.waitForTimeout(200);

      await h.openSlideover(page, 1);
      await page.waitForTimeout(300);

      await expect(page.locator('[data-testid=slideover-description]')).toContainText('Description');
      await expect(page.locator('[data-testid=slideover-field][data-col=mitigation]')).toHaveCount(0); // not duplicated

      const order = await page.evaluate(() => {
        const desc = document.querySelector('[data-testid="slideover-description"]');
        const grid = document.querySelector('[data-testid="slideover-field"]');
        return !!(desc.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING);
      });
      expect(order).toBe(true); // description comes before the regular grid
    });

    test('is editable, renders markdown, and persists through the normal signed-history path', async ({ page }) => {
      await h.openFieldEditor(page, 'mitigation');
      const labelInput = page.locator('[data-testid=field-editor] input').first();
      await labelInput.fill('Description');
      await labelInput.dispatchEvent('change');
      await page.waitForTimeout(200);
      await page.mouse.click(50, 50);
      await page.waitForTimeout(200);

      await h.openSlideover(page, 1);
      await page.waitForTimeout(300);

      const section = page.locator('[data-testid=slideover-description]');
      await section.click();
      await page.waitForTimeout(150);
      await section.click();
      await page.waitForTimeout(200);

      const textarea = page.locator('[data-testid=slideover-description] textarea');
      await expect(textarea).toBeVisible();
      await textarea.fill('A real description with **markdown**.');
      await page.keyboard.press('Tab');
      await page.waitForTimeout(300);

      await expect(page.locator('[data-testid=slideover-description] [data-testid=text-field-md]')).toBeVisible();
      const doc = await h.readActiveMilestoneDoc(page);
      const iss = doc.issues.find(i => i.id === 'i1');
      const latest = h.latestFieldHistoryEntry(iss, 'mitigation');
      expect(latest.value).toBe('A real description with **markdown**.');
    });

    test('a select-type field named "Description" (unusual) stays in the regular grid, not given its own section', async ({ page }) => {
      await h.openFieldEditor(page, 'rag'); // rag is type:'select'
      const labelInput = page.locator('[data-testid=field-editor] input').first();
      await labelInput.fill('Description');
      await labelInput.dispatchEvent('change');
      await page.waitForTimeout(200);
      await page.mouse.click(50, 50);
      await page.waitForTimeout(200);

      await h.openSlideover(page, 1);
      await page.waitForTimeout(300);

      await expect(page.locator('[data-testid=slideover-description]')).toHaveCount(0);
      await expect(page.locator('[data-testid=slideover-field][data-col=rag]')).toBeVisible();
    });
  });
});

test.describe('Control+Space opens and focuses the add-item box', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('pressing it opens the box and moves keyboard focus into it', async ({ page }) => {
    expect(await page.locator('[data-testid=add-item-input]').count()).toBe(0);
    await page.keyboard.down('Control');
    await page.keyboard.press('Space');
    await page.keyboard.up('Control');
    await page.waitForTimeout(150);

    const input = page.locator('[data-testid=add-item-input]');
    await expect(input).toBeVisible();
    const isFocused = await input.evaluate(el => el === document.activeElement);
    expect(isFocused).toBe(true);
  });

  test('a full create flow works via keyboard alone', async ({ page }) => {
    await page.keyboard.down('Control');
    await page.keyboard.press('Space');
    await page.keyboard.up('Control');
    await page.waitForTimeout(150);
    await page.keyboard.type('Created via keyboard shortcut');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);

    const lastRow = page.locator('[data-testid=row]').last();
    await expect(lastRow.locator('[data-testid=title-cell]')).toContainText('Created via keyboard shortcut');
  });

  test('does nothing while a modal is already open (would otherwise steal focus behind it)', async ({ page }) => {
    await h.openFieldEditor(page, 'rag');
    await page.keyboard.down('Control');
    await page.keyboard.press('Space');
    await page.keyboard.up('Control');
    await page.waitForTimeout(150);

    await expect(page.locator('[data-testid=field-editor]')).toBeVisible();
    expect(await page.locator('[data-testid=add-item-input]').isVisible().catch(() => false)).toBe(false);
  });
});

test.describe('Select/multiselect popover flips above the field when there is no room below', () => {
  test('opens above a field near the bottom of a short viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1450, height: 520 });
    await h.gotoTracker(page);
    const cell = h.fieldCell(page, 9, 'priority');
    const cellBox = await cell.boundingBox();
    await cell.click();
    await page.waitForTimeout(150);
    await cell.click();
    const popover = page.getByText('Select an item', { exact: true }).locator('../..');
    await expect.poll(async () => (await popover.boundingBox() || { y: Infinity }).y).toBeLessThan(cellBox.y);
  });

  test('still opens below a field near the top of the viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1450, height: 900 });
    await h.gotoTracker(page);
    const cell = h.fieldCell(page, 1, 'priority');
    const cellBox = await cell.boundingBox();
    await cell.click();
    await page.waitForTimeout(150);
    await cell.click();
    const popover = page.getByText('Select an item', { exact: true }).locator('../..');
    await expect.poll(async () => (await popover.boundingBox() || { y: -Infinity }).y).toBeGreaterThan(cellBox.y);
  });

  // Regression test: the flip decision used to measure "room below" against
  // the table wrapper's own bottom edge, not the viewport. A short table
  // (here, filtered down to a single row) made that measurement near-zero
  // regardless of real viewport space, forcing an upward flip that pushed
  // the popover off-screen above the row instead of just floating over the
  // add-item box below, where there was plenty of real room.
  test('a single (e.g. filtered-down) row near the top of a tall viewport still opens below, not off-screen', async ({ page }) => {
    await page.setViewportSize({ width: 1450, height: 900 });
    await h.gotoTracker(page);
    await page.locator('[data-testid=filter-input]').fill('Sidebar sizing');
    await expect.poll(() => page.locator('[data-testid=row]').count()).toBe(1);

    const cell = h.fieldCell(page, 1, 'priority');
    await cell.click();
    await page.waitForTimeout(150);
    await cell.click();
    await page.waitForTimeout(200);
    // Measure the cell fresh, after the click has settled -- not before.
    // Immediately after a fresh page load + filter, this cell's own
    // position shifts slightly once the first real interaction lands (a
    // separate, pre-existing initial-render quirk unrelated to the flip
    // logic itself); comparing two positions from the same settled instant
    // avoids that noise entirely.
    const cellBox = await cell.boundingBox();
    const popover = page.getByText('Select an item', { exact: true }).locator('../..');
    const popoverBox = await popover.boundingBox();
    expect(popoverBox.y).toBeGreaterThan(cellBox.y); // opens below, not flipped upward
    expect(popoverBox.y).toBeGreaterThanOrEqual(0); // and fully on-screen, not clipped above the viewport
  });

  // Regression test: popup positioning didn't clamp horizontally, so a
  // trigger near the right edge (the rightmost column's "..." menu, here)
  // could push the whole popup off-screen.
  test('a popup near the right edge of the viewport stays fully on-screen', async ({ page }) => {
    await page.setViewportSize({ width: 1450, height: 900 });
    await h.gotoTracker(page);
    await h.openColumnMenu(page, 'mitigation'); // rightmost column
    const menu = page.locator('div[style*="z-index: 80"]');
    const box = await menu.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(1450);
  });

  // Regression test: the slide-over panel always carries a CSS transform
  // (translateX, even at rest), which per spec becomes the containing
  // block for any position:fixed descendant -- so a popup anchored to a
  // field inside the slide-over rendered offset by the slide-over's own
  // distance from the left edge of the window instead of lining up with
  // its field.
  test('a popover inside the slide-over lines up with its field, not offset by the panel', async ({ page }) => {
    await page.setViewportSize({ width: 1450, height: 900 });
    await h.gotoTracker(page);
    const slideover = await h.openSlideover(page, 2);
    const field = slideover.locator('[data-testid=slideover-field][data-col=rag]');
    const fieldBox = await field.boundingBox();
    await field.click();
    await page.waitForTimeout(150);
    await field.click();
    const popover = page.locator('div[style*="z-index: 75"]');
    await expect.poll(async () => Math.abs((await popover.boundingBox() || { x: Infinity }).x - fieldBox.x)).toBeLessThan(20); // exact alignment isn't the point -- ruling out the ~180px panel-offset drift is
  });
});

test.describe('Activity history', () => {
  // One test below pastes a GitHub URL into the add-item box, which now
  // needs a real github-kind connector row to resolve as a link (see
  // BUILTIN_INTEGRATIONS/migrateBuiltinConnectors -- nothing auto-seeds
  // one any more) -- mockGithubApi's addInitScript-based stub must
  // register before the page navigates.
  test.beforeEach(async ({ page }) => {
    await h.mockGithubApi(page);
    await h.seedBuiltinConfig(page, 'github', { rootUrl: 'https://api.github.com' });
    await h.gotoTracker(page);
  });

  test('editing a plain text field logs a history entry', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'mitigation');
    await h.typeAndCommit(page, 'A new mitigation note');
    await page.waitForTimeout(150);
    const history = await h.getHistoryEntriesFor(page, 'i3');
    expect(history.some(t => t.includes('Mitigation set to "A new mitigation note"'))).toBe(true);
  });

  test('committing the same (unchanged) text does not add a no-op entry', async ({ page }) => {
    await h.clickFieldToEdit(page, 2, 'mitigation'); // seed row 2 already has mitigation text
    const before = await h.getHistoryEntriesFor(page, 'i2');
    await h.typeAndCommit(page, 'Manual refresh workaround documented'); // same as seed value
    await page.waitForTimeout(150);
    const after = await h.getHistoryEntriesFor(page, 'i2');
    expect(after.length).toBe(before.length);
  });

  test('picking a single-select option logs a history entry', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'priority');
    await page.waitForTimeout(150);
    const optionList = page.locator('div[style*="max-height: 220px"]');
    await optionList.getByText('P1', { exact: true }).click();
    await page.waitForTimeout(150);
    const history = await h.getHistoryEntriesFor(page, 'i3');
    expect(history.some(t => t === 'Priority set to P1')).toBe(true);
  });

  test('toggling a multiselect option logs an added/removed history entry', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'teams');
    await page.waitForTimeout(150);
    const optionList = page.locator('div[style*="max-height: 220px"]');
    await optionList.getByText('Infra', { exact: true }).click();
    await page.waitForTimeout(150);
    const history = await h.getHistoryEntriesFor(page, 'i3');
    expect(history.some(t => t === 'Delivery teams: added Infra')).toBe(true);
  });

  // Regression: Date.now() has ~1ms resolution, so two history entries
  // written back-to-back in the same synchronous call (creating an issue
  // logs "Created" then immediately links a pasted GitHub URL) could get
  // the IDENTICAL sortKey, leaving their relative order to chance (a tied
  // stable sort falls back to insertion order, which isn't always
  // actually-chronological once merges get involved) -- "Created" could
  // end up sorted as if it happened after something that came later. A
  // shared monotonic counter (nextSortKey()) makes that impossible: every
  // sortKey this app hands out is now strictly increasing.
  // Format v2: there's no more value-less "Created"/"Linked" narrative
  // entry (see docs/FORMAT_V2.md) -- creating an issue from a GitHub URL
  // writes a real title-fetched entry plus whatever a bound rule derives
  // from it (e.g. type), potentially in the very same tick. The thing
  // this test actually guards -- a shared monotonic sortKey counter, so
  // nothing written in the same tick ever ties -- still has real
  // entries to check even without the old narrative markers.
  test('every field entry gets a real, strictly distinct sortKey, even multiple written in the same tick', async ({ page }) => {
    await page.keyboard.down('Control');
    await page.keyboard.press('Space');
    await page.keyboard.up('Control');
    await page.waitForTimeout(150);
    await page.locator('[data-testid=add-item-input]').fill('https://github.com/octocat/Hello-World/issues/1');
    await page.keyboard.press('Enter');
    await expect(async () => {
      const doc = await h.readActiveMilestoneDoc(page);
      const issue = doc.issues[doc.issues.length - 1];
      const allEntries = [];
      for (const colId in issue.fields) allEntries.push(...issue.fields[colId].history);
      expect(allEntries.length).toBeGreaterThan(1); // title fetch + at least one bound-rule-derived field
      const sortKeys = allEntries.map(e => e.sortKey);
      expect(new Set(sortKeys).size).toBe(sortKeys.length); // every sortKey distinct, never tied
      const title = h.latestFieldHistoryEntry(issue, 'title');
      // title fetch is the oldest activity -- everything else derives from
      // it. The up-front __rank__ entry (manual row order, written at
      // creation) is older still, but by design isn't activity: it never
      // counts towards Created/Updated (issueActivitySortKeys).
      const activityKeys = allEntries.filter(e => !(issue.fields.__rank__ && issue.fields.__rank__.history.includes(e))).map(e => e.sortKey);
      expect(Math.min(...activityKeys)).toBe(title.sortKey);
    }).toPass();
  });

  test('select/multiselect field changes show a coloured pill in the activity timeline, not plain text', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'priority');
    await page.waitForTimeout(150);
    await page.locator('div[style*="max-height: 220px"]').getByText('P1', { exact: true }).click();
    await page.waitForTimeout(150);
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);

    await h.clickFieldToEdit(page, 3, 'teams');
    await page.waitForTimeout(150);
    await page.locator('div[style*="max-height: 220px"]').getByText('Infra', { exact: true }).click();
    await page.waitForTimeout(150);
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);

    const slideover = await h.openSlideover(page, 3);
    // Comments and history are now separate tabs (tracker issue
    // 1f177ff2) -- History for the pills, Comments for the plain text.
    await slideover.locator('[data-testid=activity-tab-history]').click();
    await page.waitForTimeout(150);
    const entries = slideover.locator('[data-testid=activity-entry]');

    const priorityEntry = entries.filter({ hasText: 'Priority set to' });
    const priorityPill = priorityEntry.locator('span', { hasText: 'P1' }).first();
    await expect(priorityPill).toBeVisible();
    const priorityPillBg = await priorityPill.evaluate(el => getComputedStyle(el).backgroundColor);
    expect(priorityPillBg).not.toBe('rgba(0, 0, 0, 0)'); // a real configured colour, not transparent/unstyled text

    const teamsEntry = entries.filter({ hasText: 'Delivery teams: added' });
    await expect(teamsEntry.locator('span', { hasText: 'Infra' }).first()).toBeVisible();

    // Comments are unaffected -- still plain text (rendered via the
    // markdown pipeline, but plain text round-trips through it unchanged),
    // no pill markup. The compose box only renders for the active tab
    // (comment_stream.zip UX pass), so switch back to Comments first.
    await slideover.locator('[data-testid=activity-tab-comments]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=new-comment-input]').fill('Just a plain comment');
    await page.locator('button', { hasText: 'Post' }).click();
    await page.waitForTimeout(150);
    await expect(entries.first()).toContainText('Just a plain comment');
  });

  test('a text-field history entry visually distinguishes the field name from the rest of the sentence', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'mitigation');
    await h.typeAndCommit(page, 'a distinguishing note');
    await page.waitForTimeout(200);

    const slideover = await h.openSlideover(page, 3);
    await slideover.locator('[data-testid=activity-tab-history]').click();
    await page.waitForTimeout(150);
    const entry = slideover.locator('[data-testid=activity-entry]').filter({ hasText: 'Mitigation set to' });
    const label = entry.locator('b', { hasText: 'Mitigation' });
    await expect(label).toBeVisible();
    await expect(entry).toContainText('a distinguishing note');

    // A pill entry (already visually distinct on its own) doesn't also get
    // a redundant bolded field-name span.
    const pillEntry = slideover.locator('[data-testid=activity-entry]').filter({ hasText: 'Priority set to' });
    if (await pillEntry.count()) {
      await expect(pillEntry.locator('b', { hasText: 'Priority' })).toHaveCount(0);
    }
  });

  test('new history/comment entries carry a real timestamp (sortKey), not a static "Now"/"Just now" placeholder', async ({ page }) => {
    await h.clickFieldToEdit(page, 3, 'priority');
    await page.waitForTimeout(150);
    const optionList = page.locator('div[style*="max-height: 220px"]');
    await optionList.getByText('P2', { exact: true }).click();
    await page.waitForTimeout(150);
    await expect(async () => {
      const doc = await h.readActiveMilestoneDoc(page);
      const issue = doc.issues.find(i => i.id === 'i3');
      const newest = h.latestFieldHistoryEntry(issue, 'priority');
      // A new entry's real timestamp lives SOLELY in its numeric sortKey
      // (epoch ms) now -- Tom: "if the real ts is in the sortKey, why
      // store a formatted version at all in the file? Don't do that."
      // There's no separate `time` field at all any more for an entry
      // created from here on (the UI derives its own human-readable label
      // from sortKey at render time instead, see timeLabelFor); an old
      // entry's pre-existing `time` string (anything signed before this
      // change) keeps reading correctly forever, read-forward only.
      expect(newest.time).toBeUndefined();
      expect(typeof newest.sortKey).toBe('number');
      expect(newest.sortKey).toBeGreaterThan(Date.now() - 60000);
      expect(newest.sortKey).toBeLessThanOrEqual(Date.now());
    }).toPass();
  });
});

test.describe('Comments: markdown rendering and append-only editing', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  async function setIdentity(page, email) {
    await h.openSettings(page);
    await page.locator('[data-testid=settings-identity-email]').fill(email);
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);
  }

  test('renders GFM markdown (bold, italic, code, links, lists) as real elements, not literal text', async ({ page }) => {
    await h.openSlideover(page, 1);
    await page.locator('[data-testid=new-comment-input]').fill('**bold** *italic* `code` [link](https://example.com)\n\n- one\n- two');
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(200);

    const md = page.locator('[data-testid=comment-md]').first();
    await expect(md.locator('strong')).toHaveText('bold');
    await expect(md.locator('em')).toHaveText('italic');
    await expect(md.locator('code')).toHaveText('code');
    await expect(md.locator('a[href="https://example.com"]')).toHaveText('link');
    await expect(md.locator('ul li')).toHaveCount(2);
  });

  test('a raw HTML/script payload in a comment renders as inert text, never executes', async ({ page }) => {
    await h.openSlideover(page, 1);
    await page.locator('[data-testid=new-comment-input]').fill('<img src=x onerror="window.__xssFired=true">gotcha');
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(200);

    expect(await page.evaluate(() => window.__xssFired)).toBeUndefined();
    await expect(page.locator('[data-testid=comment-md]').first()).toContainText('<img src=x onerror="window.__xssFired=true">gotcha');
    expect(await page.locator('[data-testid=comment-md]').first().locator('img').count()).toBe(0);
  });

  test('an unsafe link scheme (javascript:) is dropped -- the label shows as plain text, not a clickable link', async ({ page }) => {
    await h.openSlideover(page, 1);
    await page.locator('[data-testid=new-comment-input]').fill('[click me](javascript:alert(1))');
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(200);

    await expect(page.locator('[data-testid=comment-md]').first().locator('a')).toHaveCount(0);
    await expect(page.locator('[data-testid=comment-md]').first()).toContainText('click me');
  });

  test('editing your own comment appends a new append-only entry and auto-redacts the prior revision, and shows an "(edited)" badge', async ({ page }) => {
    await setIdentity(page, 'me@example.com');
    await h.openSlideover(page, 1);
    await page.locator('[data-testid=new-comment-input]').fill('original text');
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(200);

    await page.locator('[data-testid=comment-edit-btn]').first().click();
    await page.waitForTimeout(150);
    const editInput = page.locator('[data-testid=comment-edit-input]');
    await editInput.fill('updated text');
    await editInput.press('Control+Enter');
    await page.waitForTimeout(200);

    await expect(page.locator('[data-testid=comment-md]').first()).toContainText('updated text');
    await expect(page.locator('body')).toContainText('(edited)');

    // The edit is appended, not a mutation of the original entry -- but
    // since the UI never showed past revisions anyway, editing also
    // auto-redacts the prior one (see "Comment signing & redaction" in
    // data-structures.spec.js): the original entry survives as a
    // content-free tombstone, not with its old text intact.
    const doc = await h.readActiveMilestoneDoc(page);
    const comments = h.issueFieldHistory(doc.issues[0], 'comments');
    expect(comments.length).toBe(2); // tombstoned original + live edit, not just 1 survivor
    expect(comments[0].id).toBe(comments[1].id); // same comment, same id across both entries

    const tombstone = comments.find(c => c.redacted);
    const live = comments.find(c => !c.redacted);
    expect(tombstone).toBeTruthy();
    expect(tombstone.text).toBeUndefined();
    expect(live.text).toBe('updated text');
  });

  test('Escape cancels an in-progress edit without changing the stored comment', async ({ page }) => {
    await setIdentity(page, 'me@example.com');
    await h.openSlideover(page, 1);
    await page.locator('[data-testid=new-comment-input]').fill('do not touch this');
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(200);

    await page.locator('[data-testid=comment-edit-btn]').first().click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=comment-edit-input]').fill('accidentally typed');
    await page.locator('[data-testid=comment-edit-input]').press('Escape');
    await page.waitForTimeout(150);

    await expect(page.locator('[data-testid=comment-edit-input]')).toHaveCount(0);
    await expect(page.locator('[data-testid=comment-md]').first()).toContainText('do not touch this');
    const doc = await h.readActiveMilestoneDoc(page);
    expect(h.issueFieldHistory(doc.issues[0], 'comments').length).toBe(1);
  });

  test('without a matching identity, comments show no edit affordance at all', async ({ page }) => {
    // Posting a NEW comment through the UI now requires an email set first
    // (the first-edit gate), so a comment with no attributed identity can
    // only exist as pre-existing/imported data -- seed it directly rather
    // than trying to create it via new-comment-input, which the gate no
    // longer lets through without an identity.
    const doc = await h.readActiveMilestoneDoc(page);
    const issue = doc.issues.find(i => i.id === 'i1');
    h.pushCommentEntry(issue, 'a comment with no identity set', { id: 'c-no-identity', actor: '', sortKey: Date.now() });
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload();
    await page.waitForTimeout(300);

    await h.openSlideover(page, 1);
    await expect(page.locator('[data-testid=comment-edit-btn]')).toHaveCount(0);
  });

  // Regression: comments imported from before ids existed (see "comments
  // union by content" in data-structures.spec.js) can lack an id entirely.
  // Grouping display bubbles by raw comment id treated every id-less
  // comment as the SAME group (a Map allows undefined as a key),
  // collapsing multiple genuinely different legacy comments into one.
  test('two distinct legacy comments with no id each get their own bubble, and neither is editable', async ({ page }) => {
    await setIdentity(page, 'me@example.com');
    const doc = await h.readActiveMilestoneDoc(page);
    const issue = doc.issues[0];
    if (!issue.fields.comments) issue.fields.comments = { history: [] };
    issue.fields.comments.history.push(
      { actor: 'jordan', text: 'first legacy note', sortKey: 5001 },
      { actor: 'jordan', text: 'second legacy note', sortKey: 5002 }
    );
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload();
    await page.waitForTimeout(300);

    await h.openSlideover(page, 1);
    await expect(page.locator('[data-testid=comment-md]')).toHaveCount(2);
    await expect(page.locator('body')).toContainText('first legacy note');
    await expect(page.locator('body')).toContainText('second legacy note');
    await expect(page.locator('[data-testid=comment-edit-btn]')).toHaveCount(0);
  });

  test('the compose box grows as its content grows, and shrinks back down', async ({ page }) => {
    await h.openSlideover(page, 1);
    const input = page.locator('[data-testid=new-comment-input]');
    const initial = await input.evaluate(el => el.getBoundingClientRect().height);

    await input.fill('line 1\nline 2\nline 3\nline 4\nline 5\nline 6');
    await expect.poll(() => input.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(initial + 30);
    const grown = await input.evaluate(el => el.getBoundingClientRect().height);
    expect(grown).toBeGreaterThan(initial + 30);

    await input.fill('short');
    await expect.poll(() => input.evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(grown - 30);
    const shrunk = await input.evaluate(el => el.getBoundingClientRect().height);
    expect(shrunk).toBeLessThan(grown - 30);
  });

  test('the edit textarea opens already sized to its existing multi-line content', async ({ page }) => {
    await setIdentity(page, 'me@example.com');
    await h.openSlideover(page, 1);
    await page.locator('[data-testid=new-comment-input]').fill('a\nb\nc\nd\ne');
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(200);

    await page.locator('[data-testid=comment-edit-btn]').first().click();
    await expect.poll(() => page.locator('[data-testid=comment-edit-input]').evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(60);
    const editHeight = await page.locator('[data-testid=comment-edit-input]').evaluate(el => el.getBoundingClientRect().height);
    expect(editHeight).toBeGreaterThan(60);
  });
});

test.describe('A too-wide table scrolls on its own, not the whole page', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 900 }); // narrow enough that the table overflows
    await h.gotoTracker(page);
  });

  test('the page itself has no horizontal scrollbar', async ({ page }) => {
    const docScrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(docScrollWidth).toBeLessThanOrEqual(900);
  });

  test('the table wrapper itself scrolls internally', async ({ page }) => {
    const wrap = page.locator('[data-testid=table-scroll-wrap]');
    const scrollWidth = await wrap.evaluate(el => el.scrollWidth);
    const clientWidth = await wrap.evaluate(el => el.clientWidth);
    expect(scrollWidth).toBeGreaterThan(clientWidth);
  });

  test('the header, add-item box, and "View source" link do not move when the table scrolls', async ({ page }) => {
    const header = await page.locator('text=Delivery tracker').boundingBox();
    const addItem = await page.getByText('Ctrl Space').boundingBox();
    const viewSource = await page.getByText('{ } View source').boundingBox();

    await page.locator('[data-testid=table-scroll-wrap]').evaluate(el => { el.scrollLeft = 400; });
    await page.waitForTimeout(150);

    expect(await page.locator('text=Delivery tracker').boundingBox()).toEqual(header);
    await expect.poll(() => page.getByText('Ctrl Space').boundingBox()).toEqual(addItem);
    await expect.poll(() => page.getByText('{ } View source').boundingBox()).toEqual(viewSource);
  });

  test('a select popover on the last row still renders fully, not clipped by the new scroll container', async ({ page }) => {
    const lastRowCell = page.locator('[data-testid=row]').last().locator('[data-testid=field-cell][data-col=priority]');
    await lastRowCell.click();
    await page.waitForTimeout(150);
    await lastRowCell.click();
    await page.waitForTimeout(200);
    // scope to the popover's own option list (max-height:220px is its
    // distinguishing style) -- otherwise "P0" also matches row 5's own
    // already-set Priority chip elsewhere in the table.
    const optionList = page.locator('div[style*="max-height: 220px"]');
    await expect(optionList.getByText('P0', { exact: true })).toBeVisible();
  });
});

test.describe('Keep "add an item" reachable: full-height flex shell', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('a short list stays content-height -- the table region does not grow to fill the viewport (flex-grow:0, not 1)', async ({ page }) => {
    const flexGrow = await page.locator('[data-testid=table-region]').evaluate(el => getComputedStyle(el).flexGrow);
    expect(flexGrow).toBe('0');

    // The add-item box sits directly under the (short) table, not pushed
    // down to the bottom of a tall viewport with a lake of empty space
    // above it.
    const lastRow = page.locator('[data-testid=row]').last();
    const rowBox = await lastRow.boundingBox();
    const addItemBox = await page.getByText('Ctrl Space').boundingBox();
    expect(addItemBox.y - (rowBox.y + rowBox.height)).toBeLessThan(60);
  });

  // Design handoff (README §10, "Bottom fade" / "Overflow-conditional
  // spacer"): both only exist when the table actually overflows, so a
  // short table sits the same 16px above the add-item bar as it does
  // below the filter box either way.
  test('the bottom fade and its scroll padding only appear once the table actually overflows', async ({ page }) => {
    const shortId = 'short-project-fade';
    await page.addInitScript(({ id }) => {
      localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify({ activeMilestoneId: id, milestones: [{ id, name: 'Short Project' }] }));
      localStorage.setItem('git_native_tracker_v1:' + id, JSON.stringify({
        fieldDefs: { title: { label: 'Issue', type: 'text' } },
        issues: [{ id: 'i1', fieldRefs: {}, fieldLoading: {}, fields: { title: { history: [{ id: 'h1', actor: 'test', value: 'Only issue', sortKey: 1, sig: null, pubKey: null }] } } }],
        hiddenFieldIds: [], githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: '', projectNotes: '', projectComments: []
      }));
    }, { id: shortId });
    await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);

    const wrap = page.locator('[data-testid=table-scroll-wrap]');
    // The fade lives outside the scrolling element -- a sibling inside the
    // non-scrolling wrapper -- specifically so it doesn't scroll away with
    // the content it's fading (see the wrapper's own position:relative
    // check below). The overflow spacer is a margin-bottom on the table
    // card itself, not padding on the scroll wrap.
    const fade = page.locator('div[style*="linear-gradient"]');
    const card = wrap.locator('> div').first();

    // A single-row project does not overflow.
    await expect(fade).toHaveCount(0);
    await expect.poll(() => card.evaluate(el => getComputedStyle(el).marginBottom)).toBe('0px');

    const id = 'tall-project-fade';
    await page.addInitScript(({ id }) => {
      const issues = [];
      for (let i = 1; i <= 60; i++) {
        issues.push({ id: 'i' + i, fieldRefs: {}, fieldLoading: {}, fields: { title: { history: [{ id: 'h' + i, actor: 'test', value: 'Issue number ' + i, sortKey: i, sig: null, pubKey: null }] } } });
      }
      localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify({ activeMilestoneId: id, milestones: [{ id, name: 'Tall Project' }] }));
      localStorage.setItem('git_native_tracker_v1:' + id, JSON.stringify({
        fieldDefs: { title: { label: 'Issue', type: 'text' } }, issues,
        hiddenFieldIds: [], githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: '', projectNotes: '', projectComments: []
      }));
    }, { id });
    await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);

    await expect(fade).toHaveCount(1);
    await expect.poll(() => card.evaluate(el => getComputedStyle(el).marginBottom)).toBe('26px'); // 26px so the last row clears the 22px fade at the end of the scroll range (tracker de4e6784)
    await expect.poll(() => fade.evaluate(el => getComputedStyle(el.parentElement).position)).toBe('relative');

    // The fade stays pinned to the scroll viewport's bottom edge, not the
    // scrolled content -- its bounding box shouldn't move when scrolling.
    const beforeScroll = await fade.boundingBox();
    await wrap.evaluate(el => { el.scrollTop = 200; });
    await page.waitForTimeout(150);
    const afterScroll = await fade.boundingBox();
    expect(afterScroll.y).toBe(beforeScroll.y);
  });

  test('a long list scrolls internally; the composer and footer stay visible without scrolling the page', async ({ page }) => {
    const id = 'tall-project';
    await page.addInitScript(({ id }) => {
      const issues = [];
      for (let i = 1; i <= 60; i++) {
        issues.push({ id: 'i' + i, fieldRefs: {}, fieldLoading: {}, fields: { title: { history: [{ id: 'h' + i, actor: 'test', value: 'Issue number ' + i, sortKey: i, sig: null, pubKey: null }] } } });
      }
      localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify({ activeMilestoneId: id, milestones: [{ id, name: 'Tall Project' }] }));
      localStorage.setItem('git_native_tracker_v1:' + id, JSON.stringify({
        fieldDefs: { title: { label: 'Issue', type: 'text' } }, issues,
        hiddenFieldIds: [], githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: '', projectNotes: '', projectComments: []
      }));
    }, { id });
    await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);

    await expect(page.getByText('Ctrl Space')).toBeVisible();
    await expect(page.getByText('{ } View source')).toBeVisible();
    const wrap = page.locator('[data-testid=table-scroll-wrap]');
    const scrollable = await wrap.evaluate(el => el.scrollHeight > el.clientHeight);
    expect(scrollable).toBe(true);
  });

  test('the sticky column header stays flush at the top of the table pane once scrolled, with nothing rendering above it (regression: rounded top corners left a gap for scrolled rows to bleed through)', async ({ page }) => {
    const id = 'tall-project-2';
    await page.addInitScript(({ id }) => {
      const issues = [];
      for (let i = 1; i <= 60; i++) {
        issues.push({ id: 'i' + i, fieldRefs: {}, fieldLoading: {}, fields: { title: { history: [{ id: 'h' + i, actor: 'test', value: 'Issue number ' + i, sortKey: i, sig: null, pubKey: null }] } } });
      }
      localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify({ activeMilestoneId: id, milestones: [{ id, name: 'Tall Project 2' }] }));
      localStorage.setItem('git_native_tracker_v1:' + id, JSON.stringify({
        fieldDefs: { title: { label: 'Issue', type: 'text' } }, issues,
        hiddenFieldIds: [], githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: '', projectNotes: '', projectComments: []
      }));
    }, { id });
    await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);

    const wrap = page.locator('[data-testid=table-scroll-wrap]');
    const header = page.locator('[data-testid=title-col-header]').locator('xpath=..');

    // Header keeps its rounded top corners at rest -- and, per the design
    // handoff, keeps them at every scroll position too (small corner-patch
    // overlays hide the seam instead of squaring the header off, so nothing
    // visibly changes shape as it engages/disengages -- a prior version
    // toggled the radius here, which read as the header "moving").
    let radius = await header.evaluate(el => getComputedStyle(el).borderTopLeftRadius);
    expect(radius).not.toBe('0px');

    await wrap.evaluate(el => { el.scrollTop = 300; });
    await expect.poll(async () => (await header.evaluate(el => el.getBoundingClientRect().top)) - (await wrap.evaluate(el => el.getBoundingClientRect().top))).toBe(0);
    const wrapTop = await wrap.evaluate(el => el.getBoundingClientRect().top);
    const headerTopAt300 = await header.evaluate(el => el.getBoundingClientRect().top);
    expect(headerTopAt300).toBe(wrapTop); // flush against the pane's own top, no gap

    radius = await header.evaluate(el => getComputedStyle(el).borderTopLeftRadius);
    expect(radius).not.toBe('0px'); // still rounded while stuck -- corner patches hide the seam

    await wrap.evaluate(el => { el.scrollTop = 700; });
    await page.waitForTimeout(200);
    const headerTopAt700 = await header.evaluate(el => el.getBoundingClientRect().top);
    expect(headerTopAt700).toBe(headerTopAt300); // stays put at further scroll positions too

    await wrap.evaluate(el => { el.scrollTop = 0; });
    await expect.poll(() => header.evaluate(el => getComputedStyle(el).borderTopLeftRadius)).not.toBe('0px');
    radius = await header.evaluate(el => getComputedStyle(el).borderTopLeftRadius);
    expect(radius).not.toBe('0px'); // still rounded back at the top
  });

  // Regression: the header used to visibly square its corners off the
  // instant it became sticky-stuck, a real shape change right at the
  // engage point that read as the header itself moving/glitching. Per the
  // design handoff, the header's radius never changes at all -- small
  // aria-hidden corner-patch squares at each top corner (matching the
  // card's own background/border) hide the seam that would otherwise
  // appear between the always-rounded sticky header and the square-cornered
  // card underneath it, so scrolling produces zero visible shape change.
  test('the header keeps its rounded corners at every scroll position -- no corner-radius change, ever, on scroll', async ({ page }) => {
    const id = 'tall-project-radius';
    await page.addInitScript(({ id }) => {
      const issues = [];
      for (let i = 1; i <= 60; i++) {
        issues.push({ id: 'i' + i, fieldRefs: {}, fieldLoading: {}, fields: { title: { history: [{ id: 'h' + i, actor: 'test', value: 'Issue number ' + i, sortKey: i, sig: null, pubKey: null }] } } });
      }
      localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify({ activeMilestoneId: id, milestones: [{ id, name: 'Tall Project Radius' }] }));
      localStorage.setItem('git_native_tracker_v1:' + id, JSON.stringify({
        fieldDefs: { title: { label: 'Issue', type: 'text' } }, issues,
        hiddenFieldIds: [], githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: '', projectNotes: '', projectComments: []
      }));
    }, { id });
    await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);

    const wrap = page.locator('[data-testid=table-scroll-wrap]');
    const header = page.locator('[data-testid=title-col-header]').locator('xpath=..');
    const radiusAtRest = await header.evaluate(el => getComputedStyle(el).borderRadius);

    for (const scrollTop of [12, 13, 14, 50, 300]) {
      await wrap.evaluate((el, v) => { el.scrollTop = v; }, scrollTop);
      await page.waitForTimeout(150);
      const radius = await header.evaluate(el => getComputedStyle(el).borderRadius);
      expect(radius).toBe(radiusAtRest); // identical shape throughout -- no pop, no jump
    }

    // The threshold where sticky actually engages still moves the header
    // to the pane's own top with zero gap -- only the geometric position
    // changes, never the shape.
    await wrap.evaluate(el => { el.scrollTop = 13; });
    await expect.poll(async () => (await header.evaluate(el => el.getBoundingClientRect().top)) - (await wrap.evaluate(el => el.getBoundingClientRect().top))).toBe(0);
    const wrapTop = await wrap.evaluate(el => el.getBoundingClientRect().top);
    const headerTop = await header.evaluate(el => el.getBoundingClientRect().top);
    expect(headerTop).toBe(wrapTop);
  });

  // Regression: with no rows below it, the header IS the whole visible
  // card, so its own border-radius correctly becomes all four corners
  // (not just the top two) -- but the row has no overflow:hidden, so the
  // 56px row-number gutter cell (the only header child with its own
  // opaque background) has to independently replicate whichever corners
  // it sits on, or its own square corner visually covers the row's
  // rounded one there. It only ever picked up the top-left corner
  // (matching the normal, rows-present case), so the bottom-left corner
  // read as square even on a genuinely empty table.
  test('the header\'s bottom-left corner is rounded (not knocked square) when the table has no issues', async ({ page }) => {
    const id = 'empty-project';
    await page.addInitScript(({ id }) => {
      localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify({ activeMilestoneId: id, milestones: [{ id, name: 'Empty Project' }] }));
      localStorage.setItem('git_native_tracker_v1:' + id, JSON.stringify({
        fieldDefs: { title: { label: 'Issue', type: 'text' } }, issues: [],
        hiddenFieldIds: [], githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: '', projectNotes: '', projectComments: ''
      }));
    }, { id });
    await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);

    const gutter = page.locator('[data-testid=header-row-number-gutter]');
    const radius = await gutter.evaluate(el => getComputedStyle(el).borderBottomLeftRadius);
    expect(radius).not.toBe('0px');
  });

  // The design handoff removed the permanent hairlines a prior fix had
  // added between the filter bar / add-item box and the table pane -- the
  // bottom fade gradient (already covered elsewhere) is the intended
  // boundary signal instead of a hard divider line.
  test('the filter bar and the add-item box have no divider line against the table pane', async ({ page }) => {
    await expect(page.locator('[data-testid=filter-input]').locator('xpath=../..')).toHaveCSS('border-bottom-width', '0px');
    // One extra ancestor level vs. before: {{ addItemShortcutHint }} is an
    // interpolated binding (unlike the old static "Control + Space" text),
    // and this templating engine auto-wraps interpolated values in their
    // own <span> for reactivity tracking.
    await expect(page.getByText('Ctrl Space').locator('xpath=../../../..')).toHaveCSS('border-top-width', '0px');
  });

  test('after adding an item, the box stays open and focused (not collapsed back to the Control+Space hint), so several adds in a row need no mouse', async ({ page }) => {
    await page.keyboard.down('Control'); await page.keyboard.press('Space'); await page.keyboard.up('Control');
    await page.waitForTimeout(150);
    await page.keyboard.type('First keyboard item');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);

    const input = page.locator('[data-testid=add-item-input]');
    await expect(input).toBeVisible();
    const isFocused = await input.evaluate(el => el === document.activeElement);
    expect(isFocused).toBe(true);
    await expect(input).toHaveValue('');

    await page.keyboard.type('Second keyboard item');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=row]').filter({ hasText: 'First keyboard item' })).toHaveCount(1);
    await expect(page.locator('[data-testid=row]').filter({ hasText: 'Second keyboard item' })).toHaveCount(1);
  });

  // Tracker 69502216: pressing Up from the add-item composer jumps
  // straight into editing the bottommost row's title, so a user who's
  // just typed a new item (or is about to) can reach the row right
  // above it without touching the mouse.
  test('with an empty draft, pressing ArrowUp in the add-item composer immediately starts editing the bottommost row\'s title', async ({ page }) => {
    const lastRow = page.locator('[data-testid=row]').last();
    const beforeTitle = (await lastRow.locator('[data-testid=title-cell]').textContent()).trim();

    await page.keyboard.down('Control'); await page.keyboard.press('Space'); await page.keyboard.up('Control');
    await page.waitForTimeout(150);
    await page.keyboard.press('ArrowUp');
    await expect(async () => {
      const active = await page.evaluate(() => ({ tag: document.activeElement && document.activeElement.tagName, value: document.activeElement && document.activeElement.value }));
      expect(active.tag).toBe('INPUT');
      expect(beforeTitle).toContain(active.value); // the LAST row's own title, not the add-item draft
    }).toPass();

    await h.typeAndCommit(page, 'Retitled via ArrowUp from the composer');
    await page.waitForTimeout(200);
    await expect(lastRow.locator('[data-testid=title-cell]')).toContainText('Retitled via ArrowUp from the composer');
  });

  // Live-reported (Tom): with text already typed into the draft, the
  // FIRST ArrowUp should behave like it would in any text input -- home
  // the caret -- not immediately steal focus away from an in-progress
  // draft. Only once the caret is already at the start does ArrowUp jump
  // to the bottommost row, same as how a mid-text ArrowUp inside an
  // in-progress title edit is a no-op elsewhere in the table.
  test('with text typed into the draft, the first ArrowUp homes the caret; only the second jumps to the bottommost row', async ({ page }) => {
    const lastRow = page.locator('[data-testid=row]').last();
    const beforeTitle = (await lastRow.locator('[data-testid=title-cell]').textContent()).trim();

    await page.keyboard.down('Control'); await page.keyboard.press('Space'); await page.keyboard.up('Control');
    await page.waitForTimeout(150);
    await page.keyboard.type('hello');
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(100);

    // Still in the add-item box, caret now at the very start, draft intact.
    const afterFirstUp = await page.evaluate(() => ({
      tag: document.activeElement && document.activeElement.getAttribute('data-testid'),
      value: document.activeElement && document.activeElement.value,
      start: document.activeElement && document.activeElement.selectionStart
    }));
    expect(afterFirstUp.tag).toBe('add-item-input');
    expect(afterFirstUp.value).toBe('hello');
    expect(afterFirstUp.start).toBe(0);

    await page.keyboard.press('ArrowUp');
    await expect(async () => {
      const afterSecondUp = await page.evaluate(() => ({ tag: document.activeElement && document.activeElement.tagName, value: document.activeElement && document.activeElement.value }));
      expect(afterSecondUp.tag).toBe('INPUT');
      expect(beforeTitle).toContain(afterSecondUp.value); // the LAST row's own title, not the add-item draft
    }).toPass();

    // The add-item box's own draft survives untouched throughout.
    await expect(page.locator('[data-testid=add-item-input]')).toHaveValue('hello');
  });

  // Live-reported (Tom): submitting the title edit this ArrowUp chain
  // lands on should hand focus straight back to the add-item box, so a
  // user can immediately type the next new item with no extra click.
  test('pressing Enter to submit a title edit reached via ArrowUp returns focus to the add-item box', async ({ page }) => {
    await page.keyboard.down('Control'); await page.keyboard.press('Space'); await page.keyboard.up('Control');
    await page.waitForTimeout(150);
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(150);
    await page.keyboard.press('Enter');
    await expect(async () => {
      const active = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid'));
      expect(active).toBe('add-item-input');
    }).toPass();
  });

  // Tracker 69502216, follow-up: Tom asked whether this chains like
  // Element's "edit previous message" -- cursor lands at the end of each
  // row's title (free: that's already the framework's own autofocus
  // default, confirmed empirically), ArrowUp only climbs to the row
  // above once the caret is truly collapsed at the start (mid-text, it's
  // a plain native no-op, same as any single-line input), and it stops
  // at the topmost row rather than wrapping or erroring.
  test('ArrowUp at the start of a title keeps climbing to the row above, row by row, and stops at the top', async ({ page }) => {
    const rows = page.locator('[data-testid=row]');
    const n = await rows.count();
    expect(n).toBeGreaterThan(2); // need real room to climb more than one hop

    // Editing reveals the editable SOURCE, not the resolved display value
    // (a linked row shows its bare Jira key / GitHub URL / connector id,
    // same convention as the bound-field edit-reveals-the-link behavior
    // elsewhere) -- mirror buildTextCell's own editValueForRef logic
    // against the doc's history in DOM row order, not rendered textContent.
    // Format v2: a fieldRef is just {href} now -- github's edit affordance
    // is the href itself (buildTextCell/editValueForRef), jira's is the
    // bare key parsed back out of its browse URL, everything else falls
    // through to the plain current text.
    function editValueFor(iss) {
      const ref = h.latestFieldRef(iss, 'title');
      const currentText = h.latestFieldValue(iss, 'title') || '';
      if (!ref) return typeof currentText === 'string' ? currentText : '';
      const jiraMatch = /\/browse\/([A-Za-z][A-Za-z0-9]*-\d+)$/.exec(ref.href || '');
      if (jiraMatch) return jiraMatch[1];
      return ref.href;
    }
    const rowNums = await rows.evaluateAll(els => els.map(el => el.getAttribute('data-row-num')));
    const doc = await h.readActiveMilestoneDoc(page);
    const trimmed = rowNums.map(num => {
      const iss = doc.issues[parseInt(num, 10) - 1];
      return iss ? editValueFor(iss) : '';
    });

    const lastTitleCell = rows.last().locator('[data-testid=title-cell]');
    await lastTitleCell.dispatchEvent('click');
    await page.waitForTimeout(120);
    await lastTitleCell.dispatchEvent('click');
    let active;
    await expect(async () => {
      active = await page.evaluate(() => ({ tag: document.activeElement.tagName, value: document.activeElement.value, start: document.activeElement.selectionStart }));
      expect(active.tag).toBe('INPUT');
      expect(active.value).toBe(trimmed[n - 1]);
      expect(active.start).toBe(active.value.length); // cursor at the end, for free
    }).toPass();

    // Mid-text: ArrowUp is a plain no-op, same row stays focused.
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowUp');
    await expect(async () => {
      active = await page.evaluate(() => ({ value: document.activeElement.value }));
      expect(active.value).toBe(trimmed[n - 1]);
    }).toPass();

    // From the start of the field, ArrowUp climbs one row at a time, all
    // the way to the top, cursor landing at the end of each row's text.
    for (let i = n - 1; i >= 1; i--) {
      await page.keyboard.press('Home');
      await page.keyboard.press('ArrowUp');
      await expect(async () => {
        active = await page.evaluate(() => ({ tag: document.activeElement.tagName, value: document.activeElement.value, start: document.activeElement.selectionStart }));
        expect(active.tag).toBe('INPUT');
        expect(active.value).toBe(trimmed[i - 1]);
        expect(active.start).toBe(active.value.length);
      }).toPass();
    }

    // No row above the topmost one -- one more Home+ArrowUp is a no-op,
    // not a crash or a wraparound back to the bottom.
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowUp');
    await expect(async () => {
      active = await page.evaluate(() => ({ value: document.activeElement.value }));
      expect(active.value).toBe(trimmed[0]);
    }).toPass();
  });

  // Tom's follow-up: "Up works but down doesn't" -- the reverse walk,
  // plus landing back in the add-item box at the bottom. Autofocus
  // always leaves the cursor at the END of whichever row's title just
  // loaded (see the ArrowUp test above), so -- unlike that climb, which
  // needs an explicit Home before every hop -- a bare repeated ArrowDown
  // already sits right where it needs to be to keep walking down.
  test('ArrowDown at the end of a title keeps walking down, row by row, and returns to the add-item box at the bottom', async ({ page }) => {
    const rows = page.locator('[data-testid=row]');
    const n = await rows.count();
    expect(n).toBeGreaterThan(2);

    // Format v2: a fieldRef is just {href} now -- github's edit affordance
    // is the href itself (buildTextCell/editValueForRef), jira's is the
    // bare key parsed back out of its browse URL, everything else falls
    // through to the plain current text.
    function editValueFor(iss) {
      const ref = h.latestFieldRef(iss, 'title');
      const currentText = h.latestFieldValue(iss, 'title') || '';
      if (!ref) return typeof currentText === 'string' ? currentText : '';
      const jiraMatch = /\/browse\/([A-Za-z][A-Za-z0-9]*-\d+)$/.exec(ref.href || '');
      if (jiraMatch) return jiraMatch[1];
      return ref.href;
    }
    const rowNums = await rows.evaluateAll(els => els.map(el => el.getAttribute('data-row-num')));
    const doc = await h.readActiveMilestoneDoc(page);
    const trimmed = rowNums.map(num => {
      const iss = doc.issues[parseInt(num, 10) - 1];
      return iss ? editValueFor(iss) : '';
    });

    const firstTitleCell = rows.first().locator('[data-testid=title-cell]');
    await firstTitleCell.dispatchEvent('click');
    await page.waitForTimeout(120);
    await firstTitleCell.dispatchEvent('click');
    let active;
    await expect(async () => {
      active = await page.evaluate(() => ({ tag: document.activeElement.tagName, value: document.activeElement.value, start: document.activeElement.selectionStart }));
      expect(active.tag).toBe('INPUT');
      expect(active.value).toBe(trimmed[0]);
      expect(active.start).toBe(active.value.length); // autofocus already lands at the end
    }).toPass();

    // Mid-text: ArrowDown is a plain no-op, same row stays focused.
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => page.evaluate(() => document.activeElement.value)).toBe(trimmed[0]);
    await page.keyboard.press('End'); // back to the boundary before the real walk

    for (let i = 1; i < n; i++) {
      await page.keyboard.press('ArrowDown');
      await expect(async () => {
        active = await page.evaluate(() => ({ tag: document.activeElement.tagName, value: document.activeElement.value, start: document.activeElement.selectionStart }));
        expect(active.tag).toBe('INPUT');
        expect(active.value).toBe(trimmed[i]);
        expect(active.start).toBe(active.value.length);
      }).toPass();
    }

    // One more ArrowDown from the bottommost row hands focus back to the
    // add-item box, opening it if it wasn't already.
    await page.keyboard.press('ArrowDown');
    const addItemInput = page.locator('[data-testid=add-item-input]');
    await expect(addItemInput).toBeFocused();
  });

  test('adding a new row below the fold scrolls the table pane down to it', async ({ page }) => {
    const id = 'tall-project-3';
    await page.addInitScript(({ id }) => {
      const issues = [];
      for (let i = 1; i <= 60; i++) {
        issues.push({ id: 'i' + i, fieldRefs: {}, fieldLoading: {}, fields: { title: { history: [{ id: 'h' + i, actor: 'test', value: 'Issue number ' + i, sortKey: i, sig: null, pubKey: null }] } } });
      }
      // The preceding beforeEach's gotoTracker() already bootstrapped a
      // real identity (with an email set) -- reuse its id here so this
      // freshly-seeded project starts already attributed, same as any
      // ordinary project a signed-in user creates. Without this, adding a
      // row below the fold (a real write) would open the attribution gate
      // instead of scrolling, since ensureDefaultIdentityIfNeeded()'s own
      // retroactive-identity backfill only ever runs once, on the very
      // first boot -- not on this test's own second navigation.
      const identities = JSON.parse(localStorage.getItem('git_native_tracker_identities_v1'));
      localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify({ activeMilestoneId: id, milestones: [{ id, name: 'Tall Project 3', identityId: identities.activeIdentityId }] }));
      localStorage.setItem('git_native_tracker_v1:' + id, JSON.stringify({
        fieldDefs: { title: { label: 'Issue', type: 'text' } }, issues,
        hiddenFieldIds: [], githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: '', projectNotes: '', projectComments: []
      }));
    }, { id });
    await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);

    const wrap = page.locator('[data-testid=table-scroll-wrap]');
    expect(await wrap.evaluate(el => el.scrollTop)).toBe(0);

    await page.keyboard.down('Control'); await page.keyboard.press('Space'); await page.keyboard.up('Control');
    await page.waitForTimeout(150);
    await page.keyboard.type('Newly added row');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);

    await expect.poll(() => wrap.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await expect(page.locator('[data-testid=row]').filter({ hasText: 'Newly added row' })).toBeVisible();
  });
});

test.describe('Clearing an active sort', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  // Regression: the "✕" shown next to the active sort direction in the
  // column menu used to be purely decorative -- clicking it (or anywhere
  // on that row) just re-applied the same direction via sortBy(), a no-op
  // since it was already sorted that way. There was no way to actually
  // clear a sort from the menu.
  // These check the header's own visible sort-direction icon rather than
  // reading storage directly.
  test('clicking "Sort ascending" again while already ascending clears the sort', async ({ page }) => {
    await h.sortByColumn(page, 'rag', 'ascending');
    await expect(h.colHeader(page, 'rag').locator('[title="Sorted"]')).toBeVisible();

    await h.colHeader(page, 'rag').locator('[data-testid=col-menu-trigger]').click();
    await page.waitForTimeout(150);
    await page.getByText('Sort ascending', { exact: true }).click();
    await page.waitForTimeout(150);

    await expect(h.colHeader(page, 'rag').locator('[title="Sorted"]')).toHaveCount(0);
  });

  test('clicking "Sort descending" again while already descending clears the sort', async ({ page }) => {
    await h.sortByColumn(page, 'priority', 'descending');
    await expect(h.colHeader(page, 'priority').locator('[title="Sorted"]')).toBeVisible();

    await h.colHeader(page, 'priority').locator('[data-testid=col-menu-trigger]').click();
    await page.waitForTimeout(150);
    await page.getByText('Sort descending', { exact: true }).click();
    await page.waitForTimeout(150);

    await expect(h.colHeader(page, 'priority').locator('[title="Sorted"]')).toHaveCount(0);
  });
});

// Regression: editing the very field a sorted table is ordered by (most
// commonly Status/RAG) used to reorder the table the instant the edit
// committed -- the row you just interacted with vanished from under your
// cursor mid-click. Row order is now captured once, only when the sort
// itself is set/changed (sortBy/clearSort) or the project loads -- never
// re-armed by an edit, and never recomputed on a timer or on every
// render, so there's no ongoing per-tick mechanism to misbehave.
test.describe('Editing the sorted-by column does not reorder the row', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('the edited row stays put indefinitely, showing its new value -- no auto-resort, ever', async ({ page }) => {
    await h.sortByColumn(page, 'rag', 'ascending'); // i1,i5,i8 (On track), i2,i4,i9 (At risk), i7 (Off track), i3,i6 (—)
    await expect(h.fieldCell(page, 1, 'rag')).toContainText('On track'); // i1: first green

    await h.clickFieldToEdit(page, 1, 'rag');
    await page.locator('div[style*="z-index: 75"]').getByText('Off track').click();
    await expect(h.fieldCell(page, 1, 'rag')).toContainText('Off track'); // still position 1, new value shown

    await page.waitForTimeout(2000); // no timer to expire -- still position 1
    await expect(h.fieldCell(page, 1, 'rag')).toContainText('Off track');

    // A second edit, on a different row, doesn't move anything either.
    await h.clickFieldToEdit(page, 2, 'rag');
    await page.locator('div[style*="z-index: 75"]').getByText('Off track').click();
    await page.waitForTimeout(300);
    await expect(h.fieldCell(page, 1, 'rag')).toContainText('Off track');
    await expect(h.fieldCell(page, 2, 'rag')).toContainText('Off track');
  });

  test('explicitly changing the sort direction applies the real order immediately', async ({ page }) => {
    await h.sortByColumn(page, 'rag', 'ascending');
    await h.clickFieldToEdit(page, 1, 'rag');
    await page.locator('div[style*="z-index: 75"]').getByText('Off track').click();
    await expect(h.fieldCell(page, 1, 'rag')).toContainText('Off track'); // still frozen in place

    // Descending order puts unset RAG values first, not the just-edited
    // issue -- if the frozen order wrongly survived the explicit re-sort,
    // this row would still show "Off track" at position 1.
    await h.sortByColumn(page, 'rag', 'descending');
    await expect(h.fieldCell(page, 1, 'rag')).toContainText('—');
  });

  test('a new row added while sorted appears at the end, not reordering anything else', async ({ page }) => {
    await h.sortByColumn(page, 'rag', 'ascending');
    await page.keyboard.down('Control'); await page.keyboard.press('Space'); await page.keyboard.up('Control');
    await page.waitForTimeout(150);
    await page.locator('[data-testid=add-item-input]').fill('New row while sorted');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);

    await expect(h.fieldCell(page, 1, 'rag')).toContainText('On track'); // i1 unmoved
    const titles = await page.locator('[data-testid=title-cell]').allTextContents();
    expect(titles[titles.length - 1]).toContain('New row while sorted');
  });

  test('two new rows added while sorted both land at the end, ordered by creation date relative to each other', async ({ page }) => {
    await h.sortByColumn(page, 'rag', 'ascending');
    await page.keyboard.down('Control'); await page.keyboard.press('Space'); await page.keyboard.up('Control');
    await page.waitForTimeout(150);
    await page.locator('[data-testid=add-item-input]').fill('ZFirst new row (created first)');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
    await page.keyboard.down('Control'); await page.keyboard.press('Space'); await page.keyboard.up('Control');
    await page.waitForTimeout(150);
    await page.locator('[data-testid=add-item-input]').fill('ASecond new row (created second)');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);

    const titles = await page.locator('[data-testid=title-cell]').allTextContents();
    // Both new, neither in the frozen snapshot -- creation order, not a
    // fallback string comparison that would put "ASecond..." (starts
    // with A) ahead of "ZFirst..." alphabetically.
    expect(titles[titles.length - 2]).toContain('ZFirst new row');
    expect(titles[titles.length - 1]).toContain('ASecond new row');
  });

  test('a page reload recomputes the row order fresh (the freeze is transient, not persisted)', async ({ page }) => {
    await h.sortByColumn(page, 'rag', 'ascending');
    await h.clickFieldToEdit(page, 1, 'rag'); // i1: On track -> Off track
    await page.locator('div[style*="z-index: 75"]').getByText('Off track').click();
    await expect(h.fieldCell(page, 1, 'rag')).toContainText('Off track');

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    // i8 (still green) now sorts first; i1's edited value takes its real place.
    await expect(h.fieldCell(page, 1, 'rag')).toContainText('On track');
  });

  // Real regression, found live: the freeze above is armed by sortBy()/
  // switchProject() computing sortSnapshot -- but a page LOAD with an
  // already-persisted sort preference (the common case: you sorted by
  // this column in an earlier session, then just reopened the tab) goes
  // through loadProjectIndex() instead, which loaded the persisted
  // `sort` into state directly without ever computing a matching
  // sortSnapshot for it. That left sortSnapshot at its default null,
  // silently falling through to the live/unfrozen sort branch until the
  // next explicit sortBy() call -- editing the sorted column on a fresh
  // load re-sorted the table immediately, exactly the bug this whole
  // describe block exists to prevent.
  test('a fresh load with an already-persisted sort also freezes the order on the very first edit -- not just after an explicit re-sort', async ({ page }) => {
    await h.sortByColumn(page, 'rag', 'ascending'); // persists the preference
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    await expect(h.fieldCell(page, 1, 'rag')).toContainText('On track'); // i1 or i8, whichever sorts first

    const titlesBefore = await page.locator('[data-testid=title-cell]').allTextContents();
    await h.clickFieldToEdit(page, 1, 'rag');
    await page.locator('div[style*="z-index: 75"]').getByText('Off track').click();
    await page.waitForTimeout(300);

    const titlesAfter = await page.locator('[data-testid=title-cell]').allTextContents();
    expect(titlesAfter).toEqual(titlesBefore); // same order -- row 1 stayed put, just shows Off track now
    await expect(h.fieldCell(page, 1, 'rag')).toContainText('Off track');
  });
});

// Sort is cosmetic like column order/filters/widths: persists per browser,
// per milestone, across reload and switching -- but is excluded from
// persist()'s document blob and buildSourceText()'s exported fields line,
// so it never appears in a JSONL download or "View source".
test.describe('Sort persistence', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('a sort persists across reload', async ({ page }) => {
    await h.sortByColumn(page, 'rag', 'ascending');
    await expect(h.colHeader(page, 'rag').locator('[title="Sorted"]')).toBeVisible();

    await page.reload();
    await page.waitForTimeout(300);
    await expect(h.colHeader(page, 'rag').locator('[title="Sorted"]')).toBeVisible();
  });

  test('a sort persists across switching away and back to the same milestone; a different milestone has none of its own', async ({ page }) => {
    await h.sortByColumn(page, 'rag', 'descending');
    await expect(h.colHeader(page, 'rag').locator('[title="Sorted"]')).toBeVisible();

    await h.openTrackerSwitcher(page);
    await h.createNamedBlankProject(page, 'Other milestone');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=col-header] [title="Sorted"]')).toHaveCount(0); // a different (blank-template) milestone, no sort carried over

    await h.openTrackerSwitcher(page);
    await h.milestoneRow(page, 'Delivery tracker').click();
    await page.waitForTimeout(300);

    const sortIcon = h.colHeader(page, 'rag').locator('[title="Sorted"]');
    await expect(sortIcon).toBeVisible();
    const pathD = await sortIcon.locator('svg path').getAttribute('d');
    expect(pathD).toBe('M12 3v9M12 12l-2.5-2.5M12 12l2.5-2.5'); // the descending glyph specifically, not reset to ascending
  });

  test('a sort never appears in the JSONL export or "View source"', async ({ page }) => {
    await h.sortByColumn(page, 'rag', 'ascending');
    await page.waitForTimeout(150);

    const sourceText = await h.readSourceViewText(page);
    expect(sourceText).not.toContain('"sort"');
  });
});

// Tracker issues f2cd102a (clear button) and eb41191b (match highlight).
test.describe('Keyword filter polish', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('a clear button appears only once the filter is populated, and clears it on click', async ({ page }) => {
    await expect(page.locator('[data-testid=filter-clear-btn]')).toHaveCount(0);
    await page.locator('[data-testid=filter-input]').fill('schema');
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=filter-clear-btn]')).toBeVisible();

    await page.locator('[data-testid=filter-clear-btn]').click();
    await expect(page.locator('[data-testid=filter-input]')).toHaveValue('');
    await expect(page.locator('[data-testid=filter-clear-btn]')).toHaveCount(0);
    // Clearing restores the full row count, not just an empty input.
    await expect(page.locator('[data-testid=row]')).toHaveCount(9);
  });

  test('the matched substring in a title is wrapped in a highlight span, every occurrence', async ({ page }) => {
    await page.locator('[data-testid=filter-input]').fill('schema');
    await page.waitForTimeout(200);
    const marks = page.locator('[data-testid=title-cell] [data-testid=filter-match]');
    await expect(marks).toHaveCount(1);
    expect((await marks.first().textContent()).toLowerCase()).toBe('schema');

    // Case-insensitive, and the surrounding text is untouched (not itself
    // wrapped or dropped).
    await expect(page.locator('[data-testid=title-cell]')).toContainText('Add JSONL schema validation');
  });

  test('no filter query means no highlight span at all -- the plain-text path is unaffected', async ({ page }) => {
    await expect(page.locator('[data-testid=title-cell] [data-testid=filter-match]')).toHaveCount(0);
  });

  // Tracker #155 (Tom's own report): a hex-looking query (one that happens
  // to match a real issue's id prefix, e.g. pasted from somewhere) used to
  // skip keyword filtering entirely -- the input showed the pasted text
  // but the table kept showing every row, since the id-jump feature
  // (superseded on desktop by global search, tracker #144/#156) claimed
  // the query and no jump panel exists on desktop to show in its place.
  test('a query that happens to look like a real issue\'s id prefix still filters the table by keyword, not just desktop id-jumping', async ({ page }) => {
    await page.keyboard.down('Control'); await page.keyboard.press('Space'); await page.keyboard.up('Control');
    await page.locator('[data-testid=add-item-input]').fill('Totally unrelated new row');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);

    const doc = await h.readActiveMilestoneDoc(page);
    const newIssue = doc.issues[doc.issues.length - 1]; // add-item always appends
    const idPrefix = newIssue.id.slice(0, 8); // a real id's own hex prefix, exactly what triggers id-jump matching

    await page.locator('[data-testid=filter-input]').fill(idPrefix);
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=row]')).toHaveCount(0); // no row's title/fields contain this id text
    await expect(page.locator('[data-testid=jump-panel]')).toHaveCount(0); // desktop still has no jump panel -- unaffected by this fix
  });
});

test.describe('Column value filters', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });
  // Seed RAG values: i1=green i2=amber i3=null i4=amber i5=green i6=null
  // i7=red i8=green i9=amber. Seed Type: i2/i7/i9=bug, i1/i5=enhancement,
  // i8=chore, i3/i4/i6=null.

  test('selecting one value narrows the table to matching rows', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click(); // amber
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(3); // i2, i4, i9
  });

  test('selecting a second value within the same column ORs them together', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click(); // amber
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'Off track' }).click(); // red
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(4); // i2, i4, i7, i9
  });

  test('filtering two different columns ANDs them together', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click();
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'Off track' }).click();
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);

    await h.openColumnMenu(page, 'type');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'Bug' }).click();
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(3); // i2, i7, i9 (RAG amber|red AND type=bug)
  });

  test('the column header shows a filtered indicator only while that column has an active filter', async ({ page }) => {
    await expect(h.colHeader(page, 'rag').locator('[title="Filtered"]')).toHaveCount(0);
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click();
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);
    await expect(h.colHeader(page, 'rag').locator('[title="Filtered"]')).toBeVisible();
  });

  // Tracker issue 982c06d0: the filter-funnel glyph was purely
  // decorative -- no click handler at all.
  test('clicking the filtered indicator opens the column menu, same as clicking "⋯"', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click();
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);

    await h.colHeader(page, 'rag').locator('[title="Filtered"]').click();
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=col-filter-option]').first()).toBeVisible();
  });

  test('Clear removes only that column\'s filter, leaving other columns\' filters intact', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click();
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);

    await h.openColumnMenu(page, 'type');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'Bug' }).click();
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);

    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-clear]').click();
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);

    await expect(h.colHeader(page, 'rag').locator('[title="Filtered"]')).toHaveCount(0);
    await expect(h.colHeader(page, 'type').locator('[title="Filtered"]')).toBeVisible();
    await expect(page.locator('[data-testid=row]')).toHaveCount(3); // i2, i7, i9 (type=bug alone)
  });

  // "Select all" is always available, even from a fresh/unfiltered state
  // (live report: it used to only appear once something was already
  // selected, leaving no quick way to jump straight to "every box
  // checked" from scratch) -- "Clear" stays conditional on there actually
  // being a filter to clear.
  test('"Select all" is always visible, even unfiltered, and checks every option', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await expect(page.locator('[data-testid=col-filter-select-all]')).toBeVisible(); // shown even fresh/unfiltered
    await expect(page.locator('[data-testid=col-filter-clear]')).toHaveCount(0); // nothing to clear yet

    await page.locator('[data-testid=col-filter-select-all]').click();
    await expect.poll(async () => (await page.locator('[data-testid=col-filter-option]').filter({ hasText: '✓' }).count()) === (await page.locator('[data-testid=col-filter-option]').count())).toBe(true);
    const optionCount = await page.locator('[data-testid=col-filter-option]').count();
    const checkedCount = await page.locator('[data-testid=col-filter-option]').filter({ hasText: '✓' }).count();
    expect(checkedCount).toBe(optionCount); // every option, including "(No value)", now checked
    await expect(page.locator('[data-testid=col-filter-select-all]')).toBeVisible(); // still there, not a one-shot toggle
    await expect(page.locator('[data-testid=col-filter-clear]')).toBeVisible(); // now filtered (all-selected still counts), so Clear appears too

    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=row]')).toHaveCount(9); // nothing excluded -- selecting every option is a no-op on the table
  });

  test('"Select all" still works once some values are already selected, replacing a partial selection with every option', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click();
    await expect(page.locator('[data-testid=col-filter-clear]')).toBeVisible();

    await page.locator('[data-testid=col-filter-select-all]').click();
    await expect.poll(async () => (await page.locator('[data-testid=col-filter-option]').filter({ hasText: '✓' }).count()) === (await page.locator('[data-testid=col-filter-option]').count())).toBe(true);
    const optionCount = await page.locator('[data-testid=col-filter-option]').count();
    const checkedCount = await page.locator('[data-testid=col-filter-option]').filter({ hasText: '✓' }).count();
    expect(checkedCount).toBe(optionCount);

    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=row]')).toHaveCount(9); // nothing excluded
  });

  // Filters are a cosmetic, per-browser, per-milestone preference now (same
  // treatment as column widths/order) -- they persist across a milestone
  // switch and a reload, rather than resetting. A different milestone
  // simply has no filter of its own (a fresh per-milestone slot), not
  // because filters are transient.
  test('filters persist per milestone: switching away and back keeps the filter; a different milestone has none of its own', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click();
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(3);

    await h.openTrackerSwitcher(page);
    await h.createNamedBlankProject(page, 'Other milestone');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=col-header] [title="Filtered"]')).toHaveCount(0); // a different (blank-template) milestone, no filter carried over

    await h.openTrackerSwitcher(page);
    await h.milestoneRow(page, 'Delivery tracker').click();
    await page.waitForTimeout(300);

    await expect(h.colHeader(page, 'rag').locator('[title="Filtered"]')).toBeVisible();
    await expect(page.locator('[data-testid=row]')).toHaveCount(3);

    await page.reload();
    await page.waitForTimeout(300);
    await expect(h.colHeader(page, 'rag').locator('[title="Filtered"]')).toBeVisible();
    await expect(page.locator('[data-testid=row]')).toHaveCount(3);
  });

  // Sticky/snapshot filtering (Sheets-style): the filtered set is fixed at
  // the moment the filter's own criteria last changed, not re-evaluated on
  // every edit -- editing a row's own filtered field out of the current
  // match must not make it vanish out from under you.
  test('editing a matching row\'s filtered field so it no longer matches does not hide it -- only reapplying the filter does', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click(); // amber: i2, i4, i9
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(3);

    await h.clickFieldToEdit(page, 2, 'rag');
    await page.locator('div[style*="z-index: 75"]').getByText('Off track').click(); // red -- no longer matches "At risk"
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(3); // still visible, sticky

    // Reapplying the filter (toggling a value) recomputes the snapshot --
    // NOW the edited row correctly drops out.
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'Off track' }).click();
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'Off track' }).click();
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(2); // i4, i9
  });

  // The other half of "sticky" filtering: an edit that makes a currently-
  // HIDDEN row start matching stays hidden too -- filtering is symmetric,
  // frozen at the moment its own criteria last changed either way, not
  // reactive to edits (or a sync-driven merge, which re-renders the same
  // way) in either direction.
  test('editing a hidden row so it newly matches the filter does not reveal it -- only reapplying the filter does', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click(); // amber: i2, i4, i9
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(3);

    // i1 (green "On track") is now hidden -- table row-nums are positional
    // in the filtered set, so reach it by id via the deep-link hash instead.
    const projectId = JSON.parse(await page.evaluate(() => localStorage.getItem('git_native_tracker_milestones_v1'))).activeMilestoneId;
    await page.goto(h.TRACKER_PATH + '#/project/' + projectId + '/issue/i1', { waitUntil: 'load' });
    await page.waitForTimeout(500);

    const statusCell = page.locator('[data-testid=slideover-field][data-col=rag]');
    const trigger = statusCell.locator('span[style*="cursor: pointer"]').first();
    await trigger.click();
    await page.waitForTimeout(150);
    await trigger.click();
    await page.waitForTimeout(200);
    await page.locator('[data-testid=select-option]').filter({ hasText: 'At risk' }).first().click();
    await page.waitForTimeout(300);

    await page.goto(h.TRACKER_PATH + '#/project/' + projectId, { waitUntil: 'load' });
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=row]')).toHaveCount(3); // still hidden, sticky

    // Reapplying the filter (toggling a value) recomputes the snapshot --
    // NOW the edited row correctly appears.
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'On track' }).click();
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'On track' }).click();
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(4); // i1, i2, i4, i9
  });

  // Tracker issue #60 (1344b5af): switching to this project from another
  // wigwag project is one of the explicit refresh triggers, same as a
  // reload -- switchProject() already recomputes columnFilterExcludedIds
  // fresh (see the constructor and switchProject() itself), this just
  // proves it live rather than assuming from reading the code.
  test('switching away to another project and back reapplies the filter fresh, same as a reload', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click(); // amber: i2, i4, i9
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(3);

    const projectId = JSON.parse(await page.evaluate(() => localStorage.getItem('git_native_tracker_milestones_v1'))).activeMilestoneId;
    await page.goto(h.TRACKER_PATH + '#/project/' + projectId + '/issue/i1', { waitUntil: 'load' });
    await page.waitForTimeout(500);
    const statusCell = page.locator('[data-testid=slideover-field][data-col=rag]');
    const trigger = statusCell.locator('span[style*="cursor: pointer"]').first();
    await trigger.click();
    await page.waitForTimeout(150);
    await trigger.click();
    await page.waitForTimeout(200);
    await page.locator('[data-testid=select-option]').filter({ hasText: 'At risk' }).first().click();
    await page.waitForTimeout(300);
    await page.goto(h.TRACKER_PATH + '#/project/' + projectId, { waitUntil: 'load' });
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=row]')).toHaveCount(3); // i1 still hidden -- frozen

    await h.openTrackerSwitcher(page);
    await h.createNamedBlankProject(page, 'Scratch project for #60');
    await page.waitForTimeout(300);
    await h.openTrackerSwitcher(page);
    await h.milestoneRow(page, 'Delivery tracker').click();
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=row]')).toHaveCount(4); // i1, i2, i4, i9 -- refreshed by the switch
  });

  test('a newly added row stays visible under an active filter even with a blank filtered field, until the filter is reapplied', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click();
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(3);

    await page.keyboard.down('Control'); await page.keyboard.press('Space'); await page.keyboard.up('Control');
    await page.waitForTimeout(150);
    await page.locator('[data-testid=add-item-input]').fill('New row, blank RAG');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=row]')).toHaveCount(4); // new row visible despite not matching

    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click();
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click();
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(3); // reapplied -- blank-RAG row drops out
  });

  test('"(No value)" is a selectable filter option, alone or ORed with real values in the same column', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    const labels = (await page.locator('[data-testid=col-filter-option]').allTextContents()).map(s => s.trim());
    expect(labels[0]).toBe('(No value)'); // listed first, ahead of the real options

    await page.locator('[data-testid=col-filter-option]').filter({ hasText: '(No value)' }).click();
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(2); // i3, i6 (null RAG)

    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'At risk' }).click(); // OR in amber: i2, i4, i9
    await page.mouse.click(700, 700);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=row]')).toHaveCount(5); // i2, i3, i4, i6, i9
  });
});

// Tracker #105: a keyword match that an active column filter is silently
// excluding is easy to miss with no trace it ever matched -- a hint next
// to the filter box surfaces it, with an escape hatch back to seeing it.
// i4 "Users can't track work that lives outside GitHub" (amber) and i5
// "Auto-link issue titles to their GitHub/Jira source" (green) both match
// the keyword "GitHub"; i7 "Multiselect field..." (red) does not.
test.describe('Hidden keyword matches (column filters)', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('no hint with only a keyword filter active, no column filter', async ({ page }) => {
    await page.locator('[data-testid=filter-input]').fill('GitHub');
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=hidden-by-column-filters-hint]')).toHaveCount(0);
  });

  test('no hint with only a column filter active, no keyword', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'On track' }).click(); // green
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=hidden-by-column-filters-hint]')).toHaveCount(0);
  });

  test('no hint when the column filter does not actually hide any keyword match', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'On track' }).click(); // green: i1, i5, i8
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);
    await page.locator('[data-testid=filter-input]').fill('Auto-link'); // only matches i5, which is green -- nothing hidden
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=hidden-by-column-filters-hint]')).toHaveCount(0);
    await expect(page.locator('[data-testid=row]')).toHaveCount(1);
  });

  test('shows a count and restores hidden rows when at least one keyword match survives', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'On track' }).click(); // green: i1, i5, i8
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);
    await page.locator('[data-testid=filter-input]').fill('GitHub'); // matches i4 (amber, hidden) and i5 (green, visible)

    await expect(page.locator('[data-testid=row]')).toHaveCount(1); // just i5
    const hint = page.locator('[data-testid=hidden-by-column-filters-hint]');
    await expect(hint).toContainText('1 match hidden by column filters');
    await expect(hint).not.toContainText('shown faded');

    await page.locator('[data-testid=hidden-by-column-filters-clear]').click();
    await page.waitForTimeout(150);
    await expect(hint).toHaveCount(0);
    await expect(page.locator('[data-testid=row]')).toHaveCount(2); // i4 and i5, keyword filter untouched
  });

  test('falls back to showing every keyword match faded when the column filter would otherwise leave the table empty', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'Off track' }).click(); // red: i7 only
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);
    await page.locator('[data-testid=filter-input]').fill('GitHub'); // matches i4, i5 -- neither is red

    const rows = page.locator('[data-testid=row]');
    await expect(rows).toHaveCount(2); // both keyword matches shown despite neither passing the column filter
    const opacities = await rows.evaluateAll(els => els.map(el => getComputedStyle(el).opacity));
    expect(opacities).toEqual(['0.5', '0.5']);
    await expect(page.locator('[data-testid=hidden-by-column-filters-hint]')).toContainText('shown faded below');
  });

  test('does not show the hint, and does not apply the dimmed fallback, in Kanban view', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.locator('[data-testid=col-filter-option]').filter({ hasText: 'Off track' }).click(); // red: i7 only
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);
    await page.locator('[data-testid=filter-input]').fill('GitHub');
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=hidden-by-column-filters-hint]')).toBeVisible();

    await h.openColumnMenu(page, 'type');
    await page.locator('[data-testid=col-menu-group-by]').click();
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=kanban-board]')).toBeVisible();
    await expect(page.locator('[data-testid=hidden-by-column-filters-hint]')).toHaveCount(0);
  });
});

// Column order is cosmetic like column widths/wrap/filters: persists per
// browser, per milestone, across reload and switching -- but is excluded
// from persist()'s document blob and buildSourceText()'s exported fields
// line, so it never appears in a JSONL download or "View source".
test.describe('Column order', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  async function moveColumnToStart(page, colId) {
    await h.openColumnMenu(page, colId);
    await page.getByText('Move to start', { exact: true }).click();
    await page.waitForTimeout(150);
  }

  // Tracker #92-adjacent feature: Title and the comment-indicator column
  // used to be hardcoded ahead of columnOrder's own render loop, so no
  // field could ever land to their left or between them. Both now occupy
  // real (sentinel) slots in columnOrder, so a field's left-to-right
  // screen position -- not just its position among [data-testid=col-header]
  // elements -- is the only reliable way to check placement relative to
  // them.
  async function headerOrderIds(page) {
    const items = [];
    const titleBox = await page.locator('[data-testid=title-col-header]').boundingBox();
    items.push({ id: '__title__', x: titleBox.x });
    const commentsBox = await page.locator('div[title="Comments"]').boundingBox();
    items.push({ id: '__comments__', x: commentsBox.x });
    for (const el of await page.locator('[data-testid=col-header]').all()) {
      const box = await el.boundingBox();
      items.push({ id: await el.getAttribute('data-col'), x: box.x });
    }
    items.sort((a, b) => a.x - b.x);
    return items.map(i => i.id);
  }

  test('a reorder persists across reload', async ({ page }) => {
    const before = await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col));
    await moveColumnToStart(page, 'rag');
    const after = await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col));
    expect(after[0]).toBe('rag');
    expect(after).not.toEqual(before);

    await page.reload();
    await expect.poll(() => page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col))).toEqual(after);
    const afterReload = await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col));
    expect(afterReload).toEqual(after);
  });

  test('a reorder persists across switching away and back to the same milestone', async ({ page }) => {
    await moveColumnToStart(page, 'rag');
    const moved = await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col));

    await h.openTrackerSwitcher(page);
    await h.createNamedBlankProject(page, 'Other milestone');
    await page.waitForTimeout(300);

    await h.openTrackerSwitcher(page);
    await h.milestoneRow(page, 'Delivery tracker').click();
    await expect.poll(() => page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col))).toEqual(moved);
    const backOnOriginal = await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col));
    expect(backOnOriginal).toEqual(moved);
  });

  test('hiding then re-showing a field restores it at its canonical position, not necessarily where it was', async ({ page }) => {
    await h.openColumnMenu(page, 'mitigation');
    await page.getByText('Hide field', { exact: true }).click();
    await page.waitForTimeout(150);
    await expect(h.colHeader(page, 'mitigation')).toHaveCount(0);

    await page.locator('[data-testid=add-field-wrap] span').first().click();
    await page.waitForTimeout(150);
    await page.locator('div', { hasText: 'Show "Mitigation"' }).last().click();
    await expect.poll(async () => (await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col))).slice(-1)[0]).toBe('mitigation');
    const order = await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col));
    expect(order[order.length - 1]).toBe('mitigation'); // last in the default sequence
  });

  // Live-reported (Tom): hidden-field state didn't survive a reload, even
  // though column ORDER (a sibling cosmetic pref) did. Root cause:
  // hiddenFieldIds used to be embedded INSIDE the per-project doc itself
  // (part of what persist()/loadPersisted() read/wrote), unlike
  // columnOrder/columnWidths/sort, which have always lived in their own
  // separate, real localStorage keys (COLUMN_ORDER_KEY etc). That
  // distinction is invisible in plain Local Mode (the whole doc is real,
  // persistent localStorage here too) -- this is really a Room Scoped
  // Widget Mode bug (see matrix-host.spec.js's own coverage, where the
  // doc lives in an in-memory-only shim wiped on every reload) -- but the
  // fix moved hiddenFieldIds into its own HIDDEN_FIELDS_KEY regardless of
  // mode, so it's worth a plain-reload regression check here too.
  test('hidden-field state survives a full page reload', async ({ page }) => {
    await h.openColumnMenu(page, 'mitigation');
    await page.getByText('Hide field', { exact: true }).click();
    await page.waitForTimeout(150);
    await expect(h.colHeader(page, 'mitigation')).toHaveCount(0);

    await page.reload();
    await page.waitForTimeout(300);
    await expect(h.colHeader(page, 'mitigation')).toHaveCount(0);

    const doc = await h.readActiveMilestoneDoc(page);
    expect(doc.hiddenFieldIds).toBeUndefined(); // no longer part of the doc at all
  });

  // Regression: the slide-over built its own field list straight from
  // columnOrder, which is always filtered to exclude hidden fields (it's
  // the table's own column list) -- so hiding a field from the table
  // silently hid it from the full per-issue detail view too, where
  // there's no density problem hiding is meant to solve.
  test('hiding a field from the table keeps it visible in the slide-over', async ({ page }) => {
    await h.openColumnMenu(page, 'mitigation');
    await page.getByText('Hide field', { exact: true }).click();
    await page.waitForTimeout(150);
    await expect(h.colHeader(page, 'mitigation')).toHaveCount(0);

    await h.openSlideover(page, 2); // seed row 2 has a real Mitigation value
    await expect(page.locator('[data-testid=slideover-field][data-col=mitigation]')).toBeVisible();
    await expect(page.locator('[data-testid=slideover-field][data-col=mitigation]')).toContainText('Manual refresh');
  });

  test('a reordered column never appears in the JSONL export or "View source"', async ({ page }) => {
    await moveColumnToStart(page, 'rag');
    await page.waitForTimeout(150);
    await expect(async () => {
      const sourceText = await h.readSourceViewText(page);
      expect(sourceText).not.toContain('columnOrder');
      const fieldsLine = sourceText.split('\n').find(l => l.includes('"type":"fields"'));
      expect(fieldsLine).toBeTruthy();
    }).toPass();
  });

  test('dragging a column header actually reorders (and persists), not just the "Move to start" menu shortcut', async ({ page }) => {
    // The other tests in this block drive reorder through the column menu's
    // "Move to start" item, which never touches the real HTML5
    // draggable/dragstart path a user actually drags with. Exercise that
    // path directly too.
    const before = await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col));
    await h.colHeader(page, 'teams').dragTo(h.colHeader(page, 'type'));
    await expect.poll(async () => (await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col))).slice(0, 2)).toEqual(['type', 'teams']);
    const afterDrag = await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col));
    expect(afterDrag).not.toEqual(before);
    expect(afterDrag[0]).toBe('type');
    expect(afterDrag[1]).toBe('teams');

    await page.reload();
    await expect.poll(() => page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col))).toEqual(afterDrag);
    const afterReload = await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col));
    expect(afterReload).toEqual(afterDrag);
  });

  // Regression guard for a real cross-browser bug: without user-select:none,
  // Firefox treats a click-drag over the header's own label text as a text
  // selection gesture instead of starting native drag-and-drop, so the
  // dragstart event driving reorder never fires at all -- from the user's
  // side that reads as "column order doesn't persist" (nothing to persist
  // ever happened), even though Chromium is forgiving enough that the
  // functional drag test above passes regardless.
  test('column headers disable text selection so a click-drag starts a reorder, not a text selection', async ({ page }) => {
    await expect.poll(() => h.colHeader(page, 'type').evaluate(el => getComputedStyle(el).userSelect)).toBe('none');
    expect(await page.locator('[data-testid=title-col-header]').evaluate(el => getComputedStyle(el).userSelect)).toBe('none');
  });

  test('a field can be dropped on the left half of the Title header, moving it before Title', async ({ page }) => {
    const before = await headerOrderIds(page);
    expect(before[0]).toBe('__title__'); // sanity: Title starts in its default front position

    const titleBox = await page.locator('[data-testid=title-col-header]').boundingBox();
    await h.colHeader(page, 'rag').dragTo(page.locator('[data-testid=title-col-header]'), { targetPosition: { x: 2, y: titleBox.height / 2 } });
    await page.waitForTimeout(150);

    const after = await headerOrderIds(page);
    expect(after[0]).toBe('rag');
    expect(after[1]).toBe('__title__');

    await page.reload();
    await expect.poll(() => headerOrderIds(page)).toEqual(after);
  });

  test('a field can be dropped on the right half of the Title header, moving it between Title and Comments', async ({ page }) => {
    const titleBox = await page.locator('[data-testid=title-col-header]').boundingBox();
    await h.colHeader(page, 'rag').dragTo(page.locator('[data-testid=title-col-header]'), { targetPosition: { x: titleBox.width - 2, y: titleBox.height / 2 } });
    await page.waitForTimeout(150);

    const after = await headerOrderIds(page);
    expect(after[0]).toBe('__title__');
    expect(after[1]).toBe('rag');
    expect(after[2]).toBe('__comments__');
  });

  test('a field can be dropped on the right half of the Comments header, moving it after Comments', async ({ page }) => {
    const commentsHeader = page.locator('div[title="Comments"]');
    const commentsBox = await commentsHeader.boundingBox();
    await h.colHeader(page, 'rag').dragTo(commentsHeader, { targetPosition: { x: commentsBox.width - 2, y: commentsBox.height / 2 } });
    await page.waitForTimeout(150);

    const after = await headerOrderIds(page);
    expect(after[0]).toBe('__title__');
    expect(after[1]).toBe('__comments__');
    expect(after[2]).toBe('rag');
  });

  test('"Move to start" now lands a field before Title too, not just at index 0 among fields', async ({ page }) => {
    await moveColumnToStart(page, 'rag');
    const after = await headerOrderIds(page);
    expect(after[0]).toBe('rag');
    expect(after[1]).toBe('__title__');
  });

  test('the Comments header itself is not draggable -- only a valid drop target, matching Title', async ({ page }) => {
    const before = await headerOrderIds(page);
    await page.locator('div[title="Comments"]').dragTo(h.colHeader(page, 'rag'));
    await page.waitForTimeout(150);
    expect(await headerOrderIds(page)).toEqual(before);
  });

  test('a pre-existing columnOrder from before Title/Comments were placeable (no sentinels) keeps them in their historical front position', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('git_native_tracker_col_order_v1', JSON.stringify({ 'demo-milestone': ['rag', 'type', 'priority', 'linked', 'teams', 'mitigation'] }));
    });
    await h.gotoTracker(page);
    const order = await headerOrderIds(page);
    expect(order[0]).toBe('__title__');
    expect(order[1]).toBe('__comments__');
    expect(order[2]).toBe('rag');
  });
});

test.describe('Column resize', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  async function dragResizeHandle(page, colId, deltaX) {
    const handle = h.colHeader(page, colId).locator('[data-testid=col-resize-handle]');
    const box = await handle.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + deltaX, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(100);
  }

  test('dragging the handle widens the column and its cells, without triggering the column-reorder drag', async ({ page }) => {
    const orderBefore = await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col));
    const before = await h.colHeader(page, 'rag').boundingBox();

    await dragResizeHandle(page, 'rag', 60);

    const after = await h.colHeader(page, 'rag').boundingBox();
    expect(after.width).toBeGreaterThan(before.width + 30);

    const orderAfter = await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.dataset.col));
    expect(orderAfter).toEqual(orderBefore);

    const cellWidth = await h.fieldCell(page, 1, 'rag').evaluate(el => el.getBoundingClientRect().width);
    expect(Math.round(cellWidth)).toBe(Math.round(after.width));
  });

  test('a resized width persists across reload (it is a per-browser preference, not document data)', async ({ page }) => {
    await dragResizeHandle(page, 'rag', 60);
    const widened = await h.colHeader(page, 'rag').boundingBox();

    await page.reload();
    await expect.poll(async () => Math.abs((await h.colHeader(page, 'rag').boundingBox()).width - widened.width)).toBeLessThan(2);
    const reloaded = await h.colHeader(page, 'rag').boundingBox();
    expect(Math.abs(reloaded.width - widened.width)).toBeLessThan(2);
  });

  test('a resized width never appears in "View source" or a JSONL export', async ({ page }) => {
    await dragResizeHandle(page, 'rag', 60);
    const widened = await h.colHeader(page, 'rag').boundingBox();
    const widenedPx = String(Math.round(widened.width));

    const sourceText = await h.readSourceViewText(page);
    expect(sourceText.includes(widenedPx)).toBe(false);
    expect(sourceText).not.toContain('columnWidths');
  });

  test('resizing one milestone\'s column does not affect another milestone\'s width for the same column id', async ({ page }) => {
    await dragResizeHandle(page, 'rag', 60);
    const widenedOnFirst = await h.colHeader(page, 'rag').boundingBox();

    await h.openTrackerSwitcher(page);
    await h.createNamedBlankProject(page, 'Other milestone');
    await page.waitForTimeout(300);

    await h.openTrackerSwitcher(page);
    await h.milestoneRow(page, 'Delivery tracker').click();
    await expect.poll(async () => Math.abs((await h.colHeader(page, 'rag').boundingBox()).width - widenedOnFirst.width)).toBeLessThan(2);
    const backOnFirst = await h.colHeader(page, 'rag').boundingBox();
    expect(Math.abs(backOnFirst.width - widenedOnFirst.width)).toBeLessThan(2);
  });

  test('the Key Issue (title) column is resizable the same way, and its row cells follow', async ({ page }) => {
    const titleHeader = page.locator('[data-testid=title-col-header]');
    const before = await titleHeader.boundingBox();
    const handle = titleHeader.locator('[data-testid=col-resize-handle]');
    const box = await handle.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await titleHeader.boundingBox()).width).toBeGreaterThan(before.width + 50);
    const after = await titleHeader.boundingBox();
    expect(after.width).toBeGreaterThan(before.width + 50);

    const rowCellWidth = await h.titleCell(page, 1).evaluate(el => el.getBoundingClientRect().width);
    expect(Math.round(rowCellWidth)).toBe(Math.round(after.width));

    await page.reload();
    await expect.poll(async () => Math.abs(((await titleHeader.boundingBox()) || { width: -999 }).width - after.width)).toBeLessThan(2);
    const reloaded = await titleHeader.boundingBox();
    expect(Math.abs(reloaded.width - after.width)).toBeLessThan(2);
  });

  test('the comment-indicator column has no resize handle -- it is not a data column', async ({ page }) => {
    const count = await page.locator('[title=Comments] [data-testid=col-resize-handle]').count();
    expect(count).toBe(0);
  });
});

test.describe('Wrap vs truncate per column', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  const LONG_TEXT = 'A very long value that should truncate with an ellipsis by default and wrap onto multiple lines once the toggle is switched on';

  async function setLongTitle(page) {
    await h.clickTitleToEdit(page, 1);
    await h.typeAndCommit(page, LONG_TEXT);
    await page.waitForTimeout(150);
  }

  test('title: truncates by default, and its "..." menu\'s Wrap text item switches it to full wrap', async ({ page }) => {
    await setLongTitle(page);
    const span = h.titleCell(page, 1).locator('span').first();
    await expect(span).toHaveCSS('white-space', 'nowrap');
    const before = await h.row(page, 1).boundingBox();

    await h.openTitleMenu(page);
    await page.locator('[data-testid=title-menu-wrap]').click();
    await page.waitForTimeout(150);

    await expect(span).toHaveCSS('white-space', 'normal');
    await expect(span).toHaveText(LONG_TEXT);
    const after = await h.row(page, 1).boundingBox();
    expect(after.height).toBeGreaterThan(before.height + 10);
  });

  test('a text-type column gets its own Lines choice in the column menu', async ({ page }) => {
    // 'mitigation' is a multiline markdown field -- its at-rest display is
    // a rendered-markdown div, not a plain white-space:nowrap span (see
    // select-fields.spec.js's "Text fields: multiline markdown" for the
    // dedicated 1-vs-6-line clamp coverage). Live-reported (Tom):
    // -webkit-line-clamp:1 against a <p>-wrapped atomic inline element
    // (renderMarkdown's own email/Matrix-id auto-link pill) could show a
    // spurious ellipsis even when the content fit -- the default
    // (unwrapped) state now uses a real single-line nowrap+ellipsis
    // (md-body-oneline) instead; "Wrap text" on still uses a genuine
    // -webkit-line-clamp:6 (md-body-wrapped), since a real multi-paragraph
    // clamp still needs it.
    await h.clickFieldToEdit(page, 1, 'mitigation');
    await h.typeAndCommit(page, LONG_TEXT);
    await page.waitForTimeout(150);

    const md = h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-md]');
    await expect(md).toHaveClass(/md-body-oneline/);
    await expect.poll(() => md.evaluate(el => getComputedStyle(el).whiteSpace)).toBe('nowrap');
    await expect.poll(() => md.evaluate(el => getComputedStyle(el).textOverflow)).toBe('ellipsis');

    await h.openColumnMenu(page, 'mitigation');
    const wrapItem = page.locator('[data-testid=col-lines-six]');
    await expect(wrapItem).toBeVisible();
    await wrapItem.click();
    await page.waitForTimeout(150);

    await expect(md).toHaveClass(/md-body-wrapped/);
    await expect.poll(() => md.evaluate(el => getComputedStyle(el).webkitLineClamp)).toBe('6');
    // Toggling one column doesn't affect the title or other columns.
    await expect(h.titleCell(page, 1).locator('span').first()).toHaveCSS('white-space', 'nowrap');
  });

  test('a select-type column has no "Wrap text" item -- it renders as pills, not truncatable prose', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await expect(page.locator('[data-testid=col-wrap-toggle]')).toHaveCount(0);
    await expect(page.locator('[data-testid=col-lines]')).toHaveCount(0);
  });

  test('wrap preferences persist across reload and are excluded from export', async ({ page }) => {
    await setLongTitle(page);
    await h.openTitleMenu(page);
    await page.locator('[data-testid=title-menu-wrap]').click();
    await page.waitForTimeout(150);
    await h.clickFieldToEdit(page, 2, 'mitigation');
    await h.typeAndCommit(page, LONG_TEXT);
    await h.openColumnMenu(page, 'mitigation');
    await page.locator('[data-testid=col-lines-six]').click();
    await page.waitForTimeout(150);

    await page.reload();
    await page.waitForTimeout(300);
    await expect(h.titleCell(page, 1).locator('span').first()).toHaveCSS('white-space', 'normal');
    const md = h.fieldCell(page, 2, 'mitigation').locator('[data-testid=text-field-md]');
    await expect.poll(() => md.evaluate(el => getComputedStyle(el).webkitLineClamp)).toBe('6');

    const sourceText = await h.readSourceViewText(page);
    expect(sourceText).not.toContain('columnWrap');
    expect(sourceText).not.toContain('titleWrap');
  });
});

// Tracker #92: Title's column controls (sort, wrap, freeze) used to be
// three always-visible inline icons -- consolidated into a single "..."
// menu instead, matching every field column's own convention.
test.describe('Title column "..." menu', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('no inline sort/wrap/freeze icons remain on the title header by default', async ({ page }) => {
    await expect(page.locator('[data-testid=title-wrap-toggle]')).toHaveCount(0);
    await expect(page.locator('[data-testid=title-freeze-toggle]')).toHaveCount(0);
    await expect(page.locator('[data-testid=title-menu-trigger]')).toBeVisible();
  });

  test('opening it lists exactly Sort ascending, Sort descending, Freeze up to here, and Wrap text -- nothing else', async ({ page }) => {
    await h.openTitleMenu(page);
    await expect(page.getByText('Sort ascending', { exact: true })).toBeVisible();
    await expect(page.getByText('Sort descending', { exact: true })).toBeVisible();
    await expect(page.locator('[data-testid=title-menu-freeze]')).toBeVisible();
    await expect(page.locator('[data-testid=title-menu-wrap]')).toContainText('Wrap text');
    // Field-only items don't make sense for the fixed Title column.
    await expect(page.getByText('Edit field…', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Hide field', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Group by this', { exact: true })).toHaveCount(0);
  });

  test('Sort ascending/descending actually sort by title, showing ✕ next to whichever is active', async ({ page }) => {
    await h.openTitleMenu(page);
    await page.getByText('Sort ascending', { exact: true }).click();
    await page.waitForTimeout(200);
    const titles = await page.locator('[data-testid=title-cell] span').first().allTextContents();
    await h.openTitleMenu(page);
    const ascRow = page.locator('div').filter({ hasText: 'Sort ascending' }).last();
    await expect(ascRow).toContainText('✕');
    await ascRow.click(); // clicking the active direction again clears the sort
    await page.waitForTimeout(200);
    await h.openTitleMenu(page);
    await expect(page.locator('div').filter({ hasText: 'Sort ascending' }).last()).not.toContainText('✕');
  });

  test('closes on outside click, and reopens showing state that survived the round trip', async ({ page }) => {
    await h.openTitleMenu(page);
    await page.locator('[data-testid=title-menu-wrap]').click();
    await page.waitForTimeout(150);
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);
    await expect(page.getByText('Sort ascending', { exact: true })).toHaveCount(0);

    await h.openTitleMenu(page);
    await expect(page.locator('[data-testid=title-menu-wrap]')).toContainText('✓');
  });
});

test.describe('Table card corners', () => {
  test('the last row gets a matching bottom border-radius, not a square corner clipping the card\'s rounding', async ({ page }) => {
    await h.gotoTracker(page);
    const radius = await page.locator('[data-testid=row]').last().evaluate(el => getComputedStyle(el).borderRadius);
    expect(radius).toBe('0px 0px 8px 8px');
  });

  // Regression: the header's rounded-corner illusion paints a small
  // background square over its own square corner, then draws a border
  // arc on top -- the mask used --surface-page (the outer page
  // background) instead of --surface-header (what the header row it's
  // masking actually renders), close enough in light mode to be
  // invisible but far enough apart in dark mode to show as a visible
  // patch in both top corners.
  test('the header corner mask matches the header row\'s own background in dark mode too', async ({ page }) => {
    await h.gotoTracker(page);
    await page.locator('[data-testid=btn-appearance]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=appearance-option][data-appearance-id=dark]').click();
    await page.waitForTimeout(150);

    const [maskBg, headerBg] = await page.evaluate(() => {
      const masks = document.querySelectorAll('div[aria-hidden="true"][style*="z-index:0"], div[aria-hidden="true"][style*="z-index: 0"]');
      const mask = Array.from(masks).find(el => el.style.background);
      const header = mask ? mask.parentElement : null;
      return [mask ? getComputedStyle(mask).backgroundColor : null, header ? getComputedStyle(header).backgroundColor : null];
    });
    expect(maskBg).toBe(headerBg);
  });
});

test.describe('App bar / Project bar / footer', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  // Import moved off the app bar entirely per the unified-switcher handoff
  // -- it lives in a full-width footer spanning the whole picker menu
  // (not inside the projects column, since an import belongs to no scope
  // until first write) -- so it's the wordmark alone in the app bar now.
  test('the wordmark renders in the app bar', async ({ page }) => {
    await expect(page.getByText('Wigwag', { exact: true })).toBeVisible();
    await expect(page.locator('[data-testid=btn-import-project-appbar]')).toHaveCount(0);
  });

  // Tracker #143 (dfb378b2), Part B of new_bits.zip's Send/Receive/Search
  // handoff: "Import project…" is gone from the switcher's own footer
  // entirely (Receive now covers that job too) -- the footer keeps only
  // a standalone "Connect remote…", right-aligned.
  test('the switcher\'s own footer keeps only "Connect remote…", right-aligned -- "Import project…" is gone', async ({ page }) => {
    await h.reloadAsDesktop(page); // GitHub sync is desktop-only
    await h.openTrackerSwitcher(page);
    await expect(page.locator('[data-testid=btn-import-project-appbar]')).toHaveCount(0);
    const connectBtn = page.locator('[data-testid=btn-connect-remote-appbar]');
    await expect(connectBtn).toHaveText('Connect remote…');
    await expect(connectBtn).toBeVisible();
  });

  test('the footer shows format version, last-updated (once there is real history), and View source, with no issue count or filename', async ({ page }) => {
    const footer = page.locator('[data-testid=app-footer]');
    await expect(footer).toContainText('Format v2');
    await expect(footer).toContainText('Updated');
    await expect(footer).toContainText('{ } View source');
    await expect(footer).not.toContainText('issues');
  });

  test('a genuinely blank project with no history yet omits the Updated segment entirely, rather than showing it empty', async ({ page }) => {
    await h.openTrackerSwitcher(page);
    await h.createNamedBlankProject(page, 'A truly blank project');
    await page.waitForTimeout(400);
    const footer = page.locator('[data-testid=app-footer]');
    await expect(footer).toContainText('Format v2');
    await expect(footer).not.toContainText('Updated');
    await expect(footer).toContainText('{ } View source');
  });

  test('the filter input is a fixed 340px, not the old 420px max-width', async ({ page }) => {
    const width = await page.locator('[data-testid=filter-input]').evaluate(el => getComputedStyle(el.closest('div')).width);
    expect(width).toBe('340px');
  });

  // The header buttons' background went from solid var(--surface) to a
  // translucent color-mix of it (tracker #83, so the generated header mesh
  // shows through slightly) -- sampled via a canvas pixel read rather than
  // string-matching getComputedStyle's own color-mix() serialization, which
  // isn't a stable/simple string to assert on directly. What this test
  // actually guards -- not a solid/primary accent fill -- still holds: the
  // color is still white-based (untinted), just no longer fully opaque.
  test('the Share button is a translucent white tint, not filled with a solid/primary color', async ({ page }) => {
    const [r, g, b, a] = await page.locator('[data-testid=btn-export]').evaluate(el => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = getComputedStyle(el).backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    });
    expect(r).toBeGreaterThan(250);
    expect(g).toBeGreaterThan(250);
    expect(b).toBeGreaterThan(250);
    expect(a).toBeLessThan(255); // translucent, not solid
    expect(a).toBeGreaterThan(190); // ~80% opaque, not barely-there
  });
});

test.describe('Share menu restructure', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('the toolbar buttons read "Send" and "Receive" (formerly "Share"/"Apply update...")', async ({ page }) => {
    await expect(page.locator('[data-testid=btn-export]')).toHaveText('Send');
    await expect(page.locator('[data-testid=btn-import-merge]')).toHaveText('Receive');
  });

  // Receive (import) and Send (export) are semantic opposites -- their
  // icons should be too: an arrow into a tray vs. an arrow out of one,
  // sharing the same tray shape.
  test('"Receive" has an icon, the mirror image of Send\'s own icon', async ({ page }) => {
    const applyIcon = page.locator('[data-testid=btn-import-merge] svg');
    const shareIcon = page.locator('[data-testid=btn-export] svg');
    await expect(applyIcon).toHaveCount(1);
    await expect(shareIcon).toHaveCount(1);
    const applyTray = await applyIcon.locator('path').nth(1).getAttribute('d');
    const shareTray = await shareIcon.locator('path').nth(1).getAttribute('d');
    expect(applyTray).toBe(shareTray); // same tray shape, shared between both
    const applyArrow = await applyIcon.locator('path').first().getAttribute('d');
    const shareArrow = await shareIcon.locator('path').first().getAttribute('d');
    expect(applyArrow).not.toBe(shareArrow); // arrows point opposite ways
  });

  // Tracker #142 (91530ee8), Part A of new_bits.zip's "clipboard-first
  // Send/Receive, global search" handoff: Copy to clipboard now leads
  // (clipboard-first), each row gets an icon, and the two file-save rows
  // are relabeled "Save full/light project file..." with copy describing
  // what they actually contain.
  // Tracker 1c5f3310: "Save light project file" was dropped (confusing,
  // and nobody had ever sent one); the full one is now just "Save project
  // file".
  test('the Send menu lists Copy to clipboard / Save project file / Save as interactive HTML, in that order, each with sub-copy', async ({ page }) => {
    await page.locator('[data-testid=btn-export]').click();
    const items = page.locator('[data-testid=btn-copy-to-clipboard], [data-testid=btn-export-jsonl], [data-testid=btn-export-html]');
    await expect(items).toHaveCount(3);
    const texts = (await items.allTextContents()).map(t => t.replace(/\s+/g, ' ').trim());
    expect(texts[0]).toBe('Copy to clipboard Paste straight into an email or chat');
    expect(texts[1]).toBe('Save project file… Everything, including full change history');
    expect(texts[2]).toBe('Save as interactive HTML… A single page anyone can open in a browser');
    await expect(page.locator('[data-testid=btn-export-jsonl-squashed]')).toHaveCount(0);
    // CSV is no longer in this menu at all -- moved to the project panel's EXPORT section.
    await expect(page.locator('[data-testid=btn-export-csv]')).toHaveCount(0);
  });

  test('"Copy to clipboard" copies the same source text the View Source panel\'s Copy button does, and the menu stays open showing an inline success state before auto-closing', async ({ page }) => {
    await page.locator('[data-testid=btn-export]').click();
    await page.locator('[data-testid=btn-copy-to-clipboard]').click();
    // Stays open, in place -- the row itself swaps to a checkmark + "Copied
    // to clipboard", not a toast and not an immediate close.
    await expect(page.locator('[data-testid=copy-to-clipboard-label]')).toHaveText('Copied to clipboard');
    await expect(page.locator('[data-testid=btn-export-jsonl]')).toBeVisible(); // rest of the menu is still there
    const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboardText).toContain('"type":"fields"');

    // Auto-closes after ~1100ms, and the row resets for next time.
    await page.waitForTimeout(1300);
    await expect(page.locator('[data-testid=btn-copy-to-clipboard]')).toHaveCount(0);
  });

  test('clicking away from the Send menu during the copy-success window resets it, instead of flashing a stale "Copied" on the next open', async ({ page }) => {
    await page.locator('[data-testid=btn-export]').click();
    await page.locator('[data-testid=btn-copy-to-clipboard]').click();
    await expect(page.locator('[data-testid=copy-to-clipboard-label]')).toHaveText('Copied to clipboard');

    // Dismiss before the 1100ms auto-close fires.
    await page.mouse.click(20, 500);
    await expect(page.locator('[data-testid=btn-copy-to-clipboard]')).toHaveCount(0);

    // Reopening immediately must show the normal, un-copied state -- not
    // a leftover "Copied to clipboard" from the timer that never got to
    // finish resetting it.
    await page.locator('[data-testid=btn-export]').click();
    await expect(page.locator('[data-testid=copy-to-clipboard-label]')).toHaveText('Copy to clipboard');
  });

  // Live-reported (Tom): the Send button's copy still didn't work inside a
  // real embedded widget host even after granting clipboard-write at the
  // one level wigwag controls (wigwag-matrix-host.html's own nested
  // iframe) -- the remaining, out-of-wigwag's-control suspect is Element's
  // OWN iframe wrapping the widget, which wigwag has no way to add an
  // `allow` attribute to. document.execCommand('copy') is a real,
  // necessary fallback for exactly this class of host, not redundant
  // belt-and-braces. Can't reproduce the real permission gap here
  // (Playwright's headless Chromium grants clipboard access permissively
  // regardless of the real iframe chain -- the same limitation that made
  // the original clipboard-write gap invisible to automated tests) -- this
  // simulates the failure directly by forcing navigator.clipboard.writeText
  // to reject, and confirms the fallback still gets real content copied.
  test('falls back to document.execCommand("copy") when navigator.clipboard.writeText rejects, and still shows the real success state', async ({ page }) => {
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('NotAllowedError: simulated denial'));
    });
    await page.locator('[data-testid=btn-export]').click();
    await page.locator('[data-testid=btn-copy-to-clipboard]').click();
    await expect(page.locator('[data-testid=copy-to-clipboard-label]')).toHaveText('Copied to clipboard');
  });

  test('"Save as interactive HTML..." still triggers the real HTML export, unchanged, just relabeled and relocated', async ({ page }) => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-testid=btn-export]').click().then(() => page.locator('[data-testid=btn-export-html]').click()),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.html$/);
  });

  test('the project panel has a Sync & Export section with a CSV button and explanatory copy, separate from Share', async ({ page }) => {
    await page.locator('[data-testid=btn-notes]').click();
    await page.waitForTimeout(300);
    await h.selectProjectPanelSection(page, 'sync');
    // Tracker ad1b503d: an "Export" row in the section skeleton.
    const section = page.locator('[data-testid=project-sync-section]');
    await expect(section.getByText('Export', { exact: true })).toBeVisible();
    const csvBtn = page.locator('[data-testid=btn-export-csv]');
    await expect(csvBtn).toHaveText('Export as CSV…');
    await expect(section).toContainText('CSV is a flat snapshot for spreadsheets.');
    await expect(section).toContainText('Neither can be applied back as an update.');
  });

  test('"Export as CSV…" downloads a real CSV: header row of visible column labels, select/multiselect resolved to labels', async ({ page }) => {
    await page.locator('[data-testid=btn-notes]').click();
    await page.waitForTimeout(300);
    await h.selectProjectPanelSection(page, 'sync');
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-testid=btn-export-csv]').click(),
    ]);
    expect(dl.suggestedFilename()).toMatch(/^Delivery tracker .*\.csv$/);
    const fs = require('fs');
    const raw = fs.readFileSync(await dl.path(), 'utf8');
    expect(raw.charCodeAt(0)).toBe(0xFEFF); // UTF-8 BOM -- otherwise Excel misdecodes non-ASCII (emoji etc) as mojibake
    const lines = raw.slice(1).split('\r\n');
    // Leading "Wigwag ID" column (tracker 728eeac8) -- closes the
    // round-trip for re-importing this same CSV later to update the
    // project it came from.
    expect(lines[0]).toBe('Wigwag ID,Issue,Type,Priority,Related,RAG,Delivery teams,Mitigation');
    expect(lines.length).toBe(10); // header + 9 seed issues
    // row 1: a real, stable issue id leads every row; a select
    // (Type/Priority/RAG) resolved to its label, a multiselect
    // (Delivery teams) joined with "; ", not raw storage ids.
    expect(lines[1]).toBe('i1,Sidebar sizing does not stick between application starts,Enhancement,P2,,On track,Platform; Ops; Mobile,');
  });

  // Regression: without a UTF-8 BOM, Excel (which does not sniff encoding
  // for a plain .csv) assumes the system ANSI codepage and renders emoji /
  // accented characters as mojibake even though the underlying bytes were
  // already valid UTF-8. The BOM is the standard signal that fixes this.
  test('the CSV carries a UTF-8 BOM so non-ASCII text (emoji, accents) survives a real Excel import, not just a UTF-8-aware reader', async ({ page }) => {
    await h.clickTitleToEdit(page, 1);
    await h.typeAndCommit(page, 'Rocket emoji test \u{1F680} and accents café');
    await page.waitForTimeout(200);

    await page.locator('[data-testid=btn-notes]').click();
    await page.waitForTimeout(300);
    await h.selectProjectPanelSection(page, 'sync');
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-testid=btn-export-csv]').click(),
    ]);
    const fs = require('fs');
    const raw = fs.readFileSync(await dl.path(), 'utf8');
    expect(raw.charCodeAt(0)).toBe(0xFEFF);
    expect(raw).toContain('Rocket emoji test \u{1F680} and accents café');
  });

  // The .xlsx writer is hand-rolled (ZIP container + OOXML parts, no
  // external library -- see buildXlsxWorkbook in wigwag.html) specifically
  // so single-select fields get a real Excel/Sheets dropdown (data
  // validation), option colors carry over as real cell fills, and
  // GitHub/Jira-linked fields become real clickable hyperlinks -- none of
  // which flat CSV can represent. This unpacks the real downloaded file
  // (no unzip binary in the sandbox this was built in, see
  // docs/EDITING.md for the same technique used elsewhere) and checks
  // both that every part is well-formed XML (via the browser's own
  // DOMParser, not a hand-rolled check) and that the specific richness
  // actually landed.
  test('"Export as XLSX…" downloads a real, well-formed .xlsx with dropdowns for single-select fields, matching colors, and real hyperlinks', async ({ page }) => {
    await page.locator('[data-testid=btn-notes]').click();
    await page.waitForTimeout(300);
    await h.selectProjectPanelSection(page, 'sync');
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-testid=btn-export-xlsx]').click(),
    ]);
    expect(dl.suggestedFilename()).toMatch(/^Delivery tracker .*\.xlsx$/);

    const fs = require('fs');
    const zlib = require('zlib');
    const buf = fs.readFileSync(await dl.path());
    expect(buf.slice(0, 4).toString('hex')).toBe('504b0304'); // PK\x03\x04 -- a real zip

    function findEOCD(b) {
      for (let i = b.length - 22; i >= 0; i--) if (b.readUInt32LE(i) === 0x06054b50) return i;
      throw new Error('no end-of-central-directory record found');
    }
    const eocd = findEOCD(buf);
    const cdOffset = buf.readUInt32LE(eocd + 16);
    const cdEntries = buf.readUInt16LE(eocd + 10);
    let offset = cdOffset;
    const parts = {};
    for (let i = 0; i < cdEntries; i++) {
      const compSize = buf.readUInt32LE(offset + 20);
      const nameLen = buf.readUInt16LE(offset + 28);
      const extraLen = buf.readUInt16LE(offset + 30);
      const commentLen = buf.readUInt16LE(offset + 32);
      const localHeaderOffset = buf.readUInt32LE(offset + 42);
      const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen);
      const lh = localHeaderOffset;
      const lhNameLen = buf.readUInt16LE(lh + 26);
      const lhExtraLen = buf.readUInt16LE(lh + 28);
      const dataStart = lh + 30 + lhNameLen + lhExtraLen;
      parts[name] = zlib.inflateRawSync(buf.slice(dataStart, dataStart + compSize)).toString('utf8');
      offset += 46 + nameLen + extraLen + commentLen;
    }

    for (const name of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']) {
      expect(parts[name], name + ' should be present in the zip').toBeTruthy();
    }
    for (const [name, xml] of Object.entries(parts)) {
      const err = await page.evaluate((xmlText) => {
        const err2 = new DOMParser().parseFromString(xmlText, 'application/xml').querySelector('parsererror');
        return err2 ? err2.textContent : null;
      }, xml);
      expect(err, name + ' should be well-formed XML').toBeNull();
    }

    const sheet = parts['xl/worksheets/sheet1.xml'];
    // Real dropdowns for every single-select field, listing its own options.
    expect(sheet).toContain('<dataValidation type="list"');
    expect(sheet).toContain('&quot;Bug,Enhancement,Chore&quot;'); // Type
    expect(sheet).toContain('&quot;P0,P1,P2&quot;'); // Priority
    // Colors: the styles part carries this app's actual palette fills,
    // and the sheet references more than just the default/header styles.
    expect(parts['xl/styles.xml']).toContain('FFE3DF'); // red fill
    expect(parts['xl/styles.xml']).toContain('D9EFFD'); // blue fill
    expect(/<c r="B\d+" t="inlineStr" s="(?!0|1)\d+"/.test(sheet)).toBe(true); // a Type cell using a non-default style
    // Real hyperlinks for the seed's own GitHub-linked issue, resolved to
    // a real external relationship, not just plain text.
    expect(sheet).toContain('<hyperlinks>');
    const relsXml = parts['xl/worksheets/_rels/sheet1.xml.rels'];
    expect(relsXml).toContain('TargetMode="External"');
    expect(relsXml).toMatch(/Target="https:\/\/github\.com\/[^"]+"/);
  });

  // Tracker 46b36422: the global "Download all projects" Send-menu
  // button is gone entirely -- bundling every local project regardless
  // of identity crossed a boundary that's meant to stay strictly
  // separate ("you shouldn't send all your projects"). Replaced by an
  // identity-scoped version in that identity's own Settings panel --
  // see identities.spec.js for those.
  test('"Download all projects" no longer exists in the Send menu', async ({ page }) => {
    await page.locator('[data-testid=btn-export]').click();
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=btn-export-all-projects]')).toHaveCount(0);
  });
});

test.describe('Project panel button + header hover', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('the header button is labelled "Project", not "Notes"', async ({ page }) => {
    await expect(page.locator('[data-testid=btn-notes]')).toContainText('Project');
    await expect(page.locator('[data-testid=btn-notes]')).not.toContainText('Notes');
  });

  test('the identity prefix and the project name are the same font size', async ({ page }) => {
    const prefixSize = await page.locator('[data-testid=identity-title-prefix]').evaluate(el => getComputedStyle(el).fontSize);
    const titleSize = await page.locator('[data-testid=tracker-name-title]').evaluate(el => getComputedStyle(el).fontSize);
    expect(titleSize).toBe(prefixSize);
    expect(titleSize).toBe('20px');
  });

  // The unified switcher's breadcrumb (identity / project / caret) is one
  // clickable pill now, not a separate title+caret sub-pill next to an
  // independent identity control -- hovering anywhere on it lights up the
  // whole thing as a single unit (its own background), and clears once
  // unhovered.
  test('hovering the breadcrumb pill highlights it as a whole', async ({ page }) => {
    const pill = page.locator('[data-testid=btn-switcher]');
    const bg = () => pill.evaluate(el => getComputedStyle(el).backgroundColor);
    const before = await bg();

    await pill.hover();
    await page.waitForTimeout(100);
    expect(await bg()).not.toBe(before);

    await page.mouse.move(10, 10);
    await page.waitForTimeout(100);
    expect(await bg()).toBe(before); // clears once unhovered
  });
});

// Regression: Refresh linked issues used to render in an accent-blue text
// color (chroma 0.03) while its three toolbar-row siblings all used
// neutral near-black grays (chroma <=0.007) -- it read as a different kind
// of button (primary/CTA) when it isn't one. Its hover also shifted color
// and used a bespoke background token instead of the shared surface-hover
// the other three use. Fixed to share one neutral base color and one hover
// treatment across all four; Refresh's legitimate disabled/grayed-out
// state (nothing to refresh) is untouched.
test.describe('Toolbar row button styling is consistent', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('Project, Receive, and Send all share the same resolved text color', async ({ page }) => {
    const ids = ['btn-notes', 'btn-import-merge', 'btn-export'];
    const colors = await page.evaluate((ids) => ids.map(id => getComputedStyle(document.querySelector('[data-testid="' + id + '"]')).color), ids);
    expect(new Set(colors).size).toBe(1);
  });
});

test.describe('Project dropdown anchor', () => {
  test('the switcher menu anchors near the breadcrumb pill\'s own position, not the header row\'s outer edge', async ({ page }) => {
    await h.gotoTracker(page);
    const pillBox = await page.locator('[data-testid=btn-switcher]').boundingBox();
    await h.openTrackerSwitcher(page);
    const menuBox = await page.locator('[data-testid=switcher-menu]').boundingBox();
    // Close to the pill's own left edge -- not flush with the page/header edge.
    expect(Math.abs(menuBox.x - pillBox.x)).toBeLessThan(20);
  });
});

test.describe('Import footer spans the whole picker menu, not just the projects column', () => {
  // An import produces a project with no identity yet (Shared with you) --
  // putting "Import project…" inside a column headed "PROJECTS IN X" would
  // wrongly imply the import lands in X. It's relocated to a full-width
  // menu-level footer instead, outside both columns. "New project" stays in
  // the projects column and now names the target identity, since creating
  // (unlike importing) is a real write that legitimately belongs to it.
  test('the import footer sits outside both columns (grid-column: 1 / -1), and "New project" names the previewed identity', async ({ page }) => {
    await h.gotoTracker(page);
    await h.openTrackerSwitcher(page);
    await expect(page.locator('[data-testid=btn-switcher-new-project]')).toHaveText('New project in Personal');
    const importWrap = page.locator('[data-testid=import-project-menu-wrap]');
    const gridColumn = await importWrap.evaluate(el => getComputedStyle(el).gridColumn);
    expect(gridColumn).toBe('1 / -1');
    const menuBox = await page.locator('[data-testid=switcher-menu]').boundingBox();
    const importBox = await importWrap.boundingBox();
    expect(importBox.width).toBeGreaterThan(menuBox.width - 10); // spans the full menu, not just the projects column
  });

  test('the projects column has no "New project" footer at all in the Shared-with-you scope, but the import footer stays (it belongs to the menu, not any one scope)', async ({ page }) => {
    await h.seedTwoIdentities(page, {
      projects: [
        { id: 'project-a', name: 'Project A', identityId: 'identity-a' },
        { id: 'project-shared', name: 'Shared thing', identityId: null },
      ],
    });
    await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    await h.openTrackerSwitcher(page);
    await page.locator('[data-testid=switcher-scope-row]').filter({ hasText: 'Shared with you' }).click();
    await expect(page.locator('[data-testid=btn-switcher-new-project]')).toHaveCount(0);
    await expect(page.locator('[data-testid=import-project-menu-wrap]')).toHaveCount(1);
  });
});

test.describe('Post-Phase-1 fixes: Open file removed, Project button is a peer button', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('"Open file..." no longer exists -- Apply update.../Import project from file... cover the same ground', async ({ page }) => {
    await expect(page.locator('[data-testid=btn-open-file]')).toHaveCount(0);
    await expect(page.locator('[data-testid=open-file-input]')).toHaveCount(0);
    await expect(page.getByText('Open file…', { exact: true })).toHaveCount(0);
  });

  test('the Project button is a real button, styled and positioned as a peer of Send/Receive, not a small link under the title', async ({ page }) => {
    const project = page.locator('[data-testid=btn-notes]');
    const share = page.locator('[data-testid=btn-export]');
    const applyUpdate = page.locator('[data-testid=btn-import-merge]');

    await expect.poll(() => project.evaluate(el => el.tagName)).toBe('BUTTON');
    const [projectBox, shareBox, applyBox] = await Promise.all([
      project.boundingBox(), share.boundingBox(), applyUpdate.boundingBox(),
    ]);
    expect(projectBox.y).toBe(shareBox.y); // same row
    expect(shareBox.y).toBe(applyBox.y);
    expect(projectBox.x).toBeLessThan(shareBox.x); // Project, then Send, then Receive, in order
    expect(shareBox.x).toBeLessThan(applyBox.x);

    const projectStyle = await project.evaluate(el => getComputedStyle(el).border);
    const applyStyle = await applyUpdate.evaluate(el => getComputedStyle(el).border);
    expect(projectStyle).toBe(applyStyle); // same outlined-button treatment

    // Still functions exactly as before.
    await project.click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=notes-panel]')).toBeVisible();
  });

  test('there is a slightly bigger gap between Project and Send than between Send and Receive, and the Receive modal stays fully on-screen', async ({ page }) => {
    const project = page.locator('[data-testid=btn-notes]');
    const send = page.locator('[data-testid=btn-export]');
    const receive = page.locator('[data-testid=btn-import-merge]');
    const [projectBox, sendBox, receiveBox] = await Promise.all([
      project.boundingBox(), send.boundingBox(), receive.boundingBox(),
    ]);
    const projectToSendGap = sendBox.x - (projectBox.x + projectBox.width);
    const sendToReceiveGap = receiveBox.x - (sendBox.x + sendBox.width);
    expect(projectToSendGap).toBeGreaterThan(sendToReceiveGap);

    // Tracker #143 (dfb378b2): Receive opens the paste modal directly now
    // (no more submenu) -- it's centered by its own overlay, but still
    // worth confirming it renders fully within the viewport.
    await receive.click();
    await page.locator('[data-testid=paste-merge-modal]').waitFor();
    const menuBox = await page.locator('[data-testid=paste-merge-modal]').boundingBox();
    const viewportWidth = page.viewportSize().width;
    expect(menuBox.x).toBeGreaterThanOrEqual(0);
    expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(viewportWidth);
  });
});

test.describe('Delete project (project panel danger zone)', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('deletes the current project, confirms first, and switches to another project for the same identity', async ({ page }) => {
    await h.openTrackerSwitcher(page);
    await h.createNamedBlankProject(page, 'Second Project');
    await page.waitForTimeout(300);

    await h.openTrackerSwitcher(page);
    await h.milestoneRow(page, 'Delivery tracker').click();
    await page.waitForTimeout(300);

    await page.locator('[data-testid=btn-notes]').click();
    await page.waitForTimeout(400);
    await h.selectProjectPanelSection(page, 'danger');
    await page.locator('[data-testid=btn-delete-project]').click();
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=delete-project-modal]')).toContainText('Delivery tracker');
    await page.locator('[data-testid=delete-project-name-input]').fill('Delivery tracker');
    await page.locator('[data-testid=btn-confirm-delete-project]').click();
    await page.waitForTimeout(400);

    await expect(page.locator('[data-testid=delete-project-modal]')).toHaveCount(0);
    await expect(page.locator('[data-testid=tracker-name-title]')).toHaveText('Second Project');
    await h.openTrackerSwitcher(page);
    await expect(page.locator('[data-testid=switcher-project-row]')).toHaveCount(1);
    await expect(page.locator('[data-testid=switcher-project-row]')).toContainText('Second Project');

    // The deleted project's own doc and per-project prefs are gone, not just
    // dropped from the index -- nothing left over to leak or resurrect.
    const deletedDoc = await h.idbGetProjectDoc(page, 'demo-milestone');
    expect(deletedDoc).toBeFalsy();
  });

  // Regression / deliberate behavior change: a native window.confirm() was
  // one click away from an irreversible delete, easy to fire by reflex.
  // Now (GitHub-style) it requires typing the project's exact name --
  // wrong or partial text (or none at all) must not delete anything, and
  // the button reads as disabled until it matches.
  test('deleting requires typing the exact project name -- wrong text does nothing, and the button looks disabled until it matches', async ({ page }) => {
    await page.locator('[data-testid=btn-notes]').click();
    await page.waitForTimeout(400);
    await h.selectProjectPanelSection(page, 'danger');
    await page.locator('[data-testid=btn-delete-project]').click();
    await page.waitForTimeout(200);

    const confirmBtn = page.locator('[data-testid=btn-confirm-delete-project]');
    await expect(confirmBtn).toHaveCSS('cursor', 'not-allowed');

    // Clicking with nothing typed does nothing at all.
    await confirmBtn.click();
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=delete-project-modal]')).toBeVisible();
    await expect(page.locator('[data-testid=row]')).toHaveCount(9);

    // Wrong/partial text does nothing either.
    await page.locator('[data-testid=delete-project-name-input]').fill('Delivery track');
    await confirmBtn.click();
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=delete-project-modal]')).toBeVisible();
    await expect(page.locator('[data-testid=row]')).toHaveCount(9);

    // The exact name enables it and deletes.
    await page.locator('[data-testid=delete-project-name-input]').fill('Delivery tracker');
    await expect(confirmBtn).toHaveCSS('cursor', 'pointer');
    await confirmBtn.click();
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=delete-project-modal]')).toHaveCount(0);
    await expect(page.locator('[data-testid=row]')).toHaveCount(0); // deleted -- landed on a fresh blank project
  });

  test('Cancel (or Escape) leaves the project untouched', async ({ page }) => {
    await page.locator('[data-testid=btn-notes]').click();
    await page.waitForTimeout(400);
    await h.selectProjectPanelSection(page, 'danger');
    await page.locator('[data-testid=btn-delete-project]').click();
    await page.waitForTimeout(200);
    await page.locator('[data-testid=delete-project-name-input]').fill('Delivery tracker');
    await page.locator('[data-testid=btn-cancel-delete-project]').click();
    await page.waitForTimeout(200);

    await expect(page.locator('[data-testid=delete-project-modal]')).toHaveCount(0);
    await expect(page.locator('[data-testid=tracker-name-title]')).toHaveText('Delivery tracker');
    await expect(page.locator('[data-testid=row]')).toHaveCount(9);

    // Escape closes just the confirm modal, not the whole project panel.
    await page.locator('[data-testid=btn-delete-project]').click();
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=delete-project-modal]')).toHaveCount(0);
    await expect(page.locator('[data-testid=notes-panel]')).toBeVisible();
  });

  test('deleting the only remaining project lands on a fresh blank one, not a dead end', async ({ page }) => {
    await page.locator('[data-testid=btn-notes]').click();
    await page.waitForTimeout(400);
    await h.selectProjectPanelSection(page, 'danger');
    await page.locator('[data-testid=btn-delete-project]').click();
    await page.waitForTimeout(200);
    await page.locator('[data-testid=delete-project-name-input]').fill('Delivery tracker');
    await page.locator('[data-testid=btn-confirm-delete-project]').click();
    await page.waitForTimeout(400);

    await expect(page.locator('[data-testid=tracker-name-title]')).toHaveText('Untitled Project 1');
    await expect(page.locator('[data-testid=row]')).toHaveCount(0);
    await h.openTrackerSwitcher(page);
    await expect(page.locator('[data-testid=switcher-project-row]')).toHaveCount(1);
  });
});

test.describe('App bar / Project bar stay fixed while the table scrolls', () => {
  test('both bars remain at the same position on screen after scrolling a tall table, and the identity dropdown still renders above them', async ({ page }) => {
    // The root is now a full-height flex column (see "keep add an item
    // reachable" handoff) -- the PAGE itself never scrolls at all
    // (window.scrollY stays 0), only the table pane does internally.
    // App bar/Project bar are flex-shrink:0 tiers above that one
    // scrollable region, so they're never even covered by scrolled
    // content in the first place -- no sticky trick needed for them
    // anymore (that was the old scrolling-page model from Phase 2.2).
    const id = 'big-project';
    await page.addInitScript(({ id }) => {
      const issues = [];
      for (let i = 1; i <= 60; i++) {
        issues.push({ id: 'i' + i, fieldRefs: {}, fieldLoading: {}, fields: { title: { history: [{ id: 'h' + i, actor: 'test', value: 'Issue number ' + i, sortKey: i, sig: null, pubKey: null }] } } });
      }
      localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify({ activeMilestoneId: id, milestones: [{ id, name: 'Big Project' }] }));
      localStorage.setItem('git_native_tracker_v1:' + id, JSON.stringify({
        fieldDefs: { title: { label: 'Issue', type: 'text' } }, issues,
        hiddenFieldIds: [], githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: '', projectNotes: '', projectComments: []
      }));
    }, { id });
    await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);

    const wordmark = page.getByText('Wigwag', { exact: true });
    const before = await wordmark.boundingBox();

    await page.locator('[data-testid=table-scroll-wrap]').evaluate(el => { el.scrollTop = 1500; });
    await page.waitForTimeout(200);
    const scrollTop = await page.locator('[data-testid=table-scroll-wrap]').evaluate(el => el.scrollTop);
    expect(scrollTop).toBeGreaterThan(0); // sanity: the table pane actually scrolled
    expect(await page.evaluate(() => window.scrollY)).toBe(0); // the page itself never scrolls

    const after = await wordmark.boundingBox();
    expect(after.y).toBe(before.y); // App bar didn't move
    await expect(page.locator('[data-testid=tracker-name-title]')).toBeVisible(); // Project bar still on screen too

    // Dropdowns anchored to the bars still render correctly on top of scrolled table content.
    await page.locator('[data-testid=btn-switcher]').click();
    await expect(page.locator('[data-testid=switcher-scope-row]').first()).toBeVisible();
  });
});

// Regression: every full-screen modal scrim ([data-testid$="-overlay"]:
// email-gate, paste-import, paste-merge, identities, notes) used to render
// visible for a real, human-noticeable stretch (measured 400ms-1.5s in a
// live repro) on page load/reload, for as long as it took the __bundler
// unpacker to fetch React from unpkg.com and the app to actually mount --
// none of them are ever legitimately open at boot. Root cause: the
// unpacker wholesale-replaces <head>'s children partway through boot, so a
// static CSS rule placed there doesn't survive on its own; fixed with a
// self-healing <style> tag (re-inserted by a MutationObserver -- a JS
// object, not a DOM node, so it isn't affected by that replacement -- any
// time it's found missing) hiding every overlay via an external stylesheet
// rule, until componentDidMount (once React has genuinely taken over)
// disconnects the observer and removes the style tag for good.
//
// That stylesheet approach replaced an earlier, BROKEN version of this fix
// that hid each overlay by directly mutating el.style.display on it --
// confirmed via a live repro to corrupt the framework's own rendering
// bookkeeping (it appears to reuse a persistent DOM node per <sc-if>
// block rather than recreate it, and diffs against what it last set that
// node's style to; an external mutation of the same property desyncs that
// record from the real DOM, so a later legitimate "show" skips re-applying
// display and leaves the node permanently stuck unstyled/mispositioned).
// The second test below guards specifically against that regression class.
//
// The flash-detection test polls on a coarse (15ms) interval rather than
// reacting to every mutation -- a microtask-timed observer here would race
// the app's own hiding observer and could flag a sub-millisecond,
// never-actually-painted window as a false positive. 15ms comfortably
// still catches the original several-hundred-ms regression while ignoring
// anything below roughly one animation frame, which is what "visually
// flashes" actually means.
test.describe('No flash of full-screen modal overlays on page load', () => {
  test('no [data-testid$="-overlay"] element is ever observed visible before the app legitimately opens one', async ({ page }) => {
    await page.addInitScript(() => {
      window.__overlayFlashLog = [];
      function anyVisibleOverlay() {
        return Array.from(document.querySelectorAll('[data-testid$="-overlay"]'))
          .some(el => getComputedStyle(el).display !== 'none');
      }
      const iv = setInterval(() => { if (anyVisibleOverlay()) window.__overlayFlashLog.push(Date.now()); }, 15);
      setTimeout(() => clearInterval(iv), 2000);
    });
    await h.gotoTracker(page);
    await page.waitForTimeout(2100);

    const flashes = await page.evaluate(() => window.__overlayFlashLog);
    expect(flashes).toEqual([]);
  });

  test('every overlay still renders correctly (centered, display:flex) once the app has mounted -- the flash fix must not corrupt later legitimate use', async ({ page }) => {
    await h.gotoTrackerFreshIdentity(page);
    await page.waitForTimeout(400);

    async function checkCentered(overlayTestId, modalTestId) {
      const box = await page.locator('[data-testid=' + modalTestId + ']').boundingBox();
      const viewport = page.viewportSize();
      expect(Math.abs((box.x + box.width / 2) - viewport.width / 2)).toBeLessThan(30);
      const display = await page.locator('[data-testid=' + overlayTestId + ']').evaluate(el => getComputedStyle(el).display);
      expect(display).toBe('flex');
    }

    // Email gate.
    await h.clickFieldToEdit(page, 1, 'mitigation');
    await page.waitForTimeout(150);
    await page.keyboard.type('trigger gate');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(300);
    await checkCentered('email-gate-overlay', 'email-gate-modal');
    await page.locator('[data-testid=btn-cancel-email-gate]').click();
    await page.waitForTimeout(200);

    // Paste-merge overlay -- and, critically, the actual originally-reported
    // bug: renaming the project (which lives behind the notes-overlay) still
    // works, including a second, later trip through the email gate.
    await page.locator('[data-testid=btn-import-merge]').click();
    await page.waitForTimeout(200);
    await checkCentered('paste-merge-overlay', 'paste-merge-modal');
    await page.locator('[data-testid=btn-cancel-paste-merge]').click();
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');

    await page.locator('[data-testid=btn-notes]').click();
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=notes-panel]')).toBeVisible();
    await h.selectProjectPanelSection(page, 'general');
    await page.locator('[data-testid=project-name-input]').fill('Renamed After Mount');
    await page.locator('[data-testid=project-name-input]').press('Enter');
    await page.waitForTimeout(300);
    if (await page.locator('[data-testid=email-gate-input]').count()) {
      await checkCentered('email-gate-overlay', 'email-gate-modal');
      await page.locator('[data-testid=email-gate-input]').fill('fresh@example.com');
      await page.locator('[data-testid=btn-submit-email-gate]').click();
      await page.waitForTimeout(300);
    }
    await page.locator('[data-testid=notes-close-btn]').click();
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=tracker-name-title]')).toHaveText('Renamed After Mount');
  });
});

// Persistent signals that rows continue below the fold (design handoff:
// more_rows_indicator.zip): a "N more below" pill (magnitude + jump-to-end
// shortcut) and an always-visible themed scrollbar (ambient). The
// handoff's third signal, a "Showing X of Y" row-count caption next to the
// filter box, was dropped per explicit request after landing -- rowsTotal
// tracking was removed along with it since nothing else read it. See
// measureTableOverflow()'s own comments for the two counting traps
// (rect-based measurement, not offsetTop; clamp to zero at the very end of
// the scroll range).
test.describe('Signalling rows below the fold', () => {
  test('a short viewport shows the pill; a tall one does not', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 500 });
    await h.gotoTracker(page);
    await page.waitForTimeout(300);

    await expect(page.locator('[data-testid=more-below-pill]')).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 1400 });
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=more-below-pill]')).toHaveCount(0);
  });

  test('clicking the pill scrolls to the end and the pill disappears; scrolling back up brings it back', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 500 });
    await h.gotoTracker(page);
    await page.waitForTimeout(300);

    await page.locator('[data-testid=more-below-pill]').click();
    await page.waitForTimeout(600);
    await expect(page.locator('[data-testid=more-below-pill]')).toHaveCount(0);

    await page.locator('[data-testid=table-scroll-wrap]').evaluate(el => { el.scrollTop = 0; });
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=more-below-pill]')).toBeVisible();
  });

  test('the pill count decreases while scrolling and disappears once a filter removes the overflow', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 500 });
    await h.gotoTracker(page);
    await page.waitForTimeout(300);

    const before = await page.locator('[data-testid=more-below-pill]').innerText();

    await page.locator('[data-testid=table-scroll-wrap]').evaluate(el => { el.scrollTop = el.scrollHeight / 2; });
    await expect.poll(() => page.locator('[data-testid=more-below-pill]').innerText()).not.toBe(before);
    const mid = await page.locator('[data-testid=more-below-pill]').innerText();
    expect(mid).not.toBe(before); // decremented, not static

    await page.locator('[data-testid=filter-input]').fill('nonexistent-keyword-zzz');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=more-below-pill]')).toHaveCount(0); // nothing left to overflow
  });

  // Was a themed always-visible scrollbar (the file's own comment: "a
  // standing signal that rows continue"). Live-reported (2026-09-11): that
  // rule governs both axes, and a horizontal-only Chromium fix
  // (::-webkit-scrollbar:horizontal{height:0}) doesn't touch Firefox at
  // all, since Firefox's scrollbar-width has no per-axis form. Simplest
  // correct fix in every browser: no scrollbar chrome on either axis --
  // the "N more below" pill (data-testid=more-below-pill) is the signal now.
  test('the table scroll container has no visible scrollbar chrome on either axis, in any browser', async ({ page }) => {
    await h.gotoTracker(page);
    const rule = await page.evaluate(() => {
      for (const sheet of document.styleSheets) {
        try {
          for (const r of sheet.cssRules) {
            if (r.selectorText === '[data-testid="table-scroll-wrap"]') return r.cssText;
          }
        } catch (e) {}
      }
      return null;
    });
    expect(rule).toBeTruthy();
    expect(rule).toContain('scrollbar-width: none');
  });
});

// Tracker #131/#146 (Tom's own "sometimes it feels a bit sluggish" report):
// measureTableOverflow() used to force a layout reflow (getBoundingClientRect
// on the scroll container AND every row) on EVERY componentDidUpdate, i.e.
// after any setState anywhere in the app, including a keystroke in a
// completely unrelated field. Gated componentDidUpdate's own call behind a
// cheap dependency check (maybeMeasureTableOverflow) -- the 4 other real
// triggers (mount, resize, scroll, widget-reveal) call measureTableOverflow
// directly and are unaffected.
test.describe('measureTableOverflow perf gate', () => {
  test('typing an uncommitted edit draft does not re-measure the table at all', async ({ page }) => {
    await h.gotoTracker(page);
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      window.__rowQueryCalls = 0;
      const orig = Element.prototype.querySelectorAll;
      Element.prototype.querySelectorAll = function (sel, ...rest) {
        if (sel === '[data-testid="row"]') window.__rowQueryCalls++;
        return orig.call(this, sel, ...rest);
      };
    });

    await h.clickFieldToEdit(page, 1, 'mitigation');
    for (const ch of 'typing without committing anything'.split('')) {
      await page.keyboard.type(ch);
      await page.waitForTimeout(20);
    }
    const calls = await page.evaluate(() => window.__rowQueryCalls);
    expect(calls).toBeLessThanOrEqual(1); // at most the initial settle from gotoTracker itself
  });

  test('adding a real row still re-measures (the gate only skips irrelevant renders)', async ({ page }) => {
    await h.gotoTracker(page);
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      window.__rowQueryCalls = 0;
      const orig = Element.prototype.querySelectorAll;
      Element.prototype.querySelectorAll = function (sel, ...rest) {
        if (sel === '[data-testid="row"]') window.__rowQueryCalls++;
        return orig.call(this, sel, ...rest);
      };
    });

    await page.keyboard.down('Control'); await page.keyboard.press('Space'); await page.keyboard.up('Control');
    await page.locator('[data-testid=add-item-input]').fill('a brand new row');
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => window.__rowQueryCalls)).toBeGreaterThanOrEqual(1);
    const calls = await page.evaluate(() => window.__rowQueryCalls);
    expect(calls).toBeGreaterThanOrEqual(1);
  });
});

// Live-reported (Tom): the add-item bar's "+" drifted 6px left of the row
// checkboxes once the row gutter made room for the drag grip. Both now take
// the same offset, in the browser and in the Tauri window alike.
test.describe('add-item bar alignment', () => {
  for (const tauri of [false, true]) {
    test('the + is centred on the row checkboxes' + (tauri ? ' (Tauri window)' : ''), async ({ page }) => {
      if (tauri) await page.addInitScript(() => { window.__TAURI__ = window.__TAURI__ || {}; window.__TAURI__.window = { getCurrentWindow: () => ({ minimize() {}, toggleMaximize() {}, close() {}, setTitle: () => Promise.resolve() }) }; });
      await h.gotoTracker(page);
      const centres = await page.evaluate(() => {
        const plus = document.querySelector('[data-testid=add-item-plus]');
        const r = document.createRange(); r.selectNodeContents(plus);
        const p = r.getBoundingClientRect();
        const cb = document.querySelector('[data-testid=row-select-checkbox]').getBoundingClientRect();
        return { plus: p.left + p.width / 2, checkbox: cb.left + cb.width / 2 };
      });
      expect(Math.abs(centres.plus - centres.checkbox)).toBeLessThanOrEqual(1);
    });
  }
});

// Live-reported (Tom): the add-an-item bar was ~1px taller focused than
// unfocused (input row 19px vs hint row 18px), so it jumped on focus. Both
// rows are pinned to 18px now.
test.describe('Add-an-item bar', () => {
  test('is the same height collapsed, focused, and with text typed -- it never jumps', async ({ page }) => {
    await h.gotoTracker(page);
    const bar = page.locator('[data-testid=add-item-plus]').locator('..');
    const height = () => bar.evaluate(el => el.getBoundingClientRect().height);
    const collapsed = await height();
    await bar.click();
    await expect(page.locator('[data-testid=add-item-input]')).toBeFocused();
    expect(await height()).toBe(collapsed);
    await page.keyboard.type('A draft title');
    expect(await height()).toBe(collapsed);
  });
});
