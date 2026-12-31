// Shared helpers for the tracker's Playwright test suite. The app has no
// build step and no client-side router — every test just navigates to the
// bundled HTML file fresh (each Playwright test gets an isolated browser
// context, i.e. fresh localStorage). The real app now starts genuinely
// blank on a true first-ever open (no seed content) -- gotoTracker below
// pre-seeds the classic 9-issue demo dataset instead, since virtually the
// whole suite relies on that exact fixture (specific issues/fields/values)
// and that's a test-suite concern, entirely decoupled from what a real new
// user should see.
const fs = require('fs');
const path = require('path');
const TRACKER_PATH = '/wigwag.html';

const DEMO_MILESTONE_ID = 'demo-milestone';
const DEMO_MILESTONE_NAME = 'Delivery tracker';
const demoLines = fs.readFileSync(path.join(__dirname, 'fixtures', 'demo-milestone.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const demoFieldsLine = demoLines.find(l => l.type === 'fields');
const demoIssues = demoLines.filter(l => l.type === 'issue');
// The demo's "Type" field is bound to its Issue link. Bindings only ever
// live in this device's own local store, never in shared data (a shared
// rule would be someone else's code running here -- see
// FIELD_BINDING_KEYS in wigwag-core.js), so it's seeded there, keyed by
// project id, the same way the app's own binding editor writes it.
const LOCAL_FIELD_BINDINGS_KEY = 'git_native_tracker_local_bindings_v1';
const DEMO_TYPE_BINDING = { linkedSourceId: 'title', rule: 'source.github.labels.includes("bug") ? "bug" : "enhancement"', ruleRows: undefined, ruleFallback: null };
function demoLocalBindings(projectId) { return { [projectId]: { type: DEMO_TYPE_BINDING } }; }
// Binds a field on THIS device (the only place a binding can live), for a
// test that needs one beyond the demo's own. Call before a reload.
async function seedLocalBinding(page, projectId, colId, binding) {
  await page.evaluate(({ key, projectId, colId, binding }) => {
    const all = JSON.parse(localStorage.getItem(key) || '{}');
    all[projectId] = { ...(all[projectId] || {}), [colId]: { ruleRows: null, ruleFallback: null, ...binding } };
    localStorage.setItem(key, JSON.stringify(all));
  }, { key: LOCAL_FIELD_BINDINGS_KEY, projectId, colId, binding });
}
const demoDoc = {
  fieldDefs: demoFieldsLine.fields, columnOrder: demoFieldsLine.columnOrder, hiddenFieldIds: [],
  // Format v2 (docs/FORMAT_V2.md): an issue's real data lives in
  // issue.fields[colId].history now -- .values/.fieldRefs are always
  // re-derived fresh on load (hydrateIssue), never trusted from storage,
  // so there's nothing to precompute here.
  issues: demoIssues.map(iss => ({
    id: iss.id, fieldRefs: {}, fieldLoading: {}, fields: iss.fields
  })),
  githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: ''
};

// Seeds the demo dataset (tests/fixtures/demo-milestone.jsonl -- extracted
// from what the app itself used to seed on first-ever open, before it
// switched to starting blank) as an already-bootstrapped milestone, via
// addInitScript so it exists before the app's own constructor runs on the
// next navigation. Exported separately from gotoTracker so a test that
// specifically needs a truly-unseeded first-ever-open state can navigate
// without it.
// addInitScript re-runs on EVERY navigation in this page, including a test's
// own page.reload() after making edits -- guarded the same way the app's
// own bootstrapFirstProjectIfNeeded() guards itself, so a reload doesn't
// clobber whatever's actually there back to the pristine seed.
async function seedDemoMilestone(page) {
  await page.addInitScript(({ id, name, doc, bindingsKey, bindings }) => {
    if (localStorage.getItem('git_native_tracker_milestones_v1')) return;
    localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify({ activeMilestoneId: id, milestones: [{ id, name }] }));
    localStorage.setItem('git_native_tracker_v1:' + id, JSON.stringify(doc));
    localStorage.setItem(bindingsKey, JSON.stringify(bindings));
  }, { id: DEMO_MILESTONE_ID, name: DEMO_MILESTONE_NAME, doc: demoDoc, bindingsKey: LOCAL_FIELD_BINDINGS_KEY, bindings: demoLocalBindings(DEMO_MILESTONE_ID) });
}

// Two real-time windows (GitHub-leader staleness, auto-push debounce)
// otherwise cost the suite ~35s+ of pure waiting across a handful of
// tests. Both are overridable via a window global the app reads at
// startup (production default when unset, see GITHUB_LEADER_STALE_MS /
// maybeScheduleGithubPush in the tracker source) -- shrinking them here
// runs the exact same real timing logic, just on a compressed clock, not
// a mocked one.
// Seeds two identities (with known, stable ids -- not the random ones a
// real migration would generate) and a small project set split across
// them, for tests that need real multi-identity UI to be reachable (the
// pill/dropdown/title-prefix all render only when identities.length > 1).
// Bypasses gotoTracker's own demo-project seed entirely -- coordinating a
// known identity id with whatever random id a real migration would assign
// the demo project isn't worth it when a fully custom seed is simpler and
// more explicit about which project belongs to which identity.
async function seedTwoIdentities(page, opts = {}) {
  const idA = opts.idA || 'identity-a';
  const idB = opts.idB || 'identity-b';
  const activeIdentityId = opts.activeIdentityId || idA;
  const projects = opts.projects || [
    { id: 'project-a', name: 'Project A', identityId: idA },
    { id: 'project-b1', name: 'Project B1', identityId: idB },
    { id: 'project-b2', name: 'Project B2', identityId: idB },
  ];
  const blankDoc = {
    fieldDefs: { title: { label: 'Issue', type: 'text' } }, issues: [], hiddenFieldIds: [],
    githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: '', githubTokenOverride: '', projectNotes: '', projectComments: []
  };
  await page.addInitScript(({ idA, idB, activeIdentityId, projects, blankDoc, docs }) => {
    localStorage.setItem('git_native_tracker_identities_v1', JSON.stringify({
      activeIdentityId,
      identities: [
        { id: idA, label: 'Personal', email: 'tom@personal.com', githubToken: '', jiraProxyUrl: '', signingPublicKeyJwk: null, signingPrivateKeyJwk: null },
        { id: idB, label: 'Northwind', email: 'tom@northwind.com', githubToken: '', jiraProxyUrl: '', signingPublicKeyJwk: null, signingPrivateKeyJwk: null },
      ],
      lastActiveProjectByIdentity: {}
    }));
    localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify({
      activeMilestoneId: projects[0].id, milestones: projects
    }));
    for (const p of projects) {
      localStorage.setItem('git_native_tracker_v1:' + p.id, JSON.stringify((docs && docs[p.id]) || blankDoc));
    }
  }, { idA, idB, activeIdentityId, projects, blankDoc, docs: opts.docs });
}

async function useFastTimers(page) {
  await page.addInitScript(() => {
    window.__wigwagPushDebounceMs = 300;
    // Deliberately NOT shrunk anywhere near as aggressively as the above --
    // unlike the debounce (a plain setTimeout), a poll tick is a real
    // fetch(), so a short interval keeps the network from ever going idle
    // and hangs any page.reload({waitUntil:'networkidle'}) in every test
    // that already has a repo connected (most of this spec). 5s comfortably
    // clears Playwright's 500ms idle threshold in the gaps between ticks;
    // tests that specifically exercise polling wait past it.
    window.__wigwagPollIntervalMs = 5000;
    // Tracker #198: refresh's per-attempt timeout and retry backoff base --
    // shrunk so a retry-exhausted test doesn't actually wait ~15s+7s of
    // real backoff.
    window.__wigwagRefreshTimeoutMs = 300;
    window.__wigwagRefreshRetryBaseMs = 20;
  });
}

const DEMO_IDENTITY_EMAIL = 'tom@example.com';

// Pre-seeds SECRETS_KEY's identityEmail before the app boots, so the
// migration that synthesizes the demo user's "Personal" identity picks it
// up already set -- the fixture represents an already-onboarded user, which
// is what virtually the whole rest of the suite assumes (the first-edit
// email gate would otherwise block every editing test). Tests that
// specifically need a genuinely fresh, no-email identity (the gate itself)
// use gotoTrackerFreshIdentity below instead.
async function seedDemoIdentityEmail(page) {
  await page.addInitScript((email) => {
    const raw = localStorage.getItem('git_native_tracker_secrets_v1');
    const secrets = raw ? JSON.parse(raw) : {};
    if (!secrets.identityEmail) {
      localStorage.setItem('git_native_tracker_secrets_v1', JSON.stringify(Object.assign({}, secrets, { identityEmail: email })));
    }
  }, DEMO_IDENTITY_EMAIL);
}

// Tracker #167 (2275c4a6): every boot now shows a full-screen splash that
// deliberately blocks clicks (pointer-events) for up to ~680ms (260ms
// minimum display + 420ms fade) before unmounting. The suite's existing
// "goto/reload, wait a fixed few hundred ms, then interact" convention
// predates that and is shorter than the splash's own guaranteed minimum,
// so an immediate interaction can land on the (invisible, since it's
// click-blocking even while fading) overlay instead of the real content
// underneath. Call this after any navigation that can show it, before
// interacting -- it resolves immediately if the splash was never present
// or has already gone, so it's always safe to call.
// 15s, not 5s: the splash only goes once the app has loaded and read its
// data, which on a loaded machine (4 workers) can take well over 5s --
// this one wait was 17 of 30 failures in one full run (tracker 651e4085).
// Still comfortably inside the 30s test timeout.
async function waitForBootSplashGone(locatorRoot) {
  await locatorRoot.locator('[data-testid=boot-splash]').waitFor({ state: 'detached', timeout: 15000 });
}

async function gotoTracker(page) {
  await useFastTimers(page);
  await seedDemoIdentityEmail(page);
  await seedDemoMilestone(page);
  await page.goto(TRACKER_PATH, { waitUntil: 'networkidle' });
  await waitForBootSplashGone(page);
  await page.waitForTimeout(300); // initial render settle
}

// Same demo fixture as gotoTracker, but deliberately WITHOUT a pre-set
// email -- for tests that need a genuinely first-time, ungated identity
// (the first-edit email gate itself).
async function gotoTrackerFreshIdentity(page) {
  await useFastTimers(page);
  await seedDemoMilestone(page);
  await page.goto(TRACKER_PATH, { waitUntil: 'networkidle' });
  await waitForBootSplashGone(page);
  await page.waitForTimeout(300);
}

const SHARED_PROJECT_ID = 'shared-project';
const SHARED_PROJECT_NAME = 'Rules demo';
const SHARED_PERSONAL_IDENTITY_ID = 'personal-identity';

// Seeds a project with the demo fixture's own content (same field/issue
// shape as gotoTracker's own seed -- deliberately not a tiny hand-built
// import) but NO derived identity (identityId: null), as the active
// project -- for exercising the "Shared with you" / first-write
// attribution flow (requireAttribution, the attribution-gate UI).
// Pre-seeds IDENTITIES_KEY directly, bypassing ensureDefaultIdentityIfNeeded's
// bootstrap entirely -- that bootstrap's own retroactive identity-tagging
// treats a missing OR null identityId the same way (`m.identityId ? m :
// ...`), so it would otherwise silently stomp a null identityId back to
// non-null before a test ever got to see the "Shared with you" state.
async function gotoTrackerWithSharedProject(page) {
  await useFastTimers(page);
  await page.addInitScript(({ personalId, sharedId, sharedName, doc, email, bindingsKey, bindings }) => {
    if (localStorage.getItem('git_native_tracker_identities_v1')) return;
    localStorage.setItem('git_native_tracker_identities_v1', JSON.stringify({
      activeIdentityId: personalId,
      identities: [{ id: personalId, label: 'Personal', email, githubToken: '', jiraProxyUrl: '', salesforceProxyUrl: '', signingPublicKeyJwk: null, signingPrivateKeyJwk: null }],
      lastActiveProjectByIdentity: {}
    }));
    localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify({
      activeMilestoneId: sharedId,
      milestones: [{ id: sharedId, name: sharedName, identityId: null }]
    }));
    localStorage.setItem('git_native_tracker_v1:' + sharedId, JSON.stringify(doc));
    localStorage.setItem(bindingsKey, JSON.stringify(bindings));
  }, { personalId: SHARED_PERSONAL_IDENTITY_ID, sharedId: SHARED_PROJECT_ID, sharedName: SHARED_PROJECT_NAME, doc: demoDoc, email: DEMO_IDENTITY_EMAIL, bindingsKey: LOCAL_FIELD_BINDINGS_KEY, bindings: demoLocalBindings(SHARED_PROJECT_ID) });
  await page.goto(TRACKER_PATH, { waitUntil: 'networkidle' });
  await waitForBootSplashGone(page);
  await page.waitForTimeout(300);
}

