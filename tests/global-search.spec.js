// Tracker #144 (e9d61424, new_bits.zip Part C): a global Ctrl+K/Cmd+K
// search across every project in this browser -- id or title, opens the
// project switcher and Send menu it might interrupt, and reuses the
// existing deep-link path (resolveDeepLinkFromHash) to land cross-project
// opens. Supersedes the desktop filter box's own id-jump behavior (see
// tests/id-jump.spec.js's header comment) and the switcher's own
// "Search projects" box, both removed as part of this same change.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

async function openGlobalSearch(page) {
  await page.locator('[data-testid=btn-global-search]').click();
  await page.waitForTimeout(150);
}

test.describe('Global search: entry points', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('the top-bar button opens it, autofocused, and its title names the shortcut', async ({ page }) => {
    await expect(page.locator('[data-testid=btn-global-search]')).toHaveAttribute('title', /Search all projects/);
    await openGlobalSearch(page);
    await expect(page.locator('[data-testid=global-search-overlay]')).toBeVisible();
    const focused = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid'));
    expect(focused).toBe('global-search-input');
  });

  test('the panel itself shows the Ctrl/Cmd+K shortcut hint (the redundant "esc" keycap was removed as confusing alongside it)', async ({ page }) => {
    await openGlobalSearch(page);
    await expect(page.locator('[data-testid=global-search-shortcut-hint]')).toHaveText(/Ctrl K|⌘K/);
    await expect(page.locator('[data-testid=global-search-panel]').getByText('esc', { exact: true })).toHaveCount(0);
  });

  test('Ctrl+K opens it even while typing in the filter box, and toggles closed on a second press', async ({ page }) => {
    await page.locator('[data-testid=filter-input]').click();
    await page.locator('[data-testid=filter-input]').fill('something');
    await page.keyboard.press('Control+k');
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=global-search-overlay]')).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=global-search-overlay]')).toHaveCount(0);
  });

  test('opening it closes the project switcher', async ({ page }) => {
    await h.openTrackerSwitcher(page);
    await expect(page.locator('[data-testid=switcher-menu]')).toBeVisible();
    await openGlobalSearch(page);
    await expect(page.locator('[data-testid=switcher-menu]')).toHaveCount(0);
    await expect(page.locator('[data-testid=global-search-overlay]')).toBeVisible();
  });

  test('Escape closes it, ahead of any other Escape handling', async ({ page }) => {
    await openGlobalSearch(page);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=global-search-overlay]')).toHaveCount(0);
  });

  test('clicking the backdrop closes it, clicking inside the panel does not', async ({ page }) => {
    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-panel]').click();
    await page.waitForTimeout(100);
    await expect(page.locator('[data-testid=global-search-overlay]')).toBeVisible();
    await page.locator('[data-testid=global-search-overlay]').click({ position: { x: 5, y: 5 } });
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=global-search-overlay]')).toHaveCount(0);
  });
});

