// Spec: the mobile view full rebuild from design_handoff_mobile_view
// (mobile.zip, tracker issue #75/6eb65418) -- replaces the earlier
// design_handoff_mobile_header handoff entirely. Covers all 8 screens:
// M1 list, M2 switcher sheet, M3 overflow sheet, M4 paste sheet, M5 add
// issue, M6 filter/id-jump, M7 row detail, M8 settings. Only the mobile
// tree (isMobileViewport) is exercised here -- see wigwag.html's
// isMobileViewport/isDesktopViewport sc-if split.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

test.use({ viewport: { width: 390, height: 844 } });

const FIXTURE_ID = 'deadbee0-1111-2222-3333-444455556666';
async function seedJumpFixture(page) {
  const doc = await h.readActiveMilestoneDoc(page);
  const fixtureIssue = { id: FIXTURE_ID, fieldRefs: {}, fieldLoading: {}, fields: {} };
  h.pushFieldEntry(fixtureIssue, 'title', 'Fixture jump target');
  h.pushFieldEntry(fixtureIssue, 'type', 'chore');
  h.pushFieldEntry(fixtureIssue, 'priority', 'p2');
  doc.issues.push(fixtureIssue);
  await h.writeActiveMilestoneDoc(page, doc);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
}

test.describe('M1: list (resting)', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('shows one breadcrumb tap target, search + overflow icons, the row list, and a FAB', async ({ page }) => {
    await expect(page.locator('[data-testid=identity-pill]')).toHaveCount(0); // desktop-only, not in the mobile tree
    await expect(page.locator('[data-testid=mobile-header]')).toBeVisible();
    // tracker #153 (45556022): the compact header rework moved identity
    // out of the bar's own text (widget mode has no identity at all) into
    // a small avatar-letter badge, restyled here to still carry that
    // context at a glance without the width cost of the old "Personal /"
    // text prefix.
    await expect(page.locator('[data-testid=mobile-identity-badge]')).toHaveText('P');
    await expect(page.locator('[data-testid=mobile-crumb-switcher]')).toContainText('Delivery tracker');
    await expect(page.locator('[data-testid=btn-search]')).toBeVisible();
    await expect(page.locator('[data-testid=btn-overflow]')).toBeVisible();
    await expect(page.locator('[data-testid=btn-share]')).toHaveCount(0); // promoted to a direct toolbar icon (mobile-toolbar-send)
    await expect(page.locator('[data-testid=mobile-row]')).toHaveCount(9);
    await expect(page.locator('[data-testid=mobile-add-fab]')).toBeVisible();
  });

  test('a row shows title, pills, and a meta line with id/age', async ({ page }) => {
    const row = page.locator('[data-testid=mobile-row]').first();
    await expect(row).toContainText('Sidebar sizing does not stick between application starts');
    await expect(row).toContainText('Enhancement'); // a select pill
    await expect(row).toContainText('Platform'); // a multiselect pill
    await expect(row).toContainText('#'); // meta line's short id
  });

  // mobile2.zip (#76): a comment-count glyph in the row meta line,
  // shown only when the issue actually has comments -- tapping it opens
  // straight to M7's Comments tab (not whatever tab was last viewed).
  test('a row with comments shows a comment-count glyph; tapping it opens straight to the Comments tab', async ({ page }) => {
    const rowNoComments = page.locator('[data-testid=mobile-row]').first(); // i1, no comments in the fixture
    await expect(rowNoComments.locator('[data-testid=mobile-row-comment-count]')).toHaveCount(0);

    const rowWithComments = page.locator('[data-testid=mobile-row]').nth(1); // i2, has one seed comment
    const glyph = rowWithComments.locator('[data-testid=mobile-row-comment-count]');
    await expect(glyph).toBeVisible();
    await expect(glyph).toContainText('1');

    // Land on History first, then use the glyph -- it must force Comments.
    await rowWithComments.click();
    await page.waitForTimeout(300);
    await page.locator('[data-testid=mobile-activity-tab-history]').click();
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    await glyph.click();
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=mobile-sheet]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-activity-tab-comments]')).toContainText('COMMENTS');
    await expect(page.locator('[data-testid=mobile-activity-entry]')).toHaveCount(1);
  });
});

test.describe('M1: sync-status glyph', () => {
  // mobile2.zip (#76): tick/spinner/warning glyph left of search, tap
  // for timestamp/error detail -- driven entirely by desktop's own
  // githubSyncStatus/githubSyncError/githubLastSyncedAt state.
  test('hidden when no repo is connected', async ({ page }) => {
    await h.gotoTracker(page);
    await expect(page.locator('[data-testid=mobile-sync-indicator]')).toHaveCount(0);
  });

  test('shows a checkmark once synced, and tapping reveals a "Synced" detail', async ({ page }) => {
    await h.stubDesktopRuntime(page); // GitHub sync is desktop-only
    await h.gotoTracker(page);
    const doc = await h.readActiveMilestoneDoc(page);
    doc.githubRepo = 'acme/app';
    doc.githubRepoPath = 'tracker.jsonl';
    await h.writeActiveMilestoneDoc(page, doc);
    const mock = h.mockGithubContentsApi(page, 'acme/app');
    mock.getResponses.push({ status: 200, sha: 'sha1', text: JSON.stringify(doc) });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(600);

    const indicator = page.locator('[data-testid=mobile-sync-indicator]');
    await expect(indicator).toBeVisible();
    await expect(page.locator('[data-testid=mobile-sync-detail]')).toHaveCount(0);
    await indicator.click();
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=mobile-sync-detail]')).toContainText('Synced');
  });
});