// The tracker's own document (fieldDefs/issues/etc.) is persisted under a
// per-milestone key resolved via a small index -- see the milestone-switcher
// storage layout. Tests that used to read the bare 'git_native_tracker_v1'
// key directly should go through these instead.
// The inline View Source panel pretty-prints each record for readability
// (design handoff §9) -- display is deliberately not the clipboard
// content, so reading real compact JSONL for assertions means opening the
// panel and using its own Copy button (same buildSourceText() output the
// Share menu's "Copy to clipboard" produces), not scraping the <pre>'s
// rendered text.
async function readSourceViewText(page) {
  await page.getByText('{ } View source', { exact: true }).click();
  await page.locator('[data-testid=source-view]').waitFor();
  await page.locator('[data-testid=btn-source-view-copy]').click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  await page.locator('[data-testid=source-view] >> text=✕').click();
  await page.locator('[data-testid=source-view]').waitFor({ state: 'detached' });
  return text;
}

// Tracker #187, Phase 3: the project doc now lives in IndexedDB
// (wigwag-docstore/projectDocs), not localStorage -- read/write it the
// same way the app's own docStore.getDoc()/putDoc() do. The project
// INDEX (git_native_tracker_milestones_v1, which id is active) is one of
// the ~17 keys that stayed on localStorage untouched by this migration.
function idbGetProjectDoc(page, projectId) {
  return page.evaluate((pid) => new Promise((resolve, reject) => {
    const req = indexedDB.open('wigwag-docstore', 2);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['projectDocs'], 'readonly');
      const getReq = tx.objectStore('projectDocs').get(pid);
      getReq.onsuccess = () => resolve(getReq.result || null);
      getReq.onerror = () => reject(getReq.error);
    };
    req.onerror = () => reject(req.error);
  }), projectId);
}
function idbSetProjectDoc(page, projectId, doc) {
  return page.evaluate(({ pid, doc }) => new Promise((resolve, reject) => {
    const req = indexedDB.open('wigwag-docstore', 2);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['projectDocs'], 'readwrite');
      tx.objectStore('projectDocs').put(doc, pid);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  }), { pid: projectId, doc });
}
function idbGetMergeLog(page, mergeLogKey) {
  return page.evaluate((key) => new Promise((resolve, reject) => {
    const req = indexedDB.open('wigwag-docstore', 2);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['mergeLogs'], 'readonly');
      const getReq = tx.objectStore('mergeLogs').get(key);
      getReq.onsuccess = () => resolve(getReq.result || []);
      getReq.onerror = () => reject(getReq.error);
    };
    req.onerror = () => reject(req.error);
  }), mergeLogKey);
}

async function activeMilestoneId(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('git_native_tracker_milestones_v1')).activeMilestoneId);
}
async function readActiveMilestoneDoc(page) {
  return idbGetProjectDoc(page, await activeMilestoneId(page));
}
async function writeActiveMilestoneDoc(page, doc) {
  await idbSetProjectDoc(page, await activeMilestoneId(page), doc);
}
// Format v2 (docs/FORMAT_V2.md): a field's own history is
// issue.fields[colId].history now, not a slice of one flat array filtered
// by h.field. values/fieldRefs are still never persisted/exported
// directly -- history remains the sole source of truth.
function issueFieldHistory(issue, colId) {
  return (issue.fields && issue.fields[colId] && issue.fields[colId].history) || [];
}
function latestFieldHistoryEntry(issue, colId) {
  const history = issueFieldHistory(issue, colId);
  if (!history.length) return undefined;
  return history.reduce((a, b) => (b.sortKey > a.sortKey ? b : a));
}
// fieldRef folded into value now: {title, href} (or the wigwag shape) when
// linked, a plain string/other when not -- mirrors deriveIssueFieldRefs.
// Returns null (not undefined) when unlinked -- deriveIssueFieldRefs
// itself never produces a key at all for an unlinked field, so null
// reads as "explicitly nothing" the same way a test asserting toBeNull()
// on a deliberately-de-linked field already expects.
function latestFieldRef(issue, colId) {
  const latest = latestFieldHistoryEntry(issue, colId);
  const v = latest && latest.value;
  return (v && typeof v === 'object' && !Array.isArray(v) && (v.href !== undefined || v.wigwag)) ? v : null;
}
function latestFieldValue(issue, colId) {
  const latest = latestFieldHistoryEntry(issue, colId);
  return latest ? latest.value : undefined;
}
// Mirrors wigwag-core.js's buildWigwagUri/parseWigwagUri exactly -- a
// wigwag-internal ref's persisted href IS a wigwag: URI string now (no
// separate structured sub-object), so a test asserting on its decoded
// fields (projectId/issueId/from/path/ref) needs to parse it the same
// way the real app does, rather than matching the raw URI string.
function buildWigwagHref({ projectId, issueId, from, path, ref }) {
  let uri = 'wigwag:/project/' + encodeURIComponent(projectId);
  if (issueId) uri += '/issue/' + encodeURIComponent(issueId);
  const params = [];
  if (from) params.push('from=' + encodeURIComponent(from));
  if (path) params.push('path=' + encodeURIComponent(path));
  if (ref) params.push('ref=' + encodeURIComponent(ref));
  if (params.length) uri += '?' + params.join('&');
  return uri;
}
function parseWigwagHref(href) {
  const t = (href || '').trim();
  const m = t.match(/^wigwag:\/project\/([^\/?\s]+)(?:\/issue\/([^\/?\s]+))?\/?(?:\?(\S*))?$/);
  if (!m) return null;
  const q = {};
  if (m[3]) {
    for (const pair of m[3].split('&')) {
      const eq = pair.indexOf('=');
      const k = eq === -1 ? pair : pair.slice(0, eq);
      const v = eq === -1 ? '' : pair.slice(eq + 1);
      if (k) q[decodeURIComponent(k)] = decodeURIComponent(v);
    }
  }
  return { projectId: decodeURIComponent(m[1]), issueId: m[2] ? decodeURIComponent(m[2]) : null, from: q.from || null, path: q.path || null, ref: q.ref || null };
}
// Test-fixture convenience: appends one raw field-value entry directly to
// a raw (not-yet-hydrated) issue doc, the same shape appendSignedHistory
// itself produces (minus a real signature -- these are never verified in
// tests). sortKey auto-advances past every existing entry ACROSS THE
// WHOLE ISSUE (every field), matching the old single-flat-array
// Math.max(...issue.history.map(h=>h.sortKey)) pattern this replaces, so
// relative ordering between fields stays correct. Pass `href` to produce
// a linked issue-type field's {title, href} value shape.
function pushFieldEntry(issue, colId, value, opts) {
  opts = opts || {};
  let maxSortKey = 0;
  for (const cId in (issue.fields || {})) {
    for (const hh of (issue.fields[cId].history || [])) { if ((hh.sortKey || 0) > maxSortKey) maxSortKey = hh.sortKey; }
  }
  if (!issue.fields) issue.fields = {};
  if (!issue.fields[colId]) issue.fields[colId] = { history: [] };
  const entry = {
    id: opts.id || ('test-' + colId + '-' + (maxSortKey + 1)),
    actor: opts.actor || 'test',
    value: opts.href ? { title: value, href: opts.href } : value,
    sortKey: opts.sortKey || (maxSortKey + 1),
    sig: null, pubKey: null
  };
  issue.fields[colId].history.push(entry);
  return entry;
}
function githubHref(owner, repo, num) { return 'https://github.com/' + owner + '/' + repo + '/issues/' + num; }
// Same convenience as pushFieldEntry, for a comment-stream field --
// carries `text` instead of `value` (format v2's own distinction between
// a field-value entry and a comment entry). Defaults colId to 'comments',
// the grandfathered built-in comment-stream field id every demo-fixture
// issue already has.
function pushCommentEntry(issue, text, opts) {
  opts = opts || {};
  const colId = opts.colId || 'comments';
  let maxSortKey = 0;
  for (const cId in (issue.fields || {})) {
    for (const hh of (issue.fields[cId].history || [])) { if ((hh.sortKey || 0) > maxSortKey) maxSortKey = hh.sortKey; }
  }
  if (!issue.fields) issue.fields = {};
  if (!issue.fields[colId]) issue.fields[colId] = { history: [] };
  const entry = {
    id: opts.id || ('test-c-' + (maxSortKey + 1)),
    actor: opts.actor || 'test',
    text,
    sortKey: opts.sortKey || (maxSortKey + 1),
    sig: null, pubKey: null
  };
  issue.fields[colId].history.push(entry);
  return entry;
}
// Total entry count across every field on an issue -- the generic
// replacement for the old flat issue.history.length, for a test that just
// wants to know "did something new get written" without caring which
// field(s).
function issueHistoryEntryCount(issue) {
  let n = 0;
  for (const colId in (issue.fields || {})) n += (issue.fields[colId].history || []).length;
  return n;
}

// Idempotent -- the pill itself is a plain toggle (click closes it if
// already open, same as the old dropdowns it replaced), so a call site
// that isn't sure whether the switcher is already open doesn't
// accidentally close it instead.
async function openTrackerSwitcher(page) {
  if (await page.locator('[data-testid=switcher-menu]').count()) return;
  await page.locator('[data-testid=btn-switcher]').click();
  await page.locator('[data-testid=switcher-menu]').first().waitFor();
}

// "New project" creates a project directly ("Untitled"/"Untitled N") in
// whichever scope the picker is currently previewing (defaults to the
// active project's own identity), with no naming step -- project
// import/receive lives in the header's own Receive button instead
// (tracker #143, dfb378b2), not in this picker at all.
// Assumes the switcher is already open (openTrackerSwitcher) and, if a
// specific identity's scope matters, already selected via a
// switcher-scope-row click -- "New project" is hidden entirely while
// previewing "Shared with you" (no identity to create it under).
async function addBlankProject(page) {
  await page.locator('[data-testid=btn-switcher-new-project]').click();
  await page.waitForTimeout(400);
}

// Renames whichever project is currently active, via the real
// project-panel rename flow a user would use -- for tests that need a
// specific, distinguishable name rather than the auto "Untitled" one.
async function renameActiveProject(page, name) {
  await page.locator('[data-testid=btn-notes]').click();
  await page.waitForTimeout(300);
  // Tracker ad1b503d: Name is a field in the panel's General section,
  // saved on Enter or blur.
  await page.locator('[data-testid=project-panel-nav-item][data-section-id="general"]').click();
  await page.waitForTimeout(150);
  await page.locator('[data-testid=project-name-input]').fill(name);
  await page.locator('[data-testid=project-name-input]').press('Enter');
  await page.waitForTimeout(200);
  await page.locator('[data-testid=notes-close-btn]').click();
  await page.waitForTimeout(200);
}

async function createNamedBlankProject(page, name) {
  await addBlankProject(page);
  await renameActiveProject(page, name);
}

function milestoneRow(page, name) {
  return page.locator('[data-testid=switcher-project-row]').filter({ hasText: name });
}

// .last() matters only when column freezing (tracker #97 round 5) is
// active: frozen columns are then duplicate-rendered into a second,
// non-scrolling overlay pane that comes after the real table in DOM
// order, so a bare match would be ambiguous (strict-mode violation) and
// an unqualified .first() would resolve to the real pane's copy, which
// can be visually covered by the overlay and fail actionability checks.
// .last() reliably picks whichever copy is actually on-screen and
// interactive -- the overlay's when it exists, the only copy otherwise --
// with no behavior change for the overwhelming majority of tests that
// never freeze anything (there's only ever one match then).
function row(page, num) {
  return page.locator(`[data-testid=row][data-row-num="${num}"]`).last();
}