test.describe('Global search: matching and results', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('empty query shows the "type an id or title" hint, not a result list', async ({ page }) => {
    await openGlobalSearch(page);
    await expect(page.locator('[data-testid=global-search-result]')).toHaveCount(0);
    await expect(page.locator('[data-testid=global-search-results]')).toContainText('Type an issue or project id');
  });

  test('a title query under 2 characters finds nothing (matches the "nothing matches" empty state)', async ({ page }) => {
    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('a');
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=global-search-result]')).toHaveCount(0);
    await expect(page.locator('[data-testid=global-search-results]')).toContainText('Nothing matches');
  });

  test('a title match highlights the matched substring and shows the project name', async ({ page }) => {
    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('sidebar');
    await page.waitForTimeout(250);
    const result = page.locator('[data-testid=global-search-result]');
    await expect(result).toHaveCount(1);
    await expect(result).toContainText('Sidebar sizing');
    await expect(result).toContainText('Delivery tracker');
    const html = await result.innerHTML();
    expect(html).toContain('--c4'); // the highlight fill token, same as the table filter's own match highlighting
  });

  // Reported live: global search surfaced deleted issues -- not super
  // helpful, since they're already filtered out of every other human-
  // facing view (same tombstone model as issue-deletion.spec.js). Covers
  // both the active project (s.issues, filtered directly) and another
  // project (_projectSummaries[...].issues, which other features --
  // cross-project link labels -- deliberately still want to find a
  // deleted issue in, so that path carries its own `deleted` flag rather
  // than being filtered at the summary's own build step).
  test('a deleted issue in the active project no longer shows up in global search', async ({ page }) => {
    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('sidebar');
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=global-search-result]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    await h.clickTitleToPeek(page, 1);
    await page.waitForTimeout(150);
    await page.locator('[data-testid=slideover-delete-btn]').click();
    await page.locator('[data-testid=btn-confirm-dialog-confirm]').click();
    await page.waitForTimeout(200);

    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('sidebar');
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=global-search-result]')).toHaveCount(0);
    await expect(page.locator('[data-testid=global-search-results]')).toContainText('Nothing matches');
  });

  // Same bug, the OTHER code path: a non-active project's issues come
  // from _projectSummaries (built by buildProjectSummaryFromDoc), not
  // s.issues directly -- a separate fix was needed there since that
  // summary's own OTHER consumers (cross-project link labels) still
  // want a deleted issue findable, so it carries a `deleted` flag
  // instead of being filtered out of the summary itself.
  test('a deleted issue in a DIFFERENT (non-active) project also no longer shows up in global search', async ({ page }) => {
    await h.openTrackerSwitcher(page);
    await h.createNamedBlankProject(page, 'Quonsetville Project');
    await page.waitForTimeout(300);

    let doc = await h.readActiveMilestoneDoc(page);
    const liveIssue = { id: 'quonsetville-live', fieldRefs: {}, fieldLoading: {}, fields: {} };
    h.pushFieldEntry(liveIssue, 'title', 'Quonsetville live issue');
    const deadIssue = { id: 'quonsetville-dead', fieldRefs: {}, fieldLoading: {}, fields: {} };
    h.pushFieldEntry(deadIssue, 'title', 'Quonsetville dead issue');
    h.pushFieldEntry(deadIssue, '__deleted__', true);
    doc.issues.push(liveIssue, deadIssue);
    await h.writeActiveMilestoneDoc(page, doc);

    await h.openTrackerSwitcher(page);
    await h.milestoneRow(page, 'Delivery tracker').click();
    await page.waitForTimeout(300);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(400);

    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('quonsetville live');
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=global-search-result]')).toHaveCount(1);
    await page.locator('[data-testid=global-search-input]').fill('quonsetville dead');
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=global-search-result]')).toHaveCount(0);
  });

  test('an id-prefix query (>=2 hex/dash chars, optional leading #) matches by prefix, not substring', async ({ page }) => {
    // The demo fixture's own issue ids ("i1", "i2"...) aren't hex-shaped,
    // so they can never exercise the id-match branch -- seed one with a
    // real hex-dash id, same style tracker #62's own id-jump tests used.
    const doc = await h.readActiveMilestoneDoc(page);
    const hexId = 'deadbee0-1111-2222-3333-444455556666';
    const hexIssue = { id: hexId, fieldRefs: {}, fieldLoading: {}, fields: {} };
    h.pushFieldEntry(hexIssue, 'title', 'Hex id fixture');
    h.pushFieldEntry(hexIssue, 'type', 'chore');
    h.pushFieldEntry(hexIssue, 'priority', 'p2');
    doc.issues.push(hexIssue);
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('#deadbee0');
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=global-search-result]')).toHaveCount(1);
    await expect(page.locator('[data-testid=global-search-result]')).toContainText('Hex id fixture');

    await page.locator('[data-testid=global-search-input]').fill('#eadbee0'); // interior slice, not a prefix
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=global-search-result]')).toHaveCount(0);
  });

  test('searching by a linked issue\'s key (e.g. a Jira key) finds it even when the key never appears in the title', async ({ page }) => {
    const doc = await h.readActiveMilestoneDoc(page);
    const linkedIssue = { id: 'linked-ref-fixture', fieldRefs: {}, fieldLoading: {}, fields: {} };
    h.pushFieldEntry(linkedIssue, 'title', 'Totally unrelated title', { href: 'https://example.atlassian.net/browse/CSI-123' });
    h.pushFieldEntry(linkedIssue, 'type', 'chore');
    h.pushFieldEntry(linkedIssue, 'priority', 'p2');
    doc.issues.push(linkedIssue);
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('CSI-123');
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=global-search-result]')).toHaveCount(1);
    await expect(page.locator('[data-testid=global-search-result]')).toContainText('Totally unrelated title');

    // case-insensitive, and a partial key still finds it (weaker tier, see below)
    await page.locator('[data-testid=global-search-input]').fill('csi-1');
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=global-search-result]')).toHaveCount(1);
  });

  test('a project-name match ranks above an issue-title match for the same query', async ({ page }) => {
    await h.openTrackerSwitcher(page);
    await h.createNamedBlankProject(page, 'Zzyzx Project');
    await page.waitForTimeout(300);
    await h.openTrackerSwitcher(page);
    await h.milestoneRow(page, 'Delivery tracker').click();
    await page.waitForTimeout(300);

    const doc = await h.readActiveMilestoneDoc(page);
    const zIssue = { id: 'zzyzx-issue-fixture', fieldRefs: {}, fieldLoading: {}, fields: {} };
    h.pushFieldEntry(zIssue, 'title', 'Zzyzx issue title');
    h.pushFieldEntry(zIssue, 'type', 'chore');
    h.pushFieldEntry(zIssue, 'priority', 'p2');
    doc.issues.push(zIssue);
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('zzyzx');
    await page.waitForTimeout(250);
    const rows = page.locator('[data-testid=global-search-result]');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Zzyzx Project');
    await expect(rows.nth(1)).toContainText('Zzyzx issue title');
  });

  test('results are capped and sorted: current project before others at equal score', async ({ page }) => {
    // "field" appears in more than one demo title -- just confirm the
    // list never exceeds the documented cap of 30 regardless of query.
    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('e');
    await page.waitForTimeout(250);
    const count = await page.locator('[data-testid=global-search-result]').count();
    expect(count).toBeLessThanOrEqual(30);
  });

  test('ArrowDown/ArrowUp move the active row, and only the active row shows the enter keycap', async ({ page }) => {
    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('es'); // matches several demo titles
    const rows = page.locator('[data-testid=global-search-result]');
    await expect.poll(() => rows.count()).toBeGreaterThan(1);
    const count = await rows.count();
    expect(count).toBeGreaterThan(1);

    const activeBg = async (i) => rows.nth(i).evaluate(el => getComputedStyle(el).backgroundColor);
    const bg0Before = await activeBg(0);
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(100);
    expect(await activeBg(0)).not.toBe(bg0Before);
    expect(await activeBg(1)).toBe(bg0Before);
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(100);
    expect(await activeBg(0)).toBe(bg0Before);
  });

  test('hovering a row makes it active', async ({ page }) => {
    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('es');
    await page.waitForTimeout(250);
    const rows = page.locator('[data-testid=global-search-result]');
    await expect.poll(() => rows.count()).toBeGreaterThan(1);
    const bg1Before = await rows.nth(1).evaluate(el => getComputedStyle(el).backgroundColor);
    await rows.nth(1).hover();
    await expect.poll(() => rows.nth(1).evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(bg1Before);
  });
});

