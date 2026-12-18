#!/usr/bin/env node
// A file-based wigwag CLI, built directly on wigwag-core.js +
// wigwag-file-store.js -- no browser, sub-second for every command
// except pull/push/sync (real network calls to GitHub). wigwag-agent.js
// (this repo's own live-tracker tool, see CLAUDE.md) is a thin wrapper
// around this, run against a fresh temporary checkout each call.
//
// Usage:
//   node wigwag-cli.js [--dir <path>] [--identity <path>] <command> [args]
//
//   list
//   show <id-prefix>
//   add-issue "<title>"
//   comment <id-prefix> "<text>"
//   set-field <id-prefix> "<field label>" <value>
//     (value is an option's id or exact label, case-insensitive, for a
//     select field; comma-separated labels/ids for multiselect; plain
//     text otherwise)
//   pull    -- fetch + merge the remote file (does not push)
//   push    -- push the local working copy (retries through a merge on conflict)
//   sync    -- pull then push
//
// --dir defaults to the current working directory. --identity defaults
// to ./wigwag_tracker relative to this repo (see wigwag-file-store.js's
// CredentialStore / loadIdentity for the file format
// -- the same one this repo's own dev workflow already uses). Every
// write command signs with that identity's real keypair, so commits
// authored this way are indistinguishable from ones made through the
// browser.
const path = require('path');
const { ProxyAgent, setGlobalDispatcher } = require('undici');
const core = require('./wigwag-core.js');
const { FileProjectStore, CredentialStore, TRACKER_FILENAME } = require('./wigwag-file-store.js');

// Node's built-in fetch does NOT honor HTTP_PROXY/HTTPS_PROXY on its own
// (that needs either NODE_USE_ENV_PROXY=1 set before the process starts,
// which we can't do from inside our own script, or a dispatcher wired up
// like this at runtime) -- without this, pull/push/sync fail outright in
// any proxied network (this project's own devcontainer sandbox included).
const proxyUrl = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
if (proxyUrl) setGlobalDispatcher(new ProxyAgent(proxyUrl));

// Format v2 drops `num` entirely (unstable across devices by its own
// design -- see docs/FORMAT_V2.md) -- an issue is identified purely by
// its real id (or an unambiguous prefix of it), the same short
// #XXXXXXXX reference the real app already shows everywhere.
function findIssue(doc, idPrefix) {
  const byId = doc.issues.find(i => i.id.startsWith(idPrefix));
  if (byId) return byId;
  throw new Error(`No issue matches id prefix "${idPrefix}"`);
}

function fieldLabelToColId(fieldDefs, label) {
  const target = label.trim().toLowerCase();
  for (const colId in fieldDefs) {
    if ((fieldDefs[colId].label || '').toLowerCase() === target) return colId;
  }
  return null;
}

// Matches wigwag.html's own displayName() exactly: email only, never a
// label -- attribution is driven by identity email everywhere in the
// real app (label is vestigial, not used for attribution any more), so
// diverging here would mean the same identity signs as a different name
// depending on whether the write came from the CLI or the browser.
function displayName(identity) {
  return identity.email || 'anonymous';
}

function resolveOptionLabel(fieldDef, value) {
  if (!value) return '—';
  const opt = ((fieldDef && fieldDef.options) || []).find(o => o.id === value);
  return opt ? opt.label : value;
}

function resolveOptionId(def, raw) {
  const opt = (def.options || []).find(o => o.id === raw || (o.label || '').toLowerCase() === raw.toLowerCase());
  if (!opt) throw new Error(`No option "${raw}" for field "${def.label}". Options: ` + (def.options || []).map(o => o.label).join(', '));
  return opt.id;
}