test.describe('M2: switcher sheet', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('opens on tapping the breadcrumb, shows IDENTITY and PROJECTS sections together, dismisses on scrim tap', async ({ page }) => {
    await page.locator('[data-testid=mobile-crumb-switcher]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-sheet]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-identity-row]')).toHaveCount(1);
    await expect(page.locator('[data-testid=mobile-identity-row]')).toContainText('Personal');
    await expect(page.locator('[data-testid=mobile-project-row]')).toHaveCount(1);
    await expect(page.locator('[data-testid=mobile-add-identity]')).toBeVisible();

    await page.locator('[data-testid=mobile-sheet-scrim]').click({ position: { x: 10, y: 10 } });
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-sheet]')).toHaveCount(0);
  });

  // Tom's live feedback (after #75 shipped): "Clicking an ID in the mobile
  // ID popover should just change the popover to show the projects in
  // that ID -- it shouldn't switch the project view to something
  // prematurely." Mirrors desktop's own unified switcher exactly: tapping
  // an identity (or "Shared with you") only sets switcherScopeId as a
  // PREVIEW -- nothing is committed (no switchIdentity/switchProject, the
  // sheet stays open) until a PROJECT row is actually tapped.
  test('tapping an identity previews its projects below, without switching identity or closing the sheet', async ({ page }) => {
    await h.seedTwoIdentities(page);
    await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);

    await page.locator('[data-testid=mobile-crumb-switcher]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-identity-row]')).toHaveCount(2);
    // Starts previewing the active identity's own projects.
    await expect(page.locator('[data-testid=mobile-project-row]')).toContainText('Project A');

    await page.locator('[data-testid=mobile-identity-row]').filter({ hasText: 'Northwind' }).click();
    await page.waitForTimeout(300);
    // Still open, nothing committed -- the breadcrumb hasn't changed --
    // but the projects section now previews Northwind's own projects.
    await expect(page.locator('[data-testid=mobile-sheet]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-identity-badge]')).toHaveText('P'); // still Personal -- preview only, nothing switched
    await expect(page.locator('[data-testid=mobile-sheet]')).toContainText('PROJECTS IN NORTHWIND');
    const rows = page.locator('[data-testid=mobile-project-row]');
    await expect(rows).toHaveCount(2);
    await expect(rows).toContainText(['Project B1', 'Project B2']);

    // Only tapping a project actually commits and closes the sheet.
    await rows.filter({ hasText: 'Project B1' }).click();
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=mobile-sheet]')).toHaveCount(0);
    await expect(page.locator('[data-testid=mobile-identity-badge]')).toHaveText('N'); // switched to Northwind
    await expect(page.locator('[data-testid=mobile-crumb-switcher]')).toContainText('Project B1');
  });

  test('lists only the currently-previewed scope\'s projects, with an issue count and the current one checked', async ({ page }) => {
    await h.seedTwoIdentities(page);
    await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);

    await page.locator('[data-testid=mobile-crumb-switcher]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-project-row]')).toHaveCount(1);
    await expect(page.locator('[data-testid=mobile-project-row]')).toContainText('Project A');
    await expect(page.locator('[data-testid=mobile-project-row]')).toContainText('✓');
  });

  // Tom's live feedback: a project with no identityId (desktop's own
  // unified switcher already treats this as its own "Shared with you"
  // scope, switcherHasShared/switcherScopeId==='shared') was completely
  // unreachable from mobile's switcher sheet -- and per Tom's follow-up
  // ("Shared with me should appear as a peer of the identities when
  // there is something there"), it's a peer tile in the same IDENTITY
  // list, not a separate always-different section.
  test('"Shared with you" is a peer tile in the identity list; previewing it, then tapping a project, is reachable', async ({ page }) => {
    await h.seedTwoIdentities(page, {
      projects: [
        { id: 'project-a', name: 'Project A', identityId: 'identity-a' },
        { id: 'project-shared', name: 'Shared Roadmap', identityId: null },
      ]
    });
    await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);

    await page.locator('[data-testid=mobile-crumb-switcher]').click();
    await page.waitForTimeout(300);
    const sharedTile = page.locator('[data-testid=mobile-identity-row][data-scope-id=shared]');
    await expect(sharedTile).toHaveCount(1);
    await expect(sharedTile).toContainText('Shared with you');
    // A peer of the identity tiles, not off in its own section.
    await expect(page.locator('[data-testid=mobile-identity-row]')).toHaveCount(3);

    await sharedTile.click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-sheet]')).toBeVisible(); // preview only
    await expect(page.locator('[data-testid=mobile-sheet]')).toContainText('SHARED WITH YOU');
    const projectRow = page.locator('[data-testid=mobile-project-row]');
    await expect(projectRow).toHaveCount(1);
    await expect(projectRow).toContainText('Shared Roadmap');

    await projectRow.click();
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=mobile-sheet]')).toHaveCount(0);
    await expect(page.locator('[data-testid=mobile-crumb-switcher]')).toContainText('Shared Roadmap');
  });

  test('no "Shared with you" tile when every project has an identity', async ({ page }) => {
    await page.locator('[data-testid=mobile-crumb-switcher]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-identity-row][data-scope-id=shared]')).toHaveCount(0);
    await expect(page.locator('[data-testid=mobile-sheet]')).not.toContainText('Shared with you');
  });

  test('"Add identity" opens a form; submitting creates and switches to it, closing the sheet', async ({ page }) => {
    await page.locator('[data-testid=mobile-crumb-switcher]').click();
    await page.waitForTimeout(300);
    await page.locator('[data-testid=mobile-add-identity]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-add-identity-page]')).toBeVisible();
    await page.locator('[data-testid=mobile-add-identity-label]').fill('Acme Corp');
    await page.locator('[data-testid=mobile-add-identity-email]').fill('me@acme.com');
    await page.locator('[data-testid=mobile-add-identity-submit]').click();
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=mobile-add-identity-page]')).toHaveCount(0);
    await expect(page.locator('[data-testid=mobile-sheet]')).toHaveCount(0);
    await expect(page.locator('[data-testid=mobile-identity-badge]')).toHaveText('A'); // switched to the new "Acme Corp" identity
  });

  test('Escape closes the sheet', async ({ page }) => {
    await page.locator('[data-testid=mobile-crumb-switcher]').click();
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-sheet]')).toHaveCount(0);
  });

  // Tracker #187, Phase 5: the per-project issue count shown here for a
  // NON-active project comes from this._projectSummaries, kept warm by
  // the same doc-saved broadcasts Phase 4 built for cross-tab doc sync
  // -- reused for a second purpose. This is the live-update path: tab B
  // never switches into "Other Project" at all, yet its already-open
  // switcher sheet reflects tab A's edit there within one broadcast.
  test('a doc saved in another tab updates this tab\'s already-open switcher sheet live, without switching into that project', async ({ page, context }) => {
    // No mobile UI exists for creating/switching projects within this
    // viewport (M2's sheet is a picker, not an editor) -- seed "Other
    // Project" directly the same way the other Phase 5 cold-boot tests
    // do, and simulate tab A's later edit as a real doc-saved broadcast
    // (same pattern as milestones.spec.js's peer-authored-rename test),
    // rather than trying to drive a UI that isn't there. Must carry the
    // SAME identityId the solo identity's own auto-backfill already
    // stamped onto the demo project -- otherwise it lands in the
    // "shared" switcher scope instead of the one previewed by default,
    // and never shows up in this test's row list at all.
    await page.evaluate(() => {
      const idx = JSON.parse(localStorage.getItem('git_native_tracker_milestones_v1'));
      const activeIdentityId = idx.milestones.find(m => m.id === idx.activeMilestoneId).identityId;
      idx.milestones.push({ id: 'other-project', name: 'Other Project', identityId: activeIdentityId });
      localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify(idx));
    });
    await h.idbSetProjectDoc(page, 'other-project', {
      fieldDefs: { title: { label: 'Issue', type: 'issue' } },
      issues: [], githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: ''
    });

    const pageB = await context.newPage();
    await h.gotoTracker(pageB);
    await pageB.waitForTimeout(200); // on top of gotoTracker's own settle, for the boot-time summary sweep

    await pageB.locator('[data-testid=mobile-crumb-switcher]').click();
    await pageB.waitForTimeout(300);
    const otherRow = pageB.locator('[data-testid=mobile-project-row]').filter({ hasText: 'Other Project' });
    await expect(otherRow).toContainText('0 issues');

    // Tab A (which never switches into "Other Project" itself) saves a
    // new doc for it with one real issue; tab B's sheet stays open on
    // "Delivery tracker" throughout and must pick the count up live.
    await h.idbSetProjectDoc(page, 'other-project', {
      fieldDefs: { title: { label: 'Issue', type: 'issue' } },
      issues: [{
        id: 'op-live-1', fieldRefs: {}, fieldLoading: {},
        fields: { title: { history: [{ id: 'op-live-1-title', actor: 'peer@example.com', value: 'Cross-tab mobile count test', sortKey: 1, sig: null, pubKey: null }] } }
      }],
      githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: ''
    });
    await page.evaluate((doc) => {
      new BroadcastChannel('wigwag:docsync').postMessage({ type: 'doc-saved', projectId: 'other-project', doc });
    }, await h.idbGetProjectDoc(page, 'other-project'));
    await pageB.waitForTimeout(300);

    await expect(otherRow).toContainText('1 issue');
  });
});