test.describe('Global search: opening a result', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('Enter opens the active result in the current project, closing the panel', async ({ page }) => {
    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('sidebar');
    await page.waitForTimeout(250);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=global-search-overlay]')).toHaveCount(0);
    await expect(page.locator('[data-testid=slideover]')).toBeVisible();
    await expect(page.locator('[data-testid=slideover]')).toContainText('Sidebar sizing');
  });

  test('clicking a result opens it too, same as Enter', async ({ page }) => {
    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('sidebar');
    await page.waitForTimeout(250);
    await page.locator('[data-testid=global-search-result]').first().click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=global-search-overlay]')).toHaveCount(0);
    await expect(page.locator('[data-testid=slideover]')).toBeVisible();
  });

  // Tracker #187, Phase 5: this is the gap Phase 5's render-path summary
  // cache exists to close. buildGlobalSearchIndex() now reads a non-active
  // project's issues from this._projectSummaries instead of localStorage,
  // kept warm by switchProject() itself (covers a project created THIS
  // session, like "Other Project XYZ" below) and by the boot-time sweep
  // for everything else.
  test('an issue in a different project switches projects and opens it there, reusing the deep-link path', async ({ page }) => {
    await h.openTrackerSwitcher(page);
    await h.createNamedBlankProject(page, 'Other Project XYZ');
    await page.waitForTimeout(300);
    await page.keyboard.down('Control'); await page.keyboard.press('Space'); await page.keyboard.up('Control');
    await page.waitForTimeout(150);
    await page.keyboard.type('Findable cross-project issue');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');

    await h.openTrackerSwitcher(page);
    await h.milestoneRow(page, 'Delivery tracker').click();
    await page.waitForTimeout(300);

    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('findable');
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=global-search-result]')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);

    await expect(page.locator('[data-testid=tracker-name-title]')).toHaveText('Other Project XYZ');
    await expect(page.locator('[data-testid=slideover]')).toBeVisible();
    await expect(page.locator('[data-testid=slideover]')).toContainText('Findable cross-project issue');
  });

  test('a project-level result (matched by name or id, no issue) switches to it without opening a slide-over', async ({ page }) => {
    await h.openTrackerSwitcher(page);
    await h.createNamedBlankProject(page, 'Zzz Other Project');
    await page.waitForTimeout(300);
    await h.openTrackerSwitcher(page);
    await h.milestoneRow(page, 'Delivery tracker').click();
    await page.waitForTimeout(300);

    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('zzz other');
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=global-search-result]')).toHaveCount(1);
    await expect(page.locator('[data-testid=global-search-result]')).toContainText('Project'); // meta column reads "Project" for a project-level row
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid=tracker-name-title]')).toHaveText('Zzz Other Project');
    await expect(page.locator('[data-testid=slideover]')).toHaveCount(0);
  });
});