// A CLI invocation is a single process: identity, signing key, and the
// sortKey counter are all resolved once at startup and threaded through
// explicitly, mirroring wigwag.html's own instance-field caching
// (this._signingKey / this._lastSortKey) but scoped to one run instead
// of a browser tab's lifetime.
async function makeContext(identityPath) {
  const identity = CredentialStore.load(identityPath);
  const signingKey = await core.importSigningKey(identity.signingPrivateKeyJwk);
  let lastSortKey = 0;
  return {
    identity, signingKey,
    nextSortKey: () => { lastSortKey = core.advanceSortKey(lastSortKey); return lastSortKey; },
    sign: (payload) => core.signWithKey(signingKey, payload)
  };
}

// Mirrors wigwag.html's appendSignedHistory: builds the entry, commits it
// via the shared two-phase commitSignedEntry, and -- since this is a
// one-shot process, not a long-lived tab -- awaits the signing before
// returning, so the doc that gets saved to disk always carries a real
// signature, never a still-in-flight sig: null.
// Format v2: an issue-level entry drops text/origin/time entirely (field
// becomes the fields-map key, not stored on the entry; time is redundant
// with sortKey) and folds fieldRef into value as {title, href} when the
// field is linked -- see docs/FORMAT_V2.md. (core.formatNow(), called
// here before this pass, was already dead code -- no such function ever
// existed on wigwag-core.js, and the real app.js never set `.time` on an
// issue-level entry either; this was a pre-existing, never-matching
// divergence between this CLI and the real write path.)
async function commitHistoryEntry(ctx, doc, issueId, { field, value, fieldRef }) {
  const colId = field;
  const finalValue = (fieldRef && fieldRef.href) ? { title: value, href: fieldRef.href } : value;
  const entryBase = {
    id: require('crypto').randomUUID(), actor: displayName(ctx.identity),
    value: finalValue, sortKey: ctx.nextSortKey()
  };
  const iss = doc.issues.find(i => i.id === issueId);
  await core.commitSignedEntry(entryBase, {
    signable: core.signableEntryPayload(issueId, entryBase),
    redacted: core.redactedEntryPayload(issueId, entryBase)
  }, {
    sign: ctx.sign,
    insertUnsigned: (entry) => {
      if (!iss.fields[colId]) iss.fields[colId] = { history: [] };
      iss.fields[colId].history.push(entry);
      iss.values = core.deriveIssueValues(iss, doc.fieldDefs);
      iss.fieldRefs = core.deriveIssueFieldRefs(iss, doc.fieldDefs);
      iss.deleted = core.issueIsDeleted(iss);
    },
    patchSignature: (id, sortKey, sig, pubKey) => {
      const h = iss.fields[colId].history.find(x => x.id === id);
      if (h) Object.assign(h, { sig, pubKey });
    },
    currentPubKey: () => ctx.identity.signingPublicKeyJwk
  });
}

// Project-level history was NOT restructured by format v2 -- stays a
// flat, field-tagged array carrying text/email/origin same as before
// (see wigwag-core.js's signableProjectEntryPayload comment); unlike
// commitHistoryEntry above, time/formatNow was never real here either,
// so it's dropped the same way rather than reintroduced.
async function commitProjectHistoryEntry(ctx, doc, { text, field, value, origin }) {
  const entryBase = {
    id: require('crypto').randomUUID(), actor: displayName(ctx.identity), email: ctx.identity.email || '',
    text, field: field || null, value: field ? value : undefined,
    origin: origin || 'authored', sortKey: ctx.nextSortKey()
  };
  await core.commitSignedEntry(entryBase, {
    signable: core.signableProjectEntryPayload(doc.projectId, entryBase),
    redacted: core.redactedProjectEntryPayload(doc.projectId, entryBase)
  }, {
    sign: ctx.sign,
    insertUnsigned: (entry) => { doc.projectHistory.push(entry); },
    patchSignature: (id, sortKey, sig, pubKey) => {
      const h = doc.projectHistory.find(x => x.id === id);
      if (h) Object.assign(h, { sig, pubKey });
    },
    currentPubKey: () => ctx.identity.signingPublicKeyJwk
  });
}