function titleCell(page, num) {
  return row(page, num).locator('[data-testid=title-cell]');
}

function fieldCell(page, num, colId) {
  return row(page, num).locator(`[data-testid=field-cell][data-col="${colId}"]`);
}

function colHeader(page, colId) {
  return page.locator(`[data-testid=col-header][data-col="${colId}"]`).last();
}

function slideoverField(page, colId) {
  return page.locator(`[data-testid=slideover] [data-testid=slideover-field][data-col="${colId}"]`);
}

// GitHub-Projects-style two-click cells: a first click just selects a
// cell, a second click on the SAME cell commits to editing (or opens the
// select/multiselect popover). Every cell-editing helper below performs
// both clicks so callers don't have to think about the gate.
async function clickTitleToEdit(page, num) {
  // Clicking the title's own resolved text/pill opens the slide-over
  // instead of editing (see clickTitleToPeek) -- to reach genuine edit
  // mode (revealing the raw URL/text), click elsewhere in the title cell,
  // twice. dispatchEvent targets the cell's own wrapping div directly
  // rather than guessing at real "empty" pixel coordinates within it (the
  // resolved text span is width:100% and usually fills the cell).
  const cell = titleCell(page, num);
  await cell.dispatchEvent('click');
  await page.waitForTimeout(120);
  await cell.dispatchEvent('click');
}

// Single click on the title's own resolved text/pill: opens the
// slide-over peek panel (GitHub Projects-style), bypassing the two-click
// gate entirely.
async function clickTitleToPeek(page, num) {
  await titleCell(page, num).locator('span').first().click();
}

async function clickFieldToEdit(page, num, colId) {
  const cell = fieldCell(page, num, colId);
  await cell.click();
  await page.waitForTimeout(120);
  await cell.click();
}

async function openSlideover(page, num) {
  await clickTitleToPeek(page, num);
  await page.locator('[data-testid=slideover]').waitFor();
  // ...and until its 0.28s slide-in transition has finished, so callers
  // measuring positions inside it aren't reading a panel mid-slide.
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid=slideover]');
    return el && el.getAnimations().every(a => a.playState !== 'running');
  });
  return page.locator('[data-testid=slideover]');
}

// Refreshing a single row is now: check its box, Refresh in the bulk bar
// (replacing the old per-row hover button) -- then clear the selection so
// callers see the same "nothing selected" state afterward they used to.
async function refreshRow(page, num) {
  await row(page, num).locator('[data-testid=row-select-checkbox]').click();
  await page.locator('[data-testid=bulk-refresh-btn]').click();
  await page.locator('[data-testid=bulk-clear-btn]').click();
}

async function closeSlideover(page) {
  await page.keyboard.press('Escape');
  await page.mouse.click(700, 700);
  // Wait until it has really gone: closing unmounts the panel after its
  // 280ms slide-out and steps the URL back with an async history.back().
  // Opening another issue before that back() lands lets it undo the new
  // open (tracker 651e4085), so callers that reopen straight away must
  // not race it.
  await page.locator('[data-testid=slideover]').waitFor({ state: 'detached' });
  await page.waitForFunction(() => !location.hash.includes('/issue/'));
}

// GitHub's unauthenticated REST API allows 60 requests/hour per IP — trivial
// to exhaust across a whole test suite run (confirmed the hard way: this
// exact suite hit a real 403 rate-limit mid-development). Tests should be
// deterministic and independent of that external, time-varying quota, so
// mock the endpoint instead of hitting it live. Fixture values below are
// real responses captured earlier this session, kept verbatim so existing
// assertions ("Edited README via GitHub" etc.) still match.
const GITHUB_FIXTURES = {
  'octocat/Hello-World/issues/1': { title: 'Edited README via GitHub', state: 'closed', pull_request: {}, labels: [] },
  'octocat/Hello-World/issues/2': { title: 'README file modified ', state: 'closed', pull_request: {}, labels: [] },
  'octocat/Hello-World/issues/3': { title: 'Test issue for the tracker suite', state: 'open', labels: [{ name: 'bug' }] },
  'octocat/an-extremely-long-repository-name-for-testing-glyphs/issues/1': { title: 'Long one', state: 'open', labels: [] },
};

// GitHub built-in linking now routes through the Tauri IPC
// connected_source_fetch passthrough, not a direct browser fetch (see
// fetchGithubData, BUILTIN_INTEGRATIONS) -- a plain page.route no longer
// intercepts it. Serves the SAME GITHUB_FIXTURES table over that IPC
// path (in addition to the page.route below, kept as a harmless no-op
// safety net) so every one of this suite's many existing callers keeps
// working without each needing its own Tauri stub. Only sets up a
// window.__TAURI__.core.invoke if nothing else already has (checked at
// call time inside the init script, not here) -- a test that ALSO calls
// stubTauriConnectorRuntime/seedBuiltinConfig afterward still wins,
// since addInitScripts apply in registration order and a later one is
// free to replace window.__TAURI__.core wholesale.
async function mockGithubApi(page) {
  await page.route('https://api.github.com/repos/**', async (route) => {
    const url = new URL(route.request().url());
    const key = url.pathname.replace(/^\/repos\//, '');
    const fixture = GITHUB_FIXTURES[key];
    if (fixture) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixture) });
    } else {
      // seed data references fictional repos (acme/app, owner/app) for
      // demonstrating a resolved-but-not-really-fetchable link — a real 404
      // for anything not in the fixture table above keeps that meaningful.
      await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: 'Not Found' }) });
    }
  });
  await stubDesktopRuntime(page, GITHUB_FIXTURES);
}

// For a test whose describe already navigated in beforeEach: switch the
// page to the desktop build and reload.
async function reloadAsDesktop(page) {
  await stubDesktopRuntime(page);
  await page.reload({ waitUntil: 'networkidle' });
  await waitForBootSplashGone(page);
  await page.waitForTimeout(300);
}

// Runs the app as the desktop (Tauri) build: the same window.__TAURI__
// stub mockGithubApi installs (fake keychain, media store, IPC fetch),
// without mockGithubApi's api.github.com/repos routes. GitHub project
// sync is desktop-only (githubSyncAvailable), so any test exercising it
// needs this before navigating.
async function stubDesktopRuntime(page, fixtures = {}) {
  await page.addInitScript((fixtures) => {
    window.__invokeCalls = window.__invokeCalls || [];
    window.__TAURI__ = window.__TAURI__ || {};
    // The app treats a present __TAURI__.core as "running in Tauri", and
    // componentDidMount then reaches for event.listen (mcpInitBridge) --
    // without it, mcpInitBridge threw inside componentDidMount and
    // silently skipped everything registered after it (the outside-click
    // handler, global shortcuts, ...) in every test using this helper.
    // Same listener registry shape as stubMcpTauri, so either helper's
    // stub works whichever one installs first. Deliberately NOT stubbing
    // __TAURI__.window: its mere presence flips isTauriWindowedRuntime,
    // which swaps in the desktop window chrome (and hides the footer)
    // for every test using this helper.
    window.__TAURI__.event = window.__TAURI__.event || {
      listen: (name, cb) => {
        window.__mcpEventListeners = window.__mcpEventListeners || {};
        (window.__mcpEventListeners[name] = window.__mcpEventListeners[name] || []).push(cb);
        return Promise.resolve(() => {});
      }
    };
    window.__TAURI__.core = window.__TAURI__.core || {
      invoke: (cmd, args) => {
        window.__invokeCalls.push({ cmd, args });
        if (cmd === 'connected_source_get_credential') return Promise.resolve('');
        if (cmd === 'connected_source_set_credential' || cmd === 'connected_source_delete_credential') return Promise.resolve(null);
        // Fake OS keychain for identity-level credentials (tracker
        // 46100efc) -- a real keychain survives a page reload, so this
        // persists into its OWN localStorage key (never read by any
        // production code path -- distinct from the real
        // IDENTITIES_KEY/SECRETS_KEY blobs a "never leaks to disk" test
        // checks) rather than an in-memory object, which addInitScript
        // would otherwise reset on every navigation.
        if (cmd === 'identity_credential_set' || cmd === 'identity_credential_get' || cmd === 'identity_credential_delete') {
          const KEY = '__test_fake_keychain__';
          const store = JSON.parse(localStorage.getItem(KEY) || '{}');
          const entryKey = args.identityId + ':' + args.field;
          if (cmd === 'identity_credential_set') { store[entryKey] = args.value; localStorage.setItem(KEY, JSON.stringify(store)); return Promise.resolve(null); }
          if (cmd === 'identity_credential_delete') { delete store[entryKey]; localStorage.setItem(KEY, JSON.stringify(store)); return Promise.resolve(null); }
          return Promise.resolve(entryKey in store ? store[entryKey] : null);
        }
        // Fake local media store (tracker e16588b6) -- same persists-
        // across-reload shape as the fake keychain above, its own
        // localStorage key, bytes kept base64-encoded since
        // localStorage only ever holds strings. media_store_read's real
        // Rust return is a plain JSON number array (confirmed: Vec<u8>
        // serializes that way, not as a typed array), so this stub
        // matches that shape rather than handing back a Uint8Array --
        // mediaStoreRead's own JS wrapper is what normalizes it.
        if (cmd === 'media_store_write' || cmd === 'media_store_read' || cmd === 'media_store_exists' || cmd === 'media_store_reveal_path' || cmd === 'media_store_list' || cmd === 'media_store_materialize_friendly') {
          const KEY = '__test_fake_media_store__';
          const toB64 = bytes => btoa(String.fromCharCode.apply(null, new Uint8Array(bytes)));
          const fromB64 = b64 => Array.from(atob(b64), c => c.charCodeAt(0));
          const store = JSON.parse(localStorage.getItem(KEY) || '{}');
          if (cmd === 'media_store_write') {
            if (!(args.hash in store)) { store[args.hash] = toB64(args.bytes); localStorage.setItem(KEY, JSON.stringify(store)); }
            return Promise.resolve(null);
          }
          if (cmd === 'media_store_read') return Promise.resolve(args.hash in store ? fromB64(store[args.hash]) : null);
          if (cmd === 'media_store_exists') return Promise.resolve(args.hash in store);
          if (cmd === 'media_store_reveal_path') return Promise.resolve(args.hash in store ? ('/fake/media/store/' + args.hash) : null);
          if (cmd === 'media_store_materialize_friendly') {
            if (!(args.hash in store)) return Promise.reject(new Error('no stored bytes for this hash'));
            return Promise.resolve('/fake/media/store/attachments/' + args.projectId + '/' + args.issueId + '/' + args.hash + '/' + args.filename);
          }
          return Promise.resolve(Object.keys(store).map(hash => ({ hash, size: fromB64(store[hash]).length })));
        }
        // read_external_file's fake: a native OS drag-drop (tracker
        // e16588b6 follow-up) hands over bare absolute paths, not File
        // objects -- window.__fakeExternalFiles (plain path -> byte
        // array, populated directly by a test) stands in for the real
        // filesystem a Tauri build would actually read from.
        if (cmd === 'read_external_file') {
          const bytes = window.__fakeExternalFiles && window.__fakeExternalFiles[args.path];
          return bytes ? Promise.resolve(bytes) : Promise.reject(new Error('no such file: ' + args.path));
        }
        if (cmd === 'connected_source_fetch') {
          const m = args.url.match(/\/repos\/([^/]+\/[^/]+\/issues\/\d+)$/);
          const fixture = m && fixtures[m[1]];
          if (fixture) return Promise.resolve({ status: 200, headers: {}, body: JSON.stringify(fixture) });
          return Promise.resolve({ status: 404, headers: {}, body: JSON.stringify({ message: 'Not Found' }) });
        }
        // The app's own document-level click handler (componentDidMount's
        // _onExternalLinkClick) checks window.__TAURI__.core's mere
        // existence to decide every target="_blank" link should route
        // through this plugin instead of the browser's native new-tab
        // behavior -- true in the real desktop app, but also now true for
        // any test that stubs window.__TAURI__.core for connector-IPC
        // purposes (same global, different reason). Actually open the
        // link here so a test clicking a GitHub/Jira/Salesforce browse
        // link still sees a real new page/tab, same as outside Tauri.
        if (cmd === 'plugin:opener|open_url') { window.open(args.url, '_blank'); return Promise.resolve(null); }
        return Promise.resolve(null);
      }
    };
    // revealMediaInFolder/openMediaFile call window.__TAURI__.opener
    // directly (the JS global API, not core.invoke) -- stubbed here so
    // a test can assert which one actually ran, and with what path.
    window.__openerCalls = window.__openerCalls || [];
    window.__TAURI__.opener = window.__TAURI__.opener || {
      revealItemInDir: path => { window.__openerCalls.push({ fn: 'revealItemInDir', path }); return Promise.resolve(null); },
      openPath: path => { window.__openerCalls.push({ fn: 'openPath', path }); return Promise.resolve(null); }
    };
    // setupNativeDragDrop's real target -- stashes the registered
    // handler on window.__dragDropHandler so a test can simulate a
    // native tauri://drag-drop 'drop' payload directly (position in
    // PHYSICAL pixels, same contract the real event carries) instead of
    // needing a real OS-level drag gesture, which Playwright can't do.
    window.__fakeExternalFiles = window.__fakeExternalFiles || {};
    window.__TAURI__.webview = window.__TAURI__.webview || {
      getCurrentWebview: () => ({
        onDragDropEvent: handler => { window.__dragDropHandler = handler; return Promise.resolve(() => {}); }
      })
    };
  }, fixtures);
}