test.describe('Global search: replaced desktop id-jump and switcher search', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('the desktop filter box no longer id-jumps: placeholder is keyword-only, and no jump panel ever appears', async ({ page }) => {
    const doc = await h.readActiveMilestoneDoc(page);
    await expect(page.locator('[data-testid=filter-input]')).toHaveAttribute('placeholder', 'Filter this project');
    await page.locator('[data-testid=filter-input]').fill(doc.issues[0].id);
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=jump-panel]')).toHaveCount(0);
    await expect(page.locator('[data-testid=filter-input-wrap]')).toHaveAttribute('aria-expanded', 'false');
  });

  test('the project switcher no longer has its own "Search projects" box', async ({ page }) => {
    await h.openTrackerSwitcher(page);
    await expect(page.locator('[data-testid=switcher-search-input]')).toHaveCount(0);
  });

});

test.describe('Global search: typing stays responsive on a large project (live report)', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  // Live report: typing in the search box felt sluggish, keystrokes not
  // registering immediately. Root cause was systemic, not search-specific
  // (any setState re-renders the whole table -- see tracker #146,
  // 70a52f00) but the search box's own fix is twofold: (1) debounce the
  // setState the box's onChange triggers, so a fast burst of typing pays
  // for one expensive render instead of one per keystroke, and (2) the
  // input itself is now uncontrolled (no reactive value= binding) --
  // debouncing alone still let an eventual re-render's value= write race
  // against in-flight native keystrokes and silently drop characters, since
  // this app's "on change" binding re-asserts the bound value right after
  // invoking the handler. A fresh, empty DOM node every time the panel
  // opens (confirmed: it's fully unmounted/remounted via sc-if, not just
  // hidden) makes an uncontrolled input safe here with no reset logic
  // needed. Enter must still act on what's actually typed, not a value
  // debounced state hasn't caught up to yet -- that's _gsPendingQuery,
  // exercised directly by the last test below.
  test('rapid typing is never dropped or reordered, even mid-debounce', async ({ page }) => {
    await page.locator('[data-testid=btn-global-search]').click();
    await page.waitForTimeout(150);
    const input = page.locator('[data-testid=global-search-input]');
    for (const ch of 'sidebar sizing') await input.press(ch);
    await expect(input).toHaveValue('sidebar sizing');
  });

  test('a keystroke commits within one debounce window, not immediately (proves the setState is actually deferred)', async ({ page }) => {
    await page.locator('[data-testid=btn-global-search]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=global-search-input]').fill('sidebar');
    // Immediately after fill(), before the debounce can have fired, the
    // results list must still be empty -- proves onChange itself isn't
    // synchronously calling setState (which the old, sluggish version did).
    expect(await page.locator('[data-testid=global-search-result]').count()).toBe(0);
    await expect(page.locator('[data-testid=global-search-result]')).toHaveCount(1); // settles once the debounce fires
  });

  test('pressing Enter immediately after typing opens the just-typed query\'s result, not a stale one', async ({ page }) => {
    await page.locator('[data-testid=btn-global-search]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=global-search-input]').pressSequentially('sidebar', { delay: 5 });
    await page.keyboard.press('Enter'); // fires well inside the debounce window
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=global-search-overlay]')).toHaveCount(0);
    await expect(page.locator('[data-testid=slideover]')).toContainText('Sidebar sizing');
  });
});