// After any manual field edit, re-apply rule-bound fields and log
// whatever changed as a result -- the same applyLinkedRules +
// logDerivedChanges sequence every write path in wigwag.html follows.
// Passes {} for ctx -- the CLI has no connector/proxy-secret concept at
// all (each invocation reconnects fresh, nothing persists across runs),
// so jira/salesforce/connector refs are never treated as locally live
// here. And since bindings are local-only and the CLI has no local
// binding store, nothing here is ever actually bound: this is a no-op
// kept so the write sequence matches the app's. No origin tag on the resulting
// entry any more either -- bound-field provenance is purely local-only
// state the UI tracks for itself now (see wigwag-core.js's
// LOCAL_DERIVED_ENTRY_IDS_KEY), never part of the exported/signed data,
// and the CLI has no such local store to participate in anyway.
async function applyRulesAndLogDerived(ctx, doc, issueId) {
  const iss = doc.issues.find(i => i.id === issueId);
  const before = iss.values;
  // effectiveFieldDefs with no local bindings: the CLI has no local
  // binding store, and a binding in shared data is never evaluated (it
  // would be someone else's code running here -- see FIELD_BINDING_KEYS).
  const applied = core.applyLinkedRules(iss, core.effectiveFieldDefs(doc.fieldDefs, {}), {});
  if (applied !== iss) Object.assign(iss, applied);
  const entries = core.computeDerivedChangeEntries(iss, before, doc.fieldDefs);
  for (const e of entries) await commitHistoryEntry(ctx, doc, issueId, { field: e.colId, value: e.value, fieldRef: e.fieldRef || null });
}

async function cmdNext(doc) {
  const statusColId = fieldLabelToColId(doc.fieldDefs, 'Status');
  const next = doc.issues.filter(iss => statusColId && resolveOptionLabel(doc.fieldDefs[statusColId], iss.values[statusColId]) === 'Next');
  console.log(`Project ${doc.projectId || '(none yet)'} -- ${next.length} issue(s) with Status "Next"\n`);
  for (const iss of next.slice().sort((a, b) => core.issueCreatedAt(a) - core.issueCreatedAt(b))) {
    console.log(`[${iss.id.slice(0, 8)}]  ${iss.values.title || '(untitled)'}`);
  }
}

async function cmdList(doc) {
  const statusColId = fieldLabelToColId(doc.fieldDefs, 'Status');
  console.log(`Project ${doc.projectId || '(none yet)'} -- ${doc.issues.length} issues\n`);
  for (const iss of doc.issues.slice().sort((a, b) => core.issueCreatedAt(a) - core.issueCreatedAt(b))) {
    const status = statusColId ? resolveOptionLabel(doc.fieldDefs[statusColId], iss.values[statusColId]) : '';
    console.log(`[${iss.id.slice(0, 8)}] (${status})  ${iss.values.title || '(untitled)'}`);
  }
}