test.describe('M3: overflow sheet', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  // tracker #153 (45556022): the compact header rework promoted Share,
  // Apply update/Import project, and Project settings out of this "···"
  // overflow into direct toolbar icons (Send / Receive / Project) --
  // Receive's own popover still carries Apply update + Import project
  // together (see M4 below), since those were always two distinct flows
  // even before this. What's left in "···" is just Appearance + Settings.
  test('promotes Share/Receive/Project settings to direct toolbar icons; "···" keeps only Appearance/Settings', async ({ page }) => {
    await expect(page.locator('[data-testid=mobile-toolbar-send]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-toolbar-receive]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-toolbar-project]')).toBeVisible();

    await page.locator('[data-testid=btn-overflow]').click();
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=appearance-wrap]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-overflow-settings]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-overflow-share]')).toHaveCount(0);
    await expect(page.locator('[data-testid=mobile-overflow-apply-update]')).toHaveCount(0);
    await expect(page.locator('[data-testid=mobile-overflow-import-project]')).toHaveCount(0);
    await expect(page.locator('[data-testid=mobile-overflow-project-settings]')).toHaveCount(0);
    await expect(page.locator('[data-testid=mobile-overflow-refresh]')).toHaveCount(0);
  });

  test('Appearance is interactive from the overflow sheet', async ({ page }) => {
    await page.locator('[data-testid=btn-overflow]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=btn-appearance]').click();
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=appearance-menu]')).toBeVisible();
    await page.locator('[data-testid=appearance-option][data-appearance-id=dark]').click();
    await page.waitForTimeout(150);
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark');
    await expect(page.locator('[data-testid=appearance-value-label]')).toHaveText('Dark');
  });

  test('"Settings" opens the settings sheet', async ({ page }) => {
    await h.reloadAsDesktop(page); // GitHub sync is desktop-only
    await page.locator('[data-testid=btn-overflow]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=mobile-overflow-settings]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-settings-row]')).toHaveCount(4);
  });
});

// "Project settings" (GitHub sync/export config, delete project) had no
// mobile entry point at all before this -- the desktop "Project" panel's
// notes-panel isn't gated to desktop, but is styled as an 87.5vw slide-
// over unsuited to a phone. Notes/Comments (a full comment-thread UI) is
// deliberately left off this page -- it isn't a "settings" concept the
// way Sync/Danger are. Reuses the exact same state/handlers the desktop
// panel already binds to (githubRepo/onGithubRepoChange etc.,
// note.onDeleteProject) -- no new business logic, just mobile markup.
test.describe('Project settings page (mobile)', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('opening it shows GitHub sync fields and Danger Zone, bound to the same state the desktop panel uses', async ({ page }) => {
    await h.reloadAsDesktop(page); // GitHub sync is desktop-only
    await page.locator('[data-testid=mobile-toolbar-project]').click();
    await page.waitForTimeout(300);

    await expect(page.locator('[data-testid=mobile-project-settings-page]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-settings-github-repo]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-settings-github-repo-path]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-settings-github-repo-branch]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-settings-github-token-override]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-delete-project]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-export-csv]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-export-xlsx]')).toBeVisible();

    // The desktop notes-panel must never also render at this viewport.
    await expect(page.locator('[data-testid=notes-panel]')).toHaveCount(0);
  });

  test('setting a GitHub repo persists to the project doc, same field the desktop panel writes', async ({ page }) => {
    await h.reloadAsDesktop(page); // GitHub sync is desktop-only
    await page.locator('[data-testid=mobile-toolbar-project]').click();
    await page.waitForTimeout(300);

    const repoInput = page.locator('[data-testid=mobile-settings-github-repo]');
    await repoInput.fill('acme/demo-repo');
    await repoInput.dispatchEvent('change');
    await expect(async () => {
      const doc = await h.readActiveMilestoneDoc(page);
      expect(doc.githubRepo).toBe('acme/demo-repo');
    }).toPass();
  });

  test('the back button closes the page, and reopening still works', async ({ page }) => {
    await page.locator('[data-testid=mobile-toolbar-project]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-project-settings-page]')).toBeVisible();

    await page.locator('[data-testid=mobile-project-settings-back]').click();
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=mobile-project-settings-page]')).toHaveCount(0);

    await page.locator('[data-testid=mobile-toolbar-project]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-project-settings-page]')).toBeVisible();
  });
});

test.describe('M4: paste sheet', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('"Apply update…" opens a full-screen paste-merge sheet, Cancel closes it, Escape closes it too', async ({ page }) => {
    await page.locator('[data-testid=mobile-toolbar-receive]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=mobile-overflow-apply-update]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-paste-merge-page]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-paste-merge-textarea]')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=mobile-paste-merge-page]')).toHaveCount(0);
  });

  test('"Import project…" opens a full-screen paste-import sheet', async ({ page }) => {
    await page.locator('[data-testid=mobile-toolbar-receive]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=mobile-overflow-import-project]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-paste-import-page]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-paste-import-textarea]')).toBeVisible();
  });

  test('pasting valid JSONL into the merge sheet applies it (same onSubmitPasteMerge desktop uses)', async ({ page }) => {
    const pastedJsonl = [
      JSON.stringify({ type: 'fields', fields: { title: { label: 'Issue', type: 'text' } }, columnOrder: [] }),
      JSON.stringify({ type: 'issue', id: 'mobile-pasted-merge-1', fields: { title: { history: [{ id: 'mpm1-title', actor: 'test', value: 'Pasted-in via mobile merge sheet', sortKey: 1, sig: null, pubKey: null }] } } })
    ].join('\n');

    await page.locator('[data-testid=mobile-toolbar-receive]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=mobile-overflow-apply-update]').click();
    await page.waitForTimeout(300);
    // No project id in the pasted text -- accept the resulting "brand new
    // project" mismatch warning, same as desktop's equivalent test.
    await page.locator('[data-testid=mobile-paste-merge-textarea]').fill(pastedJsonl);
    await page.locator('[data-testid=mobile-paste-merge-submit]').click();
    await expect(page.locator('[data-testid=confirm-dialog-modal]')).toBeVisible();
    await page.locator('[data-testid=btn-confirm-dialog-confirm]').click();
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=mobile-paste-merge-page]')).toHaveCount(0);
  });
});