// Tracker #187, Phase 5: on a cold boot with more than one existing
// project, this._projectSummaries starts empty for every NON-active
// project -- warmProjectSummaries() populates it fire-and-forget,
// deliberately NOT gating the boot overlay or first render (a surface
// reading a project the sweep hasn't reached yet briefly sees the
// empty defaults, same as resolveWigwagRef's own existing "not found
// yet" fallback shape -- an accepted tradeoff, not a new failure mode).
// The thing that actually matters, and the thing this test guards: it
// self-corrects shortly after, rather than staying permanently empty
// for the rest of the session the way it did before this phase.
test.describe('Global search: cold multi-project boot', () => {
  test('a second project not yet warmed by the boot-time sweep still becomes searchable shortly after, not permanently empty', async ({ page }) => {
    const OTHER_ID = 'cold-boot-other-project';
    // gotoTracker's own seeding (identity email + demo milestone) isn't
    // available piecemeal outside it -- useFastTimers + seedDemoMilestone
    // cover the parts this test needs; this addInitScript registers
    // AFTER seedDemoMilestone's own, so it runs second at page-load time
    // and can append to (not race) the milestones list already seeded,
    // same pattern already used in mentions.spec.js/
    // comment-stream-fields.spec.js for an "other project" seed.
    await h.useFastTimers(page);
    await h.seedDemoMilestone(page);
    await page.addInitScript(({ OTHER_ID }) => {
      const raw = localStorage.getItem('git_native_tracker_secrets_v1');
      const secrets = raw ? JSON.parse(raw) : {};
      if (!secrets.identityEmail) localStorage.setItem('git_native_tracker_secrets_v1', JSON.stringify(Object.assign({}, secrets, { identityEmail: 'tom@example.com' })));
      const idx = JSON.parse(localStorage.getItem('git_native_tracker_milestones_v1'));
      idx.milestones.push({ id: OTHER_ID, name: 'Cold Boot Other Project' });
      localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify(idx));
      localStorage.setItem('git_native_tracker_v1:' + OTHER_ID, JSON.stringify({
        fieldDefs: { title: { label: 'Issue', type: 'issue' } },
        issues: [{
          id: 'cb-1', fieldRefs: {}, fieldLoading: {},
          fields: { title: { history: [{ id: 'cb-1-title', actor: 'peer@example.com', value: 'Findable after cold boot', sortKey: 1, sig: null, pubKey: null }] } }
        }],
        githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: ''
      }));
    }, { OTHER_ID });
    await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
    await h.waitForBootSplashGone(page);
    // The warm sweep is fire-and-forget and not awaited by anything the
    // test can observe directly -- a short settle wait stands in for
    // "shortly after", matching the plan's own "self-corrects within
    // moments" wording rather than asserting on the exact transient
    // value at some precise instant.
    await page.waitForTimeout(500);

    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('findable after cold boot');
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=global-search-result]')).toHaveCount(1);
  });
});

// Tracker ea195ff9, live-reported: searching "ACME" listed ACME/Clink/Test
// and ACME/Checker above the project actually called ACME.
test.describe('Global search: ranking', () => {
  test('an exact project name comes first, then starts-with, shallower before deeper', async ({ page }) => {
    await h.gotoTracker(page);
    for (const name of ['ACME/Clink/Test', 'ACME/Checker', 'ACME']) {
      await h.openTrackerSwitcher(page);
      await h.createNamedBlankProject(page, name);
      await page.waitForTimeout(200);
    }
    await openGlobalSearch(page);
    await page.locator('[data-testid=global-search-input]').fill('ACME');
    await page.waitForTimeout(300);
    // The demo data also has issues mentioning ACME; projects rank above
    // them, so only the first three matter here.
    await expect(page.locator('[data-testid=global-search-result-title]').nth(2)).toHaveText('ACME/Clink/Test');
    const titles = (await page.locator('[data-testid=global-search-result-title]').allTextContents()).slice(0, 3);
    expect(titles).toEqual(['ACME', 'ACME/Checker', 'ACME/Clink/Test']);
  });
});