// Format v2: an entry no longer carries its own narrative `.text` (see
// docs/FORMAT_V2.md) -- display text is reconstructed here from the
// field's own label + value, same "field set to value" formula the real
// app's Activity feed now uses (src/wigwag-app.js's
// buildIssueHistoryActivityEntries). Comments keep their own `.text`
// unchanged (comments were never narrative-generated).
async function cmdShow(doc, idPrefix) {
  if (!idPrefix) throw new Error('Usage: show <id-prefix>');
  const issue = findIssue(doc, idPrefix);
  console.log(`[${issue.id}]\n`);
  for (const colId in doc.fieldDefs) {
    const def = doc.fieldDefs[colId];
    const raw = issue.values[colId];
    const value = def.type === 'select' ? resolveOptionLabel(def, raw)
      : def.type === 'multiselect' ? (raw || []).map(id => resolveOptionLabel(def, id)).join(', ')
      : raw;
    console.log(`  ${(def.label || colId).padEnd(16)} ${value === undefined || value === null || value === '' ? '—' : value}`);
  }
  const activity = [];
  for (const colId in issue.fields) {
    const def = doc.fieldDefs[colId];
    if (def && def.type === 'commentStream') {
      // A comment's history can hold more than one entry sharing the
      // same id -- editing a comment redacts the old content and
      // appends the new text under that same id, same as the real
      // app's own comment threads. Printing raw entries here would
      // show an edited comment as two unrelated lines, an old
      // '(redacted)' tombstone plus the new text -- reading as "this
      // comment got deleted" when it was actually just edited (a real,
      // live-reported point of confusion). core.latestCommentsById
      // collapses each id down to its current state, same as the
      // real app's Comments tab.
      for (const c of core.latestCommentsById(issue.fields[colId].history || [])) {
        activity.push({ sortKey: c.sortKey, text: c.redacted ? '(redacted)' : `${c.actor}: ${c.text}${c.wasEdited ? ' (edited)' : ''}` });
      }
      continue;
    }
    if (core.isRankFieldId(colId)) continue; // manual reorders are silent
    for (const h of (issue.fields[colId].history || [])) {
      const text = h.redacted ? '(redacted)'
        : colId === core.ISSUE_DELETED_FIELD_ID ? 'Deleted issue'
        : `${(def && def.label) || colId} set to ${def ? core.displayValueForHistory(def, h.value) : h.value}`;
      activity.push({ sortKey: h.sortKey, text });
    }
  }
  activity.sort((a, b) => (a.sortKey || 0) - (b.sortKey || 0));
  if (activity.length) {
    console.log('\nActivity:');
    for (const a of activity) console.log(`  ${new Date(a.sortKey).toISOString()}  ${a.text}`);
  }
}

async function cmdAddIssue(ctx, doc, title) {
  if (!title) throw new Error('Usage: add-issue "<title>"');
  // A checkout that's never been pulled has no fieldDefs at all (see
  // FileProjectStore.load()) -- without this check, an issue created
  // here would silently have no title (deriveIssueValues has no 'title'
  // field def to derive it against), not a loud, obvious failure.
  if (!doc.fieldDefs.title) throw new Error('This project has no fields defined yet -- run "pull" first to adopt a remote project\'s fields.');
  const id = require('crypto').randomUUID();
  // Format v2: no `num` (gone entirely) and no value-less "Created"
  // entry (see docs/FORMAT_V2.md) -- the title-set entry below is this
  // issue's own creation marker, same as the real app's createIssueFromText.
  doc.issues.push({ id, fieldRefs: {}, fieldLoading: {}, values: {}, fields: {} });
  await commitHistoryEntry(ctx, doc, id, { field: 'title', value: title });
  await applyRulesAndLogDerived(ctx, doc, id);
  console.log(`Added issue [${id.slice(0, 8)}]`);
}

async function cmdComment(ctx, doc, idPrefix, text) {
  if (!idPrefix || !text) throw new Error('Usage: comment <id-prefix> "<text>"');
  const issue = findIssue(doc, idPrefix);
  const entryBase = {
    id: require('crypto').randomUUID(), actor: displayName(ctx.identity), text,
    sortKey: ctx.nextSortKey()
  };
  await core.commitSignedEntry(entryBase, {
    signable: core.signableCommentEntryPayload(issue.id, entryBase),
    redacted: core.redactedEntryPayload(issue.id, entryBase)
  }, {
    sign: ctx.sign,
    insertUnsigned: (entry) => {
      if (!issue.fields.comments) issue.fields.comments = { history: [] };
      issue.fields.comments.history.push(entry);
    },
    patchSignature: (id, sortKey, sig, pubKey) => {
      const c = (issue.fields.comments.history || []).find(x => x.id === id && x.sortKey === sortKey);
      if (c) Object.assign(c, { sig, pubKey });
    },
    currentPubKey: () => ctx.identity.signingPublicKeyJwk
  });
  console.log(`Commented on [${issue.id.slice(0, 8)}]`);
}