// AI Access (design handoff ai_access.zip): a from-scratch window.__TAURI__
// stub (not layered on mockGithubApi's, which this feature doesn't need)
// covering every ai_access_* command plus a real in-page event bus
// standing in for Tauri's event.listen/window.emit -- the Rust side's own
// correlation/routing logic has no JS equivalent to test here, only that
// the frontend's own handler/UI behave correctly given a call. Call
// window.__fireAiAccessCall({projectId, scopes, tool, args}) from a test
// to simulate an incoming MCP tool call arriving via the real IPC path;
// read window.__lastAiAccessToolResult for what the handler replied.
// wigwag-mcp-spec.md: stubs enough of window.__TAURI__ for the webview's
// own mcp_socket.js-facing bridge (mcpInitBridge/mcpSyncEnabled/
// fetchAiSidecarPath) to run without throwing, same "fake just the IPC
// surface, exercise the app's own real handler logic" approach
// stubAiAccessTauri (the old per-project HTTP design's own version of
// this helper) used. window.__fireMcpRequest(payload) simulates an
// incoming {kind:'hello'|'call', clientId, tool?, arguments?} exactly as
// the Rust socket relay would deliver one; window.__lastMcpResult holds
// whatever the app replied with via mcp_respond, for assertions.
async function stubMcpTauri(page, { sidecarPath } = {}) {
  await page.addInitScript((sidecarPath) => {
    window.__mcpEventListeners = {};
    window.__mcpEnabled = false;
    window.__TAURI__ = window.__TAURI__ || {};
    window.__TAURI__.core = window.__TAURI__.core || {
      invoke: (cmd, args) => {
        if (cmd === 'mcp_set_enabled') { window.__mcpEnabled = args.enabled; return Promise.resolve(null); }
        if (cmd === 'mcp_note_active_project') return Promise.resolve(null);
        if (cmd === 'mcp_sidecar_path') return Promise.resolve(sidecarPath || '/Applications/Wigwag.app/Contents/MacOS/wigwag-mcp');
        if (cmd === 'mcp_respond') { window.__lastMcpResult = args; return Promise.resolve(null); }
        return Promise.resolve(null);
      }
    };
    window.__TAURI__.event = window.__TAURI__.event || {
      listen: (name, cb) => {
        window.__mcpEventListeners[name] = window.__mcpEventListeners[name] || [];
        window.__mcpEventListeners[name].push(cb);
        return Promise.resolve(() => {});
      }
    };
    window.__TAURI__.window = window.__TAURI__.window || { getCurrentWindow: () => ({ label: 'main' }) };
    window.__fireMcpRequest = (payload) => {
      (window.__mcpEventListeners['mcp:request'] || []).forEach(cb => cb({ payload }));
    };
  }, sidecarPath);
}

// GitHub/Jira/Salesforce built-in linking is now a real, hardcoded
// integration (bridges/*.js ported in-process -- see fetchJiraData/
// fetchSalesforceData/fetchGithubData, ensureBuiltinConnectors/
// BUILTIN_INTEGRATIONS), not a macro -- this replaces the old
// mockJiraProxy/mockSalesforceProxy/setJiraProxySecret helpers (and an
// earlier, short-lived macro-based version of this same helper). Stubs
// window.__TAURI__.core.invoke so a built-in's real fetch resolves
// against a canned RAW response body instead of a real network call.
// responsesByUrlSubstring maps a URL substring (an id, a path segment)
// to the EXACT raw string body connectorFetchShim's own `.text()` would
// see -- callers JSON.stringify their own JSON fixtures explicitly (Jira/
// GitHub) since Salesforce's SOAP login leg needs a raw XML string
// instead, and this helper has no way to know which shape a given URL
// expects. failUrlSubstrings simulates an unreachable/erroring system for
// matching urls. delayMsByUrlSubstring delays a matching URL's resolution
// (modeling a slow fetch -- withRetry's own timeout, window.__wigwagRefreshTimeoutMs,
// still applies on top). hangUrlSubstrings never resolves at all (modeling
// a request that gets cut off entirely -- withTimeout is what actually
// ends it, not this). Must be called BEFORE navigation (addInitScript) so
// isTauriConnectorRuntime() and any dispatch during boot already see it.
async function stubTauriConnectorRuntime(page, { responsesByUrlSubstring = {}, credential = '', failUrlSubstrings = [], delayMsByUrlSubstring = {}, hangUrlSubstrings = [] } = {}) {
  await page.addInitScript(({ responsesByUrlSubstring, credential, failUrlSubstrings, delayMsByUrlSubstring, hangUrlSubstrings }) => {
    window.__invokeCalls = window.__invokeCalls || [];
    window.__TAURI__ = window.__TAURI__ || {};
    window.__TAURI__.core = {
      invoke: (cmd, args) => {
        window.__invokeCalls.push({ cmd, args });
        if (cmd === 'connected_source_get_credential') return Promise.resolve(credential);
        if (cmd === 'connected_source_set_credential' || cmd === 'connected_source_delete_credential') return Promise.resolve(null);
        if (cmd === 'connected_source_fetch') {
          const url = args.url;
          if (hangUrlSubstrings.some(s => url.includes(s))) return new Promise(() => {});
          if (failUrlSubstrings.some(s => url.includes(s))) return Promise.reject(new Error('network down'));
          const match = Object.keys(responsesByUrlSubstring).find(k => url.includes(k));
          const resp = match ? { status: 200, headers: {}, body: responsesByUrlSubstring[match] } : { status: 404, headers: {}, body: JSON.stringify({ error: 'not found' }) };
          const delayKey = Object.keys(delayMsByUrlSubstring).find(k => url.includes(k));
          if (delayKey) return new Promise(r => setTimeout(() => r(resp), delayMsByUrlSubstring[delayKey]));
          return Promise.resolve(resp);
        }
        // See mockGithubApi's own comment on this same command -- the
        // app's document-level click handler routes every target="_blank"
        // click through here whenever window.__TAURI__.core merely
        // exists, which this stub now makes true outside Tauri too.
        if (cmd === 'plugin:opener|open_url') { window.open(args.url, '_blank'); return Promise.resolve(null); }
        return Promise.resolve(null);
      }
    };
  }, { responsesByUrlSubstring, credential, failUrlSubstrings, delayMsByUrlSubstring, hangUrlSubstrings });
}

// Counts connected_source_fetch invoke calls matching a URL substring --
// for tests asserting a fetch DID or DID NOT happen (e.g. a row-refresh
// actually re-fetching).
async function connectorFetchCallCount(page, urlSubstring) {
  const calls = await page.evaluate(() => window.__invokeCalls || []);
  return calls.filter(c => c.cmd === 'connected_source_fetch' && c.args.url.includes(urlSubstring)).length;
}

// Same invoke stub as stubTauriConnectorRuntime, but applied live via
// page.evaluate instead of addInitScript -- for a test that needs to
// change the mocked behavior (e.g. start failing) partway through,
// AFTER the page has already booted once and addInitScript's one-time,
// next-navigation-only registration is no help.
async function overrideConnectorFetchResponses(page, { responsesByUrlSubstring = {}, credential = '', failUrlSubstrings = [] } = {}) {
  await page.evaluate(({ responsesByUrlSubstring, credential, failUrlSubstrings }) => {
    window.__invokeCalls = window.__invokeCalls || [];
    window.__TAURI__ = window.__TAURI__ || {};
    window.__TAURI__.core = {
      invoke: (cmd, args) => {
        window.__invokeCalls.push({ cmd, args });
        if (cmd === 'connected_source_get_credential') return Promise.resolve(credential);
        if (cmd === 'connected_source_set_credential' || cmd === 'connected_source_delete_credential') return Promise.resolve(null);
        if (cmd === 'connected_source_fetch') {
          const url = args.url;
          if (failUrlSubstrings.some(s => url.includes(s))) return Promise.reject(new Error('network down'));
          const match = Object.keys(responsesByUrlSubstring).find(k => url.includes(k));
          if (match) return Promise.resolve({ status: 200, headers: {}, body: responsesByUrlSubstring[match] });
          return Promise.resolve({ status: 404, headers: {}, body: JSON.stringify({ error: 'not found' }) });
        }
        // See mockGithubApi's own comment on this same command -- the
        // app's document-level click handler routes every target="_blank"
        // click through here whenever window.__TAURI__.core merely
        // exists, which this stub now makes true outside Tauri too.
        if (cmd === 'plugin:opener|open_url') { window.open(args.url, '_blank'); return Promise.resolve(null); }
        return Promise.resolve(null);
      }
    };
  }, { responsesByUrlSubstring, credential, failUrlSubstrings });
}

// Pre-seeds a built-in's own real config (rootUrl/username/
// credentialConfigured) directly into connectedSources -- same
// established "seed via localStorage directly" convention
// connected-sources.spec.js's own seedConnector uses for custom
// connectors, so a test doesn't need to click through the Settings UI
// just to configure a built-in before exercising dispatch. Must be
// called BEFORE navigation (addInitScript) -- migrateBuiltinConnectors'
// own idempotent migration leaves an already-present entry's config
// alone, so whatever's seeded here survives boot unchanged. Also the
// one place `kind` (the field every dispatch site now reads instead of
// slicing the id, see /home/dev/.claude/plans/encapsulated-waddling-
// gizmo.md) gets set for a hand-seeded row -- a real add/edit through
// the app always sets it too, this is only for tests bypassing that UI.
async function seedBuiltinConfig(page, kind, { rootUrl = '', username = '', credentialConfigured = false } = {}) {
  await page.addInitScript(({ kind, rootUrl, username, credentialConfigured }) => {
    const id = '__builtin_' + kind;
    const names = { github: 'GitHub', jira: 'Jira', salesforce: 'Salesforce' };
    const raw = localStorage.getItem('git_native_tracker_connected_sources_v1');
    const parsed = raw ? JSON.parse(raw) : { connectors: [] };
    const idx = parsed.connectors.findIndex(c => c.id === id);
    const record = { id, key: kind, kind, name: names[kind], builtin: true, rootUrl, username, credentialConfigured };
    if (idx === -1) parsed.connectors.push(record); else parsed.connectors[idx] = { ...parsed.connectors[idx], ...record };
    localStorage.setItem('git_native_tracker_connected_sources_v1', JSON.stringify(parsed));
  }, { kind, rootUrl, username, credentialConfigured });
}