test.describe('M5: add issue', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('the FAB opens a composer; typing and submitting creates a plain issue', async ({ page }) => {
    await page.locator('[data-testid=mobile-add-fab]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-add-page]')).toBeVisible();
    await page.locator('[data-testid=mobile-add-input]').fill('New mobile-created issue');
    await page.locator('[data-testid=mobile-add-submit]').click();
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=mobile-add-page]')).toHaveCount(0);
    await expect(page.locator('[data-testid=mobile-row]')).toHaveCount(10);
    await expect(page.locator('[data-testid=mobile-row]').last()).toContainText('New mobile-created issue');
  });

  test('Cancel and Escape both dismiss without creating an issue', async ({ page }) => {
    await page.locator('[data-testid=mobile-add-fab]').click();
    await page.waitForTimeout(300);
    await page.locator('[data-testid=mobile-add-input]').fill('Should not be created');
    await page.locator('[data-testid=mobile-add-cancel]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-add-page]')).toHaveCount(0);
    await expect(page.locator('[data-testid=mobile-row]')).toHaveCount(9);
  });

  // Tom's live feedback on #75: the composer's background was fully
  // transparent, so the main list/header showed straight through behind
  // "New issue". Root cause was a CSS custom property (--n6) copied
  // verbatim from the design mockup's own local, unrelated token set --
  // never actually defined in wigwag.html's real <style> blocks, so it
  // silently resolved to nothing. Same bug hit every other new
  // full-screen mobile overlay (settings, add-identity, both paste
  // sheets); this asserts against the whole class, not just this one
  // instance, by checking the underlying row list is genuinely hidden
  // (not just covered by an element Playwright still finds "behind").
  test('the composer renders on a real opaque background -- the list behind it is not visible', async ({ page }) => {
    await page.locator('[data-testid=mobile-add-fab]').click();
    await expect.poll(() => page.locator('[data-testid=mobile-add-page]').evaluate(el => getComputedStyle(el).backgroundColor)).not.toMatch(/^(rgba\(0, 0, 0, 0\)|transparent)?$/);
    const bg = await page.locator('[data-testid=mobile-add-page]').evaluate(el => getComputedStyle(el).backgroundColor);
    expect(bg).not.toBe('rgba(0, 0, 0, 0)');
    expect(bg).not.toBe('');
    // toBeVisible() alone doesn't catch "covered by an opaque overlay" --
    // it only checks size/display/opacity, not stacking. Ask the browser
    // directly which element paints at the row's on-screen position.
    const topElementIsRow = await page.locator('[data-testid=mobile-row]').first().evaluate(el => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + 5, r.top + 5);
      return !!(top && el.contains(top));
    });
    expect(topElementIsRow).toBe(false);
  });
});

test.describe('M6: filter / id jump', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); await seedJumpFixture(page); });

  test('the search icon replaces the breadcrumb with a filter input, Cancel restores it', async ({ page }) => {
    await page.locator('[data-testid=btn-search]').click();
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=mobile-filter-input]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-header]')).toHaveCount(0);
    await page.locator('[data-testid=mobile-filter-cancel]').click();
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=mobile-header]')).toBeVisible();
  });

  test('an id-shaped query surfaces a direct jump row above the narrowed list; tapping it opens that issue', async ({ page }) => {
    await page.locator('[data-testid=btn-search]').click();
    await page.waitForTimeout(200);
    await page.locator('[data-testid=mobile-filter-input]').fill('dead');
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=mobile-jump-row]')).toContainText('Fixture jump target');
    await page.locator('[data-testid=mobile-jump-row]').first().click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-sheet]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-sheet]')).toContainText('Fixture jump target');
  });

  test('a plain keyword query narrows the row list instead of jumping', async ({ page }) => {
    await page.locator('[data-testid=btn-search]').click();
    await page.waitForTimeout(200);
    await page.locator('[data-testid=mobile-filter-input]').fill('sidebar');
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=mobile-jump-row]')).toHaveCount(0);
    await expect(page.locator('[data-testid=mobile-row]')).toHaveCount(1);
    await expect(page.locator('[data-testid=mobile-row]')).toContainText('Sidebar sizing');
  });
});