async function cmdSetField(ctx, doc, idPrefix, fieldLabel, value) {
  if (!idPrefix || !fieldLabel || value === undefined) throw new Error('Usage: set-field <id-prefix> "<field label>" <value>');
  const issue = findIssue(doc, idPrefix);
  const colId = fieldLabelToColId(doc.fieldDefs, fieldLabel);
  if (!colId) throw new Error(`No field labeled "${fieldLabel}". Fields: ` + Object.values(doc.fieldDefs).map(f => f.label).join(', '));
  const def = doc.fieldDefs[colId];

  let storedValue;
  if (def.type === 'select') {
    storedValue = value ? resolveOptionId(def, value) : null;
  } else if (def.type === 'multiselect') {
    const raws = value.split(',').map(s => s.trim()).filter(Boolean);
    storedValue = raws.map(r => resolveOptionId(def, r));
  } else {
    storedValue = value;
  }
  await commitHistoryEntry(ctx, doc, issue.id, { field: colId, value: storedValue });
  await applyRulesAndLogDerived(ctx, doc, issue.id);
  console.log(`Set "${fieldLabel}" on [${issue.id.slice(0, 8)}] to "${value}"`);
}

function resolveToken(ctx, tokenFlag) {
  return tokenFlag || ctx.identity.githubToken || '';
}

// Fails loudly before ever attempting a write, rather than letting a bad
// token surface as a confusing PUT failure deep inside pushGithubFile.
async function ensureWriteAccess(repo, token) {
  const [owner, name] = repo.split('/');
  const result = await core.probeGithubRepoAccess(owner, name, token, fetch);
  if (result.status === 'write') return;
  if (result.status === 'read') throw new Error(`This token can read ${repo} but not write to it.`);
  if (result.reason === 'expired') throw new Error(`GitHub token is missing or expired for ${repo}.`);
  if (result.reason === 'not-a-member') throw new Error(`No access to ${repo} with this token (or it doesn't exist).`);
  throw new Error(`Could not verify access to ${repo} (network or GitHub API issue).`);
}

async function cmdPull(ctx, doc, tokenFlag) {
  if (!doc.githubRepo) throw new Error('No githubRepo configured -- edit .wigwag-config.json first (e.g. { "githubRepo": "owner/repo" }).');
  const token = resolveToken(ctx, tokenFlag);
  const result = await core.pullGithubFile({ fetchImpl: fetch, repo: doc.githubRepo, path: doc.githubRepoPath, branch: doc.githubRepoBranch, token });
  if (result.status === 'not-found') { console.log('No remote file yet at ' + doc.githubRepo + ' -- run push to create it.'); return; }
  if (result.status !== 'ok') throw new Error('Pull failed: ' + (result.message || result.status));
  mergeRemoteIntoDoc(doc, core.parseJsonl(result.text, doc.fieldDefs));
  console.log('Pulled and merged from ' + doc.githubRepo);
}

function mergeRemoteIntoDoc(doc, parsed) {
  const { mergedIssues } = core.computeIssueMerge(doc.issues, parsed.issues, doc.fieldDefs);
  doc.issues = mergedIssues;
  const fieldsMerge = core.computeFieldDefsMerge(doc.projectHistory, parsed.fields, parsed.projectHistory);
  if (fieldsMerge) { doc.fieldDefs = fieldsMerge.mergedFieldDefs; doc.projectHistory = fieldsMerge.mergedProjectHistory; }
  // Notes are derived from project history; the fields line only carries
  // a copy. Without this a fresh checkout pushed that copy back empty.
  const notes = core.deriveProjectNotes(doc.projectHistory);
  if (notes != null) doc.projectNotes = notes;
  else if (parsed.projectNotes && !doc.projectNotes) doc.projectNotes = parsed.projectNotes;
  if (parsed.projectComments && parsed.projectComments.length && !(doc.projectComments && doc.projectComments.length)) doc.projectComments = parsed.projectComments;
  if (parsed.projectId) doc.projectId = doc.projectId || parsed.projectId;
  if (parsed.projectName) doc.projectName = doc.projectName || parsed.projectName;
}