// The 3 built-ins no longer auto-seed on a fresh boot (migrateBuiltinConnectors
// only ever migrates what's already there) -- any test whose whole point
// predates that change and just wants "all 3 rows exist, unconfigured,
// same as the old always-seeded default" calls this once instead of 3
// separate seedBuiltinConfig calls.
async function seedAllBuiltinConnectors(page) {
  for (const kind of ['github', 'jira', 'salesforce']) await seedBuiltinConfig(page, kind, {});
}

// Settings lives behind a per-identity cog in the switcher's own left
// column now (one per real identity row, none on "Shared with you") --
// this helper hides that path so every existing call site (there are
// many) keeps working unchanged. Clicks whichever cog is already
// rendered full-strength (the previewed/selected identity, which the
// switcher defaults to matching the active project's own identity), so
// this opens Settings for the identity a caller would naturally expect
// without needing to know its name. Opening always resets to the
// Identity section (see openSettingsSection below for the other three).
async function openSettings(page) {
  await openTrackerSwitcher(page);
  const activeId = await page.evaluate(() => {
    const raw = localStorage.getItem('git_native_tracker_identities_v1');
    return raw ? JSON.parse(raw).activeIdentityId : null;
  });
  const row = activeId
    ? page.locator(`[data-testid=switcher-scope-row][data-scope-id="${activeId}"]`)
    : page.locator('[data-testid=switcher-scope-row]').first();
  await row.locator('[data-testid=switcher-scope-settings-btn]').click();
  await page.waitForTimeout(150);
}

// Settings is a two-pane modal split into Identity/github/integrations
// sections -- most fields only exist in the DOM once their own section is
// selected. Opens Settings (always landing on Identity first) then, if a
// different section is requested, clicks over to it.
async function openSettingsSection(page, sectionId) {
  await openSettings(page);
  if (sectionId && sectionId !== 'identity') {
    await page.locator('[data-testid=settings-nav-item][data-section-id=' + sectionId + ']').click();
    await page.waitForTimeout(120);
  }
}

async function setGithubToken(page, token) {
  await openSettingsSection(page, 'remoteDataStores');
  await page.locator('[data-testid=settings-github-token]').fill(token);
  // Tracker 033296ea: the token field no longer saves on type -- an
  // explicit Save click is required to actually commit it.
  await page.locator('[data-testid=settings-github-token-save]').click();
  await page.waitForTimeout(150);
  await page.mouse.click(10, 10); // outside Settings -- its full-screen backdrop closes it from anywhere
  await page.waitForTimeout(150);
}

async function openProjectPanel(page) {
  await page.locator('[data-testid=btn-notes]').click();
  await page.locator('[data-testid=notes-panel]').waitFor();
}
async function closeProjectPanel(page) {
  await page.locator('[data-testid=notes-close-btn]').click();
  await page.locator('[data-testid=notes-panel]').waitFor({ state: 'detached' });
}

// The project panel is itself split into sections (Notes / Sync & Export /
// Danger Zone), mirroring Settings' own left-nav -- assumes the panel is
// already open (openProjectPanel). Always lands back on 'notes' the next
// time the panel opens (see toggleProjectNotes), so callers needing a
// different section must select it explicitly every time.
async function selectProjectPanelSection(page, id) {
  await page.locator(`[data-testid=project-panel-nav-item][data-section-id="${id}"]`).click();
  await page.waitForTimeout(200);
}

// Configures the tracker's own repo-sync -- repo/path/branch/token
// override live in the active PROJECT's own panel (Where it lives section,
// per-project since a different project may sync to a different repo);
// the identity-level default token (used by any project that doesn't set
// its own override) still lives in Settings > GitHub access.
async function setGithubRepoSync(page, { repo, path, branch, token, tokenOverride } = {}) {
  if (token !== undefined) {
    await openSettingsSection(page, 'remoteDataStores');
    await page.locator('[data-testid=settings-github-token]').fill(token);
    await page.locator('[data-testid=settings-github-token-save]').click();
    await page.waitForTimeout(150);
    await page.mouse.click(10, 10); // outside Settings -- its full-screen backdrop closes it from anywhere
    await page.waitForTimeout(150);
  }
  if (repo !== undefined || path !== undefined || branch !== undefined || tokenOverride !== undefined) {
    // "Where this project lives" (tracker c7957f47): a project connects
    // through the Connect dialog, and changing its remote is a disconnect
    // followed by a connect (3b5a72da) -- anything not given here keeps
    // its current value.
    await openProjectPanel(page);
    await selectProjectPanelSection(page, 'where');
    const current = await page.locator('[data-testid=where-section]').evaluate(el => {
      const cells = [...el.querySelectorAll('[data-testid=where-row-value]')];
      const out = {};
      for (const c of cells) out[(c.previousElementSibling && c.previousElementSibling.textContent || '').trim()] = c.textContent.trim();
      return out;
    });
    if (await page.locator('[data-testid=where-disconnect-btn]').count()) {
      await page.locator('[data-testid=where-disconnect-btn]').click();
      await page.locator('[data-testid=where-disconnect-confirm-btn]').click();
    }
    await page.locator('[data-testid=where-connect-github-btn]').click();
    const want = {
      repo: repo !== undefined ? repo : (current.Repo || ''),
      path: path !== undefined ? path : (current.File || ''),
      branch: branch !== undefined ? branch : (current.Branch || ''),
      tokenOverride: tokenOverride !== undefined ? tokenOverride : ''
    };
    if (want.path) await page.locator('[data-testid=settings-github-repo-path]').fill(want.path);
    if (want.branch) await page.locator('[data-testid=settings-github-repo-branch]').fill(want.branch);
    if (want.tokenOverride) await page.locator('[data-testid=settings-github-token-override]').fill(want.tokenOverride);
    await page.locator('[data-testid=settings-github-repo]').fill(want.repo);
    if (want.repo) await page.locator('[data-testid=github-connect-btn]').click();
    else await page.locator('[data-testid=github-connect-cancel-btn]').click();
    await page.waitForTimeout(150);
    await closeProjectPanel(page);
  }
}

// Mocks the Git-backed sync endpoints the repo-sync feature itself talks
// to for one repo/path -- separate from mockGithubApi above, which fakes
// the unrelated per-field issue-link endpoints.
//
// Rewritten (tracker f6b39bf0, live-reported): the old implementation
// mocked only a single GET/PUT to the Contents API's own contents/{path}
// endpoint, matching pullGithubFile/pushGithubFile's OLD implementation --
// but GitHub's Contents API caps inline base64 content at 1MB, silently
// (200, content:"", encoding:"none", no error) past that size, which the
// old code read as "this file is empty". The fix moves reads onto
// Accept: raw (still contents/{path}, just a different Accept header, no
// size cap) and writes onto the Git Data API's own multi-step blob ->
// tree -> commit -> ref sequence (also uncapped). This mock now covers
// all of that, while keeping the exact same test-facing state shape
// (getResponses/pushes/pushCount/pushStatusOverride/lastAuthHeader/
// getCount) so every existing call site needs no changes beyond the shape
// of what a single push's own content actually looks like now (see
// state.pushes below).
function mockGithubContentsApi(page, repo, path = 'tracker.jsonl') {
  const state = { getCount: 0, pushCount: 0, pushes: [], getResponses: [], pushStatusOverride: null, lastAuthHeader: null };
  let commitSha = 'initial-commit-sha';
  let treeSha = 'initial-tree-sha';
  const repoEscaped = repo.replace(/\//g, '\\/');
  const track = (route) => { state.lastAuthHeader = route.request().headers()['authorization'] || null; };

  const currentGetResponse = () => state.getResponses[Math.min(state.getCount, state.getResponses.length - 1)];

  // pushGithubFile's own conflict check re-requests this same contents
  // endpoint with a resolved branch's `?ref=` query string attached (real
  // GitHub behavior, needed to check the right branch) -- a bare-string
  // route pattern doesn't match that suffix at all, so an unmatched
  // request silently escapes to the real, unmocked github.com and comes
  // back with a genuine 401 (fake token), which the app retries in a
  // tight loop with no backoff, hanging any networkidle wait forever.
  // Confirmed live via an ad-hoc reproduction script before this fix.
  page.route(new RegExp('^https://api\\.github\\.com/repos/' + repoEscaped + '/contents/' + path.replace(/\./g, '\\.') + '(\\?.*)?$'), async (route) => {
    track(route);
    if (route.request().method() !== 'GET') { await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }); return; }
    // Two genuinely different callers hit this same URL+method, exactly
    // like real GitHub: pullGithubFile's own real pull (Accept: raw, no
    // size cap, advances the getResponses script) and both
    // pushGithubFile's conflict check and the standalone "Connect a
    // remote" one-off fetch (Accept: json) -- real GitHub returns the
    // same {sha, content, encoding} shape for those either way, so this
    // mock does too; a conflict check only ever reads .sha off it.
    const wantsRaw = (route.request().headers()['accept'] || '').includes('raw');
    const resp = currentGetResponse();
    if (wantsRaw) state.getCount++;
    if (!resp || resp.status === 404) {
      await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: 'Not Found' }) });
      return;
    }
    // Real GitHub ETags are quoted strings, deterministic per blob --
    // derived from the same sha the app already tracks, so a test can
    // drive a real conditional-GET 304 just by repeating a getResponses
    // entry with the same sha and checking the incoming If-None-Match.
    // Access-Control-Expose-Headers is required for this to actually
    // work, not just be present on the wire -- fetch() can't read an
    // arbitrary response header cross-origin without it, a real CORS
    // restriction the app's own code has to work within too (confirmed
    // this is the real GitHub API's own behavior, not just this mock's).
    const etag = '"' + resp.sha + '"';
    if (!wantsRaw) {
      // Real GitHub omits inline content entirely (content:'',
      // encoding:'none') for a file over its ~1MB Contents API cap --
      // resp.omitInlineContent simulates exactly that, for a test that
      // needs to confirm a caller actually uses the uncapped raw-accept
      // path (pullGithubFile) rather than this JSON+base64 one, which
      // silently "succeeds" with empty text past that size in real life.
      const body = resp.omitInlineContent
        ? { sha: resp.sha, content: '', encoding: 'none' }
        : { sha: resp.sha, content: Buffer.from(resp.text, 'utf8').toString('base64'), encoding: 'base64' };
      await route.fulfill({ status: 200, contentType: 'application/json', headers: { etag, 'access-control-expose-headers': 'ETag' }, body: JSON.stringify(body) });
      return;
    }
    const ifNoneMatch = route.request().headers()['if-none-match'];
    if (ifNoneMatch && ifNoneMatch === etag) {
      await route.fulfill({ status: 304, headers: { etag, 'access-control-expose-headers': 'ETag' } });
    } else {
      await route.fulfill({ status: 200, contentType: 'text/plain', headers: { etag, 'access-control-expose-headers': 'ETag' }, body: resp.text });
    }
  });

  page.route(`https://api.github.com/repos/${repo}`, async (route) => {
    // The exact same bare repo:// URL is also what mockGithubRepoAccessApi
    // mocks, for a genuinely different caller (probeGithubRepoAccess's
    // access-level probe) -- a test using both (any "Connect a remote"
    // test) registers that route first, so ours (registered later) would
    // otherwise always win and silently break the probe. The two callers
    // ARE distinguishable on the wire: pushGithubFile's own default-branch
    // lookup always sends Content-Type: application/json (it reuses the
    // same header set as its POST/PATCH calls); probeGithubRepoAccess
    // never sends a Content-Type at all. Fall back to whatever route was
    // registered before this one for anything that isn't ours to answer.
    if (route.request().method() !== 'GET' || !route.request().headers()['content-type']) { await route.fallback(); return; }
    track(route);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ default_branch: 'main' }) });
  });

  page.route(new RegExp('^https://api\\.github\\.com/repos/' + repoEscaped + '/commits/'), async (route) => {
    track(route);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sha: commitSha, commit: { tree: { sha: treeSha } } }) });
  });

  page.route(`https://api.github.com/repos/${repo}/git/blobs`, async (route) => {
    track(route);
    const body = JSON.parse(route.request().postData());
    state.pushCount++;
    state.pushes.push(body.content); // real utf-8 text now, not a base64-wrapped PUT body -- see the call sites reading this
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ sha: 'blob-after-push-' + state.pushCount }) });
  });

  page.route(`https://api.github.com/repos/${repo}/git/trees`, async (route) => {
    track(route);
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ sha: 'tree-after-push-' + state.pushCount }) });
  });

  page.route(`https://api.github.com/repos/${repo}/git/commits`, async (route) => {
    track(route);
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ sha: 'commit-after-push-' + state.pushCount }) });
  });

  const finishRef = async (route) => {
    track(route);
    if (state.pushStatusOverride && state.pushCount === state.pushStatusOverride.onCall) {
      await route.fulfill({ status: state.pushStatusOverride.status, contentType: 'application/json', body: '{}' });
      return;
    }
    commitSha = 'commit-after-push-' + state.pushCount;
    treeSha = 'tree-after-push-' + state.pushCount;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sha: 'sha-after-push-' + state.pushCount }) });
  };
  page.route(new RegExp('^https://api\\.github\\.com/repos/' + repoEscaped + '/git/refs/heads/'), finishRef);
  page.route(`https://api.github.com/repos/${repo}/git/refs`, finishRef);

  return state;
}