test.describe('M7: row detail', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('opens on tapping a row, shows fields in order with the title and id/age ("ago")', async ({ page }) => {
    await page.locator('[data-testid=mobile-row]').first().click();
    await page.waitForTimeout(350);
    await expect(page.locator('[data-testid=mobile-sheet]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-sheet]')).toContainText('Sidebar sizing does not stick between application starts');
    await expect(page.locator('[data-testid=mobile-sheet]')).toContainText('ago');
    // Regression: relativeAge() already returns "...Xd ago" -- an earlier
    // pass appended a second " ago" on top of it, producing "ago ago".
    await expect(page.locator('[data-testid=mobile-sheet]')).not.toContainText('ago ago');
    const fields = page.locator('[data-testid=mobile-row-detail-field]');
    await expect(fields).toHaveCount(6);
    await expect(fields.first()).toHaveAttribute('data-col', 'type');
  });

  // Tom's live feedback on #75: a "Description" text field needs the same
  // special treatment mobile gets on desktop's own slide-over -- promoted
  // full-width just beneath the title, markdown-rendered, and excluded
  // from the regular fields list (see slideOver's own descriptionColId
  // heuristic: a type:'text' field literally labeled "Description").
  test('a "Description" field is promoted full-width beneath the title, markdown-rendered, and excluded from the fields grid', async ({ page }) => {
    const doc = await h.readActiveMilestoneDoc(page);
    doc.fieldDefs.description = { label: 'Description', type: 'text' };
    h.pushFieldEntry(doc.issues[0], 'description', 'This is the **full** description body.', { id: 'test-desc-1' });
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    await page.locator('[data-testid=mobile-row]').first().click();
    await page.waitForTimeout(350);
    const desc = page.locator('[data-testid=mobile-row-detail-description]');
    await expect(desc).toBeVisible();
    await expect(desc).toContainText('Description');
    await expect(desc).toContainText('full');
    await expect(desc.locator('[data-testid=text-field-md] strong')).toHaveCount(1); // markdown rendered, not raw
    await expect(page.locator('[data-testid=mobile-row-detail-field][data-col=description]')).toHaveCount(0);
  });

  test('a bound field carries a rule description, is not directly editable, and routes to the rule editor on tap', async ({ page }) => {
    // Bound-field visibility redesign: "bound" now means THIS device can
    // locally verify the binding (a local record matching the field's
    // current latest entry), not merely "has a rule configured" -- a
    // fresh project with no local derive of its own reads as plain.
    // Seed the same local-only record a real derive would have written.
    const projectId = await h.activeMilestoneId(page);
    const doc = await h.readActiveMilestoneDoc(page);
    const issue = doc.issues[0];
    const latestTypeEntry = h.latestFieldHistoryEntry(issue, 'type');
    await page.evaluate(({ projectId, issueId, entryId }) => {
      const KEY = 'git_native_tracker_local_derived_entry_ids_v1';
      const all = JSON.parse(localStorage.getItem(KEY) || '{}');
      all[projectId] = { [issueId]: { type: entryId } };
      localStorage.setItem(KEY, JSON.stringify(all));
    }, { projectId, issueId: issue.id, entryId: latestTypeEntry.id });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    await page.locator('[data-testid=mobile-row]').first().click();
    await page.waitForTimeout(350);
    const typeField = page.locator('[data-testid=mobile-row-detail-field][data-col=type]');
    await expect(typeField).toContainText('bound');
    await expect(typeField.locator('input, select')).toHaveCount(0);
    // Bound fields never get the new editable-chevron treatment below.
    await expect(typeField.locator('[data-testid=mobile-field-chevron]')).toHaveCount(0);
    await typeField.click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-sheet]')).toHaveCount(0);
  });

  // #76 M7 editable fields: select/multiselect/date fields carry a chevron
  // and open the matching picker/input on tap, reusing desktop's own
  // selectOption/toggleMultiOption/startEdit+commitEdit mutation methods
  // verbatim (no new mutation logic, only new mobile-native markup).
  //
  // Real bug found and fixed while building this: the new picker's own
  // taps were being swallowed by the app's global _onOutsideMouseDown
  // handler -- it only recognized desktop's own field-cell/slideover-field
  // testids as "inside an open popover", so tapping any option inside the
  // new mobile-field-picker-page was treated as an outside click, clearing
  // activeCell (and closing the picker) via mousedown before the click's
  // own onSelect ever fired. Same bug shape as the mobile jump-panel fix
  // from #75 -- see docs/EDITING.md-adjacent memory. Confirmed fixed here
  // by asserting the value actually commits, not just that the picker
  // opens and closes.
  test.describe('M7 editable fields: select/multiselect/date pickers', () => {
    test('a select field shows a chevron, opens a full-screen picker on tap, and committing a choice updates the row', async ({ page }) => {
      await page.locator('[data-testid=mobile-row]').first().click();
      await page.waitForTimeout(350);
      const row = page.locator('[data-testid=mobile-row-detail-field][data-col=priority]');
      await expect(row.locator('[data-testid=mobile-field-chevron]')).toBeVisible();
      const before = await row.innerText();

      await row.click();
      const picker = page.locator('[data-testid=mobile-field-picker-page]');
      await expect(picker).toBeVisible();
      await expect(picker).toContainText('Priority');

      const options = page.locator('[data-testid=mobile-field-picker-option]');
      const optionCount = await options.count();
      expect(optionCount).toBeGreaterThan(1); // includes the "no value" clear option
      // Pick whichever option isn't already selected, so the value actually changes.
      let target = options.nth(1);
      const targetLabel = (await target.innerText()).trim();
      await target.click();

      await expect(picker).toHaveCount(0);
      await expect(row).toContainText(targetLabel);
      expect(await row.innerText()).not.toBe(before);
    });

    test('picking "— No value —" clears a select field', async ({ page }) => {
      await page.locator('[data-testid=mobile-row]').first().click();
      await page.waitForTimeout(350);
      const row = page.locator('[data-testid=mobile-row-detail-field][data-col=priority]');
      await row.click();
      await page.locator('[data-testid=mobile-field-picker-option]').first().click();
      await page.waitForTimeout(300);
      await expect(row).toContainText('—');
    });

    test('a multiselect field opens a picker where tapping options toggles them without closing, and the row reflects the change', async ({ page }) => {
      await page.locator('[data-testid=mobile-row]').first().click();
      await page.waitForTimeout(350);
      const row = page.locator('[data-testid=mobile-row-detail-field][data-col=teams]');
      await expect(row.locator('[data-testid=mobile-field-chevron]')).toBeVisible();

      await row.click();
      const picker = page.locator('[data-testid=mobile-field-picker-page]');
      await expect(picker).toBeVisible();
      const firstOption = page.locator('[data-testid=mobile-field-picker-option]').first();
      const wasSelected = (await firstOption.locator('text=✓').count()) > 0;
      const label = (await firstOption.innerText()).replace('✓', '').trim();
      await firstOption.click();
      await page.waitForTimeout(200);
      // Multiselect stays open after one tap -- unlike select, which commits and closes.
      await expect(picker).toBeVisible();
      await expect(firstOption.locator('text=✓')).toHaveCount(wasSelected ? 0 : 1);

      await page.locator('[data-testid=mobile-field-picker-close]').click();
      await expect(picker).toHaveCount(0);
      const rowText = await row.innerText();
      if (wasSelected) expect(rowText).not.toContain(label);
      else expect(rowText).toContain(label);
    });

    test('a date field edits inline with an auto-focused native date input on tap, and commits on blur', async ({ page }) => {
      const doc = await h.readActiveMilestoneDoc(page);
      doc.fieldDefs.dueDate = { label: 'Due date', type: 'date' };
      await h.writeActiveMilestoneDoc(page, doc);
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(300);

      await page.locator('[data-testid=mobile-row]').first().click();
      await page.waitForTimeout(350);
      const row = page.locator('[data-testid=mobile-row-detail-field][data-col=dueDate]');
      await expect(row.locator('[data-testid=mobile-field-chevron]')).toBeVisible();
      await expect(row).toContainText('—');

      await row.click();
      const input = page.locator('[data-testid=mobile-field-date-input]');
      await expect(input).toBeVisible();
      await expect(input).toBeFocused();
      await input.fill('2026-12-25');
      await input.blur();
      await page.waitForTimeout(300);

      await expect(input).toHaveCount(0);
      await expect(row).toContainText('Dec 25, 2026');
    });
  });

  test('dismisses on scrim tap and on Escape', async ({ page }) => {
    await page.locator('[data-testid=mobile-row]').first().click();
    await page.waitForTimeout(350);
    await page.locator('[data-testid=mobile-sheet-scrim]').click({ position: { x: 10, y: 10 } });
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-sheet]')).toHaveCount(0);

    await page.locator('[data-testid=mobile-row]').first().click();
    await page.waitForTimeout(350);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-sheet]')).toHaveCount(0);
    await expect(page.locator('[data-testid=mobile-sheet-scrim]')).toHaveCount(0);
  });

  // mobile2.zip (#76): Comments/History as separate tabs with counts,
  // exactly matching desktop's own slide-over split -- mobile row detail
  // previously had no activity at all. Reuses the same activityTab
  // state/addComment() desktop's slide-over already uses.
  test('Comments and History render as separate tabs with counts, defaulting to Comments', async ({ page }) => {
    await page.locator('[data-testid=mobile-row]').nth(1).click(); // i2: 1 comment, 6 history entries (title/type/priority/rag/teams/mitigation -- one real entry per non-empty field under format v2, see docs/FORMAT_V2.md)
    await page.waitForTimeout(350);
    await expect(page.locator('[data-testid=mobile-activity-tab-comments]')).toContainText('COMMENTS (1)');
    await expect(page.locator('[data-testid=mobile-activity-tab-history]')).toContainText('HISTORY (6)');
    await expect(page.locator('[data-testid=mobile-activity-entry]')).toHaveCount(1);
    await expect(page.locator('[data-testid=mobile-new-comment-input]')).toBeVisible();

    await page.locator('[data-testid=mobile-activity-tab-history]').click();
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=mobile-activity-entry]')).toHaveCount(6);
    await expect(page.locator('[data-testid=mobile-new-comment-input]')).toHaveCount(0); // no composing on History

    await page.locator('[data-testid=mobile-activity-tab-comments]').click();
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=mobile-activity-entry]')).toHaveCount(1);
  });

  test('posting a comment from the mobile box adds it to the thread and bumps the tab count', async ({ page }) => {
    await page.locator('[data-testid=mobile-row]').first().click(); // i1: no comments yet
    await page.waitForTimeout(350);
    await expect(page.locator('[data-testid=mobile-activity-tab-comments]')).toContainText('COMMENTS (0)');
    await expect(page.locator('[data-testid=mobile-sheet]')).toContainText('Nothing yet.');

    await page.locator('[data-testid=mobile-new-comment-input]').fill('A mobile-posted comment');
    await page.locator('[data-testid=mobile-post-comment-btn]').click();
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=mobile-activity-tab-comments]')).toContainText('COMMENTS (1)');
    await expect(page.locator('[data-testid=mobile-activity-entry]')).toContainText('A mobile-posted comment');
    await expect(page.locator('[data-testid=mobile-new-comment-input]')).toHaveValue(''); // cleared after posting
  });
});