async function cmdPush(ctx, doc, tokenFlag) {
  if (!doc.githubRepo) throw new Error('No githubRepo configured -- edit .wigwag-config.json first (e.g. { "githubRepo": "owner/repo" }).');
  const token = resolveToken(ctx, tokenFlag);
  await ensureWriteAccess(doc.githubRepo, token);
  const pullOpts = { fetchImpl: fetch, repo: doc.githubRepo, path: doc.githubRepoPath, branch: doc.githubRepoBranch, token };
  let pre = await core.pullGithubFile(pullOpts);
  if (pre.status !== 'ok' && pre.status !== 'not-found') throw new Error('Push failed (could not determine remote state): ' + (pre.message || pre.status));
  for (let attempt = 0; attempt <= 3; attempt++) {
    const sha = pre.status === 'ok' ? pre.sha : undefined;
    // The same signed export envelope wigwag.html's own push writes
    // (tracker #133, 0b22b69e) -- without it a pull has no exported_by
    // to show and Merge History falls back to a generic label.
    const recordsBody = core.buildSourceText('full', doc);
    const envelope = await core.buildExportEnvelope({
      exportedBy: ctx.identity.email || '', exportedAt: new Date().toISOString(),
      project: doc.projectName || undefined, tracker: 'Issues', recordsBody,
      publicKeyJwk: ctx.identity.signingPublicKeyJwk, privateKeyJwk: ctx.identity.signingPrivateKeyJwk
    });
    const text = JSON.stringify(envelope) + '\n' + recordsBody;
    const result = await core.pushGithubFile({
      ...pullOpts, text, sha,
      commitMessage: core.buildGithubCommitMessage(doc.issues.length),
      authorName: displayName(ctx.identity), authorEmail: ctx.identity.email || 'unknown@example.invalid'
    });
    if (result.status === 'ok') { console.log('Pushed to ' + doc.githubRepo); return; }
    if (result.status !== 'conflict') throw new Error('Push failed: ' + (result.message || result.status));
    if (attempt === 3) throw new Error('Push failed after 3 conflict retries -- remote is changing faster than this can catch up.');
    // Someone else pushed between our last read and this PUT (the sha we
    // just tried is now stale) -- pull the now-current remote, merge it
    // in (same as wigwag.html's pushToGithub -> connectGithubRepo retry
    // path), and retry with ITS sha, not the one that just failed.
    pre = await core.pullGithubFile(pullOpts);
    if (pre.status !== 'ok' && pre.status !== 'not-found') throw new Error('Push retry failed (could not determine remote state): ' + (pre.message || pre.status));
    if (pre.status === 'ok') mergeRemoteIntoDoc(doc, core.parseJsonl(pre.text, doc.fieldDefs));
  }
}

async function cmdSync(ctx, doc, tokenFlag) {
  await cmdPull(ctx, doc, tokenFlag).catch(e => { if (!/No remote file yet/.test(e.message)) throw e; console.log(e.message); });
  await cmdPush(ctx, doc, tokenFlag);
}