// Mocks the Matrix Client-Server API endpoints the direct transport's (createDirectTransport)
// standalone transport hits (see wigwag-core.js's resolveMatrixRoomAlias/
// fetchMatrixRoomEntries/sendMatrixEntry/probeMatrixRoomAccess). One
// mocked room per call, matching mockGithubContentsApi's per-repo shape.
//
// `initialEntries` seeds what the FIRST /messages fetch (the startup pull,
// dir=b) returns; every subsequent /messages call (the periodic poll,
// dir=f) returns state.pendingEntries and then clears it -- a test drives
// "a new remote change arrives" by pushing onto state.pendingEntries and
// waiting for the next poll tick, the same "script future calls" idea
// mockGithubContentsApi's getResponses queue uses, just append-only here
// since Matrix's timeline has no equivalent of a single mutable sha.
// `roomName` seeds the best-effort room-name fetch; omit it to simulate a
// room with no name set (the host falls back to a placeholder). Set
// `accessDenied: true` to make every request 403, for testing the
// no-access path without needing a second mocked room. `projectCreationForbidden`
// simulates a non-moderator's power level being too low for the
// work.wigwag.project state write (tracker f6b39bf0) -- a real 403, same
// shape putMatrixEvent already treats as 'forbidden' for any other event
// type. `messagesReturnsProjectStateEvents` (default true) controls
// whether the /messages timeline mock includes work.wigwag.project
// occurrences alongside ordinary entries -- set to false to test that
// getMatrixRoomState's real current-state fetch (not timeline scanning)
// is what actually finds a project, independent of how much (or how
// little) of the timeline a given pull happens to reach. `rejectUploadTimes`
// (default 0) makes the media upload endpoint fail N times before
// succeeding (a real M_TOO_LARGE-shaped 413) -- for testing the
// graceful-skip-this-snapshot path; pass Infinity to simulate a snapshot
// that can never be written at all. `seedMediaBlobs` ([{mxc, bytes}])
// pre-populates the media store BEFORE the page ever connects, so a
// manifest event placed in `initialEntries` (simulating "this snapshot
// already existed before this test's own session") can actually resolve
// against a real, already-known mxc -- see tests/matrix-host.spec.js's
// own snapshotEvent() helper.
// `powerLevels` (content object, e.g. {users: {'@mod:x': 50}, users_default: 0,
// state_default: 50}), when set, seeds a real m.room.power_levels state
// event -- read via the same full /state fetch getProjectIndex already
// uses, so isModeratorForStateEvent has something real to evaluate
// against. Omit it to simulate a room with no power_levels event at all
// (fails closed -- nobody is a moderator). `layoutProposalForbidden`
// simulates a non-moderator's power level being too low for the
// work.wigwag.layout-proposal state write (tracker #169/4f07e72b), same
// shape as projectCreationForbidden above. `initialLayoutProposals`
// ({[projectId]: content}) pre-seeds an already-live proposal per project,
// discoverable via the same real current-state fetch as an already-live
// work.wigwag.project event. `roomCreator` (an MXID string) seeds a real
// m.room.create event with that `sender` -- live-reported (Tom,
// 2026-09-29): a real room's own creator had an EMPTY power_levels.users
// map, so isModeratorForStateEvent needs this to grant them access
// independently of power_levels content (see its own comment in
// wigwag-core.js). Defaults to a synthetic sender (not null/no event) --
// real Matrix always has exactly one m.room.create event, so
// getRoomCreator()'s own connect-time retry (tracker #169/4f07e72b,
// 2026-10-02) correctly treats an empty result as a failed read worth
// retrying; defaulting to "no event" here made every ordinary test (not
// just moderation ones) pay that retry's full multi-second cascade,
// confirmed live as a real regression. The synthetic default deliberately
// never matches any test's own connecting user id, so it grants no
// accidental creator-fallback moderator status -- pass `roomCreator: null`
// explicitly for a test that genuinely wants to simulate no creator found.
function mockMatrixClientApi(page, { homeserverUrl, roomId, initialEntries = [], roomName, accessDenied = false, whoamiFails = false, messagesPageSize = null, projectCreationForbidden = false, messagesReturnsProjectStateEvents = true, rejectUploadTimes = 0, seedMediaBlobs = [], powerLevels = null, layoutProposalForbidden = false, initialLayoutProposals = {}, roomCreator = '@__fixture_default_creator__:example.org', whoamiDeviceId = null } = {}) {
  const state = { sentEntries: [], messagesCallCount: 0, pendingEntries: [], timeline: initialEntries.slice() };
  const base = homeserverUrl.replace(/\/$/, '');
  const roomPath = base + '/_matrix/client/v3/rooms/' + encodeURIComponent(roomId);
  // Real Matrix /messages only ever returns one page per call -- this mock
  // used to hand back the WHOLE of initialEntries on the very first call
  // regardless of size, which meant no test here could ever have caught
  // the live-reported bug (Tom, tracker f6b39bf0) where pullInitial only
  // pulling one page missed an entire project's worth of older history.
  // messagesPageSize, when set, actually simulates paging: initialEntries
  // is served messagesPageSize-at-a-time across successive calls, an
  // empty chunk once exhausted, before falling through to pendingEntries
  // for anything added "live" afterward (unchanged from before).
  let remainingInitial = initialEntries.slice();

  page.route(roomPath + '/messages*', async (route) => {
    if (accessDenied) { await route.fulfill({ status: 403, contentType: 'application/json', body: '{}' }); return; }
    // probeMatrixRoomAccess's own limit=0 check must never advance the
    // "which fetch is this" counter below -- it's a separate, repeatable
    // read, not a step in the real pull/poll sequence.
    const isProbe = new URL(route.request().url()).searchParams.get('limit') === '0';
    if (isProbe) { await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ chunk: [] }) }); return; }
    state.messagesCallCount++;
    let chunk;
    if (messagesPageSize && remainingInitial.length > 0) {
      chunk = remainingInitial.splice(0, messagesPageSize);
    } else if (messagesPageSize) {
      // Initial pages fully exhausted -- behave like the plain (live-poll)
      // path from here on, same as the non-paginated branch below.
      chunk = state.pendingEntries.splice(0, state.pendingEntries.length);
    } else {
      // A room, not a queue: everything ever posted stays in its
      // timeline. A read with no `from` (a fresh session) gets all of it;
      // a read from a token gets what came after -- so a second session
      // on the same page sees what the first one wrote.
      state.timeline.push(...state.pendingEntries.splice(0, state.pendingEntries.length));
      const from = new URL(route.request().url()).searchParams.get('from');
      const at = from && /^pos-\d+$/.test(from) ? Number(from.slice(4)) : 0;
      chunk = state.timeline.slice(at);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ chunk, end: 'pos-' + state.timeline.length }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ chunk, end: 'cursor-' + state.messagesCallCount }) });
  });

  page.route(roomPath + '/state/m.room.name', async (route) => {
    if (accessDenied || roomName === undefined) { await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }); return; }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ name: roomName }) });
  });

  page.route(roomPath + '/send/work.wigwag.entry/*', async (route) => {
    const content = JSON.parse(route.request().postData());
    state.sentEntries.push(content);
    state.pendingEntries.push({ type: 'work.wigwag.entry', content }); // a room's own events are in its timeline too
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ event_id: '$evt' + state.sentEntries.length }) });
  });

  // Room snapshot (tracker f6b39bf0/#153, f1c7098f/#154): a media-blob
  // snapshot, not chunked events -- the manifest event gets recorded AND
  // fed back into pendingEntries (so a later connect() in the same test,
  // a "second session"/reconnect scenario, can actually discover and
  // resolve what got sent, the same way a real room would hand it back on
  // the next pull); the encrypted blob itself lives in a separate,
  // real-media-repo-shaped store, keyed by a generated mxc:// URI.
  state.sentSnapshotManifests = [];
  page.route(roomPath + '/send/work.wigwag.snapshot/*', async (route) => {
    const content = JSON.parse(route.request().postData());
    state.sentSnapshotManifests.push(content);
    state.pendingEntries.push({ type: 'work.wigwag.snapshot', content });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ event_id: '$snap' + state.sentSnapshotManifests.length }) });
  });
  // Media repo (tracker f6b39bf0's media-blob snapshot rework) -- upload
  // stays on the plain, still-current /_matrix/media/v3/upload; download
  // uses the newer authenticated /_matrix/client/v1/media/* endpoint
  // (MSC3916), matching core.uploadMatrixMedia/downloadMatrixMedia's own
  // endpoint choice exactly. `rejectUploadTimes` simulates a real 429
  // (M_LIMIT_EXCEEDED) N times before succeeding -- exercises
  // uploadMatrixMedia's shared fetchWithMatrixRetry429 mechanics, the
  // actual rate-limit scenario this whole rework fixes; pass a huge
  // number to simulate an upload that never succeeds at all.
  state.uploadedSnapshotBlobs = []; // [{mxc, bytes}], in upload order
  let uploadRejectRemaining = rejectUploadTimes;
  const mediaStore = new Map(); // mediaId -> Buffer
  for (const { mxc, bytes } of seedMediaBlobs) {
    mediaStore.set(mxc.split('/').pop(), Buffer.from(bytes));
  }
  page.route(base + '/_matrix/media/v3/upload*', async (route) => {
    if (uploadRejectRemaining > 0) { uploadRejectRemaining--; await route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ errcode: 'M_LIMIT_EXCEEDED', retry_after_ms: 5 }) }); return; }
    const bytes = route.request().postDataBuffer();
    const mediaId = 'media' + (state.uploadedSnapshotBlobs.length + 1);
    mediaStore.set(mediaId, bytes);
    const mxc = 'mxc://example.org/' + mediaId;
    state.uploadedSnapshotBlobs.push({ mxc, bytes });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content_uri: mxc }) });
  });
  state.mediaDownloads = []; // media ids, in request order
  page.route(base + '/_matrix/client/v1/media/download/example.org/*', async (route) => {
    const mediaId = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop());
    state.mediaDownloads.push(mediaId);
    const bytes = mediaStore.get(mediaId);
    if (!bytes) { await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }); return; }
    await route.fulfill({ status: 200, contentType: 'application/octet-stream', body: bytes });
  });

  // Project index (tracker f6b39bf0, live-reported rate-limit incident) --
  // a real Matrix STATE event: PUT to /state/work.wigwag.project/{projectId}
  // (createProject), GET /state for the reliable, always-current fetch
  // (getProjectIndex) that discoverProjects unions with its own timeline
  // scan. A live-created one also rides the ordinary /messages stream
  // (state events are timeline events too) unless
  // messagesReturnsProjectStateEvents is false, for testing that the real
  // current-state fetch -- not timeline depth -- is what actually finds it.
  state.sentProjectStateEvents = [];
  const projectStateEventsByKey = new Map(); // projectId -> content
  page.route(roomPath + '/state/work.wigwag.project/*', async (route) => {
    if (projectCreationForbidden) { await route.fulfill({ status: 403, contentType: 'application/json', body: '{}' }); return; }
    const url = new URL(route.request().url());
    const projectId = decodeURIComponent(url.pathname.split('/').pop());
    const content = JSON.parse(route.request().postData());
    projectStateEventsByKey.set(projectId, content);
    state.sentProjectStateEvents.push({ projectId, content });
    if (messagesReturnsProjectStateEvents) state.pendingEntries.push({ type: 'work.wigwag.project', state_key: projectId, content });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ event_id: '$projstate' + state.sentProjectStateEvents.length }) });
  });
  // Layout proposal (tracker #169/4f07e72b) -- same PUT-to-state-key /
  // reliable-current-state-fetch shape as work.wigwag.project just above,
  // except state_key is the PROJECT id (a room can hold more than one --
  // tracker #149), never a fixed room-wide key.
  state.sentLayoutProposals = [];
  const layoutProposalEventsByProjectId = new Map(Object.entries(initialLayoutProposals));
  page.route(roomPath + '/state/work.wigwag.layout-proposal/*', async (route) => {
    if (layoutProposalForbidden) { await route.fulfill({ status: 403, contentType: 'application/json', body: '{}' }); return; }
    const url = new URL(route.request().url());
    const projectId = decodeURIComponent(url.pathname.split('/').pop());
    const content = JSON.parse(route.request().postData());
    layoutProposalEventsByProjectId.set(projectId, content);
    state.sentLayoutProposals.push({ projectId, content });
    // Rides the ordinary /messages stream too -- a state write is also a
    // timeline event in real Matrix, same as work.wigwag.project.
    state.pendingEntries.push({ type: 'work.wigwag.layout-proposal', state_key: projectId, content });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ event_id: '$layout' + state.sentLayoutProposals.length }) });
  });
  page.route(roomPath + '/state', async (route) => {
    if (accessDenied) { await route.fulfill({ status: 403, contentType: 'application/json', body: '{}' }); return; }
    const events = [...projectStateEventsByKey.entries()].map(([projectId, content]) => ({ type: 'work.wigwag.project', state_key: projectId, content }));
    events.push(...[...layoutProposalEventsByProjectId.entries()].map(([projectId, content]) => ({ type: 'work.wigwag.layout-proposal', state_key: projectId, content })));
    if (powerLevels) events.push({ type: 'm.room.power_levels', state_key: '', content: powerLevels });
    if (roomCreator) events.push({ type: 'm.room.create', state_key: '', sender: roomCreator, content: { creator: roomCreator } });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(events) });
  });

  page.route(base + '/_matrix/client/v3/directory/room/*', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ room_id: roomId }) });
  });

  // whoamiFails is independent of accessDenied -- a token can legitimately
  // read/write room messages (probe succeeds) while lacking permission for
  // (or hitting a flaky) /account/whoami specifically. Exercises the
  // "resolvable-room, unresolvable-identity" path on its own.
  page.route(base + '/_matrix/client/v3/account/whoami', async (route) => {
    if (accessDenied || whoamiFails) { await route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }); return; }
    const body = { user_id: '@test-user:example.org' };
    // Real device_id (tracker #169/4f07e72b follow-up): the direct/PAT
    // transport's own source of the real Matrix device id, used instead
    // of a locally-generated one for a layout proposal's self-exclusion
    // check. Omitted by default so existing tests keep exercising the
    // locally-generated fallback path unchanged.
    if (whoamiDeviceId) body.device_id = whoamiDeviceId;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });

  return state;
}