// Live-reported (Tom): the cross-project reference preview (openWigwagRef
// -> openForeignSlideOver for a different project naming an issue) must
// apply everywhere a wigwag ref can be clicked, "in any field" -- this
// surface (mobile row detail's own field list) built its display value
// generically (String(v)) with no ref detection or tap handler at all,
// so a resolved wigwag-linked field here was previously not even a tap
// target, let alone one that could skip the preview and switch directly.
test.describe('M7: a resolved wigwag-linked field previews the foreign issue instead of switching', () => {
  const OTHER_ID = 'other-project';
  const OTHER_NAME = 'Other Project';

  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  async function seedOtherProjectAndLink(page) {
    await page.evaluate(({ id, name }) => {
      const idx = JSON.parse(localStorage.getItem('git_native_tracker_milestones_v1'));
      idx.milestones.push({ id, name });
      localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify(idx));
      localStorage.setItem('git_native_tracker_v1:' + id, JSON.stringify({
        fieldDefs: { title: { label: 'Issue', type: 'issue' } },
        issues: [{
          id: 'op-1', fieldRefs: {}, fieldLoading: {},
          fields: { title: { history: [{ id: 'op-1-title', actor: 'test', value: 'A remote-project issue', sortKey: 1, sig: null, pubKey: null }] } }
        }],
        githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: ''
      }));
    }, { id: OTHER_ID, name: OTHER_NAME });

    const doc = await h.readActiveMilestoneDoc(page);
    h.pushFieldEntry(doc.issues[0], 'linked', 'A remote-project issue', { href: h.buildWigwagHref({ projectId: OTHER_ID, issueId: 'op-1' }) });
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(400); // let the fire-and-forget project-summary sweep land
  }

  test('tapping it opens the read-only preview in place, without switching projects', async ({ page }) => {
    await seedOtherProjectAndLink(page);

    await page.locator('[data-testid=mobile-row]').first().click();
    await page.waitForTimeout(350);
    const row = page.locator('[data-testid=mobile-row-detail-field][data-col=linked]');
    await expect(row.locator('[data-testid=mobile-field-chevron]')).toBeVisible();
    await row.click();
    await page.waitForTimeout(400);

    const preview = page.locator('[data-testid=mobile-foreign-slideover]');
    await expect(preview).toBeVisible();
    await expect(page.locator('[data-testid=mobile-foreign-slideover-banner]')).toContainText(OTHER_NAME);
    await expect(preview).toContainText('A remote-project issue');
    expect(await h.activeMilestoneId(page)).not.toBe(OTHER_ID);

    await page.locator('[data-testid=mobile-foreign-slideover-switch]').click();
    await expect.poll(() => h.activeMilestoneId(page)).toBe(OTHER_ID);
  });
});

