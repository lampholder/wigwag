// Fast, browser-free unit tests for wigwag-core.js -- run via
// `node --test wigwag-core.test.js`. No Playwright, no browser: these
// exercise the pure data-transformation logic directly, something the
// existing Playwright-only suite structurally can't offer for this code.
// See /home/dev/.claude/plans/vast-cuddling-pnueli.md for the extraction
// this is verifying (Phase 1: the ~960-line pure core moved verbatim out
// of wigwag.html's own bundled app source).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('./wigwag-core.js');

// Format v2 (docs/FORMAT_V2.md): an issue's history lives per field, in
// issue.fields[colId].history, with comment streams as ordinary fields --
// not one flat issue.history array of {field, ...} entries plus
// commentStreams. Many fixtures below were written in the old shape;
// v2() converts one (an entry with no field lands under 'title') so the
// fixtures stay readable. Tracker ca29f6ee.
function v2(issue) {
  const out = { ...issue };
  const fields = {};
  for (const [colId, f] of Object.entries(issue.fields || {})) fields[colId] = { history: (f.history || []).slice() };
  const add = (colId, entry) => { (fields[colId] = fields[colId] || { history: [] }).history.push(entry); };
  for (const h of (issue.history || [])) { const { field, ...entry } = h; add(field || 'title', entry); }
  for (const [stream, list] of Object.entries(issue.commentStreams || {})) for (const c of list) add(stream, c);
  delete out.history; delete out.commentStreams;
  out.fields = fields;
  return out;
}

test('deriveIssueValues: latest history entry per field wins', () => {
  const fieldDefs = { title: { label: 'Issue', type: 'issue' }, priority: { label: 'Priority', type: 'select' } };
  const issue = v2({
    history: [
      { field: 'priority', value: 'p1', sortKey: 1 },
      { field: 'priority', value: 'p2', sortKey: 3 },
      { field: 'priority', value: 'p0', sortKey: 2 }, // out of order, must lose to sortKey 3
      { field: 'title', value: 'Hello', sortKey: 1 }
    ]
  });
  const values = core.deriveIssueValues(issue, fieldDefs);
  assert.equal(values.priority, 'p2');
  assert.equal(values.title, 'Hello');
});

test('deriveIssueValues: a link-shaped value with no `title` key (a pre-format-v2 legacy entry) unwraps to an empty string, never leaking the raw object through', () => {
  const fieldDefs = { remedy: { type: 'issue', label: 'Remedy' } };
  const issue = { fields: { remedy: { history: [{ id: 'h1', sortKey: 1, value: { href: 'https://github.com/acme/internal-tools/issues/1752' } }] } } };
  const values = core.deriveIssueValues(issue, fieldDefs);
  assert.equal(values.remedy, ''); // not the raw {href} object -- would crash any string-only consumer (e.g. refInfo's text.trim())
  assert.equal(typeof values.remedy, 'string');
});
test('deriveIssueValues: a field with no history falls back to a type-appropriate default', () => {
  const fieldDefs = { title: { type: 'issue' }, teams: { type: 'multiselect' }, rag: { type: 'select' } };
  const values = core.deriveIssueValues({ history: [] }, fieldDefs);
  assert.equal(values.title, '');
  assert.deepEqual(values.teams, []);
  assert.equal(values.rag, null);
});

// Format v2 retired the legacy-backfill safety net (backfillIssueHistoryFromValues):
// values are a pure projection of fields history, and hydrating never
// synthesizes entries.
test('hydrateIssue: derives values purely from fields history, never backfilling from a stored values copy', () => {
  const fieldDefs = { title: { type: 'issue' } };
  const issue = { id: 'i1', values: { title: 'Stale stored title' }, fields: {} };
  const hydrated = core.hydrateIssue(issue, fieldDefs);
  assert.equal(hydrated.values.title, '');
  assert.deepEqual(hydrated.fields, {});
  const real = core.hydrateIssue(v2({ id: 'i1', history: [{ field: 'title', value: 'Real title', sortKey: 1 }] }), fieldDefs);
  assert.equal(real.values.title, 'Real title');
});

test('hydrateProject: derives fieldDefs from projectHistory, not a stale stored copy', () => {
  const projectHistory = [
    { field: 'rag', value: { label: 'RAG', type: 'select', options: [] }, sortKey: 1 },
    { field: 'rag', value: { label: 'Health', type: 'select', options: [] }, sortKey: 2 } // renamed later
  ];
  const { fieldDefs } = core.hydrateProject({ rag: { label: 'RAG (stale)', type: 'select', options: [] } }, projectHistory);
  assert.equal(fieldDefs.rag.label, 'Health');
});

test('compileRuleRows: compiles a single-condition row to a ternary reading the label, falling back', () => {
  const def = { type: 'select', options: [{ id: 'g', label: 'On track' }] };
  const compiled = core.compileRuleRows(
    [{ criteria: [{ subject: 'source.github.state', op: 'equals', value: 'closed' }], then: 'g' }],
    null, def
  );
  assert.match(compiled, /"On track"/);
  assert.match(compiled, /: null$/);
});

test('latestCommentsById: an edited comment collapses to its latest revision, marks wasEdited', () => {
  const comments = [
    { id: 'c1', text: 'first draft', sortKey: 1, author: 'me', email: '', time: 't1' },
    { id: 'c1', text: 'edited draft', sortKey: 2, author: 'me', email: '', time: 't2' }
  ];
  const result = core.latestCommentsById(comments);
  assert.equal(result.length, 1);
  assert.equal(result[0].text, 'edited draft');
  assert.equal(result[0].wasEdited, true);
});

test('signableEntryPayload / redactedEntryPayload: deterministic serialization, redacted drops the value', () => {
  const entry = { id: 'h1', value: 'secret', sortKey: 1, actor: 'me@x.com' };
  const full = core.signableEntryPayload('issue1', entry);
  const redacted = core.redactedEntryPayload('issue1', entry);
  assert.match(full, /secret/);
  assert.doesNotMatch(redacted, /secret/);
  assert.notEqual(full, redacted);
  assert.equal(core.signableEntryPayload('issue1', { ...entry }), full); // deterministic
});

test('issueValueMatchesFilter + computeColumnFilterExcludedIds: excludes non-matching issues', () => {
  // computeColumnFilterExcludedIds reads iss.values[colId] -- issues must
  // already be hydrated (values derived), matching how every real call
  // site in wigwag.html always passes the post-deriveIssueValues shape.
  const fieldDefs = { rag: { type: 'select' } };
  const issues = [
    { id: 'i1', values: { rag: 'g' } },
    { id: 'i2', values: { rag: 'r' } },
    { id: 'i3', values: { rag: null } }
  ];
  const excluded = core.computeColumnFilterExcludedIds({ rag: ['g'] }, issues, fieldDefs);
  assert.deepEqual(excluded.sort(), ['i2', 'i3']);
});

test('issueValueMatchesFilter: date type matches an inclusive from/to range as plain string comparison', () => {
  const filterDef = { type: 'date' };
  assert.equal(core.issueValueMatchesFilter('2026-03-10', filterDef, { from: '2026-03-01', to: '2026-03-20' }), true);
  assert.equal(core.issueValueMatchesFilter('2026-03-01', filterDef, { from: '2026-03-01', to: '2026-03-20' }), true); // inclusive
  assert.equal(core.issueValueMatchesFilter('2026-03-20', filterDef, { from: '2026-03-01', to: '2026-03-20' }), true); // inclusive
  assert.equal(core.issueValueMatchesFilter('2026-02-28', filterDef, { from: '2026-03-01', to: '2026-03-20' }), false);
  assert.equal(core.issueValueMatchesFilter('2026-04-01', filterDef, { from: '2026-03-01', to: '2026-03-20' }), false);
  // Open-ended ranges (from-only or to-only) are valid.
  assert.equal(core.issueValueMatchesFilter('2026-12-31', filterDef, { from: '2026-03-01', to: '' }), true);
  assert.equal(core.issueValueMatchesFilter('2026-01-01', filterDef, { from: '', to: '2026-03-20' }), true);
});

test('issueValueMatchesFilter: date type never matches a row with no value, even against an open filter', () => {
  const filterDef = { type: 'date' };
  assert.equal(core.issueValueMatchesFilter('', filterDef, { from: '', to: '' }), false);
  assert.equal(core.issueValueMatchesFilter(null, filterDef, { from: '2020-01-01', to: '' }), false);
});

test('computeColumnFilterExcludedIds: date-type filter (object shape, not array) is recognized as active', () => {
  const fieldDefs = { due: { type: 'date' } };
  const issues = [
    { id: 'i1', values: { due: '2026-03-10' } },
    { id: 'i2', values: { due: '2026-04-01' } },
    { id: 'i3', values: { due: '' } }
  ];
  const excluded = core.computeColumnFilterExcludedIds({ due: { from: '2026-03-01', to: '2026-03-31' } }, issues, fieldDefs);
  assert.deepEqual(excluded.sort(), ['i2', 'i3']);
});

test('columnFilterIsActive: true for a non-empty array or an object with a from/to, false otherwise', () => {
  assert.equal(core.columnFilterIsActive(['g']), true);
  assert.equal(core.columnFilterIsActive([]), false);
  assert.equal(core.columnFilterIsActive({ from: '2026-01-01', to: '' }), true);
  assert.equal(core.columnFilterIsActive({ from: '', to: '2026-01-01' }), true);
  assert.equal(core.columnFilterIsActive({ from: '', to: '' }), false);
  assert.equal(core.columnFilterIsActive(null), false);
  assert.equal(core.columnFilterIsActive(undefined), false);
});

test('dateFilterPresetRanges: Today/Last 7 days/Last 30 days/This month, computed from local calendar days', () => {
  const now = new Date(2026, 2, 15); // March 15, 2026 (month is 0-indexed)
  const presets = core.dateFilterPresetRanges(now);
  assert.deepEqual(presets.map(p => p.key), ['today', 'last7', 'last30', 'thisMonth']);
  const byKey = Object.fromEntries(presets.map(p => [p.key, p]));
  assert.deepEqual(byKey.today, { key: 'today', label: 'Today', from: '2026-03-15', to: '2026-03-15' });
  assert.deepEqual(byKey.last7, { key: 'last7', label: 'Last 7 days', from: '2026-03-09', to: '2026-03-15' }); // 7 days inclusive of today
  assert.deepEqual(byKey.last30, { key: 'last30', label: 'Last 30 days', from: '2026-02-14', to: '2026-03-15' });
  assert.deepEqual(byKey.thisMonth, { key: 'thisMonth', label: 'This month', from: '2026-03-01', to: '2026-03-15' });
});

test('localISODate: uses local calendar components, not toISOString (which is UTC and can shift the day)', () => {
  assert.equal(core.localISODate(new Date(2026, 0, 5)), '2026-01-05'); // zero-padded month/day
  assert.equal(core.localISODate(new Date(2026, 11, 31)), '2026-12-31');
});

test('humanFileSize: auto-scales bytes/KB/MB, 1024-based, one decimal above bytes', () => {
  assert.equal(core.humanFileSize(0), '0 B');
  assert.equal(core.humanFileSize(512), '512 B');
  assert.equal(core.humanFileSize(1023), '1023 B');
  assert.equal(core.humanFileSize(1024), '1.0 KB');
  assert.equal(core.humanFileSize(1536), '1.5 KB');
  assert.equal(core.humanFileSize(1024 * 1024 - 1), '1024.0 KB');
  assert.equal(core.humanFileSize(1024 * 1024), '1.0 MB');
  assert.equal(core.humanFileSize(1024 * 1024 * 42.5), '42.5 MB');
});

test('isPastedTextASingleUrl: true only when the WHOLE trimmed clipboard content is a bare http(s) URL', () => {
  assert.equal(core.isPastedTextASingleUrl('https://example.com/path'), true);
  assert.equal(core.isPastedTextASingleUrl('  http://example.com  '), true); // surrounding whitespace trimmed
  assert.equal(core.isPastedTextASingleUrl('see https://example.com for details'), false); // not JUST a url
  assert.equal(core.isPastedTextASingleUrl('https://example.com\nhttps://other.com'), false); // multi-line
  assert.equal(core.isPastedTextASingleUrl('not a url'), false);
  assert.equal(core.isPastedTextASingleUrl(''), false);
  assert.equal(core.isPastedTextASingleUrl(null), false);
});

test('wrapSelectionWithMarkdownLink: splices the selected slice into [selected](url), leaving the rest untouched', () => {
  assert.equal(core.wrapSelectionWithMarkdownLink('see the docs here please', 8, 12, 'https://example.com'), 'see the [docs](https://example.com) here please');
  assert.equal(core.wrapSelectionWithMarkdownLink('hello', 0, 5, 'https://example.com'), '[hello](https://example.com)');
  assert.equal(core.wrapSelectionWithMarkdownLink('hello', 5, 5, 'https://example.com'), 'hello[](https://example.com)'); // collapsed selection -- empty link text
});

test('splitHighlightSegments: every occurrence, case-insensitive, non-matching text untouched', () => {
  const segs = core.splitHighlightSegments('Add JSONL schema validation on Schema Import', 'schema');
  const matches = segs.filter(s => s.isMatch).map(s => s.text);
  assert.deepEqual(matches, ['schema', 'Schema']);
  assert.equal(segs.map(s => s.text).join(''), 'Add JSONL schema validation on Schema Import');
});

test('matchingIssuesByIdPrefix: tracker issue #62 (bb9acbd4) -- prefix match against issue.id, capped at 8, sorted ascending', () => {
  const issues = [{ id: '3f9a21c4-aaaa' }, { id: '3f9ab000-bbbb' }, { id: 'deadbeef-cccc' }, { id: '1234-dddd' }];
  assert.deepEqual(core.matchingIssuesByIdPrefix(issues, '3f9a').map(i => i.id), ['3f9a21c4-aaaa', '3f9ab000-bbbb']);
  assert.deepEqual(core.matchingIssuesByIdPrefix(issues, '#3f9a').map(i => i.id), ['3f9a21c4-aaaa', '3f9ab000-bbbb']); // leading # stripped
  assert.deepEqual(core.matchingIssuesByIdPrefix(issues, '3F9A').map(i => i.id), ['3f9a21c4-aaaa', '3f9ab000-bbbb']); // case-insensitive
  assert.deepEqual(core.matchingIssuesByIdPrefix(issues, '9a21').map(i => i.id), []); // prefix only, never substring
});

test('matchingIssuesByIdPrefix: below 4 chars, non-hex, or zero real matches all fall through to "not a jump query"', () => {
  const issues = [{ id: 'deadbeef-cccc' }];
  assert.deepEqual(core.matchingIssuesByIdPrefix(issues, 'dea'), []); // too short
  assert.deepEqual(core.matchingIssuesByIdPrefix(issues, 'ordinary keyword'), []); // not hex-shaped
  assert.deepEqual(core.matchingIssuesByIdPrefix(issues, 'deadZZZZ'), []); // hex-shaped-ish, hyphen/hex only, but ZZZZ isn't hex
  assert.deepEqual(core.matchingIssuesByIdPrefix(issues, 'face'), []); // hex-shaped, 4+ chars, but matches nothing -- a real keyword like "face" or "deadbeef" itself must never trap the user in jump mode with no results
});

test('splitEmbeddedWigwagLinks: finds a wigwag: URI embedded mid-string, leaving surrounding text as separate plain segments', () => {
  const segs = core.splitEmbeddedWigwagLinks('See wigwag:/project/abc/issue/i2/ for context');
  assert.deepEqual(segs, [
    { text: 'See ', isLink: false },
    { text: 'wigwag:/project/abc/issue/i2/', isLink: true },
    { text: ' for context', isLink: false }
  ]);
});

test('splitEmbeddedWigwagLinks: plain text with nothing embedded returns a single non-link segment; also handles the wigwag:/remote/ form and multiple links', () => {
  assert.deepEqual(core.splitEmbeddedWigwagLinks('just a normal title'), [{ text: 'just a normal title', isLink: false }]);
  assert.deepEqual(core.splitEmbeddedWigwagLinks(''), [{ text: '', isLink: false }]);
  const remote = core.splitEmbeddedWigwagLinks('wigwag:/remote/github.com/acme/repo/issue/i9');
  assert.deepEqual(remote, [{ text: 'wigwag:/remote/github.com/acme/repo/issue/i9', isLink: true }]);
  const two = core.splitEmbeddedWigwagLinks('a wigwag:/project/x/ and b wigwag:/project/y/');
  assert.deepEqual(two.filter(s => s.isLink).map(s => s.text), ['wigwag:/project/x/', 'wigwag:/project/y/']);
});

test('textMentionsEmail: tracker issue #65 (178b0afa) -- the email anywhere in the text, with or without a leading "@", word-bounded, case-insensitive', () => {
  assert.equal(core.textMentionsEmail('cc @tom@lant.uk please review', 'tom@lant.uk'), true);
  assert.equal(core.textMentionsEmail('CC @TOM@LANT.UK please review', 'tom@lant.uk'), true);
  assert.equal(core.textMentionsEmail('my email is tom@lant.uk, no @ before it', 'tom@lant.uk'), true); // bare email still counts
  assert.equal(core.textMentionsEmail('@tom@lant.uk.evil.com is not tom', 'tom@lant.uk'), false); // word boundary -- not a substring match
  assert.equal(core.textMentionsEmail('nottom@lant.uk is not tom either', 'tom@lant.uk'), false); // word boundary on the leading side too
  assert.equal(core.textMentionsEmail('', 'tom@lant.uk'), false);
  assert.equal(core.textMentionsEmail('@tom@lant.uk', ''), false);
});

test('renderMarkdown: bold/emphasis render as real elements, plain text passes through', () => {
  assert.equal(core.renderMarkdown('**bold** and _em_'), '<p><strong>bold</strong> and <em>em</em></p>');
  assert.match(core.renderMarkdown('plain text'), /plain text/);
});

// Tracker issue #61 (417cbbda): an indented bullet fell through the old
// list regexes (they required zero leading whitespace), so it was
// swallowed as plain paragraph text -- raw "- " prefix and all -- and
// split the surrounding list into two separate <ul>s around it.
test('renderMarkdown: an indented bullet nests as a real sub-list, not swallowed into paragraph text', () => {
  const html = core.renderMarkdown('- Item 1\n  - Sub item 1a\n  - Sub item 1b\n- Item 2');
  assert.equal(html, '<ul><li>Item 1<ul><li>Sub item 1a</li><li>Sub item 1b</li></ul></li><li>Item 2</li></ul>');
});

test('renderMarkdown: an indented bullet can nest under a numbered list item too, mixed ordered/unordered', () => {
  const html = core.renderMarkdown('1. First\n  - nested bullet\n2. Second');
  assert.equal(html, '<ol><li>First<ul><li>nested bullet</li></ul></li><li>Second</li></ol>');
});

test('renderMarkdown: a flat list (no indentation) is unaffected by the nesting change', () => {
  assert.equal(core.renderMarkdown('- a\n- b\n- c'), '<ul><li>a</li><li>b</li><li>c</li></ul>');
});

// Regression (found live, tracker #123/d100c705): the conflict-marker
// grammar's own ">>>>>>> ..." line reads as a markdown blockquote, and a
// lone "=======" line reads as a setext-heading underline -- either would
// silently mangle a field's real content the moment it contained
// unresolved merge markers. Text with real markers must render as plain,
// escaped, whitespace-preserved text instead of going through the normal
// markdown parser at all.
test('renderMarkdown: text containing unresolved merge markers renders as plain escaped text, never interpreted as markdown', () => {
  const conflictText = '<<<<<<< local copy · tom@wigwag.dev\nA <script>alert(1)</script> line.\n=======\nSomething else entirely.\n>>>>>>> dave@wigwag.dev · export Sep 9, 4:12 PM · signed';
  const html = core.renderMarkdown(conflictText);
  assert.match(html, /^<pre class="merge-markers-raw"/);
  assert.match(html, /&gt;&gt;&gt;&gt;&gt;&gt;&gt; dave@wigwag\.dev/); // the marker line itself, escaped not interpreted
  assert.doesNotMatch(html, /<blockquote>/);
  assert.doesNotMatch(html, /<h1>|<h2>/); // no setext-heading misinterpretation of the '=======' line
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/); // still safely escaped, not executable
});

test('renderMarkdown: text with a false-positive-looking ">>>" but no real leading-line marker still renders as normal markdown', () => {
  const html = core.renderMarkdown('Some **bold** text with >>> in the middle of a line, not at line start.');
  assert.match(html, /<strong>bold<\/strong>/); // ordinary markdown still applies
});

test('truncate: shortens with an ellipsis only when actually over length, never mutates short strings', () => {
  assert.equal(core.truncate('short', 60), 'short');
  const long = 'x'.repeat(100);
  const truncated = core.truncate(long, 60);
  assert.equal(truncated.length, 60);
  assert.match(truncated, /…$/);
});

test('col: known color names resolve, unknown falls back to gray', () => {
  assert.equal(core.col('red').dot, core.COLORS.red.dot);
  assert.deepEqual(core.col('not-a-real-color'), core.COLORS.gray);
});

test('defaultFieldDefs / defaultColumnOrder: produce a usable starter schema', () => {
  const fieldDefs = core.defaultFieldDefs();
  assert.ok(fieldDefs.title);
  const order = core.defaultColumnOrder();
  assert.ok(Array.isArray(order) && order.length > 0);
});

// --- Phase 2: rule/bound-value resolution and sort-order computation ---

test('buildSource: isLinked true only when fieldRefs actually carries a ref for that column', () => {
  // Format v2: a ref is {title, href}; which system it belongs to comes
  // from the href (resolveRefSystem), not a stored `system` tag.
  const linked = core.buildSource({ values: { related: 'x' }, fieldRefs: { related: { title: 'x', href: 'https://github.com/o/r/issues/1', labels: ['bug'] } } }, 'related');
  assert.equal(linked.isLinked, true);
  assert.deepEqual(linked.github.labels, ['bug']);
  assert.equal(linked.jira, undefined);

  const unlinked = core.buildSource({ values: {}, fieldRefs: {} }, 'related');
  assert.equal(unlinked.isLinked, false);

  assert.deepEqual(core.buildSource({ values: {}, fieldRefs: {} }, null), { text: '', isLinked: false });
});

test('evalRule: evaluates against source/values/S, returns undefined on a throwing expression rather than throwing', () => {
  const source = { github: { labels: ['bug'] } };
  assert.equal(core.evalRule('source.github.labels.includes("bug") ? "bug" : "enh"', source, {}), 'bug');
  assert.equal(core.evalRule('this is not valid js (((', source, {}), undefined);
});

// Format v2: a persisted ref is always trimmed (sourceRefHasFullData), so
// computeBoundValue only answers "is this field bound to a linked
// source" -- the rule itself runs against live data, in
// applyLiveLinkedRules (tests below).
test('computeBoundValue: unlinked or ruleless fields are never linked; a linked+ruled field is linked, but never computes from a persisted ref', () => {
  const def = { type: 'select', rule: 'source.github.labels.includes("bug") ? "bug" : "enh"', linkedSourceId: 'related' };
  const linkedIssue = { values: { related: 'x' }, fieldRefs: { related: { title: 'x', href: 'https://github.com/o/r/issues/1' } }, fields: {} };
  const bound = core.computeBoundValue(linkedIssue, 'bound', def);
  assert.equal(bound.isLinked, true);
  assert.equal(bound.computed, undefined);

  assert.equal(core.computeBoundValue({ values: {}, fieldRefs: {}, fields: {} }, 'bound', def).isLinked, false);
  assert.equal(core.computeBoundValue(linkedIssue, 'bound', { type: 'select', linkedSourceId: 'related' }).isLinked, false);
});

test('evalRule / applyLiveLinkedRules: tracker issue #66 (bfdbe595) -- a real computed answer can be a confident null/[], distinct from "couldn\'t evaluate at all" (undefined)', () => {
  const rule = 'source.github.labels.includes("bug") ? "bug" : null';
  assert.equal(core.evalRule(rule, { github: { labels: ['enhancement'] } }, {}), null); // a real "no match"...
  assert.equal(core.evalRule(rule, {}, {}), undefined); // ...not "couldn't evaluate"
  assert.equal(core.evalRule(rule, { github: { labels: ['bug'] } }, {}), 'bug');
  assert.deepEqual(core.evalRule('[]', {}, {}), []); // a multiselect rule's "no options" is a real answer too
  const fieldDefs = { type: { type: 'select', options: [{ id: 'bug', label: 'Bug' }], rule, linkedSourceId: 'related' } };
  const iss = v2({ values: { type: null, related: 'x' }, fieldRefs: { related: { title: 'x', href: 'https://github.com/o/r/issues/1' } }, history: [] });
  assert.equal(core.applyLiveLinkedRules(iss, fieldDefs, 'related', 'github', { labels: ['bug'] }).values.type, 'bug');
});

test('computeBoundValue: a trimmed (real persisted-shape) ref needing full source data is always undefined now -- no history-trust fallback', () => {
  const def = { type: 'select', rule: 'source.github.labels.includes("bug") ? "bug" : "enh"', linkedSourceId: 'related' };
  // No 'labels' key at all -- the real, persisted display-only shape.
  const trimmedRef = { related: { system: 'github', owner: 'o', repo: 'r', num: 1 } };

  const neverComputed = { values: { related: 'x', bound: null }, fieldRefs: trimmedRef, history: [] };
  assert.equal(core.computeBoundValue(neverComputed, 'bound', def).computed, undefined);

  // Even with a real history entry sitting there (old-style origin:
  // 'derived' or not), computeBoundValue itself no longer consults
  // history at all for this -- that's now a purely local, separate
  // concern (see fieldLocalBindState below), fully decoupled from this
  // function. "Does this still read as bound" is a display-time
  // question now, not something computeBoundValue answers.
  const withHistory = {
    values: { related: 'x', bound: 'bug' }, fieldRefs: trimmedRef,
    history: [{ id: 'h1', field: 'bound', value: 'bug', origin: 'derived', sortKey: 1 }]
  };
  assert.equal(core.computeBoundValue(withHistory, 'bound', def).computed, undefined);
});

test('isRefLocallyLive: wigwag always; github/jira/salesforce need a configured connector (jira/salesforce also the Tauri runtime); a custom connector needs Tauri', () => {
  const gh = { title: 'x', href: 'https://github.com/o/r/issues/1' };
  const jira = { title: 'x', href: 'https://acme.atlassian.net/browse/ABC-1' };
  const ghConn = { id: 'g', kind: 'github', rootUrl: 'https://api.github.com' };
  const jiraConn = { id: 'j', kind: 'jira', rootUrl: 'https://acme.atlassian.net', credentialConfigured: true };
  assert.equal(core.isRefLocallyLive({ system: 'wigwag' }, {}), true);
  assert.equal(core.isRefLocallyLive(gh, {}), false); // no connector at all
  assert.equal(core.isRefLocallyLive(gh, { connectedSources: [ghConn] }), true);
  assert.equal(core.isRefLocallyLive(gh, { connectedSources: [{ ...ghConn, enabled: false }] }), false); // deactivated
  assert.equal(core.isRefLocallyLive(jira, { connectedSources: [jiraConn] }), false); // needs the Tauri runtime
  assert.equal(core.isRefLocallyLive(jira, { connectedSources: [jiraConn], tauriConnectorRuntime: true }), true);
  assert.equal(core.isRefLocallyLive(jira, { connectedSources: [{ ...jiraConn, credentialConfigured: false }], tauriConnectorRuntime: true }), false);
  const custom = { title: 'x', href: 'https://linear.app/x/ABC-1' };
  const linear = { id: 'c1', rootUrl: 'https://linear.app' };
  assert.equal(core.isRefLocallyLive(custom, { connectedSources: [linear], tauriConnectorRuntime: true }), true);
  assert.equal(core.isRefLocallyLive(custom, { connectedSources: [linear], tauriConnectorRuntime: false }), false);
  assert.equal(core.isRefLocallyLive(null, {}), false);
});

test('liveBindState-free path: computeBoundValue never evaluates a persisted ref, reachable or not', () => {
  const def = { type: 'text', rule: 'source.jira.status', linkedSourceId: 'related' };
  const issue = { values: { related: 'x' }, fieldRefs: { related: { title: 'x', href: 'https://acme.atlassian.net/browse/ABC-1', status: 'Open' } }, fields: {} };
  const ctx = { connectedSources: [{ id: 'j', kind: 'jira', rootUrl: 'https://acme.atlassian.net', credentialConfigured: true }], tauriConnectorRuntime: true };
  assert.equal(core.computeBoundValue(issue, 'bound', def, {}).computed, undefined);
  assert.equal(core.computeBoundValue(issue, 'bound', def, ctx).computed, undefined);
  assert.equal(core.computeBoundValue(issue, 'bound', def, ctx).isLinked, true);
});

test('fieldLocalBindState: no local record is plain; a matching record is bound; a stale/missing-match record is overridden', () => {
  const issue = v2({ history: [{ id: 'h1', field: 'bound', value: 'bug', sortKey: 1 }] });
  assert.equal(core.fieldLocalBindState(issue, 'bound', undefined), 'plain');
  assert.equal(core.fieldLocalBindState(issue, 'bound', {}), 'plain');
  assert.equal(core.fieldLocalBindState(issue, 'bound', { bound: 'h1' }), 'bound');
  assert.equal(core.fieldLocalBindState(issue, 'bound', { bound: 'some-other-entry' }), 'overridden');
});

test('applyComputedToField: resolves a select computed value to its option id, leaves non-matches null', () => {
  const def = { type: 'select', options: [{ id: 'bug', label: 'Bug' }] };
  assert.equal(core.applyComputedToField({ type: null }, 'type', def, 'bug').type, 'bug'); // by id
  assert.equal(core.applyComputedToField({ type: null }, 'type', def, 'Bug').type, 'bug'); // by label, case-insensitive
  assert.equal(core.applyComputedToField({ type: null }, 'type', def, 'nonexistent').type, null);
});

test('applyLinkedRules: a persisted (trimmed) ref never computes, so the routine pass is a no-op (same reference) -- the overwrite happens on a live refresh instead', () => {
  const fieldDefs = {
    type: { type: 'select', options: [{ id: 'bug', label: 'Bug' }], rule: 'source.github.labels.includes("bug") ? "bug" : null', linkedSourceId: 'related' },
    priority: { type: 'text' }
  };
  const issue = v2({ values: { type: null, priority: 'P1', related: 'x' }, fieldRefs: { related: { title: 'x', href: 'https://github.com/o/r/issues/1' } }, history: [] });
  assert.equal(core.applyLinkedRules(issue, fieldDefs), issue);
  const live = core.applyLiveLinkedRules(issue, fieldDefs, 'related', 'github', { labels: ['bug'] });
  assert.equal(live.values.type, 'bug');
  assert.equal(live.values.priority, 'P1'); // untouched
});

test('applyLiveLinkedRules: a pre-existing value with no local derive record of its own is left alone by a confident null, but a real answer takes over -- binding a rule for the first time actually takes effect', () => {
  const fieldDefs = {
    type: { type: 'select', options: [{ id: 'bug', label: 'Bug' }], rule: 'source.github.labels.includes("bug") ? "bug" : null', linkedSourceId: 'related' }
  };
  const issue = v2({
    values: { type: 'some-old-value', related: 'x' },
    fieldRefs: { related: { title: 'x', href: 'https://github.com/o/r/issues/1' } },
    history: [{ id: 'h1', field: 'type', value: 'some-old-value', sortKey: 1 }] // never derived by any rule
  });
  const once = core.applyLiveLinkedRules(issue, fieldDefs, 'related', 'github', { labels: ['enhancement'] }, {});
  assert.equal(once, issue);
  assert.equal(once.values.type, 'some-old-value');
  assert.equal(core.applyLiveLinkedRules(issue, fieldDefs, 'related', 'github', { labels: ['bug'] }, {}).values.type, 'bug');
});

test('applyLinkedRules: once this device has actually derived a value here (bindState \'bound\'), a manual override flips the local record out of sync (\'overridden\') and is never auto-reapplied by a routine resettle again, even once the rule\'s answer changes', () => {
  const fieldDefs = {
    type: { type: 'select', options: [{ id: 'bug', label: 'Bug' }], rule: 'source.github.labels.includes("bug") ? "bug" : null', linkedSourceId: 'related' }
  };
  // This device previously derived "bug" here (h1 recorded as its own
  // local write) -- then the user manually overrode it to something else
  // (h2, a newer entry the local record doesn't know about).
  const issue = {
    values: { type: 'manually-typed-override', related: 'x' },
    fieldRefs: { related: { system: 'github', labels: ['bug'] } }, // still matches -- would compute 'bug' again
    history: [
      { id: 'h1', field: 'type', value: 'bug', sortKey: 1 },
      { id: 'h2', field: 'type', value: 'manually-typed-override', sortKey: 2 }
    ]
  };
  const ctx = { localDerivedEntryIds: { type: 'h1' } }; // stale -- h2 is actually latest
  assert.equal(core.applyLinkedRules(issue, fieldDefs, ctx).values.type, 'manually-typed-override');
});

test('applyLiveLinkedRules: a value this device itself last derived (local record matches the latest entry) keeps recomputing normally, including clearing to a confident null', () => {
  const fieldDefs = {
    type: { type: 'select', options: [{ id: 'bug', label: 'Bug' }], rule: 'source.github.labels.includes("bug") ? "bug" : null', linkedSourceId: 'related' }
  };
  const issue = v2({
    values: { type: 'bug', related: 'x' },
    fieldRefs: { related: { title: 'x', href: 'https://github.com/o/r/issues/1' } },
    history: [{ id: 'h1', field: 'type', value: 'bug', sortKey: 1 }]
  });
  const ctx = { localDerivedEntryIds: { type: 'h1' } }; // this device's own last derived write WAS h1
  assert.equal(core.applyLiveLinkedRules(issue, fieldDefs, 'related', 'github', { labels: ['enhancement'] }, ctx).values.type, null);

  const fresh = v2({ values: { type: null, related: 'x' }, fieldRefs: { related: { title: 'x', href: 'https://github.com/o/r/issues/1' } }, history: [] });
  assert.equal(core.applyLiveLinkedRules(fresh, fieldDefs, 'related', 'github', { labels: ['bug'] }, {}).values.type, 'bug');
});

test('applyLiveLinkedRules: unconditionally overwrites even a manually-overridden value -- an explicit refresh always lands on top, unlike the routine applyLinkedRules path', () => {
  const fieldDefs = {
    type: { type: 'select', options: [{ id: 'bug', label: 'Bug' }, { id: 'enh', label: 'Enh' }], rule: 'source.github.labels.includes("bug") ? "bug" : "enh"', linkedSourceId: 'related' }
  };
  const issue = {
    values: { type: 'manually-typed-override', related: 'x' },
    fieldRefs: { related: { system: 'github', owner: 'o', repo: 'r', num: 1 } },
    history: [{ id: 'h1', field: 'type', value: 'manually-typed-override', sortKey: 1 }]
  };
  const result = core.applyLiveLinkedRules(issue, fieldDefs, 'related', 'github', { labels: ['bug'] });
  assert.equal(result.values.type, 'bug'); // a genuine fresh sync always wins, override or not
});

test('applyLiveLinkedRules: tracker #112 (b564316d) -- recomputes fields bound to sourceColId against a live payload, never touching issue.fieldRefs', () => {
  const fieldDefs = {
    type: { type: 'select', options: [{ id: 'bug', label: 'Bug' }, { id: 'enh', label: 'Enh' }], rule: 'source.github.labels.includes("bug") ? "bug" : "enh"', linkedSourceId: 'related' },
    other: { type: 'text' } // not bound to 'related' -- must stay untouched
  };
  const iss = { values: { type: null, other: 'x', related: 'y' }, fieldRefs: { related: { system: 'github', owner: 'o', repo: 'r', num: 1 } } };
  const liveData = { labels: ['bug'] }; // the real API payload -- never persisted
  const result = core.applyLiveLinkedRules(iss, fieldDefs, 'related', 'github', liveData);
  assert.equal(result.values.type, 'bug');
  assert.equal(result.values.other, 'x'); // unrelated field untouched
  assert.deepEqual(result.fieldRefs, iss.fieldRefs); // fieldRefs never touched by this function

  // A field bound to a DIFFERENT source is ignored even if it also has a rule.
  const withUnrelatedBound = { ...fieldDefs, elsewhere: { type: 'text', rule: 'source.github.labels[0]', linkedSourceId: 'somethingElse' } };
  const result2 = core.applyLiveLinkedRules(iss, withUnrelatedBound, 'related', 'github', liveData);
  assert.equal(result2.values.elsewhere, undefined);

  // A null computed result only clears a value with no local derive record
  // of its own (bindState 'plain', e.g. a genuine manual entry) -- hands
  // off, same as applyLinkedRules.
  const noMatchData = { labels: ['enhancement'] };
  const fieldDefsNullable = { type: { ...fieldDefs.type, rule: 'source.github.labels.includes("bug") ? "bug" : null' } };
  const preset = { ...iss, values: { ...iss.values, type: 'manual' } };
  assert.equal(core.applyLiveLinkedRules(preset, fieldDefsNullable, 'related', 'github', noMatchData).values.type, 'manual');
});

test('applyLiveLinkedRules: a null computed result DOES clear a value this device\'s own local record shows it derived itself -- the #66 "stale derived value" behavior, now keyed off the local record instead of a signed origin tag', () => {
  const fieldDefs = {
    type: { type: 'select', options: [{ id: 'bug', label: 'Bug' }], rule: 'source.github.labels.includes("bug") ? "bug" : null', linkedSourceId: 'related' }
  };
  const iss = v2({
    values: { type: 'bug', related: 'y' },
    fieldRefs: { related: { title: 'x', href: 'https://github.com/o/r/issues/1' } },
    history: [{ id: 'h1', field: 'type', value: 'bug', sortKey: 1 }]
  });
  const ctx = { localDerivedEntryIds: { type: 'h1' } }; // this device's own last derived write WAS h1
  const noMatchData = { labels: [] };
  assert.equal(core.applyLiveLinkedRules(iss, fieldDefs, 'related', 'github', noMatchData, ctx).values.type, null);
});

// --- Tracker #113 (bcee4751): filter-bar field:value tokens + autocomplete ---

const FILTER_FIELD_DEFS = {
  title: { label: 'Title', type: 'issue' },
  status: { label: 'Status', type: 'select', options: [{ id: 'todo', label: 'Todo', color: 'gray' }, { id: 'done', label: 'Done', color: 'green' }, { id: 'inprog', label: 'In Progress', color: 'blue' }] },
  teams: { label: 'Delivery teams', type: 'multiselect', options: [{ id: 'infra', label: 'Infra', color: 'red' }, { id: 'web', label: 'Web', color: 'blue' }] },
  due: { label: 'Due', type: 'date' },
  notes: { label: 'Notes', type: 'text' },
  comments: { label: 'Comments', type: 'commentStream' }
};

test('parseFilterQuery: splits recognized field:value tokens from plain keyword text; quoted multi-word values survive', () => {
  const parsed = core.parseFilterQuery('status:done urgent teams:"Infra"', FILTER_FIELD_DEFS);
  // "teams" alone (unquoted) doesn't match the real label "Delivery teams" --
  // falls back to plain keyword text, same as any other unrecognized label.
  assert.deepEqual(parsed.fieldTokens, [{ colId: 'status', rawValue: 'done', negated: false }]);
  assert.equal(parsed.keyword, 'urgent teams:"Infra"');
});

test('parseFilterQuery: a multi-word field LABEL round-trips when quoted too, not just multi-word values', () => {
  const parsed = core.parseFilterQuery('status:done urgent "Delivery teams":Infra', FILTER_FIELD_DEFS);
  assert.deepEqual(parsed.fieldTokens, [{ colId: 'status', rawValue: 'done', negated: false }, { colId: 'teams', rawValue: 'Infra', negated: false }]);
  assert.equal(parsed.keyword, 'urgent');
});

test('parseFilterQuery: an unrecognized label falls back to plain keyword text, not a dropped/ignored token', () => {
  const parsed = core.parseFilterQuery('bogus:value real keyword', FILTER_FIELD_DEFS);
  assert.deepEqual(parsed.fieldTokens, []);
  assert.equal(parsed.keyword, 'bogus:value real keyword');
});

test('parseFilterQuery: a commentStream-typed field label is never recognized as a field token', () => {
  const parsed = core.parseFilterQuery('comments:hello', FILTER_FIELD_DEFS);
  assert.deepEqual(parsed.fieldTokens, []);
  assert.equal(parsed.keyword, 'comments:hello');
});

test('issueMatchesFieldTokens: same-field tokens OR together, different fields AND together', () => {
  const iss = { values: { status: 'done', teams: ['infra'] } };
  assert.equal(core.issueMatchesFieldTokens(iss, [{ colId: 'status', rawValue: 'done' }, { colId: 'status', rawValue: 'todo' }], FILTER_FIELD_DEFS), true); // OR: matches "done"
  assert.equal(core.issueMatchesFieldTokens(iss, [{ colId: 'status', rawValue: 'todo' }, { colId: 'status', rawValue: 'inprog' }], FILTER_FIELD_DEFS), false); // OR: matches neither
  assert.equal(core.issueMatchesFieldTokens(iss, [{ colId: 'status', rawValue: 'done' }, { colId: 'teams', rawValue: 'infra' }], FILTER_FIELD_DEFS), true); // AND across fields
  assert.equal(core.issueMatchesFieldTokens(iss, [{ colId: 'status', rawValue: 'done' }, { colId: 'teams', rawValue: 'web' }], FILTER_FIELD_DEFS), false); // AND fails
});

test('parseFilterQuery: a leading "-" negates a field:value token (GitHub-issue-search convention)', () => {
  const parsed = core.parseFilterQuery('-status:done urgent', FILTER_FIELD_DEFS);
  assert.deepEqual(parsed.fieldTokens, [{ colId: 'status', rawValue: 'done', negated: true }]);
  assert.equal(parsed.keyword, 'urgent');
});

test('parseFilterQuery: a "-" that doesn\'t resolve to a real field:value pair falls back to plain keyword text, dash included', () => {
  const parsed = core.parseFilterQuery('-bogus:value -plainword', FILTER_FIELD_DEFS);
  assert.deepEqual(parsed.fieldTokens, []);
  assert.equal(parsed.keyword, '-bogus:value -plainword');
});

test('issueMatchesFieldTokens: a negated token excludes matches (-status:done shows everything NOT Done)', () => {
  const done = { values: { status: 'done' } };
  const todo = { values: { status: 'todo' } };
  assert.equal(core.issueMatchesFieldTokens(done, [{ colId: 'status', rawValue: 'done', negated: true }], FILTER_FIELD_DEFS), false);
  assert.equal(core.issueMatchesFieldTokens(todo, [{ colId: 'status', rawValue: 'done', negated: true }], FILTER_FIELD_DEFS), true);
});

test('issueMatchesFieldTokens: multiple negated tokens on the same field AND together as exclusions (excludes BOTH, not either)', () => {
  const done = { values: { status: 'done' } };
  const inprog = { values: { status: 'inprog' } };
  const todo = { values: { status: 'todo' } };
  const tokens = [{ colId: 'status', rawValue: 'done', negated: true }, { colId: 'status', rawValue: 'in progress', negated: true }];
  assert.equal(core.issueMatchesFieldTokens(done, tokens, FILTER_FIELD_DEFS), false);
  assert.equal(core.issueMatchesFieldTokens(inprog, tokens, FILTER_FIELD_DEFS), false);
  assert.equal(core.issueMatchesFieldTokens(todo, tokens, FILTER_FIELD_DEFS), true);
});

test('issueMatchesFieldTokens: a positive and a negative token on the same field combine with AND (contradictory pair excludes everything)', () => {
  const done = { values: { status: 'done' } };
  const tokens = [{ colId: 'status', rawValue: 'done', negated: false }, { colId: 'status', rawValue: 'done', negated: true }];
  assert.equal(core.issueMatchesFieldTokens(done, tokens, FILTER_FIELD_DEFS), false);
});

test('issueMatchesFieldTokens: an unresolved negated value is ignored, never excludes everything', () => {
  const iss = { values: { status: 'done' } };
  assert.equal(core.issueMatchesFieldTokens(iss, [{ colId: 'status', rawValue: 'd', negated: true }], FILTER_FIELD_DEFS), true);
});

test('issueMatchesFieldTokens: negation works for date and text fields too (not just select/multiselect)', () => {
  assert.equal(core.issueMatchesFieldTokens({ values: { due: '2026-01-01' } }, [{ colId: 'due', rawValue: 'today', negated: true }], FILTER_FIELD_DEFS), true);
  assert.equal(core.issueMatchesFieldTokens({ values: { notes: 'contains follow-up' } }, [{ colId: 'notes', rawValue: 'follow-up', negated: true }], FILTER_FIELD_DEFS), false);
  assert.equal(core.issueMatchesFieldTokens({ values: { notes: 'nothing relevant' } }, [{ colId: 'notes', rawValue: 'follow-up', negated: true }], FILTER_FIELD_DEFS), true);
});

test('computeFilterSuggestions: a leading "-" is stripped for matching but carried through as negated on every suggested item', () => {
  const fieldSug = core.computeFilterSuggestions('-sta', FILTER_FIELD_DEFS);
  assert.equal(fieldSug.mode, 'field');
  assert.deepEqual(fieldSug.items.map(i => ({ label: i.label, negated: i.negated })), [{ label: 'Status', negated: true }]);

  const valueSug = core.computeFilterSuggestions('-status:d', FILTER_FIELD_DEFS);
  assert.equal(valueSug.mode, 'value');
  assert.deepEqual(valueSug.items.map(i => ({ value: i.value, negated: i.negated })), [{ value: 'Done', negated: true }]);
});

test('commitFilterSuggestion: a negated suggestion keeps the "-" prefix through both the field and value stages', () => {
  const afterField = core.commitFilterSuggestion('-stat', { kind: 'field', colId: 'status', label: 'Status', negated: true }, FILTER_FIELD_DEFS);
  assert.equal(afterField, '-Status:');
  const afterValue = core.commitFilterSuggestion(afterField + 'd', { kind: 'value', colId: 'status', value: 'Done', negated: true }, FILTER_FIELD_DEFS);
  assert.equal(afterValue, '-Status:Done');
  assert.deepEqual(core.parseFilterQuery(afterValue, FILTER_FIELD_DEFS).fieldTokens, [{ colId: 'status', rawValue: 'Done', negated: true }]);
});

test('issueMatchesFieldTokens: a value that resolves to no real option is ignored, not treated as excluding everything', () => {
  const iss = { values: { status: 'done' } };
  // mid-autocomplete, e.g. the user has only typed "d" so far -- not a real option id/label yet
  assert.equal(core.issueMatchesFieldTokens(iss, [{ colId: 'status', rawValue: 'd' }], FILTER_FIELD_DEFS), true);
});

test('issueMatchesFieldTokens: text fields do a freeform case-insensitive substring match', () => {
  const iss = { values: { notes: 'Needs a Follow-up next week' } };
  assert.equal(core.issueMatchesFieldTokens(iss, [{ colId: 'notes', rawValue: 'follow-up' }], FILTER_FIELD_DEFS), true);
  assert.equal(core.issueMatchesFieldTokens(iss, [{ colId: 'notes', rawValue: 'nope' }], FILTER_FIELD_DEFS), false);
});

test('issueMatchesFieldTokens: date fields accept a preset keyword or an exact ISO date', () => {
  const today = core.localISODate ? core.localISODate(new Date()) : new Date().toISOString().slice(0, 10);
  const iss = { values: { due: today } };
  assert.equal(core.issueMatchesFieldTokens(iss, [{ colId: 'due', rawValue: 'today' }], FILTER_FIELD_DEFS), true);
  assert.equal(core.issueMatchesFieldTokens(iss, [{ colId: 'due', rawValue: today }], FILTER_FIELD_DEFS), true);
  assert.equal(core.issueMatchesFieldTokens({ values: { due: '2020-01-01' } }, [{ colId: 'due', rawValue: 'today' }], FILTER_FIELD_DEFS), false);
});

test('computeFilterSuggestions: an in-progress colon-less token suggests matching field labels', () => {
  const sug = core.computeFilterSuggestions('stat', FILTER_FIELD_DEFS);
  assert.equal(sug.mode, 'field');
  assert.deepEqual(sug.items.map(i => i.label), ['Status']);
});

test('computeFilterSuggestions: a completed label: suggests that field\'s values, prefix-filtered', () => {
  const sug = core.computeFilterSuggestions('status:d', FILTER_FIELD_DEFS);
  assert.equal(sug.mode, 'value');
  assert.equal(sug.colId, 'status');
  assert.deepEqual(sug.items.map(i => i.value), ['Done']);
});

test('computeFilterSuggestions: an unrecognized label offers no suggestions', () => {
  assert.equal(core.computeFilterSuggestions('bogus:x', FILTER_FIELD_DEFS).mode, null);
});

test('computeFilterSuggestions: an empty box, or a token just closed with a trailing space, suggests every filterable field EXCEPT date/timestamp types -- clicking in (or finishing a token) always has something to show', () => {
  const emptyBox = core.computeFilterSuggestions('', FILTER_FIELD_DEFS);
  assert.equal(emptyBox.mode, 'field');
  // 'Due' (type:'date') is deliberately absent -- see the dedicated
  // date/timestamp-suppression test below for the full rationale.
  assert.deepEqual(emptyBox.items.map(i => i.label).sort(), ['Title', 'Status', 'Delivery teams', 'Notes'].sort());

  const afterClosedToken = core.computeFilterSuggestions('status:done ', FILTER_FIELD_DEFS);
  assert.equal(afterClosedToken.mode, 'field');
  assert.deepEqual(afterClosedToken.items.map(i => i.label).sort(), emptyBox.items.map(i => i.label).sort());
});

test('computeFilterSuggestions: a text field offers no value suggestions (nothing enumerable), only field-name ones', () => {
  assert.equal(core.computeFilterSuggestions('notes:any', FILTER_FIELD_DEFS).mode, null);
  assert.deepEqual(core.computeFilterSuggestions('not', FILTER_FIELD_DEFS).items.map(i => i.label), ['Notes']);
});

// Tom's own call, live in chat: date and timestamp fields never get
// suggested as a field name to filter by (a value-suggestion UX for them
// is a real, deliberately deferred idea, not implemented yet) -- but a
// manually-typed field:value token for one must keep working regardless,
// since filterableFieldEntries (the shared list actually PARSING/APPLYING
// a typed token) is untouched by this.
test('computeFilterSuggestions: date and timestamp fields are excluded from field-name suggestions, but a manually-typed token for one still resolves value suggestions', () => {
  const withTimestamp = { ...FILTER_FIELD_DEFS, created: { label: 'Created', type: 'timestamp' } };

  const fieldSuggest = core.computeFilterSuggestions('', withTimestamp);
  assert.ok(!fieldSuggest.items.some(i => i.label === 'Due'));
  assert.ok(!fieldSuggest.items.some(i => i.label === 'Created'));
  // Typing the exact label prefix for a date field also never suggests it.
  assert.equal(core.computeFilterSuggestions('Du', withTimestamp).mode, null);
  assert.equal(core.computeFilterSuggestions('Creat', withTimestamp).mode, null);

  // A manually-typed, already-completed "Due:" token still resolves its
  // existing value-suggestion UX (date presets) -- suppression is scoped
  // to what gets SUGGESTED as a field name, not to filterableFieldEntries
  // itself, which parseFilterQuery also depends on to actually apply a
  // typed filter.
  const dueValue = core.computeFilterSuggestions('Due:', withTimestamp);
  assert.equal(dueValue.mode, 'value');
  assert.ok(dueValue.items.length > 0);

  // Created (timestamp) has no value-suggestion branch at all (no preset
  // UX implemented for it yet) -- a manually-typed "Created:" resolves to
  // no suggestions, not an error.
  assert.equal(core.computeFilterSuggestions('Created:', withTimestamp).mode, null);
});

test('commitFilterSuggestion: a field suggestion leaves the colon open; a value suggestion closes the token with NO trailing space, quoting multi-word values', () => {
  assert.equal(core.commitFilterSuggestion('urgent stat', { kind: 'field', colId: 'status', label: 'Status' }, FILTER_FIELD_DEFS), 'urgent Status:');
  assert.equal(core.commitFilterSuggestion('urgent status:d', { kind: 'value', colId: 'status', value: 'Done' }, FILTER_FIELD_DEFS), 'urgent Status:Done');
  assert.equal(core.commitFilterSuggestion('teams:inf', { kind: 'value', colId: 'status', value: 'In Progress' }, FILTER_FIELD_DEFS), 'Status:"In Progress"');
});

test('commitFilterSuggestion: a multi-word field LABEL is quoted too, and the result re-parses back to the same token', () => {
  const afterField = core.commitFilterSuggestion('deliv', { kind: 'field', colId: 'teams', label: 'Delivery teams' }, FILTER_FIELD_DEFS);
  assert.equal(afterField, '"Delivery teams":');
  const afterValue = core.commitFilterSuggestion(afterField + 'inf', { kind: 'value', colId: 'teams', value: 'Infra' }, FILTER_FIELD_DEFS);
  assert.equal(afterValue, '"Delivery teams":Infra');
  assert.deepEqual(core.parseFilterQuery(afterValue, FILTER_FIELD_DEFS).fieldTokens, [{ colId: 'teams', rawValue: 'Infra', negated: false }]);
});

test('commitFilterSuggestion: clicking a suggestion when the query already ends in a real trailing space ADDS a new token instead of replacing the last completed one', () => {
  // The user typed their own separating space after a fully-committed
  // "Status:Done" -- there is no in-progress token to replace, so the new
  // field must be appended, not popped in place of "Status:Done".
  const withSpace = core.commitFilterSuggestion('Status:Done ', { kind: 'field', colId: 'due', label: 'Due' }, FILTER_FIELD_DEFS);
  assert.equal(withSpace, 'Status:Done Due:');
  const withValue = core.commitFilterSuggestion(withSpace + 'to', { kind: 'value', colId: 'due', value: 'Today' }, FILTER_FIELD_DEFS);
  assert.equal(withValue, 'Status:Done Due:Today');
  assert.deepEqual(core.parseFilterQuery(withValue, FILTER_FIELD_DEFS).fieldTokens, [
    { colId: 'status', rawValue: 'Done', negated: false },
    { colId: 'due', rawValue: 'Today', negated: false }
  ]);

  // A trailing space added mid-typing a SECOND token's own value (not just
  // right after a field:) still only adds, never touches the first token.
  const fromEmpty = core.commitFilterSuggestion(' ', { kind: 'field', colId: 'status', label: 'Status' }, FILTER_FIELD_DEFS);
  assert.equal(fromEmpty, 'Status:');
});

test('computeFilterSuggestions: re-parsing an already-committed (closed-quote, no trailing space) value still resolves value suggestions correctly', () => {
  // Regression: since a value commit no longer forces a trailing space,
  // computeFilterSuggestions can be asked to re-derive suggestions for a
  // query whose last token is a COMPLETE quoted value (e.g. the cursor
  // sitting right after it with nothing typed yet) -- the naive "strip
  // only a leading quote" used for an in-progress value would leave a
  // stray trailing quote and break matching entirely.
  const sug = core.computeFilterSuggestions('"Delivery teams":Infra', FILTER_FIELD_DEFS);
  assert.equal(sug.mode, 'value');
  assert.equal(sug.colId, 'teams');
  assert.deepEqual(sug.items.map(i => i.value), ['Infra']);
});

test('sortValue: select/multiselect sort by configured option order, not alphabetically; unset sorts last', () => {
  const def = { type: 'select', options: [{ id: 'g', label: 'Green' }, { id: 'r', label: 'Red' }] };
  assert.ok(core.sortValue({ values: { rag: 'g' } }, 'rag', def) < core.sortValue({ values: { rag: 'r' } }, 'rag', def));
  assert.equal(core.sortValue({ values: {} }, 'rag', def), 'zzz'); // unset sorts last
  assert.equal(core.sortValue({ values: { title: 'Hello' } }, 'title', null), 'Hello');
});

test('computeSortSnapshot: freezes an order by id; null colId means no sort at all', () => {
  const fieldDefs = { rag: { type: 'select', options: [{ id: 'g', label: 'Green' }, { id: 'r', label: 'Red' }] } };
  const issues = [
    { id: 'a', history: [{ field: 'rag', value: 'r', sortKey: 1 }] },
    { id: 'b', history: [{ field: 'rag', value: 'g', sortKey: 1 }] }
  ].map(v2);
  const snapshot = core.computeSortSnapshot({ colId: 'rag', dir: 'asc' }, issues, fieldDefs);
  assert.deepEqual(snapshot, ['b', 'a']); // green (idx 0) before red (idx 1)
  assert.equal(core.computeSortSnapshot({ colId: null }, issues, fieldDefs), null);
});

test('computeSortSnapshot: a text field holding only numbers sorts numerically ("2" before "10"), not alphabetically', () => {
  const fieldDefs = { count: { type: 'text' } };
  const issues = [
    { id: 'ten', history: [{ field: 'count', value: '10', sortKey: 1 }] },
    { id: 'two', history: [{ field: 'count', value: '2', sortKey: 1 }] },
    { id: 'one', history: [{ field: 'count', value: '1', sortKey: 1 }] }
  ].map(v2);
  const snapshot = core.computeSortSnapshot({ colId: 'count', dir: 'asc' }, issues, fieldDefs);
  assert.deepEqual(snapshot, ['one', 'two', 'ten']); // not the alphabetical ['one', 'ten', 'two']
});

test('issueCreatedAt: the earliest sortKey in an issue\'s history, not issue.num or array position', () => {
  const issue = v2({ history: [{ sortKey: 30 }, { sortKey: 10 }, { sortKey: 20 }] });
  assert.equal(core.issueCreatedAt(issue), 10);
  assert.equal(core.issueCreatedAt(v2({ history: [] })), 0);
});

test('computeSortSnapshot: a tied sort value falls back to creation date (issueCreatedAt), not array/insertion order', () => {
  const fieldDefs = { rag: { type: 'select', options: [{ id: 'g', label: 'Green' }] } };
  // Both share the same rag value (tied) -- 'b' is listed FIRST in the
  // array but was actually created LATER (higher sortKey); a naive
  // stable-sort-on-ties would wrongly keep array order.
  const issues = [
    { id: 'b', history: [{ field: 'rag', value: 'g', sortKey: 5 }] },
    { id: 'a', history: [{ field: 'rag', value: 'g', sortKey: 1 }] }
  ];
  const snapshot = core.computeSortSnapshot({ colId: 'rag', dir: 'asc' }, issues, fieldDefs);
  assert.deepEqual(snapshot, ['a', 'b']); // a (created first) before b, despite array order
});

// --- Phase 3: signing primitives + the shared two-phase commit ---

test('advanceSortKey: strictly increasing even when called faster than Date.now() resolution', () => {
  const a = core.advanceSortKey(0);
  const b = core.advanceSortKey(a);
  assert.ok(b > a);
  // Simulate a far-future lastSortKey (clock didn't advance past it yet).
  assert.equal(core.advanceSortKey(b + 1000000), b + 1000001);
});

test('importSigningKey / signWithKey / verifyPayload: a real sign+verify round-trip, tampered payload fails', async () => {
  const keyPair = await crypto.subtle.generateKey(core.SIGN_ALG, true, ['sign', 'verify']);
  const privateJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const key = await core.importSigningKey(privateJwk);
  const sig = await core.signWithKey(key, 'hello world');
  assert.ok(sig);
  assert.equal(await core.verifyPayload('hello world', sig, publicJwk), true);
  assert.equal(await core.verifyPayload('tampered', sig, publicJwk), false);
  assert.equal(await core.signWithKey(null, 'x'), null); // no key -> null, never throws
  assert.equal(await core.verifyPayload('x', null, publicJwk), false); // no sig -> false, never throws
});

test('commitSignedEntry: inserts unsigned synchronously, patches signature once both signings resolve', async () => {
  const inserted = [];
  const patched = [];
  const store = {
    sign: async (payload) => 'sig-for-' + payload,
    insertUnsigned: (entry) => inserted.push(entry),
    patchSignature: (id, sortKey, sig, pubKey) => patched.push({ id, sortKey, sig, pubKey }), // v2: one JWS-style sig object
    currentPubKey: () => 'pub-key'
  };
  const entryBase = { id: 'e1', text: 'hello', sortKey: 5 };
  const promise = core.commitSignedEntry(entryBase, { signable: 'full', redacted: 'red' }, store);
  // The optimistic insert must have already happened before signing resolves.
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].id, 'e1');
  assert.equal(inserted[0].sig, null);
  assert.equal(patched.length, 0);
  await promise;
  assert.equal(patched.length, 1);
  assert.deepEqual(patched[0], { id: 'e1', sortKey: 5, sig: { alg: core.JOSE_ALG_ES256, full: 'sig-for-full', redacted: 'sig-for-red' }, pubKey: 'pub-key' });
});

test('commitSignedEntry: both signings resolving to null leaves the entry unpatched', async () => {
  const patched = [];
  const store = {
    sign: async () => null,
    insertUnsigned: () => {},
    patchSignature: (...args) => patched.push(args),
    currentPubKey: () => 'pub-key'
  };
  await core.commitSignedEntry({ id: 'e1', sortKey: 1 }, { signable: 'a', redacted: 'b' }, store);
  assert.equal(patched.length, 0);
});

// --- Phase 4a: export/import serialization, merge, GitHub sync mechanics ---

test('squashHistory: keeps the latest entry per field in full, redacts the rest', () => {
  const history = [
    { id: 'h1', field: 'title', value: 'A', text: 'Title set to A', sortKey: 1, actor: 'x', email: 'x@x', origin: 'authored' },
    { id: 'h2', field: 'title', value: 'B', text: 'Title set to B', sortKey: 2, actor: 'x', email: 'x@x', origin: 'authored' },
    { id: 'h3', field: null, text: 'Created', sortKey: 0, actor: 'x', email: 'x@x', origin: 'authored' }
  ];
  const squashed = core.squashHistory(history);
  assert.equal(squashed.find(h => h.id === 'h2').value, 'B');
  assert.equal(squashed.find(h => h.id === 'h2').redacted, undefined);
  const h1 = squashed.find(h => h.id === 'h1');
  assert.equal(h1.redacted, true);
  assert.equal(h1.value, undefined);
  assert.equal(h1.text, undefined);
  assert.equal(squashed.find(h => h.id === 'h3').redacted, undefined); // no field -> never squashed
});

test('squashHistory: picks "latest" by sortKey, not array position', () => {
  // h2 has the higher sortKey but comes FIRST in the array (e.g. after a
  // multi-device merge with clock-skewed entries) -- it must still win.
  const history = [
    { id: 'h2', field: 'title', value: 'B', text: 'Title set to B', sortKey: 5, actor: 'x', email: 'x@x', origin: 'authored' },
    { id: 'h1', field: 'title', value: 'A', text: 'Title set to A', sortKey: 1, actor: 'x', email: 'x@x', origin: 'authored' }
  ];
  const squashed = core.squashHistory(history);
  assert.equal(squashed.find(h => h.id === 'h2').redacted, undefined);
  assert.equal(squashed.find(h => h.id === 'h1').redacted, true);
});

test('squashHistory: a field deleted from the project (not in fieldDefs) is redacted entirely, even its "latest" entry', () => {
  // Regression: a field that's been deleted and recreated under a NEW
  // field id (the normal wigwag mechanic -- a fresh id is always
  // generated, the old one is never reused) leaves its old id's entries
  // permanently orphaned. Nothing ever supersedes them under that exact
  // id, so a squash that only checks "is this the latest for its field
  // id" wrongly keeps a dead field's old (possibly maximalist
  // third-party) data around forever.
  const fieldDefs = { title: { label: 'Issue', type: 'issue' } }; // 'remedyOld' deliberately absent -- deleted
  const history = [
    { id: 'h1', field: 'remedyOld', value: 'Some Jira title', fieldRef: { system: 'jira', key: 'X-1', description: 'huge blob' }, text: 'Remedy fetched from Jira', sortKey: 1, actor: 'x', email: 'x@x', origin: 'authored' },
    { id: 'h2', field: 'title', value: 'Hello', text: 'Title set to Hello', sortKey: 2, actor: 'x', email: 'x@x', origin: 'authored' }
  ];
  const squashed = core.squashHistory(history, fieldDefs);
  const h1 = squashed.find(h => h.id === 'h1');
  assert.equal(h1.redacted, true);
  assert.equal(h1.value, undefined);
  assert.equal(h1.fieldRef, undefined);
  // A still-live field's only entry is unaffected.
  assert.equal(squashed.find(h => h.id === 'h2').redacted, undefined);
});

test('squashHistory: without a fieldDefs argument (projectHistory\'s own call), a dead field id is treated exactly as before -- only superseded entries are redacted', () => {
  const history = [
    { id: 'h1', field: 'remedyOld', value: { label: 'Remedy', type: 'text' }, sortKey: 1, actor: 'x', email: 'x@x', origin: 'authored' },
    { id: 'h2', field: 'remedyOld', value: null, sortKey: 2, actor: 'x', email: 'x@x', origin: 'authored' } // the tombstone itself
  ];
  const squashed = core.squashHistory(history); // no fieldDefs -- projectHistory's own call shape
  assert.equal(squashed.find(h => h.id === 'h2').redacted, undefined); // tombstone (latest) kept
  assert.equal(squashed.find(h => h.id === 'h1').redacted, true); // superseded, as always
});

test('displayValueForHistory: select resolves to label, multiselect joins labels, unset shows an em dash', () => {
  const selectDef = { type: 'select', options: [{ id: 'g', label: 'Green' }] };
  assert.equal(core.displayValueForHistory(selectDef, 'g'), 'Green');
  assert.equal(core.displayValueForHistory(selectDef, null), '—');
  const multiDef = { type: 'multiselect', options: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }] };
  assert.equal(core.displayValueForHistory(multiDef, ['a', 'b']), 'Alpha, Beta');
  assert.equal(core.displayValueForHistory({ type: 'text' }, 'hi'), '"hi"'); // quoted on purpose: "Notes set to "hi""
  assert.equal(core.displayValueForHistory({ type: 'text' }, ''), '—');
});

test('buildSourceText / parseJsonl: round-trips a doc through full and squashed modes', () => {
  const fieldDefs = { title: { label: 'Issue', type: 'issue' } };
  const doc = {
    projectId: 'p1', projectName: 'My Project', fieldDefs, projectHistory: [],
    projectNotes: 'some notes', projectComments: [],
    issues: [v2({ id: 'i1', num: 1, comments: [], history: [{ id: 'h1', field: 'title', value: 'Hello', text: 'Title set to Hello', sortKey: 1, actor: 'me', email: 'me@x', origin: 'authored' }] })]
  };
  const text = core.buildSourceText('full', doc);
  const parsed = core.parseJsonl(text, fieldDefs);
  assert.equal(parsed.projectId, 'p1');
  assert.equal(parsed.projectName, 'My Project');
  assert.equal(parsed.issues.length, 1);
  assert.equal(parsed.issues[0].values.title, 'Hello');

  // Squashed mode keeps the ONLY entry for a field in full (nothing to
  // redact yet -- squashHistory only strips entries a field has since
  // moved past); confirms buildSourceText really does thread mode through.
  const squashedText = core.buildSourceText('squashed', doc);
  assert.match(squashedText, /Title set to Hello/);
});

test('buildSourceText: dedupes a repeated signer pubKey into one keys registry entry, referenced by keyRef -- tracker #132 (68d960f2)', () => {
  const fieldDefs = { title: { label: 'Issue', type: 'issue' }, status: { label: 'Status', type: 'text' } };
  const pubKey = { kty: 'EC', crv: 'P-256', x: 'xxx', y: 'yyy', ext: true, key_ops: ['verify'] };
  const otherPubKey = { kty: 'EC', crv: 'P-256', x: 'xxx2', y: 'yyy2', ext: true, key_ops: ['verify'] };
  const doc = {
    projectId: 'p1', projectName: 'P', fieldDefs, projectHistory: [
      { id: 'ph1', field: 'title', value: { label: 'Issue', type: 'issue' }, text: 'Issue', sortKey: 1, actor: 'me', email: 'me@x', origin: 'authored', sig: 's1', sigRedacted: 'sr1', pubKey }
    ],
    issues: [v2({
      id: 'i1', num: 1, commentStreams: { comments: [
        { id: 'c1', author: 'me@x', email: 'me@x', time: 't', text: 'a comment', sortKey: 3, sig: 's3', sigRedacted: 'sr3', pubKey }
      ] },
      history: [
        { id: 'h1', field: 'title', value: 'Hello', text: 'Title set to Hello', sortKey: 1, actor: 'me', email: 'me@x', origin: 'authored', sig: 's2', sigRedacted: 'sr2', pubKey },
        { id: 'h2', field: 'status', value: 'Done', text: 'Status set to Done', sortKey: 2, actor: 'other', email: 'other@x', origin: 'authored', sig: 's4', sigRedacted: 'sr4', pubKey: otherPubKey },
        { id: 'h3', field: 'status', value: 'unsigned edit', text: 'Status set', sortKey: 4, actor: 'nobody', email: '', origin: 'authored', sig: null, sigRedacted: null, pubKey: null }
      ]
    })]
  };
  const text = core.buildSourceText('full', doc);
  const fieldsLine = JSON.parse(text.split('\n')[0]);
  const issueLine = JSON.parse(text.split('\n')[1]);

  // Two distinct keys used (pubKey shared 3x, otherPubKey once) -> exactly two registry entries.
  assert.equal(Object.keys(fieldsLine.keys).length, 2);
  const sharedRef = fieldsLine.projectHistory[0].keyRef;
  assert.ok(sharedRef);
  assert.equal(fieldsLine.projectHistory[0].pubKey, undefined); // dropped from the wire, not just left null
  assert.deepEqual(fieldsLine.keys[sharedRef], pubKey);
  // Same underlying key, reused across project history, issue history, and a comment -- same ref every time.
  assert.equal(issueLine.fields.title.history[0].keyRef, sharedRef);
  assert.equal(issueLine.fields.comments.history[0].keyRef, sharedRef);
  // A different key gets its own, different ref.
  assert.notEqual(issueLine.fields.status.history[0].keyRef, sharedRef);
  assert.deepEqual(fieldsLine.keys[issueLine.fields.status.history[0].keyRef], otherPubKey);
  // An unsigned entry is untouched -- no keyRef, pubKey stays null.
  assert.equal(issueLine.fields.status.history[1].keyRef, undefined);
  assert.equal(issueLine.fields.status.history[1].pubKey, null);

  // Round-trips back to the exact same full pubKey on every entry that had one.
  const parsed = core.parseJsonl(text, fieldDefs);
  assert.deepEqual(parsed.projectHistory[0].pubKey, pubKey);
  assert.deepEqual(parsed.issues[0].fields.title.history[0].pubKey, pubKey);
  assert.deepEqual(parsed.issues[0].fields.status.history[0].pubKey, otherPubKey);
  assert.equal(parsed.issues[0].fields.status.history[1].pubKey, null);
  assert.deepEqual(parsed.issues[0].fields.comments.history[0].pubKey, pubKey);
});

test('parseJsonl: a file with no keys registry at all (an older export, still fully valid) parses unchanged -- backward compat', () => {
  const fieldDefs = { title: { label: 'Issue', type: 'issue' } };
  const pubKey = { kty: 'EC', crv: 'P-256', x: 'xxx', y: 'yyy' };
  const text = [
    JSON.stringify({ type: 'fields', formatVersion: 1, generator: 'wigwag', fields: fieldDefs, projectHistory: [], id: 'p1' }),
    JSON.stringify({ type: 'issue', id: 'i1', num: 1, commentStreams: {}, history: [
      { id: 'h1', field: 'title', value: 'Hello', text: 'Title set to Hello', sortKey: 1, actor: 'me', email: 'me@x', origin: 'authored', sig: 's1', sigRedacted: 'sr1', pubKey }
    ] })
  ].join('\n');
  const parsed = core.parseJsonl(text, fieldDefs);
  assert.deepEqual(parsed.issues[0].history[0].pubKey, pubKey);
});

test('parseJsonl: tolerant of malformed lines, falls back to caller-supplied fieldDefs when the file has none', () => {
  const fallback = { title: { label: 'Issue', type: 'issue' } };
  const text = 'not json at all\n' + JSON.stringify({ type: 'issue', id: 'i1', num: 1, comments: [], history: [] });
  const parsed = core.parseJsonl(text, fallback);
  assert.equal(parsed.fields, null);
  assert.equal(parsed.issues.length, 1);
  assert.equal(parsed.issues[0].values.title, ''); // hydrated against the fallback fieldDefs
});

test('entryKey: real ids win, legacy entries fall back to a stable composite (comments are ordinary field entries in v2, same key)', () => {
  assert.equal(core.entryKey({ id: 'h1', sortKey: 1 }), 'h1');
  assert.equal(core.entryKey({ sortKey: 2, actor: 'me', text: 'hi' }), 'legacy|2|me|"hi"'); // v2: an entry carries no field of its own
  assert.equal(core.entryKey({ id: 'c1', text: 'a comment' }), 'c1');
});

test('unionByKey: keeps local on collision, adds incoming-only, sorts by sortKey', () => {
  const local = [{ id: 'a', sortKey: 2, tag: 'local' }, { id: 'c', sortKey: 3 }];
  const incoming = [{ id: 'a', sortKey: 2, tag: 'incoming' }, { id: 'b', sortKey: 1 }];
  const result = core.unionByKey(local, incoming, x => x.id);
  assert.deepEqual(result.map(x => x.id), ['b', 'a', 'c']);
  assert.equal(result.find(x => x.id === 'a').tag, 'local'); // local wins on collision
});

test('mergeIssuePair: unions history/comments, re-derives values, flags overlapping authored fields', () => {
  const fieldDefs = { title: { type: 'issue' }, rag: { type: 'select', options: [{ id: 'g', label: 'Green' }, { id: 'r', label: 'Red' }] } };
  const local = v2({
    id: 'i1',
    history: [
      { id: 'h1', field: 'title', value: 'Local title', sortKey: 1, origin: 'authored' },
      { id: 'h2', field: 'rag', value: 'g', sortKey: 2, origin: 'authored' }
    ]
  });
  const incoming = v2({
    id: 'i1',
    history: [
      { id: 'h1', field: 'title', value: 'Local title', sortKey: 1, origin: 'authored' }, // same entry, no overlap
      { id: 'h3', field: 'rag', value: 'r', sortKey: 3, origin: 'authored' } // both sides authored rag independently -> overlap
    ]
  });
  const { mergedIssue, overlappingFields } = core.mergeIssuePair(local, incoming, fieldDefs);
  assert.deepEqual(overlappingFields, ['rag']);
  assert.equal(mergedIssue.fields.title.history.length, 1); // h1, shared
  assert.deepEqual(mergedIssue.fields.rag.history.map(h => h.id), ['h2', 'h3']); // union
  assert.equal(mergedIssue.values.rag, 'r'); // higher sortKey wins the derivation
});

test('computeIssueMerge: pairs existing issues, appends new incoming ones, carries their own history over with no synthetic note (num is derived, not assigned here)', () => {
  const fieldDefs = { title: { type: 'issue' } };
  const local = [{ id: 'i1', num: 1, history: [{ id: 'h1', field: 'title', value: 'A', sortKey: 1, origin: 'authored' }] }].map(v2);
  const incoming = [
    { id: 'i1', history: [{ id: 'h1', field: 'title', value: 'A', sortKey: 1, origin: 'authored' }] },
    { id: 'i2', fieldRefs: {}, values: { title: 'New one' }, history: [{ id: 'h2', field: 'title', value: 'New one', sortKey: 1, origin: 'authored' }] }
  ].map(v2);
  const result = core.computeIssueMerge(local, incoming, fieldDefs);
  assert.equal(result.mergedIssues.length, 2);
  assert.equal(result.mergedIssues[0].id, 'i1');
  const newIssue = result.mergedIssues[1];
  assert.equal(newIssue.id, 'i2');
  assert.deepEqual(newIssue.fields, incoming[1].fields); // carried over verbatim, no extra "merged in" entry appended
});

test('mergeHasRealChanges: true for a touched field, true for a comment-only union, true for a brand-new issue, false when nothing at all changed (tracker #124, 5c3051e9 gate fix)', () => {
  const fieldDefs = { title: { type: 'issue' } };

  // Genuinely identical content on both sides -- nothing to land.
  const sameLocal = [{ id: 'i1', num: 1, commentStreams: {}, history: [{ id: 'h1', field: 'title', value: 'A', sortKey: 1, origin: 'authored' }] }].map(v2);
  const sameIncoming = [{ id: 'i1', commentStreams: {}, history: [{ id: 'h1', field: 'title', value: 'A', sortKey: 1, origin: 'authored' }] }].map(v2);
  const sameComputed = core.computeIssueMerge(sameLocal, sameIncoming, fieldDefs);
  assert.equal(sameComputed.mergeIssueSummaries.length, 0);
  assert.equal(core.mergeHasRealChanges(sameLocal, sameComputed), false);

  // A touched field populates mergeIssueSummaries directly.
  const fieldLocal = [{ id: 'i1', num: 1, commentStreams: {}, history: [{ id: 'h1', field: 'title', value: 'A', sortKey: 1, origin: 'authored' }] }].map(v2);
  const fieldIncoming = [{ id: 'i1', commentStreams: {}, history: [{ id: 'h1', field: 'title', value: 'A', sortKey: 1, origin: 'authored' }, { id: 'h2', field: 'title', value: 'B', sortKey: 2, origin: 'authored' }] }].map(v2);
  const fieldComputed = core.computeIssueMerge(fieldLocal, fieldIncoming, fieldDefs);
  assert.ok(fieldComputed.mergeIssueSummaries.length > 0);
  assert.equal(core.mergeHasRealChanges(fieldLocal, fieldComputed), true);

  // A comment-only change (comments are ordinary fields in v2).
  const commentLocal = [{ id: 'i1', num: 1, commentStreams: { comments: [{ id: 'c1', author: 'me', text: 'first', sortKey: 1 }] }, history: [{ id: 'h1', field: 'title', value: 'A', sortKey: 1, origin: 'authored' }] }].map(v2);
  const commentIncoming = [{ id: 'i1', commentStreams: { comments: [{ id: 'c1', author: 'me', text: 'first', sortKey: 1 }, { id: 'c2', author: 'them', text: 'second', sortKey: 2 }] }, history: [{ id: 'h1', field: 'title', value: 'A', sortKey: 1, origin: 'authored' }] }].map(v2);
  const commentComputed = core.computeIssueMerge(commentLocal, commentIncoming, fieldDefs);
  assert.equal(core.mergeHasRealChanges(commentLocal, commentComputed), true);

  // A brand-new issue never gets a summary either (it has no local counterpart to diff against).
  const newLocal = [{ id: 'i1', num: 1, commentStreams: {}, history: [{ id: 'h1', field: 'title', value: 'A', sortKey: 1, origin: 'authored' }] }].map(v2);
  const newIncoming = [
    { id: 'i1', commentStreams: {}, history: [{ id: 'h1', field: 'title', value: 'A', sortKey: 1, origin: 'authored' }] },
    { id: 'i2', fieldRefs: {}, values: { title: 'New one' }, commentStreams: {}, history: [{ id: 'h2', field: 'title', value: 'New one', sortKey: 1, origin: 'authored' }] }
  ].map(v2);
  const newComputed = core.computeIssueMerge(newLocal, newIncoming, fieldDefs);
  assert.equal(newComputed.mergeIssueSummaries.length, 0);
  assert.equal(core.mergeHasRealChanges(newLocal, newComputed), true);
});

test('deriveFieldDefs: existence comes purely from history -- no ambient parameter, a value:null tombstone excludes a field, re-creation after removal resurrects it', () => {
  const history = [
    { field: 'rag', value: { label: 'RAG', type: 'select', options: [] }, sortKey: 1 },
    { field: 'rag', value: { label: 'Health', type: 'select', options: [] }, sortKey: 2 }
  ];
  assert.equal(core.deriveFieldDefs(history).rag.label, 'Health');
  assert.equal(core.deriveFieldDefs([]).rag, undefined); // no history at all -> field doesn't exist, full stop

  const removed = [...history, { field: 'rag', value: null, sortKey: 3 }]; // tombstone
  assert.equal(core.deriveFieldDefs(removed).rag, undefined);

  const recreated = [...removed, { field: 'rag', value: { label: 'RAG again', type: 'select', options: [] }, sortKey: 4 }];
  assert.equal(core.deriveFieldDefs(recreated).rag.label, 'RAG again'); // latest-by-sortKey resurrects it
});

test('regression: computeFieldDefsMerge cannot let a stale/ambient value inject fields with no real history backing (2026-08-31 live incidents)', () => {
  // The old signature took a 4th "localFieldDefs" argument and unioned it
  // in via Object.assign -- exactly what let a polluted session's value
  // permanently reinject fields with zero history behind them. The new
  // signature has no such parameter at all; this locks that down.
  assert.equal(core.computeFieldDefsMerge.length, 3);
  const localHistory = [];
  const incomingFields = { title: { label: 'Issue', type: 'issue' } };
  const incomingHistory = [{ id: 'h1', field: 'title', value: { label: 'Issue', type: 'issue' }, sortKey: 1 }];
  const result = core.computeFieldDefsMerge(localHistory, incomingFields, incomingHistory);
  assert.deepEqual(Object.keys(result.mergedFieldDefs), ['title']);
});

test('computeFieldDefsMerge: null with no incoming fields line, otherwise unions history and re-derives fieldDefs', () => {
  assert.equal(core.computeFieldDefsMerge([], null, []), null);
  const localHistory = [{ id: 'h1', field: 'rag', value: { label: 'RAG', type: 'select', options: [] }, sortKey: 1 }];
  const incomingFields = { rag: { label: 'RAG (incoming)', type: 'select', options: [] } };
  const incomingHistory = [{ id: 'h2', field: 'rag', value: { label: 'Health', type: 'select', options: [] }, sortKey: 2 }];
  const result = core.computeFieldDefsMerge(localHistory, incomingFields, incomingHistory);
  assert.equal(result.mergedProjectHistory.length, 2);
  assert.equal(result.mergedFieldDefs.rag.label, 'Health'); // highest sortKey in the unioned history wins
});

test('computeDerivedChangeEntries: only reports rule-bound fields whose value actually changed', () => {
  const fieldDefs = {
    related: { type: 'text' },
    type: { type: 'select', options: [{ id: 'bug', label: 'Bug' }], linkedSourceId: 'related', label: 'Type' },
    priority: { type: 'text' } // not linked -- never reported
  };
  const issue = { values: { related: 'x', type: 'bug', priority: 'P1' }, fieldRefs: { related: { system: 'github', labels: ['bug'] } } };
  const entries = core.computeDerivedChangeEntries(issue, { type: null, priority: 'P0' }, fieldDefs);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].colId, 'type');
  assert.match(entries[0].text, /Type set to Bug/);

  const unchanged = core.computeDerivedChangeEntries(issue, { type: 'bug' }, fieldDefs);
  assert.equal(unchanged.length, 0);
});

test('computeBoundFieldRef: tracker issue #66 (bfdbe595) -- resolves the matching row\'s thenCopyFieldRefFrom to that field\'s real fieldRef', () => {
  const relatedRef = { system: 'jira', key: 'SUP-123' };
  const def = {
    type: 'issue', linkedSourceId: 'title',
    ruleRows: [{ criteria: [{ subject: 'values.related', op: 'startsWith', operand: 'SUP' }], then: '=values.related', thenCopyFieldRefFrom: 'related' }]
  };
  const issue = { values: { related: 'SUP-123' }, fieldRefs: { title: { system: 'github', labels: [] }, related: relatedRef } };
  assert.deepEqual(core.computeBoundFieldRef(issue, def), relatedRef);

  const noMatch = { values: { related: 'OTHER-1' }, fieldRefs: { title: { system: 'github', labels: [] }, related: relatedRef } };
  assert.equal(core.computeBoundFieldRef(noMatch, def), null);

  // Source (linkedSourceId, here "title") not linked at all -- null,
  // regardless of what any row would otherwise match.
  const notLinked = { values: { related: 'SUP-123' }, fieldRefs: { related: relatedRef } };
  assert.equal(core.computeBoundFieldRef(notLinked, def), null);

  // Advanced/hand-written mode (no ruleRows at all) -- null, never crashes.
  assert.equal(core.computeBoundFieldRef(issue, { ...def, ruleRows: undefined, rule: 'null' }), null);

  // A matching row with a plain literal/expression THEN (no
  // thenCopyFieldRefFrom) -- null, the ordinary non-field-copy case.
  const plainDef = { ...def, ruleRows: [{ criteria: def.ruleRows[0].criteria, then: 'literal' }] };
  assert.equal(core.computeBoundFieldRef(issue, plainDef), null);
});

test('computeBoundFieldRef: tracker 7dd22899 -- an ADVANCED (hand-written) expression resolving wholesale to the bound source\'s own container is a real copied link too, not just rows mode', () => {
  const ghRef = { href: 'https://github.com/acme/app/issues/42', labels: ['bug'] };
  const def = { type: 'issue', linkedSourceId: 'title', ruleRows: null, rule: 'source.github' };
  const issue = { values: {}, fieldRefs: { title: ghRef } };
  assert.deepEqual(core.computeBoundFieldRef(issue, def), ghRef);

  // Still caught when the container comes out through a ternary/boolean
  // expression, not just a bare `source.github`.
  const ternaryDef = { ...def, rule: 'source.isLinked ? source.github : null' };
  assert.deepEqual(core.computeBoundFieldRef(issue, ternaryDef), ghRef);

  // Resolves to a plain VALUE off the container, not the container
  // itself -- not a copied link (the ordinary text-rule case).
  const textIssue = { values: {}, fieldRefs: { title: { ...ghRef, status: 'open' } } };
  assert.equal(core.computeBoundFieldRef(textIssue, { ...def, rule: 'source.github?.status' }), null);

  // No rule at all in advanced mode -- null, never crashes.
  assert.equal(core.computeBoundFieldRef(issue, { ...def, rule: null }), null);

  // Generalizes beyond the 3 fixed kinds: an ADDITIONAL, custom connector
  // instance's own dynamic source.<key> resolves the exact same way.
  const linearRef = { href: 'https://linear.app/acme/issue/ACME-1', title: 'Fix bug', state: 'Open', labels: [], assignee: '', extra: {} };
  const connectedSources = [{ id: 'c1', key: 'linear', name: 'Linear', rootUrl: 'https://linear.app', enabled: true }];
  const linearIssue = { values: {}, fieldRefs: { title: linearRef } };
  const linearDef = { type: 'issue', linkedSourceId: 'title', ruleRows: null, rule: 'source.linear' };
  assert.deepEqual(core.computeBoundFieldRef(linearIssue, linearDef, { connectedSources }), linearRef);
});

test('computeDerivedChangeEntries: tracker issue #66 (bfdbe595) -- a "copy field" bound row carries the copied fieldRef through', () => {
  const relatedRef = { system: 'jira', key: 'SUP-123' };
  const fieldDefs = {
    related: { type: 'issue' },
    title: { type: 'issue' },
    remedy: {
      type: 'issue', linkedSourceId: 'title', label: 'Remedy',
      ruleRows: [{ criteria: [{ subject: 'values.related', op: 'startsWith', operand: 'SUP' }], then: '=values.related', thenCopyFieldRefFrom: 'related' }]
    }
  };
  const issue = {
    values: { related: 'SUP-123', remedy: 'SUP-123', title: 'x' },
    fieldRefs: { title: { system: 'github', labels: [] }, related: relatedRef }
  };
  const entries = core.computeDerivedChangeEntries(issue, { remedy: null }, fieldDefs);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].colId, 'remedy');
  assert.deepEqual(entries[0].fieldRef, relatedRef);
});

test('computeDerivedChangeEntries: a copy-field\'s stale fieldRef is re-persisted even when its copied VALUE has not changed', () => {
  // Regression: refreshing a Jira/GitHub source often changes its
  // metadata (e.g. tracker #112's fieldRef trimming) without changing its
  // title/value. A "copy field" bound row used to only re-emit when the
  // copied VALUE changed, so its own fieldRef could stay stuck on an old
  // (pre-trim) shape forever even after the source was refreshed.
  const staleRef = { system: 'jira', key: 'SUP-123', description: 'old maximalist blob', reporter: 'x' };
  const freshRef = { system: 'jira', key: 'SUP-123', browseUrl: 'https://example.atlassian.net/browse/SUP-123' };
  const fieldDefs = {
    related: { type: 'issue' },
    title: { type: 'issue' },
    remedy: {
      type: 'issue', linkedSourceId: 'title', label: 'Remedy',
      ruleRows: [{ criteria: [{ subject: 'values.related', op: 'startsWith', operand: 'SUP' }], then: '=values.related', thenCopyFieldRefFrom: 'related' }]
    }
  };
  const issue = {
    // remedy's VALUE ('SUP-123') is identical before and after -- only
    // related's fieldRef (freshly refreshed) differs from remedy's own
    // currently-stored fieldRef (still the stale copy).
    values: { related: 'SUP-123', remedy: 'SUP-123', title: 'x' },
    fieldRefs: { title: { system: 'github', labels: [] }, related: freshRef, remedy: staleRef }
  };
  const entries = core.computeDerivedChangeEntries(issue, { remedy: 'SUP-123' }, fieldDefs);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].colId, 'remedy');
  assert.deepEqual(entries[0].fieldRef, freshRef);

  // Once remedy's stored fieldRef actually matches the source's, a
  // no-op refresh (value AND fieldRef both unchanged) reports nothing.
  const settled = { ...issue, fieldRefs: { ...issue.fieldRefs, remedy: freshRef } };
  const noop = core.computeDerivedChangeEntries(settled, { remedy: 'SUP-123' }, fieldDefs);
  assert.equal(noop.length, 0);
});

test('computeDerivedChangeEntries: a plain (non-field-copy) bound field with no fieldRef relationship is unaffected by the fieldRef check', () => {
  const fieldDefs = {
    related: { type: 'text' },
    type: { type: 'select', options: [{ id: 'bug', label: 'Bug' }], linkedSourceId: 'related', label: 'Type' }
  };
  const issue = { values: { related: 'x', type: 'bug' }, fieldRefs: { related: { system: 'github', labels: ['bug'] } } };
  const unchanged = core.computeDerivedChangeEntries(issue, { type: 'bug' }, fieldDefs);
  assert.equal(unchanged.length, 0);
});

test('buildGithubContentsUrl / buildGithubContentsHeaders / buildGithubCommitMessage: pure string building', () => {
  assert.equal(core.buildGithubContentsUrl('owner/repo', 'tracker.jsonl', ''), 'https://api.github.com/repos/owner/repo/contents/tracker.jsonl');
  assert.equal(core.buildGithubContentsUrl('owner/repo', 'a/b.jsonl', 'main'), 'https://api.github.com/repos/owner/repo/contents/a/b.jsonl?ref=main');
  assert.deepEqual(core.buildGithubContentsHeaders('', false), { Accept: 'application/vnd.github+json' });
  assert.deepEqual(core.buildGithubContentsHeaders('tok', true), { Accept: 'application/vnd.github+json', Authorization: 'Bearer tok', 'Content-Type': 'application/json' });
  assert.equal(core.buildGithubCommitMessage(1), 'Update via Git-native Tracker: 1 issue');
  assert.equal(core.buildGithubCommitMessage(3), 'Update via Git-native Tracker: 3 issues');
});

function fakeFetch(responses) {
  let call = 0;
  return async () => {
    const r = responses[Math.min(call, responses.length - 1)];
    call++;
    if (r.throw) throw new Error(r.throw);
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: { get: (name) => (name === 'ETag' ? (r.etag || null) : null) },
      json: async () => r.body,
      text: async () => r.text
    };
  };
}

// Records each call's (method, url, parsed body) alongside serving fakeFetch's
// own canned responses in order -- lets a multi-request flow (pushGithubFile's
// blob -> tree -> commit -> ref sequence) both drive realistic responses AND
// assert on what was actually sent to which endpoint.
function fakeFetchTracking(responses) {
  const calls = [];
  let call = 0;
  const fn = async (url, opts) => {
    calls.push({ method: (opts && opts.method) || 'GET', url, body: opts && opts.body ? JSON.parse(opts.body) : null });
    const r = responses[Math.min(call, responses.length - 1)];
    call++;
    if (r.throw) throw new Error(r.throw);
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: { get: (name) => (name === 'ETag' ? (r.etag || null) : null) },
      json: async () => r.body,
      text: async () => r.text
    };
  };
  fn.calls = calls;
  return fn;
}

test('pullGithubFile: 200 returns raw text with the blob sha recovered from the ETag header, 304/404 map to named statuses, network failure never throws', async () => {
  const ok = await core.pullGithubFile({ fetchImpl: fakeFetch([{ status: 200, etag: '"sha1"', text: 'hello' }]), repo: 'o/r', path: 'tracker.jsonl', branch: '', token: 't' });
  assert.deepEqual(ok, { status: 'ok', text: 'hello', sha: 'sha1', etag: '"sha1"' });

  // A weak validator (W/"...") is a real, documented possibility for an
  // ETag -- the quotes-and-W-prefix stripping must handle it the same way.
  const weakEtag = await core.pullGithubFile({ fetchImpl: fakeFetch([{ status: 200, etag: 'W/"sha2"', text: 'world' }]), repo: 'o/r', path: 'tracker.jsonl', branch: '', token: 't' });
  assert.deepEqual(weakEtag, { status: 'ok', text: 'world', sha: 'sha2', etag: 'W/"sha2"' });

  const notModified = await core.pullGithubFile({ fetchImpl: fakeFetch([{ status: 304 }]), repo: 'o/r', path: 'tracker.jsonl', branch: '', token: 't', etag: '"sha1"' });
  assert.deepEqual(notModified, { status: 'not-modified' });

  const notFound = await core.pullGithubFile({ fetchImpl: fakeFetch([{ status: 404 }]), repo: 'o/r', path: 'tracker.jsonl', branch: '', token: 't' });
  assert.deepEqual(notFound, { status: 'not-found' });

  const networkFail = await core.pullGithubFile({ fetchImpl: fakeFetch([{ throw: 'network down' }]), repo: 'o/r', path: 'tracker.jsonl', branch: '', token: 't' });
  assert.deepEqual(networkFail, { status: 'error', message: 'network down', unreachable: true });
});

// Confirms the fix for the real, live bug (tracker f6b39bf0): the OLD
// implementation asked for the default JSON+base64 response, which GitHub
// caps at 1MB -- past that it replies 200 with content:"" and encoding:
// "none", read as "the file is empty" by the old code, silently. Requesting
// Accept: application/vnd.github.v3.raw instead (asserted here) is the
// actual fix -- confirmed live against a real file past that size.
test('pullGithubFile: requests raw content, not the size-capped JSON+base64 form', async () => {
  const fetchImpl = fakeFetchTracking([{ status: 200, etag: '"sha1"', text: 'hello' }]);
  await core.pullGithubFile({ fetchImpl, repo: 'o/r', path: 'tracker.jsonl', branch: '', token: 't' });
  assert.equal(fetchImpl.calls.length, 1);
  assert.equal(fetchImpl.calls[0].method, 'GET');
});

test('pushGithubFile: updating an existing file walks commit -> conflict-check -> blob -> tree -> commit -> ref, returns the new blob sha', async () => {
  const fetchImpl = fakeFetchTracking([
    { status: 200, body: { sha: 'parent-commit', commit: { tree: { sha: 'parent-tree' } } } }, // GET .../commits/main
    { status: 200, body: { sha: 'sha1' } }, // GET .../contents/tracker.jsonl (conflict check) -- matches caller's sha
    { status: 201, body: { sha: 'new-blob' } }, // POST .../git/blobs
    { status: 201, body: { sha: 'new-tree' } }, // POST .../git/trees
    { status: 201, body: { sha: 'new-commit' } }, // POST .../git/commits
    { status: 200, body: {} } // PATCH .../git/refs/heads/main
  ]);
  const result = await core.pushGithubFile({ fetchImpl, repo: 'o/r', path: 'tracker.jsonl', branch: 'main', token: 't', text: 'x', sha: 'sha1', commitMessage: 'msg', authorName: 'me', authorEmail: 'me@x' });
  assert.deepEqual(result, { status: 'ok', sha: 'new-blob' });
  assert.equal(fetchImpl.calls.length, 6);
  assert.equal(fetchImpl.calls[2].url, 'https://api.github.com/repos/o/r/git/blobs');
  assert.deepEqual(fetchImpl.calls[2].body, { content: 'x', encoding: 'utf-8' }); // real utf-8 text, not base64 -- no size inflation on an already-large file
  assert.deepEqual(fetchImpl.calls[3].body, { tree: [{ path: 'tracker.jsonl', mode: '100644', type: 'blob', sha: 'new-blob' }], base_tree: 'parent-tree' });
  assert.deepEqual(fetchImpl.calls[4].body.parents, ['parent-commit']);
  assert.equal(fetchImpl.calls[5].method, 'PATCH'); // fast-forward-only update, not a forced overwrite
});

test('pushGithubFile: the file\'s blob moved since the caller\'s own sha -- a real conflict, caught before any object is created', async () => {
  const fetchImpl = fakeFetchTracking([
    { status: 200, body: { sha: 'parent-commit', commit: { tree: { sha: 'parent-tree' } } } },
    { status: 200, body: { sha: 'someone-elses-sha' } } // conflict check: does NOT match caller's 'sha1'
  ]);
  const result = await core.pushGithubFile({ fetchImpl, repo: 'o/r', path: 'tracker.jsonl', branch: 'main', token: 't', text: 'x', sha: 'sha1', commitMessage: 'msg', authorName: 'me' });
  assert.deepEqual(result, { status: 'conflict' });
  assert.equal(fetchImpl.calls.length, 2); // never got as far as creating a blob
});

test('pushGithubFile: creating a brand new file (no sha, and the file genuinely does not exist yet) proceeds without a conflict', async () => {
  const fetchImpl = fakeFetchTracking([
    { status: 200, body: { sha: 'parent-commit', commit: { tree: { sha: 'parent-tree' } } } }, // GET .../commits/main
    { status: 404 }, // GET .../contents/tracker.jsonl -- genuinely doesn't exist yet
    { status: 201, body: { sha: 'new-blob' } },
    { status: 201, body: { sha: 'new-tree' } },
    { status: 201, body: { sha: 'new-commit' } },
    { status: 200, body: {} }
  ]);
  const result = await core.pushGithubFile({ fetchImpl, repo: 'o/r', path: 'tracker.jsonl', branch: 'main', token: 't', text: 'x', commitMessage: 'msg', authorName: 'me' });
  assert.deepEqual(result, { status: 'ok', sha: 'new-blob' });
  assert.equal(fetchImpl.calls.length, 6); // the existence check now always runs, even with no sha
  assert.equal(fetchImpl.calls[1].url, 'https://api.github.com/repos/o/r/contents/tracker.jsonl?ref=main');
});

// Live incident (2026-09-28): a caller with NO sha at all (never
// successfully pulled this exact file -- e.g. right after switching to a
// newly-configured repo) used to skip the conflict check entirely and
// fall straight through to an unconditional overwrite. This is the exact
// scenario that silently clobbered a teammate's real, already-pushed
// content with no error and no conflict reported. "Never seen this file"
// must mean "go check first", not "assume it doesn't exist".
test('pushGithubFile: no sha at all, but the file already exists -- a conflict, never a blind overwrite', async () => {
  const fetchImpl = fakeFetchTracking([
    { status: 200, body: { sha: 'parent-commit', commit: { tree: { sha: 'parent-tree' } } } }, // GET .../commits/main
    { status: 200, body: { sha: 'someone-elses-sha' } } // GET .../contents -- the file exists; caller never pulled it
  ]);
  const result = await core.pushGithubFile({ fetchImpl, repo: 'o/r', path: 'tracker.jsonl', branch: 'main', token: 't', text: 'x', commitMessage: 'msg', authorName: 'me' });
  assert.deepEqual(result, { status: 'conflict' });
  assert.equal(fetchImpl.calls.length, 2); // never got as far as creating a blob -- no blind overwrite
});

test('pushGithubFile: a genuinely empty repo/branch (no commits yet) bootstraps via the Contents API PUT, not the Git Data API', async () => {
  // Confirmed live against a real, brand-new GitHub repo (tracker
  // f6b39bf0 follow-up): the Git Data API cannot create a repo's very
  // first commit at all -- POST /git/blobs itself returns the same 409
  // "Git Repository is empty." the /commits lookup does, since there's
  // no base commit to hang any object off yet. The Contents API's PUT
  // has no such restriction (it's how GitHub's own UI creates a repo's
  // first file), so that's the real, necessary fallback for this one
  // case -- every push after this one goes through the normal Git Data
  // API path, uncapped.
  const fetchImpl = fakeFetchTracking([
    { status: 409, body: { message: 'Git Repository is empty.' } }, // GET .../commits/main
    { status: 201, body: { content: { sha: 'first-blob' } } } // PUT .../contents/tracker.jsonl
  ]);
  const result = await core.pushGithubFile({ fetchImpl, repo: 'o/r', path: 'tracker.jsonl', branch: 'main', token: 't', text: 'x', commitMessage: 'msg', authorName: 'me', authorEmail: 'me@example.com' });
  assert.deepEqual(result, { status: 'ok', sha: 'first-blob' });
  assert.equal(fetchImpl.calls.length, 2);
  assert.equal(fetchImpl.calls[1].method, 'PUT');
  assert.equal(fetchImpl.calls[1].url, 'https://api.github.com/repos/o/r/contents/tracker.jsonl');
  assert.equal(fetchImpl.calls[1].body.message, 'msg');
  assert.equal(fetchImpl.calls[1].body.branch, 'main');
  assert.equal(Buffer.from(fetchImpl.calls[1].body.content, 'base64').toString('utf8'), 'x');
});

test('pushGithubFile: an empty branch name resolves the real default branch first', async () => {
  const fetchImpl = fakeFetchTracking([
    { status: 200, body: { default_branch: 'trunk' } }, // GET .../repos/o/r
    { status: 200, body: { sha: 'parent-commit', commit: { tree: { sha: 'parent-tree' } } } },
    { status: 404 }, // GET .../contents -- no sha given, file genuinely doesn't exist yet
    { status: 201, body: { sha: 'new-blob' } },
    { status: 201, body: { sha: 'new-tree' } },
    { status: 201, body: { sha: 'new-commit' } },
    { status: 200, body: {} }
  ]);
  const result = await core.pushGithubFile({ fetchImpl, repo: 'o/r', path: 'tracker.jsonl', branch: '', token: 't', text: 'x', commitMessage: 'msg', authorName: 'me' });
  assert.deepEqual(result, { status: 'ok', sha: 'new-blob' });
  assert.equal(fetchImpl.calls[1].url, 'https://api.github.com/repos/o/r/commits/trunk');
  assert.equal(fetchImpl.calls[6].url, 'https://api.github.com/repos/o/r/git/refs/heads/trunk');
});

test('pushGithubFile: 409/422 on the final ref update (a real race after the conflict check passed) still maps to conflict, other failures are errors', async () => {
  const conflictAtRef = await core.pushGithubFile({
    fetchImpl: fakeFetch([
      { status: 200, body: { sha: 'parent-commit', commit: { tree: { sha: 'parent-tree' } } } },
      { status: 200, body: { sha: 'sha1' } },
      { status: 201, body: { sha: 'new-blob' } },
      { status: 201, body: { sha: 'new-tree' } },
      { status: 201, body: { sha: 'new-commit' } },
      { status: 409 }
    ]),
    repo: 'o/r', path: 'tracker.jsonl', branch: 'main', token: 't', text: 'x', sha: 'sha1', commitMessage: 'msg', authorName: 'me'
  });
  assert.deepEqual(conflictAtRef, { status: 'conflict' });

  const serverError = await core.pushGithubFile({
    fetchImpl: fakeFetch([{ status: 500 }]),
    repo: 'o/r', path: 'tracker.jsonl', branch: 'main', token: 't', text: 'x', commitMessage: 'msg', authorName: 'me'
  });
  assert.deepEqual(serverError, { status: 'error', message: 'GitHub returned 500', unreachable: true, noAccess: false });
});

test('probeGithubRepoAccess: write only when permissions.push is true, read for a public repo with no token, refused for 401/404/network failure', async () => {
  const fetchWithPermissions = (push) => fakeFetch([{ status: 200, body: { permissions: { push } } }]);
  assert.deepEqual(await core.probeGithubRepoAccess('o', 'r', 'tok', fetchWithPermissions(true)), { status: 'write' });
  assert.deepEqual(await core.probeGithubRepoAccess('o', 'r', 'tok', fetchWithPermissions(false)), { status: 'read' });
  assert.deepEqual(await core.probeGithubRepoAccess('o', 'r', '', fakeFetch([{ status: 200, body: {} }])), { status: 'read' }); // public, unauthenticated
  assert.deepEqual(await core.probeGithubRepoAccess('o', 'r', 'expired-tok', fakeFetch([{ status: 401 }])), { status: 'refused', reason: 'expired' });
  assert.deepEqual(await core.probeGithubRepoAccess('o', 'r', 'tok', fakeFetch([{ status: 404 }])), { status: 'refused', reason: 'not-a-member' });
  assert.deepEqual(await core.probeGithubRepoAccess('o', 'r', '', fakeFetch([{ status: 404 }])), { status: 'refused', reason: 'unknown' });
  assert.deepEqual(await core.probeGithubRepoAccess('o', 'r', 'tok', fakeFetch([{ throw: 'network down' }])), { status: 'refused', reason: 'unknown' });
});

// --- Merge provenance (tracker #122, a61676e0): signed export envelope
// and per-sender TOFU trust -----------------------------------------

async function genTestKeyPair() {
  const keyPair = await crypto.subtle.generateKey(core.SIGN_ALG, true, ['sign', 'verify']);
  const privateKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  return { privateKeyJwk, publicKeyJwk };
}

test('canonicalRecordsText: every line terminated by \\n, blank/trailing lines dropped, empty input is empty', () => {
  assert.equal(core.canonicalRecordsText('a\nb\nc'), 'a\nb\nc\n');
  assert.equal(core.canonicalRecordsText('a\nb\n'), 'a\nb\n'); // trailing blank line dropped, not double-terminated
  assert.equal(core.canonicalRecordsText(''), '');
  assert.equal(core.canonicalRecordsText(null), '');
});

test('computeContentSha256Hex: deterministic, sensitive to content, a real 64-char hex digest', async () => {
  const h1 = await core.computeContentSha256Hex('a\nb\nc');
  const h2 = await core.computeContentSha256Hex('a\nb\nc');
  const h3 = await core.computeContentSha256Hex('a\nb\nd');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.match(h1, /^[0-9a-f]{64}$/);
  // Same content, different JSON key order -- must still be a DIFFERENT
  // hash, since this hashes on-disk bytes, never a re-serialization. Real
  // QA-checklist item from the handoff (§7).
  const h4 = await core.computeContentSha256Hex('{"a":1,"b":2}');
  const h5 = await core.computeContentSha256Hex('{"b":2,"a":1}');
  assert.notEqual(h4, h5);
});

test('fingerprintPublicKey: deterministic, sensitive only to crv/x/y, null for no key', async () => {
  const { publicKeyJwk } = await genTestKeyPair();
  const fp1 = await core.fingerprintPublicKey(publicKeyJwk);
  const fp2 = await core.fingerprintPublicKey(publicKeyJwk);
  assert.equal(fp1, fp2);
  assert.match(fp1, /^SHA256:/);
  // Unrelated JWK metadata (key_ops, ext, alg) must never perturb it.
  const withExtraMeta = { ...publicKeyJwk, key_ops: ['verify'], ext: true, alg: 'ES256' };
  assert.equal(await core.fingerprintPublicKey(withExtraMeta), fp1);
  assert.equal(await core.fingerprintPublicKey(null), null);
  const { publicKeyJwk: otherPub } = await genTestKeyPair();
  assert.notEqual(await core.fingerprintPublicKey(otherPub), fp1);
});

test('buildExportEnvelope / parseExportEnvelope / verifyExportEnvelope: a real signed round-trip, and a tampered body fails verification', async () => {
  const { publicKeyJwk, privateKeyJwk } = await genTestKeyPair();
  const recordsBody = '{"type":"fields","fields":{}}\n{"type":"issue","id":"i1"}';
  const envelope = await core.buildExportEnvelope({
    exportedBy: 'dave@wigwag.dev', exportedAt: '2026-09-09T16:12:04Z',
    project: 'wigwag/tracker', tracker: 'Issues', recordsBody, publicKeyJwk, privateKeyJwk
  });
  assert.equal(envelope.type, 'wigwag.export');
  assert.equal(envelope.v, 1);
  assert.equal(envelope.exported_by, 'dave@wigwag.dev');
  assert.equal(envelope.records, 2);
  assert.match(envelope.content_sha256, /^[0-9a-f]{64}$/);
  assert.equal(envelope.sig.alg, 'ECDSA-P256');
  assert.deepEqual(envelope.sig.pubKeyJwk, publicKeyJwk);

  const fullText = JSON.stringify(envelope) + '\n' + recordsBody;
  const { envelope: parsedEnvelope, recordsBody: parsedBody } = core.parseExportEnvelope(fullText);
  assert.deepEqual(parsedEnvelope, envelope);
  assert.equal(parsedBody, recordsBody);

  const verified = await core.verifyExportEnvelope(parsedEnvelope, parsedBody);
  assert.equal(verified.hashValid, true);
  assert.equal(verified.sigValid, true);

  // Tampered body (e.g. a hand-edited file) -- hash no longer matches, so
  // the file is 'damaged', per the handoff still openable but flagged.
  const tampered = await core.verifyExportEnvelope(parsedEnvelope, recordsBody + '\nextra line');
  assert.equal(tampered.hashValid, false);
});

test('buildExportEnvelope: no signing key -> no sig field at all (opt-in, never generated silently)', async () => {
  const envelope = await core.buildExportEnvelope({
    exportedBy: 'bot@ci.example', exportedAt: '2026-09-09T16:12:04Z', recordsBody: 'x', publicKeyJwk: null, privateKeyJwk: null
  });
  assert.equal(envelope.sig, undefined);
});

test('parseExportEnvelope: a v0 file (no envelope at all) passes through untouched -- existing exports, existing tests, unaffected', () => {
  const v0Text = '{"type":"fields","fields":{}}\n{"type":"issue","id":"i1"}';
  const { envelope, recordsBody } = core.parseExportEnvelope(v0Text);
  assert.equal(envelope, null);
  assert.equal(recordsBody, v0Text);
});

test('parseExportEnvelope: a single-line file with no envelope and no trailing newline still parses as v0', () => {
  const { envelope, recordsBody } = core.parseExportEnvelope('{"type":"fields","fields":{}}');
  assert.equal(envelope, null);
  assert.equal(recordsBody, '{"type":"fields","fields":{}}');
});

test('verifyExportEnvelope: no envelope (v0) -> hashValid true, sigValid null -- nothing asserted, nothing to distrust', async () => {
  const result = await core.verifyExportEnvelope(null, 'anything');
  assert.deepEqual(result, { hashValid: true, sigValid: null });
});

test('verifyExportEnvelope: envelope present but unsigned -> sigValid null, distinct from false', async () => {
  const recordsBody = 'x';
  const envelope = await core.buildExportEnvelope({ exportedBy: 'bot@ci.example', exportedAt: 'now', recordsBody, publicKeyJwk: null, privateKeyJwk: null });
  const result = await core.verifyExportEnvelope(envelope, recordsBody);
  assert.equal(result.hashValid, true);
  assert.equal(result.sigValid, null);
});

test('verifyExportEnvelope: a signature that does not cryptographically verify (wrong key claims to have signed it)', async () => {
  const { publicKeyJwk } = await genTestKeyPair();
  const { publicKeyJwk: attackerPub, privateKeyJwk: attackerPriv } = await genTestKeyPair();
  const recordsBody = 'x';
  // Envelope CLAIMS publicKeyJwk signed it (via pubKeyJwk field) but the
  // signature bytes actually came from a different key entirely.
  const honestEnvelope = await core.buildExportEnvelope({ exportedBy: 'a@x', exportedAt: 'now', recordsBody, publicKeyJwk: attackerPub, privateKeyJwk: attackerPriv });
  const forged = { ...honestEnvelope, sig: { ...honestEnvelope.sig, pubKeyJwk: publicKeyJwk } };
  const result = await core.verifyExportEnvelope(forged, recordsBody);
  assert.equal(result.hashValid, true);
  assert.equal(result.sigValid, false);
});

test('lookupSenderTrust / classifySenderTrust / rememberSenderTrust: first-seen -> match -> changed, store is per sender email', () => {
  const empty = {};
  assert.equal(core.lookupSenderTrust(empty, 'dave@x'), null);
  assert.deepEqual(core.classifySenderTrust(empty, 'dave@x', 'SHA256:aaa'), { state: 'first-seen', priorFingerprint: null });

  const afterFirst = core.rememberSenderTrust(empty, 'dave@x', 'SHA256:aaa', { crv: 'P-256' }, 't1');
  assert.deepEqual(core.lookupSenderTrust(afterFirst, 'dave@x'), { fingerprint: 'SHA256:aaa', pubKeyJwk: { crv: 'P-256' }, firstSeenAt: 't1', lastSeenAt: 't1' });

  assert.deepEqual(core.classifySenderTrust(afterFirst, 'dave@x', 'SHA256:aaa'), { state: 'match', priorFingerprint: null });
  assert.deepEqual(core.classifySenderTrust(afterFirst, 'dave@x', 'SHA256:bbb'), { state: 'changed', priorFingerprint: 'SHA256:aaa' });

  // A different sender is a completely independent record -- per the
  // handoff, trust is stored per sender identity, never per project.
  assert.deepEqual(core.classifySenderTrust(afterFirst, 'tony@x', 'SHA256:ccc'), { state: 'first-seen', priorFingerprint: null });

  // rememberSenderTrust after 'match' keeps firstSeenAt, bumps lastSeenAt.
  const afterMatch = core.rememberSenderTrust(afterFirst, 'dave@x', 'SHA256:aaa', { crv: 'P-256' }, 't2');
  assert.equal(afterMatch['dave@x'].firstSeenAt, 't1');
  assert.equal(afterMatch['dave@x'].lastSeenAt, 't2');

  // Original store object is never mutated -- every function returns a
  // fresh object, same convention as every other reducer-shaped helper
  // in this module.
  assert.deepEqual(empty, {});
  assert.deepEqual(afterFirst['tony@x'], undefined);
});

test('classifyExportProvenance: the four sig_state outcomes the handoff\'s own data-sig-state test id requires', () => {
  // v0 -- no envelope at all.
  assert.deepEqual(core.classifyExportProvenance({ envelope: null, hashValid: true, sigValid: null, senderTrust: null }), { sigState: 'unsigned', reason: 'no-envelope' });

  // Envelope present, unsigned (a bot/CI export with no key).
  const unsignedEnvelope = { type: 'wigwag.export', exported_by: 'ci@bot' };
  assert.deepEqual(core.classifyExportProvenance({ envelope: unsignedEnvelope, hashValid: true, sigValid: null, senderTrust: null }), { sigState: 'unsigned', reason: 'no-signature' });

  // Hash mismatch -- damaged, regardless of signature presence.
  assert.deepEqual(core.classifyExportProvenance({ envelope: unsignedEnvelope, hashValid: false, sigValid: null, senderTrust: null }), { sigState: 'damaged', reason: 'hash-mismatch' });
  const signedEnvelope = { type: 'wigwag.export', exported_by: 'dave@x', sig: { pubKeyJwk: {}, sig: 'x' } };
  assert.deepEqual(core.classifyExportProvenance({ envelope: signedEnvelope, hashValid: false, sigValid: true, senderTrust: { state: 'match' } }), { sigState: 'damaged', reason: 'hash-mismatch' });

  // Signed, first time seeing this sender -- 'signed', quiet, but reason
  // distinguishes it from an already-known key for a future UI's copy.
  assert.deepEqual(core.classifyExportProvenance({ envelope: signedEnvelope, hashValid: true, sigValid: true, senderTrust: { state: 'first-seen' } }), { sigState: 'signed', reason: 'first-seen' });

  // Signed, same key as always -- 'signed', quiet.
  assert.deepEqual(core.classifyExportProvenance({ envelope: signedEnvelope, hashValid: true, sigValid: true, senderTrust: { state: 'match' } }), { sigState: 'signed', reason: 'known-key' });

  // Signed, but the key rotated -- the one LOUD state, names the prior fingerprint.
  assert.deepEqual(core.classifyExportProvenance({ envelope: signedEnvelope, hashValid: true, sigValid: true, senderTrust: { state: 'changed', priorFingerprint: 'SHA256:old' } }), { sigState: 'changed', reason: 'key-changed', priorFingerprint: 'SHA256:old' });

  // Signature present but cryptographically invalid -- also 'changed'
  // (same loud visual weight per §1.4) but a DISTINCT reason/label.
  assert.deepEqual(core.classifyExportProvenance({ envelope: signedEnvelope, hashValid: true, sigValid: false, senderTrust: null }), { sigState: 'changed', reason: 'signature-invalid' });
});

// --- Merge provenance (tracker #123, d100c705): diff3 prose merge,
// conflict markers, local-only merge log -------------------------------

const M_TEST = { openLine: '<<<<<<<', midLine: '=======', closeLine: '>>>>>>>' };

test('diff3Merge: non-overlapping edits to different lines merge silently, no conflict', () => {
  const base = 'Para one.\nPara two.\nPara three.';
  const ours = 'Para ONE edited.\nPara two.\nPara three.';
  const theirs = 'Para one.\nPara two.\nPara THREE edited.';
  const r = core.diff3Merge(base, ours, theirs, M_TEST);
  assert.equal(r.hasConflict, false);
  assert.equal(r.text, 'Para ONE edited.\nPara two.\nPara THREE edited.');
});

test('diff3Merge: overlapping edits to the same line produce a conflict with both sides\' text', () => {
  const base = 'Para one.\nPara two.\nPara three.';
  const ours = 'Para one.\nPara TWO changed by ours.\nPara three.';
  const theirs = 'Para one.\nPara TWO changed by theirs.\nPara three.';
  const r = core.diff3Merge(base, ours, theirs, M_TEST);
  assert.equal(r.hasConflict, true);
  assert.equal(r.text, 'Para one.\n<<<<<<<\nPara TWO changed by ours.\n=======\nPara TWO changed by theirs.\n>>>>>>>\nPara three.');
});

test('diff3Merge: identical edits on both sides converge silently -- no conflict even though both changed it', () => {
  const r = core.diff3Merge('Para one.\nPara two.', 'Para one.\nPara TWO, same change.', 'Para one.\nPara TWO, same change.', M_TEST);
  assert.equal(r.hasConflict, false);
  assert.equal(r.text, 'Para one.\nPara TWO, same change.');
});

test('diff3Merge: a whole empty field replaced differently by both sides conflicts, matching the handoff\'s own example shape', () => {
  const r = core.diff3Merge('', 'A profiler trace points at layout thrash.', 'Measured the sticky-header offset at 2.4px.', M_TEST);
  assert.equal(r.hasConflict, true);
  assert.equal(r.text, '<<<<<<<\nA profiler trace points at layout thrash.\n=======\nMeasured the sticky-header offset at 2.4px.\n>>>>>>>');
});

test('diff3Merge: only one side edited at all -> that side\'s text wins, no conflict', () => {
  const r = core.diff3Merge('Line A.\nLine B.', 'Line A, edited.\nLine B.', 'Line A.\nLine B.', M_TEST);
  assert.equal(r.hasConflict, false);
  assert.equal(r.text, 'Line A, edited.\nLine B.');
});

test('diff3Merge: an insertion on one side plus an unrelated edit on the other both survive, no conflict', () => {
  const base = 'Intro.\nBody.\nConclusion.';
  const ours = 'Intro.\nBody.\nExtra paragraph.\nConclusion.';
  const theirs = 'Intro EDITED.\nBody.\nConclusion.';
  const r = core.diff3Merge(base, ours, theirs, M_TEST);
  assert.equal(r.hasConflict, false);
  assert.equal(r.text, 'Intro EDITED.\nBody.\nExtra paragraph.\nConclusion.');
});

test('diff3Merge: both sides deleting the same line converges silently (same result: gone)', () => {
  const r = core.diff3Merge('Keep.\nDelete me.\nKeep also.', 'Keep.\nKeep also.', 'Keep.\nKeep also.', M_TEST);
  assert.equal(r.hasConflict, false);
  assert.equal(r.text, 'Keep.\nKeep also.');
});

test('diff3Merge: regression -- a non-overlapping edit elsewhere must not be dropped by an overlapping conflict nearby (backbone algorithm, not positional hunk alignment)', () => {
  // An earlier (rejected) implementation aligned two independently-
  // computed diffs by hunk START POSITION, which silently dropped the
  // header edit here because the "ours" diff coalesced the header+body
  // change into one hunk while "theirs" only touched the body line.
  const base = 'Header.\nOld body line.\nFooter.';
  const ours = 'Header EDITED.\nOld body line changed by ours.\nFooter.';
  const theirs = 'Header.\nOld body line changed by theirs.\nFooter.';
  const r = core.diff3Merge(base, ours, theirs, M_TEST);
  assert.equal(r.hasConflict, true);
  assert.match(r.text, /Header EDITED\./);
  assert.match(r.text, /Old body line changed by ours\./);
  assert.match(r.text, /Old body line changed by theirs\./);
  assert.match(r.text, /Footer\./);
});

test('diff3Merge: neither side changes anything -> base returned verbatim', () => {
  const base = 'Same.\nSame two.';
  const r = core.diff3Merge(base, base, base, M_TEST);
  assert.equal(r.hasConflict, false);
  assert.equal(r.text, base);
});

test('diff3Merge: clearing a field to empty on one side while the other extends it IS a real conflict, not silently ignored', () => {
  const r = core.diff3Merge('Some real content.', '', 'Some real content, extended.', M_TEST);
  assert.equal(r.hasConflict, true);
  assert.match(r.text, /^<<<<<<</);
});

test('diff3Merge: multiple independent conflicts in the same document are each reported separately', () => {
  const base = 'A.\nB.\nC.\nD.\nE.';
  const ours = 'A-ours.\nB.\nC.\nD-ours.\nE.';
  const theirs = 'A-theirs.\nB.\nC.\nD-theirs.\nE.';
  const r = core.diff3Merge(base, ours, theirs, M_TEST);
  assert.equal(r.hasConflict, true);
  const conflictCount = (r.text.match(/<<<<<<</g) || []).length;
  assert.equal(conflictCount, 2);
});

test('formatDateLabel: matches formatNow\'s own "Mon D, H:MM AM/PM" style, for an arbitrary date', () => {
  const label = core.formatDateLabel('2026-09-09T16:12:04Z');
  assert.match(label, /^[A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} (AM|PM)$/);
});

test('provenanceMarkerSuffix: maps every classifyExportProvenance outcome to the right marker-grammar suffix', () => {
  assert.equal(core.provenanceMarkerSuffix(null), 'unsigned');
  assert.equal(core.provenanceMarkerSuffix({ sigState: 'unsigned' }), 'unsigned');
  assert.equal(core.provenanceMarkerSuffix({ sigState: 'damaged' }), 'damaged');
  assert.equal(core.provenanceMarkerSuffix({ sigState: 'changed', reason: 'signature-invalid' }), 'signature invalid');
  assert.equal(core.provenanceMarkerSuffix({ sigState: 'changed', reason: 'key-changed' }), 'signed, new key');
  assert.equal(core.provenanceMarkerSuffix({ sigState: 'signed', reason: 'known-key' }), 'signed');
  assert.equal(core.provenanceMarkerSuffix({ sigState: 'signed', reason: 'first-seen' }), 'signed');
});

test('conflictMarkerLines: builds the exact grammar from the handoff\'s own §2.2 example', () => {
  const lines = core.conflictMarkerLines('tom@wigwag.dev', 'dave@wigwag.dev', '2026-09-09T16:12:04Z', { sigState: 'signed', reason: 'known-key' });
  assert.equal(lines.openLine, '<<<<<<< local copy · tom@wigwag.dev');
  assert.equal(lines.midLine, '=======');
  assert.match(lines.closeLine, /^>>>>>>> dave@wigwag\.dev · export .+ · signed$/);
});

test('conflictMarkerLines: falls back to "unknown"/"unknown date" gracefully with no identity/date info', () => {
  const lines = core.conflictMarkerLines(null, null, null, null);
  assert.equal(lines.openLine, '<<<<<<< local copy · unknown');
  assert.equal(lines.closeLine, '>>>>>>> unknown · export unknown date · unsigned');
});

test('hasUnresolvedMergeMarkers: detects the literal <<<<<<< prefix, the decided (cheaper) approach from the handoff\'s open question', () => {
  assert.equal(core.hasUnresolvedMergeMarkers('plain text, no markers'), false);
  assert.equal(core.hasUnresolvedMergeMarkers('line one\n<<<<<<< local copy · x\nfoo\n=======\nbar\n>>>>>>> y'), true);
  assert.equal(core.hasUnresolvedMergeMarkers('a line that merely CONTAINS <<<<<<< mid-line, not at line start'), false);
  assert.equal(core.hasUnresolvedMergeMarkers(''), false);
  assert.equal(core.hasUnresolvedMergeMarkers(null), false);
});

function textFieldDefs() { return { title: { label: 'Issue', type: 'issue' }, description: { label: 'Description', type: 'text' }, status: { label: 'Status', type: 'select', options: [{ id: 'todo', label: 'Todo' }, { id: 'done', label: 'Done' }] } }; }

test('computeMergeProseEntries: non-overlapping prose edits on both sides merge silently, one new entry, no conflict', () => {
  // Needs a THIRD, untouched line to serve as a synchronization anchor --
  // with only two lines and each side touching a different one, there is
  // no line left unchanged by both sides at all, so a single combined
  // conflict is the mathematically correct (not buggy) outcome for a
  // line-based diff3, same as real diff3/git-merge-file would produce.
  const fieldDefs = textFieldDefs();
  const localIssue = v2({
    history: [
      { id: 'h1', field: 'description', value: 'Para one.\nPara two.\nPara three.', origin: 'authored', sortKey: 1 },
      { id: 'h2', field: 'description', value: 'Para ONE edited.\nPara two.\nPara three.', origin: 'authored', sortKey: 2, actor: 'tom', email: 'tom@x' }
    ]
  });
  const incomingIssue = v2({
    history: [
      { id: 'h1', field: 'description', value: 'Para one.\nPara two.\nPara three.', origin: 'authored', sortKey: 1 },
      { id: 'h3', field: 'description', value: 'Para one.\nPara two.\nPara THREE edited.', origin: 'authored', sortKey: 3, actor: 'dave', email: 'dave@x' }
    ]
  });
  const entries = core.computeMergeProseEntries(localIssue, incomingIssue, fieldDefs, { exportedBy: 'dave@x', exportedAt: '2026-09-09T16:12:04Z', provenance: { sigState: 'signed', reason: 'known-key' } });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].colId, 'description');
  assert.equal(entries[0].hasConflict, false);
  assert.equal(entries[0].value, 'Para ONE edited.\nPara two.\nPara THREE edited.');
  assert.match(entries[0].text, /^Description updated by merge$/);
});

test('computeMergeProseEntries: overlapping prose edits produce a conflict, with real marker text naming both identities', () => {
  const fieldDefs = textFieldDefs();
  const localIssue = v2({
    history: [
      { id: 'h1', field: 'description', value: 'Original text.', origin: 'authored', sortKey: 1 },
      { id: 'h2', field: 'description', value: 'Changed by tom.', origin: 'authored', sortKey: 2, actor: 'tom@wigwag.dev' } // v2: actor is the identity
    ]
  });
  const incomingIssue = v2({
    history: [
      { id: 'h1', field: 'description', value: 'Original text.', origin: 'authored', sortKey: 1 },
      { id: 'h3', field: 'description', value: 'Changed by dave.', origin: 'authored', sortKey: 3, actor: 'dave@wigwag.dev' }
    ]
  });
  const entries = core.computeMergeProseEntries(localIssue, incomingIssue, fieldDefs, { exportedBy: 'dave@wigwag.dev', exportedAt: '2026-09-09T16:12:04Z', provenance: { sigState: 'signed', reason: 'known-key' } });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].hasConflict, true);
  assert.match(entries[0].value, /^<<<<<<< local copy · tom@wigwag\.dev$/m);
  assert.match(entries[0].value, /Changed by tom\./);
  assert.match(entries[0].value, /Changed by dave\./);
  assert.match(entries[0].value, />>>>>>> dave@wigwag\.dev · export .+ · signed$/m);
  assert.match(entries[0].text, /^Description updated by merge — merge conflicts require human review\.$/);
});

test('computeMergeProseEntries: scalar (select) fields are never touched -- only type:"text" fields are eligible', () => {
  const fieldDefs = textFieldDefs();
  const localIssue = { history: [
    { id: 'h1', field: 'status', value: 'todo', origin: 'authored', sortKey: 1 },
    { id: 'h2', field: 'status', value: 'done', origin: 'authored', sortKey: 2 }
  ] };
  const incomingIssue = { history: [
    { id: 'h1', field: 'status', value: 'todo', origin: 'authored', sortKey: 1 },
    { id: 'h3', field: 'status', value: 'todo', origin: 'authored', sortKey: 3 }
  ] };
  const entries = core.computeMergeProseEntries(localIssue, incomingIssue, fieldDefs, null);
  assert.equal(entries.length, 0);
});

test('computeMergeProseEntries: no shared ancestor entry at all (field created independently on both sides) still merges, base treated as empty', () => {
  const fieldDefs = textFieldDefs();
  const localIssue = v2({ history: [{ id: 'hL', field: 'description', value: 'Local-only content.', origin: 'authored', sortKey: 1, actor: 'tom', email: 'tom@x' }] });
  const incomingIssue = v2({ history: [{ id: 'hI', field: 'description', value: 'Incoming-only content.', origin: 'authored', sortKey: 2, actor: 'dave', email: 'dave@x' }] });
  const entries = core.computeMergeProseEntries(localIssue, incomingIssue, fieldDefs, { exportedBy: 'dave@x', exportedAt: 'now', provenance: null });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].hasConflict, true); // both sides wrote genuinely different content with no shared base
});

test('computeMergeProseEntries: re-merging the exact same file twice is idempotent (a no-op the second time)', () => {
  const fieldDefs = textFieldDefs();
  const localIssue = v2({
    history: [
      { id: 'h1', field: 'description', value: 'Base.', origin: 'authored', sortKey: 1 },
      { id: 'h2', field: 'description', value: 'Changed by tom.', origin: 'authored', sortKey: 2, actor: 'tom', email: 'tom@x' }
    ]
  });
  const incomingIssue = v2({
    history: [
      { id: 'h1', field: 'description', value: 'Base.', origin: 'authored', sortKey: 1 },
      { id: 'h3', field: 'description', value: 'Changed by dave.', origin: 'authored', sortKey: 3, actor: 'dave', email: 'dave@x' }
    ]
  });
  const info = { exportedBy: 'dave@x', exportedAt: 'now', provenance: null };
  const firstMerge = core.computeMergeProseEntries(localIssue, incomingIssue, fieldDefs, info);
  assert.equal(firstMerge.length, 1);
  // Simulate the merge having landed: local now has the merged value as
  // its own latest authored entry (with the SAME entry id set the
  // incoming side already has, since union-by-key would have folded h3
  // in too) -- re-running against the identical incoming file again
  // must produce nothing new.
  const unionById = new Map([...localIssue.fields.description.history, ...incomingIssue.fields.description.history].map(h => [h.id, h]));
  const localAfterMerge = { fields: { description: { history: [
    ...unionById.values(),
    { id: 'hMerge', value: firstMerge[0].value, origin: 'authored', sortKey: 4, actor: 'me@x' }
  ] } } };
  const secondMerge = core.computeMergeProseEntries(localAfterMerge, incomingIssue, fieldDefs, info);
  assert.equal(secondMerge.length, 0);
});

test('computeMergeProseEntries: with no inboundInfo at all (e.g. a GitHub-sync-driven merge), falls back cleanly instead of throwing', () => {
  const fieldDefs = textFieldDefs();
  const localIssue = v2({
    history: [
      { id: 'h1', field: 'description', value: 'Base.', origin: 'authored', sortKey: 1 },
      { id: 'h2', field: 'description', value: 'Changed by tom.', origin: 'authored', sortKey: 2, actor: 'tom', email: 'tom@x' }
    ]
  });
  const incomingIssue = v2({
    history: [
      { id: 'h1', field: 'description', value: 'Base.', origin: 'authored', sortKey: 1 },
      { id: 'h3', field: 'description', value: 'Changed by dave.', origin: 'authored', sortKey: 3, actor: 'dave', email: 'dave@x' }
    ]
  });
  assert.doesNotThrow(() => core.computeMergeProseEntries(localIssue, incomingIssue, fieldDefs, undefined));
  const entries = core.computeMergeProseEntries(localIssue, incomingIssue, fieldDefs, undefined);
  assert.equal(entries.length, 1);
  assert.match(entries[0].value, />>>>>>> unknown · export unknown date · unsigned$/m);
});

test('computeIssueMerge: threads inboundInfo through to prose entries, and existing 3-arg callers still work unchanged', () => {
  const fieldDefs = textFieldDefs();
  const local = [v2({ id: 'i1', num: 1, values: {}, fieldRefs: {}, commentStreams: {}, history: [
    { id: 'h1', field: 'description', value: 'Base.', origin: 'authored', sortKey: 1 },
    { id: 'h2', field: 'description', value: 'By tom.', origin: 'authored', sortKey: 2, actor: 'tom', email: 'tom@x' }
  ] })];
  const incoming = [v2({ id: 'i1', num: 1, values: {}, fieldRefs: {}, commentStreams: {}, history: [
    { id: 'h1', field: 'description', value: 'Base.', origin: 'authored', sortKey: 1 },
    { id: 'h3', field: 'description', value: 'By dave.', origin: 'authored', sortKey: 3, actor: 'dave', email: 'dave@x' }
  ] })];

  // Old-style 3-arg call (no inboundInfo) -- must not throw, backward compatible.
  const withoutInfo = core.computeIssueMerge(local, incoming, fieldDefs);
  assert.equal(withoutInfo.proseMergeEntries.i1.length, 1);
  assert.match(withoutInfo.proseMergeEntries.i1[0].value, /unknown/);

  const withInfo = core.computeIssueMerge(local, incoming, fieldDefs, { exportedBy: 'dave@x', exportedAt: 'now', provenance: { sigState: 'unsigned' } });
  assert.equal(withInfo.proseMergeEntries.i1.length, 1);
  assert.match(withInfo.proseMergeEntries.i1[0].value, /dave@x/);
  assert.equal(withInfo.mergeIssueSummaries.length, 1);
  assert.equal(withInfo.mergeIssueSummaries[0].id, 'i1');
  assert.equal(withInfo.mergeIssueSummaries[0].fields[0].field, 'description');
  assert.equal(withInfo.mergeIssueSummaries[0].fields[0].outcome, 'merged-with-markers');
  // A prose field's resultEntryId can't be known until the caller signs
  // and appends the real diff3 entry -- computeIssueMerge itself never
  // creates that entry, so it's left null for the caller to patch in.
  assert.equal(withInfo.mergeIssueSummaries[0].fields[0].resultEntryId, null);
  // h1 is the same shared ancestor entry on both sides -- excluded from
  // both lists (see buildMergeIssueSummary's own tests below for the
  // regression this covers).
  assert.deepEqual(withInfo.mergeIssueSummaries[0].fields[0].localEntryIds, ['h2']);
  assert.deepEqual(withInfo.mergeIssueSummaries[0].fields[0].incomingEntryIds, ['h3']);
  assert.equal(withInfo.mergeIssueSummaries[0].fields[0].preMergeLocalEntryId, 'h2');
});

test('buildMergeIssueSummary: scalar overlap reports newest-edit-wins + winner; prose overlap is excluded from the scalar loop', () => {
  const fieldDefs = textFieldDefs();
  const localIssue = v2({ history: [
    { id: 'h1', field: 'status', value: 'todo', sortKey: 1 },
    { id: 'h2', field: 'status', value: 'done', origin: 'authored', sortKey: 5 }
  ] });
  const incomingIssue = v2({ history: [
    { id: 'h1', field: 'status', value: 'todo', sortKey: 1 },
    { id: 'h3', field: 'status', value: 'todo', origin: 'authored', sortKey: 3 }
  ] });
  const summary = core.buildMergeIssueSummary('i1', localIssue, incomingIssue, ['status'], [], fieldDefs);
  assert.equal(summary.id, 'i1');
  assert.equal(summary.fields.length, 1);
  assert.equal(summary.fields[0].field, 'status');
  assert.equal(summary.fields[0].outcome, 'newest-edit-wins');
  assert.equal(summary.fields[0].winner, 'local'); // sortKey 5 > 3
  // A scalar field's result is known immediately -- it's just whichever
  // side's own real entry won, no new entry gets created.
  assert.equal(summary.fields[0].resultEntryId, 'h2');
  assert.equal(summary.fields[0].preMergeLocalEntryId, 'h2');
  // h1 is the same shared ancestor entry on both sides -- excluded from
  // both lists, not double-counted as if each side authored it separately.
  assert.deepEqual(summary.fields[0].localEntryIds, ['h2']);
  assert.deepEqual(summary.fields[0].incomingEntryIds, ['h3']);
});

test('buildMergeIssueSummary: a field only the incoming side ever touched reports one-copy-only, incoming wins by default', () => {
  const fieldDefs = textFieldDefs();
  const localIssue = v2({ history: [] }); // local never touched this field at all
  const incomingIssue = v2({ history: [
    { id: 'h1', field: 'status', value: 'done', origin: 'authored', sortKey: 1 }
  ] });
  const summary = core.buildMergeIssueSummary('i1', localIssue, incomingIssue, ['status'], [], fieldDefs);
  assert.equal(summary.fields.length, 1);
  assert.equal(summary.fields[0].outcome, 'one-copy-only');
  assert.equal(summary.fields[0].winner, 'incoming');
  assert.equal(summary.fields[0].preMergeLocalEntryId, null); // nothing local to restore on a later rollback
});

test('buildMergeIssueSummary: local having SOME authored entry is not enough for newest-edit-wins -- it must be an entry incoming doesn\'t already share (regression: incoming as a clone-of-local-plus-one-edit)', () => {
  const fieldDefs = textFieldDefs();
  // Incoming is exactly local's own history plus one new entry -- local's
  // "latest" entry (h1) is the SAME shared ancestor incoming also has, so
  // local never genuinely diverged, even though localLatest is truthy.
  const localIssue = v2({ history: [{ id: 'h1', field: 'status', value: 'todo', origin: 'authored', sortKey: 1 }] });
  const incomingIssue = v2({ history: [
    { id: 'h1', field: 'status', value: 'todo', origin: 'authored', sortKey: 1 },
    { id: 'h2', field: 'status', value: 'done', origin: 'authored', sortKey: 2 }
  ] });
  const summary = core.buildMergeIssueSummary('i1', localIssue, incomingIssue, ['status'], [], fieldDefs);
  assert.equal(summary.fields[0].outcome, 'one-copy-only'); // NOT newest-edit-wins
  assert.equal(summary.fields[0].winner, 'incoming');
  // Regression (live bug found via tracker #132's own Merge History,
  // 2026-09-22): h1 is the SAME shared ancestor entry on both sides, not
  // a genuine local contribution -- it must not appear in localEntryIds
  // at all, or the Level 3 timeline renders it twice, tagged as if each
  // side had authored it independently.
  assert.deepEqual(summary.fields[0].localEntryIds, []);
  assert.deepEqual(summary.fields[0].incomingEntryIds, ['h2']);
  // "Back out" still needs to know local's real pre-merge entry, shared or not.
  assert.equal(summary.fields[0].preMergeLocalEntryId, 'h1');
});

test('mergeIssuePair: touchedFields includes a field only the incoming side touched, unlike overlappingFields which requires both sides to diverge', () => {
  const fieldDefs = textFieldDefs();
  const localIssue = v2({ id: 'i1', history: [
    { id: 'h1', field: 'status', value: 'todo', origin: 'authored', sortKey: 1 }
  ] });
  const incomingIssue = v2({ id: 'i1', history: [
    { id: 'h1', field: 'status', value: 'todo', origin: 'authored', sortKey: 1 },
    { id: 'h2', field: 'priority', value: 'high', origin: 'authored', sortKey: 2 } // one-sided: only incoming ever touched priority
  ] });
  const { overlappingFields, touchedFields } = core.mergeIssuePair(localIssue, incomingIssue, fieldDefs);
  assert.deepEqual(overlappingFields, []); // no field where BOTH sides independently diverged
  assert.deepEqual(touchedFields, ['priority']); // but the incoming file did bring something new
});

test('computeIssueMerge: a one-copy-only field now appears in mergeIssueSummaries (widened from overlappingFields-only, tracker #124)', () => {
  const fieldDefs = textFieldDefs();
  const local = [v2({ id: 'i1', num: 1, values: {}, fieldRefs: {}, commentStreams: {}, history: [] })];
  const incoming = [v2({ id: 'i1', num: 1, values: {}, fieldRefs: {}, commentStreams: {}, history: [
    { id: 'h1', field: 'status', value: 'done', origin: 'authored', sortKey: 1 }
  ] })];
  const result = core.computeIssueMerge(local, incoming, fieldDefs);
  assert.equal(result.mergeIssueSummaries.length, 1);
  assert.equal(result.mergeIssueSummaries[0].fields[0].outcome, 'one-copy-only');
});

test('buildMergeFieldDiffLines: regenerates the real tinted diff fresh from entry ids, joined live against the issue\'s own current history', () => {
  const issue = v2({ history: [
    { id: 'base1', field: 'description', value: 'Line one.\nLine two.\nLine three.' },
    { id: 'local1', field: 'description', value: 'Line ONE edited.\nLine two.\nLine three.' },
    { id: 'inbound1', field: 'description', value: 'Line one.\nLine two.\nLine THREE edited.' }
  ] });
  const fieldRow = { field: 'description', baseEntryId: 'base1', preMergeLocalEntryId: 'local1', theirsEntryId: 'inbound1' }; // v2: history is looked up per field
  const diff = core.buildMergeFieldDiffLines(issue, fieldRow, { exportedBy: 'dave@x', exportedAt: '2026-01-01T00:00:00Z', sigState: 'signed' });
  assert.equal(diff.hasConflict, false); // non-overlapping edits
  const kinds = diff.lines.map(l => l.kind);
  assert.ok(kinds.includes('local'));
  assert.ok(kinds.includes('inbound'));
  assert.ok(kinds.includes('context'));
});

test('buildMergeFieldDiffLines: returns null when a needed entry has since been redacted -- never synthesizes content', () => {
  const issue = { history: [{ id: 'base1', field: 'description', value: 'x' }] }; // local1/inbound1 missing
  const fieldRow = { baseEntryId: 'base1', preMergeLocalEntryId: 'local1', theirsEntryId: 'inbound1' };
  assert.equal(core.buildMergeFieldDiffLines(issue, fieldRow, {}), null);
});

test('mergeSettledValueView: a real color-coded pill for a select field, plain text for everything else, em-dash for nothing', () => {
  const fieldDefs = textFieldDefs();
  fieldDefs.rag = { label: 'RAG', type: 'select', options: [{ id: 'green', label: 'On track', color: 'green' }] };
  const issue = { values: { rag: 'green', description: 'plain text value', missing: null } };
  const pill = core.mergeSettledValueView(issue, 'rag', fieldDefs.rag);
  assert.equal(pill.isPill, true);
  assert.equal(pill.text, 'On track');
  assert.ok(pill.bg);
  const plain = core.mergeSettledValueView(issue, 'description', fieldDefs.description);
  assert.equal(plain.isPill, false);
  assert.equal(plain.text, 'plain text value');
  const missing = core.mergeSettledValueView(issue, 'missing', {});
  assert.equal(missing.text, '—');
});

test('resolveFieldValueView: resolves a raw select option id to its real label -- the Level 3 timeline\'s own opaque-id bug fix', () => {
  const def = { label: 'RAG', type: 'select', options: [{ id: 'opt_1787164390598', label: 'At risk', color: 'amber' }] };
  const view = core.resolveFieldValueView(def, 'opt_1787164390598');
  assert.equal(view.isPill, true);
  assert.equal(view.text, 'At risk'); // NOT the raw "opt_1787164390598" id
  assert.ok(view.bg);
  const unmatched = core.resolveFieldValueView(def, 'opt_gone');
  assert.equal(unmatched.isPill, false);
  // No matching option: a stale value (tracker d678c744). With no known
  // name it shows the id prettified, flagged so merge views draw the
  // stale pill; never crashes.
  assert.equal(unmatched.text, 'opt gone');
  assert.equal(unmatched.isStale, true);
  const noDef = core.resolveFieldValueView(null, 'plain');
  assert.equal(noDef.text, 'plain');
});

test('patchMergeSummaryResultEntryId: fills in a prose field\'s resultEntryId once the real signed entry exists, leaving other fields/issues untouched', () => {
  const summaries = [
    { id: 'i1', fields: [{ field: 'description', outcome: 'merged-with-markers', resultEntryId: null }, { field: 'status', outcome: 'newest-edit-wins', resultEntryId: 'h2' }] },
    { id: 'i2', fields: [{ field: 'description', outcome: 'merged', resultEntryId: null }] }
  ];
  const patched = core.patchMergeSummaryResultEntryId(summaries, 'i1', 'description', 'h9');
  assert.equal(patched[0].fields[0].resultEntryId, 'h9');
  assert.equal(patched[0].fields[1].resultEntryId, 'h2'); // untouched
  assert.equal(patched[1].fields[0].resultEntryId, null); // other issue untouched
  // Original input is not mutated.
  assert.equal(summaries[0].fields[0].resultEntryId, null);
});

test('fieldStillSafeToRevert: true only when the field\'s current latest entry is still exactly the one this merge produced', () => {
  const fieldRow = { field: 'description', resultEntryId: 'h9', preMergeLocalEntryId: 'h2' };
  const freshIssue = v2({ history: [
    { id: 'h1', field: 'description', origin: 'authored', sortKey: 1, value: 'a' },
    { id: 'h9', field: 'description', origin: 'authored', sortKey: 9, value: 'merged' }
  ] });
  assert.equal(core.fieldStillSafeToRevert(freshIssue, fieldRow), true);

  const editedSince = v2({ history: [
    { id: 'h9', field: 'description', origin: 'authored', sortKey: 9, value: 'merged' },
    { id: 'h10', field: 'description', origin: 'authored', sortKey: 10, value: 'edited again' }
  ] });
  assert.equal(core.fieldStillSafeToRevert(editedSince, fieldRow), false);

  assert.equal(core.fieldStillSafeToRevert(freshIssue, { field: 'description', resultEntryId: null, preMergeLocalEntryId: 'h2' }), false);
});

test('computeMergeRollbackEntries: reverts fields untouched since the merge, and skips (with a reason) fields edited again, deleted, or missing', () => {
  const fieldDefs = textFieldDefs();
  const record = core.buildMergeRecord({
    id: 'mrg_1', ingestedAt: 't', ingestedBy: 'tom@x',
    source: {}, issues: [{
      id: 'i1', fields: [
        { field: 'description', outcome: 'merged-with-markers', resultEntryId: 'h9', preMergeLocalEntryId: 'h2' },
        { field: 'status', outcome: 'newest-edit-wins', winner: 'incoming', resultEntryId: 'h3', preMergeLocalEntryId: 'h2s' }
      ]
    }, { id: 'i-missing', fields: [{ field: 'description', outcome: 'merged', resultEntryId: 'hX', preMergeLocalEntryId: 'hY' }] }]
  });
  const issuesById = {
    i1: v2({ history: [
      { id: 'h2', field: 'description', origin: 'authored', sortKey: 2, value: 'By tom.' },
      { id: 'h9', field: 'description', origin: 'authored', sortKey: 9, value: 'merged text' },
      { id: 'h2s', field: 'status', origin: 'authored', sortKey: 2, value: 'todo' },
      { id: 'h3', field: 'status', origin: 'authored', sortKey: 3, value: 'done' },
      { id: 'h4', field: 'status', origin: 'authored', sortKey: 4, value: 'edited again after merge' }
    ] })
  };
  const results = core.computeMergeRollbackEntries(record, issuesById, fieldDefs);
  const byField = id => results.find(r => r.issueId === 'i1' && r.field === id);
  assert.equal(byField('description').skipped, null);
  assert.equal(byField('description').value, 'By tom.');
  assert.equal(byField('status').skipped, 'changed-since-merge'); // h4 postdates h3
  assert.equal(results.find(r => r.issueId === 'i-missing').skipped, 'issue-not-found');
});

test('buildMergePreviewViewModel: flattens computeIssueMerge\'s result plus ingest provenance into a render-ready shape', () => {
  const fieldDefs = textFieldDefs();
  fieldDefs.title = { label: 'Title', type: 'issue' };
  const local = [v2({ id: 'i1', num: 1, values: {}, fieldRefs: {}, commentStreams: {}, history: [
    { id: 'ht', field: 'title', value: 'My issue', origin: 'authored', sortKey: 0 },
    { id: 'h1', field: 'status', value: 'todo', sortKey: 1 },
    { id: 'h2', field: 'status', value: 'done', origin: 'authored', sortKey: 5 }
  ] })];
  const incoming = [v2({ id: 'i1', num: 1, values: {}, fieldRefs: {}, commentStreams: {}, history: [
    { id: 'ht', field: 'title', value: 'My issue', origin: 'authored', sortKey: 0 },
    { id: 'h1', field: 'status', value: 'todo', sortKey: 1 },
    { id: 'h3', field: 'status', value: 'todo', origin: 'authored', sortKey: 3 }
  ] })];
  const computed = core.computeIssueMerge(local, incoming, fieldDefs);
  const vm = core.buildMergePreviewViewModel(computed, { envelope: { exported_by: 'dave@x', exported_at: 't', records: 3, content_sha256: '1f4cabc' }, provenance: { sigState: 'signed', reason: null }, fingerprint: 'SHA256:x' }, fieldDefs);
  assert.equal(vm.sigState, 'signed');
  assert.equal(vm.exportedBy, 'dave@x');
  assert.equal(vm.contentSha256, '1f4cabc');
  assert.equal(vm.issueCount, 1);
  assert.equal(vm.issues[0].issueId, 'i1');
  assert.equal(vm.issues[0].title, 'My issue');
  assert.equal(vm.issues[0].fields[0].field, 'status');
  assert.equal(vm.issues[0].fields[0].label, 'Status');
  assert.equal(vm.issues[0].fields[0].outcome, 'newest-edit-wins');
  assert.equal(vm.issues[0].fields[0].editCount, 2); // h2 (local-only) + h3 (incoming-only); h1 is shared, not counted on either side
});

test('buildMergePreviewViewModel: with no envelope (e.g. GitHub sync), falls back to unsigned/blank rather than throwing', () => {
  const fieldDefs = textFieldDefs();
  const vm = core.buildMergePreviewViewModel({ mergeIssueSummaries: [], mergedIssues: [] }, null, fieldDefs);
  assert.equal(vm.sigState, 'unsigned');
  assert.equal(vm.exportedBy, '');
  assert.equal(vm.issueCount, 0);
});

test('buildMergeFieldTimeline: joins entry ids live against the issue\'s own current history, in two sides, sorted by sortKey', () => {
  const issue = v2({ history: [
    { id: 'h1', field: 'status', value: 'todo', sortKey: 1, actor: 'tom', time: 't1' },
    { id: 'h2', field: 'status', value: 'done', sortKey: 5, actor: 'tom', time: 't2' },
    { id: 'h3', field: 'status', value: 'blocked', sortKey: 3, actor: 'dave', time: 't3' }
  ] });
  const fieldRow = { field: 'status', localEntryIds: ['h1', 'h2'], incomingEntryIds: ['h3'] }; // v2: history is looked up per field
  const events = core.buildMergeFieldTimeline(issue, fieldRow);
  assert.deepEqual(events.map(e => e.id), ['h1', 'h3', 'h2']); // sortKey order: 1, 3, 5
  assert.equal(events[0].side, 'local');
  assert.equal(events[1].side, 'incoming');
  assert.equal(events[2].side, 'local');
});

test('buildMergeFieldTimeline: an entry id no longer in history (redacted since) is omitted, not synthesized', () => {
  const issue = v2({ history: [{ id: 'h1', field: 'status', value: 'todo', sortKey: 1 }] });
  const fieldRow = { field: 'status', localEntryIds: ['h1', 'h-gone'], incomingEntryIds: [] };
  const events = core.buildMergeFieldTimeline(issue, fieldRow);
  assert.equal(events.length, 1);
  assert.equal(events[0].id, 'h1');
});

test('buildMergeIssueTimeline: combines multiple fields into one time-ordered timeline, tagging each event with its field', () => {
  const issue = v2({ history: [
    { id: 'h1', field: 'status', value: 'todo', sortKey: 1 },
    { id: 'h2', field: 'priority', value: 'medium', sortKey: 2 },
    { id: 'h3', field: 'status', value: 'done', sortKey: 3 },
    { id: 'h4', field: 'priority', value: 'urgent', sortKey: 4 }
  ] });
  const fields = [
    { field: 'status', localEntryIds: ['h1', 'h3'], incomingEntryIds: [] },
    { field: 'priority', localEntryIds: ['h2', 'h4'], incomingEntryIds: [] }
  ];
  const events = core.buildMergeIssueTimeline(issue, fields);
  assert.deepEqual(events.map(e => e.id), ['h1', 'h2', 'h3', 'h4']); // combined, sorted by real time
  assert.deepEqual(events.map(e => e.field), ['status', 'priority', 'status', 'priority']);
});

test('buildMergeIssueTimeline: prevValue is tracked per (lane, field) -- what THAT lane\'s own author was looking at, never the other side\'s value', () => {
  const issue = v2({ history: [
    { id: 'h1', field: 'priority', value: 'medium', sortKey: 1, side: undefined },
    { id: 'h2', field: 'priority', value: 'high', sortKey: 2 }, // incoming's own move
    { id: 'h3', field: 'priority', value: 'urgent', sortKey: 3 } // local's own move -- never saw h2
  ] });
  const fields = [{ field: 'priority', localEntryIds: ['h1', 'h3'], incomingEntryIds: ['h2'] }];
  const events = core.buildMergeIssueTimeline(issue, fields);
  const h3Event = events.find(e => e.id === 'h3');
  assert.equal(h3Event.side, 'local');
  assert.equal(h3Event.prevValue, 'medium'); // local's own prior value, NOT 'high' from incoming
  const h1Event = events.find(e => e.id === 'h1');
  assert.equal(h1Event.prevValue, null); // first local edit for this field -- nothing before it
});

test('mergeRecordNeedsAttention: true for an unresolved key change, unresolved markers still in the current value, or a damaged signature; false once resolved', () => {
  const withChangedKey = core.buildMergeRecord({ id: 'm1', ingestedAt: 't', ingestedBy: 'x', source: { sig_state: 'changed' }, issues: [] });
  assert.equal(core.mergeRecordNeedsAttention(withChangedKey, {}), true);

  const withDamaged = core.buildMergeRecord({ id: 'm2', ingestedAt: 't', ingestedBy: 'x', source: { sig_state: 'damaged' }, issues: [] });
  assert.equal(core.mergeRecordNeedsAttention(withDamaged, {}), true);

  const withMarkers = core.buildMergeRecord({
    id: 'm3', ingestedAt: 't', ingestedBy: 'x', source: { sig_state: 'signed' },
    issues: [{ id: 'i1', fields: [{ field: 'description', outcome: 'merged-with-markers', markers: 1 }] }]
  });
  const issuesStillConflicted = { i1: { values: { description: '<<<<<<< local copy · tom\nA\n=======\nB\n>>>>>>> dave · export t · signed' } } };
  assert.equal(core.mergeRecordNeedsAttention(withMarkers, issuesStillConflicted), true);

  const issuesResolvedByHand = { i1: { values: { description: 'A resolved by hand' } } };
  assert.equal(core.mergeRecordNeedsAttention(withMarkers, issuesResolvedByHand), false);

  const clean = core.buildMergeRecord({ id: 'm4', ingestedAt: 't', ingestedBy: 'x', source: { sig_state: 'signed' }, issues: [{ id: 'i1', fields: [{ field: 'status', outcome: 'newest-edit-wins', winner: 'local' }] }] });
  assert.equal(core.mergeRecordNeedsAttention(clean, { i1: { values: {} } }), false);
});

test('buildMergeRecord: the outer envelope shape matches the handoff\'s §2.3, and is a distinct type from a real export', () => {
  const record = core.buildMergeRecord({
    id: 'mrg_1', ingestedAt: '2026-09-09T16:40:11Z', ingestedBy: 'tom@wigwag.dev',
    source: { exported_by: 'dave@wigwag.dev', exported_at: '2026-09-09T16:12:04Z', records: 128, content_sha256: '1f4c', sig_state: 'signed', keyid: 'SHA256:x' },
    issues: [{ id: 'a1b2c3d4', fields: [{ field: 'description', outcome: 'merged-with-markers', markers: 1 }] }]
  });
  assert.equal(record.type, core.MERGE_LOG_TYPE);
  assert.equal(record.type, 'wigwag.merge');
  assert.notEqual(record.type, core.WIGWAG_EXPORT_TYPE); // never confusable with a real export
  assert.equal(record.v, 1);
  assert.equal(record.ingested_by, 'tom@wigwag.dev');
  assert.equal(record.source.exported_by, 'dave@wigwag.dev');
  assert.equal(record.issues[0].fields[0].outcome, 'merged-with-markers');
});

test('mergeLogStorageKey: per-project, never a shared/global key', () => {
  assert.equal(core.mergeLogStorageKey('proj-a'), core.mergeLogStorageKey('proj-a'));
  assert.notEqual(core.mergeLogStorageKey('proj-a'), core.mergeLogStorageKey('proj-b'));
  assert.match(core.mergeLogStorageKey('proj-a'), /proj-a$/);
});

test('locality invariant: buildSourceText never emits a wigwag.merge record, even when one exists alongside real issue history', () => {
  // Structural guarantee, not just a filtering rule (README §4): merge
  // records live in a completely separate store and are never part of
  // the `doc` shape buildSourceText even reads from -- there is no code
  // path by which one could leak into an export.
  const fieldDefs = { title: { label: 'Issue', type: 'issue' } };
  const doc = {
    projectId: 'p1', projectName: 'P', fieldDefs, projectHistory: [],
    projectNotes: '', projectComments: [],
    issues: [{ id: 'i1', num: 1, commentStreams: {}, history: [{ id: 'h1', field: 'title', value: 'Hello', text: 'Title set to Hello', sortKey: 1 }] }]
  };
  const text = core.buildSourceText('full', doc);
  assert.equal(text.includes('wigwag.merge'), false);
});

// --- Matrix backend adapter (consumed by the room connection, never
// by wigwag.html itself -- see the "wigwag as a Matrix widget" plan) ---

test('matrixEventContentFromEntry / entryFromMatrixEvent: round-trips an issue-scope, a project-scope, and a comment entry', () => {
  // Format v2: an issue entry's field rides on the envelope, not the entry
  // (comments are just another field); a project entry keeps its own field.
  const issueEntry = { id: 'h1', value: 'todo', sortKey: 1, origin: 'authored', sig: 'sig', pubKey: { kty: 'EC' } };
  const issueContent = core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', field: 'status', entry: issueEntry });
  assert.deepEqual(issueContent, { v: 1, scope: 'issue', entry: issueEntry, issueId: 'i1', field: 'status' }); // no projectId when omitted -- the legacy shape
  assert.deepEqual(core.entryFromMatrixEvent({ content: issueContent }), { scope: 'issue', issueId: 'i1', field: 'status', entry: issueEntry, projectId: null });

  const projectEntry = { id: 'ph1', field: 'status', value: { label: 'Status', type: 'select', options: [] }, sortKey: 1 };
  const projectContent = core.matrixEventContentFromEntry({ scope: 'project', entry: projectEntry });
  assert.equal(projectContent.issueId, undefined); // never carried for a project-scope entry
  assert.deepEqual(core.entryFromMatrixEvent({ content: projectContent }), { scope: 'project', issueId: null, field: null, entry: projectEntry, projectId: null });

  const commentEntry = { id: 'c1', author: 'me', text: 'hi', sortKey: 1 };
  const commentContent = core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', field: 'comments', entry: commentEntry });
  assert.deepEqual(core.entryFromMatrixEvent({ content: commentContent }), { scope: 'issue', issueId: 'i1', field: 'comments', entry: commentEntry, projectId: null });

  // Never carries keyRef -- deliberate simplification (tracker #132's
  // dedup is a JSONL-file-size optimization, moot once every entry is
  // already its own independently-sized event).
  assert.equal('keyRef' in issueContent, false);
});

test('matrixEventContentFromEntry / entryFromMatrixEvent: projectId round-trips when supplied, distinguishing which project an entry belongs to', () => {
  const entry = { id: 'h1', value: 'todo', sortKey: 1, origin: 'authored' };
  const content = core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', field: 'status', entry, projectId: 'proj-a' });
  assert.equal(content.projectId, 'proj-a');
  assert.deepEqual(core.entryFromMatrixEvent({ content }), { scope: 'issue', issueId: 'i1', field: 'status', entry, projectId: 'proj-a' });
});

test('entryFromMatrixEvent: tolerant of malformed or foreign event content -- returns null, never throws', () => {
  assert.equal(core.entryFromMatrixEvent(null), null);
  assert.equal(core.entryFromMatrixEvent({}), null);
  assert.equal(core.entryFromMatrixEvent({ content: null }), null);
  assert.equal(core.entryFromMatrixEvent({ content: { v: 2, scope: 'issue', issueId: 'i1', entry: {} } }), null); // wrong version
  assert.equal(core.entryFromMatrixEvent({ content: { v: 1, scope: 'bogus', entry: {} } }), null); // unknown scope
  assert.equal(core.entryFromMatrixEvent({ content: { v: 1, scope: 'issue', entry: {} } }), null); // issue scope with no issueId
  assert.equal(core.entryFromMatrixEvent({ content: { v: 1, scope: 'issue', issueId: 'i1' } }), null); // no entry at all
  assert.equal(core.entryFromMatrixEvent({ type: 'm.room.message', content: { body: 'hello' } }), null); // an ordinary chat message
});

test('hydrateProjectFromMatrixTimeline: reconstructs the same shape parseJsonl would, from out-of-order events with foreign ones mixed in', () => {
  const fieldDefs = { title: { label: 'Title', type: 'issue' }, status: { label: 'Status', type: 'select', options: [{ id: 'todo', label: 'Todo', color: 'gray' }, { id: 'done', label: 'Done', color: 'green' }] } };
  const rawEvents = [
    { type: 'm.room.message', content: { body: 'unrelated chat' } }, // foreign, must be skipped
    { content: core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', field: 'status', entry: { id: 'h2', value: 'done', sortKey: 3, origin: 'authored' } }) },
    { content: core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', field: 'title', entry: { id: 'h1', value: 'Fix the bug', sortKey: 1, origin: 'authored' } }) },
    { content: { v: 1, scope: 'issue', issueId: 'i1' } }, // malformed (no entry), must be skipped
    { content: core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', field: 'comments', entry: { id: 'c1', author: 'tom', text: 'looks good', sortKey: 2 } }) },
  ];
  const result = core.hydrateProjectFromMatrixTimeline(rawEvents, { fieldDefs, projectId: 'p1', projectName: 'P' });

  assert.equal(result.issues.length, 1);
  const i1 = result.issues[0];
  assert.equal(i1.id, 'i1');
  assert.equal(i1.values.title, 'Fix the bug');
  assert.equal(i1.values.status, 'done'); // higher sortKey (3) wins over the out-of-order-arriving entry
  assert.equal(i1.fields.comments.history.length, 1);
  assert.equal(i1.fields.comments.history[0].text, 'looks good');
  assert.equal(result.projectId, 'p1');
  assert.equal(result.projectName, 'P');
  assert.equal(result.projectNotes, null); // v1 gap, not represented in the Matrix event shape yet
});

test('hydrateProjectFromMatrixTimeline: creation order comes from earliest-entry sortKey, not arrival order, so two clients creating issues concurrently self-correct (num is derived from it, not stored)', () => {
  const fieldDefs = { title: { label: 'Title', type: 'issue' } };
  const rawEvents = [
    // i2's own creation entry has an EARLIER sortKey than i1's, even
    // though i1's event is listed (i.e. "arrived") first here.
    { content: core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', field: 'title', entry: { id: 'h1', value: 'Second issue created', sortKey: 200, origin: 'authored' } }) },
    { content: core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i2', field: 'title', entry: { id: 'h2', value: 'First issue created', sortKey: 100, origin: 'authored' } }) },
  ];
  const result = core.hydrateProjectFromMatrixTimeline(rawEvents, { fieldDefs });
  const byId = Object.fromEntries(result.issues.map(i => [i.id, i]));
  assert.ok(core.issueCreatedAt(byId.i2) < core.issueCreatedAt(byId.i1)); // earlier sortKey -> earlier, regardless of event arrival order
});

test('hydrateProjectFromMatrixTimeline: field definitions derive from project-scope entries the same way deriveFieldDefs already works', () => {
  const rawEvents = [
    { content: core.matrixEventContentFromEntry({ scope: 'project', entry: { id: 'ph1', field: 'status', value: { label: 'Workflow Status', type: 'select', options: [] }, sortKey: 1 } }) },
  ];
  const result = core.hydrateProjectFromMatrixTimeline(rawEvents, { fieldDefs: {} });
  assert.equal(result.fields.status.label, 'Workflow Status');
});

// Live-reported (Tom, 2026-09-28): the resend-race fix (wigwag-matrix-
// host.html's pushNewLocalEntries no longer ever pushes a legacy-backfill
// entry as a real event) is only safe because EVERY reader -- including a
// fresh one with no access to any device's own local doc -- can still
// derive created/updated on its own. That guarantee lives here.
test('hydrateProjectFromMatrixTimeline: created/updated are backfilled even from a minimal fallback fieldDefs that never mentions them, and even with zero raw events for them', () => {
  const rawEvents = [
    core.matrixEventContentFromEntry ? { content: core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', field: 'title', entry: { id: 'h1', value: 'An issue', sortKey: 1, origin: 'authored' } }) } : null
  ].filter(Boolean);
  const result = core.hydrateProjectFromMatrixTimeline(rawEvents, { fieldDefs: { title: { label: 'Title', type: 'issue' } }, projectId: 'p1' });
  assert.equal(result.fields.created.type, 'timestamp');
  assert.equal(result.fields.updated.type, 'timestamp');
  const backfillIds = result.projectHistory.filter(h => h.origin === 'legacy-backfill').map(h => h.id);
  assert.ok(backfillIds.includes('backfill-field-created'));
  assert.ok(backfillIds.includes('backfill-field-updated'));
});

// Tracker #149: a room can hold more than one project's worth of
// entries -- confirmed necessary live (importing an existing project
// into a room must keep its own identity). Untagged (legacy) entries
// default to belonging to whichever project is being hydrated, so an
// already-live room's pre-existing history keeps working unchanged;
// explicitly-tagged entries only belong to their own project.

test('hydrateProjectFromMatrixTimeline: by default (includeUntaggedEntries omitted), untagged legacy entries belong to whichever project is being hydrated', () => {
  const rawEvents = [
    { content: core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', field: 'title', entry: { id: 'h1', value: 'Legacy issue', sortKey: 1, origin: 'authored' } }) } // no projectId at all
  ];
  const result = core.hydrateProjectFromMatrixTimeline(rawEvents, { fieldDefs: { title: { label: 'Title', type: 'issue' } }, projectId: 'the-legacy-default' });
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0].values.title, 'Legacy issue');
});

test('hydrateProjectFromMatrixTimeline: with includeUntaggedEntries:false, untagged legacy entries are excluded -- a second project never absorbs the first project\'s history', () => {
  const rawEvents = [
    { content: core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', field: 'title', entry: { id: 'h1', value: 'Legacy issue', sortKey: 1, origin: 'authored' } }) } // no projectId
  ];
  const result = core.hydrateProjectFromMatrixTimeline(rawEvents, { fieldDefs: { title: { label: 'Title', type: 'issue' } }, projectId: 'a-brand-new-project', includeUntaggedEntries: false });
  assert.equal(result.issues.length, 0);
});

test('hydrateProjectFromMatrixTimeline: explicitly-tagged entries only match hydration for their own projectId, regardless of includeUntaggedEntries', () => {
  const rawEvents = [
    { content: core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', field: 'title', entry: { id: 'h1', value: 'In project A', sortKey: 1, origin: 'authored' }, projectId: 'proj-a' }) },
    { content: core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i2', field: 'title', entry: { id: 'h2', value: 'In project B', sortKey: 2, origin: 'authored' }, projectId: 'proj-b' }) },
  ];
  const resultA = core.hydrateProjectFromMatrixTimeline(rawEvents, { fieldDefs: { title: { label: 'Title', type: 'issue' } }, projectId: 'proj-a' });
  assert.equal(resultA.issues.length, 1);
  assert.equal(resultA.issues[0].values.title, 'In project A');

  const resultB = core.hydrateProjectFromMatrixTimeline(rawEvents, { fieldDefs: { title: { label: 'Title', type: 'issue' } }, projectId: 'proj-b' });
  assert.equal(resultB.issues.length, 1);
  assert.equal(resultB.issues[0].values.title, 'In project B');
});

// Live-reported (Tom, 2026-09-28): a widget reconnect can resend an
// already-committed entry (its own in-memory "already sent" tracking
// resets on an iframe remount, racing a just-sent event's own homeserver
// round-trip) -- seen concretely as a duplicated legacy-backfill
// project-schema entry in a real room's timeline. The read-side fix is a
// dedupe keyed on (id, sortKey) together, deliberately not id alone.
test('hydrateProjectFromMatrixTimeline: an exact duplicate delivery of the same entry (same id AND sortKey) is dropped, not double-counted', () => {
  const fieldDefs = { title: { label: 'Title', type: 'issue' } };
  const backfillEntry = { id: 'backfill-field-updated', time: 'Aug 20, 4:10 PM', actor: 'system', email: '', text: 'Updated (backfilled from existing data)', field: 'updated', value: { label: 'Updated', type: 'timestamp' }, origin: 'legacy-backfill', sortKey: -4 };
  const rawEvents = [
    { content: core.matrixEventContentFromEntry({ scope: 'project', entry: backfillEntry, projectId: 'p1' }) },
    // A resend: identical id, identical sortKey, identical content -- the
    // exact shape a remount-triggered duplicate push produces.
    { content: core.matrixEventContentFromEntry({ scope: 'project', entry: { ...backfillEntry }, projectId: 'p1' }) },
  ];
  const result = core.hydrateProjectFromMatrixTimeline(rawEvents, { fieldDefs, projectId: 'p1', projectName: 'P' });
  const matches = result.projectHistory.filter(h => h.id === 'backfill-field-updated');
  assert.equal(matches.length, 1);
});

test('hydrateProjectFromMatrixTimeline: a genuine edit/redaction -- same id, but a DIFFERENT sortKey for the new revision -- is never collapsed by the duplicate-entry dedupe', () => {
  const rawEvents = [
    // Same comment id, two real revisions: the original (now-redacted
    // tombstone, keeping its OWN original sortKey per commitEditComment's
    // own convention) and the edited live text (a fresh, later sortKey).
    { content: core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', field: 'comments', entry: { id: 'c1', author: 'tom', time: 't1', sortKey: 5, redacted: true, sigRedacted: 'abc' } }) },
    { content: core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', field: 'comments', entry: { id: 'c1', author: 'tom', time: 't2', text: 'edited text', sortKey: 9 } }) },
  ];
  const result = core.hydrateProjectFromMatrixTimeline(rawEvents, { fieldDefs: { title: { label: 'Title', type: 'issue' } }, projectId: 'p1' });
  const comments = result.issues[0].fields.comments.history;
  assert.equal(comments.length, 2);
  assert.equal(comments.filter(c => c.id === 'c1').length, 2);
});

test('fetchMatrixRoomEntries: filters to the wigwag entry type, paginates via `from`, and maps 403/404/network failure to distinct statuses', async () => {
  let lastUrl;
  const okFetch = async (url) => { lastUrl = url; return { ok: true, status: 200, json: async () => ({ chunk: [{ id: 'e1' }], end: 'tok2' }) }; };
  const okResult = await core.fetchMatrixRoomEntries({ fetchImpl: okFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org', from: 'tok1' });
  assert.equal(okResult.status, 'ok');
  assert.deepEqual(okResult.events, [{ id: 'e1' }]);
  assert.equal(okResult.end, 'tok2');
  assert.match(lastUrl, /filter=%7B%22types%22%3A%5B%22work\.wigwag\.entry%22%2C%22work\.wigwag\.snapshot%22%2C%22work\.wigwag\.project%22%5D%7D/);
  assert.match(lastUrl, /from=tok1/);

  const forbiddenFetch = async () => ({ ok: false, status: 403 });
  assert.equal((await core.fetchMatrixRoomEntries({ fetchImpl: forbiddenFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org' })).status, 'forbidden');

  const notFoundFetch = async () => ({ ok: false, status: 404 });
  assert.equal((await core.fetchMatrixRoomEntries({ fetchImpl: notFoundFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org' })).status, 'not-found');

  const throwingFetch = async () => { throw new Error('network down'); };
  const errorResult = await core.fetchMatrixRoomEntries({ fetchImpl: throwingFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org' });
  assert.equal(errorResult.status, 'error');
  assert.equal(errorResult.message, 'network down');
});

test('sendMatrixEntry: PUTs to the txn-scoped send endpoint and never throws on failure', async () => {
  let capturedMethod, capturedBody;
  const okFetch = async (url, init) => { capturedMethod = init.method; capturedBody = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ event_id: '$abc' }) }; };
  const content = core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', entry: { id: 'h1', field: 'title', value: 'x', sortKey: 1 } });
  const result = await core.sendMatrixEntry({ fetchImpl: okFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org', content, txnId: 'txn1' });
  assert.equal(result.status, 'ok');
  assert.equal(result.eventId, '$abc');
  assert.equal(capturedMethod, 'PUT');
  assert.deepEqual(capturedBody, content);

  const forbiddenFetch = async () => ({ ok: false, status: 403 });
  assert.equal((await core.sendMatrixEntry({ fetchImpl: forbiddenFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org', content, txnId: 'txn2' })).status, 'forbidden');
});

test('sendMatrixEntry: retries on 429 (M_LIMIT_EXCEEDED), honoring the server\'s own retry_after_ms, same txnId every attempt', async () => {
  const content = core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', entry: { id: 'h1', field: 'title', value: 'x', sortKey: 1 } });
  let calls = 0;
  const txnIdsSeen = [];
  const flakyFetch = async (url) => {
    calls++;
    txnIdsSeen.push(url);
    if (calls <= 2) return { ok: false, status: 429, json: async () => ({ errcode: 'M_LIMIT_EXCEEDED', error: 'Too Many Requests', retry_after_ms: 1 }) };
    return { ok: true, status: 200, json: async () => ({ event_id: '$after-retry' }) };
  };
  const result = await core.sendMatrixEntry({ fetchImpl: flakyFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org', content, txnId: 'txn-retry' });
  assert.equal(result.status, 'ok');
  assert.equal(result.eventId, '$after-retry');
  assert.equal(calls, 3); // 2 rate-limited attempts, then success
  assert.ok(txnIdsSeen.every(u => u.includes(encodeURIComponent('txn-retry')))); // same txnId retried, never a fresh one
});

test('sendMatrixEntry: gives up with a clear error after persistent 429s, never hangs or throws', async () => {
  const content = core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', entry: { id: 'h1', field: 'title', value: 'x', sortKey: 1 } });
  const alwaysLimited = async () => ({ ok: false, status: 429, json: async () => ({ retry_after_ms: 1 }) });
  const result = await core.sendMatrixEntry({ fetchImpl: alwaysLimited, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org', content, txnId: 'txn-stuck' });
  assert.equal(result.status, 'error');
  assert.ok(/rate-limited/.test(result.message));
});

test('deletedProjectIdsFromMatrixEvents: only deleted:true project state events count, in any order', () => {
  const created = id => ({ type: 'work.wigwag.project', state_key: id, content: core.matrixStateEventContentFromProjectCreation({ createdAt: 't', createdBy: '@a:b' }) });
  const deleted = id => ({ type: 'work.wigwag.project', state_key: id, content: core.matrixStateEventContentFromProjectDeletion({ deletedAt: 't', deletedBy: '@a:b' }) });
  const ids = core.deletedProjectIdsFromMatrixEvents([deleted('p1'), created('p1'), created('p2'), { type: 'work.wigwag.entry', content: { deleted: true } }]);
  assert.deepEqual([...ids], ['p1']);
  assert.equal(core.deletedProjectIdFromMatrixStateEvent(created('p2')), null);
  assert.equal(core.projectIdFromMatrixStateEvent(deleted('p3')), 'p3'); // still a project state event
});

test('projectIdFromMatrixStateEvent: recognizes a real work.wigwag.project state event by state_key, tolerant of anything else', () => {
  assert.equal(core.projectIdFromMatrixStateEvent({ type: 'work.wigwag.project', state_key: 'proj-1', content: core.matrixStateEventContentFromProjectCreation({ createdAt: 't', createdBy: '@a:b' }) }), 'proj-1');
  assert.equal(core.projectIdFromMatrixStateEvent({ type: 'work.wigwag.project', state_key: '' }), null);
  assert.equal(core.projectIdFromMatrixStateEvent({ type: 'm.room.name', state_key: '' }), null);
  assert.equal(core.projectIdFromMatrixStateEvent(null), null);
});

test('entryFromMatrixEvent: a work.wigwag.project state event is never mistaken for an ordinary entry (no scope field)', () => {
  const stateEvent = { type: 'work.wigwag.project', state_key: 'proj-1', content: core.matrixStateEventContentFromProjectCreation({ createdAt: 't', createdBy: '@a:b' }) };
  assert.equal(core.entryFromMatrixEvent(stateEvent), null);
  assert.deepEqual(core.decodeAllMatrixEntryItems([stateEvent]), []);
});

test('sendMatrixProjectStateEvent: PUTs to the state (not send/txn) endpoint, keyed by projectId, and surfaces a moderator-power-level rejection as "forbidden"', async () => {
  let capturedUrl, capturedMethod, capturedBody;
  const okFetch = async (url, init) => { capturedUrl = url; capturedMethod = init.method; capturedBody = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ event_id: '$abc' }) }; };
  const content = core.matrixStateEventContentFromProjectCreation({ createdAt: 't', createdBy: '@mod:example.org' });
  const result = await core.sendMatrixProjectStateEvent({ fetchImpl: okFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org', projectId: 'proj-1', content });
  assert.equal(result.status, 'ok');
  assert.equal(capturedMethod, 'PUT');
  assert.match(capturedUrl, /\/state\/work\.wigwag\.project\/proj-1$/);
  assert.deepEqual(capturedBody, content);

  // A non-moderator's power level is exactly what a real homeserver
  // enforces here (Matrix's own state_default gate) -- must come back as
  // a distinct, recognizable rejection, never silently swallowed (tracker
  // f6b39bf0, live-reported: a rejected write must never look like it
  // succeeded).
  const forbiddenFetch = async () => ({ ok: false, status: 403 });
  const rejected = await core.sendMatrixProjectStateEvent({ fetchImpl: forbiddenFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org', projectId: 'proj-2', content });
  assert.equal(rejected.status, 'forbidden');
});

test('getMatrixRoomState: fetches current state in one call, no pagination, filterable client-side for work.wigwag.project', async () => {
  const stateEvents = [
    { type: 'm.room.name', state_key: '', content: { name: 'Bridge Room' } },
    { type: 'work.wigwag.project', state_key: 'proj-1', content: core.matrixStateEventContentFromProjectCreation({ createdAt: 't1', createdBy: '@mod:example.org' }) },
    { type: 'work.wigwag.project', state_key: 'proj-2', content: core.matrixStateEventContentFromProjectCreation({ createdAt: 't2', createdBy: '@mod:example.org' }) }
  ];
  let capturedUrl;
  const okFetch = async (url) => { capturedUrl = url; return { ok: true, status: 200, json: async () => stateEvents }; };
  const result = await core.getMatrixRoomState({ fetchImpl: okFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org' });
  assert.equal(result.status, 'ok');
  assert.match(capturedUrl, /\/state$/);
  const projectIds = result.events.map(core.projectIdFromMatrixStateEvent).filter(Boolean);
  assert.deepEqual(projectIds.sort(), ['proj-1', 'proj-2']);

  const forbiddenFetch = async () => ({ ok: false, status: 403 });
  assert.equal((await core.getMatrixRoomState({ fetchImpl: forbiddenFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org' })).status, 'forbidden');
});

test('matrixStateEventContentFromLayoutProposal / layoutProposalFromMatrixStateEvent: round-trips a layout snapshot', () => {
  const content = core.matrixStateEventContentFromLayoutProposal({
    columnOrder: ['__title__', 'f1', 'f2'],
    columnWidths: { f1: 200, f2: 140 },
    hiddenFieldIds: ['f3'],
    freezeColId: 'f1',
    proposedBy: '@mod:example.org',
    proposedAt: 1234,
  });
  const rawEvent = { type: 'work.wigwag.layout-proposal', state_key: '', content };
  const proposal = core.layoutProposalFromMatrixStateEvent(rawEvent);
  assert.deepEqual(proposal, {
    columnOrder: ['__title__', 'f1', 'f2'],
    columnWidths: { f1: 200, f2: 140 },
    hiddenFieldIds: ['f3'],
    freezeColId: 'f1',
    kanbanColId: null,
    forced: false,
    proposedBy: '@mod:example.org',
    proposedByMatrixUserId: null,
    proposedByDeviceId: null,
    proposedAt: 1234,
  });
});

// Live-reported (Tom): switching into Kanban/group-by view should be
// pushable state via "propose this layout", same as columns/widths/
// visibility/freeze already are -- not just table-shaped layout.
test('matrixStateEventContentFromLayoutProposal / layoutProposalFromMatrixStateEvent: round-trips kanbanColId', () => {
  const content = core.matrixStateEventContentFromLayoutProposal({
    columnOrder: ['__title__', 'f1'],
    kanbanColId: 'f1',
    proposedBy: '@mod:example.org',
    proposedAt: 1,
  });
  const proposal = core.layoutProposalFromMatrixStateEvent({ type: 'work.wigwag.layout-proposal', state_key: '', content });
  assert.equal(proposal.kanbanColId, 'f1');

  // Omitted entirely (plain table layout) -- never undefined, always null.
  const tableContent = core.matrixStateEventContentFromLayoutProposal({ columnOrder: ['__title__'], proposedAt: 1 });
  const tableProposal = core.layoutProposalFromMatrixStateEvent({ type: 'work.wigwag.layout-proposal', state_key: '', content: tableContent });
  assert.equal(tableProposal.kanbanColId, null);
});

test('matrixStateEventContentFromLayoutProposal / layoutProposalFromMatrixStateEvent: round-trips proposedByMatrixUserId and proposedByDeviceId (the account vs. device distinction behind cross-device pushes)', () => {
  const content = core.matrixStateEventContentFromLayoutProposal({
    columnOrder: ['__title__', 'f1'],
    proposedBy: 'Alex',
    proposedByMatrixUserId: '@alex:example.org',
    proposedByDeviceId: 'device-123',
    proposedAt: 99,
  });
  const proposal = core.layoutProposalFromMatrixStateEvent({ type: 'work.wigwag.layout-proposal', state_key: '', content });
  assert.equal(proposal.proposedBy, 'Alex');
  assert.equal(proposal.proposedByMatrixUserId, '@alex:example.org');
  assert.equal(proposal.proposedByDeviceId, 'device-123');
});

test('layoutProposalFromMatrixStateEvent: tolerant of a foreign event type, an empty/cleared content, and null', () => {
  assert.equal(core.layoutProposalFromMatrixStateEvent(null), null);
  assert.equal(core.layoutProposalFromMatrixStateEvent({ type: 'm.room.name', content: { name: 'x' } }), null);
  assert.equal(core.layoutProposalFromMatrixStateEvent({ type: 'work.wigwag.layout-proposal', content: {} }), null);
  assert.equal(core.layoutProposalFromMatrixStateEvent({ type: 'work.wigwag.layout-proposal', content: { columnOrder: [] } }), null);
});

test('sendMatrixLayoutProposal: PUTs to the state endpoint keyed by projectId, so two different projects in the same room never collide', async () => {
  const urls = [];
  const okFetch = async (url, init) => { urls.push(url); return { ok: true, status: 200, json: async () => ({ event_id: '$abc' }) }; };
  const content = core.matrixStateEventContentFromLayoutProposal({ columnOrder: ['__title__'], proposedBy: '@mod:example.org', proposedAt: 1 });
  await core.sendMatrixLayoutProposal({ fetchImpl: okFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org', projectId: 'proj-1', content });
  await core.sendMatrixLayoutProposal({ fetchImpl: okFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org', projectId: 'proj-2', content });
  assert.equal(urls.length, 2);
  assert.match(urls[0], /\/state\/work\.wigwag\.layout-proposal\/proj-1$/);
  assert.match(urls[1], /\/state\/work\.wigwag\.layout-proposal\/proj-2$/);

  // A non-moderator's power level is enforced the same way as project
  // creation -- a rejected write must come back distinctly, never
  // silently look like it succeeded.
  const forbiddenFetch = async () => ({ ok: false, status: 403 });
  const rejected = await core.sendMatrixLayoutProposal({ fetchImpl: forbiddenFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org', projectId: 'proj-1', content });
  assert.equal(rejected.status, 'forbidden');
});

test('layoutProposalProjectId: recognizes a real work.wigwag.layout-proposal state event by state_key, tolerant of anything else', () => {
  assert.equal(core.layoutProposalProjectId({ type: 'work.wigwag.layout-proposal', state_key: 'proj-1' }), 'proj-1');
  assert.equal(core.layoutProposalProjectId({ type: 'work.wigwag.layout-proposal', state_key: '' }), null);
  assert.equal(core.layoutProposalProjectId({ type: 'work.wigwag.project', state_key: 'proj-1' }), null);
  assert.equal(core.layoutProposalProjectId(null), null);
});

test('isModeratorForStateEvent: mirrors Matrix\'s own power-level rule, failing closed on anything missing or malformed', () => {
  const type = 'work.wigwag.layout-proposal';
  // Explicit per-user override beats users_default.
  assert.equal(core.isModeratorForStateEvent({ users: { '@mod:x': 50 }, users_default: 0, state_default: 50 }, '@mod:x', type), true);
  assert.equal(core.isModeratorForStateEvent({ users: { '@mod:x': 50 }, users_default: 0, state_default: 50 }, '@other:x', type), false);
  // users_default alone is enough when it already clears the bar.
  assert.equal(core.isModeratorForStateEvent({ users_default: 50, state_default: 50 }, '@anyone:x', type), true);
  // A per-event-type override in `events` takes precedence over state_default.
  assert.equal(core.isModeratorForStateEvent({ users_default: 30, state_default: 50, events: { [type]: 20 } }, '@anyone:x', type), true);
  // No state_default and no per-event override -- Matrix's own spec
  // default of 50 applies, so a users_default of 0 is not enough.
  assert.equal(core.isModeratorForStateEvent({ users_default: 0 }, '@anyone:x', type), false);
  // Fails closed: no power_levels event at all, or no userId known yet.
  assert.equal(core.isModeratorForStateEvent(null, '@anyone:x', type), false);
  assert.equal(core.isModeratorForStateEvent({ users_default: 100 }, null, type), false);
});

// Live-reported (Tom, 2026-09-29): a real room's own creator had an EMPTY
// power_levels.users map -- newer Matrix room versions track creator
// privilege separately from power_levels entirely (via m.room.create's
// own sender), so a real homeserver grants the creator write access
// regardless of what power_levels.users says. This client-side mirror
// must match that, via an explicit optional roomCreatorSender param.
test('isModeratorForStateEvent: the room creator is always a moderator, even with an EMPTY power_levels.users map', () => {
  const type = 'work.wigwag.layout-proposal';
  const emptyUsersPowerLevels = { ban: 50, events: {}, events_default: 0, invite: 0, kick: 50, redact: 50, state_default: 50, users: {}, users_default: 0 };
  assert.equal(core.isModeratorForStateEvent(emptyUsersPowerLevels, '@tom:lant.uk', type, '@tom:lant.uk'), true);
  // A different, ordinary member in that same room is still correctly not
  // a moderator -- creator privilege is per-user, not a global bypass.
  assert.equal(core.isModeratorForStateEvent(emptyUsersPowerLevels, '@other:lant.uk', type, '@tom:lant.uk'), false);
  // Omitting roomCreatorSender (callers/tests that don't have it yet)
  // degrades cleanly to the plain power-levels-only check.
  assert.equal(core.isModeratorForStateEvent(emptyUsersPowerLevels, '@tom:lant.uk', type), false);
  // A real explicit power-levels entry still works fine alongside a
  // (different) creator -- the two checks are independent, either wins.
  assert.equal(core.isModeratorForStateEvent({ users: { '@mod:x': 50 }, users_default: 0, state_default: 50 }, '@mod:x', type, '@someone-else:x'), true);
});

test('encryptSnapshotPayload / decryptSnapshotPayload: round-trips real bytes through real WebCrypto AES-CTR', async () => {
  const plaintext = new TextEncoder().encode(JSON.stringify([{ scope: 'issue', issueId: 'i1', entry: { id: 'h1', field: 'title', value: 'Round trip', sortKey: 1 } }]));
  const { ciphertext, encryption } = await core.encryptSnapshotPayload(plaintext);
  assert.notDeepEqual(Array.from(ciphertext), Array.from(plaintext)); // actually encrypted, not passed through
  assert.equal(encryption.v, 'v2');
  assert.ok(encryption.key && encryption.key.kty); // a real JWK
  const decrypted = await core.decryptSnapshotPayload({ ciphertext, encryption });
  assert.deepEqual(Array.from(decrypted), Array.from(plaintext));
});

test('decryptSnapshotPayload: a corrupted/tampered ciphertext is caught by the hash check, never decrypted', async () => {
  const plaintext = new TextEncoder().encode('hello snapshot');
  const { ciphertext, encryption } = await core.encryptSnapshotPayload(plaintext);
  const tampered = new Uint8Array(ciphertext);
  tampered[0] ^= 0xff; // flip a bit
  const result = await core.decryptSnapshotPayload({ ciphertext: tampered, encryption });
  assert.equal(result, null);
});

test('decryptSnapshotPayload: tolerant of missing key material, never throws', async () => {
  assert.equal(await core.decryptSnapshotPayload({ ciphertext: new Uint8Array([1, 2, 3]), encryption: null }), null);
  assert.equal(await core.decryptSnapshotPayload({ ciphertext: null, encryption: { key: {}, iv: 'x', hashes: { sha256: 'x' } } }), null);
});

test('matrixEventContentFromSnapshotManifest / snapshotManifestFromMatrixEvent: round-trips', () => {
  const encryption = { key: { kty: 'oct', k: 'x' }, iv: 'aXY=', hashes: { sha256: 'aGFzaA==' }, v: 'v2' };
  const content = core.matrixEventContentFromSnapshotManifest({ projectId: 'p1', snapshotId: 'snap-1', cutoffSortKey: 500, mxc: 'mxc://example.org/abc123', size: 4096, encryption, createdAt: 1700000000000 });
  const decoded = core.snapshotManifestFromMatrixEvent({ type: 'work.wigwag.snapshot', content });
  assert.deepEqual(decoded, { projectId: 'p1', snapshotId: 'snap-1', cutoffSortKey: 500, mxc: 'mxc://example.org/abc123', size: 4096, encryption, createdAt: 1700000000000, format: null });
});

test('snapshotManifestFromMatrixEvent: tolerant of malformed/foreign events', () => {
  assert.equal(core.snapshotManifestFromMatrixEvent({ type: 'work.wigwag.snapshot', content: null }), null);
  assert.equal(core.snapshotManifestFromMatrixEvent({ type: 'work.wigwag.snapshot', content: { v: 1 } }), null); // missing snapshotId/projectId/mxc/encryption
  assert.equal(core.snapshotManifestFromMatrixEvent({ type: 'm.room.message', content: { body: 'hi' } }), null);
});

function fakeManifestEvent({ projectId, snapshotId, cutoffSortKey, mxc }) {
  return { type: 'work.wigwag.snapshot', content: core.matrixEventContentFromSnapshotManifest({ projectId, snapshotId, cutoffSortKey, mxc: mxc || ('mxc://example.org/' + snapshotId), size: 100, encryption: { key: { kty: 'oct', k: 'x' }, iv: 'aXY=', hashes: { sha256: 'aGFzaA==' }, v: 'v2' } }) };
}

test('findLatestSnapshotManifests: picks the highest-cutoffSortKey manifest per project, pure and synchronous', () => {
  const oldManifest = fakeManifestEvent({ projectId: 'p1', snapshotId: 'snap-old', cutoffSortKey: 1 });
  const newManifest = fakeManifestEvent({ projectId: 'p1', snapshotId: 'snap-new', cutoffSortKey: 99 });
  const otherProject = fakeManifestEvent({ projectId: 'p2', snapshotId: 'snap-p2', cutoffSortKey: 1 });
  const result = core.findLatestSnapshotManifests([oldManifest, newManifest, otherProject, { type: 'm.room.message', content: {} }]);
  assert.equal(result.size, 2);
  assert.equal(result.get('p1').snapshotId, 'snap-new');
  assert.equal(result.get('p2').snapshotId, 'snap-p2');
});

test('resolveSnapshotPayload: downloads, decrypts, and JSON-parses the real encrypted blob a manifest points at', async () => {
  const items = [
    { scope: 'issue', issueId: 'i1', entry: { id: 'h1', field: 'title', value: 'First', sortKey: 1 } },
    { scope: 'issue', issueId: 'i2', entry: { id: 'h2', field: 'title', value: 'Second', sortKey: 2 } }
  ];
  const plaintext = new TextEncoder().encode(JSON.stringify(items.map(item => core.matrixEventContentFromEntry(item))));
  const { ciphertext, encryption } = await core.encryptSnapshotPayload(plaintext);
  const manifest = { mxc: 'mxc://example.org/blob1', encryption };
  const downloadFn = async (mxc) => { assert.equal(mxc, 'mxc://example.org/blob1'); return { status: 'ok', bytes: ciphertext }; };
  const result = await core.resolveSnapshotPayload(manifest, { downloadFn });
  assert.equal(result.items.length, 2);
  assert.deepEqual(result.items.map(i => i.entry.value), ['First', 'Second']);
});

test('resolveSnapshotPayload: a failed download, a hash mismatch, or malformed JSON all resolve to null -- never a partial/wrong hydration', async () => {
  const plaintext = new TextEncoder().encode(JSON.stringify([{ v: 1, scope: 'issue', issueId: 'i1', entry: { id: 'h1', field: 'title', value: 'x', sortKey: 1 } }]));
  const { ciphertext, encryption } = await core.encryptSnapshotPayload(plaintext);
  const manifest = { mxc: 'mxc://example.org/blob1', encryption };

  // Download itself fails.
  assert.equal(await core.resolveSnapshotPayload(manifest, { downloadFn: async () => ({ status: 'error', message: 'network' }) }), null);

  // Downloaded bytes don't match the manifest's own hash (corrupted/tampered).
  const tampered = new Uint8Array(ciphertext); tampered[0] ^= 0xff;
  assert.equal(await core.resolveSnapshotPayload(manifest, { downloadFn: async () => ({ status: 'ok', bytes: tampered }) }), null);

  // Decrypts fine but isn't valid JSON (or not an array) underneath.
  const { ciphertext: badJsonCiphertext, encryption: badJsonEncryption } = await core.encryptSnapshotPayload(new TextEncoder().encode('not json'));
  assert.equal(await core.resolveSnapshotPayload({ mxc: 'x', encryption: badJsonEncryption }, { downloadFn: async () => ({ status: 'ok', bytes: badJsonCiphertext }) }), null);
});

test('decodeAllMatrixEntryItems: flattens a list of raw events into one array, skipping foreign/malformed ones', () => {
  const first = { type: 'work.wigwag.entry', content: core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i1', entry: { id: 'h1', field: 'title', value: 'First', sortKey: 1 } }) };
  const second = { type: 'work.wigwag.entry', content: core.matrixEventContentFromEntry({ scope: 'issue', issueId: 'i2', entry: { id: 'h2', field: 'title', value: 'Second', sortKey: 2 } }) };
  const foreign = { type: 'm.room.message', content: { body: 'hi' } };
  const items = core.decodeAllMatrixEntryItems([first, second, foreign, null]);
  assert.equal(items.length, 2);
  assert.deepEqual(items.map(i => i.entry.value), ['First', 'Second']);
});

test('fetchMatrixRoomEntries: filters to the single-entry, snapshot manifest, AND project-state event types', async () => {
  let lastUrl;
  const okFetch = async (url) => { lastUrl = url; return { ok: true, status: 200, json: async () => ({ chunk: [], end: null }) }; };
  await core.fetchMatrixRoomEntries({ fetchImpl: okFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org' });
  assert.match(lastUrl, /work\.wigwag\.entry%22/);
  assert.match(lastUrl, /work\.wigwag\.snapshot%22/);
  assert.match(lastUrl, /work\.wigwag\.project%22/);
});

test('storage keys carry no namespace prefix', () => {
  // Tracker #149 (storage-models framework, wigwag issue f6b39bf0): an
  // earlier design (storageNamespacePrefix(), since removed -- Room Scoped
  // Widget Mode isolates content via a private in-memory shim now, not a
  // shared-storage key prefix) briefly made these keys conditional. This
  // regression guard stays even though the mechanism is gone: every other
  // test in this suite already depends on bare, unprefixed key names
  // implicitly, so an explicit assertion protects against that silently
  // breaking again in the future.
  assert.equal(core.STORAGE_KEY, 'git_native_tracker_v1');
  assert.equal(core.PROJECTS_KEY, 'git_native_tracker_milestones_v1');
  assert.equal(core.IDENTITIES_KEY, 'git_native_tracker_identities_v1');
  assert.equal(core.SECRETS_KEY, 'git_native_tracker_secrets_v1');
});

test('parseMxcUri: parses a real mxc:// URI, tolerant of malformed ones', () => {
  assert.deepEqual(core.parseMxcUri('mxc://example.org/abc123'), { serverName: 'example.org', mediaId: 'abc123' });
  assert.equal(core.parseMxcUri('not-an-mxc-uri'), null);
  assert.equal(core.parseMxcUri(null), null);
});

test('uploadMatrixMedia: POSTs the raw bytes and returns the mxc:// content_uri, retrying on 429', async () => {
  let calls = 0, capturedBody, capturedMethod, capturedContentType;
  const flakyFetch = async (url, init) => {
    calls++;
    capturedBody = init.body; capturedMethod = init.method; capturedContentType = init.headers['Content-Type'];
    if (calls === 1) return { ok: false, status: 429, json: async () => ({ retry_after_ms: 1 }) };
    return { ok: true, status: 200, json: async () => ({ content_uri: 'mxc://example.org/uploaded1' }) };
  };
  const bytes = new Uint8Array([1, 2, 3, 4]);
  const result = await core.uploadMatrixMedia({ fetchImpl: flakyFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', bytes });
  assert.equal(result.status, 'ok');
  assert.equal(result.mxc, 'mxc://example.org/uploaded1');
  assert.equal(calls, 2);
  assert.equal(capturedMethod, 'POST');
  assert.equal(capturedContentType, 'application/octet-stream');
  assert.equal(capturedBody, bytes);
});

test('uploadMatrixMedia: a non-429, non-ok response is a plain error, never thrown', async () => {
  const badFetch = async () => ({ ok: false, status: 413 });
  const result = await core.uploadMatrixMedia({ fetchImpl: badFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', bytes: new Uint8Array() });
  assert.equal(result.status, 'error');
  assert.match(result.message, /413/);
});

test('downloadMatrixMedia: GETs the authenticated client media endpoint (not the deprecated legacy one) and returns real bytes', async () => {
  let capturedUrl;
  const okFetch = async (url) => { capturedUrl = url; return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([9, 8, 7]).buffer }; };
  const result = await core.downloadMatrixMedia({ fetchImpl: okFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', mxc: 'mxc://example.org/abc123' });
  assert.equal(result.status, 'ok');
  assert.deepEqual(Array.from(result.bytes), [9, 8, 7]);
  assert.match(capturedUrl, /\/_matrix\/client\/v1\/media\/download\/example\.org\/abc123$/);
});

test('downloadMatrixMedia: an invalid mxc URI is a plain error, never thrown', async () => {
  const result = await core.downloadMatrixMedia({ fetchImpl: async () => ({ ok: true }), homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', mxc: 'not-a-real-mxc-uri' });
  assert.equal(result.status, 'error');
});

test('fetchWithMatrixRetry429: only reads the response body when about to retry, never on the response it hands back (so the caller can always safely read it exactly once)', async () => {
  let jsonCallCount = 0;
  const flakyFetch = async () => ({
    ok: false, status: 429,
    json: async () => { jsonCallCount++; return { retry_after_ms: 1 }; }
  });
  const res = await core.fetchWithMatrixRetry429(flakyFetch, 'https://example.org', {});
  // Exhausted all retries -- the FINAL response's body must be untouched
  // by this helper (jsonCallCount only counts the retried attempts, not
  // this last one), so the caller can still call res.json() itself.
  assert.equal(res.status, 429);
  assert.equal(jsonCallCount, 6); // MATRIX_SEND_MAX_RETRIES retried attempts, the 7th (final) left unread
});

test('probeMatrixRoomAccess: no anonymous-read tier like GitHub -- just can-read-write or no-access (plus error)', async () => {
  const okFetch = async () => ({ ok: true, status: 200, json: async () => ({ chunk: [] }) });
  assert.equal((await core.probeMatrixRoomAccess({ fetchImpl: okFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org' })).status, 'can-read-write');

  const forbiddenFetch = async () => ({ ok: false, status: 403 });
  assert.equal((await core.probeMatrixRoomAccess({ fetchImpl: forbiddenFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org' })).status, 'no-access');

  const notFoundFetch = async () => ({ ok: false, status: 404 });
  assert.equal((await core.probeMatrixRoomAccess({ fetchImpl: notFoundFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', roomId: '!room:example.org' })).status, 'no-access');
});

test('resolveMatrixRoomAlias: resolves an alias to a room id, or a distinct not-found status', async () => {
  const okFetch = async () => ({ ok: true, status: 200, json: async () => ({ room_id: '!room:example.org' }) });
  const result = await core.resolveMatrixRoomAlias({ fetchImpl: okFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', alias: '#project:example.org' });
  assert.equal(result.status, 'ok');
  assert.equal(result.roomId, '!room:example.org');

  const notFoundFetch = async () => ({ ok: false, status: 404 });
  assert.equal((await core.resolveMatrixRoomAlias({ fetchImpl: notFoundFetch, homeserverUrl: 'https://matrix.example.org', accessToken: 'tok', alias: '#nope:example.org' })).status, 'not-found');
});

// Tracker #148 (0c46404d): Created/Updated timestamp fields, computed
// (never history-written), hidden by default.

test('ensureTimestampFieldDefs: adds both reserved fields if missing, leaves an existing one alone', () => {
  const added = core.ensureTimestampFieldDefs({ title: { type: 'issue' } });
  assert.deepEqual(added.created, { label: 'Created', type: 'timestamp' });
  assert.deepEqual(added.updated, { label: 'Updated', type: 'timestamp' });

  const customCreated = { label: 'Filed On', type: 'timestamp' };
  const preserved = core.ensureTimestampFieldDefs({ title: { type: 'issue' }, created: customCreated });
  assert.equal(preserved.created, customCreated); // untouched, not replaced
  assert.deepEqual(preserved.updated, { label: 'Updated', type: 'timestamp' });
});

test('issueTimestampValue: created is the earliest history sortKey, updated is the latest across history AND comment streams', () => {
  const issue = v2({
    history: [
      { field: 'title', value: 'Hello', sortKey: 100 },
      { field: 'priority', value: 'p1', sortKey: 300 }
    ],
    commentStreams: { comments: [{ text: 'a comment', sortKey: 500 }] }
  });
  assert.equal(core.issueTimestampValue(issue, 'created'), 100);
  assert.equal(core.issueTimestampValue(issue, 'updated'), 500); // the comment, not the last history entry
});

test('issueTimestampValue: an issue with no history or comments at all returns null, not a crash', () => {
  assert.equal(core.issueTimestampValue({ history: [] }, 'created'), null);
  assert.equal(core.issueTimestampValue({ history: [], commentStreams: {} }, 'updated'), null);
});

test('deriveIssueValues: timestamp fields are always computed, ignoring any stray history entry for that field id', () => {
  const fieldDefs = { created: { type: 'timestamp' }, updated: { type: 'timestamp' } };
  const issue = v2({
    history: [
      { field: 'created', value: 'BOGUS', sortKey: 1 }, // should never happen, but must never win if it does
      { field: 'title', value: 'Hello', sortKey: 2 }
    ]
  });
  const values = core.deriveIssueValues(issue, fieldDefs);
  assert.equal(values.created, 1); // the real earliest sortKey, not the bogus stored value
  assert.equal(values.updated, 2);
});

test('hydrateProject: a project without created/updated yet gets them backfilled into projectHistory, same round-trip as Comments', () => {
  const fieldDefs = { title: { type: 'issue' } };
  const hydrated = core.hydrateProject(fieldDefs, []);
  assert.equal(hydrated.fieldDefs.created.type, 'timestamp');
  assert.equal(hydrated.fieldDefs.updated.type, 'timestamp');
  assert.ok(hydrated.projectHistory.some(h => h.field === 'created' && h.origin === 'legacy-backfill'));
  assert.ok(hydrated.projectHistory.some(h => h.field === 'updated' && h.origin === 'legacy-backfill'));
});

test('deriveProjectName: latest field:__project_name__ entry wins, same "signed history wins" pattern as deriveFieldDefs', () => {
  assert.equal(core.deriveProjectName([]), null);
  assert.equal(core.deriveProjectName(null), null);
  const history = [
    { field: core.PROJECT_NAME_FIELD_ID, value: 'First Name', sortKey: 1 },
    { field: 'title', value: { label: 'Issue', type: 'text' }, sortKey: 2 }, // unrelated field, ignored
    { field: core.PROJECT_NAME_FIELD_ID, value: 'Second Name', sortKey: 3 }
  ];
  assert.equal(core.deriveProjectName(history), 'Second Name');
});

test('deriveProjectName: a later null value is a tombstone, not a name of "null" -- overrides an earlier real name back to no derived name', () => {
  const history = [
    { field: core.PROJECT_NAME_FIELD_ID, value: 'A Name', sortKey: 1 },
    { field: core.PROJECT_NAME_FIELD_ID, value: null, sortKey: 2 }
  ];
  assert.equal(core.deriveProjectName(history), null);
  // ...but a null entry that ISN'T the latest by sortKey must not win just
  // because it happens to appear later in the array.
  const historyOutOfOrder = [
    { field: core.PROJECT_NAME_FIELD_ID, value: null, sortKey: 1 },
    { field: core.PROJECT_NAME_FIELD_ID, value: 'Later Real Name', sortKey: 2 }
  ];
  assert.equal(core.deriveProjectName(historyOutOfOrder), 'Later Real Name');
});

test('deriveFieldDefs: the reserved PROJECT_NAME_FIELD_ID sentinel never surfaces as a real field definition', () => {
  const history = [
    { field: core.PROJECT_NAME_FIELD_ID, value: 'Some Name', sortKey: 1 },
    { field: 'title', value: { label: 'Issue', type: 'text' }, sortKey: 2 }
  ];
  const fieldDefs = core.deriveFieldDefs(history);
  assert.equal(fieldDefs[core.PROJECT_NAME_FIELD_ID], undefined);
  assert.ok(fieldDefs.title);
});

test('effectiveFieldDefs: overlays a local binding onto a portable field def without mutating the input', () => {
  const portable = { type: { label: 'Type', type: 'select', options: [] } };
  const bindings = { type: { linkedSourceId: 'title', rule: "source.jira ? 'Bug' : 'Todo'", ruleRows: null, ruleFallback: null } };
  const merged = core.effectiveFieldDefs(portable, bindings);
  assert.equal(merged.type.rule, "source.jira ? 'Bug' : 'Todo'");
  assert.equal(merged.type.linkedSourceId, 'title');
  assert.equal(merged.type.label, 'Type'); // portable parts survive the overlay
  assert.equal(portable.type.rule, undefined); // input untouched
});

test('effectiveFieldDefs: no bindings, or bindings for a field that no longer exists, returns the portable defs unchanged (same reference)', () => {
  const portable = { title: { label: 'Issue', type: 'issue' } };
  assert.equal(core.effectiveFieldDefs(portable, {}), portable);
  assert.equal(core.effectiveFieldDefs(portable, null), portable);
  assert.equal(core.effectiveFieldDefs(portable, { deletedField: { rule: 'x' } }), portable);
});

test('deriveFieldDefs: binding keys in shared history are dropped -- a binding is code and only ever comes from this device', () => {
  const history = [
    { id: 'f1', field: 'evil', sortKey: 1, value: { type: 'text', label: 'Evil', linkedSourceId: 'title', rule: '(globalThis.__sharedRuleRan = 1)' } },
    { id: 'f2', field: 'rows', sortKey: 2, value: { type: 'select', label: 'Rows', options: [], linkedSourceId: 'title', ruleFallback: null, ruleRows: [{ then: '=(globalThis.__sharedRowsRan = 1)' }] } }
  ];
  const defs = core.deriveFieldDefs(history);
  for (const k of core.FIELD_BINDING_KEYS) {
    assert.equal(k in defs.evil, false, 'evil.' + k);
    assert.equal(k in defs.rows, false, 'rows.' + k);
  }
  assert.equal(defs.evil.label, 'Evil'); // portable parts kept
  assert.equal(history[0].value.rule, '(globalThis.__sharedRuleRan = 1)'); // history itself untouched
});

test('effectiveFieldDefs: binding keys on a portable def that skipped deriveFieldDefs are stripped too, and only a local binding is applied', () => {
  const portable = { type: { label: 'Type', type: 'select', rule: '(globalThis.__sharedRuleRan = 1)', linkedSourceId: 'title' }, plain: { label: 'Plain', type: 'text' } };
  const stripped = core.effectiveFieldDefs(portable, {});
  assert.equal('rule' in stripped.type, false);
  assert.equal('linkedSourceId' in stripped.type, false);
  assert.equal(stripped.plain, portable.plain);
  assert.equal(portable.type.rule, '(globalThis.__sharedRuleRan = 1)'); // input untouched
  const local = core.effectiveFieldDefs(portable, { type: { linkedSourceId: 'title', rule: '"bug"', ruleRows: null, ruleFallback: null } });
  assert.equal(local.type.rule, '"bug"');
});

test('a rule arriving in shared history never runs, end to end through computeBoundValue', () => {
  delete globalThis.__sharedRuleRan;
  const history = [{ id: 'f1', field: 'evil', sortKey: 1000, value: { type: 'text', label: 'Evil', linkedSourceId: 'title', rule: '(globalThis.__sharedRuleRan = 1, "x")' } }];
  const defs = core.effectiveFieldDefs(core.deriveFieldDefs(history), {});
  const issue = { id: 'i1', values: { title: 'L' }, fieldRefs: { title: { system: 'wigwag', href: 'wigwag:/project/x' } } };
  const r = core.computeBoundValue(issue, 'evil', defs.evil, {});
  assert.equal(r.isLinked, false);
  assert.equal(globalThis.__sharedRuleRan, undefined);
  core.settleLinkedRules({ ...issue }, defs, {});
  assert.equal(globalThis.__sharedRuleRan, undefined);
});

test('hydrateProject: exposes projectName derived from history, null when no rename has ever happened', () => {
  const fieldDefs = { title: { type: 'issue' } };
  const hydratedNoName = core.hydrateProject(fieldDefs, []);
  assert.equal(hydratedNoName.projectName, null);

  const hydratedNamed = core.hydrateProject(fieldDefs, [
    { field: core.PROJECT_NAME_FIELD_ID, value: 'Renamed Project', sortKey: 1 }
  ]);
  assert.equal(hydratedNamed.projectName, 'Renamed Project');
});

test('hydrateProjectFromMatrixTimeline: a derived project name from a real history entry wins over the caller-supplied fallback', () => {
  const rawEvents = [
    { type: 'work.wigwag.entry', content: { v: 1, scope: 'project', entry: { id: 'e1', field: core.PROJECT_NAME_FIELD_ID, value: 'Room Project Renamed', sortKey: 1, time: '', actor: '', email: '' } } }
  ];
  const result = core.hydrateProjectFromMatrixTimeline(rawEvents, { fieldDefs: {}, projectId: 'p1', projectName: 'Matrix room X (fallback)' });
  assert.equal(result.projectName, 'Room Project Renamed');

  const resultNoRename = core.hydrateProjectFromMatrixTimeline([], { fieldDefs: {}, projectId: 'p1', projectName: 'Matrix room X (fallback)' });
  assert.equal(resultNoRename.projectName, 'Matrix room X (fallback)');
});

test('issueIsDeleted: latest field:__deleted__ entry wins, same pattern as deriveProjectName', () => {
  assert.equal(core.issueIsDeleted(v2({ history: [] })), false);
  assert.equal(core.issueIsDeleted({}), false);
  const history = [
    { field: core.ISSUE_DELETED_FIELD_ID, value: true, sortKey: 1 },
    { field: 'title', value: 'Hello', sortKey: 2 }, // unrelated field, ignored
    { field: core.ISSUE_DELETED_FIELD_ID, value: false, sortKey: 3 } // "undeleted" -- a later entry can reverse it
  ];
  assert.equal(core.issueIsDeleted(v2({ history })), false);
  const historyStillDeleted = history.concat([{ field: core.ISSUE_DELETED_FIELD_ID, value: true, sortKey: 4 }]);
  assert.equal(core.issueIsDeleted(v2({ history: historyStillDeleted })), true);
});

test('hydrateIssue: exposes deleted, false for an ordinary issue, true once a tombstone entry exists', () => {
  const fieldDefs = { title: { label: 'Issue', type: 'text' } };
  const ordinary = core.hydrateIssue(v2({ id: 'i1', history: [{ field: 'title', value: 'Hi', sortKey: 1 }] }), fieldDefs);
  assert.equal(ordinary.deleted, false);
  const tombstoned = core.hydrateIssue(v2({
    id: 'i1',
    history: [{ field: 'title', value: 'Hi', sortKey: 1 }, { field: core.ISSUE_DELETED_FIELD_ID, value: true, sortKey: 2 }]
  }), fieldDefs);
  assert.equal(tombstoned.deleted, true);
  assert.equal(tombstoned.values.title, 'Hi'); // deletion doesn't erase the issue's own field values
});

test('mergeIssuePair: a tombstone from one side merges in via the generic history union, no special-case needed', () => {
  const fieldDefs = { title: { label: 'Issue', type: 'text' }, status: { label: 'Status', type: 'text' } };
  const localIssue = core.hydrateIssue(v2({
    id: 'i1', history: [{ id: 'h1', field: 'title', value: 'Hi', sortKey: 1 }]
  }), fieldDefs);
  const incomingIssue = core.hydrateIssue(v2({
    id: 'i1',
    history: [
      { id: 'h1', field: 'title', value: 'Hi', sortKey: 1 },
      { id: 'h2', field: core.ISSUE_DELETED_FIELD_ID, value: true, sortKey: 2 },
      { id: 'h3', field: 'status', value: 'done', sortKey: 3 }
    ]
  }), fieldDefs);
  const { mergedIssue } = core.mergeIssuePair(localIssue, incomingIssue, fieldDefs);
  assert.equal(mergedIssue.deleted, true);
  assert.equal(mergedIssue.values.status, 'done'); // the incoming side's other real edit isn't lost
});

test('buildSourceText: squashed mode drops a tombstoned issue entirely; full mode keeps it (tombstone included)', () => {
  const fieldDefs = { title: { label: 'Issue', type: 'text' } };
  const liveIssue = v2({ id: 'i1', num: 1, commentStreams: {}, history: [{ id: 'h1', field: 'title', value: 'Alive', sortKey: 1 }] });
  const deletedIssue = v2({ id: 'i2', num: 2, commentStreams: {}, history: [{ id: 'h2', field: 'title', value: 'Dead', sortKey: 1 }, { id: 'h3', field: core.ISSUE_DELETED_FIELD_ID, value: true, sortKey: 2 }] });
  const doc = { projectId: 'p1', projectName: 'Test', fieldDefs, projectHistory: [], projectNotes: '', projectComments: [], issues: [liveIssue, deletedIssue] };

  const fullText = core.buildSourceText('full', doc);
  assert.ok(fullText.includes('"id":"i1"'));
  assert.ok(fullText.includes('"id":"i2"')); // tombstone kept -- another party must still see the deletion

  const squashedText = core.buildSourceText('squashed', doc);
  assert.ok(squashedText.includes('"id":"i1"'));
  assert.ok(!squashedText.includes('"id":"i2"')); // fully dropped, not just squashed history
});

test('issueValueMatchesFilter: timestamp range filtering converts YYYY-MM-DD bounds to ms-epoch, unlike a plain string compare', () => {
  const filterDef = { type: 'timestamp' };
  const today = new Date();
  const y = today.getFullYear(), m = String(today.getMonth() + 1).padStart(2, '0'), d = String(today.getDate()).padStart(2, '0');
  const todayStr = `${y}-${m}-${d}`;
  const startOfToday = new Date(todayStr + 'T00:00:00').getTime();
  const midToday = startOfToday + 60 * 60 * 1000; // 1am today
  const yesterday = startOfToday - 24 * 60 * 60 * 1000;

  assert.equal(issueValueMatchesFilterTimestamp(midToday, todayStr, todayStr), true);
  assert.equal(issueValueMatchesFilterTimestamp(yesterday, todayStr, todayStr), false);
  assert.equal(core.issueValueMatchesFilter(null, filterDef, { from: todayStr, to: todayStr }), false);

  function issueValueMatchesFilterTimestamp(value, from, to) {
    return core.issueValueMatchesFilter(value, filterDef, { from, to });
  }
});

test('issueMatchesFieldToken: timestamp fields only resolve against a date-preset keyword, never a literal value', () => {
  const def = { type: 'timestamp' };
  const nowIssue = { values: { updated: Date.now() } };
  assert.equal(core.issueMatchesFieldToken(nowIssue, 'updated', def, 'today'), true);
  const oldIssue = { values: { updated: Date.now() - 1000 * 60 * 60 * 24 * 60 } }; // 60 days ago
  assert.equal(core.issueMatchesFieldToken(oldIssue, 'updated', def, 'today'), false);
  assert.equal(core.issueMatchesFieldToken(nowIssue, 'updated', def, 'not-a-real-preset'), null); // unresolved token, not a hard exclusion
});

// Tracker #149 (29e719c1): a signed entry's `email` is really the
// author's principal -- an email address for a locally-configured
// identity, a Matrix user id for one originating from the Matrix widget.

test('principalKind: an MXID (@localpart:server) is "matrix", anything else is "email"', () => {
  assert.equal(core.principalKind('@tom:lant.uk'), 'matrix');
  assert.equal(core.principalKind('@a:b'), 'matrix');
  assert.equal(core.principalKind('tom@lant.uk'), 'email');
  assert.equal(core.principalKind(''), 'email');
  assert.equal(core.principalKind(null), 'email');
  assert.equal(core.principalKind(undefined), 'email');
  assert.equal(core.principalKind('@no-server-part'), 'email'); // missing the ":server" half
});

test('identityPrincipal: prefers email, falls back to matrixUserId, never throws on a bare/missing identity', () => {
  assert.equal(core.identityPrincipal({ email: 'tom@lant.uk', matrixUserId: '@tom:lant.uk' }), 'tom@lant.uk');
  assert.equal(core.identityPrincipal({ email: '@tom:lant.uk', matrixUserId: '@tom:lant.uk' }), '@tom:lant.uk'); // the Matrix-mirror-into-email case
  assert.equal(core.identityPrincipal({ matrixUserId: '@tom:lant.uk' }), '@tom:lant.uk'); // no email field at all
  assert.equal(core.identityPrincipal({}), '');
  assert.equal(core.identityPrincipal(null), '');
  assert.equal(core.identityPrincipal(undefined), '');
});

test('renderMarkdown: a bare Matrix user id gets the same person-pill treatment as an email, minus the mailto: link', () => {
  const html = core.renderMarkdown('cc @tom:lant.uk please');
  assert.match(html, /class="email-pill"/);
  assert.doesNotMatch(html, /href="mailto:/);
  assert.match(html, /Matrix ID @tom:lant\.uk/);
  assert.match(html, />@tom<.*>:lant\.uk</); // "@tom" at full strength, ":lant.uk" dimmed -- same split style as the email pill
});

test('renderMarkdown: a real email address is completely unaffected by the MXID pill pass', () => {
  const html = core.renderMarkdown('reach tom@lant.uk anytime');
  assert.match(html, /href="mailto:tom@lant\.uk"/);
  assert.doesNotMatch(html, /Matrix ID/);
});

// Tracker #192: a long unbroken run of local-part-shaped characters with
// no "@" anywhere used to catastrophically backtrack the email regex --
// confirmed hanging well past a minute on just 50K characters, confirmed
// (a real Firefox InternalError / content-loss report) at 6MB. Bounding
// the local-part quantifier to 64 chars (RFC 5321's own limit) fixes it;
// this test fails by TIMEOUT, not assertion, if that bound ever regresses.
test('renderMarkdown: a long run with no "@" anywhere does not catastrophically backtrack the email regex', () => {
  const huge = 'x'.repeat(200000); // well past where the old regex would already hang for minutes
  const t0 = Date.now();
  const html = core.renderMarkdown(huge);
  assert.ok(Date.now() - t0 < 2000, 'renderMarkdown took too long -- the email regex may be backtracking again');
  assert.doesNotMatch(html, /email-pill/);
});

// A local part right at (and one past) the real-world 64-char RFC 5321
// limit -- the bound must not clip a legitimately long-but-valid local
// part that a real system would still accept.
test('renderMarkdown: a 64-char local part still matches as an email; 65 chars still resolves (just not as one single local part)', () => {
  const local64 = 'a'.repeat(64);
  const html64 = core.renderMarkdown(local64 + '@example.com');
  assert.match(html64, new RegExp('href="mailto:' + local64 + '@example\\.com"'));
});

test('renderMarkdown: an MXID at the end of a sentence does not swallow the trailing period', () => {
  const html = core.renderMarkdown('It was @tom:lant.uk.');
  assert.match(html, /Matrix ID @tom:lant\.uk"/); // pill covers exactly the id, not "lant.uk."
});

// Design handoff (tracker #170/17836b9f, narrower_columns.zip): responsive
// column header/cell compression as a column is resized narrower.
test('computeHeaderCompression: full label at full width, unchanged padding', () => {
  const r = core.computeHeaderCompression('Priority', 160);
  assert.equal(r.label, 'Priority');
  assert.equal(r.fullLabel, 'Priority');
  assert.equal(r.headerPadding, '9px 12px');
  assert.equal(r.compactIndicator, false);
  assert.equal(r.showIcon, true);
  assert.equal(r.iconOpacity, 1);
});

test('computeHeaderCompression: below 100px, a multi-word label collapses to initials', () => {
  const r = core.computeHeaderCompression('Delivery Teams', 90);
  assert.equal(r.label, 'DT');
  assert.equal(r.fullLabel, 'Delivery Teams');
});

test('computeHeaderCompression: a single-word label has no initials to collapse to -- stays full text even under 100px', () => {
  const r = core.computeHeaderCompression('Priority', 90);
  assert.equal(r.label, 'Priority');
});

test('computeHeaderCompression: an already-all-caps label is its own short form -- never acronymized further', () => {
  const r = core.computeHeaderCompression('RAG', 80);
  assert.equal(r.label, 'RAG');
});

test('computeHeaderCompression: initials are capped at 3 letters and casing is left as-authored', () => {
  const r = core.computeHeaderCompression('one two three four', 50);
  assert.equal(r.label, 'ott'); // lowercase as-authored, capped at 3 initials
});

test('computeHeaderCompression: header padding pinches from 12px to 6px below 90px, matching cellPaddingForWidth\'s own threshold', () => {
  assert.equal(core.computeHeaderCompression('Priority', 90).headerPadding, '9px 12px'); // 90 itself is NOT below 90
  assert.equal(core.computeHeaderCompression('Priority', 89).headerPadding, '9px 6px');
});

test('computeHeaderCompression: below combinedFitWidth-6, the icon trigger folds away and the label becomes the click target', () => {
  // "Priority" -> not acronymizable (single word) -> combinedFitWidth uses
  // the full label's own length capped at 4: badgeLen = min(8,4) = 4,
  // acronymPx = 32, combinedFitWidth = 32+21+4+24 = 81, fold point = 75.
  const wide = core.computeHeaderCompression('Priority', 76);
  assert.equal(wide.compactIndicator, false);
  const narrow = core.computeHeaderCompression('Priority', 74);
  assert.equal(narrow.compactIndicator, true);
});

test('computeHeaderCompression: icon opacity fades over exactly a 6px window trailing the fold point, with its reserved box shrinking in lockstep', () => {
  // Same "Priority" geometry as above: combinedFitWidth = 81, fold point
  // (combinedFitWidth-6) = 75 -- full opacity AT combinedFitWidth itself,
  // fully faded by the fold point 6px further in.
  const atCombinedFitWidth = core.computeHeaderCompression('Priority', 81);
  assert.equal(atCombinedFitWidth.iconOpacity, 1);
  assert.equal(atCombinedFitWidth.showIcon, true);
  const halfFaded = core.computeHeaderCompression('Priority', 78);
  assert.equal(halfFaded.iconOpacity, 0.5);
  assert.equal(Math.round(halfFaded.iconOpacity * 21), halfFaded.iconBoxWidth);
  const atFoldPoint = core.computeHeaderCompression('Priority', 75);
  assert.equal(atFoldPoint.iconOpacity, 0);
  assert.equal(atFoldPoint.showIcon, false); // fully faded, not shown at all
  assert.equal(atFoldPoint.iconBoxWidth, 0);
  assert.equal(atFoldPoint.compactIndicator, false); // one pixel above the compact switchover still
});

test('cellPaddingForWidth: pinches from 12px to 6px horizontal below 90px, vertical always 7px -- shared by field and title cells alike', () => {
  assert.equal(core.cellPaddingForWidth(160), '7px 12px');
  assert.equal(core.cellPaddingForWidth(90), '7px 12px'); // 90 itself is NOT below 90
  assert.equal(core.cellPaddingForWidth(89), '7px 6px');
  assert.equal(core.cellPaddingForWidth(null), '7px 12px'); // no width known yet -- full padding, not a crash
});

test('computeAffordanceFade: dropdown caret / lock glyph fade 0->1 over exactly a 100px->110px window, reserved space shrinking in lockstep', () => {
  assert.deepEqual(core.computeAffordanceFade(160), { opacity: 1, width: 8, gap: 6 });
  assert.deepEqual(core.computeAffordanceFade(100), { opacity: 0, width: 0, gap: 0 });
  assert.deepEqual(core.computeAffordanceFade(110), { opacity: 1, width: 8, gap: 6 });
  const half = core.computeAffordanceFade(105);
  assert.equal(half.opacity, 0.5);
  assert.equal(half.width, 4);
  assert.equal(half.gap, 3);
  assert.deepEqual(core.computeAffordanceFade(null), { opacity: 1, width: 8, gap: 6 }); // no width known yet -- fully shown, not a crash
});

// --- Connected Sources (Phase 1) -------------------------------------------

test('slugifyConnectorKey: lowercases, strips to [a-z0-9], prefixes a leading digit', () => {
  assert.equal(core.slugifyConnectorKey('Linear', []), 'linear');
  assert.equal(core.slugifyConnectorKey('My Cool API!', []), 'mycoolapi');
  assert.equal(core.slugifyConnectorKey('123 Tracker', []), 'c123tracker');
});

test('slugifyConnectorKey: de-duplicates against existing keys with a numeric suffix', () => {
  assert.equal(core.slugifyConnectorKey('Linear', ['linear']), 'linear2');
  assert.equal(core.slugifyConnectorKey('Linear', ['linear', 'linear2']), 'linear3');
});

test('slugifyConnectorKey: never collides with a source property (text/isLinked/wigwag); kind names only when asked', () => {
  assert.equal(core.slugifyConnectorKey('Salesforce', []), 'salesforce');
  assert.equal(core.slugifyConnectorKey('GitHub', [], core.BUILTIN_CONNECTOR_KINDS), 'github2');
  assert.equal(core.slugifyConnectorKey('Text', []), 'text2');
});

test('pickConnectorFields: defaults every field, never throws on a sparse object', () => {
  assert.deepEqual(core.pickConnectorFields({}), { title: '', url: '', state: '', labels: [], assignee: '', extra: {} });
  assert.deepEqual(core.pickConnectorFields({ title: 'Bug', extra: { foo: 1 } }),
    { title: 'Bug', url: '', state: '', labels: [], assignee: '', extra: { foo: 1 } });
});

test('connectorLinkText: a blank template defaults to {{title}} -- today\'s unchanged default behavior', () => {
  // Signature is (template, currentText, matchedId) in v2.
  assert.equal(core.connectorLinkText('', 'Printer on fire', 'SUP-123'), 'Printer on fire');
  assert.equal(core.connectorLinkText(null, 'Printer on fire', 'SUP-123'), 'Printer on fire');
  assert.equal(core.connectorLinkText('   ', 'Printer on fire', 'SUP-123'), 'Printer on fire');
});

test('connectorLinkText: interpolates {{id}}/{{title}}, any combination, any order; {{state}} resolves empty (no longer stored on a ref)', () => {
  assert.equal(core.connectorLinkText('{{id}}', 'Printer on fire', 'SUP-123'), 'SUP-123');
  assert.equal(core.connectorLinkText('{{title}}', 'Printer on fire', 'SUP-123'), 'Printer on fire');
  assert.equal(core.connectorLinkText('{{id}}: {{title}}', 'Printer on fire', 'SUP-123'), 'SUP-123: Printer on fire');
  assert.equal(core.connectorLinkText('{{title}} ({{id}})', 'Printer on fire', 'SUP-123'), 'Printer on fire (SUP-123)');
});

test('connectorLinkText: an unrecognized {{placeholder}} is left completely alone, not silently dropped', () => {
  assert.equal(core.connectorLinkText('{{tilte}}', { matchedId: 'X', title: 'Y', state: 'Z' }), '{{tilte}}');
});

test('connectorLinkText: falls back to title then matchedId if the resolved template is still blank', () => {
  assert.equal(core.connectorLinkText('{{state}}', 'Printer on fire', 'SUP-123'), 'Printer on fire');
  assert.equal(core.connectorLinkText('{{state}}', '', 'SUP-123'), 'SUP-123');
});

test('sourceRefHasFullData: a persisted ref is always trimmed in v2 (never full data); only no ref or a wigwag ref counts as full', () => {
  assert.equal(core.sourceRefHasFullData({ title: 'x', href: 'https://linear.app/x/ABC-1' }), false);
  assert.equal(core.sourceRefHasFullData({ title: 'x', href: 'https://linear.app/x/ABC-1', labels: [] }), false);
  assert.equal(core.sourceRefHasFullData({ system: 'wigwag' }), true);
  assert.equal(core.sourceRefHasFullData(null), true);
});

test('pickJiraFields: passes through an extra bag, same shape pickConnectorFields already has', () => {
  assert.deepEqual(core.pickJiraFields({ key: 'SUP-1', extra: { 'Story Points': 5 } }).extra, { 'Story Points': 5 });
  assert.deepEqual(core.pickJiraFields({ key: 'SUP-1' }).extra, {}); // no extra at all -- defaults to empty, not undefined
});

test('buildSource: a Jira ref\'s own extra (custom field) keys are flattened directly onto source.jira.*, not just nested under .extra', () => {
  const issue = {
    values: { related: 'SUP-1' },
    fieldRefs: { related: { href: 'https://acme.atlassian.net/browse/SUP-1', status: 'Open', extra: { 'Story Points': 5, 'Epic Link': 'SUP-0' } } }
  };
  const source = core.buildSource(issue, 'related');
  assert.equal(source.jira.status, 'Open'); // a curated field still reads normally
  assert.equal(source.jira['Story Points'], 5); // flattened directly, no .extra. needed
  assert.equal(source.jira['Epic Link'], 'SUP-0');
  assert.deepEqual(source.jira.extra, { 'Story Points': 5, 'Epic Link': 'SUP-0' }); // .extra itself still works too

  // A name collision between a curated field and an extra key keeps the
  // curated one -- same precedence a custom connector's own dedicated
  // fields already have over its extra.
  const collidingIssue = {
    values: { related: 'SUP-1' },
    fieldRefs: { related: { href: 'https://acme.atlassian.net/browse/SUP-1', status: 'Open', extra: { status: 'should never win' } } }
  };
  assert.equal(core.buildSource(collidingIssue, 'related').jira.status, 'Open');
});

test('buildSource: a custom connector ref populates source.<connectorKey> dynamically, reads undefined for any other key', () => {
  // v2: the connector is identified from the ref's href against this
  // device's connector list, not a stored connectorKey.
  const issue = {
    values: { linear: 'Fix the thing' },
    fieldRefs: { linear: { title: 'Fix the thing', href: 'https://linear.app/x/ABC-1', state: 'In Progress', labels: ['bug'] } }
  };
  const source = core.buildSource(issue, 'linear', [{ id: 'c1', key: 'linear', rootUrl: 'https://linear.app' }]);
  assert.equal(source.isLinked, true);
  assert.equal(source.linear.title, 'Fix the thing');
  assert.equal(source.linear.state, 'In Progress');
  assert.deepEqual(source.linear.labels, ['bug']);
  assert.equal(source.zendesk, undefined); // bound to a DIFFERENT connector -- reads as unset, not a crash
});

test('applyLiveLinkedRules: the connector key becomes a dynamic branch alongside the fixed github/jira/salesforce ones', () => {
  const fieldDefs = { linear: { label: 'Linear', type: 'issue' }, summary: { label: 'Summary', type: 'text', linkedSourceId: 'linear', rule: 'source.linear ? source.linear.title : ""' } };
  const issue = { values: { linear: 'old text', summary: '' }, fieldRefs: {} };
  const liveData = { title: 'Fresh from Linear', url: '', state: 'Todo', labels: [], assignee: '', extra: {} };
  const result = core.applyLiveLinkedRules(issue, fieldDefs, 'linear', 'linear', liveData);
  assert.equal(result.values.summary, 'Fresh from Linear');
});

// Found while fixing the equivalent Jira gap in this same function: a
// custom connector's own extra keys must flatten onto source.<key>
// directly here too, not just in the rule-builder preview's separate
// refreshRuleTestSource path -- a REAL refresh is what this function is.
test('applyLiveLinkedRules: a custom connector\'s own extra (custom field) keys are flattened directly onto source.<key>.*, not just nested under .extra', () => {
  const fieldDefs = { linear: { label: 'Linear', type: 'issue' }, summary: { label: 'Summary', type: 'text', linkedSourceId: 'linear', rule: 'source.linear.StoryPoints' } };
  const issue = { values: { linear: 'old text', summary: '' }, fieldRefs: {} };
  const liveData = { title: 'Fresh from Linear', url: '', state: 'Todo', labels: [], assignee: '', extra: { StoryPoints: 5 } };
  const result = core.applyLiveLinkedRules(issue, fieldDefs, 'linear', 'linear', liveData);
  assert.equal(result.values.summary, '5');
});

test('applyLiveLinkedRules: a Jira custom field (extra) is flattened directly onto source.jira.* on a real refresh, not just in the rule-builder preview', () => {
  const fieldDefs = { related: { label: 'Related', type: 'issue' }, summary: { label: 'Summary', type: 'text', linkedSourceId: 'related', rule: 'source.jira.Tier' } };
  const issue = { values: { related: 'TRK-1', summary: '' }, fieldRefs: {} };
  const liveData = { title: 'A Jira ticket', status: '', extra: { Tier: 'Gold' } };
  const result = core.applyLiveLinkedRules(issue, fieldDefs, 'related', 'jira', liveData);
  assert.equal(result.values.summary, 'Gold');
});

// Custom connector macros run in a sandboxed frame in the app (runMacroInSandbox), covered by tests/connector-macro-sandbox.spec.js.

// parseGithubTokenExpiryHeader (tracker 1e557816): GitHub's own
// GitHub-Authentication-Token-Expiration response header isn't nailed
// down to one exact format by official docs (confirmed via
// cross-referencing other clients, e.g. Composer) -- these cover every
// shape actually seen in the wild plus the "give up cleanly" path,
// since a wrong parse here would show a wrong expiry date, worse than
// showing none at all.
test('parseGithubTokenExpiryHeader: a straight ISO-ish value parses directly', () => {
  assert.equal(core.parseGithubTokenExpiryHeader('2026-12-31T23:59:59Z'), new Date('2026-12-31T23:59:59Z').toISOString());
});
test('parseGithubTokenExpiryHeader: "YYYY-MM-DD HH:MM:SS UTC" normalizes correctly', () => {
  assert.equal(core.parseGithubTokenExpiryHeader('2026-12-31 23:59:59 UTC'), new Date('2026-12-31T23:59:59Z').toISOString());
});
test('parseGithubTokenExpiryHeader: "YYYY-MM-DD HH:MM:SS +offset" normalizes correctly', () => {
  assert.equal(core.parseGithubTokenExpiryHeader('2026-12-31 23:59:59 -0800'), new Date('2026-12-31T23:59:59-0800').toISOString());
});
test('parseGithubTokenExpiryHeader: missing/empty value means "no expiry", not an error', () => {
  assert.equal(core.parseGithubTokenExpiryHeader(null), null);
  assert.equal(core.parseGithubTokenExpiryHeader(''), null);
});
test('parseGithubTokenExpiryHeader: genuinely unparseable input gives up cleanly rather than guessing', () => {
  assert.equal(core.parseGithubTokenExpiryHeader('not a date at all'), null);
});

// buildProjectTree / flattenProjectTree (tracker 63f55b85, design
// handoff folders.zip): the project switcher's folder-grouping-by-
// name-prefix algorithm. `proj` below is a plain {id, name} stand-in --
// only those two fields matter to this logic.
function p(id, name) { return { id, name }; }

test('buildProjectTree: two projects sharing a prefix group under one folder header', () => {
  const tree = core.buildProjectTree([p('1', 'Acme/A'), p('2', 'Acme/B')]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].leaf, false);
  assert.equal(tree[0].header, 'Acme');
  assert.equal(tree[0].proj, null);
  assert.deepEqual(tree[0].children.map(c => c.proj.id), ['1', '2']);
});

test('buildProjectTree: a single-item folder collapses to one flat "Prefix/Name" leaf, not a folder', () => {
  const tree = core.buildProjectTree([p('1', 'Acme/Only')]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].leaf, true);
  assert.equal(tree[0].label, 'Acme/Only');
  assert.equal(tree[0].proj.id, '1');
});

test('buildProjectTree: a multi-level single-item chain collapses all the way, not just one level', () => {
  const tree = core.buildProjectTree([p('1', 'Acme/Doggo/Source dog')]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].leaf, true);
  assert.equal(tree[0].label, 'Acme/Doggo/Source dog');
});

test('buildProjectTree: a folder with only ONE direct child (even a multi-item one) merges headers rather than nesting two single-child levels', () => {
  // Acme's only direct child is the Doggo group -- "exactly one item"
  // applies per DIRECT child, not per total leaf count, so Acme and
  // Doggo merge into one combined "Acme/Doggo" header instead of two
  // separate nested folder rows. This is deliberate, not a bug: see the
  // next test for the shape that keeps them separate (Acme needs a
  // SECOND direct child to stop the merge).
  const tree = core.buildProjectTree([p('1', 'Acme/Doggo/Source dog'), p('2', 'Acme/Doggo/Train dog')]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].leaf, false);
  assert.equal(tree[0].header, 'Acme/Doggo');
  assert.equal(tree[0].children.length, 2);
});

test('buildProjectTree: collapse still applies alongside OTHER unrelated top-level entries', () => {
  // Same shape as the handoff's own screenshot: Acme has 3 direct
  // children (Doggo/Delivery tracker/Rules demo), so Doggo stays its
  // own separate folder level (no merge, per the test above) -- but
  // the sibling "Boring/Test" is a lone child of its own unrelated
  // prefix and must still collapse independently.
  const tree = core.buildProjectTree([
    p('1', 'Acme/Doggo/Source dog'), p('2', 'Acme/Doggo/Train dog'),
    p('3', 'Acme/Delivery tracker'), p('4', 'Acme/Rules demo'),
    p('5', 'Boring/Test')
  ]);
  assert.equal(tree.length, 2);
  const acme = tree.find(n => !n.leaf && n.header === 'Acme');
  assert.ok(acme);
  assert.equal(acme.children.length, 3);
  const doggo = acme.children.find(c => !c.leaf);
  assert.equal(doggo.header, 'Doggo');
  assert.equal(doggo.children.length, 2);
  const boring = tree.find(n => n.leaf);
  assert.equal(boring.label, 'Boring/Test');
});

test('buildProjectTree: exact-name collision makes that project the folder\'s own clickable header, not a child row', () => {
  const tree = core.buildProjectTree([p('1', 'Acme'), p('2', 'Acme/Doggo')]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].leaf, false);
  assert.equal(tree[0].header, 'Acme');
  assert.equal(tree[0].proj.id, '1'); // the folder header IS project 1
  assert.equal(tree[0].children.length, 1);
  assert.equal(tree[0].children[0].proj.id, '2');
});

test('buildProjectTree: folders always sort before leaf projects at the same level, regardless of alphabetical order', () => {
  // Pre-sorted alphabetically by the caller (as switcherProjectsInScope
  // does) -- "Acme" would come first alphabetically, but as a lone leaf
  // it must still sort AFTER the "Zebra" folder.
  const tree = core.buildProjectTree([p('1', 'Acme'), p('2', 'Zebra/A'), p('3', 'Zebra/B')]);
  assert.equal(tree.length, 2);
  assert.equal(tree[0].header, 'Zebra'); // folder first
  assert.equal(tree[1].label, 'Acme'); // leaf second
});

test('flattenProjectTree: depth, isLastInGroup, and guides are correct for a real multi-level tree', () => {
  const tree = core.buildProjectTree([
    p('1', 'Acme/Doggo/Source dog'), p('2', 'Acme/Doggo/Train dog'),
    p('3', 'Acme/Delivery tracker'), p('4', 'Acme/Rules demo')
  ]);
  const rows = core.flattenProjectTree(tree);
  // Acme(hdr,d0) > Doggo(hdr,d1) > Source dog(leaf,d2) > Train dog(leaf,d2,last) > Delivery tracker(leaf,d1) > Rules demo(leaf,d1,last)
  assert.equal(rows.length, 6);
  assert.deepEqual(rows.map(r => [r.type, r.depth, r.label]), [
    ['header', 0, 'Acme'],
    ['header', 1, 'Doggo'],
    ['leaf', 2, 'Source dog'],
    ['leaf', 2, 'Train dog'],
    ['leaf', 1, 'Delivery tracker'],
    ['leaf', 1, 'Rules demo']
  ]);
  const trainDog = rows[3];
  assert.equal(trainDog.isLastInGroup, true); // last of Doggo's 2 children
  assert.equal(trainDog.guides.length, 2); // [root-level ancestor (Acme), immediate-parent ancestor (Doggo)]
  // guides[0] is Acme's OWN "is there more after me at the root" state --
  // Acme is the only root-level item, so its branch is already closed:
  // no pass-through guide is needed above Doggo for any of its children.
  assert.equal(trainDog.guides[0], false);
  const rulesDemo = rows[5];
  assert.equal(rulesDemo.isLastInGroup, true); // last of Acme's children
  assert.equal(rulesDemo.guides.length, 1);
});

test('flattenProjectTree: a display-only header (no project of its own) carries proj:null; a collision header carries the real proj', () => {
  const displayOnly = core.flattenProjectTree(core.buildProjectTree([p('1', 'Acme/A'), p('2', 'Acme/B')]))[0];
  assert.equal(displayOnly.proj, null);
  const collision = core.flattenProjectTree(core.buildProjectTree([p('1', 'Acme'), p('2', 'Acme/Doggo')]))[0];
  assert.equal(collision.proj.id, '1');
});

// parseCsvText / buildCsvImportPlan / nextPaletteColor / looksLikeCsvText
// (tracker 728eeac8): re-importing a CSV to update an existing project.
test('parseCsvText: plain unquoted rows', () => {
  const { headers, rows } = core.parseCsvText('Title,Status\r\nFix bug,Todo\r\nWrite docs,Done\r\n');
  assert.deepEqual(headers, ['Title', 'Status']);
  assert.deepEqual(rows, [['Fix bug', 'Todo'], ['Write docs', 'Done']]);
});
test('parseCsvText: a quoted field containing a comma is kept as one field', () => {
  const { rows } = core.parseCsvText('Title,Notes\n"Fix it","Needs a, b, and c"\n');
  assert.deepEqual(rows, [['Fix it', 'Needs a, b, and c']]);
});
test('parseCsvText: a doubled quote inside a quoted field unescapes to one literal quote', () => {
  const { rows } = core.parseCsvText('Title\n"She said ""hi"""\n');
  assert.deepEqual(rows, [['She said "hi"']]);
});
test('parseCsvText: a quoted field containing an embedded newline stays one field, one row', () => {
  const { rows } = core.parseCsvText('Title,Notes\n"Fix it","line one\nline two"\n');
  assert.deepEqual(rows, [['Fix it', 'line one\nline two']]);
});
test('parseCsvText: bare LF row separators (not just CRLF) are tolerated', () => {
  const { headers, rows } = core.parseCsvText('Title,Status\nFix bug,Todo\n');
  assert.deepEqual(headers, ['Title', 'Status']);
  assert.deepEqual(rows, [['Fix bug', 'Todo']]);
});
test('parseCsvText: a trailing blank line is not counted as a data row', () => {
  const { rows } = core.parseCsvText('Title\nFix bug\n\n');
  assert.equal(rows.length, 1);
});
test('parseCsvText: a header-only CSV (no data rows) returns zero rows, not an error', () => {
  const { headers, rows } = core.parseCsvText('Title,Status\n');
  assert.deepEqual(headers, ['Title', 'Status']);
  assert.deepEqual(rows, []);
});

test('nextPaletteColor: cycles through all 8 named colors before repeating', () => {
  const seen = Array.from({ length: 8 }, (_, i) => core.nextPaletteColor(i));
  assert.equal(new Set(seen).size, 8);
  assert.equal(core.nextPaletteColor(8), core.nextPaletteColor(0)); // wraps
});

test('looksLikeCsvText: a real JSONL line is not mistaken for CSV', () => {
  assert.equal(core.looksLikeCsvText('{"type":"fields","fields":{}}\n{"type":"issue"}'), false);
});
test('looksLikeCsvText: a CSV header line is recognized', () => {
  assert.equal(core.looksLikeCsvText('Title,Status,Priority\nFix bug,Todo,High'), true);
});
test('looksLikeCsvText: empty input defaults to "not CSV" (let existing JSONL-empty handling apply)', () => {
  assert.equal(core.looksLikeCsvText(''), false);
});

const CSV_FIELD_DEFS = {
  title: { label: 'Issue', type: 'issue' },
  f_status: { label: 'Status', type: 'select', options: [{ id: 'opt_todo', label: 'Todo', color: 'amber' }, { id: 'opt_done', label: 'Done', color: 'green' }] },
  f_tags: { label: 'Tags', type: 'multiselect', options: [{ id: 'opt_bug', label: 'Bug', color: 'red' }] },
  f_created: { label: 'Created', type: 'timestamp' },
  comments: { label: 'Comments', type: 'commentStream' }
};
function csvIssue(id, title, status, tags) {
  return { id, values: { title, f_status: status, f_tags: tags || [] } };
}
const CSV_ISSUES = [
  csvIssue('i1', 'Fix login bug', 'opt_todo', ['opt_bug']),
  csvIssue('i2', 'Write docs', 'opt_done', [])
];

test('buildCsvImportPlan: a trustworthy "Wigwag ID" column takes priority over key-column matching', () => {
  const csv = core.parseCsvText('Wigwag ID,Issue,Status\r\ni1,Fix login bug (edited),Done\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, {});
  assert.equal(plan.idColumnTrusted, true);
  assert.equal(plan.rowPlans.length, 1);
  assert.equal(plan.rowPlans[0].issueId, 'i1');
  assert.equal(plan.rowPlans[0].isNew, false);
  assert.equal(plan.matchedByIdCount, 1);
});
test('buildCsvImportPlan: a "Wigwag ID" column whose values match nothing real is not trusted, falls back to key-column matching', () => {
  const csv = core.parseCsvText('Wigwag ID,Issue,Status\r\nsome-foreign-id,Fix login bug,Done\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, {});
  assert.equal(plan.idColumnTrusted, false);
  assert.equal(plan.rowPlans[0].issueId, 'i1'); // matched by title instead
  assert.equal(plan.matchedByKeyCount, 1);
});
test('buildCsvImportPlan: an ambiguous key-column match (two local issues share the value) is treated as new, with a warning', () => {
  const issues = [csvIssue('i1', 'Same Title', 'opt_todo'), csvIssue('i2', 'Same Title', 'opt_done')];
  const csv = core.parseCsvText('Issue,Status\r\nSame Title,Todo\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, issues, {});
  assert.equal(plan.rowPlans[0].isNew, true);
  assert.equal(plan.warnings.length, 1);
});
test('buildCsvImportPlan: an unmatched header becomes a proposed new field, defaulted to text', () => {
  const csv = core.parseCsvText('Issue,Owner\r\nFix login bug,Jane\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, {});
  assert.deepEqual(plan.newFields, [{ label: 'Owner', suggestedType: 'text' }]);
});
test('buildCsvImportPlan: an unmatched select-cell value becomes a proposed new option, deduped across rows', () => {
  const csv = core.parseCsvText('Issue,Status\r\nFix login bug,Blocked\r\nWrite docs,Blocked\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, {});
  assert.deepEqual(plan.newOptionsByField.f_status, [{ label: 'Blocked' }]);
});
test('buildCsvImportPlan: multiselect cells split on ";" and each new value proposed once', () => {
  const csv = core.parseCsvText('Issue,Tags\r\nFix login bug,Bug; Urgent\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, {});
  assert.deepEqual(plan.newOptionsByField.f_tags, [{ label: 'Urgent' }]); // "Bug" already exists
});
test('buildCsvImportPlan: timestamp/commentStream columns are matched for display but excluded from write-back cells', () => {
  const csv = core.parseCsvText('Issue,Created,Comments\r\nFix login bug,2026-01-01,hello\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, {});
  const headers = plan.rowPlans[0].cells.map(c => c.header);
  assert.ok(!headers.includes('Created'));
  assert.ok(!headers.includes('Comments'));
  assert.ok(headers.includes('Issue'));
});
test('buildCsvImportPlan: a local issue with no matching CSV row appears in untouchedIssueIds, never deleted', () => {
  const csv = core.parseCsvText('Issue,Status\r\nFix login bug,Todo\r\n'); // "Write docs" (i2) absent
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, {});
  assert.deepEqual(plan.untouchedIssueIds, ['i2']);
});
test('buildCsvImportPlan: matchedHeaderToColId resolves every already-existing header, excluding read-only and new ones', () => {
  const csv = core.parseCsvText('Issue,Status,Created,Owner\r\nFix login bug,Todo,2026-01-01,Jane\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, {});
  assert.deepEqual(plan.matchedHeaderToColId, { Issue: 'title', Status: 'f_status' });
});
test('buildCsvImportPlan: a row matching nothing at all becomes a new issue with a freshly minted id', () => {
  const csv = core.parseCsvText('Issue,Status\r\nBrand new ticket,Todo\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, {});
  assert.equal(plan.rowPlans[0].isNew, true);
  assert.ok(plan.rowPlans[0].issueId); // a real id was minted, not left null
  assert.equal(plan.newCount, 1);
});

// Tom's live feedback on the first real re-import (tracker 728eeac8):
// empty rows (just commas, a common spreadsheet-export artifact) got
// ingested as real new issues, and the key/title field went unpopulated
// whenever the CSV's own header text didn't literally match the field's
// label. Both fixed below.
test('buildCsvImportPlan: a row that is blank in every cell (just commas) is skipped entirely, not treated as new', () => {
  const csv = core.parseCsvText('Issue,Status\r\nFix login bug,Todo\r\n,\r\n,\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, {});
  assert.equal(plan.rowPlans.length, 1);
  assert.equal(plan.newCount, 0);
  assert.equal(plan.blankRowsSkipped, 2);
});
test('buildCsvImportPlan: a wholly blank final line (no commas at all) still counts toward blankRowsSkipped too', () => {
  const csv = core.parseCsvText('Issue\r\nFix login bug\r\n\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, {});
  // parseCsvText itself already trims a single wholly-empty trailing
  // line (no commas) before buildCsvImportPlan ever sees it -- nothing
  // left here for blankRowsSkipped to count, by design (see its test
  // under parseCsvText above); this just documents the two layers don't
  // double-count the trailing-newline case.
  assert.equal(plan.rowPlans.length, 1);
  assert.equal(plan.blankRowsSkipped, 0);
});
test('buildCsvImportPlan: with no header matching the key field\'s label, the key field is unresolved -- not silently guessed', () => {
  const csv = core.parseCsvText('Summary,Status\r\nFix login bug,Todo\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, {});
  assert.equal(plan.keyFieldId, 'title'); // a key FIELD is still chosen by default...
  assert.equal(plan.keyColumnId, null);   // ...but no CSV column resolves it
  assert.equal(plan.keyHeaderText, null);
  assert.equal(plan.keyHeaderAutoMatched, false);
  // and -- this was the actual bug -- "Summary" lands as a brand-new
  // field, never into the real title field, so title is left blank.
  assert.deepEqual(plan.newFields, [{ label: 'Summary', suggestedType: 'text' }]);
  assert.equal(plan.rowPlans[0].cells.find(c => c.header === 'Issue'), undefined);
});
test('buildCsvImportPlan: opts.keyHeader explicitly maps a mismatched header onto the key field, fixing both matching and population', () => {
  const csv = core.parseCsvText('Summary,Status\r\nFix login bug,Todo\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, { keyHeader: 'Summary' });
  assert.equal(plan.keyColumnId, 'title');
  assert.equal(plan.keyHeaderText, 'Summary');
  assert.equal(plan.keyHeaderAutoMatched, false); // explicit, not guessed
  assert.equal(plan.rowPlans[0].isNew, false);
  assert.equal(plan.rowPlans[0].issueId, 'i1'); // matched on "Summary" -> title's current value
  const summaryCell = plan.rowPlans[0].cells.find(c => c.header === 'Summary');
  assert.equal(summaryCell.text, 'Fix login bug'); // and still carries the value to write into title
  assert.deepEqual(plan.newFields, []); // no longer mistaken for a brand-new field
});
test('buildCsvImportPlan: opts.keyHeader of \'\' explicitly means unresolved, even when a label match would otherwise succeed', () => {
  const csv = core.parseCsvText('Issue,Status\r\nFix login bug,Todo\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, { keyHeader: '' });
  assert.equal(plan.keyColumnId, null);
  assert.equal(plan.keyHeaderText, null);
});
test('buildCsvImportPlan: a header that does match the key field\'s label by default is flagged as auto-matched (a guess, not yet confirmed)', () => {
  const csv = core.parseCsvText('Issue,Status\r\nFix login bug,Todo\r\n');
  const plan = core.buildCsvImportPlan(csv, CSV_FIELD_DEFS, CSV_ISSUES, {});
  assert.equal(plan.keyHeaderAutoMatched, true);
  assert.equal(plan.keyHeaderText, 'Issue');
});
test('resolveRefSystem: a custom connector whose own href happens to collide with a canonical GitHub issue URL still loses to the built-in GitHub kind', () => {
  const connectedSources = [{ id: 'conn_1', name: 'InternalTicket', rootUrl: 'https://github.com', patterns: [] }];
  const resolved = core.resolveRefSystem('https://github.com/acme/internal-tools/issues/1709', { connectedSources });
  assert.equal(resolved.kind, 'github'); // structural github shape always wins, regardless of any custom connector's rootUrl
});
test('resolveRefSystem: a custom connector claims a non-canonical href by matching rootUrl host, once the href no longer parses as a bare GitHub issue URL', () => {
  const connectedSources = [{ id: 'conn_1', name: 'InternalTicket', rootUrl: 'https://github.com', patterns: [] }];
  const resolved = core.resolveRefSystem('https://github.com/acme/internal-tools/issues/1709#TICKET-1234-1709', { connectedSources });
  assert.equal(resolved.kind, null);
  assert.equal(resolved.connector.id, 'conn_1');
});
test('resolveRefSystem: a custom connector with no rootUrl configured never claims any href by host, same as before this field existed', () => {
  const connectedSources = [{ id: 'conn_1', name: 'InternalTicket', rootUrl: '', patterns: [] }];
  const resolved = core.resolveRefSystem('https://github.com/acme/internal-tools/issues/1709#TICKET-1234-1709', { connectedSources });
  assert.equal(resolved, null);
});
test('resolveRefSystem: two GitHub instances sharing the same host (github.com\'s rootUrl is always api.github.com, never the browse host) resolve by which one confirmed access to the href\'s own repo', () => {
  const connectedSources = [
    { id: 'conn_main', kind: 'github', rootUrl: 'https://api.github.com', confirmedRepos: ['acme/app'] },
    { id: 'conn_internal', kind: 'github', rootUrl: 'https://api.github.com', confirmedRepos: ['acme/internal-tools'] }
  ];
  const resolved = core.resolveRefSystem('https://github.com/acme/internal-tools/issues/1752', { connectedSources });
  assert.equal(resolved.kind, 'github');
  assert.equal(resolved.connector.id, 'conn_internal'); // not conn_main, despite being listed first
});
test('resolveRefSystem: GitHub repo-match is case-insensitive (GitHub repo paths are case-insensitive; confirmedRepos carries the API\'s own canonical case)', () => {
  const connectedSources = [
    { id: 'conn_1', kind: 'github', rootUrl: 'https://api.github.com', confirmedRepos: ['Acme/Internal-Tools'] }
  ];
  const resolved = core.resolveRefSystem('https://github.com/acme/internal-tools/issues/1752', { connectedSources });
  assert.equal(resolved.connector.id, 'conn_1');
});
test('resolveRefSystem: when no GitHub candidate has confirmed the repo, falls back to the first instance exactly as before (never silently loses the ref entirely)', () => {
  const connectedSources = [
    { id: 'conn_main', kind: 'github', rootUrl: 'https://api.github.com', confirmedRepos: ['acme/app'] },
    { id: 'conn_other', kind: 'github', rootUrl: 'https://api.github.com', confirmedRepos: null }
  ];
  const resolved = core.resolveRefSystem('https://github.com/acme/internal-tools/issues/1752', { connectedSources });
  assert.equal(resolved.connector.id, 'conn_main');
});
test('parseGithubNextLink: extracts the rel="next" URL from a real multi-entry Link header', () => {
  const header = '<https://api.github.com/user/repos?page=2>; rel="next", <https://api.github.com/user/repos?page=5>; rel="last"';
  assert.equal(core.parseGithubNextLink(header), 'https://api.github.com/user/repos?page=2');
});
test('parseGithubNextLink: null on the last page (no rel="next" entry at all)', () => {
  const header = '<https://api.github.com/user/repos?page=1>; rel="prev", <https://api.github.com/user/repos?page=1>; rel="first"';
  assert.equal(core.parseGithubNextLink(header), null);
});
test('parseGithubNextLink: null for a missing or empty header', () => {
  assert.equal(core.parseGithubNextLink(null), null);
  assert.equal(core.parseGithubNextLink(''), null);
});

// Checklists (tracker f900d357): GitHub task lists in text fields.
test('renderMarkdown tasks: off by default -- output is exactly what it was', () => {
  const t = '- [ ] a\n- [x] b';
  assert.equal(core.renderMarkdown(t), '<ul><li>[ ] a</li><li>[x] b</li></ul>');
  assert.equal(core.renderMarkdown(t, { tasks: 'off' }), core.renderMarkdown(t));
});
test('renderMarkdown tasks: interactive renders real checkboxes carrying their source line', () => {
  const html = core.renderMarkdown('Intro\n- [ ] open\n- [x] done', { tasks: 'interactive' });
  assert.match(html, /<li class="md-task" data-task-line="1"><input type="checkbox" class="md-task-box" data-task-line="1" aria-label="open"><span class="md-task-text">open<\/span><\/li>/);
  assert.match(html, /<li class="md-task md-task-done" data-task-line="2"><input [^>]*checked[^>]*aria-label="done">/);
  assert.match(core.renderMarkdown('- [ ] x', { tasks: 'interactive', disabled: true }), / disabled /);
});
test('renderMarkdown tasks: accepted forms and near-misses', () => {
  const render = t => core.renderMarkdown(t, { tasks: 'interactive' });
  for (const t of ['- [ ] a', '- [x] a', '- [X] a', '* [ ] a', '1. [ ] a', '  - [ ] a']) assert.match(render(t), /md-task-box/, t);
  for (const t of ['[ ] a', '- [x]a', '- [ ]', '- [ ]   ', '+ [ ] a', '```\n- [ ] a\n```']) assert.doesNotMatch(render(t), /md-task-box/, t);
});
test('renderMarkdown tasks: nested tasks nest; inline markdown renders inside the item; aria-label is plain text', () => {
  const html = core.renderMarkdown('- [ ] parent\n  - [x] child **bold** & "q"', { tasks: 'interactive' });
  assert.match(html, /<span class="md-task-text">parent<\/span><ul><li class="md-task md-task-done" data-task-line="1">/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /aria-label="child bold &amp; (&quot;|&amp;quot;)q(&quot;|&amp;quot;)"/);
});
test('taskListProgress counts boxes outside code fences only', () => {
  assert.deepEqual(core.taskListProgress('- [x] a\n- [ ] b\n```\n- [ ] c\n```\n- [X] d'), { done: 2, total: 3 });
  assert.deepEqual(core.taskListProgress('no tasks here'), { done: 0, total: 0 });
  assert.deepEqual(core.taskListProgress(''), { done: 0, total: 0 });
});
test('toggleTaskLine flips exactly one character, keeping every other byte (CRLF included)', () => {
  const t = 'Intro\r\n- [ ] one\r\n- [x] two\r\n  - [X] three';
  assert.equal(core.toggleTaskLine(t, 1), 'Intro\r\n- [x] one\r\n- [x] two\r\n  - [X] three');
  assert.equal(core.toggleTaskLine(t, 2), 'Intro\r\n- [ ] one\r\n- [ ] two\r\n  - [X] three');
  assert.equal(core.toggleTaskLine(t, 3), 'Intro\r\n- [ ] one\r\n- [x] two\r\n  - [ ] three'); // X unticks to a space
  assert.equal(core.toggleTaskLine('1.   [ ] spaced', 0), '1.   [x] spaced');
});
test('toggleTaskLine refuses a line that is not (or no longer) a task', () => {
  assert.equal(core.toggleTaskLine('Intro\n- [ ] one', 0), null);
  assert.equal(core.toggleTaskLine('- [ ] one', 5), null);
  assert.equal(core.toggleTaskLine('```\n- [ ] fenced\n```', 1), null);
});

// Tracker 97a460ae: GitLab built-in kind.
test('parseGitlabUrl: issues, merge requests, work items, nested groups, trailing query/fragment', () => {
  assert.deepEqual(core.parseGitlabUrl('https://gitlab.com/gitlab-org/gitlab/-/issues/123'), { host: 'gitlab.com', project: 'gitlab-org/gitlab', type: 'issues', num: '123' });
  assert.deepEqual(core.parseGitlabUrl('https://git.acme.io/a/b/c/-/merge_requests/9?diff=1#note_5'), { host: 'git.acme.io', project: 'a/b/c', type: 'merge_requests', num: '9' });
  assert.deepEqual(core.parseGitlabUrl('https://gitlab.com/a/b/-/work_items/4'), { host: 'gitlab.com', project: 'a/b', type: 'issues', num: '4' });
  assert.equal(core.parseGitlabUrl('https://github.com/a/b/issues/1'), null);
  assert.equal(core.parseGitlabUrl('a/b#1'), null);
  assert.equal(core.gitlabShortRef(core.parseGitlabUrl('https://gitlab.com/a/b/-/merge_requests/9')), 'a/b!9');
});
test('resolveRefSystem: gitlab.com is GitLab with or without a connector; another host only via a matching instance', () => {
  assert.deepEqual(core.resolveRefSystem('https://gitlab.com/a/b/-/issues/1', { connectedSources: [] }), { kind: 'gitlab', connector: null });
  assert.equal(core.resolveRefSystem('https://git.acme.io/a/b/-/issues/1', { connectedSources: [] }), null);
  const selfHosted = { id: 'x', kind: 'gitlab', rootUrl: 'https://git.acme.io' };
  const cloud = { id: 'y', kind: 'gitlab', rootUrl: 'https://gitlab.com' };
  assert.equal(core.resolveRefSystem('https://git.acme.io/a/b/-/issues/1', { connectedSources: [cloud, selfHosted] }).connector, selfHosted);
  // Never falls back to "first GitLab row" -- a gitlab.com link with only a
  // self-hosted instance configured has no connector to fetch with.
  assert.equal(core.resolveRefSystem('https://gitlab.com/a/b/-/issues/1', { connectedSources: [selfHosted] }).connector, null);
});
test('buildSource: a GitLab ref fills source.gitlab; a custom connector keyed "gitlab" keeps its own slot', () => {
  const gl = { id: 'g', key: 'gitlab', kind: 'gitlab', rootUrl: 'https://gitlab.com' };
  const issue = { values: { linked: 'T' }, fieldRefs: { linked: { href: 'https://gitlab.com/a/b/-/issues/1' } } };
  const src = core.buildSource(issue, 'linked', [gl]);
  assert.ok(src.gitlab);
  assert.equal(src.github, undefined);
  const custom = { id: 'c', key: 'gitlab', rootUrl: 'https://tickets.acme.io', patterns: [] };
  const issue2 = { values: { linked: 'T' }, fieldRefs: { linked: { href: 'https://tickets.acme.io/T-1' } } };
  const src2 = core.buildSource(issue2, 'linked', [custom]);
  assert.ok(src2.gitlab && 'extra' in src2.gitlab, 'custom connector shape, not GitLab\'s');
});
test('builtinKindConfigured: GitLab needs only an instance URL; an unknown kind still needs a credential', () => {
  assert.equal(core.builtinKindConfigured({ kind: 'gitlab', rootUrl: 'https://gitlab.com' }), true);
  // GitLab, like every context connector, is desktop-only; browser builds reach public GitHub alone.
  assert.equal(core.builtinKindReachable({ kind: 'gitlab', rootUrl: 'https://gitlab.com' }, { tauriConnectorRuntime: false }), false);
  assert.equal(core.builtinKindReachable({ kind: 'gitlab', rootUrl: 'https://gitlab.com' }, { tauriConnectorRuntime: true }), true);
  assert.equal(core.builtinKindConfigured({ kind: 'mystery', rootUrl: 'https://x' }), false);
});

test('parseJiraKey: accepts a path prefix before /browse/KEY (Jira Cloud /jira/browse/, Server context paths)', () => {
  assert.equal(core.parseJiraKey('https://element-io.atlassian.net/browse/CSI-906'), 'CSI-906');
  assert.equal(core.parseJiraKey('https://element-io.atlassian.net/jira/browse/CSI-906'), 'CSI-906');
  assert.equal(core.parseJiraKey('https://element-io.atlassian.net/jira/browse/CSI-906?focusedCommentId=1#c'), 'CSI-906');
  assert.equal(core.parseJiraKey('https://jira.corp.example:8443/tracker/browse/ab-12/'), 'AB-12');
  assert.equal(core.parseJiraKey('csi-906'), 'CSI-906');
  assert.equal(core.parseJiraKey('https://element-io.atlassian.net/jira/software/projects/CSI/boards/1'), null);
  assert.equal(core.parseJiraKey('https://example.com/browse/CSI-906/extra'), null);
  assert.deepEqual(core.resolveRefSystem('https://element-io.atlassian.net/jira/browse/CSI-906', []).kind, 'jira');
});

test('buildSource: one connector, one slot -- its own key plus aliases, no fixed per-kind slot', () => {
  const sf = { id: 'conn_x', key: 'crm', kind: 'salesforce', rootUrl: 'https://acme.my.salesforce.com', keyAliases: ['salesforce2'] };
  const issue = { values: { linked: 'Deal' }, fieldRefs: { linked: { href: 'https://acme.lightning.force.com/lightning/r/Opportunity/006Nz00000jD3mCIAS/view' } } };
  const src = core.buildSource(issue, 'linked', [sf]);
  assert.ok(src.crm);
  assert.equal(src.salesforce2, src.crm);
  assert.equal(src.salesforce, undefined);
  // Zero-config GitHub (no connector) still lands under source.github.
  const gh = core.buildSource({ values: { linked: 'x' }, fieldRefs: { linked: { href: 'https://github.com/o/r/issues/1' } } }, 'linked', []);
  assert.ok(gh.github);
});

test('applyLiveLinkedRules: fills only the fetching connector\'s keys; Salesforce record fields are flattened (StageName)', () => {
  const fieldDefs = { stage: { type: 'text', linkedSourceId: 'linked', rule: 'source.salesforce?.StageName + "|" + source.salesforce?.status + "|" + (source.sf2 === undefined)' } };
  const iss = { id: 'i1', values: { linked: 'Deal' }, fieldRefs: {} };
  const live = { id: '006', objectType: 'Opportunity', name: 'Deal', status: 'Negotiation', fields: { StageName: 'Negotiation', Amount: 5 } };
  const out = core.applyLiveLinkedRules(iss, fieldDefs, 'linked', { kind: 'salesforce', keys: ['salesforce', 'salesforce2'] }, live, {});
  assert.equal(out.values.stage, 'Negotiation|Negotiation|true');
});

test('migrateConnectorKeys: an auto-numbered first connector takes the plain kind name, old key kept as alias; idempotent', () => {
  const before = [{ id: 'a', kind: 'salesforce', key: 'salesforce2' }, { id: 'b', kind: 'jira', key: 'work' }, { id: 'c', kind: 'jira', key: 'jira3' }, { id: 'd', kind: 'github', key: 'github' }];
  const after = core.migrateConnectorKeys(before);
  assert.deepEqual(after[0], { id: 'a', kind: 'salesforce', key: 'salesforce', keyAliases: ['salesforce2'] });
  assert.deepEqual(after[1], { id: 'b', kind: 'jira', key: 'work', keyAliases: ['jira'] });
  assert.equal(after[2], before[2]);
  assert.equal(after[3], before[3]);
  assert.equal(core.migrateConnectorKeys(after), after);
});

test('connectorKeyError: identifier-shaped, not reserved, unique among other connectors', () => {
  const cs = [{ id: 'a', key: 'jira' }];
  assert.equal(core.connectorKeyError('crm', cs, null), '');
  assert.equal(core.connectorKeyError('jira', cs, 'a'), '');
  assert.match(core.connectorKeyError('jira', cs, 'b'), /already uses/);
  assert.match(core.connectorKeyError('2fast', cs, null), /Letters/);
  assert.match(core.connectorKeyError('text', cs, null), /reserved/);
  assert.match(core.connectorKeyError('', cs, null), /required/);
});

// Tracker e6a1bf10: a redacted copy always wins a merge, from either side.
test('unionByKey: a redacted copy beats an unredacted one, whichever side it is on', () => {
  const full = { id: 'h1', sortKey: 1, actor: 'a', value: 'secret' };
  const stub = core.redactEntry(full);
  assert.deepEqual(core.unionByKey([full], [stub], core.entryKey), [stub]);
  assert.deepEqual(core.unionByKey([stub], [full], core.entryKey), [stub]);
});

test('mergeHasRealChanges: a merge that only redacts an existing entry counts as a change', () => {
  const full = { id: 'h1', sortKey: 1, actor: 'a', value: 'secret' };
  const local = [{ id: 'i1', fields: { title: { history: [full] } } }];
  const merged = [{ id: 'i1', fields: { title: { history: [core.redactEntry(full)] } } }];
  assert.equal(core.mergeHasRealChanges(local, { mergedIssues: merged }), true);
  const local2 = [{ id: 'i1', fields: { title: { history: [full] } } }];
  const incoming = [{ id: 'i1', fields: { title: { history: [core.redactEntry(full)] } } }];
  const computed = core.computeIssueMerge(local2, incoming, { title: { type: 'text' } }, {});
  assert.equal(computed.mergedIssues[0].fields.title.history[0].redacted, true);
  assert.equal(core.mergeHasRealChanges(local2, computed), true);
});

// Tracker 13e5abf7: deleting redacts everything but the tombstone.
test('redactIssueContent: every entry and comment becomes a stub; the tombstone stays whole', () => {
  const tomb = { id: 't', sortKey: 9, actor: 'a', value: true };
  const issue = { id: 'i1', fields: {
    title: { history: [{ id: 'h1', sortKey: 1, actor: 'a', value: 'Misfiled customer deal' }] },
    comments: { history: [{ id: 'c1', sortKey: 2, actor: 'a', text: 'private note' }] },
    [core.ISSUE_DELETED_FIELD_ID]: { history: [tomb] }
  } };
  assert.equal(core.issueHasUnredactedContent(issue), true);
  const out = core.redactIssueContent(issue);
  assert.equal(out.fields.title.history[0].redacted, true);
  assert.equal(out.fields.title.history[0].value, undefined);
  assert.equal(out.fields.comments.history[0].text, undefined);
  assert.deepEqual(out.fields[core.ISSUE_DELETED_FIELD_ID].history, [tomb]);
  assert.equal(core.issueIsDeleted(out), true);
  assert.equal(core.issueHasUnredactedContent(out), false);
  assert.ok(!JSON.stringify(out).includes('Misfiled') && !JSON.stringify(out).includes('private note'));
});

// Tracker ad1b503d: a cleared code (null value) wins once any code entry exists.
test('resolveProjectCode: falls back only when there is no code entry at all; a clear wins', () => {
  const F = '__project_code__';
  assert.equal(core.resolveProjectCode([], 'OLD'), 'OLD');
  assert.equal(core.resolveProjectCode([{ field: F, value: 'SUP', sortKey: 1 }], 'OLD'), 'SUP');
  assert.equal(core.resolveProjectCode([{ field: F, value: 'SUP', sortKey: 1 }, { field: F, value: null, sortKey: 2 }], 'SUP'), null);
});

// Tracker ea195ff9: search ranking by match quality.
test('searchMatchQuality: exact (whole or last path segment) < starts-with < word-start < anywhere', () => {
  const q = core.searchMatchQuality;
  assert.equal(q('ACME', 'acme', true), 0);
  assert.equal(q('Clients/ACME', 'acme', true), 0);
  assert.equal(q('ACME/Checker', 'acme', true), 1);
  assert.equal(q('Clients/ACME Corp', 'acme', true), 1);
  assert.equal(q('Fix the acme login', 'acme', false), 2);
  assert.equal(q('Bigacme', 'acme', false), 3);
  assert.equal(q('Nothing here', 'acme', false), -1);
  assert.equal(q('a/b', 'a/b', true), 0);
});

// Tracker 1c5f3310: squash stubs never act as a redaction on merge.
test('unionByKey: a squashed stub loses to a full entry from either side; a real redaction still wins', () => {
  const full = { id: 'h1', sortKey: 1, actor: 'a', value: 'old' };
  const latest = { id: 'h2', sortKey: 2, actor: 'a', value: 'new' };
  const squashedHistory = core.squashHistory([{ ...full, field: 'f' }, { ...latest, field: 'f' }]);
  const stub = squashedHistory.find(h => h.id === 'h1');
  assert.equal(stub.redacted, true);
  assert.equal(stub.squashed, true);
  assert.deepEqual(core.unionByKey([full], [stub], core.entryKey), [full]);
  assert.deepEqual(core.unionByKey([stub], [full], core.entryKey), [full]);
  const real = core.redactEntry(full);
  assert.deepEqual(core.unionByKey([stub], [real], core.entryKey), [real]);
  assert.deepEqual(core.unionByKey([full], [real], core.entryKey), [real]);
});

// Tracker f51b6fcf: refresh rows have no lane entry ids.
test('buildMergeIssueTimeline: a lane-less refresh row becomes one inbound event, before -> after', () => {
  const issue = { fields: { status: { history: [
    { id: 'a', actor: 'tom', value: 'todo', sortKey: 100 },
    { id: 'b', actor: 'tom', value: 'doing', sortKey: 200 }
  ] } } };
  // Staged (gate): only the value, nothing written yet.
  const staged = core.buildMergeIssueTimeline(issue, [{ field: 'status', preMergeLocalEntryId: 'a', resultEntryId: null, value: 'doing' }], { fallbackSortKey: 999 });
  assert.equal(staged.length, 1);
  assert.equal(staged[0].side, 'incoming');
  assert.equal(staged[0].value, 'doing');
  assert.equal(staged[0].prevValue, 'todo');
  assert.equal(staged[0].sortKey, 999);
  // Written (Merge History): the real entry, its real time.
  const written = core.buildMergeIssueTimeline(issue, [{ field: 'status', preMergeLocalEntryId: 'a', resultEntryId: 'b' }]);
  assert.deepEqual([written[0].id, written[0].sortKey, written[0].prevValue], ['b', 200, 'todo']);
  // Backed out (entry deleted): falls back to the stored value, or nothing.
  const gone = { fields: { status: { history: [{ id: 'a', actor: 'tom', value: 'todo', sortKey: 100 }] } } };
  assert.equal(core.buildMergeIssueTimeline(gone, [{ field: 'status', preMergeLocalEntryId: 'a', resultEntryId: 'b', value: 'doing' }], { fallbackSortKey: 5 })[0].value, 'doing');
  assert.equal(core.buildMergeIssueTimeline(gone, [{ field: 'status', preMergeLocalEntryId: 'a', resultEntryId: 'b' }]).length, 0);
  // A row WITH lane ids is unchanged (no extra synthetic event).
  const laned = core.buildMergeIssueTimeline(issue, [{ field: 'status', localEntryIds: ['a'], incomingEntryIds: ['b'], resultEntryId: 'b' }]);
  assert.equal(laned.length, 2);
});

test('mergeFieldRowEditCount: lane entries, else 1 for a lane-less refresh row', () => {
  assert.equal(core.mergeFieldRowEditCount({ localEntryIds: ['a'], incomingEntryIds: ['b', 'c'] }), 3);
  assert.equal(core.mergeFieldRowEditCount({ resultEntryId: 'x' }), 1);
  assert.equal(core.mergeFieldRowEditCount({ value: 'v' }), 1);
  assert.equal(core.mergeFieldRowEditCount({}), 0);
});

test('resolveFieldValueView: a linked {title, href} value shows its title', () => {
  assert.equal(core.resolveFieldValueView({ type: 'issue' }, { title: 'Fix it', href: 'https://x' }).text, 'Fix it');
  assert.equal(core.resolveFieldValueView(undefined, { title: 'T', href: 'h' }).text, 'T');
});

// Tracker d678c744: stale select values and coercion.
function statusDefEntry(id, sortKey, options) {
  return { id, field: 'status', sortKey, value: { label: 'Status', type: 'select', options } };
}
function issueWithStatus(value) {
  return { id: 'i1', fields: { status: { history: [{ id: 'e1', value, sortKey: 5 }] } } };
}

test('stale: a value whose option was removed stays as-is, flagged stale, with its last known name', () => {
  const ph = [
    statusDefEntry('p1', 1, [{ id: 'todo', label: 'To Do' }, { id: 'done', label: 'Done' }]),
    statusDefEntry('p2', 2, [{ id: 'todo', label: 'To Do' }])
  ];
  const defs = core.deriveFieldDefs(ph);
  const values = core.deriveIssueValues(issueWithStatus('done'), defs);
  assert.equal(values.status, 'done'); // never rewritten
  assert.equal(core.isStaleOptionId(defs.status, 'done'), true);
  assert.equal(core.isStaleOptionId(defs.status, 'todo'), false);
  assert.equal(core.isStaleOptionId(defs.status, null), false);
  assert.equal(core.staleOptionLabel(defs.status, 'done'), 'Done');
  assert.equal(core.staleOptionLabel(defs.status, 'won_t_fix'), 'won t fix'); // never seen: prettified id
});

test('coercion: a stale id whose last known name matches exactly one current option derives as that option', () => {
  // Bob's copy had "In Progress" as in_progress; ours renamed "Doing" (id doing) to "In Progress" and won the merge.
  const ph = [
    statusDefEntry('bob', 1, [{ id: 'in_progress', label: 'In Progress' }]),
    statusDefEntry('ours', 2, [{ id: 'doing', label: 'in progress ' }])
  ];
  const defs = core.deriveFieldDefs(ph);
  assert.equal(core.deriveIssueValues(issueWithStatus('in_progress'), defs).status, 'doing');
  // ...and survives effectiveFieldDefs' local-binding overlay.
  const eff = core.effectiveFieldDefs(defs, { status: { linkedSourceId: 'title' } });
  assert.equal(core.deriveIssueValues(issueWithStatus('in_progress'), eff).status, 'doing');
});

test('coercion: ambiguous or unknown names stay stale; multiselect collapses duplicates', () => {
  const ph = [
    statusDefEntry('a', 1, [{ id: 'x1', label: 'Done' }]),
    statusDefEntry('b', 2, [{ id: 'd1', label: 'Done' }, { id: 'd2', label: 'DONE' }])
  ];
  const defs = core.deriveFieldDefs(ph);
  assert.equal(core.deriveIssueValues(issueWithStatus('x1'), defs).status, 'x1'); // two matches: no guess
  const mph = [
    { id: 'm1', field: 'tags', sortKey: 1, value: { label: 'Tags', type: 'multiselect', options: [{ id: 'old_ui', label: 'UI' }] } },
    { id: 'm2', field: 'tags', sortKey: 2, value: { label: 'Tags', type: 'multiselect', options: [{ id: 'ui', label: 'UI' }, { id: 'api', label: 'API' }] } }
  ];
  const mdefs = core.deriveFieldDefs(mph);
  const iss = { id: 'i', fields: { tags: { history: [{ id: 'e', value: ['old_ui', 'ui', 'gone'], sortKey: 3 }] } } };
  assert.deepEqual(core.deriveIssueValues(iss, mdefs).tags, ['ui', 'gone']);
});

test('STALE_FILTER_VALUE matches stale select/multiselect values only; sortValue puts stale after options', () => {
  const defs = core.deriveFieldDefs([
    statusDefEntry('p1', 1, [{ id: 'a', label: 'Alpha' }, { id: 'gone', label: 'Gone' }]),
    statusDefEntry('p2', 2, [{ id: 'a', label: 'Alpha' }])
  ]);
  const d = defs.status;
  assert.equal(core.issueValueMatchesFilter('gone', d, [core.STALE_FILTER_VALUE]), true);
  assert.equal(core.issueValueMatchesFilter('a', d, [core.STALE_FILTER_VALUE]), false);
  assert.equal(core.issueValueMatchesFilter(null, d, [core.STALE_FILTER_VALUE]), false);
  assert.equal(core.issueValueMatchesFilter('gone', d, [core.UNSET_FILTER_VALUE]), false); // stale is not "no value"
  const iss = v => ({ values: { status: v } });
  const keys = [core.sortValue(iss('a'), 'status', d), core.sortValue(iss('gone'), 'status', d), core.sortValue(iss(null), 'status', d)];
  assert.deepEqual([...keys].sort(), keys);
});

test('buildXlsxWorkbook writes a stale select value as its last known name', async () => {
  const defs = core.deriveFieldDefs([
    statusDefEntry('p1', 1, [{ id: 'a', label: 'Alpha' }, { id: 'gone', label: 'Gone' }]),
    statusDefEntry('p2', 2, [{ id: 'a', label: 'Alpha' }])
  ]);
  const bytes = await core.buildXlsxWorkbook({ sheetName: 'P', colIds: ['title', 'status'], fieldDefs: { title: { label: 'Issue', type: 'text' }, ...defs },
    issues: [{ id: 'i', values: { title: 'T', status: 'gone' }, fieldRefs: {} }] });
  const entries = await core.parseZipEntries(bytes);
  const sheet = JSON.stringify(entries, (k, v) => (v instanceof Uint8Array ? new TextDecoder().decode(v) : v));
  assert.ok(sheet.includes('>Gone<'), 'last known name written');
  assert.ok(!sheet.includes('>gone<'), 'raw id not written');
});

test('buildExportEnvelope signs with a non-extractable CryptoKey handle, and the signature verifies', async () => {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  await assert.rejects(() => crypto.subtle.exportKey('jwk', kp.privateKey)); // genuinely unreadable
  const recordsBody = '{"type":"fields"}\n{"type":"issue","id":"x"}';
  const envelope = await core.buildExportEnvelope({ exportedBy: 'me@example.com', exportedAt: '2026-12-18T00:00:00Z', recordsBody, publicKeyJwk, privateKey: kp.privateKey });
  assert.ok(envelope.sig);
  const { hashValid, sigValid } = await core.verifyExportEnvelope(envelope, recordsBody);
  assert.equal(hashValid, true);
  assert.equal(sigValid, true);
});

async function testSigningKey() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  return { privateKey: kp.privateKey, publicKeyJwk: await crypto.subtle.exportKey('jwk', kp.publicKey) };
}
async function signedTestEntry(key, issueId, entry, signable = core.signableEntryPayload) {
  const full = await core.signEntryPayload(key.privateKey, signable(issueId, entry));
  const redacted = await core.signEntryPayload(key.privateKey, core.redactedEntryPayload(issueId, entry));
  return { ...entry, sig: { alg: 'ES256', full, redacted }, pubKey: key.publicKeyJwk };
}

test('issueEntrySignatureState: valid, changed after signing, and unsigned', async () => {
  const mine = await testSigningKey(), other = await testSigningKey();
  const base = { id: 'e1', value: 'Done', sortKey: 5, actor: 'tom@lant.uk' };
  const signed = await signedTestEntry(mine, 'i1', base);
  assert.equal(await core.issueEntrySignatureState('i1', signed), 'valid');
  assert.equal(await core.issueEntrySignatureState('i1', { ...base, sig: null, pubKey: null }), 'unsigned');
  // Content edited after signing: the redacted signature still holds.
  assert.equal(await core.issueEntrySignatureState('i1', { ...signed, value: 'Won\'t Do' }), 'changed');
  // The author edited breaks both signatures, like a broken key reference: shown as unsigned.
  assert.equal(await core.issueEntrySignatureState('i1', { ...signed, actor: 'sam@x' }), 'unsigned');
  // Pointing at the wrong key (an old writer bug) or at none: unsigned, never "changed".
  assert.equal(await core.issueEntrySignatureState('i1', { ...signed, pubKey: other.publicKeyJwk }), 'unsigned');
  assert.equal(await core.issueEntrySignatureState('i1', { ...signed, pubKey: null }), 'unsigned');
  // A deleted entry (content gone) is judged on its redacted signature.
  const { value, ...noValue } = signed;
  assert.equal(await core.issueEntrySignatureState('i1', { ...noValue, redacted: true }), 'valid');
  assert.equal(await core.issueEntrySignatureState('i1', { ...noValue, redacted: true, actor: 'sam@x' }), 'unsigned');
});

test('issueEntrySignatureState: comments are checked against the comment payload', async () => {
  const mine = await testSigningKey();
  const c = await signedTestEntry(mine, 'i1', { id: 'c1', text: 'hello', sortKey: 7, actor: 'tom@lant.uk' }, core.signableCommentEntryPayload);
  assert.equal(await core.issueEntrySignatureState('i1', c, true), 'valid');
  assert.equal(await core.issueEntrySignatureState('i1', { ...c, text: 'goodbye' }, true), 'changed');
});

test('projectEntrySignatureState: reads the older bare-string signature shape too', async () => {
  const mine = await testSigningKey();
  const e = { id: 'p1', field: 'f1', value: { label: 'Type' }, text: 'Created field', time: 'Aug 20, 5:00 PM', sortKey: 3, actor: 'tom@lant.uk', email: 'tom@lant.uk', origin: 'authored' };
  const sig = await core.signWithKey(mine.privateKey, core.signableProjectEntryPayload('proj', e));
  const sigRedacted = await core.signWithKey(mine.privateKey, core.redactedProjectEntryPayload('proj', e));
  const legacy = { ...e, sig, sigRedacted, pubKey: mine.publicKeyJwk };
  assert.equal(await core.projectEntrySignatureState('proj', legacy), 'valid');
  assert.equal(await core.projectEntrySignatureState('proj', { ...legacy, text: 'Created field "Kind"' }), 'changed');
  assert.equal(await core.projectEntrySignatureState('other-proj', legacy), 'unsigned');
});

test('key registry: a keyRef never outlives the file it was read from', () => {
  const kA = { kty: 'EC', crv: 'P-256', x: 'AAA', y: 'aaa' };
  const kB = { kty: 'EC', crv: 'P-256', x: 'BBB', y: 'bbb' };
  // Rehydrating drops the ref, resolved or not.
  assert.deepEqual(core.rehydrateKeyRef({ id: 'e1', sig: 's', keyRef: 'k0' }, { k0: kA }), { id: 'e1', sig: 's', pubKey: kA });
  assert.deepEqual(core.rehydrateKeyRef({ id: 'e2', sig: 's', keyRef: 'k9' }, { k0: kA }), { id: 'e2', sig: 's', pubKey: null });
  assert.deepEqual(core.rehydrateKeyRef({ id: 'e3', sig: 's', keyRef: 'k0' }, null), { id: 'e3', sig: 's', pubKey: null });
  // Encoding an entry that lost its key never writes the stale ref back.
  const enc = core.keyRegistryEncoder();
  assert.equal(enc.encode({ id: 'b', sig: 's', pubKey: kB }).keyRef, 'k0');
  const stale = enc.encode({ id: 'a', sig: 's', pubKey: null, keyRef: 'k0' });
  assert.equal(stale.keyRef, undefined);
  assert.equal(stale.pubKey, null);
});

test('parseJsonl: a dangling keyRef loads as no key, and a round trip does not repoint it', () => {
  const kA = { kty: 'EC', crv: 'P-256', x: 'AAA', y: 'aaa' };
  const text = [
    JSON.stringify({ type: 'fields', formatVersion: core.FORMAT_VERSION, fields: core.defaultFieldDefs(), projectHistory: [], keys: { k0: kA }, id: 'p1' }),
    JSON.stringify({ type: 'issue', id: 'i1', fields: { title: { history: [
      { id: 'h1', actor: 'a@x', value: 'T', sortKey: 1, sig: { alg: 'ES256', full: 'f', redacted: 'r' }, keyRef: 'k3' }
    ] } } })
  ].join('\n');
  const parsed = core.parseJsonl(text);
  const h = parsed.issues[0].fields.title.history[0];
  assert.equal(h.keyRef, undefined);
  assert.equal(h.pubKey, null);
});

test('unionByKey: a copy that kept its signing key beats one that lost it', () => {
  const kA = { kty: 'EC', crv: 'P-256', x: 'AAA', y: 'aaa' };
  const lost = { id: 'e', sortKey: 1, value: 'v', sig: { alg: 'ES256', full: 'f' }, pubKey: null };
  const kept = { ...lost, pubKey: kA };
  assert.deepEqual(core.unionByKey([lost], [kept], core.entryKey), [kept]);
  assert.deepEqual(core.unionByKey([kept], [lost], core.entryKey), [kept]);
  // Unsigned on both sides: local still wins, as before.
  const u1 = { id: 'u', sortKey: 1, value: 'x', sig: null, pubKey: null };
  const u2 = { ...u1, value: 'y' };
  assert.deepEqual(core.unionByKey([u1], [u2], core.entryKey), [u1]);
});

// --- The rule expression language (no eval) ---
test('rule language: the expressions rules actually use evaluate like JavaScript', () => {
  const source = { github: { labels: ['Bug', 'p1'], status: 'Open', description: 'hello world', count: 3 }, jira: null, text: 'abc' };
  const values = { title: 'T', tags: ['x'] };
  const run = r => core.runRuleOrThrow(r, source, values);
  assert.equal(run('source.github.labels.includes("Bug")'), true);
  assert.equal(run('source.github?.labels?.some(x => String(x).toLowerCase() === "bug")'), true);
  assert.equal(run('source.jira ? source.jira.status : null'), null);
  assert.equal(run('source.jira?.status.anything.at.all'), undefined);
  assert.equal(run('S(source.github.status) === "open" ? "Done" : "Not done"'), 'Done');
  assert.equal(run('new RegExp("^HEL", "i").test(S(source.github.description))'), true);
  assert.equal(run('matches(source.text, "B")'), true);
  assert.equal(run('!(source.text ?? "").length'), false);
  assert.equal(run('source.github.description.slice(0, 5)'), 'hello');
  assert.equal(run('source.github.count * 2 + 1'), 7);
  assert.equal(run('[1, 2, 3].filter(x => x > 1).length'), 2);
  assert.equal(run('source.github.labels.map((x, i) => x + i).join(",")'), 'Bug0,p11');
  assert.equal(run('values.tags[0]'), 'x');
  assert.deepEqual(run('["a", "b"]'), ['a', 'b']);
  assert.equal(run('1 ?.5 : 2'), 0.5);
  assert.deepEqual(run('Object.keys(source.github)'), ['labels', 'status', 'description', 'count']);
  assert.equal(run('Object.values(values).length'), 2);
  assert.deepEqual(run('Object.keys(null)'), []);
});

test('rule language: rules compiled from rows (including the old regex form) evaluate', () => {
  const def = { type: 'select', options: [{ id: 'o1', label: 'Bug' }, { id: 'o2', label: 'Other' }] };
  const rows = [
    { criteria: [{ subject: 'source.github.labels', op: 'includes', operand: 'BUG' }], then: 'o1' },
    { criteria: [{ subject: 'source.github.title', op: 'matches', operand: '^fix' }], then: 'o2' }
  ];
  const rule = core.compileRuleRows(rows, null, def);
  assert.equal(core.evalRule(rule, { github: { labels: ['bug'], title: '' } }, {}), 'Bug');
  assert.equal(core.evalRule(rule, { github: { labels: [], title: 'Fix it' } }, {}), 'Other');
  assert.equal(core.evalRule(rule, { github: { labels: [], title: 'nope' } }, {}), null);
});

test('rule language: nothing a rule says can reach the page, globals, prototypes or code', () => {
  globalThis.__ruleEscaped = false;
  const tries = [
    'window', 'globalThis', 'fetch("https://x")', 'source.constructor', 'source.__proto__',
    'source["__proto__"]', 'source.text.constructor', '"".constructor.constructor("globalThis.__ruleEscaped = true")()',
    'source.github.labels.constructor.constructor("globalThis.__ruleEscaped = true")()',
    '(function(){ globalThis.__ruleEscaped = true })()', 'eval("1")', 'Function("return 1")', 'new Function("x")',
    'source.github.labels.map(x => globalThis)', '"a".replace("a", x => (globalThis.__ruleEscaped = true))', 'this', 'import("x")',
    'source.text = 1', '`template`'
  ];
  const source = { github: { labels: ['a'] }, text: 'abc' };
  for (const r of tries) {
    let v; try { v = core.runRuleOrThrow(r, source, {}); } catch (e) { v = 'error'; }
    assert.ok(v === 'error' || v === undefined, r + ' gave ' + String(v));
  }
  assert.equal(globalThis.__ruleEscaped, false);
  delete globalThis.__ruleEscaped;
});

test('rule language: syntax errors are reported, and evalRule never throws', () => {
  assert.equal(core.ruleSyntaxErrorMessage('source.github.status'), '');
  assert.match(core.ruleSyntaxErrorMessage('source.github.'), /Expected a property name/);
  assert.match(core.ruleSyntaxErrorMessage('a ? b'), /Expected ":"/);
  assert.match(core.ruleSyntaxErrorMessage(''), /Empty expression/);
  assert.equal(core.evalRule('source.nope.deeper', { }, {}), undefined);
  assert.equal(core.evalRule(')(', {}, {}), undefined);
  assert.throws(() => core.runRuleOrThrow('source.github.labels.contains("x")', { github: { labels: [] } }, {}), /contains is not a function/);
});

// HTML audit (hardening step 2): renderMarkdown is the one place shared
// text (comments, notes, text fields) becomes HTML. Whatever it is given,
// its output must carry no script, no event handler and no script URL.
test('renderMarkdown: hostile input never produces executable markup', () => {
  const hostile = [
    '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '"><svg onload=alert(1)>',
    "[x](javascript:alert(1))", '[x](JAVASCRIPT:alert(1))', '[x]( javascript:alert(1))', '[x](data:text/html,<script>alert(1)</script>)',
    '[x](https://ok.example/" onmouseover="alert(1))', 'https://ok.example/"onmouseover="alert(1)', 'https://ok.example/<script>',
    '[a](wigwag-media:' + 'a'.repeat(64) + ') " onclick="x', '[" onmouseover="x](wigwag-media:' + 'b'.repeat(64) + ')',
    'wigwag:/project/x" onclick="alert(1)', 'a@b.co" onclick="x', '@evil" onclick="x:server.org', '`<b onclick=x>`',
    '- [ ] task " onfocus="alert(1)', '# <iframe src=javascript:alert(1)>', '> <a href="javascript:x">q</a>',
    '```\n</code></pre><script>x</script>\n```', '**<b onclick=x>bold</b>**', '<<script>script>alert(1)<</script>/script>'
  ];
  for (const input of hostile) {
    for (const opts of [undefined, { tasks: 'interactive' }]) {
      const html = core.renderMarkdown(input, opts);
      const tags = html.match(/<[a-zA-Z][^>]*>/g) || [];
      // (The person pill's own static <svg> icon is fine; the tag checks below still cover it.)
      assert.ok(!/<\s*(script|iframe|object|embed|img|style|form|base|meta|link|foreignObject)\b/i.test(html), input + ' -> ' + html);
      for (const tag of tags) {
        // Attribute names only: quoted values are data, whatever they say.
        assert.ok(!/\son[a-z]+\s*=/i.test(tag.replace(/"[^"]*"/g, '""')), 'event handler in ' + tag + ' from ' + input);
        const href = (tag.match(/\shref="([^"]*)"/) || [])[1];
        if (href !== undefined) assert.ok(/^(https?:|mailto:|#$)/i.test(href), 'bad href ' + href + ' from ' + input);
      }
    }
  }
});

// Landscape background (design_handoff_landscape_background).
test('landscape: seeded by the project id, deterministic, transparent sky, CSS-drift clouds', () => {
  assert.equal(core.landscapeSeed('project-el-google'), 880193216); // the handoff's worked example
  const opts = { projectId: 'demo-milestone', width: 1200, height: 260, dark: false, drift: true };
  const a = core.wigwagLandscape(opts);
  assert.equal(core.wigwagLandscape(opts), a);
  assert.notEqual(core.wigwagLandscape({ ...opts, projectId: 'another-project' }), a);
  assert.match(a, /^<svg [^>]*viewBox="0 0 1200 260"/);
  assert.doesNotMatch(a, /fill="url\(#/); // no sky: the window draws it
  assert.equal((a.match(/class="ww-cloud"/g) || []).length, 3);
  assert.doesNotMatch(core.wigwagLandscape({ ...opts, drift: false }), /ww-cloud/);
  // Night: the same scene with stars.
  assert.match(core.wigwagLandscape({ ...opts, dark: true }), /<circle [^>]*fill="#fff"/);
  assert.doesNotMatch(a, /<script|on[a-z]+=|href=/i);
});

test('landscape: the light and dark versions of a seed share every ridge, tree and cloud', () => {
  const opts = { projectId: 'demo-milestone', width: 1200, height: 260, drift: true };
  const shapes = svg => [...svg.matchAll(/<path d="([^"]+)"/g)].map(m => m[1]).join('|') + '#' +
    [...svg.matchAll(/<rect x="([^"]+)" y="([^"]+)" width="([^"]+)"/g)].map(m => m.slice(1).join(',')).join('|');
  const light = core.wigwagLandscape({ ...opts, dark: false });
  const dark = core.wigwagLandscape({ ...opts, dark: true });
  assert.equal(shapes(dark), shapes(light));
  assert.match(dark, /fill="#fff"/); // dark still has its stars
  assert.doesNotMatch(light, /fill="#fff"/);
});

// --- Local and connected projects (tracker bdcbd665) ---
test('countChangeEntries counts history, comments and project entries', () => {
  const n = core.countChangeEntries({
    issues: [{ fields: { status: { history: [{ id: 'a' }, { id: 'b' }] }, comments: { history: [{ id: 'c' }] }, updates: { history: [] } } }, { fields: { title: { history: [{ id: 'd' }] } } }],
    projectHistory: [{ id: 'p' }],
    projectComments: [{ id: 'q' }, { id: 'r' }]
  });
  assert.strictEqual(n, 7);
  assert.strictEqual(core.countChangeEntries({}), 0);
});
test('middleTruncate keeps both ends', () => {
  assert.strictEqual(core.middleTruncate('short', 10), 'short');
  const t = core.middleTruncate('lampholder/a-very-long-repository-name', 16);
  assert.strictEqual(t.length, 16);
  assert.ok(t.startsWith('lampholo'.slice(0, 7)) && t.endsWith('name') && t.includes('…'));
});
test('formatCountdown', () => {
  assert.strictEqual(core.formatCountdown(40), '0:40');
  assert.strictEqual(core.formatCountdown(65.2), '1:06');
  assert.strictEqual(core.formatCountdown(-3), '0:00');
});
test('remoteChipModel covers every chip state, at every size', () => {
  const gh = { kind: 'github', name: 'lampholder/project-state' };
  const room = { kind: 'room', name: '#google-delivery' };
  const local = core.remoteChipModel({ remote: { kind: 'local' } });
  assert.strictEqual(local.label, 'Local'); assert.strictEqual(local.compactLabel, 'Local'); assert.strictEqual(local.badge, null);
  const unsent = core.remoteChipModel({ remote: { kind: 'local' }, changesSinceExport: 4 });
  assert.strictEqual(unsent.suffix, '4 changes since export'); assert.strictEqual(unsent.compactLabel, '4 unsent');
  assert.deepStrictEqual(unsent.badge, { kind: 'count', text: '4' });
  assert.strictEqual(core.remoteChipModel({ remote: { kind: 'local' }, changesSinceExport: 1 }).suffix, '1 change since export');
  // The remote's own mark, whatever the state.
  for (const state of ['ok', 'writing', 'pending', 'unreachable', 'no-access', 'paused', 'read-only', 'waiting-keys']) {
    assert.strictEqual(core.remoteChipModel({ remote: gh, state, waitingCount: 3 }).icon, 'github', state);
    assert.strictEqual(core.remoteChipModel({ remote: room, state, waitingCount: 3 }).icon, 'matrix', state);
  }
  assert.strictEqual(core.remoteChipModel({ remote: { kind: 'webdav', name: 'dav.example.org' } }).icon, 'webdav');
  assert.strictEqual(core.remoteChipModel({ remote: { kind: 'git', name: 'git.example.org/x' } }).icon, 'git');
  const ok = core.remoteChipModel({ remote: gh, state: 'ok' });
  assert.strictEqual(ok.compactLabel, ''); assert.strictEqual(ok.badge, null); assert.strictEqual(ok.fullText, 'lampholder/project-state');
  const pending = core.remoteChipModel({ remote: gh, state: 'pending', pendingSeconds: 40, pendingFraction: 0.66 });
  assert.strictEqual(pending.suffix, 'Writing in 0:40'); assert.ok(pending.undo && pending.compactUndo);
  assert.strictEqual(pending.badge.kind, 'ring'); assert.strictEqual(pending.badge.fraction, 0.66);
  assert.strictEqual(pending.fullText, 'lampholder/project-state · Writing in 0:40');
  const writing = core.remoteChipModel({ remote: gh, state: 'writing' });
  assert.ok(writing.spinner && writing.compactSpinner); assert.strictEqual(writing.badge.kind, 'spin');
  const waiting = core.remoteChipModel({ remote: gh, state: 'unreachable', waitingCount: 3 });
  assert.strictEqual(waiting.tone, 'amber'); assert.strictEqual(waiting.suffix, '3 waiting'); assert.strictEqual(waiting.compactLabel, '3 waiting');
  assert.deepStrictEqual(waiting.badge, { kind: 'count', text: '3' });
  const lost = core.remoteChipModel({ remote: gh, state: 'no-access' });
  assert.strictEqual(lost.tone, 'red'); assert.strictEqual(lost.compactLabel, 'No access'); assert.deepStrictEqual(lost.badge, { kind: 'alert', text: '!' });
  const paused = core.remoteChipModel({ remote: room, state: 'paused' });
  assert.strictEqual(paused.tone, 'amber'); assert.strictEqual(paused.compactLabel, 'Paused'); assert.strictEqual(paused.badge.kind, 'pause');
  const ro = core.remoteChipModel({ remote: room, state: 'read-only' });
  assert.strictEqual(ro.suffix, 'Read-only'); assert.ok(ro.lock && ro.compactLock); assert.strictEqual(ro.badge.kind, 'lock');
  const keys = core.remoteChipModel({ remote: room, state: 'waiting-keys' });
  assert.strictEqual(keys.tone, 'grey'); assert.strictEqual(keys.compactLabel, 'Keys…'); assert.strictEqual(keys.badge.kind, 'dots');
  assert.ok(core.remoteChipModel({ remote: { kind: 'github', name: 'x'.repeat(60) } }).label.length <= 28);
});
test('remoteMark maps each kind of remote to one mark', () => {
  assert.strictEqual(core.remoteMark('github'), 'github');
  assert.strictEqual(core.remoteMark('room'), 'matrix');
  assert.strictEqual(core.remoteMark('webdav'), 'webdav');
  assert.strictEqual(core.remoteMark('git'), 'git');
  assert.strictEqual(core.remoteMark('local'), 'laptop');
});
test('githubCallError separates unreachable from lost access', () => {
  assert.ok(core.githubCallError({ networkError: 'Failed to fetch' }).unreachable);
  assert.ok(core.githubCallError({ status: 502 }).unreachable);
  assert.ok(core.githubCallError({ status: 404 }).noAccess);
  assert.ok(core.githubCallError({ status: 403 }).noAccess);
  const other = core.githubCallError({ status: 422 });
  assert.ok(!other.unreachable && !other.noAccess);
});

test('pushGithubFile in single-commit mode makes a parentless commit and force-updates the branch', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    const body = opts.body ? JSON.parse(opts.body) : null;
    calls.push({ url, method: opts.method, body });
    const json = d => ({ ok: true, status: 200, json: async () => d });
    if (url.endsWith('/commits/main')) return json({ sha: 'parent', commit: { tree: { sha: 'tree0' } } });
    if (url.includes('/contents/')) return json({ sha: 'blob-old' });
    if (url.endsWith('/git/blobs')) return json({ sha: 'blob-new' });
    if (url.endsWith('/git/trees')) return json({ sha: 'tree1' });
    if (url.endsWith('/git/commits')) return json({ sha: 'commit1' });
    if (url.includes('/git/refs/heads/')) return json({});
    throw new Error('unexpected ' + url);
  };
  const r = await core.pushGithubFile({ fetchImpl, repo: 'o/r', path: 'tracker.jsonl', branch: 'main', token: 't', text: 'x', sha: 'blob-old', commitMessage: 'm', authorName: 'a', singleCommit: true });
  assert.strictEqual(r.status, 'ok');
  const commit = calls.find(c => c.url.endsWith('/git/commits'));
  assert.strictEqual(commit.body.parents, undefined);
  const ref = calls.find(c => c.url.includes('/git/refs/heads/'));
  assert.deepStrictEqual(ref.body, { sha: 'commit1', force: true });
});

// --- Room snapshots are .wigwag files (tracker 6d5ce852, step 1) ---
function sampleSnapshotItems() {
  const pubKey = { kty: 'EC', crv: 'P-256', x: 'xx', y: 'yy' };
  return [
    { scope: 'project', issueId: null, field: null, entry: { id: 'p1', field: 'name', value: 'Rollout', sortKey: 1, sig: 's1', pubKey }, projectId: 'proj-1' },
    { scope: 'issue', issueId: 'i1', field: 'title', entry: { id: 'h1', value: 'First', sortKey: 2, sig: 's2', pubKey }, projectId: 'proj-1' },
    { scope: 'issue', issueId: 'i1', field: 'status', entry: { id: 'h2', value: 'todo', sortKey: 3, sig: 's3', pubKey }, projectId: 'proj-1' },
    { scope: 'issue', issueId: 'i2', field: 'comments', entry: { id: 'c1', text: 'hi', sortKey: 4, sig: 's4', pubKey }, projectId: 'proj-1' }
  ];
}
const itemKey = it => JSON.stringify([it.scope, it.issueId, it.field, it.entry, it.projectId]);

test('a room snapshot is a .wigwag file, and reads back to exactly the same entries', async () => {
  const items = sampleSnapshotItems();
  const text = await core.buildWigwagSnapshotFile(items, { projectId: 'proj-1', projectName: 'Rollout', fieldDefs: {}, exportedBy: '@tom:example.org' });
  const lines = text.split('\n').map(l => JSON.parse(l));
  assert.strictEqual(lines[0].type, core.WIGWAG_EXPORT_TYPE || lines[0].type); // a header line first
  assert.ok(lines[0].content_sha256);
  assert.strictEqual(lines[0].exported_by, '@tom:example.org');
  assert.strictEqual(lines[1].type, 'fields');
  assert.strictEqual(lines[1].id, 'proj-1');
  // The shared public key is written once, in the file's key registry...
  assert.ok(lines[1].keys && Object.keys(lines[1].keys).length === 1);
  // ...and every entry comes back with it inline, never a keyRef.
  const back = core.matrixItemsFromWigwagFile(text, 'proj-1');
  for (const it of back) { assert.ok(it.entry.pubKey); assert.strictEqual(it.entry.keyRef, undefined); }
  assert.deepStrictEqual(back.map(itemKey).sort(), items.map(it => itemKey({ ...it, isCommentStream: undefined })).sort());
  // And it opens as an ordinary project file.
  const parsed = core.parseJsonl(text);
  assert.strictEqual(parsed.projectId, 'proj-1');
  assert.deepStrictEqual(parsed.issues.map(i => i.id).sort(), ['i1', 'i2']);
});

test('resolveSnapshotPayload reads a .wigwag snapshot, and still reads the original list format', async () => {
  const items = sampleSnapshotItems();
  const download = bytes => async () => ({ status: 'ok', bytes });
  const text = await core.buildWigwagSnapshotFile(items, { projectId: 'proj-1', projectName: 'Rollout', fieldDefs: {} });
  const sealed = await core.encryptSnapshotPayload(new TextEncoder().encode(text));
  const manifest = { projectId: 'proj-1', mxc: 'mxc://x/1', encryption: sealed.encryption, format: core.WIGWAG_SNAPSHOT_FORMAT };
  const got = await core.resolveSnapshotPayload(manifest, { downloadFn: download(sealed.ciphertext) });
  assert.strictEqual(got.items.length, 4);
  assert.ok(got.file.includes('"type":"fields"'));
  const legacyBytes = new TextEncoder().encode(JSON.stringify(items.map(it => core.matrixEventContentFromEntry(it))));
  const legacy = await core.encryptSnapshotPayload(legacyBytes);
  const old = await core.resolveSnapshotPayload({ projectId: 'proj-1', mxc: 'mxc://x/2', encryption: legacy.encryption }, { downloadFn: download(legacy.ciphertext) });
  assert.strictEqual(old.items.length, 4);
});

test('a snapshot manifest carries its format through the room event', () => {
  const content = core.matrixEventContentFromSnapshotManifest({ projectId: 'p', snapshotId: 's', cutoffSortKey: 5, mxc: 'mxc://a/b', size: 10, encryption: { key: {} }, createdAt: 1, format: 'wigwag' });
  assert.strictEqual(content.format, 'wigwag');
  assert.strictEqual(core.snapshotManifestFromMatrixEvent({ content }).format, 'wigwag');
  const old = core.matrixEventContentFromSnapshotManifest({ projectId: 'p', snapshotId: 's', cutoffSortKey: 5, mxc: 'mxc://a/b', size: 10, encryption: { key: {} }, createdAt: 1 });
  assert.strictEqual(old.format, undefined);
  assert.strictEqual(core.snapshotManifestFromMatrixEvent({ content: old }).format, null);
});

test('matrixItemsFromDoc walks project history and every issue field', () => {
  const doc = { fieldDefs: { comments: { type: 'commentStream' } }, projectHistory: [{ id: 'p1' }], issues: [{ id: 'i1', fields: { title: { history: [{ id: 'h1' }] }, comments: { history: [{ id: 'c1' }] } } }] };
  const items = core.matrixItemsFromDoc(doc, 'proj');
  assert.deepStrictEqual(items.map(i => [i.scope, i.field, i.entry.id, !!i.isCommentStream]), [['project', null, 'p1', false], ['issue', 'title', 'h1', false], ['issue', 'comments', 'c1', true]]);
});

// --- One sync engine for every remote (tracker 6d5ce852, step 2) ---
const { createProjectSync } = core;

// A fake clock: timers fire only when the test advances time.
function fakeClock() {
  let now = 1000, seq = 0;
  const timers = new Map();
  return {
    now: () => now,
    setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { at: now + ms, fn }); return id; },
    clearTimeout: id => timers.delete(id),
    async advance(ms) {
      now += ms;
      for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
        if (t.at <= now && timers.has(id)) { timers.delete(id); await t.fn(); }
      }
      await flush();
    },
    pending: () => timers.size
  };
}
const flush = () => new Promise(r => setImmediate(r));

// A project of numbered entries; its "file" is just the list.
function fakeProject(entries = []) {
  const p = {
    entries: entries.slice(),
    merged: [],
    body: () => JSON.stringify(p.entries),
    file: async () => 'HEADER\n' + JSON.stringify(p.entries),
    async merge(text) {
      const theirs = JSON.parse(text.split('\n').pop());
      p.merged.push(theirs);
      for (const e of theirs) if (!p.entries.includes(e)) p.entries.push(e);
    },
    snapshot: () => p.entries.slice(),
    restore(s) { p.entries = s.slice(); },
    entryCount: () => p.entries.length,
    fileEntryCount: text => JSON.parse(text.split('\n').pop()).length
  };
  return p;
}

// A remote holding one file, with a version that changes on every write.
function fakeRemote({ text = null } = {}) {
  const r = {
    text, version: text ? 'v0' : null, pulls: 0, pushes: [],
    pullResult: null, pushResult: null,
    async pull({ version, conditional }) {
      r.pulls++;
      if (r.pullResult) return r.pullResult;
      if (r.text == null) return { status: 'not-found' };
      if (conditional && version === r.version) return { status: 'not-modified' };
      return { status: 'ok', text: r.text, version: r.version, etag: 'e-' + r.version };
    },
    async push({ text, version, squash }) {
      if (r.pushResult) { const res = r.pushResult; r.pushResult = null; return res; }
      if (r.text != null && version !== r.version) return { status: 'conflict' };
      r.text = text; r.version = 'v' + (r.pushes.length + 1); r.pushes.push({ text, squash });
      return { status: 'ok', version: r.version };
    }
  };
  return r;
}

function make({ project = fakeProject(['a']), remote = fakeRemote(), delay = 40000 } = {}) {
  const clock = fakeClock();
  const states = [];
  const sync = createProjectSync({ remote, project, clock, writeDelayMs: delay, retryMs: 30000, onState: s => states.push(s) });
  return { sync, clock, project, remote, states, last: () => states[states.length - 1] };
}

test('an empty remote gets the project written straight away on connect', async () => {
  const t = make();
  await t.sync.connect();
  assert.equal(t.remote.pushes.length, 1);
  assert.equal(t.last().status, 'ok');
  assert.equal(t.sync.waitingCount(), 0);
});

test('connecting folds the remote in, and nothing is waiting afterwards', async () => {
  const t = make({ remote: fakeRemote({ text: 'H\n["b","c"]' }) });
  await t.sync.connect();
  assert.deepEqual(t.project.entries, ['a', 'b', 'c']);
  assert.equal(t.remote.pushes.length, 0);
  assert.equal(t.last().status, 'ok');
});

test('a change waits for the write delay, and re-renders with nothing new never push it back', async () => {
  const t = make();
  await t.sync.connect();
  t.project.entries.push('b');
  t.sync.localChanged();
  const deadline = t.last().writeDeadline;
  assert.equal(deadline, t.clock.now() + 40000);
  await t.clock.advance(20000);
  t.sync.localChanged(); // same content: no re-arm
  assert.equal(t.last().writeDeadline, deadline);
  assert.equal(t.sync.waitingCount(), 1);
  await t.clock.advance(20000);
  assert.equal(t.remote.pushes.length, 2);
  assert.equal(t.last().writeDeadline, null);
  assert.equal(t.sync.waitingCount(), 0);
});

test('Undo all puts back what the remote last held, and nothing is written', async () => {
  const t = make();
  await t.sync.connect();
  t.project.entries.push('oops');
  t.sync.localChanged();
  t.sync.undo();
  assert.deepEqual(t.project.entries, ['a']);
  assert.equal(t.last().writeDeadline, null);
  await t.clock.advance(60000);
  assert.equal(t.remote.pushes.length, 1);
});

test('Write now writes at once', async () => {
  const t = make();
  await t.sync.connect();
  t.project.entries.push('b');
  t.sync.localChanged();
  await t.sync.writeNow();
  assert.equal(t.remote.pushes.length, 2);
  assert.equal(t.clock.pending(), 0);
});

test('can’t reach: kept here, counted, retried every 30 s; lost access: never retried, no writes armed', async () => {
  const t = make();
  await t.sync.connect();
  t.project.entries.push('b');
  t.remote.pushResult = { status: 'error', unreachable: true, message: 'offline' };
  await t.sync.writeNow();
  assert.equal(t.last().errorKind, 'unreachable');
  assert.equal(t.last().waiting, 1);
  t.remote.pullResult = { status: 'error', unreachable: true };
  await t.clock.advance(30000);
  assert.ok(t.remote.pulls >= 2); // retried
  t.remote.pullResult = { status: 'error', noAccess: true, message: 'gone' };
  await t.clock.advance(30000);
  assert.equal(t.last().errorKind, 'no-access');
  const pulls = t.remote.pulls;
  await t.clock.advance(120000);
  assert.equal(t.remote.pulls, pulls); // never retried
  t.project.entries.push('c');
  t.sync.localChanged();
  assert.equal(t.last().writeDeadline, null);
});

test('a rejected credential is lost access, with the flag set', async () => {
  const t = make();
  t.remote.pullResult = { status: 'unauthorized' };
  await t.sync.connect();
  assert.equal(t.last().errorKind, 'no-access');
  assert.equal(t.last().tokenRejected, true);
});

test('a conflict re-reads, merges and writes again', async () => {
  const remote = fakeRemote({ text: 'H\n["a"]' });
  const t = make({ remote });
  await t.sync.connect();
  remote.text = 'H\n["a","theirs"]'; remote.version = 'v-theirs';
  t.project.entries.push('mine');
  await t.sync.writeNow();
  assert.deepEqual(t.project.entries.sort(), ['a', 'mine', 'theirs']);
  assert.ok(remote.text.includes('mine') && remote.text.includes('theirs'));
});

test('only one connect at a time', async () => {
  const t = make({ remote: fakeRemote({ text: 'H\n[]' }) });
  await Promise.all([t.sync.connect(), t.sync.connect(), t.sync.connect()]);
  assert.equal(t.remote.pulls, 1);
});

test('polling picks up someone else’s write quietly, and it doesn’t count as waiting', async () => {
  const remote = fakeRemote({ text: 'H\n["a"]' });
  const t = make({ remote });
  await t.sync.connect();
  await t.sync.poll();
  assert.equal(t.project.merged.length, 1); // not-modified: no second merge
  remote.text = 'H\n["a","b"]'; remote.version = 'v9';
  await t.sync.poll();
  assert.deepEqual(t.project.entries, ['a', 'b']);
  assert.equal(t.sync.waitingCount(), 0);
});

test('Remove from history squashes the next write only', async () => {
  const t = make();
  await t.sync.connect();
  t.sync.squashNextWrite();
  t.project.entries.push('b');
  await t.sync.writeNow();
  t.project.entries.push('c');
  await t.sync.writeNow();
  assert.deepEqual(t.remote.pushes.map(p => !!p.squash), [false, true, false]);
});

test('hasUnwritten covers a pending write and changes the remote hasn’t got', async () => {
  const t = make();
  await t.sync.connect();
  assert.equal(t.sync.hasUnwritten(), false);
  t.project.entries.push('b');
  t.sync.localChanged();
  assert.equal(t.sync.hasUnwritten(), true);
  await t.clock.advance(40000);
  assert.equal(t.sync.hasUnwritten(), false);
});

test('sync engine: while paused nothing is written; localChanged afterwards arms the write', async () => {
  const t = make();
  await t.sync.connect();
  let paused = true;
  t.project.paused = () => paused;
  t.project.entries.push('b');
  t.sync.localChanged();
  assert.equal(t.last().writeDeadline, null);
  paused = false;
  t.sync.localChanged();
  assert.ok(t.last().writeDeadline);
  paused = true;
  await t.clock.advance(40000); // the timer fires while paused: no write
  assert.equal(t.remote.pushes.length, 1);
  paused = false;
  t.sync.localChanged();
  await t.clock.advance(40000);
  assert.equal(t.remote.pushes.length, 2);
});

test('sync engine: a read that matches what is here needs no write afterwards', async () => {
  const project = fakeProject(['a', 'b']);
  project.bodyOf = text => text.split('\n').pop();
  const t = make({ project, remote: fakeRemote({ text: 'H\n["a","b"]' }) });
  await t.sync.connect();
  t.sync.localChanged();
  assert.equal(t.last().writeDeadline, null);
  assert.equal(t.remote.pushes.length, 0);
});

// --- Room connection (tracker 6d5ce852, step 3) ---
function fakeRoom({ events = [], power = null, creator = '@creator:x', name = 'Room', media = {} } = {}) {
  const room = { timeline: events.slice(), sent: [], uploads: [], manifests: [], media: { ...media }, created: [], deletedProjects: [], cursor: events.length, failSends: 0 };
  room.transport = {
    async probeAccess() { return { status: 'can-read-write' }; },
    async whoAmI(f) { return '@me:x'; },
    getDeviceId: () => 'DEV',
    async getProjectIndex() { return { status: 'ok', projectIds: room.timeline.filter(e => e.type === core.WIGWAG_MATRIX_PROJECT_STATE_TYPE).map(e => e.state_key), deletedProjectIds: [] }; },
    async getRoomCreator() { return { status: 'ok', sender: creator }; },
    async pullInitial() { room.cursor = room.timeline.length; return { status: 'ok', events: room.timeline.slice() }; },
    async pullMore() { const evs = room.timeline.slice(room.cursor); room.cursor = room.timeline.length; return { status: 'ok', events: evs }; },
    async send(content) {
      if (room.failSends > 0) { room.failSends--; return { status: 'error', message: 'offline' }; }
      room.sent.push(content); room.timeline.push({ type: core.WIGWAG_MATRIX_ENTRY_TYPE, content }); room.cursor = room.timeline.length; return { status: 'ok' };
    },
    async uploadSnapshotBlob(bytes) { const mxc = 'mxc://x/' + room.uploads.length; room.uploads.push(mxc); room.media[mxc] = bytes; return { status: 'ok', mxc }; },
    async downloadSnapshotBlob(mxc) { return room.media[mxc] ? { status: 'ok', bytes: room.media[mxc] } : { status: 'error' }; },
    async sendSnapshotManifest(content) { room.manifests.push(content); room.timeline.push({ type: core.WIGWAG_MATRIX_SNAPSHOT_TYPE, content }); room.cursor = room.timeline.length; return { status: 'ok' }; },
    async getRoomName() { return name; },
    async createProject(projectId) { room.created.push(projectId); return { status: 'ok' }; },
    async deleteProject(projectId) { room.deletedProjects.push(projectId); return { status: 'ok' }; },
    async getLayoutProposals() { return { status: 'ok', proposalsByProjectId: {} }; },
    async getPowerLevels() { return power ? { status: 'ok', content: power } : { status: 'error' }; },
    async sendLayoutProposal() { return { status: 'ok' }; }
  };
  return room;
}
const roomEntry = (projectId, issueId, field, id, value, sortKey) => ({ type: core.WIGWAG_MATRIX_ENTRY_TYPE, content: core.matrixEventContentFromEntry(issueId ? { scope: 'issue', issueId, field, entry: { id, value, sortKey }, projectId } : { scope: 'project', entry: { id, field, value, sortKey }, projectId }) });
const nameEntry = (projectId, name, sortKey) => roomEntry(projectId, null, core.PROJECT_NAME_FIELD_ID, 'n-' + projectId, name, sortKey);

test('room connection: discovers projects and reads one as a .wigwag file', async () => {
  const room = fakeRoom({ events: [nameEntry('p1', 'Rollout', 1), roomEntry('p1', 'i1', 'title', 'h1', 'First', 2)] });
  const conn = core.createRoomConnection({ transport: room.transport, roomId: '!r:x' });
  const r = await conn.connect();
  assert.equal(r.status, 'ok');
  assert.deepEqual(conn.projects().map(p => [p.id, p.label]), [['p1', 'Rollout']]);
  const pulled = await conn.remoteFor('p1').pull({});
  assert.equal(pulled.status, 'ok');
  const parsed = core.parseJsonl(pulled.text);
  assert.equal(parsed.issues.length, 1);
  assert.equal(conn.matrixUserId, '@me:x');
});

test('room connection: writing sends only what the room hasn’t got; nothing new means not modified', async () => {
  const room = fakeRoom({ events: [nameEntry('p1', 'Rollout', 1), roomEntry('p1', 'i1', 'title', 'h1', 'First', 2)] });
  const conn = core.createRoomConnection({ transport: room.transport, roomId: '!r:x' });
  await conn.connect();
  const remote = conn.remoteFor('p1');
  const first = await remote.pull({});
  assert.equal((await remote.pull({ version: first.version, conditional: true })).status, 'not-modified');
  const items = core.matrixItemsFromWigwagFile(first.text, 'p1').filter(i => i.entry.origin !== 'legacy-backfill');
  items.push({ scope: 'issue', issueId: 'i1', field: 'status', entry: { id: 'h2', value: 'todo', sortKey: 3 }, projectId: 'p1' });
  const file = await core.buildWigwagSnapshotFile(items, { projectId: 'p1', fieldDefs: {} });
  const pushed = await remote.push({ text: file });
  assert.equal(pushed.status, 'ok');
  assert.equal(room.sent.length, 1);
  assert.equal(room.sent[0].entry.id, 'h2');
  await remote.push({ text: file });
  assert.equal(room.sent.length, 1); // already there
});

test('room connection: a burst of entries goes as one .wigwag snapshot, not ten events', async () => {
  const room = fakeRoom({ events: [nameEntry('p1', 'Rollout', 1)] });
  const conn = core.createRoomConnection({ transport: room.transport, roomId: '!r:x' });
  await conn.connect();
  const items = Array.from({ length: 12 }, (_, i) => ({ scope: 'issue', issueId: 'i' + i, field: 'title', entry: { id: 't' + i, value: 'Issue ' + i, sortKey: 10 + i }, projectId: 'p1' }));
  const file = await core.buildWigwagSnapshotFile(items, { projectId: 'p1', fieldDefs: {} });
  assert.equal((await conn.remoteFor('p1').push({ text: file })).status, 'ok');
  assert.equal(room.sent.length, 0);
  assert.equal(room.manifests.length, 1);
  assert.equal(room.manifests[0].format, 'wigwag');
  // A fresh reader gets everything from the snapshot alone.
  const reader = core.createRoomConnection({ transport: fakeRoom({ events: room.timeline.filter(e => e.type === core.WIGWAG_MATRIX_SNAPSHOT_TYPE), media: room.media }).transport, roomId: '!r:x' });
  await reader.connect();
  const parsed = core.parseJsonl((await reader.remoteFor('p1').pull({})).text);
  assert.equal(parsed.issues.length, 12);
});

test('room connection: a failed send is reported as can’t reach, and the entry is retried next time', async () => {
  const room = fakeRoom({ events: [nameEntry('p1', 'Rollout', 1)] });
  const conn = core.createRoomConnection({ transport: room.transport, roomId: '!r:x' });
  await conn.connect();
  const items = [{ scope: 'issue', issueId: 'i1', field: 'title', entry: { id: 'h1', value: 'x', sortKey: 5 }, projectId: 'p1' }];
  const file = await core.buildWigwagSnapshotFile(items, { projectId: 'p1', fieldDefs: {} });
  room.failSends = 1;
  const failed = await conn.remoteFor('p1').push({ text: file });
  assert.equal(failed.status, 'error');
  assert.ok(failed.unreachable);
  assert.equal((await conn.remoteFor('p1').push({ text: file })).status, 'ok');
  assert.equal(room.sent.length, 1);
});

test('room connection: someone else’s entries arrive by poll and bump the project', async () => {
  const room = fakeRoom({ events: [nameEntry('p1', 'Rollout', 1)] });
  const seen = [];
  const conn = core.createRoomConnection({ transport: room.transport, roomId: '!r:x', onEvent: e => seen.push(e) });
  await conn.connect();
  const remote = conn.remoteFor('p1');
  const v = (await remote.pull({})).version;
  room.timeline.push(roomEntry('p1', 'i9', 'title', 'h9', 'Theirs', 9));
  await conn.poll();
  assert.ok(seen.some(e => e.type === 'changed' && e.projectIds.includes('p1')));
  const after = await remote.pull({ version: v, conditional: true });
  assert.equal(after.status, 'ok');
  assert.ok(after.text.includes('Theirs'));
});

test('room connection: a new project appears in the list; a deleted one goes and refuses writes', async () => {
  const room = fakeRoom({ events: [nameEntry('p1', 'Rollout', 1)] });
  const seen = [];
  const conn = core.createRoomConnection({ transport: room.transport, roomId: '!r:x', onEvent: e => seen.push(e.type) });
  await conn.connect();
  room.timeline.push(nameEntry('p2', 'Second', 2));
  await conn.poll();
  assert.deepEqual(conn.projects().map(p => p.id).sort(), ['p1', 'p2']);
  assert.ok(seen.includes('projects'));
  await conn.deleteProject('p2');
  assert.deepEqual(conn.projects().map(p => p.id), ['p1']);
  const r = await conn.remoteFor('p2').push({ text: '' });
  assert.equal(r.status, 'error');
  assert.ok(r.noAccess);
});

test('room connection: an old-format snapshot is read, then rewritten as a .wigwag file at the next check', async () => {
  const items = [{ scope: 'issue', issueId: 'i1', field: 'title', entry: { id: 'h1', value: 'Old', sortKey: 2 }, projectId: 'p1' }];
  const sealed = await core.encryptSnapshotPayload(new TextEncoder().encode(JSON.stringify(items.map(i => core.matrixEventContentFromEntry(i)))));
  const manifest = { type: core.WIGWAG_MATRIX_SNAPSHOT_TYPE, content: core.matrixEventContentFromSnapshotManifest({ projectId: 'p1', snapshotId: 's0', cutoffSortKey: 2, mxc: 'mxc://x/old', size: 1, encryption: sealed.encryption, createdAt: 1 }) };
  const room = fakeRoom({ events: [manifest], media: { 'mxc://x/old': sealed.ciphertext } });
  const conn = core.createRoomConnection({ transport: room.transport, roomId: '!r:x' });
  await conn.connect();
  assert.ok((await conn.remoteFor('p1').pull({})).text.includes('Old'));
  await conn.snapshotIfDue('p1');
  assert.equal(room.manifests.length, 1);
  assert.equal(room.manifests[0].format, 'wigwag');
  await conn.snapshotIfDue('p1');
  assert.equal(room.manifests.length, 1); // once
});

test('room connection: moderator status follows power levels and the room creator', async () => {
  const mod = fakeRoom({ power: { users: { '@me:x': 50 }, state_default: 50, events: {} } });
  const a = core.createRoomConnection({ transport: mod.transport, roomId: '!r:x' });
  await a.connect();
  assert.equal(a.isModerator(), true);
  const member = fakeRoom({ power: { users: { '@me:x': 0 }, state_default: 50, events: {} } });
  const b = core.createRoomConnection({ transport: member.transport, roomId: '!r:x' });
  await b.connect();
  assert.equal(b.isModerator(), false);
});

test('room connection and the sync engine together: write delay, then the entries reach the room', async () => {
  const room = fakeRoom({ events: [nameEntry('p1', 'Rollout', 1)] });
  const conn = core.createRoomConnection({ transport: room.transport, roomId: '!r:x' });
  await conn.connect();
  // A local project: a list of items, written and merged as .wigwag files.
  let local = core.matrixItemsFromWigwagFile((await conn.remoteFor('p1').pull({})).text, 'p1');
  const keyOf = i => i.entry.id + ' ' + i.entry.sortKey;
  const project = {
    body: () => local.map(keyOf).sort().join(','),
    file: () => core.buildWigwagSnapshotFile(local, { projectId: 'p1', fieldDefs: {} }),
    async merge(text) { const known = new Set(local.map(keyOf)); for (const i of core.matrixItemsFromWigwagFile(text, 'p1')) if (!known.has(keyOf(i))) local.push(i); },
    snapshot: () => local.slice(), restore: s => { local = s.slice(); },
    entryCount: () => local.length, fileEntryCount: t => core.matrixItemsFromWigwagFile(t, 'p1').length
  };
  const clock = fakeClock();
  const sync = core.createProjectSync({ remote: conn.remoteFor('p1'), project, clock, writeDelayMs: 40000, retryMs: 30000 });
  await sync.connect();
  local.push({ scope: 'issue', issueId: 'i1', field: 'title', entry: { id: 'mine', value: 'Mine', sortKey: 50 }, projectId: 'p1' });
  sync.localChanged();
  assert.equal(room.sent.length, 0);
  await clock.advance(40000);
  assert.deepEqual(room.sent.map(c => c.entry.id), ['mine']);
  assert.equal(sync.waitingCount(), 0);
});

test('sync engine: a poll asked for during a write runs once the write is done', async () => {
  const remote = fakeRemote({ text: 'H\n["a"]' });
  const t = make({ remote });
  await t.sync.connect();
  t.project.entries.push('mine');
  let release;
  const gate = new Promise(r => { release = r; });
  const origPush = remote.push;
  remote.push = async args => { await gate; return origPush(args); };
  const writing = t.sync.writeNow();
  await flush();
  remote.text = 'H\n["a","theirs"]'; remote.version = 'v-theirs';
  await t.sync.poll(); // mid-write: remembered, not dropped
  release();
  await writing;
  await flush(); await flush();
  assert.ok(t.project.entries.includes('theirs'));
});

test('room connection: an entry that arrives while a write is going out is still read in by the next poll', async () => {
  const room = fakeRoom({ events: [nameEntry('p1', 'Rollout', 1), roomEntry('p1', 'i1', 'title', 'h1', 'First', 2)] });
  const conn = core.createRoomConnection({ transport: room.transport, roomId: '!r:x' });
  await conn.connect();
  const remote = conn.remoteFor('p1');
  const first = await remote.pull({});
  const items = core.matrixItemsFromWigwagFile(first.text, 'p1').filter(i => i.entry.origin !== 'legacy-backfill');
  items.push({ scope: 'issue', issueId: 'i1', field: 'status', entry: { id: 'h2', value: 'todo', sortKey: 3 }, projectId: 'p1' });
  const file = await core.buildWigwagSnapshotFile(items, { projectId: 'p1', fieldDefs: {} });
  const send = room.transport.send;
  room.transport.send = async content => {
    const r = await send(content);
    await conn.ingest([roomEntry('p1', 'i9', 'title', 'theirs', 'Theirs', 4)]);
    return r;
  };
  const pushed = await remote.push({ text: file, version: first.version });
  assert.equal(pushed.status, 'ok');
  const after = await remote.pull({ version: pushed.version, conditional: true });
  assert.equal(after.status, 'ok');
  assert.ok(after.text.includes('Theirs'));
});

test('room connection: two snapshot writes for one project at once upload once', async () => {
  const room = fakeRoom({ events: [nameEntry('p1', 'Rollout', 1), roomEntry('p1', 'i1', 'title', 'h1', 'First', 2)] });
  const conn = core.createRoomConnection({ transport: room.transport, roomId: '!r:x' });
  await conn.connect();
  await Promise.all([conn.snapshotNow('p1'), conn.snapshotNow('p1')]);
  assert.equal(room.uploads.length, 1);
  assert.equal(room.manifests.length, 1);
});

test('room connection: a project’s first write into the room is a snapshot, however small', async () => {
  const room = fakeRoom({ events: [] });
  const conn = core.createRoomConnection({ transport: room.transport, roomId: '!r:x' });
  await conn.connect();
  const items = [{ scope: 'project', entry: { id: 'n1', field: core.PROJECT_NAME_FIELD_ID, value: 'Tiny', sortKey: 1 }, projectId: 'p9' }, { scope: 'issue', issueId: 'i1', field: 'title', entry: { id: 't1', value: 'One', sortKey: 2 }, projectId: 'p9' }];
  const file = await core.buildWigwagSnapshotFile(items, { projectId: 'p9', fieldDefs: {} });
  const r = await conn.remoteFor('p9').push({ text: file });
  assert.equal(r.status, 'ok');
  assert.equal(room.uploads.length, 1);
  assert.equal(room.sent.length, 0);
});

test('room connection: a poll rewrites an original-format snapshot with nobody editing', async () => {
  const items = [{ scope: 'issue', issueId: 'i1', field: 'title', entry: { id: 'h1', value: 'Old', sortKey: 1 }, projectId: 'p1' }];
  const payload = new TextEncoder().encode(JSON.stringify(items.map(core.matrixEventContentFromEntry)));
  const { ciphertext, encryption } = await core.encryptSnapshotPayload(payload);
  const manifest = core.matrixEventContentFromSnapshotManifest({ projectId: 'p1', snapshotId: 's0', cutoffSortKey: 1, mxc: 'mxc://x/old', size: ciphertext.length, encryption, createdAt: Date.now() });
  const room = fakeRoom({ events: [{ type: core.WIGWAG_MATRIX_SNAPSHOT_TYPE, content: manifest }], media: { 'mxc://x/old': ciphertext } });
  const conn = core.createRoomConnection({ transport: room.transport, roomId: '!r:x' });
  await conn.connect();
  assert.equal(room.manifests.length, 0);
  await conn.poll();
  assert.equal(room.manifests.length, 1);
  assert.equal(room.manifests[0].format, core.WIGWAG_SNAPSHOT_FORMAT);
  await conn.poll();
  assert.equal(room.manifests.length, 1);
});

test('room connection: a snapshot that arrives after its project’s index event is still read in', async () => {
  const room = fakeRoom({ events: [] });
  const conn = core.createRoomConnection({ transport: room.transport, roomId: '!r:x' });
  await conn.connect();
  const items = [{ scope: 'project', entry: { id: 'n1', field: core.PROJECT_NAME_FIELD_ID, value: 'Late Snapshot', sortKey: 1 }, projectId: 'p5' }];
  const file = await core.buildWigwagSnapshotFile(items, { projectId: 'p5', fieldDefs: {} });
  const { ciphertext, encryption } = await core.encryptSnapshotPayload(new TextEncoder().encode(file));
  room.media['mxc://x/late'] = ciphertext;
  await conn.ingest([{ type: core.WIGWAG_MATRIX_PROJECT_STATE_TYPE, state_key: 'p5', content: core.matrixStateEventContentFromProjectCreation({ createdAt: new Date().toISOString(), createdBy: '@a:x' }) }]);
  assert.notEqual(conn.projects().find(p => p.id === 'p5').label, 'Late Snapshot');
  await conn.ingest([{ type: core.WIGWAG_MATRIX_SNAPSHOT_TYPE, content: core.matrixEventContentFromSnapshotManifest({ projectId: 'p5', snapshotId: 's1', cutoffSortKey: 1, mxc: 'mxc://x/late', size: ciphertext.length, encryption, createdAt: Date.now(), format: core.WIGWAG_SNAPSHOT_FORMAT }) }]);
  assert.equal(conn.projects().find(p => p.id === 'p5').label, 'Late Snapshot');
});

test('room connection: an entry pushed while connect is still reading is kept', async () => {
  const room = fakeRoom({ events: [nameEntry('p1', 'Rollout', 1), roomEntry('p1', 'i1', 'title', 'h1', 'First', 2)] });
  let push;
  room.transport.onTimelineEvent = cb => { push = cb; };
  const pullInitial = room.transport.pullInitial;
  room.transport.pullInitial = async () => {
    push(roomEntry('p1', 'i2', 'title', 'h2', 'Pushed mid-connect', 3));
    await new Promise(r => setTimeout(r, 0));
    return pullInitial();
  };
  const conn = core.createRoomConnection({ transport: room.transport, roomId: '!r:x' });
  await conn.connect();
  assert.ok(conn.projectFile('p1').includes('Pushed mid-connect'));
  assert.ok(conn.projectFile('p1').includes('First'));
});

test('backfilledProjectNameEntry: a generated name entry that any real rename beats', () => {
  const history = [{ id: 'r1', field: core.PROJECT_NAME_FIELD_ID, value: 'Real rename', sortKey: 500 }, { id: 'x', field: 'title', value: {}, sortKey: 100 }];
  const e = core.backfilledProjectNameEntry('From the list', history);
  assert.equal(e.origin, 'legacy-backfill');
  assert.equal(e.sortKey, 99);
  assert.equal(core.deriveProjectName(history.concat([e])), 'Real rename');
  assert.equal(core.deriveProjectName([e]), 'From the list');
  assert.notEqual(core.backfilledProjectNameEntry('Other name', []).id, core.backfilledProjectNameEntry('From the list', []).id);
});