// Navigates to tests/fixtures/fake-widget-host.html, a disposable stand-in
// for a real Matrix client's widget host, which iframes
// wigwag.html?widgetId=... itself and answers its Widget API
// postMessage requests (see that fixture file for the protocol handling).
// Returns nothing to poll for state -- read `window.__state` on the
// returned page directly (`page.evaluate(() => window.__state)`), and reach
// the tracker UI itself via page.frameLocator('#widget').
// The widget's room writes wait out the same deliberate delay (with Undo)
// as any remote; room tests shorten it, and the poll, to keep to their
// own timing. Applies in every frame, so the widget's too.
function roomTestTiming() {
  if (window.__wigwagPushDebounceMs == null) window.__wigwagPushDebounceMs = 150;
  if (window.__wigwagRoomPollMs == null) window.__wigwagRoomPollMs = 1000;
}

async function gotoFakeWidgetHost(page, { roomId, userId, displayName, roomName, initialEntries, rejectReadEventsTimes, dropReadEventsTimes, forbidStateEventType, rejectUploadTimes, seedMediaBlobs, powerLevels, roomCreator, denyRoomMessage, failRoomMessage } = {}) {
  await page.addInitScript(roomTestTiming);
  await page.addInitScript((cfg) => { window.__fakeHostConfig = cfg; }, { roomId, userId, displayName, roomName, initialEntries, rejectReadEventsTimes, dropReadEventsTimes, forbidStateEventType, rejectUploadTimes, seedMediaBlobs, powerLevels, roomCreator, denyRoomMessage, failRoomMessage });
  await page.goto('/tests/fixtures/fake-widget-host.html');
  // The real tracker lives two iframe levels down (#widget, the MSC2762
  // host simulator, then #frame, wigwag.html itself) -- see
  // waitForBootSplashGone's own comment for why this matters.
  await waitForBootSplashGone(page.frameLocator('#widget'));
}

// The widget in a room on a mocked homeserver (h.mockMatrixClientApi,
// set up first): the fake widget host plays Element, turning each widget
// request into the client-server call Element makes, so a test asserts on
// the mock's state. Replaces the retired host page's sign-in form
// (tracker 6d5ce852). Returns the widget's frame.
async function gotoWidgetOnHomeserver(page, { homeserver, roomId, widgetId, displayName } = {}) {
  await page.addInitScript(roomTestTiming);
  await page.addInitScript((cfg) => { window.__fakeHostConfig = cfg; }, { homeserver, roomId, widgetId: widgetId || 'test-widget-1', displayName: displayName || 'Test User', userId: '@test-user:example.org' });
  await page.goto('/tests/fixtures/fake-widget-host.html');
  // The frame only gets its address once the fake Element has asked the
  // homeserver who's signed in; until then "no splash" proves nothing.
  await page.waitForFunction(() => { const f = document.querySelector('#widget'); return !!(f && /wigwag\.html/.test(f.src)); });
  let app = null;
  for (let i = 0; i < 300 && !app; i++) {
    app = page.frames().find(f => /\/wigwag\.html/.test(f.url())) || null;
    if (!app) await page.waitForTimeout(50);
  }
  if (!app) throw new Error('gotoWidgetOnHomeserver: the widget never loaded');
  // Room mode has started (or shown why it can't) before the splash check.
  await app.waitForFunction(() => !!window.__wigwagRoomStorageShim || !!document.querySelector('[data-testid=room-mode-bootstrapping]'), null, { timeout: 15000 });
  const frame = page.frameLocator('#widget');
  await waitForBootSplashGone(frame);
  return frame;
}

// Evaluates inside the widget's own frame (wigwag.html) -- where room
// mode's in-memory store lives (window.__wigwagRoomStorageShim).
async function widgetEval(page, fn, arg) {
  const frame = page.frames().find(f => /\/wigwag\.html/.test(f.url()));
  if (!frame) throw new Error('widgetEval: no wigwag.html frame');
  return frame.evaluate(fn, arg);
}

// Mocks the GitHub repo-metadata endpoint (GET /repos/{owner}/{repo}) that
// the Connect Remote sheet's probe (probeGithubRepoAccess) hits once per
// identity plus once anonymously, all in parallel -- so callers are told
// apart by their Authorization header (or its absence), not call order.
// `responses` maps a token string (use '' for the anonymous request) to
// {status, push}; `push` only matters for a 200 with a token (an
// unauthenticated 200 never carries a permissions object, matching the
// real API). A token with no entry in `responses` gets a 404, matching a
// private/nonexistent repo. Returns the list of tokens actually seen, in
// request order, for tests that care which identities were probed.
function mockGithubRepoAccessApi(page, owner, repo, responses) {
  const calls = [];
  page.route(`https://api.github.com/repos/${owner}/${repo}`, async (route) => {
    const auth = route.request().headers()['authorization'] || '';
    const token = auth.replace(/^Bearer /, '');
    calls.push(token);
    const resp = responses[token];
    if (!resp || resp.status === 404) {
      await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: 'Not Found' }) });
    } else if (resp.status === 401) {
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ message: 'Bad credentials' }) });
    } else {
      const body = token ? { permissions: { push: !!resp.push } } : {};
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
  });
  return calls;
}


async function pasteText(page, text) {
  await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  await page.keyboard.press('Control+A'); // replace any pre-filled value, don't paste-append at the cursor
  await page.keyboard.press('Control+KeyV');
}

// Tracker #191: opens the add-item box (Ctrl+Space, same shortcut as a
// normal single-line add) and pastes several lines at once into whichever
// add-item input is actually present (desktop add-item-input or the
// widget's own widget-add-item-input) -- a real clipboard paste, not
// .fill(), since detection relies on an actual paste event firing.
// `page` drives the keyboard (always the real top-level page, even when
// the input itself lives inside a nested iframe); `root` is where to find
// the input itself -- a frameLocator for widget-mode tests, `page` itself
// otherwise.
async function pasteMultilineIntoAddItem(page, lines) {
  await page.keyboard.down('Control'); await page.keyboard.press('Space'); await page.keyboard.up('Control');
  await page.waitForTimeout(150); // sc-camel-auto-focus lands focus in the newly-opened input itself
  await page.evaluate((t) => navigator.clipboard.writeText(t), lines.join('\n'));
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Control+KeyV');
}

// Commits via Tab (which blurs), not Enter -- blur already commits every
// field type regardless of which key triggered it, but Enter itself no
// longer does for a multiline markdown 'text' field (it inserts a
// newline instead), so Tab is the one commit signal that works
// universally across every field type this helper is used against.
async function typeAndCommit(page, text) {
  await page.keyboard.press('Control+A');
  if (text) await page.keyboard.type(text);
  else await page.keyboard.press('Delete');
  await page.keyboard.press('Tab');
}

// Sandbox network latency for a fresh connection is sometimes well over a
// second (confirmed earlier this session) — poll instead of a fixed sleep.
async function waitUntil(check, timeoutMs = 15000, intervalMs = 100) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await check()) return true;
    await new Promise(r => setTimeout(r, intervalMs));
  }
  throw new Error('waitUntil: condition not met within ' + timeoutMs + 'ms');
}

async function waitForFieldResolved(page, num, colId) {
  await waitUntil(async () => {
    const text = await fieldCell(page, num, colId).textContent();
    return !text.includes('Loading');
  });
}

async function waitForTitleResolved(page, num) {
  await waitUntil(async () => {
    const text = await titleCell(page, num).textContent();
    return !text.includes('Loading');
  });
}

async function openColumnMenu(page, colId) {
  await colHeader(page, colId).locator('[data-testid=col-menu-trigger]').click();
  await page.locator('[data-testid=col-menu]').last().waitFor(); // the menu itself, not a guessed render delay
  return page.locator('[data-testid=field-editor], .row-menu, div').first(); // caller usually queries by text after this
}

// Title's own "..." menu (Sort ascending/descending, Freeze up to here,
// Wrap text) -- tracker #92 consolidated what used to be three
// always-visible inline icons into this single menu, matching every field
// column's own convention.
async function openTitleMenu(page) {
  await page.locator('[data-testid=title-menu-trigger]').last().click();
  await page.locator('[data-testid=title-menu]').last().waitFor();
}

// Opens the column "..." menu and clicks through to the field editor modal
// (FIELD NAME / BOUND SOURCE / RULE / OPTIONS). Only bindable types (select,
// multiselect, text) offer "Edit field…" at all.
async function openFieldEditor(page, colId) {
  await openColumnMenu(page, colId);
  await page.getByText('Edit field…', { exact: true }).click();
  await page.locator('[data-testid=field-editor]').waitFor();
  return page.locator('[data-testid=field-editor]');
}