test.describe('M8: settings', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('lists four sections; tapping one pushes a full-screen page with a back arrow', async ({ page }) => {
    await h.reloadAsDesktop(page); // GitHub sync is desktop-only
    await page.locator('[data-testid=btn-overflow]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=mobile-overflow-settings]').click();
    await page.waitForTimeout(300);
    const rows = page.locator('[data-testid=mobile-settings-row]');
    await expect(rows).toHaveCount(4);
    await expect(rows).toContainText(['Identity', 'Context connectors', 'Project sync', 'Notifications']);

    await rows.filter({ hasText: 'Identity' }).click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-settings-page]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-settings-page]')).toContainText('Identity');
    await page.locator('[data-testid=mobile-settings-back]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-settings-row]')).toHaveCount(4);
  });

  test('the Identity page shows editable label and email fields matching desktop\'s identity settings', async ({ page }) => {
    await page.locator('[data-testid=btn-overflow]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=mobile-overflow-settings]').click();
    await page.waitForTimeout(300);
    await page.locator('[data-testid=mobile-settings-row]').filter({ hasText: 'Identity' }).click();
    await page.waitForTimeout(300);
    const page1 = page.locator('[data-testid=mobile-settings-page]');
    await expect(page1).toContainText('LABEL');
    await expect(page1).toContainText('YOUR EMAIL');
    const inputs = page1.locator('input');
    await expect(inputs.first()).toHaveValue('Personal');
  });

  // Regression: mobileSettingsSection's real value is 'remoteDataStores'
  // (settingsSectionsList's onPick uses the section def's own id), but
  // isSettingsGithub used to check the stale sentinel 'github' -- always
  // false, so this field has never actually appeared on mobile. Also
  // covers the identity-level token needing an explicit Save now
  // (033296ea/03b7aeea), same as desktop -- a plain sc-camel-on-change
  // alone can no longer commit it.
  test('the Project sync page shows the identity GITHUB TOKEN field, and it needs an explicit Save like desktop', async ({ page }) => {
    await h.reloadAsDesktop(page); // GitHub sync is desktop-only
    await page.locator('[data-testid=btn-overflow]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=mobile-overflow-settings]').click();
    await page.waitForTimeout(300);
    await page.locator('[data-testid=mobile-settings-row]').filter({ hasText: 'Project sync' }).click();
    await page.waitForTimeout(300);

    const tokenInput = page.locator('[data-testid=mobile-settings-github-token]');
    await expect(tokenInput).toBeVisible();
    await expect(page.locator('[data-testid=mobile-settings-github-token-save]')).toHaveCount(0);

    await tokenInput.fill('ghp_frommobile');
    await expect(page.locator('[data-testid=mobile-settings-github-token-save]')).toBeVisible();

    await page.locator('[data-testid=mobile-settings-github-token-save]').click();
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid=mobile-settings-github-token-save]')).toHaveCount(0);

    // Persisted for real -- survives leaving and reopening the page.
    await page.locator('[data-testid=mobile-settings-back]').click();
    await page.waitForTimeout(300);
    await page.locator('[data-testid=mobile-settings-row]').filter({ hasText: 'Project sync' }).click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-settings-github-token]')).toHaveValue('ghp_frommobile');
  });

  test('Context connectors, Project sync, and Notifications pages all render without error', async ({ page }) => {
    await h.reloadAsDesktop(page); // GitHub sync is desktop-only
    await page.locator('[data-testid=btn-overflow]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=mobile-overflow-settings]').click();
    await page.waitForTimeout(300);
    for (const label of ['Context connectors', 'Project sync', 'Notifications']) {
      await page.locator('[data-testid=mobile-settings-row]').filter({ hasText: label }).click();
      await page.waitForTimeout(300);
      await expect(page.locator('[data-testid=mobile-settings-page]')).toBeVisible();
      await expect(page.locator('[data-testid=mobile-settings-page]')).toContainText(label);
      await page.locator('[data-testid=mobile-settings-back]').click();
      await page.waitForTimeout(300);
    }
  });
});

test.describe('Mobile header collapse', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  // Tom's live feedback: "When we scroll down the id/project is replaced
  // with the icon and the word wigwag. This isn't helpful. Please leave
  // the id/project name. Switching to the smaller font when we scroll
  // down IS good." The project text must stay visible at all times --
  // only its font size (and the header's shadow/padding) should change on
  // collapse. tracker #153 (45556022): the compact header rework replaced
  // the old "Personal / " text prefix with a fixed-size avatar-letter
  // badge (identity context still visible, just not as shrinking text),
  // so this test now checks the badge and project name via their own
  // testids rather than firstElementChild/full-header text.
  test('collapses past the scroll threshold (shrinking, not hiding, the project text) and expands back at the top', async ({ page }) => {
    const header = page.locator('[data-testid=mobile-header]');
    await expect(page.locator('[data-testid=mobile-identity-badge]')).toHaveText('P');
    await expect(page.locator('[data-testid=mobile-project-name]')).toHaveText('Delivery tracker');
    const sizeBefore = await page.locator('[data-testid=mobile-project-name]').evaluate(el => getComputedStyle(el).fontSize);

    await page.locator('[data-testid=mobile-row-list]').evaluate(el => el.scrollTo(0, 200));
    await page.waitForTimeout(250);
    // Still visible, just smaller -- never replaced by the app mark.
    await expect(page.locator('[data-testid=mobile-identity-badge]')).toHaveText('P');
    await expect(page.locator('[data-testid=mobile-project-name]')).toHaveText('Delivery tracker');
    const sizeAfter = await page.locator('[data-testid=mobile-project-name]').evaluate(el => getComputedStyle(el).fontSize);
    expect(parseFloat(sizeAfter)).toBeLessThan(parseFloat(sizeBefore));
    const shadow = await header.evaluate(el => getComputedStyle(el).boxShadow);
    expect(shadow).not.toBe('none');

    await page.locator('[data-testid=mobile-row-list]').evaluate(el => el.scrollTo(0, 0));
    await page.waitForTimeout(250);
    await expect(page.locator('[data-testid=mobile-identity-badge]')).toHaveText('P');
    const sizeRestored = await page.locator('[data-testid=mobile-project-name]').evaluate(el => getComputedStyle(el).fontSize);
    expect(sizeRestored).toBe(sizeBefore);
  });

  test('the breadcrumb stays tappable while collapsed', async ({ page }) => {
    await page.locator('[data-testid=mobile-row-list]').evaluate(el => el.scrollTo(0, 200));
    await page.waitForTimeout(250);
    await page.locator('[data-testid=mobile-crumb-switcher]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-sheet]')).toBeVisible();
  });
});

// Bug: the header breadcrumb showed the active identity's own label even
// when the open project is actually a "Shared with you" project (no
// identityId, or an identityId belonging to someone else) -- it read
// activeIdentity.label directly instead of reusing desktop's own
// switcherBreadcrumbIdentityLabel, which already accounts for this.
test.describe('Mobile header breadcrumb: shared-with-you projects', () => {
  test('shows "Shared with you" (not the active identity) when the open project has no identityId', async ({ page }) => {
    await h.gotoTrackerWithSharedProject(page);
    // tracker #153 (45556022): the badge derives its letter from the same
    // switcherBreadcrumbIdentityLabel this test was originally guarding --
    // 'S' for "Shared with you", never 'P' for the active identity.
    await expect(page.locator('[data-testid=mobile-identity-badge]')).toHaveText('S');
  });
});