async function main(rawArgs = process.argv.slice(2)) {
  let dir = process.cwd(), identityPath = path.join(__dirname, 'wigwag_tracker'), token;
  const args = [];
  for (let i = 0; i < rawArgs.length; i++) {
    if (rawArgs[i] === '--dir') { dir = rawArgs[++i]; continue; }
    if (rawArgs[i] === '--identity') { identityPath = rawArgs[++i]; continue; }
    if (rawArgs[i] === '--token') { token = rawArgs[++i]; continue; }
    args.push(rawArgs[i]);
  }
  const [cmd, ...rest] = args;
  const usage = () => {
    console.log('Usage: node wigwag-cli.js [--dir <path>] [--identity <path>] [--token <ghp_...>] <command> [args]');
    console.log('  list');
    console.log('  next');
    console.log('  show <id-prefix>');
    console.log('  add-issue "<title>"');
    console.log('  comment <id-prefix> "<text>"');
    console.log('  set-field <id-prefix> "<field label>" <value>');
    console.log('  pull | push | sync');
  };
  const readOnly = { list: true, next: true, show: true };
  if (!cmd || !['list', 'next', 'show', 'add-issue', 'comment', 'set-field', 'pull', 'push', 'sync'].includes(cmd)) {
    usage();
    process.exitCode = cmd ? 1 : 0;
    return;
  }

  const store = new FileProjectStore(dir);
  const doc = store.load();
  const ctx = await makeContext(identityPath);

  // Unlike wigwag.html, this CLI has no background poll -- a one-shot
  // process has no "next time" to catch up on a remote that moved since
  // the last pull. pull/push/sync already pull fresh state as an inherent
  // part of what they do (push conflict-checks its own sha; sync calls
  // pull explicitly); every other command would otherwise silently read
  // or write against however stale the local checkout happens to be, with
  // no indication anything was out of date. Best-effort: a failed pre-pull
  // warns rather than aborting the command outright, matching pull's own
  // "no remote file yet" tolerance -- an offline/degraded network
  // shouldn't make `list` unusable, it should just say so.
  const NEEDS_PRE_PULL = { list: true, next: true, show: true, 'add-issue': true, comment: true, 'set-field': true };
  if (doc.githubRepo && NEEDS_PRE_PULL[cmd]) {
    try {
      await cmdPull(ctx, doc, token);
    } catch (e) {
      console.error('Warning: could not pull remote changes before continuing (' + e.message + ') -- proceeding with local state, which may be stale.');
    }
  }

  if (readOnly[cmd]) {
    if (cmd === 'list') await cmdList(doc);
    else if (cmd === 'next') await cmdNext(doc);
    else await cmdShow(doc, rest[0]);
    return;
  }

  // add-issue/comment/set-field used to only ever land in the LOCAL
  // checkout -- store.save(doc) persisted the edit to disk, but nothing
  // pushed it to the actual shared repo unless a separate push/sync was
  // run afterward, a trivially easy step to forget (confirmed live: it
  // was). wigwag.html itself auto-pushes every edit (debounced) -- this
  // CLI should behave the same way whenever a remote is configured,
  // rather than silently leaving writes unpublished by default. The local
  // save always happens first (never lose the edit even if the push
  // fails), then the push itself is NOT swallowed on failure -- unlike
  // the best-effort pre-pull above, a write that was supposed to reach
  // the shared tracker and didn't must surface loudly, not silently.
  const WRITE_THEN_PUBLISH = { 'add-issue': true, comment: true, 'set-field': true };
  store.acquireLock();
  try {
    if (cmd === 'add-issue') await cmdAddIssue(ctx, doc, rest.join(' '));
    else if (cmd === 'comment') await cmdComment(ctx, doc, rest[0], rest.slice(1).join(' '));
    else if (cmd === 'set-field') await cmdSetField(ctx, doc, rest[0], rest[1], rest.slice(2).join(' '));
    else if (cmd === 'pull') await cmdPull(ctx, doc, token);
    else if (cmd === 'push') await cmdPush(ctx, doc, token);
    else if (cmd === 'sync') await cmdSync(ctx, doc, token);
    store.save(doc);
    if (doc.githubRepo && WRITE_THEN_PUBLISH[cmd]) {
      await cmdPush(ctx, doc, token);
      store.save(doc); // cmdPush may itself pull+merge on a conflict retry -- persist that too
    }
  } finally {
    store.releaseLock();
  }
}

if (require.main === module) {
  main().catch(err => { console.error(err.message || err); process.exitCode = 1; });
}

module.exports = { cmdList, cmdNext, cmdShow, cmdAddIssue, cmdComment, cmdSetField, cmdPull, cmdPush, cmdSync, mergeRemoteIntoDoc, makeContext, findIssue, fieldLabelToColId, main };