// Binds a field's rule to the given source (by its dropdown label, e.g.
// "Issue" for Title or "Related" for the 'linked' field) and rule text.
// Binding a source opens straight into the rule-builder panel's row
// editor (not advanced mode) -- "Edit directly" switches to the raw
// expression textarea, which is what this helper always wants since it's
// given a hand-written expression string. Assumes the field editor is
// already open (see openFieldEditor). Closes the rule-builder panel
// itself before returning -- unlike the old inline textarea (a small
// centered modal a caller could dismiss with a tuned "click elsewhere"
// coordinate), this panel is full-height and 1040px wide, so an arbitrary
// outside-click coordinate a caller might use is liable to land ON the
// panel instead of its overlay.
async function setBoundSourceAndRule(page, sourceLabel, ruleText) {
  await page.locator('[data-testid=field-editor-source-select]').selectOption({ label: sourceLabel });
  await page.waitForTimeout(150);
  await page.locator('[data-testid=field-editor-open-rules]').click();
  await page.waitForTimeout(400);
  if (await page.locator('[data-testid=rule-edit-expression]').count()) {
    await page.locator('[data-testid=rule-edit-expression]').click();
    await page.waitForTimeout(150);
  }
  const textarea = page.locator('[data-testid=rule-advanced-textarea]');
  await textarea.click();
  await textarea.fill(ruleText);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(150);
  await page.locator('[data-testid=rule-builder] >> text=✕').first().click();
  await page.waitForTimeout(400);
}

// Tracker 7dd22899: the rule-builder preview's test-issue picker lists
// every issue by id, option value === issue.id -- selecting by id
// directly (the plain demo fixture's own stable i1..i9, which line up
// with "row N" for every spec seeding it with no filter/sort applied) is
// simpler and less brittle than matching a (sometimes truncated) title
// label.
async function selectRuleTestIssue(page, issueId) {
  await page.locator('[data-testid=rule-test-issue-select]').selectOption(issueId);
  await page.waitForTimeout(250);
}

// The header's own inline sort-arrow icon only appears once a column is
// ALREADY the active sort (col.isSorted gates it) — it's a shortcut for
// flipping direction, not how a first sort gets triggered. The "⋯" column
// menu's Sort ascending/descending items are the actual entry point.
async function sortByColumn(page, colId, dir = 'ascending') {
  await openColumnMenu(page, colId);
  await page.getByText(dir === 'ascending' ? 'Sort ascending' : 'Sort descending', { exact: true }).click();
  // sortBy closes the menu in the same state update that re-sorts the
  // rows, so the menu going is the signal the new order is rendered.
  await page.locator('[data-testid=col-menu], [data-testid=title-menu]').first().waitFor({ state: 'detached' });
}

async function getHistoryEntries(page) {
  return page.evaluate(() => {
    const marker = [...document.querySelectorAll('div')].find(d => d.textContent.trim().startsWith('HISTORY') && d.textContent.trim().length < 20);
    if (!marker) return [];
    const container = marker.parentElement;
    // history rows are direct children after the HISTORY label; grab the leaf text lines
    return [...container.querySelectorAll('div')]
      .map(d => d.textContent.trim())
      .filter(x => x && x !== 'HISTORY' && x.length < 120);
  });
}

// Reads an issue's history log directly from persisted state — more direct
// than getHistoryEntries (which scrapes the slide-over's DOM and requires it
// to be open) for tests that just need to confirm a specific event happened.
// Format v2: a field-value entry no longer carries its own narrative
// `.text` (see docs/FORMAT_V2.md) -- reconstructs the same "field set to
// value" text the real app's Activity feed now generates
// (buildIssueHistoryActivityEntries in src/wigwag-app.js). A test
// asserting on one of the OLD distinct verbs ("Refreshing…", "X
// refreshed from…", "Could not fetch…") is asserting on behavior that no
// longer exists at all (refresh/fetch/error are no longer narrated, or
// for a failed fetch, logged to history at all) -- that's a per-test
// fixup, not something this helper can paper over.
// Mirrors the real app's buildIssueHistoryActivityEntries/
// displayValueForHistory/multiselectDiffText (src/wigwag-app.js) --
// format v2 never stores .text on a field entry, so the real UI
// reconstructs it from field+value alone, including select/multiselect
// option-id-to-label resolution and multiselect's "added X"/"removed Y"
// diff against the immediately-preceding entry for that same field.
function optionLabelFor(def, id) {
  const o = (def && def.options || []).find(x => x.id === id);
  return o ? o.label : id;
}
function displayValueForHistoryInTest(def, value) {
  if (!def) return value == null || value === '' ? '—' : '"' + String(value) + '"';
  if (def.type === 'select') { const o = (def.options || []).find(x => x.id === value); return o ? o.label : (value == null || value === '' ? '—' : String(value)); }
  if (def.type === 'multiselect') { const ids = Array.isArray(value) ? value : (value ? [value] : []); return ids.length ? ids.map(id => optionLabelFor(def, id)).join(', ') : '—'; }
  return value == null || value === '' ? '—' : '"' + String(value) + '"';
}
async function getHistoryEntriesFor(page, issueId) {
  const d = await readActiveMilestoneDoc(page);
  const iss = d.issues.find(i => i.id === issueId);
  if (!iss) return [];
  const fieldDefs = d.fieldDefs || {};
  const entries = [];
  for (const colId in (iss.fields || {})) {
    const def = fieldDefs[colId];
    let prevValue = [], hasPrev = false;
    for (const hEntry of (iss.fields[colId].history || [])) {
      // A linked field's value is {title, href} (or the wigwag shape) --
      // unwrap to the plain title text for display, same as the real
      // app's deriveIssueValues, or this reads as the literal
      // "[object Object]" instead of the real text.
      const v = hEntry.value;
      const unwrapped = (v && typeof v === 'object' && !Array.isArray(v) && 'title' in v) ? v.title : v;
      let text;
      if (def && def.type === 'commentStream') text = hEntry.text;
      else if (colId === '__deleted__') text = 'Deleted issue';
      else if (def && def.type === 'multiselect') {
        const prevIds = hasPrev && Array.isArray(prevValue) ? prevValue : [];
        const nextIds = Array.isArray(unwrapped) ? unwrapped : [];
        const added = nextIds.filter(id => !prevIds.includes(id)).map(id => optionLabelFor(def, id));
        const removed = prevIds.filter(id => !nextIds.includes(id)).map(id => optionLabelFor(def, id));
        if (!added.length && !removed.length) text = `${def.label || colId} set to ${displayValueForHistoryInTest(def, unwrapped)}`;
        else {
          const parts = [];
          if (added.length) parts.push('added ' + added.join(', '));
          if (removed.length) parts.push('removed ' + removed.join(', '));
          text = `${def.label || colId}: ${parts.join(', ')}`;
        }
      } else {
        text = `${(def && def.label) || colId} set to ${displayValueForHistoryInTest(def, unwrapped)}`;
      }
      entries.push({ sortKey: hEntry.sortKey || 0, text });
      prevValue = unwrapped; hasPrev = true;
    }
  }
  entries.sort((a, b) => a.sortKey - b.sortKey);
  return entries.map(e => e.text);
}


// Desktop's Rust Matrix client, stood in for (tracker 6d5ce852, step 3c):
// its commands answer from a fake signed-in identity, and
// matrix_cs_request forwards each request (a path only -- never a token)
// to a mockMatrixClientApi homeserver, so the app's whole room connection
// runs for real. Pair with h.stubDesktopRuntime(page) first, and serve the
// homeserver from sameOriginHomeserver(baseURL): the stand-in fetches from
// inside the page, where the app's security policy only allows its own
// origin (the real Rust client isn't subject to it).
const sameOriginHomeserver = baseURL => baseURL.replace(/\/$/, '') + '/__hs';
async function stubRustMatrixClient(page, { homeserver, roomId, roomName = 'Room' }) {
  await page.addInitScript(({ HOMESERVER, ROOM_ID, ROOM_NAME }) => {
    window.__rustPaths = [];
    const toB64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); };
    const fromB64 = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const install = () => {
      const core = window.__TAURI__ && window.__TAURI__.core;
      if (!core || core.__rustMatrix) return false;
      const base = core.invoke;
      core.invoke = async (cmd, args) => {
        switch (cmd) {
          case 'matrix_status': return { signedIn: true, userId: '@tom:example.org', deviceId: 'DEV', deviceName: 'Wigwag on test', verified: true, recovery: 'enabled', backupEnabled: true };
          case 'matrix_rooms': return [{ roomId: ROOM_ID, name: ROOM_NAME, alias: '#room:example.org', encrypted: true, memberCount: 2 }];
          case 'matrix_room_info': return { roomId: ROOM_ID, name: ROOM_NAME, alias: '#room:example.org', encrypted: true, members: ['@tom:example.org', '@ann:example.org'], servers: ['example.org'] };
          case 'matrix_cs_request': {
            const r = args.request;
            if (!r.path.startsWith('/_matrix/')) throw new Error('not a Matrix path: ' + r.path);
            window.__rustPaths.push(r.method + ' ' + r.path.split('?')[0]);
            const res = await fetch(HOMESERVER + r.path, { method: r.method, headers: Object.assign({ Authorization: 'Bearer tok123' }, r.contentType ? { 'Content-Type': r.contentType } : {}), body: r.body ? fromB64(r.body) : undefined });
            const bytes = new Uint8Array(await res.arrayBuffer());
            return { status: res.status, contentType: res.headers.get('content-type') || 'application/json', body: toB64(bytes) };
          }
          default: return base(cmd, args);
        }
      };
      core.__rustMatrix = true;
      return true;
    };
    if (!install()) { const t = setInterval(() => { if (install()) clearInterval(t); }, 0); }
  }, { HOMESERVER: homeserver, ROOM_ID: roomId, ROOM_NAME: roomName });
}

module.exports = {
  stubRustMatrixClient, sameOriginHomeserver, gotoWidgetOnHomeserver, widgetEval,
  buildWigwagHref,
  parseWigwagHref,
  TRACKER_PATH,
  DEMO_MILESTONE_NAME,
  gotoTracker,
  waitForBootSplashGone,
  seedDemoMilestone,
  useFastTimers,
  row,
  titleCell,
  fieldCell,
  colHeader,
  slideoverField,
  clickTitleToEdit,
  clickTitleToPeek,
  clickFieldToEdit,
  openSlideover,
  closeSlideover,
  refreshRow,
  pasteText,
  pasteMultilineIntoAddItem,
  typeAndCommit,
  waitUntil,
  waitForFieldResolved,
  waitForTitleResolved,
  openColumnMenu,
  openTitleMenu,
  openFieldEditor,
  setBoundSourceAndRule,
  selectRuleTestIssue,
  sortByColumn,
  getHistoryEntries,
  getHistoryEntriesFor,
  readActiveMilestoneDoc,
  writeActiveMilestoneDoc,
  idbGetProjectDoc,
  idbSetProjectDoc,
  idbGetMergeLog,
  activeMilestoneId,
  readSourceViewText,
  latestFieldRef,
  latestFieldValue,
  issueFieldHistory,
  latestFieldHistoryEntry,
  pushFieldEntry,
  pushCommentEntry,
  githubHref,
  issueHistoryEntryCount,
  openTrackerSwitcher,
  addBlankProject,
  renameActiveProject,
  createNamedBlankProject,
  milestoneRow,
  mockGithubApi,
  stubDesktopRuntime,
  reloadAsDesktop,
  stubMcpTauri,
  mockGithubContentsApi,
  mockGithubRepoAccessApi,
  mockMatrixClientApi,
  gotoFakeWidgetHost,
  stubTauriConnectorRuntime,
  connectorFetchCallCount,
  overrideConnectorFetchResponses,
  seedBuiltinConfig,
  seedAllBuiltinConnectors,
  openSettings,
  openSettingsSection,
  openProjectPanel,
  closeProjectPanel,
  selectProjectPanelSection,
  setGithubToken,
  setGithubRepoSync,
  seedTwoIdentities,
  gotoTrackerFreshIdentity,
  DEMO_IDENTITY_EMAIL,
  gotoTrackerWithSharedProject,
  SHARED_PROJECT_ID,
  SHARED_PROJECT_NAME,
  SHARED_PERSONAL_IDENTITY_ID,
  demoDoc,
  demoLocalBindings,
  seedLocalBinding,
  LOCAL_FIELD_BINDINGS_KEY,
};