// Bug: pressing "Post" on a comment did nothing on mobile whenever the
// write needed attribution confirmation (a first write to a "Shared with
// you" project, or an identity mismatch) -- requireAttribution() correctly
// set attributionGateOpen/emailGate.open, but that gate's modal markup was
// nested inside the desktop-only branch of the template (isDesktopViewport),
// so on mobile it never rendered at all: the gate was open with nothing
// visible to interact with. Fix added mobile-native full-screen equivalents
// (mobile-attribution-gate-page / mobile-email-gate-page), reusing the same
// emailGate.*/attributionGate.* state and handlers as desktop.
test.describe('Mobile: the attribution gate is reachable when posting a comment', () => {
  test('posting on a project with no derived identity opens the real, visible mobile gate page, and confirming it posts the comment', async ({ page }) => {
    await h.gotoTrackerWithSharedProject(page);
    await page.locator('[data-testid=mobile-row]').first().click();
    await page.locator('[data-testid=mobile-activity-tab-comments]').waitFor({ state: 'visible' });
    await page.locator('[data-testid=mobile-new-comment-input]').fill('Posted after attribution');
    await page.locator('[data-testid=mobile-post-comment-btn]').click();

    const gate = page.locator('[data-testid=mobile-attribution-gate-page]');
    await expect(gate).toBeVisible();
    // Real occlusion check -- the page must actually be the topmost element
    // at its own position, not merely present in the DOM.
    const topmost = await page.evaluate(() => {
      const el = document.querySelector('[data-testid=mobile-attribution-gate-page]');
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + 10);
      return top ? top.closest('[data-testid=mobile-attribution-gate-page]') !== null : false;
    });
    expect(topmost).toBe(true);

    await page.locator('[data-testid=mobile-attribution-gate-option]').first().click();
    await page.locator('[data-testid=mobile-attribution-gate-save]').click();
    await expect(gate).toHaveCount(0);
    await expect(page.locator('[data-testid=mobile-activity-entry]').first()).toContainText('Posted after attribution');
  });

  test('Cancel on the mobile gate abandons the pending comment -- nothing is posted, the draft stays put', async ({ page }) => {
    await h.gotoTrackerWithSharedProject(page);
    await page.locator('[data-testid=mobile-row]').first().click();
    await page.locator('[data-testid=mobile-activity-tab-comments]').waitFor({ state: 'visible' });
    await page.locator('[data-testid=mobile-new-comment-input]').fill('Should not be posted');
    await page.locator('[data-testid=mobile-post-comment-btn]').click();
    await page.locator('[data-testid=mobile-attribution-gate-page]').waitFor({ state: 'visible' });

    await page.locator('[data-testid=mobile-attribution-gate-cancel]').click();
    await expect(page.locator('[data-testid=mobile-attribution-gate-page]')).toHaveCount(0);
    const count = await page.locator('[data-testid=mobile-activity-entry]').count();
    for (let i = 0; i < count; i++) {
      await expect(page.locator('[data-testid=mobile-activity-entry]').nth(i)).not.toContainText('Should not be posted');
    }
  });
});

// Bug: the mobile row-detail bottom sheet had no swipe-to-dismiss gesture at
// all -- only tapping the scrim closed it. Added a dedicated drag handle
// (mobile-sheet-grip) using the same manual touch-listener pattern the
// codebase already uses for column-resize drags (one bound start event,
// then document-level move/up listeners that remove themselves), with a
// distance threshold so a small swipe snaps back instead of dismissing.
test.describe('Mobile: bottom sheet swipe-to-dismiss', () => {
  test.use({ hasTouch: true });

  async function swipeGrip(page, distance) {
    const grip = page.locator('[data-testid=mobile-sheet-grip]');
    const box = await grip.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.evaluate(({ x, y, distance }) => {
      const el = document.querySelector('[data-testid=mobile-sheet-grip]');
      const t1 = new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
      el.dispatchEvent(new TouchEvent('touchstart', { touches: [t1], targetTouches: [t1], changedTouches: [t1], cancelable: true, bubbles: true }));
      const t2 = new Touch({ identifier: 1, target: el, clientX: x, clientY: y + distance });
      document.dispatchEvent(new TouchEvent('touchmove', { touches: [t2], targetTouches: [t2], changedTouches: [t2], cancelable: true, bubbles: true }));
      document.dispatchEvent(new TouchEvent('touchend', { touches: [], targetTouches: [], changedTouches: [t2], cancelable: true, bubbles: true }));
    }, { x, y, distance });
  }

  test('a swipe down past the threshold dismisses the sheet', async ({ page }) => {
    await h.gotoTracker(page);
    await page.locator('[data-testid=mobile-row]').first().click();
    await page.locator('[data-testid=mobile-sheet]').waitFor({ state: 'visible' });
    await swipeGrip(page, 150);
    await expect(page.locator('[data-testid=mobile-sheet]')).toBeHidden();
  });

  test('a small swipe below the threshold snaps back without dismissing', async ({ page }) => {
    await h.gotoTracker(page);
    await page.locator('[data-testid=mobile-row]').first().click();
    await page.locator('[data-testid=mobile-sheet]').waitFor({ state: 'visible' });
    await swipeGrip(page, 30);
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=mobile-sheet]')).toBeVisible();
  });

  // Real gap found while investigating a live "field edit doesn't persist"
  // report: closeSlideOver() never committed a pending activeCell edit
  // before tearing down state -- invisible for a mouse click (which
  // naturally blurs the focused input first, and blur is what commits),
  // but a swipe-to-dismiss is a touch gesture with no blur involved at
  // all, so an in-progress inline edit (e.g. the M7 date-field editor,
  // which reuses the same activeCell/commitEdit machinery as desktop)
  // was silently discarded.
  test('swiping the sheet away mid-edit still commits the pending change, not discards it', async ({ page }) => {
    await h.gotoTracker(page);
    const doc = await h.readActiveMilestoneDoc(page);
    doc.fieldDefs.dueDate = { label: 'Due date', type: 'date' };
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    await page.locator('[data-testid=mobile-row]').first().click();
    await page.waitForTimeout(350);
    const row = page.locator('[data-testid=mobile-row-detail-field][data-col=dueDate]');
    await row.click();
    const input = page.locator('[data-testid=mobile-field-date-input]');
    await expect(input).toBeVisible();
    await input.fill('2026-11-11');
    // No blur here -- go straight to a swipe-dismiss while still editing.
    await swipeGrip(page, 150);
    await expect(page.locator('[data-testid=mobile-sheet]')).toBeHidden();

    await page.locator('[data-testid=mobile-row]').first().click();
    await page.waitForTimeout(350);
    await expect(page.locator('[data-testid=mobile-row-detail-field][data-col=dueDate]')).toContainText('Nov 11, 2026');
  });
});

test.describe('Desktop is unaffected by the mobile tree', () => {
  test('at a desktop viewport, the desktop chrome renders and the mobile tree does not exist in the DOM', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await h.gotoTracker(page);
    await expect(page.locator('[data-testid=btn-switcher]')).toBeVisible();
    await expect(page.locator('[data-testid=mobile-header]')).toHaveCount(0);
    await expect(page.locator('[data-testid=row]')).toHaveCount(9);
  });
});
