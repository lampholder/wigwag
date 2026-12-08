// Phase 1 of the wigwag-core extraction (see
// /home/dev/.claude/plans/vast-cuddling-pnueli.md) -- this used to be ~960
// lines of module-level pure functions/constants defined right here.
// They now live in wigwag-core.js, baked into window.WigwagCore by a
// plain <script> earlier in this file's own <head> (see the
// window.__wigwagOwnSource capture script right above it) -- so a CLI
// can require() the exact same file and get identical behavior, not a
// hand-synced copy. Every call site below is unchanged (still bare
// names like deriveIssueValues(...), not window.WigwagCore.xxx(...))
// because this destructure is the only thing that needed to change.
const {
  xlsxCrc32, xlsxDeflateRaw, xlsxU16, xlsxU32, XLSX_DOS_TIME, XLSX_DOS_DATE, xlsxBuildZip, xlsxInflateRaw, parseZipEntries, xlsxEscape, xlsxColLetter, xlsxDateSerial, XLSX_PALETTE_HEX, xlsxFieldHref, xlsxBuildStyles, xlsxStylesXml, buildXlsxWorkbook, blankProjectFieldDefs, WIDTHS, defaultFieldDefs, defaultColumnOrder, canonicalColumnOrder, reconcileColumnOrder, TITLE_COL_ID, COMMENTS_COL_ID, SENTINEL_COLUMN_IDS, realColumnOrder, FORMAT_VERSION, STORAGE_KEY, SECRETS_KEY, PROJECTS_KEY, SESSION_PROJECT_KEY, IDENTITIES_KEY, AI_CLIENTS_KEY, COLUMN_WIDTHS_KEY, WRAP_KEY, NO_TRUNCATE_KEY, COLUMN_ORDER_KEY, COLUMN_FILTERS_KEY, HIDDEN_FIELDS_KEY, LOCAL_FIELD_BINDINGS_KEY, LOCAL_DERIVED_ENTRY_IDS_KEY, UNSET_FILTER_VALUE, issueValueMatchesFilter, computeColumnFilterExcludedIds, columnFilterIsActive, dateFilterPresetRanges, parseFilterQuery, issueMatchesFieldTokens, computeFilterSuggestions, commitFilterSuggestion, isPastedTextASingleUrl, wrapSelectionWithMarkdownLink, COMMENT_READS_KEY, ISSUE_SUBSCRIPTIONS_KEY, SORT_KEY, SNAPSHOT_INGESTED_KEY, MENTION_NOTIFICATIONS_KEY, NOTIFIED_MENTIONS_KEY, NOTIFIED_MENTIONS_CAP, textMentionsEmail, truncate, splitHighlightSegments, matchingIssuesByIdPrefix, splitEmbeddedWigwagLinks, relativeAge, fieldRefSearchText, JIRA_KEY_RE, SF_ID_PREFIXES, salesforceObjectTypeFromId, IDENTITY_PROXY_FIELDS, identityProxyFieldsFrom, refInfo, col, statusCategoryColorName, guessStatusFieldId, pickGithubFields, pickJiraFields, pickSalesforceFields, escapeHtml, renderMarkdownInline, renderMarkdown, taskListProgress, toggleTaskLine, commentGroupKey, latestCommentsById, deriveIssueValues, deriveIssueFieldRefs, ISSUE_DELETED_FIELD_ID, issueIsDeleted, RANK_FIELD_ID, isRankFieldId, issueRank, newIssueRankKey, rankKeyBetween, compareByRank, hydrateIssue, deriveFieldDefs, effectiveFieldDefs, deriveProjectName, PROJECT_NAME_FIELD_ID, deriveProjectNotes, PROJECT_NOTES_FIELD_ID, deriveProjectCode, PROJECT_CODE_FIELD_ID, isValidProjectCode, backfillProjectHistory, hydrateProject, ensureCommentsFieldDef, ensureTimestampFieldDefs, issueActivitySortKeys, base64FromBytes, bytesFromBase64, base64FromText, textFromBase64, principalKind, SIGN_ALG, JOSE_ALG_ES256, signEntryPayload, verifyEntryPayload, signableEntryPayload, signableProjectEntryPayload, redactedEntryPayload, redactedProjectEntryPayload, signableCommentEntryPayload, signableProjectCommentEntryPayload, RULE_NO_OPERAND_OPS, S, ruleCondition, ruleRowCriteria, ruleRowCondition, optionLabelForThen, ruleThenLiteral, compileRuleRows, COLORS, PALETTE_ORDER
,
  buildSource, normalizeRef, sourceRefHasFullData, evalRule, ruleNeedsSourceData, isEmptyBoundValue, computeBoundValue, isRefLocallyLive, fieldLocalBindState, liveBindState, applyComputedToField, applyLinkedRules, applyLiveLinkedRules, computeBoundFieldRef, settleLinkedRules, sortValue, computeSortSnapshot, builtinKindConfigured, builtinKindReachable, resolveRefSystem, parseGithubUrl, parseGitlabUrl, gitlabWebUrl, gitlabShortRef, pickGitlabFields, parseGithubShortId, githubTokenCreationUrl, GITHUB_TOKEN_LIST_URL, parseGithubTokenExpiryHeader, parseGithubNextLink, parseJiraKey, parseSalesforceId, hostFromUrl, buildWigwagUri, parseWigwagUri, buildProjectTree, flattenProjectTree, parseFlexibleDate, dateForFieldStorage, formatRelativeDate, formatDateDisplay,
  CSV_ID_COLUMN_HEADER, parseCsvText, looksLikeCsvText, nextPaletteColor, buildCsvImportPlan,
  CONNECTED_SOURCES_KEY, CONNECTED_SOURCE_RESERVED_KEYS, slugifyConnectorKey, newFieldId, newOptionId, pickConnectorFields, connectorLinkText, compileConnectorMacro,
  importSigningKey, signWithKey, verifyPayload, advanceSortKey, commitSignedEntry,
  squashHistory, redactEntry, redactProjectEntry, displayValueForHistory, buildSourceText, humanFileSize, isImageFilename, parseJsonl, entryKey, unionByKey, mergeIssuePair, computeIssueMerge, mergeHasRealChanges, computeFieldDefsMerge, computeDerivedChangeEntries, buildGithubContentsUrl, buildGithubContentsHeaders, buildGithubCommitMessage, pullGithubFile, pushGithubFile, probeGithubRepoAccess, issueCreatedAt, computeHeaderMeshTriangles, computeHeaderCompression, cellPaddingForWidth, computeAffordanceFade,
  diff3Merge, formatDateLabel, provenanceMarkerSuffix, conflictMarkerLines, hasUnresolvedMergeMarkers, computeMergeProseEntries, MERGE_LOG_TYPE, MERGE_LOG_VERSION, mergeLogStorageKey, buildMergeRecord, buildMergeIssueSummary, latestEntryIdsByField,
  patchMergeSummaryResultEntryId, fieldStillSafeToRevert, computeMergeRollbackEntries, buildMergePreviewViewModel, buildMergeFieldTimeline, mergeRecordNeedsAttention, buildMergeFieldDiffLines, mergeSettledValueView, buildMergeIssueTimeline, resolveFieldValueView,
  WIGWAG_EXPORT_TYPE, WIGWAG_EXPORT_VERSION, canonicalRecordsText, computeContentSha256Hex, fingerprintPublicKey, buildExportEnvelope, parseExportEnvelope, verifyExportEnvelope, EXPORT_TRUST_KEY, lookupSenderTrust, classifySenderTrust, rememberSenderTrust, classifyExportProvenance
} = window.WigwagCore;

// Converts a VAPID public key (base64url, no padding -- the format the
// web-push library on the relay side emits) into the raw bytes
// PushManager.subscribe's applicationServerKey option requires. Kept local
// to this script rather than promoted into WigwagCore -- push-relay.js
// (Node) never needs to decode this itself; it only ever hands the
// base64url string straight to/from the web-push library.
function base64UrlToBytes(base64Url) {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - base64Url.length % 4) % 4);
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

// --- Room Scoped Widget Mode: storage substrate selection ---
// See docs/FORMAT.md and tracker f6b39bf0/#153. Real browser localStorage
// is synchronous; a Matrix Widget API / postMessage RPC to a parent frame
// is inherently asynchronous -- so instead of rewriting every call site
// to be async, this shadows the bare `localStorage` identifier (used
// unchanged at every existing call site below) with an in-memory,
// Storage-shaped shim for the three content keys (docKey(projectId),
// PROJECTS_KEY, IDENTITIES_KEY) when a parent frame confirms it will
// service them. Everything else (UI prefs, SECRETS_KEY, etc.) passes
// through to the real localStorage untouched, in both modes.
let localStorage = window.localStorage;
let ROOM_MODE_CAPABILITIES = null;
// Per-device record of layout proposals already accepted/dismissed/applied, by
// storagePrefKey(projectId) -- see markLayoutProposalHandled. Real storage, not room content.
const LAYOUT_PROPOSALS_HANDLED_KEY = 'wigwag_layout_proposals_handled_v1';
// Set from the handshake ack (wigwag-matrix-host.html's own roomId,
// added alongside this) -- lets storagePrefKey() below room-scope the
// cosmetic/metadata prefs that are otherwise keyed by projectId alone in
// real localStorage (see storagePrefKey's own comment). null in Local
// Mode, where projectId alone has always been the right, sufficient key.
let ROOM_MODE_ROOM_ID = null;
function isRoomModeContentKey(key) {
  // IDENTITIES_KEY is deliberately EXCLUDED -- a signing keypair is a
  // device credential, not room content (the same category as any real
  // Matrix client's own E2EE device keys, which every client legitimately
  // keeps locally). It stays in real localStorage so this device signs
  // consistently across reloads/reconnects, instead of minting a brand
  // new identity every page load. See the plan doc's explicit scope call
  // on this. PROJECTS_KEY and docKey(...) are the actual room content.
  return key === PROJECTS_KEY || (typeof key === 'string' && key.indexOf(STORAGE_KEY + ':') === 0);
}
function createRoomModeStorageShim() {
  const mem = new Map();
  const real = window.localStorage;
  return {
    _mem: mem,
    getItem(key) { return isRoomModeContentKey(key) ? (mem.has(key) ? mem.get(key) : null) : real.getItem(key); },
    setItem(key, value) {
      if (!isRoomModeContentKey(key)) { real.setItem(key, value); return; }
      // The project list is the host's (tracker 37e70ad4): read-only here,
      // changes go out as wigwag:project-added/-removed instead -- see
      // announceRoomProjectChanges.
      if (key === PROJECTS_KEY) return;
      mem.set(key, value);
      window.parent.postMessage({ type: 'wigwag:local-write', key, newValue: value }, '*');
    },
    removeItem(key) {
      if (!isRoomModeContentKey(key)) { real.removeItem(key); return; }
      mem.delete(key);
      window.parent.postMessage({ type: 'wigwag:local-write', key, newValue: null }, '*');
    },
    // Applies a remote-originated change (from the parent frame) and
    // dispatches a real StorageEvent shaped exactly like the native
    // cross-tab one -- _onStorageEvent (below) needs zero changes to
    // handle this, since it already only reads e.key/e.newValue/
    // e.storageArea and already requires e.storageArea === localStorage,
    // which is true here since this shim IS what `localStorage`
    // resolves to once activateRoomMode() below has run.
    _applyRemote(key, newValue) {
      if (newValue === null || newValue === undefined) mem.delete(key); else mem.set(key, newValue);
      const evt = new Event('storage');
      evt.key = key; evt.newValue = newValue; evt.storageArea = this; evt.url = location.href;
      window.dispatchEvent(evt);
    }
  };
}

// Tracker #187, Phase 1 (groundwork): IndexedDB wrapper for the project
// doc + merge log -- the two localStorage keys that actually grow
// unbounded (every signed edit ever made, kept forever). Firefox caps
// localStorage itself at 5MB by default (dom.storage.default_quota,
// separate from the much larger disk-scaled Storage API quota
// navigator.storage.estimate() reports) -- a real user hit exactly this,
// and persist() silently failed (console.warn only, no user-visible
// sign). IndexedDB has no such separate small quota.
//
// Deliberately NOT in wigwag-core.js: that module is require()'d
// directly by wigwag-cli.js/wigwag-core.test.js in plain Node with no
// DOM, and must never gain an indexedDB dependency. This is the one
// piece of wigwag.html's own app logic that isn't portable to the CLI,
// by design -- the CLI operates on a local directory's tracker.jsonl via
// wigwag-file-store.js, a completely different (filesystem) backend.
//
// Three object stores, out-of-line keys (store.put(value, key)) so the
// stored value is byte-for-byte the same shape persist()/loadPersisted()
// already produce/consume -- no projectId field to inject or strip on
// every read/write:
//   - projectDocs: key = projectId, value = the doc object
//     ({fieldDefs, issues, projectHistory, githubRepo*, projectNotes,
//     projectComments}) exactly as persist() already builds it.
//   - mergeLogs: key = mergeLogStorageKey(storagePrefKey(projectId))
//     (keeps the existing Room-Mode-aware composite-key convention),
//     value = the same capped-200-entry array.
//   - meta: bookkeeping only (migration-in state, see Phase 2).
// IndexedDB's own version number IS the schema version -- no second ad
// hoc version field bolted on top.
const WIGWAG_IDB_NAME = 'wigwag-docstore';
const WIGWAG_IDB_VERSION = 1;
let _wigwagDbPromise = null;
function openWigwagDb() {
  if (_wigwagDbPromise) return _wigwagDbPromise;
  _wigwagDbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(WIGWAG_IDB_NAME, WIGWAG_IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('projectDocs')) db.createObjectStore('projectDocs');
      if (!db.objectStoreNames.contains('mergeLogs')) db.createObjectStore('mergeLogs');
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    req.onsuccess = () => {
      const db = req.result;
      // Insurance for a future schema bump from another tab -- without
      // this, a version-upgrade in one tab leaves this tab holding a
      // stale connection that silently blocks the upgrade elsewhere.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  return _wigwagDbPromise;
}
function idbGet(storeName, key) {
  return openWigwagDb().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result === undefined ? null : req.result);
    req.onerror = () => reject(req.error);
  }));
}
function idbPut(storeName, key, value) {
  return openWigwagDb().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  }));
}
function idbDelete(storeName, key) {
  return openWigwagDb().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  }));
}
function idbGetDoc(projectId) { return idbGet('projectDocs', projectId); }
function idbPutDoc(projectId, doc) { return idbPut('projectDocs', projectId, doc); }
function idbDeleteDoc(projectId) { return idbDelete('projectDocs', projectId); }
function idbGetMergeLog(prefKey) { return idbGet('mergeLogs', prefKey).then(v => v || []); }
function idbPutMergeLog(prefKey, log) { return idbPut('mergeLogs', prefKey, log); }
function idbGetMeta(key) { return idbGet('meta', key); }
function idbPutMeta(key, value) { return idbPut('meta', key, value); }

// Tracker #187, Phase 3: the one indirection every docKey/
// mergeLogStorageKey call site goes through, uniformly async regardless
// of branch. Room Scoped Widget Mode's branch is exactly today's
// existing code (that mode already shadows the bare localStorage
// identifier with its own in-memory shim for precisely these two kinds
// of keys -- see createRoomModeStorageShim/isRoomModeContentKey above),
// just wrapped in a resolved Promise so every caller can uniformly
// await regardless of which branch actually runs. Local Mode's branch
// is the new IndexedDB path.
function buildProjectSummaryFromDoc(doc) {
  const fieldDefs = (doc && doc.fieldDefs) || {};
  const issues = (doc && doc.issues) || [];
  // wigwagRefStatusFor's own cross-project case (the linked issue isn't
  // in the currently-active project) only ever has this summary to read
  // from -- carry a guessed status (see guessStatusFieldId) per issue
  // alongside title/refTexts, same lazy-load-once cost as those two.
  const statusFieldId = guessStatusFieldId(fieldDefs);
  const statusDef = statusFieldId ? fieldDefs[statusFieldId] : null;
  return {
    issueCount: issues.filter(iss => !issueIsDeleted(iss)).length,
    githubRepo: (doc && doc.githubRepo) || '',
    githubRepoPath: (doc && doc.githubRepoPath) || 'tracker.jsonl',
    githubRepoBranch: (doc && doc.githubRepoBranch) || '',
    // resolveIssuePillLabel's own cross-project case reads this to show
    // "<code>-<issue-suffix>" for a project that's set one, the same
    // way it already does for the active project via s.projectCode.
    projectCode: deriveProjectCode((doc && doc.projectHistory) || []),
    issues: issues.map(iss => {
      let values = {};
      try { values = deriveIssueValues(iss, fieldDefs); } catch (e) { /* malformed issue -- blank title/status, not a crash */ }
      const title = values.title || '';
      // refTexts carries each linked field's search text (e.g. a Jira key
      // like "CSI-123") so universal search can match on it, same as the
      // in-table filter bar already does via fieldRefSearchText.
      const refTexts = Object.values(deriveIssueFieldRefs(iss, fieldDefs)).flatMap(r => Array.isArray(r) ? r : [r]).map(fieldRefSearchText).filter(Boolean).map(t => t.toLowerCase());
      let status = null;
      const raw = statusFieldId ? values[statusFieldId] : null;
      if (raw) {
        const opt = statusDef.type === 'select' ? (statusDef.options || []).find(o => o.id === raw) : null;
        status = { label: opt ? opt.label : String(raw), colorName: opt ? (opt.color || 'gray') : 'gray' };
      }
      // deleted rides along (not used by this summary's own existing
      // consumers, which deliberately still resolve a cross-project link
      // to a deleted issue's title rather than "(issue not found)") --
      // added specifically so buildGlobalSearchIndex() can exclude
      // deleted issues from universal search without changing that.
      return { id: iss.id, title: String(title), refTexts, status, deleted: issueIsDeleted(iss) };
    })
  };
}
const docStore = {
  async getDoc(projectId) {
    if (ROOM_MODE_CAPABILITIES) {
      const raw = localStorage.getItem(STORAGE_KEY + ':' + projectId);
      return raw ? JSON.parse(raw) : null;
    }
    return idbGetDoc(projectId);
  },
  async putDoc(projectId, doc) {
    if (ROOM_MODE_CAPABILITIES) { localStorage.setItem(STORAGE_KEY + ':' + projectId, JSON.stringify(doc)); return; }
    return idbPutDoc(projectId, doc);
  },
  async deleteDoc(projectId) {
    if (ROOM_MODE_CAPABILITIES) { localStorage.removeItem(STORAGE_KEY + ':' + projectId); return; }
    return idbDeleteDoc(projectId);
  },
  async getMergeLog(prefKey) {
    if (ROOM_MODE_CAPABILITIES) {
      try { return JSON.parse(localStorage.getItem(mergeLogStorageKey(prefKey)) || '[]'); } catch (e) { return []; }
    }
    return idbGetMergeLog(mergeLogStorageKey(prefKey));
  },
  async putMergeLog(prefKey, log) {
    if (ROOM_MODE_CAPABILITIES) { localStorage.setItem(mergeLogStorageKey(prefKey), JSON.stringify(log)); return; }
    return idbPutMergeLog(mergeLogStorageKey(prefKey), log);
  }
};

// AI Access (design handoff ai_access.zip): resolves which identity OWNS
// a given project by reading the raw localStorage index directly --
// deliberately NOT this.state, since a background tool call may target a
// project that isn't the active one in (or even open in any) window.
// Falls back to the active identity, then to the only identity, for a
// project that's never been explicitly attributed to one (the common
// single-identity setup, where projects just have no identityId at all).
function resolveProjectOwner(projectId, activeIdentityId) {
  let projects = [];
  try {
    const saved = JSON.parse(localStorage.getItem(PROJECTS_KEY) || 'null');
    if (saved && Array.isArray(saved.milestones)) projects = saved.milestones;
  } catch (e) { /* ignore */ }
  const project = projects.find(p => p.id === projectId);
  if (!project) return null;
  let identities = [];
  try {
    const saved = JSON.parse(localStorage.getItem(IDENTITIES_KEY) || 'null');
    if (saved && Array.isArray(saved.identities)) identities = saved.identities;
  } catch (e) { /* ignore */ }
  const identity = identities.find(i => i.id === project.identityId) || identities.find(i => i.id === activeIdentityId) || identities[0];
  return identity ? { project, identity } : null;
}
// Live-reported (Tom): identity.label is a context tag (the employer/
// project bucket an identity is namespaced under -- its own settings
// help text says so explicitly), not a person's name, so deriving the
// assistant's display name from it was wrong ("Element's Assistant" for
// an identity labeled "Element"). Prefers the identity's own (optional)
// name field when set; falls back to the old label-based name otherwise,
// so an identity that's never set one keeps working exactly as before.
function aiAssistantLabel(identity) {
  const name = (identity.name || '').trim();
  if (name) return name + "'s Assistant";
  return (identity.label || 'Personal') + "'s Assistant";
}

// ---------------------------------------------------------------------
// wigwag-mcp-spec.md: AI Clients + Grants. Plain module-level functions
// (not class methods -- none of this needs `this`), matching
// aiAssistantLabel's own convention immediately above, so the core
// authorization logic stays a pure, directly-testable function the same
// way the rest of this codebase keeps its own pure logic out of stateful
// methods wherever it reasonably can.
// ---------------------------------------------------------------------

// Spec section 10 "Grant durations."
const AI_GRANT_DEFAULT_MS = 4 * 60 * 60 * 1000;
const AI_GRANT_MAX_MS = 7 * 24 * 60 * 60 * 1000;

// Spec section 5's scope table, in display order. v2 (ai_access_improvements.zip):
// reworked from 3 scopes to 4 -- the old 'edit'/'status' split is merged
// into one 'edit' scope ("Create & edit issues" now explicitly includes
// changing status and labels), and 'delete'/'schema' are new, each
// gating a new tool (delete_issue, edit_schema).
const AI_SCOPE_DEFS = [
  { id: 'comment', label: 'Comment on issues' },
  { id: 'edit', label: 'Create & edit issues', hint: 'Includes changing status and labels' },
  { id: 'delete', label: 'Delete issues' },
  { id: 'schema', label: 'Edit project schema' }
];

// Spec section 9: which scope (beyond the always-included `read`) each
// tool needs. Every tool's required scope is now fixed (v2 dropped
// edit_field's old type-dependent status-vs-edit split, folding it into
// one 'edit' scope uniformly).
const AI_TOOL_SCOPES = { add_comment: 'comment', create_issue: 'edit', edit_field: 'edit', delete_issue: 'delete', edit_schema: 'schema' };

// edit_schema's add_field operation -- matches the human "Add field" UI's
// own type dropdown (src/wigwag-template.html, add-field-type select)
// minus commentStream (a second comment stream is an edge case not
// worth exposing via AI in v1).
const AI_SCHEMA_FIELD_TYPES = ['text', 'issue', 'date', 'select', 'multiselect'];

function mcpGenClientId() {
  return 'cl_' + (crypto.randomUUID ? crypto.randomUUID() : (Date.now() + '-' + Math.random()));
}

function mcpActiveGrant(grants, clientId, projectId) {
  return (grants || []).find(g => g.clientId === clientId && g.projectId === projectId) || null;
}

function mcpGrantIsLive(grant, nowMs) {
  return !!grant && !grant.revokedAt && grant.expiresAt > nowMs;
}

// The full ordered check from spec section 10, as one pure function:
// client_revoked -> not_in_scope -> grant_expired -> scope_insufficient.
// `requiredScope` is null for a read-only tool (section 5: read is
// implicit in any grant) or already resolved by the caller for
// edit_field's own field-type-dependent split.
function mcpAuthorize(clients, grants, clientId, projectId, requiredScope, nowMs) {
  const client = (clients || []).find(c => c.id === clientId);
  if (!client || client.revoked) return { ok: false, reason: 'client_revoked' };
  const grant = mcpActiveGrant(grants, clientId, projectId);
  if (!grant) return { ok: false, reason: 'not_in_scope' };
  if (grant.revokedAt || grant.expiresAt <= nowMs) return { ok: false, reason: 'grant_expired' };
  if (requiredScope && !grant.scopes[requiredScope]) return { ok: false, reason: 'scope_insufficient' };
  return { ok: true, scopes: grant.scopes };
}

// Spec section 9.1 output conventions -- select/multiselect values are
// {id,label}, never a bare option id. Returns null for an unset select
// value (not an empty-shaped object) and [] for an unset multiselect,
// matching how every other MCP output field represents "nothing here."
// A stored value matching no option (orphaned -- the option was
// deleted/renamed after the value was written, or predates
// aiResolveWriteValue's own write-side validation) must never be
// disguised as real by copying it into both id and label. Reported
// live: that copy made a genuinely invalid MCP-written value LOOK
// valid to anything reading through MCP, masking the write-side bug
// this flagged in the first place.
function mcpSelectRef(value, def) {
  if (!def || def.type !== 'select') return value;
  if (!value) return null;
  const opt = (def.options || []).find(o => o.id === value);
  return opt ? { id: opt.id, label: opt.label } : { id: value, label: null, unknown_option: true };
}
function mcpMultiSelectRefs(value, def) {
  if (!def || def.type !== 'multiselect') return value;
  const arr = Array.isArray(value) ? value : [];
  return arr.map(v => {
    const opt = (def.options || []).find(o => o.id === v);
    return opt ? { id: opt.id, label: opt.label } : { id: v, label: null, unknown_option: true };
  });
}
// Spec section 9.1: a title with a link is {text,href}; without one,
// {text,href:null} -- never just a bare string, so a model can't lose
// the Jira/GitHub link silently the way the old design's plain-string
// titles did (spec section 2's own "Jira links on titles are dropped").
// `rawValue` (issue.values[colId]) is already the plain, unwrapped
// display string by the time it gets here (deriveIssueValues' own job,
// see its comment) -- the real href, if any, lives separately in
// issue.fieldRefs[colId], passed in as `ref`.
function mcpTitleRef(rawValue, ref) {
  return { text: rawValue || '', href: (ref && ref.href) || null };
}
function mcpIsoTimestamp(ms) {
  if (!ms && ms !== 0) return null;
  try { return new Date(ms).toISOString(); } catch (e) { return null; }
}
// A thrown Error carrying a stable `reason` string (spec section 8.2's
// table) alongside `message` -- which, for every reason whose sentence
// template substitutes something in (not_in_scope/grant_expired/
// scope_insufficient/not_found/invalid_arguments), is the raw DETAIL
// (a project name, a scope id, a short noun phrase), not a pre-built
// sentence: the sidecar is the one place that actually renders the final
// human sentence (wigwag_mcp_proto::ErrorReason::message(detail)), so
// every layer in between passes the detail through unformatted rather
// than each reimplementing (and risking drifting from) the same English.
function mcpError(reason, message) {
  return Object.assign(new Error(message || reason), { reason });
}
// Spec section 9.4: a single value or array of allowed values, matched
// against an option's label OR id for select/multiselect (a multiselect
// field matches if ANY of its selected options matches), by exact value
// otherwise. An unknown field name in `filters` is ignored rather than
// erroring -- lenient on purpose, since filters is explicitly optional
// and a model guessing at a field name shouldn't hard-fail the whole call.
function mcpValueMatchesFilterTerm(rawValue, term, def) {
  if (def && def.type === 'select') {
    const opt = (def.options || []).find(o => o.id === rawValue);
    return rawValue === term || (opt && opt.label === term);
  }
  if (def && def.type === 'multiselect') {
    const arr = Array.isArray(rawValue) ? rawValue : [];
    return arr.some(v => {
      const opt = (def.options || []).find(o => o.id === v);
      return v === term || (opt && opt.label === term);
    });
  }
  return rawValue === term;
}
function mcpIssueMatchesFilters(issue, fieldDefs, filters, resolveFieldDef) {
  for (const key in (filters || {})) {
    const resolved = resolveFieldDef(fieldDefs, key);
    if (!resolved) continue;
    const wanted = Array.isArray(filters[key]) ? filters[key] : [filters[key]];
    const raw = issue.values[resolved.colId];
    if (!wanted.some(term => mcpValueMatchesFilterTerm(raw, term, resolved.def))) return false;
  }
  return true;
}
// Scans every signed entry's sortKey this doc already holds (issue field
// history across every field, including comments, + project history) to
// find one guaranteed to sort after all of them -- the headless-write
// equivalent of this.nextSortKey(), which instead advances the ACTIVE
// project's own running counter (this._lastSortKey) and isn't meaningful
// for a project that isn't the one loaded into this.state.
function nextSortKeyForDoc(doc) {
  let max = null;
  const consider = (entries) => { (entries || []).forEach(e => { if (e && e.sortKey && (max === null || e.sortKey > max)) max = e.sortKey; }); };
  (doc.issues || []).forEach(iss => { Object.values(iss.fields || {}).forEach(f => consider(f.history)); });
  consider(doc.projectHistory);
  return advanceSortKey(max);
}
async function aiSignPayload(privateKeyJwk, payloadStr) {
  if (!privateKeyJwk) return null;
  const key = await importSigningKey(privateKeyJwk);
  return signWithKey(key, payloadStr);
}

// Starting point for "+ Add source" -> "Blank custom" only now --
// Jira/GitHub/Salesforce used to seed a macro-shaped template here too
// (and, earlier still, doubled as migrateBuiltinConnectors' own seed
// data), but per the connector-management redesign (/home/dev/.claude/
// plans/encapsulated-waddling-gizmo.md, confirmed with Tom) those 3
// kinds now always open the real BUILTIN_INTEGRATIONS config editor
// (openBuiltinSourceForm) for a NEW instance instead, never a macro --
// see typeOptions below. A template just pre-fills the SAME draft shape
// openAddConnectorForm already builds; once saved, a template-seeded
// connector is byte-identical to a hand-built one, no separate
// discriminant to track or migrate later.
const CONNECTOR_TEMPLATES = {
  blank: { name: '', glyph: '', color: col('red').dot, patterns: [{ regex: '', label: '' }], macro: '', linkTextTemplate: '', rootUrl: '' }
};
// The 3 built-in systems (GitHub/Jira/Salesforce): NOT a connector-
// template/macro at all -- Tom's own correction, mid-session: these are
// real, hardcoded integrations (the actual bridges/*.js logic, ported
// in-process) behind a homogeneous EDITOR CHROME, not a user-editable
// macro. Each gets exactly the config fields its own real bridge script
// needed (see fetchJiraData/fetchSalesforceData/fetchGithubData) --
// rootUrl always, username only where the auth model actually uses one
// (Jira Cloud's email, Salesforce's username -- GitHub's token needs
// none). usernameLabel null means the editor shows no username field at
// all for that system. rootUrlDefault seeds a sensible starting value
// (GitHub/Salesforce both have one real default worth pre-filling;
// Jira's varies per org, no default to offer).
// Counts a regex pattern's own capturing groups without needing a real
// string to test it against -- appending `|` makes the whole pattern
// always match the empty string (via the empty alternative), so
// exec('') always succeeds and its result array always has one slot
// per capturing group (undefined where that group didn't participate),
// regardless of what the pattern itself actually requires. Returns -1
// for an invalid regex, never throws -- callers use that to tell
// "doesn't compile" apart from "compiles but has zero groups".
const GITHUB_REPO_PAGE_CAP = 50; // 5000 repos -- comfortably past any real org, bounds a pathological/looping Link header
const RECONFIRM_THROTTLE_MS = 5 * 60 * 1000; // ensureGithubRepoConfirmed's lazy-on-miss re-check, at most once per connector per 5 minutes
function regexCaptureGroupCount(pattern) {
  try { return new RegExp(pattern + '|').exec('').length - 1; } catch (e) { return -1; }
}
// A github-kind connector's optional Alias pattern/repo (Settings'
// Alias section) recognizes an internal ticket id -- any org-specific
// numbering convention, e.g. "TICKET-2026-1752" -- as an
// alias for an issue in ONE specific repo, resolved with this
// connector's own credential (see connectorMatches' aliasPattern
// branch). Both empty is the ordinary, most common case (no error);
// set together, aliasPattern must compile with at least one capturing
// group (the issue number) and aliasRepo must be a plain owner/repo
// pair -- returns '' when valid, an error string otherwise. Shared by
// the Settings render (inline error, Save gating) and saveBuiltinForm's
// own defense-in-depth re-check, same two-places-agree discipline
// saveConnectorForm's pattern validation already follows.
function githubAliasFormError(aliasPattern, aliasRepo) {
  if (!aliasPattern && !aliasRepo) return '';
  if (!aliasPattern || !aliasRepo) return 'Both alias pattern and alias repo are needed together.';
  const groups = regexCaptureGroupCount(aliasPattern);
  if (groups < 0) return 'Invalid regular expression.';
  if (groups < 1) return 'Needs a capturing group around the issue number, e.g. (\\d+).';
  if (!/^[^\s/]+\/[^\s/]+$/.test(aliasRepo)) return 'Alias repo must be in owner/repo form.';
  return '';
}
const BUILTIN_INTEGRATIONS = {
  github: {
    name: 'GitHub', key: 'github',
    rootUrlLabel: 'API base URL', rootUrlPlaceholder: 'https://api.github.com', rootUrlDefault: 'https://api.github.com',
    usernameLabel: null, usernamePlaceholder: '',
    credentialLabel: 'Personal access token', credentialPlaceholder: 'ghp_...',
    helperText: 'A fine-grained personal access token scoped to just the repo(s) this connector should see, recommended over a classic token (which can\'t be scoped to specific repos at all). Optional for public repos (unauthenticated requests are rate-limited); required for private ones.'
  },
  // Tracker 97a460ae: 4th built-in kind. Unlike the other three there is
  // no grandfathered __builtin_gitlab row -- an instance only exists once
  // added via "+ Add source". rootUrl is the INSTANCE url (the browse
  // host links are pasted from), not an API base: the API lives at a
  // fixed /api/v4 under it, and resolveRefSystem host-matches pasted
  // links against it directly.
  gitlab: {
    name: 'GitLab', key: 'gitlab',
    rootUrlLabel: 'Instance URL', rootUrlPlaceholder: 'https://gitlab.com', rootUrlDefault: 'https://gitlab.com',
    usernameLabel: null, usernamePlaceholder: '',
    credentialLabel: 'Personal access token', credentialPlaceholder: 'glpat-...',
    helperText: 'A personal access token with the read_api scope (GitLab: Preferences > Access tokens). Optional for public projects on gitlab.com; needed for private projects and for most self-hosted instances. Use your own instance\'s URL for self-hosted GitLab.'
  },
  jira: {
    name: 'Jira', key: 'jira',
    rootUrlLabel: 'Jira base URL', rootUrlPlaceholder: 'https://yourco.atlassian.net', rootUrlDefault: '',
    usernameLabel: 'Email (leave blank to use a Personal Access Token instead)', usernamePlaceholder: 'you@yourco.com',
    credentialLabel: 'API token / Personal Access Token', credentialPlaceholder: '...',
    helperText: 'Jira Cloud: your account email + an API token (id.atlassian.com/manage-profile/security/api-tokens). Jira Server/Data Center: leave email blank, paste a Personal Access Token instead.'
  },
  salesforce: {
    name: 'Salesforce', key: 'salesforce',
    rootUrlLabel: 'Login URL', rootUrlPlaceholder: 'https://login.salesforce.com', rootUrlDefault: 'https://login.salesforce.com',
    usernameLabel: 'Username', usernamePlaceholder: 'you@yourco.com',
    credentialLabel: 'Password + security token', credentialPlaceholder: '...',
    helperText: 'Your Salesforce username, and your password with its security token appended directly (no separator) -- e.g. a password of "hunter2" and token "ABC123" is entered as "hunter2ABC123". Omit the token if your org has a Trusted IP Range covering this device. Use https://test.salesforce.com as the Login URL for a sandbox org.'
  }
};
// Jira Cloud's `description` field is Atlassian Document Format (a nested
// JSON tree), not plain text -- Server/DC still returns a plain string.
// Flatten either shape to plain text; good enough for a preview/rule
// input, not meant to preserve rich formatting. Ported verbatim from
// bridges/jira-proxy.js.
function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  let out = node.text || '';
  if (Array.isArray(node.content)) {
    out += node.content.map(adfToText).join('');
    if (node.type === 'paragraph') out += '\n';
  }
  return out;
}
// Live-reported (Tom): a Jira custom field's raw value shape depends
// entirely on its field TYPE, which isn't cheaply knowable from the
// value alone (that needs a separate /field call) -- this works
// structurally off the value's own shape instead of a type-id lookup
// table. Covers (cascading) select/radio ({value}, optionally nested
// {child}), user pickers ({displayName}), version/group/project pickers
// and Agile-API sprints ({name}), rich text (the same ADF tree shape
// `description` already needs adfToText for), and a plain scalar.
// Arrays stay arrays of unwrapped scalars (not joined into one string)
// -- matches how labels/components/fixVersions already behave, keeps
// .filter()/.includes() usable on a multi-value custom field in a rule.
// Known, disclosed gap: the CLASSIC (non-Agile-API) Sprint field returns
// a legacy toString() blob ("com.atlassian.greenhopper...Sprint@1[name=
// Sprint 3,...]") as a plain STRING, not an object -- passes through
// unwrapped (the typeof !== 'object' branch), showing the raw blob
// rather than just the name. Left as-is unless it actually comes up --
// not worth a special-case regex for a narrow, dated API quirk
// preemptively.
function jiraUnwrapFieldValue(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(jiraUnwrapFieldValue);
  if (typeof v !== 'object') return v; // string/number/boolean as-is
  if (v.type && Array.isArray(v.content)) return adfToText(v).trim(); // rich text (ADF)
  if ('value' in v) return v.child ? v.value + ' / ' + jiraUnwrapFieldValue(v.child) : v.value; // (cascading) select
  if ('displayName' in v) return v.displayName; // user picker
  if ('name' in v) return v.name;               // version/group/project picker, Agile sprint
  if ('key' in v) return v.key;                 // project picker fallback
  return JSON.stringify(v); // unrecognized shape -- honest, not "[object Object]"
}
// Tracker fad55d95: an extra/custom field's label is arbitrary (per-org
// for Jira, per-connector-author for a macro) -- not always a valid bare
// JS identifier (e.g. "Story Points", a label with a leading digit).
// Written as a real, directly-pasteable expression either way (bracket
// form with the label JSON-escaped when it isn't a valid identifier), optional-chained like every other source.<key> path here.
function sourceExtraFieldPath(key, label) {
  const bareIdent = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(label);
  return 'source.' + key + (bareIdent ? '?.' + label : '?.[' + JSON.stringify(label) + ']');
}
function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

class Component extends DCLogic {
  constructor(props) {
    super(props);
    this._tabId = crypto.randomUUID();
    this._pendingGatedAction = null;
    this._lastSortKey = 0;
    // Per-project JSON snapshot of the issues array as last known to
    // match localStorage -- lets persist() (below) tell "disk moved since
    // I last looked" apart from "I'm just writing my own latest edit".
    // See persist()'s own comment for why this exists.
    this._docIssuesBaseline = {};
    this._lastDocSyncJson = {};
    this._lastMeasureOverflowDeps = null;
    this._projectSummaries = {};
    // Tracker #169/4f07e72b (moderator-proposed table layouts): per-
    // project (a room can hold more than one -- tracker #149) identity
    // (proposedBy+proposedAt) of whichever proposal was most recently
    // accepted or dismissed FOR THAT PROJECT -- purely in-memory, purely
    // local, same "never persisted, disappears on reload" treatment as
    // roomWriteRejectedMessage -- so a poll re-delivering the SAME still-
    // current state event doesn't reopen a banner the user already acted
    // on, while a genuinely NEW proposal (different identity) always does.
    this._handledLayoutProposalKeyByProject = {};
    this.state.isMobileViewport = window.matchMedia('(max-width: 640px)').matches;
    this.state.layoutProposals = {};
    this.state.appliedLayoutNotices = {};
    this.state.isRoomModerator = false;
    // Separate from isRoomModerator -- propose-layout's own required
    // level genuinely tracks the room's power_levels.events entry for
    // work.wigwag.layout-proposal (currentCanProposeLayout in
    // bridges/wigwag-matrix-host.html), not isRoomModerator's own
    // project-creation-specific level. The two only ever agree in the
    // common case (no custom per-event power_levels override).
    this.state.canProposeLayout = false;
    // ?storageNamespace= was the OLD (now fully removed) widget host's
    // own signal that it was about to poke this frame's shared-origin
    // localStorage directly and expected an immediate, normal boot --
    // exactly like Local Mode (see docs/FORMAT.md's "Migration note").
    // wigwag-matrix-host.html no longer sets this param at all -- kept
    // here as a defensive, low-cost guard (discovered live via the full
    // suite: without something like it, a stray/older embedder passing
    // this param would otherwise stall the full handshake timeout below
    // on every visit for no reason) rather than assuming nothing will
    // ever pass it again.
    let legacyStorageNamespace = false;
    try { legacyStorageNamespace = new URLSearchParams(location.search).has('storageNamespace'); } catch (e) {}
    if (window.parent !== window && !legacyStorageNamespace) {
      // Embedded in a frame, and NOT the current legacy host -- could be
      // a real new-protocol wigwag host or an unrelated iframe. Either
      // way, don't run the normal boot sequence (which would read empty
      // content keys and synthesize a phantom blank project/identity --
      // the "placeholder pollution" failure mode) until a real host
      // actually confirms itself, or a generous timeout proves there
      // isn't one.
      this.state.roomModeBootstrapping = true;
      this.beginRoomModeHandshake();
    } else {
      this.state.localDocLoading = true;
      this.runBootSequence();
    }
  }
  // Sends a one-shot handshake to the parent frame and waits for
  // wigwag:hello-ack (which carries both capabilities and the initial
  // content-key snapshot together -- a real host may take a few seconds
  // to finish its own Matrix hydration before it can answer, so this
  // timeout is generous, not a fast round-trip check). No answer in time
  // means "not actually a wigwag host" -- fall back to normal Local Mode
  // rather than block boot forever.
  beginRoomModeHandshake() {
    let settled = false;
    const onMessage = (e) => {
      if (settled || !e.data || e.data.type !== 'wigwag:hello-ack') return;
      settled = true;
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
      this.activateRoomMode(e.data).catch(err => console.warn('[tracker] failed to activate Room Mode:', err));
    };
    window.addEventListener('message', onMessage);
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      Promise.resolve(this.runBootSequence()).then(() => {
        this.setState(Object.assign({}, this.state, { roomModeBootstrapping: false }));
        if (window.parent !== window) window.parent.postMessage({ type: 'wigwag:ready' }, '*');
      });
    }, 8000);
    window.parent.postMessage({ type: 'wigwag:hello' }, '*');
  }
  // Activates the in-memory storage shim from a confirmed host's initial
  // snapshot, then runs the (otherwise-identical) boot sequence against
  // it, then triggers a real re-render via setState -- runBootSequence()
  // mutates this.state directly (exactly as it does for the constructor's
  // own pre-mount use), so this passes the whole, already-mutated state
  // back through setState rather than relying on an empty patch to
  // trigger the framework's re-render.
  async activateRoomMode(ackData) {
    const shim = createRoomModeStorageShim();
    const snapshot = (ackData && ackData.snapshot) || {};
    Object.keys(snapshot).forEach(k => { if (snapshot[k] != null) shim._mem.set(k, snapshot[k]); });
    localStorage = shim;
    ROOM_MODE_CAPABILITIES = (ackData && ackData.capabilities) || null;
    ROOM_MODE_ROOM_ID = (ackData && ackData.roomId) || null;
    // Tracker #158: replays whatever the host's own in-memory outbox
    // still has outstanding across a plain iframe reload -- only this
    // iframe's own render state reset, the host (and its outbox) did not.
    this.state.pendingEditsByProject = (ackData && ackData.pendingSummaries) || {};
    this.state.isRoomModerator = !!(ackData && ackData.isModerator);
    this.state.canProposeLayout = !!(ackData && ackData.canProposeLayout);
    window.addEventListener('message', (e) => {
      if (!e.data) return;
      if (e.data.type === 'wigwag:storage-changed') { shim._applyRemote(e.data.key, e.data.newValue); return; }
      // Moderator-gate rejection (tracker f6b39bf0, live-reported rate-
      // limit incident): the host already rolled back the optimistic
      // local write on its own side -- this only surfaces WHY to the
      // user, never a silent failure.
      if (e.data.type === 'wigwag:room-write-rejected') {
        // A rejected add/delete (tracker 37e70ad4/5adde8ac) is no longer
        // pending -- the host's next list (sent right after this) is
        // taken as-is for it, so a refused delete brings the project back.
        if (e.data.projectId) {
          if (this._pendingProjectAdds) this._pendingProjectAdds.delete(e.data.projectId);
          if (this._pendingProjectRemoves) this._pendingProjectRemoves.delete(e.data.projectId);
        }
        this.setState({ roomWriteRejectedMessage: e.data.reason || 'Could not add this project to the room.' });
        return;
      }
      // Tracker #158: purely local, per-device "have my own edits landed
      // yet" state -- see wigwag-matrix-host.html's pendingOutboxByProject
      // comment for the full design. Never broadcast to other room
      // viewers, by design (Tom's own call).
      if (e.data.type === 'wigwag:pending-update') { this.setState(s => ({ pendingEditsByProject: { ...(s.pendingEditsByProject || {}), [e.data.projectId]: e.data.summary } })); return; }
      // Tracker #169/4f07e72b: re-derived fresh on every poll tick that
      // found anything new (see wigwag-matrix-host.html's own comment) --
      // processIncomingLayoutProposals is what keeps an already-accepted/
      // dismissed proposal from reopening its own banner on a redundant
      // re-delivery of the same still-current state event, and (new)
      // force-applies a forced proposal targeting the active project.
      if (e.data.type === 'wigwag:layout-proposals') { this.setState(this.processIncomingLayoutProposals(e.data.proposalsByProjectId || {})); return; }
      if (e.data.type === 'wigwag:moderator-status') { this.setState({ isRoomModerator: !!e.data.isModerator, canProposeLayout: !!e.data.canProposeLayout }); return; }
      // Tracker #167/2275c4a6 follow-up, live-reported "table resizes
      // itself after rendering": wigwag-matrix-host.html's revealFrame
      // posts this right after actually setting #frame's display to
      // block, so there's a guaranteed correct remeasure against real
      // (non-zero) layout -- see measureTableOverflow's own guard above
      // for why one while still hidden can't be trusted.
      if (e.data.type === 'wigwag:revealed') { this.measureTableOverflow(); return; }
    });
    if (ackData && ackData.matrixUserId) await this.resolveRoomModeIdentity(ackData.matrixUserId, ackData.fallbackDisplayName, ackData.matrixDeviceId);
    // Test-only introspection hook, mirroring wigwag-matrix-host.html's
    // own window.__wigwagHostStorage -- content lives only in this
    // in-memory shim now, nowhere a test could otherwise observe or seed
    // it (page.evaluate()'s injected code runs at the page's true global
    // scope, which never sees this script tag's own shadowed
    // `let localStorage`, by design -- real window.localStorage is a
    // DIFFERENT object entirely). Read-only in spirit; harmless in
    // production, exposing nothing a real client couldn't already see by
    // watching the postMessage traffic itself.
    window.__wigwagRoomStorageShim = shim;
    await this.runBootSequence();
    // Tracker #169/4f07e72b: a proposal already live before this viewer
    // even connected (or a moderator status that already applies) must
    // show up immediately -- same treatment as pendingSummaries above.
    // Keyed by project id since a room can hold more than one (#149).
    // Filtered down here, AFTER runBootSequence() (not alongside
    // pendingEditsByProject at the top of this function), because the
    // self-exclusion check in processIncomingLayoutProposals
    // (proposedByMatrixUserId === my own identity's matrixUserId) needs
    // this.state.identities/activeIdentityId to already be populated --
    // resolveRoomModeIdentity above only writes IDENTITIES_KEY to
    // localStorage directly; loadIdentities() (called from inside
    // runBootSequence) is what actually loads it into state. Filtering
    // any earlier always saw an empty identity list, so a proposal that
    // is unmistakably the viewer's own still got shown once on every
    // fresh connect (first ever, or right after a reload). Also where a
    // forced proposal already live for the active project force-applies,
    // same as a live push -- this.state.projectId is real by now too.
    Object.assign(this.state, this.processIncomingLayoutProposals((ackData && ackData.layoutProposals) || {}));
    this.setState(Object.assign({}, this.state, { roomModeBootstrapping: false }));
    // Tracker #167/2275c4a6 follow-up, live-reported: this -- not
    // componentDidMount, which fires on the FIRST mount, while
    // roomModeBootstrapping is still true -- is the real "I have actual
    // content to show" point. Tells wigwag-matrix-host.html's revealFrame
    // to swap away from its own splash now, not before.
    if (window.parent !== window) window.parent.postMessage({ type: 'wigwag:ready' }, '*');
  }
  // Find-or-create a signing identity keyed on the Matrix user id itself
  // (mirrors wigwag-matrix-host.html's OLD bootstrapLocalStorage identity
  // logic, relocated here now that IDENTITIES_KEY is real, unshimmed
  // localStorage in Room Mode -- the host no longer has access to it at
  // all). Runs BEFORE runBootSequence() so ensureDefaultIdentityIfNeeded's
  // own "IDENTITIES_KEY already exists, skip" check sees this real,
  // MXID-matched identity rather than bootstrapping a fresh, wrong one.
  //
  // label = the room display name (cosmetic, local, unsigned -- never
  // used for attribution, since a Matrix display name is user-settable
  // and would make impersonation trivial). email carries the Matrix user
  // id itself: wigwag's signed-entry payload has no separate attribution
  // field, and an unsigned one would be worse than none on a tamper-
  // evident log, so the MXID goes in the one signed, human-readable "who
  // did this" slot that exists. matrixUserId is the local marker that
  // this identity's email is an MXID mirror, not a real address -- used
  // for this exact find-or-create on every future reconnect.
  async resolveRoomModeIdentity(matrixUserId, fallbackDisplayName, matrixDeviceId) {
    let store = null;
    try { store = JSON.parse(localStorage.getItem(IDENTITIES_KEY) || 'null'); } catch (e) {}
    if (!store || !Array.isArray(store.identities)) store = { activeIdentityId: null, identities: [], lastActiveProjectByIdentity: {} };
    let identity = store.identities.find(i => i.matrixUserId === matrixUserId)
      || store.identities.find(i => !i.matrixUserId && i.email === matrixUserId);
    if (!identity) {
      const { signingPublicKeyJwk, signingPrivateKeyJwk } = await this.generateIdentityKeypair();
      identity = {
        id: crypto.randomUUID(), label: (fallbackDisplayName || '').trim() || matrixUserId,
        matrixUserId, email: matrixUserId,
        githubToken: '', ...identityProxyFieldsFrom(null),
        signingPublicKeyJwk, signingPrivateKeyJwk
      };
      store.identities.push(identity);
    }
    identity.matrixUserId = matrixUserId;
    if (matrixDeviceId) identity.matrixDeviceId = matrixDeviceId; // real device id, when the client supports surfacing it
    const freshLabel = (fallbackDisplayName || '').trim();
    if (freshLabel) identity.label = freshLabel; // cosmetic only, never signed
    store.activeIdentityId = identity.id;
    localStorage.setItem(IDENTITIES_KEY, JSON.stringify(store));
  }
  // The full synchronous boot sequence, pulled out of the constructor so
  // Room Scoped Widget Mode can defer and re-run it once the room's
  // initial snapshot has actually arrived, instead of running it against
  // an empty in-memory store and bootstrapping a phantom blank
  // project/identity. Still mutates this.state directly (not via
  // setState) exactly as it always has for the constructor's own
  // pre-mount use -- a post-mount caller is responsible for its own
  // setState afterward to trigger a re-render.
  runBootSequence() {
    this.bootstrapFirstProjectIfNeeded();
    this.ensureDefaultIdentityIfNeeded();
    this.loadIdentities();
    this.loadAiClients();
    this.loadProjectIndex();
    this.reconcileActiveIdentityWithProject();
    this.state.commentReads = this.commentReadsFor(this.state.activeIdentityId);
    this.state.issueSubscriptions = this.issueSubscriptionsFor(this.state.activeIdentityId);
    this.ingestEmbeddedSnapshotIfPresent();
    this.loadSecrets();
    this.hydrateActiveIdentitySecrets();
    this.migrateGithubTokenToKeychain();
    this.hydrateGithubTokenFromKeychainIfNeeded(this.state.activeIdentityId);
    this.migrateBuiltinConnectors();
    this._lastPersistedProjectIndexJson = JSON.stringify({ activeMilestoneId: this.state.projectId, milestones: this.state.projects });
    return this.finishBootSequenceAsync();
  }
  // Tracker #187, Phase 3: the async tail of boot -- migration-in (Phase
  // 2, idempotent/safe to re-run), then the active project's own doc
  // load (replaces the old synchronous loadPersisted() body), then
  // finally the boot-overlay dismiss timer, which must only start
  // counting down once real data is actually in state (see comment on
  // the constructor change above). Never awaited by the constructor
  // itself (can't be -- constructors can't be async); render proceeds
  // immediately with localDocLoading:true, gated in renderVals() above.
  async finishBootSequenceAsync() {
    try { await this.migrateLocalStorageDocsToIndexedDb(); } catch (e) { console.warn('[tracker] migration-in sweep failed:', e); }
    await this.loadPersistedAsync();
    this.warmProjectSummaries().catch(e => console.warn('[tracker] failed to warm project summaries:', e));
    this.kickOffBootOverlayDismiss();
    this.scheduleWindowTitleBootRetries();
  }
  // Live-reported (Tom), AGAIN, after persistProjectIndex's own
  // retry-on-confirmed-failure fix: that fix only ever gets a retry
  // OPPORTUNITY from some later render actually happening -- on a
  // genuinely idle boot, the only renders guaranteed to occur at all are
  // kickOffBootOverlayDismiss's own two splash fade-phase transitions,
  // fixed at +260ms/+680ms from boot. The existing regression test
  // (tauri-window-chrome.spec.js) proves the RETRY mechanism works
  // within that window, against a mock that resolves/rejects instantly
  // -- it can't prove a real native setTitle() IPC round-trip, racing
  // actual window creation, always finishes within 680ms on every real
  // machine/cold boot. If it doesn't, every attempt in that narrow
  // window fails and nothing else ever re-renders to retry it,
  // reproducing the exact "name doesn't appear on first load" report a
  // second time. Backstops that with its own schedule, entirely
  // decoupled from the splash's visual timing -- persistProjectIndex is
  // already idempotent (skips once _lastSetWindowTitle actually
  // confirms), so nudging it again here is free once it's already
  // landed, and capped at 8s so a genuinely broken runtime doesn't retry
  // forever.
  scheduleWindowTitleBootRetries() {
    if (!this.isTauriWindowedRuntime()) return;
    [1000, 3000, 8000].forEach(ms => setTimeout(() => this.persistProjectIndex(), ms));
  }
  // Tracker #187, Phase 5: populates this._projectSummaries for every
  // project in the milestone list, not just the active one -- see
  // buildProjectSummaryFromDoc's own comment for what it's used for.
  async warmProjectSummaries() {
    await Promise.all(this.state.projects.map(p =>
      docStore.getDoc(p.id).then(doc => { this._projectSummaries[p.id] = buildProjectSummaryFromDoc(doc); }).catch(() => {})
    ));
    this.setState({});
  }
  // Tracker #187, Phase 2: one-time-per-project shadow copy of the
  // localStorage project doc + merge log into IndexedDB. Idempotent and
  // safe to re-run every boot -- meta.migrationState only ever records a
  // CLEAN copy (see below); one that isn't (including because a prior
  // attempt errored or failed its own read-back check) is simply
  // retried next time.
  // Tracker #187, Phase 7: once a project's entry is recorded, later
  // boots take a second pass over it (below) that verifies IndexedDB
  // is STILL readable for it -- an independent confirmation, not just
  // trusting the first boot's own copy+readback -- before finally
  // deleting the lingering localStorage originals. Skipped entirely in
  // Room Mode: its doc/merge-log never touch real IndexedDB at all
  // (docStore's own Room Mode branch stays on the localStorage shim),
  // so there's nothing for this sweep to do there, and removeItem below
  // would otherwise hit that shim's live, in-use state.
  async migrateLocalStorageDocsToIndexedDb() {
    if (ROOM_MODE_CAPABILITIES) return;
    try {
      const migrationState = (await idbGetMeta('migrationState')) || {};
      let changed = false;
      for (const proj of this.state.projects) {
        const id = proj.id;
        const existing = migrationState[id];
        if (existing && existing.cleanedUp) continue;
        if (existing) {
          // A later, independent boot since the clean first copy above
          // -- the "verified twice" rule: don't delete the lingering
          // localStorage copy on the strength of a single boot's own
          // say-so, confirm a SEPARATE boot can still read it back too.
          try {
            const verifyDoc = await idbGetDoc(id);
            if (verifyDoc) {
              const verifyMergeKey = mergeLogStorageKey(this.storagePrefKey(id));
              await idbGetMergeLog(verifyMergeKey); // must not throw; an empty array is a legitimate result, not a failure
              localStorage.removeItem(this.docKey(id));
              localStorage.removeItem(verifyMergeKey);
              migrationState[id] = Object.assign({}, existing, { cleanedUp: true });
              changed = true;
            }
          } catch (e) { console.warn('[tracker] migration cleanup: failed to verify/clean up', id, e); }
          continue;
        }
        const entry = {};
        try {
          const existingDoc = await idbGetDoc(id);
          if (existingDoc) {
            entry.doc = 'already-present';
          } else {
            const raw = localStorage.getItem(this.docKey(id));
            if (raw) {
              const parsed = JSON.parse(raw);
              await idbPutDoc(id, parsed);
              const readBack = await idbGetDoc(id);
              entry.doc = (readBack && JSON.stringify(readBack) === JSON.stringify(parsed)) ? 'copied' : 'verify-failed';
            } else {
              entry.doc = 'nothing-to-copy';
            }
          }
        } catch (e) { entry.doc = 'error'; console.warn('[tracker] migration-in: failed to copy project doc', id, e); }
        try {
          const mergeKey = mergeLogStorageKey(this.storagePrefKey(id));
          const existingLog = await idbGetMergeLog(mergeKey);
          if (existingLog.length) {
            entry.mergeLog = 'already-present';
          } else {
            const rawLog = localStorage.getItem(mergeKey);
            if (rawLog) {
              const parsedLog = JSON.parse(rawLog);
              if (Array.isArray(parsedLog) && parsedLog.length) {
                await idbPutMergeLog(mergeKey, parsedLog);
                const readBackLog = await idbGetMergeLog(mergeKey);
                entry.mergeLog = (JSON.stringify(readBackLog) === JSON.stringify(parsedLog)) ? 'copied' : 'verify-failed';
              } else {
                entry.mergeLog = 'nothing-to-copy';
              }
            } else {
              entry.mergeLog = 'nothing-to-copy';
            }
          }
        } catch (e) { entry.mergeLog = 'error'; console.warn('[tracker] migration-in: failed to copy merge log', id, e); }
        if (entry.doc !== 'error' && entry.doc !== 'verify-failed' && entry.mergeLog !== 'error' && entry.mergeLog !== 'verify-failed') {
          migrationState[id] = entry;
          changed = true;
        }
      }
      if (changed) await idbPutMeta('migrationState', migrationState);
    } catch (e) { console.warn('[tracker] migration-in sweep failed:', e); }
  }
  // Full-screen boot splash (design handoff splash_screen.zip, tracker
  // #167/2275c4a6) -- see runBootSequence()'s own comment for why this is
  // called from there rather than componentDidMount.
  kickOffBootOverlayDismiss() {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      setTimeout(() => {
        this.setState({ bootOverlayPhase: 'fading' });
        setTimeout(() => this.setState({ bootOverlayPhase: 'hidden' }), 420);
      }, 260);
    }));
  }
  // Copies the active identity's own email/token/proxy-url/signing-key
  // fields onto the flat state fields every existing call site already
  // reads (displayName(), github/jira sync, comment authorship, signing).
  // Called at boot (after loadSecrets(), so the identity record wins over
  // the legacy global SECRETS_KEY blob) and again on every switchIdentity()
  // so those call sites always see the CURRENTLY active identity, not
  // whichever one last edited these fields.
  hydrateActiveIdentitySecrets() {
    const active = this.state.identities.find(i => i.id === this.state.activeIdentityId);
    if (!active) return;
    this.state.identityEmail = active.email || '';
    this.state.githubToken = active.githubToken || '';
    this.state.githubTokenConfirmedRepoCount = active.githubTokenConfirmedRepoCount; // undefined (never confirmed) preserved on purpose -- see state default's own comment
    this.state.githubTokenExpiresAt = active.githubTokenExpiresAt || null;
    this._lastConfirmedGithubToken = (active.githubToken || '').trim();
    Object.assign(this.state, identityProxyFieldsFrom(active));
    this.state.identityPublicKeyJwk = active.signingPublicKeyJwk || null;
    this.state.identityPrivateKeyJwk = active.signingPrivateKeyJwk || null;
  }
  // GitHub-token keychain migration (tracker 46100efc), one-time-per-
  // identity: moves whatever real token is still sitting in localStorage
  // (from before this migration existed, or an install where Tauri
  // wasn't available at the time it was typed) into the OS keychain, via
  // the SAME fire-and-forget-write pattern migrateBuiltinConnectors'
  // own legacyToken migration already uses just above in boot. Never
  // touches the in-memory identity.githubToken itself (every existing
  // reader keeps working unchanged) -- only marks it githubTokenConfigured
  // so persistIdentities' own redaction starts applying, then re-saves.
  migrateGithubTokenToKeychain() {
    if (!this.isTauriConnectorRuntime()) return;
    this.state.identities.forEach(identity => {
      if (identity.githubTokenConfigured) return;
      const token = (identity.githubToken || '').trim();
      if (!token) return;
      window.__TAURI__.core.invoke('identity_credential_set', { identityId: identity.id, field: 'githubToken', value: token })
        .then(() => { identity.githubTokenConfigured = true; this.persistIdentities(); })
        .catch(e => console.error('[wigwag] failed to migrate GitHub token to the keychain for identity ' + identity.id + ': ' + e.message));
    });
  }
  // The read-side counterpart: once an identity's token has been
  // redacted out of localStorage (githubTokenConfigured true, no raw
  // githubToken left in whatever was just loaded/mirrored from disk),
  // this fetches the real value back from the keychain and patches it
  // into both the identity record and the s.githubToken mirror -- a
  // no-op whenever the token is already present in memory (the common
  // case, since the in-memory copy is never cleared, only the on-disk
  // one is). Called after every place that mirrors identity.githubToken
  // from a freshly loaded/synced identities array: boot,
  // switchIdentity, confirmAttributionGate, and the cross-tab storage
  // listener.
  hydrateGithubTokenFromKeychainIfNeeded(identityId) {
    if (!this.isTauriConnectorRuntime()) return;
    const identity = this.state.identities.find(i => i.id === identityId);
    if (!identity || !identity.githubTokenConfigured || identity.githubToken) return;
    window.__TAURI__.core.invoke('identity_credential_get', { identityId, field: 'githubToken' }).then(token => {
      if (!token) return;
      this.setState(s => ({
        identities: s.identities.map(i => i.id === identityId ? { ...i, githubToken: token } : i),
        githubToken: s.activeIdentityId === identityId ? token : s.githubToken
      }));
      if (this.state.activeIdentityId === identityId) this._lastConfirmedGithubToken = token.trim();
    }).catch(e => console.error('[wigwag] failed to read GitHub token from the keychain: ' + e.message));
  }
  docKey(id) { return STORAGE_KEY + ':' + id; }
  // If this file was produced by "Export as HTML", it carries one extra
  // <script type="__bundler/export_snapshot"> holding a JSONL snapshot of
  // the project that was active when it was exported (same shape
  // buildSourceText/parseJsonl already produce/consume for a normal file
  // import). First-ever open: seed it as a new project (skipping that
  // entirely if a project with that id somehow already exists locally --
  // e.g. it was already imported by hand) and make it active, so opening
  // the file goes straight to the shared data. Any later open is a no-op:
  // once ingested, this id is remembered and never reseeded/re-switched-to,
  // so it can't stomp on whatever local edits happened since.
  ingestEmbeddedSnapshotIfPresent() {
    try {
      if (!window.__wigwagExportSnapshot) return;
      const parsed = this.parseJsonl(window.__wigwagExportSnapshot);
      if (!parsed.fields || !parsed.projectId) return;
      const ingestedRaw = localStorage.getItem(SNAPSHOT_INGESTED_KEY);
      const ingested = ingestedRaw ? JSON.parse(ingestedRaw) : [];
      if (ingested.includes(parsed.projectId)) return;
      if (!this.state.projects.some(m => m.id === parsed.projectId)) {
        const doc = {
          fieldDefs: parsed.fields,
          projectHistory: parsed.projectHistory || [],
          issues: parsed.issues.map(iss => ({
            id: iss.id,
            fieldRefs: iss.fieldRefs || {}, fieldLoading: {},
            values: iss.values || {}, fields: iss.fields || {}
          })),
          columnOrder: defaultColumnOrder(),
          hiddenFieldIds: [], githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: '', githubTokenOverride: '',
          projectNotes: parsed.projectNotes || '', projectComments: parsed.projectComments || []
        };
        localStorage.setItem(this.docKey(parsed.projectId), JSON.stringify(doc));
        this.state.projects = this.state.projects.concat([{ id: parsed.projectId, name: parsed.projectName || 'Shared snapshot', identityId: this.state.activeIdentityId }]);
      }
      this.state.projectId = parsed.projectId;
      localStorage.setItem(PROJECTS_KEY, JSON.stringify({ activeMilestoneId: this.state.projectId, milestones: this.state.projects }));
      localStorage.setItem(SNAPSHOT_INGESTED_KEY, JSON.stringify(ingested.concat([parsed.projectId])));
    } catch (e) { console.warn('[tracker] failed to ingest embedded snapshot:', e); }
  }
  // Creates the very first project on a genuinely fresh install (empty
  // localStorage) -- nothing to migrate from, Format v1 carries no
  // compatibility with any older on-disk shape. Guarded on PROJECTS_KEY so
  // it only ever runs once, the first time this browser ever opens the app.
  bootstrapFirstProjectIfNeeded() {
    try {
      if (localStorage.getItem(PROJECTS_KEY)) return;
      // Room Scoped Widget Mode has a real "no projects yet" state
      // (tracker f6b39bf0, Tom's explicit call: project creation is
      // moderator-gated) -- never auto-create a phantom local-only
      // default the moment an empty room is opened. Local Mode's
      // first-ever-install bootstrap is unaffected.
      if (ROOM_MODE_CAPABILITIES) return;
      const id = crypto.randomUUID();
      const name = 'Untitled Project 1';
      const fieldDefs = { title: { label: 'Issue', type: 'text' } };
      const doc = {
        fieldDefs, projectHistory: this.starterFieldHistory(fieldDefs, 'system', ''), issues: [],
        hiddenFieldIds: [],
        githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: '', githubTokenOverride: ''
      };
      localStorage.setItem(this.docKey(id), JSON.stringify(doc));
      localStorage.setItem(PROJECTS_KEY, JSON.stringify({ activeMilestoneId: id, milestones: [{ id, name }] }));
    } catch (e) { console.warn('[tracker] failed to bootstrap first project:', e); }
  }
  // Creates the one default identity a genuinely fresh install needs
  // (every project must belong to an identity), picking up whatever
  // email/token/proxy-url/signing-key SECRETS_KEY already has (e.g. an
  // email set via the gate before any identity existed) so it isn't lost.
  // Guarded the same way bootstrapFirstProjectIfNeeded() is -- runs once,
  // only on a browser that has never had an identity. Also tags any
  // project that somehow predates identities (came from
  // bootstrapFirstProjectIfNeeded() running first) with this new
  // identity's id.
  ensureDefaultIdentityIfNeeded() {
    try {
      if (localStorage.getItem(IDENTITIES_KEY)) return;
      const secretsRaw = localStorage.getItem(SECRETS_KEY);
      const secrets = secretsRaw ? JSON.parse(secretsRaw) : {};
      const id = crypto.randomUUID();
      const identity = {
        id, label: 'Personal', email: secrets.identityEmail || '',
        githubToken: secrets.githubToken || '',
        signingPublicKeyJwk: secrets.identityPublicKeyJwk || null, signingPrivateKeyJwk: secrets.identityPrivateKeyJwk || null
      };
      IDENTITY_PROXY_FIELDS.forEach(f => { identity[f.url] = secrets[f.url] || this.state[f.url] || ''; identity[f.secret] = secrets[f.secret] || this.state[f.secret] || ''; });
      localStorage.setItem(IDENTITIES_KEY, JSON.stringify({
        activeIdentityId: id, identities: [identity], lastActiveProjectByIdentity: {}
      }));
      const projectsRaw = localStorage.getItem(PROJECTS_KEY);
      if (projectsRaw) {
        const idx = JSON.parse(projectsRaw);
        if (idx && Array.isArray(idx.milestones)) {
          idx.milestones = idx.milestones.map(m => m.identityId ? m : Object.assign({}, m, { identityId: id }));
          localStorage.setItem(PROJECTS_KEY, JSON.stringify(idx));
        }
      }
    } catch (e) { console.warn('[tracker] failed to bootstrap default identity:', e); }
  }
  loadIdentities() {
    try {
      const raw = localStorage.getItem(IDENTITIES_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      if (Array.isArray(saved.identities)) this.state.identities = saved.identities;
      if (saved.activeIdentityId) this.state.activeIdentityId = saved.activeIdentityId;
      if (saved.lastActiveProjectByIdentity) this.state.lastActiveProjectByIdentity = saved.lastActiveProjectByIdentity;
    } catch (e) { console.warn('[tracker] failed to load identities:', e); }
  }
  // wigwag-mcp-spec.md: AI Clients + Grants, device-local app
  // configuration like identities -- same direct this.state mutation at
  // constructor time (pre-mount), never via setState, same "never part
  // of the portable project doc" exclusion persist()/buildSourceText()
  // already give IDENTITIES_KEY.
  loadAiClients() {
    try {
      const raw = localStorage.getItem(AI_CLIENTS_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      if (Array.isArray(saved.clients)) this.state.aiClients = saved.clients;
      if (Array.isArray(saved.grants)) this.state.aiGrants = saved.grants;
    } catch (e) { console.warn('[tracker] failed to load AI clients:', e); }
  }
  persistAiClients() {
    try { localStorage.setItem(AI_CLIENTS_KEY, JSON.stringify({ clients: this.state.aiClients, grants: this.state.aiGrants })); }
    catch (e) { console.warn('[tracker] failed to save AI clients:', e); }
  }
  commentReadsFor(id) {
    try {
      const raw = localStorage.getItem(COMMENT_READS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      return (all && all[id]) || {};
    } catch (e) { return {}; }
  }
  persistCommentReads() {
    try {
      if (!this.state.activeIdentityId) return;
      const raw = localStorage.getItem(COMMENT_READS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      all[this.state.activeIdentityId] = this.state.commentReads;
      localStorage.setItem(COMMENT_READS_KEY, JSON.stringify(all));
    } catch (e) { console.warn('[tracker] failed to save comment read state:', e); }
  }
  // Per-issue push subscriptions (tracker issue #73, 59372970) -- same
  // per-identity {[identityId]: {...}} shape as commentReadsFor/
  // persistCommentReads immediately above, deliberately mirrored rather
  // than introduced as a new pattern.
  issueSubscriptionsFor(id) {
    try {
      const raw = localStorage.getItem(ISSUE_SUBSCRIPTIONS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      return (all && all[id]) || {};
    } catch (e) { return {}; }
  }
  persistIssueSubscriptions() {
    try {
      if (!this.state.activeIdentityId) return;
      const raw = localStorage.getItem(ISSUE_SUBSCRIPTIONS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      all[this.state.activeIdentityId] = this.state.issueSubscriptions;
      localStorage.setItem(ISSUE_SUBSCRIPTIONS_KEY, JSON.stringify(all));
    } catch (e) { console.warn('[tracker] failed to save issue subscription state:', e); }
  }
  toggleIssueSubscription = (issueId) => {
    const subscribing = !this.state.issueSubscriptions[issueId];
    this.setState(s => {
      const next = Object.assign({}, s.issueSubscriptions);
      if (next[issueId]) delete next[issueId]; else next[issueId] = true;
      return { issueSubscriptions: next };
    }, () => {
      this.persistIssueSubscriptions();
      if (subscribing) this.seedIssueSubscriptionAsNotified(issueId);
      this.syncIssueSubscriptionsToRelay();
    });
  };
  // See seedNotifiedMentions's own comment -- same reasoning, scoped to
  // one issue instead of every mention across the whole project.
  seedIssueSubscriptionAsNotified = (issueId) => {
    const issue = this.state.issues.find(iss => iss.id === issueId);
    if (!issue) return;
    // Format v2: every field (comment-stream fields included) lives in
    // issue.fields now, so one walk covers what used to need a separate
    // allCommentStreamEntries pass plus a flat issue.history pass.
    const ids = [];
    for (const colId in (issue.fields || {})) {
      for (const h of (issue.fields[colId].history || [])) ids.push(entryKey(h));
    }
    this.markMentionsNotified(ids);
  };
  // Best-effort: only pushes the updated subscription list to push-relay.js
  // if this device already has an active push subscription (see
  // enablePushNotifications) -- subscribing to an issue before ever
  // enabling push on this device has nothing to sync yet, and will pick up
  // the current issueSubscriptions the next time enablePushNotifications
  // itself runs.
  syncIssueSubscriptionsToRelay = async () => {
    try {
      if (!('serviceWorker' in navigator)) return;
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return;
      const sub = await reg.pushManager.getSubscription();
      if (!sub) return;
      const relayUrl = (this.state.pushRelayUrl || '').trim();
      const email = (this.state.identityEmail || '').trim();
      if (!relayUrl || !email) return;
      await fetch(relayUrl.replace(/\/$/, '') + '/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Wigwag-Proxy-Secret': this.state.pushRelaySecret || '' },
        body: JSON.stringify({
          email,
          subscription: sub.toJSON(),
          repo: this.state.githubRepo,
          path: this.state.githubRepoPath,
          branch: this.state.githubRepoBranch,
          origin: location.href.replace(/#.*$/, ''),
          subscribedIssueIds: Object.keys(this.state.issueSubscriptions || {})
        })
      });
    } catch (e) { console.warn('[tracker] failed to sync issue subscriptions to push relay:', e); }
  };
  // Opening an issue counts as reading every comment on it right now --
  // tracks each comment THREAD's original sortKey (its first appearance,
  // from latestCommentsById -- not the latest edit's), so later editing an
  // already-read comment doesn't flag it unread again, only a genuinely
  // NEW comment thread does.
  // Flattened view of every entry across every commentStream field
  // (uniform mention/subscription handling -- an @mention in "My actions"
  // fires exactly like one in "Comments", per design). Order doesn't
  // matter to any caller (all of them just filter/reduce), so a plain
  // concat is fine.
  // Format v2: a comment-stream field is just another entry in
  // issue.fields now (its own colId, e.g. the grandfathered 'comments'
  // or a new commentStream__<name> id) -- no more separate
  // issue.commentStreams structure (see docs/FORMAT_V2.md). Identified
  // structurally (an entry carries `text`, never `value` -- the two are
  // mutually exclusive by construction, confirmed: the one other case
  // that used to produce a text-only field entry, a fetch-failure log,
  // is retired entirely), NOT via this.state.fieldDefs -- a live-
  // reported regression found via mentions.spec.js: setState is
  // batched, so a caller that just set fresh fieldDefs via setState
  // (_applyRemoteDocUpdate, on a brand-new project's very first
  // connect) and immediately calls this synchronously afterward could
  // still read the OLD, pre-update fieldDefs here, silently finding
  // zero comment-stream fields on an issue that very much has one.
  allCommentStreamEntries(issue) {
    const entries = [];
    for (const colId in (issue.fields || {})) {
      const history = issue.fields[colId].history || [];
      // Checking only history[0] (an earlier version of this check)
      // misdetects whenever the FIRST entry happens to be a redacted
      // tombstone -- that carries neither `text` nor `value`, same as a
      // redacted plain-value entry -- silently dropping the whole
      // field's real comments from mention-scanning. Must check every
      // entry, not just the first.
      if (history.some(h => h.text !== undefined)) entries.push(...history);
    }
    return entries;
  }
  markCommentsRead(issueId) {
    const issue = this.findIssue(issueId);
    const comments = (issue && issue.fields.comments && issue.fields.comments.history) || [];
    if (!comments.length) return;
    const latest = latestCommentsById(comments).reduce((max, c) => Math.max(max, c.sortKey || 0), 0);
    this.setState(s => ({ commentReads: { ...s.commentReads, [issueId]: latest } }));
  }
  persistIdentities() {
    try {
      const s = this.state;
      if (!s.activeIdentityId) return;
      // GitHub-token keychain migration (tracker 46100efc): once an
      // identity's real token has been written to the OS keychain
      // (migrateGithubTokenToKeychain/onSaveGithubToken set
      // githubTokenConfigured on it), its raw githubToken is redacted
      // out of what actually reaches disk -- never written to
      // localStorage again. s.identities ITSELF (in memory) keeps the
      // real token always, for every existing reader; only this
      // serialized copy changes, so no other call site needs to know
      // about the keychain at all. Tauri-only -- outside it there's no
      // secure storage to redact TO, so a browser/widget install keeps
      // today's plain-localStorage behavior, unchanged.
      const isTauri = this.isTauriConnectorRuntime();
      const identitiesForDisk = s.identities.map(i => {
        if (!isTauri || !i.githubTokenConfigured) return i;
        const { githubToken, ...rest } = i;
        return rest;
      });
      const payload = {
        activeIdentityId: s.activeIdentityId,
        identities: identitiesForDisk, lastActiveProjectByIdentity: s.lastActiveProjectByIdentity
      };
      const payloadJson = JSON.stringify(payload);
      if (payloadJson === this._lastPersistedIdentitiesJson) return;
      this._lastPersistedIdentitiesJson = payloadJson;
      const rev = Date.now();
      this._lastKnownIdentitiesRev = Math.max(this._lastKnownIdentitiesRev || 0, rev);
      localStorage.setItem(IDENTITIES_KEY, JSON.stringify(Object.assign({}, payload, { rev })));
    } catch (e) { console.warn('[tracker] failed to save identities:', e); }
  }
  // Cosmetic/metadata prefs (column order/widths/filters, sort, wrap,
  // merge log) are keyed by projectId alone -- correct for Local Mode
  // (one browser, many unrelated projects, real durable per-project
  // prefs) but wrong for Room Scoped Widget Mode, where a project id can
  // legitimately repeat across two different rooms (more likely now that
  // Receive-a-project reuses an original id when there's no local
  // collision): without this, opening "the same" project id in a
  // different room would surprisingly inherit the first room's column
  // order/filters/etc. Composing roomId in keeps these durable PER ROOM
  // instead of flattening them onto projectId globally. A no-op in Local
  // Mode (ROOM_MODE_ROOM_ID is null there), so existing Local Mode
  // storage layout/tests are unaffected.
  storagePrefKey(id) { return ROOM_MODE_ROOM_ID ? (ROOM_MODE_ROOM_ID + ':' + id) : id; }
  columnWidthsFor(id) {
    try {
      const raw = localStorage.getItem(COLUMN_WIDTHS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      return (all && all[this.storagePrefKey(id)]) || {};
    } catch (e) { return {}; }
  }
  // Local-only field bindings (linkedSourceId/rule/ruleRows/ruleFallback)
  // -- deliberately outside the portable fieldDefs shape, see
  // LOCAL_FIELD_BINDINGS_KEY's own comment in wigwag-core.js. Loaded once
  // per project switch (localFieldBindingsFor), read through
  // effectiveFieldDefs()/effectiveDef() everywhere evaluation/rendering
  // needs a bound field's actual rule, written directly (no diffed
  // componentDidUpdate persist like columnWidths -- bindings change on
  // explicit edits only, not every render).
  localFieldBindingsFor(id) {
    try {
      const raw = localStorage.getItem(LOCAL_FIELD_BINDINGS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      return (all && all[this.storagePrefKey(id)]) || {};
    } catch (e) { return {}; }
  }
  // binding: {linkedSourceId, rule, ruleRows, ruleFallback} -- always the
  // full set (never a partial patch), since a merge here would leave
  // stale keys from a previous mode (e.g. old ruleRows surviving a switch
  // to a hand-written expression).
  //
  // A field bound before this local-only split shipped has its rule
  // embedded directly in an already-signed, portable projectHistory entry
  // -- deriveFieldDefs keeps faithfully reconstructing that forever
  // (nothing here rewrites already-shared history), so the first LOCAL
  // edit to such a field also writes ONE portable "cleanup" entry
  // stripping just the binding keys, superseding the old embedded rule
  // for every future export/hydrate. Without this, a field that happened
  // to be legacy-bound would keep leaking its old rule text on every
  // export forever, even after the user explicitly re-bound it locally --
  // silently defeating the entire point of this split for exactly the
  // fields most likely to have one already. A field that was never
  // legacy-bound (the common case going forward) needs no such entry --
  // this only fires once, the first time a field with leftover embedded
  // binding keys is touched.
  setLocalFieldBinding(colId, binding) {
    const portableDef = this.state.fieldDefs[colId];
    if (portableDef && ('rule' in portableDef || 'ruleRows' in portableDef || 'ruleFallback' in portableDef || 'linkedSourceId' in portableDef)) {
      const { rule, ruleRows, ruleFallback, linkedSourceId, ...cleaned } = portableDef;
      this.appendProjectHistory({ text: '"' + (portableDef.label || colId) + '" binding moved to local, per-device configuration', field: colId, value: cleaned });
    }
    try {
      if (!this.state.projectId) return;
      const raw = localStorage.getItem(LOCAL_FIELD_BINDINGS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      const key = this.storagePrefKey(this.state.projectId);
      all[key] = { ...(all[key] || {}), [colId]: binding };
      localStorage.setItem(LOCAL_FIELD_BINDINGS_KEY, JSON.stringify(all));
    } catch (e) { console.warn('[tracker] failed to save local field binding:', e); }
    this.setState(s => ({ localFieldBindings: { ...s.localFieldBindings, [colId]: binding } }));
  }
  // Bound-field visibility redesign: which history entry id THIS DEVICE's
  // own rule evaluation most recently wrote for a given field -- see
  // LOCAL_DERIVED_ENTRY_IDS_KEY's own comment in wigwag-core.js. Loaded
  // once per project switch (localDerivedEntryIdsFor), mirrored into
  // state for render access, written directly whenever a derived write
  // actually commits (see logDerivedChanges).
  localDerivedEntryIdsFor(id) {
    try {
      const raw = localStorage.getItem(LOCAL_DERIVED_ENTRY_IDS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      return (all && all[this.storagePrefKey(id)]) || {};
    } catch (e) { return {}; }
  }
  recordLocalDerivedEntryId(issueId, colId, entryId) {
    try {
      if (!this.state.projectId) return;
      const raw = localStorage.getItem(LOCAL_DERIVED_ENTRY_IDS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      const key = this.storagePrefKey(this.state.projectId);
      const projAll = all[key] || {};
      const issueAll = projAll[issueId] || {};
      all[key] = { ...projAll, [issueId]: { ...issueAll, [colId]: entryId } };
      localStorage.setItem(LOCAL_DERIVED_ENTRY_IDS_KEY, JSON.stringify(all));
    } catch (e) { console.warn('[tracker] failed to save local derived entry id:', e); }
    this.setState(s => ({
      localDerivedEntryIds: { ...s.localDerivedEntryIds, [issueId]: { ...(s.localDerivedEntryIds[issueId] || {}), [colId]: entryId } }
    }));
  }
  // GitHub needs no configuration at all to be reachable (anonymous
  // access, rate-limited not blocked -- same tolerance fetchGithubData/
  // resolveFetchConnector already have) -- but a brand-new install (now
  // that migrateBuiltinConnectors stopped auto-seeding anything) simply
  // has no __builtin_github row for a plain connectedSources.find(...)
  // to find. Anything that needs to treat GitHub as always-at-least-
  // minimally-reachable (liveRuleCtx's write-side gate, connectorMatches'
  // paste-time dispatch) reads THIS instead of this.state.connectedSources
  // directly -- the real list, plus the same synthetic stand-in
  // resolveFetchConnector() uses, appended only when no real github-kind
  // row exists yet. Deliberately NOT used by the Settings UI itself,
  // which must keep showing a genuinely empty list until something is
  // actually configured (Tom's own "list only configured connectors" ask).
  connectedSourcesForDispatch() {
    const connectedSources = this.state.connectedSources || [];
    return connectedSources.some(c => c.id === '__builtin_github')
      ? connectedSources
      : connectedSources.concat([this.resolveFetchConnector('__builtin_github')]);
  }
  // Context for the write-side reachability gate (computeBoundValue/
  // applyLinkedRules) AND the per-issue local-record slice -- gathered
  // once per call site rather than threading each field individually.
  liveRuleCtx(issueId) {
    return {
      connectedSources: this.connectedSourcesForDispatch(),
      tauriConnectorRuntime: this.isTauriConnectorRuntime(),
      localDerivedEntryIds: (this.state.localDerivedEntryIds && this.state.localDerivedEntryIds[issueId]) || {}
    };
  }
  // `ref`, when given, is this field's OWN current fieldRef -- only ever
  // possible for a type:'issue' field (select/multiselect can't hold a
  // pasted external link at all, see commitEdit's own type gating), and
  // only reachable when `isOverridden` is already true. Live-reported:
  // the glyph/tooltip's wording ("Overrides the linked value...")
  // implied a manual hand-edit even when what actually happened was an
  // independently-pasted link to a DIFFERENT source -- a field that's
  // schema-bound via a copy-field rule but ALSO carries its own real
  // link diverges from the rule's computed answer exactly the same way
  // a hand-edit would (fieldLocalBindState can't and shouldn't try to
  // tell those apart, see its own comment), but the two are different
  // enough in practice that the tooltip was actively misleading for the
  // link case -- confirmed via a real linked field on wigwag's own
  // tracker (#70's Remedy, independently linked to Jeera) showing this
  // exact wording despite never having been typed over.
  overrideTitle(def, ref) {
    const src = this.state.fieldDefs[def.linkedSourceId];
    const srcLabel = src ? src.label : def.linkedSourceId;
    if (ref) return "Independently linked -- not derived from " + srcLabel + "'s data";
    return "Overrides the linked value from " + srcLabel + "'s data";
  }
  // Every Activity/History-feed render prop builder (slideover, project
  // panel notes, mobile sheet -- comments and history entries alike)
  // needs a human-readable timestamp label. A new entry carries no
  // separate `time` field at all any more (Tom: "if the real ts is in
  // the sortKey, why store a formatted version at all in the file?
  // Don't do that.") -- `sortKey` (epoch ms) is already the entry's
  // real, canonical timestamp, so this derives the label fresh every
  // render straight from it, via the same formatDateLabel() convention
  // already used elsewhere (e.g. buildMergeTimelineView's own
  // fullTime) -- same hasRealSortKey guard that already exists there,
  // for a legacy/backfilled entry whose sortKey predates real epoch-ms
  // tracking (falls back to whatever's literally in `time`, which only
  // ever exists on an entry signed before this change -- a permanent
  // read-forward adapter, not a migration, same discipline as every
  // other format evolution in this file).
  timeLabelFor(entry) {
    const hasRealSortKey = !!(entry.sortKey && entry.sortKey > 946684800000);
    return hasRealSortKey ? formatDateLabel(new Date(entry.sortKey)) : (entry.time || '');
  }
  effectiveFieldDefs() { return effectiveFieldDefs(this.state.fieldDefs, this.state.localFieldBindings); }
  effectiveDef(colId) { return this.effectiveFieldDefs()[colId]; }
  persistColumnWidths() {
    try {
      if (!this.state.projectId) return;
      if (this.state.localDocLoading || this.state.roomModeBootstrapping) return;
      const raw = localStorage.getItem(COLUMN_WIDTHS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      all[this.storagePrefKey(this.state.projectId)] = this.state.columnWidths;
      const payloadJson = JSON.stringify(all);
      if (payloadJson === this._lastPersistedColumnWidthsJson) return;
      this._lastPersistedColumnWidthsJson = payloadJson;
      localStorage.setItem(COLUMN_WIDTHS_KEY, payloadJson);
    } catch (e) { console.warn('[tracker] failed to save column widths:', e); }
  }
  columnOrderFor(id) {
    try {
      const raw = localStorage.getItem(COLUMN_ORDER_KEY);
      const all = raw ? JSON.parse(raw) : {};
      return (all && all[this.storagePrefKey(id)]) || null;
    } catch (e) { return null; }
  }
  persistColumnOrder() {
    try {
      if (!this.state.projectId) return;
      if (this.state.localDocLoading || this.state.roomModeBootstrapping) return;
      const raw = localStorage.getItem(COLUMN_ORDER_KEY);
      const all = raw ? JSON.parse(raw) : {};
      all[this.storagePrefKey(this.state.projectId)] = this.state.columnOrder;
      localStorage.setItem(COLUMN_ORDER_KEY, JSON.stringify(all));
    } catch (e) { console.warn('[tracker] failed to save column order:', e); }
  }
  // Live incident (2026-09-28): hiddenFieldIds used to live INSIDE the
  // per-project doc itself, which is the one key Room Scoped Widget Mode's
  // storage shim treats as in-memory-only "room content", wiped on every
  // reload -- live-reported as "field order persists but field hiddenness
  // doesn't" (columnOrder, via COLUMN_ORDER_KEY just above, was already
  // correct). Split out into its own real, per-device key, same pattern.
  hiddenFieldIdsFor(id) {
    try {
      const raw = localStorage.getItem(HIDDEN_FIELDS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      return (all && all[this.storagePrefKey(id)]) || null;
    } catch (e) { return null; }
  }
  // A project that arrives from outside (Receive/import, or Connect
  // Remote's first pull) starts with Description and the built-in
  // Created/Updated hidden (Tom), so the table opens on the fields people
  // triage by. Per-device preference only, like any hide/show, and only
  // seeded when this device has no preference for that project yet.
  seedArrivedProjectHiddenFields(id, doc) {
    try {
      if (this.hiddenFieldIdsFor(id)) return;
      const { fieldDefs } = hydrateProject(doc.fieldDefs, doc.projectHistory || [], doc.projectNotes || '');
      const hide = ['created', 'updated'];
      const descId = Object.keys(fieldDefs || {}).find(fid => fid !== 'title' && fieldDefs[fid].type === 'text' && (fieldDefs[fid].label || '').trim().toLowerCase() === 'description');
      if (descId) hide.push(descId);
      const raw = localStorage.getItem(HIDDEN_FIELDS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      all[this.storagePrefKey(id)] = hide;
      localStorage.setItem(HIDDEN_FIELDS_KEY, JSON.stringify(all));
    } catch (e) { console.warn('[tracker] failed to seed hidden fields:', e); }
  }
  persistHiddenFieldIds() {
    try {
      if (!this.state.projectId) return;
      if (this.state.localDocLoading || this.state.roomModeBootstrapping) return;
      const raw = localStorage.getItem(HIDDEN_FIELDS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      all[this.storagePrefKey(this.state.projectId)] = this.state.hiddenFieldIds;
      localStorage.setItem(HIDDEN_FIELDS_KEY, JSON.stringify(all));
    } catch (e) { console.warn('[tracker] failed to save hidden fields:', e); }
  }
  columnFiltersFor(id) {
    try {
      const raw = localStorage.getItem(COLUMN_FILTERS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      return (all && all[this.storagePrefKey(id)]) || {};
    } catch (e) { return {}; }
  }
  persistColumnFilters() {
    try {
      if (!this.state.projectId) return;
      if (this.state.localDocLoading || this.state.roomModeBootstrapping) return;
      const raw = localStorage.getItem(COLUMN_FILTERS_KEY);
      const all = raw ? JSON.parse(raw) : {};
      all[this.storagePrefKey(this.state.projectId)] = this.state.columnFilters;
      localStorage.setItem(COLUMN_FILTERS_KEY, JSON.stringify(all));
    } catch (e) { console.warn('[tracker] failed to save column filters:', e); }
  }
  sortFor(id) {
    try {
      const raw = localStorage.getItem(SORT_KEY);
      const all = raw ? JSON.parse(raw) : {};
      return (all && all[this.storagePrefKey(id)]) || { colId: null, dir: 'asc' };
    } catch (e) { return { colId: null, dir: 'asc' }; }
  }
  persistSort() {
    try {
      if (!this.state.projectId) return;
      if (this.state.localDocLoading || this.state.roomModeBootstrapping) return;
      const raw = localStorage.getItem(SORT_KEY);
      const all = raw ? JSON.parse(raw) : {};
      all[this.storagePrefKey(this.state.projectId)] = this.state.sort;
      localStorage.setItem(SORT_KEY, JSON.stringify(all));
    } catch (e) { console.warn('[tracker] failed to save sort:', e); }
  }
  columnWrapFor(id) {
    try {
      const raw = localStorage.getItem(WRAP_KEY);
      const all = raw ? JSON.parse(raw) : {};
      return (all && all[this.storagePrefKey(id)]) || {};
    } catch (e) { return {}; }
  }
  persistColumnWrap() {
    try {
      if (!this.state.projectId) return;
      if (this.state.localDocLoading || this.state.roomModeBootstrapping) return;
      const raw = localStorage.getItem(WRAP_KEY);
      const all = raw ? JSON.parse(raw) : {};
      all[this.storagePrefKey(this.state.projectId)] = this.state.columnWrap;
      localStorage.setItem(WRAP_KEY, JSON.stringify(all));
    } catch (e) { console.warn('[tracker] failed to save wrap preferences:', e); }
  }
  toggleColumnWrap(colId) {
    this.setState(s => {
      const wrapOn = !s.columnWrap[colId];
      const next = { columnWrap: { ...s.columnWrap, [colId]: wrapOn } };
      if (!wrapOn && s.columnNoTruncate[colId]) next.columnNoTruncate = { ...s.columnNoTruncate, [colId]: false };
      return next;
    });
  }
  // A markdown column's Lines choice (tracker f900d357): 1 line, 6 lines or
  // All. Stored as the same two per-device settings it replaced (columnWrap,
  // columnNoTruncate), so earlier preferences carry over: 'one' = wrap off,
  // 'six' = wrap on, 'all' = wrap on + no truncation.
  columnLinesFor(colId) {
    if (!this.state.columnWrap[colId]) return 'one';
    return this.state.columnNoTruncate[colId] ? 'all' : 'six';
  }
  setColumnLines(colId, mode) {
    this.setState(s => ({
      columnWrap: { ...s.columnWrap, [colId]: mode !== 'one' },
      columnNoTruncate: { ...s.columnNoTruncate, [colId]: mode === 'all' }
    }));
  }
  linesChoiceProps(colId) {
    const cur = this.columnLinesFor(colId);
    const props = {};
    [['One', 'one'], ['Six', 'six'], ['All', 'all']].forEach(([k, mode]) => {
      const on = cur === mode;
      props['lines' + k + 'Checked'] = on ? 'true' : 'false';
      props['lines' + k + 'Style'] = on
        ? 'background: var(--surface); color: var(--text-primary); box-shadow: 0 1px 2px rgba(0,0,0,0.12); font-weight:600;'
        : 'background: transparent; color: var(--text-secondary);';
      props['onLines' + k] = () => this.setColumnLines(colId, mode);
    });
    return props;
  }
  // Stored per device and per project exactly like columnWrap.
  columnNoTruncateFor(id) {
    try {
      const raw = localStorage.getItem(NO_TRUNCATE_KEY);
      const all = raw ? JSON.parse(raw) : {};
      return (all && all[this.storagePrefKey(id)]) || {};
    } catch (e) { return {}; }
  }
  persistColumnNoTruncate() {
    try {
      if (!this.state.projectId) return;
      if (this.state.localDocLoading || this.state.roomModeBootstrapping) return;
      const raw = localStorage.getItem(NO_TRUNCATE_KEY);
      const all = raw ? JSON.parse(raw) : {};
      const key = this.storagePrefKey(this.state.projectId);
      if (JSON.stringify(all[key] || {}) === JSON.stringify(this.state.columnNoTruncate || {})) return;
      all[key] = this.state.columnNoTruncate;
      localStorage.setItem(NO_TRUNCATE_KEY, JSON.stringify(all));
    } catch (e) { console.warn('[tracker] failed to save no-truncation preferences:', e); }
  }
  columnShowsAllLines(colId) { return !!(this.state.columnWrap[colId] && this.state.columnNoTruncate[colId]); }
  wrapStyleFor(colId) {
    return this.state.columnWrap[colId]
      ? 'white-space:normal; overflow:visible; text-overflow:clip; word-break:break-word;'
      : 'overflow:hidden; text-overflow:ellipsis; white-space:nowrap;';
  }
  // Same "Wrap text" column-menu toggle a plain-text column already uses
  // (wrapStyleFor above). The "Wrap text" ON case still needs a real
  // multi-line clamp (markdown is block-level HTML, not a single text
  // run, so plain white-space:nowrap can't express "show up to 6 lines").
  // Live-reported (Tom): the default (not-wrapped, 1-line) case used
  // -webkit-line-clamp:1 for this too -- harmless for plain prose, but a
  // short value that renders as one atomic inline pill (an auto-linked
  // email/Matrix-id person-pill, see renderMarkdown's own email-pill
  // regex -- newly common now that bound rules can resolve to
  // source.jira?.assigneeEmail) could get a spurious "…" appended right
  // after/through the pill even when it already fit, since WebKit's
  // line-clamp ellipsis placement isn't reliable against a non-text
  // inline-flex child. Plain nowrap+text-overflow:ellipsis (the exact
  // same mechanism wrapStyleFor already uses for a plain-text column)
  // handles an atomic pill correctly -- it's either shown whole or
  // dropped for the ellipsis, never sliced through -- and is equivalent
  // to a real 1-line clamp for ordinary prose.
  // Returns a CSS class (applied alongside the base "md-body" class), not
  // inline style -- an inline overflow/ellipsis/nowrap style set on this
  // div has no effect on its rendered markdown, since renderMarkdown's
  // own HTML wraps content in a block-level <p>: the <p>'s separate box
  // is what actually overflows, and this div's overflow:hidden alone just
  // hard-clips through it with no ellipsis (confirmed live, worse yet
  // against an atomic inline pill -- renderMarkdown's own email/Matrix-id
  // auto-link, newly common now that a bound rule can resolve to
  // source.jira?.assigneeEmail -- clips straight through the pill's glyph
  // instead of showing or hiding it whole). md-body-oneline's own `p
  // { display:inline }` (see CSS) removes that inner box so the single-
  // line ellipsis is computed against this div's own, now-truly-inline
  // content instead.
  markdownClampClassFor(colId) {
    if (this.columnShowsAllLines(colId)) return 'md-body-full'; // Wrap text + No truncation: every line
    return this.state.columnWrap[colId] ? 'md-body-wrapped' : 'md-body-oneline';
  }
  connectGithubRepoIfVisible() {
    if (!this.state.githubRepo || document.hidden) return;
    this.connectGithubRepo();
  }
  // Wired to the visibilitychange listener (componentDidMount) -- a tab
  // that was hidden (so didn't poll or push, see the document.hidden
  // guards in each) catches up the moment it's visible again instead of
  // sitting stale until the next natural trigger.
  onBecameVisible() {
    this.warmProjectSummaries().catch(e => console.warn('[tracker] failed to warm project summaries:', e));
    if (!this.state.githubRepo) return;
    if (this.state.githubSyncStatus === 'disconnected') { this.connectGithubRepo(); return; }
    this.pollGithubForRemoteChanges();
    this.maybeScheduleGithubPush();
  }
  // tracker issue #77 (34dccdbb): an installed PWA (home-screen icon on
  // iOS/Android) often resumes the existing in-memory page instead of doing
  // a fresh network load, so a wigwag.html change sitting on the server
  // never reaches a long-lived instance until something forces a real
  // reload. Compares document.lastModified (what THIS instance was served
  // with) against a fresh HEAD request's Last-Modified header, rather than
  // a separately-maintained version file -- there's no build step here to
  // keep one from drifting out of sync with a real deploy, but a static
  // file host's own Last-Modified header can't lie about that. Deliberately
  // never auto-reloads -- see the banner's own onReloadForUpdate; a
  // surprise reload would blow away in-progress drafts (comment text,
  // edit-in-progress cells, etc.).
  checkForAppUpdate = async () => {
    if (location.protocol === 'file:' || (window.__TAURI__ && window.__TAURI__.core)) return;
    if (this.state.appUpdateAvailable) return;
    try {
      const res = await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' });
      const serverLastModified = res.headers.get('Last-Modified');
      if (!serverLastModified) return;
      if (new Date(serverLastModified).getTime() > new Date(document.lastModified).getTime()) {
        this.setState({ appUpdateAvailable: true });
      }
    } catch (e) { /* offline, or a network hiccup -- silently skip, try again next time */ }
  };
  // The active project (from loadProjectIndex(), including its per-tab
  // sessionStorage override) and the active identity (from loadIdentities())
  // are persisted independently and can disagree at boot -- the project
  // wins, since a per-tab override exists specifically so reloading a tab
  // doesn't jump you to a different project than the one you had open in
  // it. Only corrects state that's already wrong; every interactive switch
  // path already keeps these in sync on its own.
  reconcileActiveIdentityWithProject() {
    const project = this.state.projects.find(p => p.id === this.state.projectId);
    if (!project || !project.identityId || project.identityId === this.state.activeIdentityId) return;
    if (!this.state.identities.some(i => i.id === project.identityId)) return;
    this.state.activeIdentityId = project.identityId;
  }
  // Drives both the initial boot resolution and every popstate -- parses
  // #/project/<id>(/issue/<id>)? out of the current hash and switches
  // identity/project/issue to match. switchProject() does not itself
  // validate id against this.state.projects (it happily falls back to a
  // blank doc for an unknown one), so that check happens here, before ever
  // calling it. this._navigatingFromHistory stays true for the whole,
  // possibly-async chain (including the setState callback tail) so that
  // switchProject/switchIdentity/openSlideOver/closeSlideOver -- which each
  // write to history on a REAL, in-app navigation -- know to stay quiet
  // while this one is just replaying what the browser already decided.

  // ---- Connect a remote project (design_handoff_remote_connect) ----
  // Parses a pasted address into {host, owner, repo, branch, path}.
  // Accepts a full https URL (host/owner/repo/tree/branch/path...), an
  // SSH remote (git@host:owner/repo.git), or a bare owner/repo (host
  // assumed github.com, matching the rest of this app's GitHub-only
  // reach so far -- the grammar itself doesn't assume GitHub, nothing
  // downstream can act on a different host yet).
  parseRemoteAddress(text) {
    const t = (text || '').trim();
    if (!t) return null;
    let m = t.match(/^(?:git@|ssh:\/\/git@)([^:\/]+)[:\/]([^\/]+)\/([^\/]+?)(?:\.git)?\/?$/);
    if (m) return { host: m[1], owner: m[2], repo: m[3], branch: '', path: '' };
    m = t.match(/^https?:\/\/([^\/]+)\/([^\/]+)\/([^\/]+?)(?:\.git)?(?:\/tree\/([^\/]+)((?:\/[^\/]+)*))?\/?$/);
    if (m) return { host: m[1], owner: m[2], repo: m[3], branch: m[4] || '', path: (m[5] || '').replace(/^\//, '') };
    m = t.match(/^([\w-]+\.[\w.-]+)\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
    if (m) return { host: m[1], owner: m[2], repo: m[3], branch: '', path: '' };
    m = t.match(/^([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
    if (m) return { host: 'github.com', owner: m[1], repo: m[2], branch: '', path: '' };
    return null;
  }
  // The probe itself -- one request, with or without a token. GitHub
  // returns 404 (not 403) for a private repo a token can't see, same as
  // for one that doesn't exist at all, so both read as "refused" here;
  // an unauthenticated 200 means the repo is public (no permissions
  // object comes back without a token, so success alone is the signal).
  // Deliberately never touches a project's OWN token (githubTokenOverride)
  // -- only identity-level tokens, plus the one unauthenticated request,
  // per the handoff's own consent boundary (a credential scoped to one
  // remote is never tried against a different one).
  async probeGithubRepoAccess(owner, repo, token) {
    return probeGithubRepoAccess(owner, repo, token, fetch);
  }
  // Runs every identity's own probe plus one unauthenticated request, in
  // parallel, updating rows as each resolves rather than waiting for all
  // (rows "appear as they resolve", per the handoff). A monotonic
  // generation counter discards a stale result if the address changes
  // again before this round finishes -- kept on `this`, not state, since
  // it's pure race-guard bookkeeping, never rendered.
  runConnectRemoteProbe() {
    const parts = this.state.connectRemoteParsed;
    if (!parts) { this.setState({ connectRemoteProbeResults: null }); return; }
    const gen = (this._connectRemoteProbeGen = (this._connectRemoteProbeGen || 0) + 1);
    const identities = this.state.identities;
    const initial = identities.map(idy => ({ identityId: idy.id, status: 'pending' })).concat([{ identityId: 'public', status: 'pending' }]);
    this.setState({ connectRemoteProbeResults: initial });
    identities.forEach(idy => {
      this.probeGithubRepoAccess(parts.owner, parts.repo, idy.githubToken).then(result => {
        if (gen !== this._connectRemoteProbeGen) return;
        this.setState(s => ({ connectRemoteProbeResults: (s.connectRemoteProbeResults || []).map(r => r.identityId === idy.id ? Object.assign({}, r, result) : r) }));
      });
    });
    this.probeGithubRepoAccess(parts.owner, parts.repo, '').then(result => {
      if (gen !== this._connectRemoteProbeGen) return;
      this.setState(s => ({ connectRemoteProbeResults: (s.connectRemoteProbeResults || []).map(r => r.identityId === 'public' ? Object.assign({}, r, result) : r) }));
    });
  }
  // Reads a wigwag: link's own from=/path=/ref= into a Connect Remote
  // prefill -- structured parts directly, not round-tripped through
  // parseRemoteAddress's text-address parsing (from= is bare
  // host/owner/repo, a shape parseRemoteAddress doesn't itself accept,
  // and reconstructing a URL string from the parts we already have would
  // just be lossier than using them directly).
  connectRemotePrefillFromWigwagRef(wg) {
    if (!wg || !wg.from) return null;
    const parts = wg.from.split('/');
    if (parts.length !== 3) return null;
    const [host, owner, repo] = parts;
    return { address: wg.from, parsed: { host, owner, repo, branch: wg.ref || '', path: wg.path || '' } };
  }
  openConnectRemote(wg) {
    this._connectRemoteProbeGen = (this._connectRemoteProbeGen || 0) + 1; // orphan any still-running probe from a prior open
    const prefill = this.connectRemotePrefillFromWigwagRef(wg);
    this.setState({
      connectRemoteOpen: true, connectRemoteAddress: prefill ? prefill.address : '', connectRemoteParsed: prefill ? prefill.parsed : null, connectRemoteEditingParts: false,
      connectRemoteProbeResults: null, connectRemoteBusy: false, connectRemoteError: '',
      switcherOpen: false
    });
    if (prefill) this.runConnectRemoteProbe();
  }
  closeConnectRemote() {
    this._connectRemoteProbeGen = (this._connectRemoteProbeGen || 0) + 1;
    this.setState({ connectRemoteOpen: false });
  }
  // The probe starts on paste, not on submit -- every address edit
  // re-parses and re-probes immediately.
  onConnectRemoteAddressChange(e) {
    const value = e.target.value;
    const parsed = this.parseRemoteAddress(value);
    this.setState({ connectRemoteAddress: value, connectRemoteParsed: parsed, connectRemoteError: '' });
    if (parsed) this.runConnectRemoteProbe();
    else { this._connectRemoteProbeGen = (this._connectRemoteProbeGen || 0) + 1; this.setState({ connectRemoteProbeResults: null }); }
  }
  onConnectRemotePartChange(field, e) {
    const parsed = Object.assign({}, this.state.connectRemoteParsed, { [field]: e.target.value });
    this.setState({ connectRemoteParsed: parsed, connectRemoteError: '' });
    this.runConnectRemoteProbe();
  }
  // Derives the outcome (README's own probe-outcomes table) from the
  // current probe results -- null while still probing. Two identities
  // both able to write isn't designed upstream ("ask, but that case is
  // not designed here"); this picks the first writable one, in identity
  // order, rather than blocking on a question with no designed answer.
  // An identity with READ but not write, when nothing can write and the
  // public probe fails, isn't one of the three named outcomes either --
  // treated the same as public-readonly (lands in Shared with you) for
  // now; a specific-identity-scoped read-only landing belongs with the
  // richer first-write flow (13d), not this pass.
  connectRemoteOutcome() {
    const results = this.state.connectRemoteProbeResults;
    if (!results || !results.length) return null;
    if (results.some(r => r.status === 'pending')) return null;
    const writable = results.find(r => r.identityId !== 'public' && r.status === 'write');
    if (writable) return { kind: 'full-access', identityId: writable.identityId };
    const publicRow = results.find(r => r.identityId === 'public');
    if (publicRow && publicRow.status === 'read') return { kind: 'public-readonly' };
    const anyRead = results.find(r => r.identityId !== 'public' && r.status === 'read');
    if (anyRead) return { kind: 'public-readonly' };
    return { kind: 'no-access' };
  }
  async fetchRemoteTrackerFile(parts, token) {
    const path = (parts.path ? parts.path.replace(/\/+$/, '') + '/' : '') + 'tracker.jsonl';
    const repo = parts.owner + '/' + parts.repo;
    const result = await pullGithubFile({ fetchImpl: fetch, repo, path, branch: parts.branch, token });
    if (result.status === 'not-found') throw new Error('No tracker file found at that address (looked for ' + path + ').');
    if (result.status !== 'ok') throw new Error(result.message || ('GitHub returned an error fetching ' + path));
    return result.text;
  }
  // Attaches connection info (and, for a full-access outcome, an owning
  // identity) to a project that already exists here -- the "same UUID,
  // second address" case, reached when the fetched file's own embedded
  // id matches one we already have. Not a duplicate, not an error.
  async attachRemoteToProject(projectId, identityId, remoteFields) {
    try {
      const doc = await docStore.getDoc(projectId);
      if (!doc) return;
      Object.assign(doc, remoteFields);
      await docStore.putDoc(projectId, doc);
    } catch (e) { console.warn('[tracker] failed to attach remote to project', projectId, e); }
    if (identityId) this.setState(s => ({ projects: s.projects.map(p => p.id === projectId ? Object.assign({}, p, { identityId }) : p) }));
    if (projectId === this.state.projectId) this.setState(remoteFields);
  }
  // Materializes the fetched+parsed remote content as a project -- same
  // UUID-reuse-if-present logic as a normal file import (a project
  // already here under that id gets the content applied as an update,
  // not duplicated), plus what a plain import never needs: the winning
  // identity (full-access) and the connection's own remote fields, so
  // the result is actually CONNECTED, not just a one-off snapshot.
  async connectRemoteFinish(parsed, outcome) {
    const parts = this.state.connectRemoteParsed;
    const remoteFields = {
      githubRepo: parts.owner + '/' + parts.repo,
      githubRepoPath: (parts.path ? parts.path.replace(/\/+$/, '') + '/' : '') + 'tracker.jsonl',
      githubRepoBranch: parts.branch || ''
    };
    const identityId = outcome.kind === 'full-access' ? outcome.identityId : null;
    const match = parsed.projectId ? this.state.projects.find(m => m.id === parsed.projectId) : null;
    if (match) {
      this.confirmAction('This remote is for the project "' + match.name + '", which you already have. Connecting it will apply it as an update to that project instead of creating a new one. Continue?', () => {
        const afterSwitch = () => { this.startMerge(parsed); this.attachRemoteToProject(match.id, identityId, remoteFields); };
        if (match.id === this.state.projectId) afterSwitch(); else this.switchProject(match.id, afterSwitch);
        this.setState({ connectRemoteOpen: false, connectRemoteBusy: false });
      }, 'Continue');
      this.setState({ connectRemoteBusy: false });
      return;
    }
    const takenIds = new Set(this.state.projects.map(m => m.id));
    const finalId = (parsed.projectId && !takenIds.has(parsed.projectId)) ? parsed.projectId : crypto.randomUUID();
    const name = parsed.projectName || parts.repo;
    const doc = Object.assign({
      fieldDefs: parsed.fields || defaultFieldDefs(),
      projectHistory: parsed.projectHistory || [],
      issues: parsed.issues.map(iss => ({
        id: iss.id,
        fieldRefs: iss.fieldRefs || {}, fieldLoading: {},
        values: iss.values || {}, fields: iss.fields || {}
      })),
      columnOrder: defaultColumnOrder(),
      hiddenFieldIds: [], githubTokenOverride: '',
      projectNotes: parsed.projectNotes || '', projectComments: parsed.projectComments || []
    }, remoteFields);
    await docStore.putDoc(finalId, doc);
    this.seedArrivedProjectHiddenFields(finalId, doc);
    this.state.projects = this.state.projects.concat([{ id: finalId, name, identityId }]);
    this.setState({ connectRemoteOpen: false, connectRemoteBusy: false });
    if (identityId && identityId !== this.state.activeIdentityId) this.switchIdentity(identityId, finalId);
    else this.switchProject(finalId);
  }
  // The sheet's own Connect button -- fetches the remote's tracker file
  // using whichever identity's token the outcome resolved to (none, for
  // the public-readonly case), then hands off to connectRemoteFinish.
  onConnectRemoteConnect() {
    const outcome = this.connectRemoteOutcome();
    if (!outcome || outcome.kind === 'no-access') return;
    this.setState({ connectRemoteBusy: true, connectRemoteError: '' });
    const token = outcome.kind === 'full-access' ? ((this.state.identities.find(i => i.id === outcome.identityId) || {}).githubToken || '') : '';
    this.fetchRemoteTrackerFile(this.state.connectRemoteParsed, token).then(text => {
      const parsed = this.parseJsonl(text);
      if (!parsed.fields && !parsed.issues.length) throw new Error("That file isn't a valid tracker export.");
      this.connectRemoteFinish(parsed, outcome);
    }).catch(err => {
      this.setState({ connectRemoteBusy: false, connectRemoteError: err.message });
    });
  }

  dismissUnknownProjectState(key) {
    this.setState({ [key]: null });
    if (this.state.projectId) {
      const hash = '#/project/' + encodeURIComponent(this.state.projectId);
      if (window.location.hash !== hash) history.replaceState(null, '', hash);
    }
  }
  resolveDeepLinkFromHash(isBoot) {
    const m = /^#\/project\/([^\/]+)(?:\/issue\/([^\/]+))?$/.exec(window.location.hash);
    if (!m) return;
    const projectId = decodeURIComponent(m[1]);
    const issueId = m[2] ? decodeURIComponent(m[2]) : null;
    const project = this.state.projects.find(p => p.id === projectId);
    if (!project) {
      const reference = projectId.slice(0, 8) + (issueId ? '#' + issueId : '');
      if (isBoot) this.setState({ unknownProjectCold: { reference } });
      else this.setState({ unknownProjectNotice: { reference } });
      return;
    }
    this._navigatingFromHistory = true;
    const afterNav = () => {
      if (issueId) {
        if (this.findIssue(issueId)) this.openSlideOver(issueId);
        else this.setState({ deepLinkNotice: 'That issue link couldn\u2019t be found in this project.' });
      } else if (this.state.slideOverIssueId) {
        this.closeSlideOver();
      }
      this._navigatingFromHistory = false;
    };
    if (projectId === this.state.projectId) {
      afterNav();
    } else if (project.identityId && project.identityId !== this.state.activeIdentityId &&
        this.state.identities.some(i => i.id === project.identityId)) {
      this.switchIdentity(project.identityId, projectId, afterNav);
    } else {
      this.switchProject(projectId, afterNav);
    }
  }
  loadProjectIndex() {
    try {
      const raw = localStorage.getItem(PROJECTS_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      if (saved.activeMilestoneId) this.state.projectId = saved.activeMilestoneId;
      if (Array.isArray(saved.milestones)) this.state.projects = saved.milestones;
      if (ROOM_MODE_CAPABILITIES && Array.isArray(saved.milestones)) this._hostProjectIds = new Set(saved.milestones.map(m => m.id));
      const sessionProjectId = sessionStorage.getItem(SESSION_PROJECT_KEY);
      if (sessionProjectId && this.state.projects.some(p => p.id === sessionProjectId)) {
        this.state.projectId = sessionProjectId;
      }
    } catch (e) { console.warn('[tracker] failed to load project index:', e); }
    this.state.columnWidths = this.columnWidthsFor(this.state.projectId);
    this.state.columnWrap = this.columnWrapFor(this.state.projectId);
    this.state.columnNoTruncate = this.columnNoTruncateFor(this.state.projectId);
    this.state.columnFilters = this.columnFiltersFor(this.state.projectId);
    this.state.sort = this.sortFor(this.state.projectId);
    this.state.localFieldBindings = this.localFieldBindingsFor(this.state.projectId);
    this.state.localDerivedEntryIds = this.localDerivedEntryIdsFor(this.state.projectId);
  }
  // Room mode (tracker 37e70ad4): the project list belongs to the host
  // page, which builds it from the room -- this side never writes it.
  // A project added here (+ New project, an import, the blank one made
  // after deleting the last) or deleted here is announced instead, by
  // comparing this.state.projects with the last list the host sent
  // (_hostProjectIds). Each announcement stays pending until a host list
  // confirms it (see roomModeProjectListFromHost), so it's sent once.
  announceRoomProjectChanges() {
    const host = this._hostProjectIds || new Set();
    const adds = this._pendingProjectAdds || (this._pendingProjectAdds = new Map());
    const removes = this._pendingProjectRemoves || (this._pendingProjectRemoves = new Set());
    const here = new Set();
    for (const p of this.state.projects) {
      here.add(p.id);
      if (host.has(p.id) || adds.has(p.id)) continue;
      adds.set(p.id, p);
      window.parent.postMessage({ type: 'wigwag:project-added', projectId: p.id, name: p.name }, '*');
    }
    for (const id of host) {
      if (here.has(id) || removes.has(id)) continue;
      removes.add(id);
      window.parent.postMessage({ type: 'wigwag:project-removed', projectId: id }, '*');
    }
  }
  // The project list as the host just sent it, plus anything this side
  // announced that the host hasn't shown yet (an update can cross an
  // announcement in flight). An announcement is confirmed -- and stops
  // being added back -- the first time a host list reflects it, so a later
  // list without the project (the moderator gate rejecting it) does
  // remove it.
  roomModeProjectListFromHost(milestones) {
    this._hostProjectIds = new Set(milestones.map(m => m.id));
    const adds = this._pendingProjectAdds || new Map();
    const removes = this._pendingProjectRemoves || new Set();
    for (const id of [...adds.keys()]) if (this._hostProjectIds.has(id)) adds.delete(id);
    for (const id of [...removes]) if (!this._hostProjectIds.has(id)) removes.delete(id);
    return milestones.filter(m => !removes.has(m.id)).concat([...adds.values()]);
  }
  persistProjectIndex() {
    try {
      if (!this.state.projectId) return;
      if (ROOM_MODE_CAPABILITIES && !ROOM_MODE_CAPABILITIES.multiIdentity && this.state.activeIdentityId && this.state.projects.some(p => !p.identityId)) {
        const activeId = this.state.activeIdentityId;
        this.setState(s => ({ projects: s.projects.map(p => p.identityId ? p : Object.assign({}, p, { identityId: activeId })) }));
        return; // re-render triggers componentDidUpdate -> persistProjectIndex() again with corrected data
      }
      const payloadJson = JSON.stringify({ activeMilestoneId: this.state.projectId, milestones: this.state.projects });
      if (ROOM_MODE_CAPABILITIES) this.announceRoomProjectChanges();
      else if (payloadJson !== this._lastPersistedProjectIndexJson) {
        this._lastPersistedProjectIndexJson = payloadJson;
        localStorage.setItem(PROJECTS_KEY, payloadJson);
      }
      sessionStorage.setItem(SESSION_PROJECT_KEY, this.state.projectId);
      // Multiple independent windows (tracker: "look at two projects
      // simultaneously/on different desktops"): the OS-level window
      // title is per-window already (set at window-creation time for a
      // new window opened via the switcher's "Open in new window"), but
      // must always reflect whatever THIS window currently has open --
      // every window, including the first/main one, not just ones opened
      // via that menu. Live-reported (Tom): deduping on projectId alone
      // (an earlier version of this) missed renaming the CURRENTLY-active
      // project without switching away from it -- the id never changes,
      // so the title silently never updated. Dedupes on the computed
      // title string itself instead, so both a switch AND a rename of
      // the active project are caught, while still skipping the IPC call
      // on every unrelated render.
      if (this.isTauriWindowedRuntime()) {
        const meta = this.state.projects.find(p => p.id === this.state.projectId);
        const title = meta ? ('Wigwag — ' + meta.name) : 'Wigwag';
        // Live-reported (Tom): the name didn't show on first load, only
        // after an explicit switch/rename. Root cause -- this used to
        // mark _lastSetWindowTitle as done BEFORE the Tauri call was
        // confirmed to succeed, so if the very first attempt (the
        // earliest possible moment in boot, when the native window may
        // not be fully ready yet) failed or raced, the cache was already
        // poisoned with the correct-looking value forever, even though
        // the real native title never actually changed -- nothing would
        // ever retry it. A later switch/rename produces a genuinely
        // different title string, bypassing the poisoned cache and
        // succeeding, which is exactly the split Tom saw. Only caching
        // on CONFIRMED success means any later render recomputing the
        // same (still-not-actually-applied) title tries again instead of
        // assuming it already landed.
        if (title !== this._lastSetWindowTitle) {
          window.__TAURI__.window.getCurrentWindow().setTitle(title)
            .then(() => { this._lastSetWindowTitle = title; })
            .catch(err => console.warn('[tracker] setTitle failed:', err));
        }
      }
    } catch (e) { console.warn('[tracker] failed to save project index:', e); }
  }
  // Switches the active project. No manual "snapshot" of the OLD
  // project is needed here -- persist() already runs after every state
  // change and has been writing to the old project's own keyed slot the
  // whole time, right up until this call. Clicking the already-active row
  // just closes the dropdown without resetting anything else (filters/sort
  // shouldn't jump for a no-op click).
  // targetProjectId/after are optional, only ever passed by
  // resolveDeepLinkFromHash() -- every other call site keeps working
  // unchanged with just an id.
  switchIdentity(id, targetProjectId, after) {
    if (id === this.state.activeIdentityId) { this.setState({ switcherOpen: false }); if (after) after(); return; }
    const lastByIdentity = Object.assign({}, this.state.lastActiveProjectByIdentity, { [this.state.activeIdentityId]: this.state.projectId });
    const candidates = this.state.projects.filter(p => p.identityId === id);
    const remembered = lastByIdentity[id];
    const preferred = targetProjectId && candidates.some(p => p.id === targetProjectId) ? targetProjectId : null;
    const targetId = preferred || ((remembered && candidates.some(p => p.id === remembered)) ? remembered : (candidates[0] ? candidates[0].id : null));
    const target = this.state.identities.find(i => i.id === id);
    this._signingKey = null;
    this.setState({
      activeIdentityId: id, lastActiveProjectByIdentity: lastByIdentity, switcherOpen: false,
      identityEmail: target ? (target.email || '') : '',
      githubToken: target ? (target.githubToken || '') : '',
      ...identityProxyFieldsFrom(target),
      identityPublicKeyJwk: target ? (target.signingPublicKeyJwk || null) : null,
      identityPrivateKeyJwk: target ? (target.signingPrivateKeyJwk || null) : null,
      commentReads: this.commentReadsFor(id),
      issueSubscriptions: this.issueSubscriptionsFor(id)
    });
    this.hydrateGithubTokenFromKeychainIfNeeded(id);
    if (targetId) this.switchProject(targetId, after);
    else this.createBlankProject(this.nextUntitledProjectName(id), id).then(() => { if (after) after(); });
    this.ensureIdentity();
  }
  // Deterministic dot color per identity (reuses the existing select-field
  // color palette rather than inventing a new one) -- stable across
  // reorders since it hashes the id itself, not array position.
  identityColor(id) {
    let hash = 0;
    for (let i = 0; i < id.length; i++) { hash = (hash * 31 + id.charCodeAt(i)) | 0; }
    return PALETTE_ORDER[Math.abs(hash) % PALETTE_ORDER.length];
  }
  // The real entry point every write call site uses now (see
  // requireIdentityEmail below, which this wraps). A project's identityId
  // is "the identity I last committed with here" -- derived, never
  // assigned. No derived identity yet (a project shared with you, never
  // written to) or a derived identity that no longer matches who's
  // currently active both mean: ask once, in plain language, before the
  // write (and the separate email gate) proceed.
  requireAttribution(action) {
    const project = this.state.projects.find(p => p.id === this.state.projectId);
    if (project) {
      const needsFirst = !project.identityId;
      const needsMismatch = !needsFirst && project.identityId !== this.state.activeIdentityId;
      if (needsFirst || needsMismatch) {
        this._pendingAttributionAction = action;
        this.setState({
          attributionGateOpen: true,
          attributionGateMode: needsFirst ? 'first' : 'mismatch',
          attributionGateSelectedId: needsFirst ? (this.state.activeIdentityId || null) : project.identityId,
          attributionGateAddOpen: false, newIdentityLabelDraft: '', newIdentityEmailDraft: ''
        });
        return;
      }
    }
    this.requireIdentityEmail(action);
  }
  // Generic in-app confirm, replacing window.confirm() everywhere it was
  // used for a destructive/consequential action (tracker #149,
  // live-reported): a Matrix client typically sandboxes an embedded
  // widget's iframe without allow-modals, which makes window.confirm
  // silently no-op -- no dialog, no error, the action just never happens.
  // deleteProject's own bespoke (stricter, type-to-confirm) modal already
  // proved this pattern works; this is the same idea generalized for
  // every other confirm() call site, which only need a plain OK/Cancel.
  confirmAction(message, onConfirm, confirmLabel) {
    this.setState({ confirmDialog: { message, confirmLabel: confirmLabel || 'Confirm', onConfirm } });
  }
  selectAttributionGateIdentity(id) { this.setState({ attributionGateSelectedId: id, attributionGateAddOpen: false }); }
  openAttributionGateAdd() { this.setState({ attributionGateAddOpen: true, newIdentityLabelDraft: '', newIdentityEmailDraft: '' }); }
  cancelAttributionGate() {
    this._pendingAttributionAction = null;
    this.setState({ attributionGateOpen: false, attributionGateSelectedId: null, attributionGateAddOpen: false, activeCell: null, editDraft: '' });
  }
  // Writing the project's identityId here -- the moment a write is
  // actually confirmed -- is the ONLY place identityId is ever set after
  // creation. There is deliberately no other UI that reassigns it (no
  // "move project between identities"): this is a derivation update, not
  // a manual edit.
  confirmAttributionGate() {
    const selectedId = this.state.attributionGateSelectedId;
    if (!selectedId) return;
    const projectId = this.state.projectId;
    const target = this.state.identities.find(i => i.id === selectedId);
    const action = this._pendingAttributionAction;
    this._pendingAttributionAction = null;
    this._signingKey = null;
    this.setState(s => ({
      projects: s.projects.map(p => p.id === projectId ? Object.assign({}, p, { identityId: selectedId }) : p),
      activeIdentityId: selectedId,
      commentReads: this.commentReadsFor(selectedId),
      issueSubscriptions: this.issueSubscriptionsFor(selectedId),
      identityEmail: target ? (target.email || '') : s.identityEmail,
      githubToken: target ? (target.githubToken || '') : s.githubToken,
      jiraProxyUrl: target ? (target.jiraProxyUrl || '') : s.jiraProxyUrl,
      jiraProxySecret: target ? (target.jiraProxySecret || '') : s.jiraProxySecret,
      salesforceProxyUrl: target ? (target.salesforceProxyUrl || '') : s.salesforceProxyUrl,
      salesforceProxySecret: target ? (target.salesforceProxySecret || '') : s.salesforceProxySecret,
      githubProxyUrl: target ? (target.githubProxyUrl || '') : s.githubProxyUrl,
      githubProxySecret: target ? (target.githubProxySecret || '') : s.githubProxySecret,
      googleDriveProxyUrl: target ? (target.googleDriveProxyUrl || '') : s.googleDriveProxyUrl,
      googleDriveProxySecret: target ? (target.googleDriveProxySecret || '') : s.googleDriveProxySecret,
      pushRelayUrl: target ? (target.pushRelayUrl || '') : s.pushRelayUrl,
      pushRelaySecret: target ? (target.pushRelaySecret || '') : s.pushRelaySecret,
      identityPublicKeyJwk: target ? (target.signingPublicKeyJwk || null) : s.identityPublicKeyJwk,
      identityPrivateKeyJwk: target ? (target.signingPrivateKeyJwk || null) : s.identityPrivateKeyJwk,
      attributionGateOpen: false, attributionGateSelectedId: null
    }), () => {
      this.hydrateGithubTokenFromKeychainIfNeeded(selectedId);
      if (action) this.requireIdentityEmail(action);
    });
  }
  requireIdentityEmail(action) {
    if ((this.state.identityEmail || '').trim()) { action(); return; }
    this._pendingGatedAction = action;
    this.setState({ emailGateOpen: true, emailGateDraft: '' });
  }
  onEmailGateDraftChange(e) { this.setState({ emailGateDraft: e.target.value }); }
  cancelEmailGate() { this._pendingGatedAction = null; this.setState({ emailGateOpen: false, emailGateDraft: '', activeCell: null, editDraft: '' }); }
  submitEmailGate() {
    const email = (this.state.emailGateDraft || '').trim();
    if (!email) return;
    const action = this._pendingGatedAction;
    this._pendingGatedAction = null;
    this.setState(s => ({
      identities: s.identities.map(i => i.id === s.activeIdentityId ? Object.assign({}, i, { email }) : i),
      identityEmail: email,
      emailGateOpen: false, emailGateDraft: ''
    }));
    if (action) action();
  }
  updateActiveIdentityField(field, value, mirrorKey) {
    this.setState(s => {
      const patch = { identities: s.identities.map(i => i.id === s.activeIdentityId ? Object.assign({}, i, { [field]: value }) : i) };
      if (mirrorKey) patch[mirrorKey] = value;
      return patch;
    });
  }
  // Adds a brand-new identity with its own freshly generated ECDSA keypair
  // (same generateKey/exportKey shape as ensureIdentity(), just not shared
  // with any other identity) and switches to it. switchIdentity's own
  // project filter naturally returns no candidates for a never-seen id, so
  // this lands on the same blank-state fallback switchProject already has
  // for an unvisited project -- no special-casing needed here.
  async generateIdentityKeypair() {
    try {
      const keyPair = await crypto.subtle.generateKey(SIGN_ALG, true, ['sign', 'verify']);
      const [signingPublicKeyJwk, signingPrivateKeyJwk] = await Promise.all([
        crypto.subtle.exportKey('jwk', keyPair.publicKey),
        crypto.subtle.exportKey('jwk', keyPair.privateKey)
      ]);
      return { signingPublicKeyJwk, signingPrivateKeyJwk };
    } catch (e) {
      console.warn('[tracker] failed to generate identity keypair:', e);
      return { signingPublicKeyJwk: null, signingPrivateKeyJwk: null };
    }
  }
  async createIdentity(label, email) {
    const id = crypto.randomUUID();
    const { signingPublicKeyJwk, signingPrivateKeyJwk } = await this.generateIdentityKeypair();
    const identity = {
      id, label: (label || '').trim() || 'New identity', email: (email || '').trim(),
      githubToken: '', ...identityProxyFieldsFrom(null),
      signingPublicKeyJwk, signingPrivateKeyJwk
    };
    this.setState(s => ({ identities: s.identities.concat([identity]), addIdentityOpen: false, newIdentityLabelDraft: '', newIdentityEmailDraft: '' }));
    this.switchIdentity(id);
  }
  // Used only by the attribution gate's inline "Someone else..." bootstrap
  // -- adds the identity and pre-selects it in the gate, but deliberately
  // does NOT call switchIdentity() (that's a real navigation; this is
  // still mid-write, waiting on "Save the change").
  async createIdentityForAttributionGate(label, email) {
    const id = crypto.randomUUID();
    const { signingPublicKeyJwk, signingPrivateKeyJwk } = await this.generateIdentityKeypair();
    const identity = {
      id, label: (label || '').trim() || 'New identity', email: (email || '').trim(),
      githubToken: '', ...identityProxyFieldsFrom(null),
      signingPublicKeyJwk, signingPrivateKeyJwk
    };
    this.setState(s => ({ identities: s.identities.concat([identity]), attributionGateAddOpen: false, attributionGateSelectedId: id, newIdentityLabelDraft: '', newIdentityEmailDraft: '' }));
  }
  async switchProject(id, after) {
    if (id === this.state.projectId) { this.setState({ switcherOpen: false, unknownProjectCold: null, unknownProjectNotice: null }, after); return; }
    // Skipped while a resolveDeepLinkFromHash() run (boot or popstate) is
    // driving this switch -- the browser has already moved the history
    // pointer for us, pushing again here would corrupt the stack.
    if (!this._navigatingFromHistory) {
      const hash = '#/project/' + encodeURIComponent(id);
      if (window.location.hash !== hash) history.pushState(null, '', hash);
    }
    this._issueOpenedViaPush = false;
    // Cancel bookkeeping tied to the OLD project's GitHub connection --
    // otherwise a debounce timer armed against the old project could fire
    // a push using the NEW project's content and a stale sha.
    if (this._githubPushTimer) { clearTimeout(this._githubPushTimer); this._githubPushTimer = null; }
    this._githubFileSha = null;
    this._githubEtag = null;
    this._githubLastSyncedText = null;
    let doc = null;
    try {
      doc = await docStore.getDoc(id);
    } catch (e) { console.warn('[tracker] failed to load project', id, e); }
    if (!doc) doc = { fieldDefs: defaultFieldDefs(), issues: [], projectHistory: [], hiddenFieldIds: [], githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: '', githubTokenOverride: '', projectNotes: '', projectComments: [] };
    this._docIssuesBaseline[id] = JSON.stringify(doc.issues || []);
    this._projectSummaries[id] = buildProjectSummaryFromDoc(doc);
    const newTimestampFieldIds = ['created', 'updated'].filter(tid => !(doc.fieldDefs && doc.fieldDefs[tid]));
    const { fieldDefs: hydratedFieldDefs, projectHistory: hydratedProjectHistory, projectName: hydratedProjectName, projectNotes: hydratedProjectNotes, projectCode: hydratedProjectCode } = hydrateProject(doc.fieldDefs, doc.projectHistory || [], doc.projectNotes || '');
    const hydratedIssues = doc.issues.map(iss => hydrateIssue(iss, hydratedFieldDefs));
    const storedHiddenFieldIds = this.hiddenFieldIdsFor(id) || [];
    const hiddenFieldIds = [...storedHiddenFieldIds, ...newTimestampFieldIds.filter(tid => !storedHiddenFieldIds.includes(tid))];
    const mergeLog = await this.readMergeLog(id);
    const waitingJob = this.state.refreshJobs[id];
    const pendingMerge = (waitingJob && (waitingJob.status === 'ready' || waitingJob.status === 'partial')) ? waitingJob.preparedMerge : null;
    this.setState({
      projectId: id,
      // A real, derived field:'name' entry (tracker #149) always wins over
      // this browser's own cached milestone name -- covers the case where
      // another peer (GitHub sync, Matrix room, Connect Remote) renamed the
      // project since this browser last saw it.
      projects: this.state.projects.map(m => m.id === id && hydratedProjectName && hydratedProjectName !== m.name ? { ...m, name: hydratedProjectName } : m),
      fieldDefs: hydratedFieldDefs, projectHistory: hydratedProjectHistory, issues: hydratedIssues,
      columnOrder: reconcileColumnOrder(this.columnOrderFor(id), hydratedFieldDefs, hiddenFieldIds),
      hiddenFieldIds,
      mergeLog, pendingMerge, mergeReviewId: null, mergeReviewTimelineIssueId: null,
      githubRepo: doc.githubRepo || '', githubRepoPath: doc.githubRepoPath || 'tracker.jsonl', githubRepoBranch: doc.githubRepoBranch || '', githubTokenOverride: doc.githubTokenOverride || '',
      projectNotes: hydratedProjectNotes != null ? hydratedProjectNotes : (doc.projectNotes || ''), projectComments: doc.projectComments || [],
      projectCode: hydratedProjectCode,
      githubSyncStatus: 'disconnected', githubSyncError: '', githubLastSyncedAt: null,
      columnWidths: this.columnWidthsFor(id),
      columnWrap: this.columnWrapFor(id),
      columnNoTruncate: this.columnNoTruncateFor(id),
      localFieldBindings: this.localFieldBindingsFor(id),
      localDerivedEntryIds: this.localDerivedEntryIdsFor(id),
      // columnOrder/columnFilters/sort are cosmetic per-browser preferences
      // now (like columnWidths/columnWrap) -- they LOAD for the target
      // project rather than resetting, unlike the rest of this transient
      // UI state (menus, active/selected cell, add-item draft, slide-over)
      // plus what it implies (drag state, field-editor/color-picker modals,
      // an in-progress rename).
      settingsOpen: false, exportMenuOpen: false, proposeLayoutConfirmOpen: false, proposeLayoutForce: false, sendCopied: false, sourceViewOpen: false, issueJsonViewOpen: false, addFieldOpen: false, switcherRowContextMenu: null,
      addItemOpen: false, addItemDraft: '', filterQuery: '', widgetFilterOpen: false, jumpDismissed: false, jumpActiveIndex: 0, filterSuggestDismissed: true, filterSuggestActiveIndex: 0, sort: this.sortFor(id), sortSnapshot: computeSortSnapshot(this.sortFor(id), hydratedIssues, hydratedFieldDefs), columnFilters: this.columnFiltersFor(id),
      columnFilterExcludedIds: computeColumnFilterExcludedIds(this.columnFiltersFor(id), hydratedIssues, hydratedFieldDefs),
      draggingColId: null, dragOverColId: null, dragOverSide: null, openColMenuId: null,
      kanbanColId: null, draggingKanbanIssueId: null, dragOverKanbanOptId: null, kanbanDragGhost: null, kanbanColOverflow: {}, freezeColId: null,
      draggingRuleRowIndex: null, dragOverRuleRowIndex: null, dragOverRuleRowSide: null,
      fieldEditorColId: null, fieldEditorNewOptLabel: '', colorPickerOptIndex: null,
      fieldEditorLabelDraft: null, fieldEditorOptionLabelDrafts: {},
      ruleBuilderColId: null, ruleBuilderVisible: false,
      ruleTestIssueId: null, ruleTestLiveOverride: null, ruleTestLiveLoading: false, ruleTestLiveError: '',
      activeCell: null, selectedCell: null, editDraft: '', optionFilterQuery: '',
      slideOverIssueId: null, slideOverVisible: false, newCommentDraft: '', commentStreamDrafts: {}, editingCommentFieldId: null, editingCommentId: null, editCommentDraft: '',
      switcherOpen: false, unknownProjectCold: null, unknownProjectNotice: null,
      trackerNameEditing: false, trackerNameDraft: '',
      projectCodeEditing: false, projectCodeDraft: '', projectCodeError: '',
      projectNotesOpen: false, projectNotesVisible: false, projectNoteEditing: false, projectNoteDraft: '', projectCommentDraft: '',
      deleteProjectConfirmOpen: false, deleteProjectNameDraft: '', confirmDialog: null,
      selectedIssueIds: [], focusAnchorId: null, rowMoveAnnouncement: '', rowDrag: null,
      bulkFieldMenuOpen: false, bulkFieldMenuColId: null, bulkTextDraft: '', bulkMultiDraft: {}
    }, after);
    this.checkForNewMentions(hydratedIssues);
    this.checkForSubscribedIssueUpdates(hydratedIssues);
    // Mirrors componentDidMount's own boot-time check -- the new project
    // has its own (possibly unset) repo connection, independent of whatever
    // the old one was connected to.
    this.connectGithubRepoIfVisible();
  }
  // The only place a project row's click actually commits (the picker's
  // scope column only ever previews). A project already attributed to a
  // DIFFERENT identity than the one currently active switches identity
  // too (reusing switchIdentity's own target-project-aware signature) so
  // activeIdentityId and the project's own identityId stay in sync, same
  // invariant switchIdentity/reconcileActiveIdentityWithProject already
  // maintain everywhere else. A Shared-with-you project (no identityId)
  // never forces an identity switch -- browsing/writing to it needs none
  // upfront (see requireAttribution).
  selectSwitcherProject(project) {
    this.setState({ switcherOpen: false });
    if (project.identityId && project.identityId !== this.state.activeIdentityId) {
      this.switchIdentity(project.identityId, project.id);
    } else {
      this.switchProject(project.id);
    }
  }
  // A blank board with the same useful default columns as the seed data,
  // but no demo issues. Relies on switchProject's own "doc not found"
  // fallback to actually construct that blank shape, rather than
  // duplicating it here -- nothing is written for this id until the first
  // persist() after switching.
  openDeleteProjectConfirm() {
    this.setState({ deleteProjectConfirmOpen: true, deleteProjectNameDraft: '' });
  }
  async deleteProject() {
    const id = this.state.projectId;
    const meta = this.state.projects.find(p => p.id === id);
    if (!meta || this.state.deleteProjectNameDraft !== meta.name) return;
    // Room mode (tracker 5adde8ac): deleting is a room action -- the host
    // deletes it for everyone (moderator-gated) once announced
    // (announceRoomProjectChanges), then removes the doc itself; a
    // rejection lists it again. Nothing local to clean up first, and the
    // room never gets a replacement blank project: with none left, the
    // empty-room screen shows instead.
    if (ROOM_MODE_CAPABILITIES) {
      const remaining = this.state.projects.filter(p => p.id !== id);
      this.setState({ projects: remaining, deleteProjectConfirmOpen: false, deleteProjectNameDraft: '' });
      if (remaining.length) this.switchProject(remaining[0].id);
      return;
    }
    try { await docStore.deleteDoc(id); if (!ROOM_MODE_CAPABILITIES) this._docSyncChannel.postMessage({ type: 'doc-deleted', projectId: id }); } catch (e) { console.warn('[tracker] failed to remove project doc:', e); }
    if (!ROOM_MODE_CAPABILITIES) {
      try {
        localStorage.removeItem(this.docKey(id));
        localStorage.removeItem(mergeLogStorageKey(this.storagePrefKey(id)));
        const migrationState = await idbGetMeta('migrationState');
        if (migrationState && Object.prototype.hasOwnProperty.call(migrationState, id)) {
          delete migrationState[id];
          await idbPutMeta('migrationState', migrationState);
        }
      } catch (e) { console.warn('[tracker] failed to clean up legacy storage for deleted project:', e); }
    }
    [COLUMN_WIDTHS_KEY, COLUMN_ORDER_KEY, COLUMN_FILTERS_KEY, HIDDEN_FIELDS_KEY, SORT_KEY, WRAP_KEY, NO_TRUNCATE_KEY].forEach(key => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return;
        const all = JSON.parse(raw);
        if (all && Object.prototype.hasOwnProperty.call(all, id)) {
          delete all[id];
          localStorage.setItem(key, JSON.stringify(all));
        }
      } catch (e) { console.warn('[tracker] failed to clean up per-project prefs for key', key, e); }
    });
    const remainingProjects = this.state.projects.filter(p => p.id !== id);
    const candidates = remainingProjects.filter(p => p.identityId === this.state.activeIdentityId);
    this.setState({ projects: remainingProjects, deleteProjectConfirmOpen: false, deleteProjectNameDraft: '' });
    if (candidates.length) this.switchProject(candidates[0].id);
    else this.createBlankProject(this.nextUntitledProjectName());
  }
  nextUntitledProjectName(identityId) {
    const scopeId = identityId !== undefined ? identityId : this.state.activeIdentityId;
    const re = /^Untitled Project (\d+)$/;
    let highest = 0;
    this.state.projects.forEach(p => {
      if (p.identityId !== scopeId) return;
      const m = re.exec(p.name);
      if (m) highest = Math.max(highest, parseInt(m[1], 10));
    });
    return 'Untitled Project ' + (highest + 1);
  }
  async createBlankProject(name, identityId) {
    const id = crypto.randomUUID();
    const finalName = (name || '').trim() || 'New project';
    const fieldDefs = blankProjectFieldDefs();
    const starterHistory = this.starterFieldHistory(fieldDefs, this.displayName(), this.state.identityEmail || '');
    const nameEntry = this.buildUnsignedProjectNameEntry(finalName);
    const doc = {
      fieldDefs,
      projectHistory: starterHistory.concat([nameEntry]),
      issues: [], hiddenFieldIds: [],
      githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: '', githubTokenOverride: '',
      projectNotes: '', projectComments: []
    };
    await docStore.putDoc(id, doc);
    this.state.projects = this.state.projects.concat([{ id, name: finalName, identityId: identityId || this.state.activeIdentityId }]);
    await this.switchProject(id, () => this.signInsertedProjectHistoryEntry(id, nameEntry));
  }
  // Builds a project-name history entry the SAME shape appendProjectHistory
  // itself would produce, unsigned, WITHOUT inserting it anywhere -- for
  // callers that need it to already exist in a doc's very first write
  // (see createBlankProject/importParsedAsNewProject's own comments for
  // why a later, separate append can lose a race it must never lose).
  // Pair with signInsertedProjectHistoryEntry once switched into the
  // project, to patch a real signature on in the background.
  buildUnsignedProjectNameEntry(value) {
    return {
      id: crypto.randomUUID ? crypto.randomUUID() : 'ph-' + Date.now() + '-' + Math.random().toString(36).slice(2),
      actor: this.displayName(), email: this.state.identityEmail || '',
      text: 'Named project "' + value + '"', field: PROJECT_NAME_FIELD_ID, value,
      origin: 'authored', sortKey: this.nextSortKey(), sig: null, pubKey: null
    };
  }
  // Signs an entry already present (unsigned) in projectId's own history --
  // same background sign-then-patch as commitSignedEntry's own pattern,
  // just skipping the (already-done) insert step. Only patches if still
  // viewing the same project the entry belongs to, in case the user
  // switched away before signing finished.
  signInsertedProjectHistoryEntry(projectId, entry) {
    Promise.all([this.signPayload(signableProjectEntryPayload(projectId, entry)), this.signPayload(redactedProjectEntryPayload(projectId, entry))])
      .then(([full, redacted]) => {
        if (!full && !redacted) return;
        if (this.state.projectId !== projectId) return;
        this.setState(st => ({ projectHistory: st.projectHistory.map(h => h.id === entry.id ? { ...h, sig: { alg: JOSE_ALG_ES256, full, redacted }, pubKey: this.state.identityPublicKeyJwk } : h) }));
      });
  }
  startEditTrackerName() {
    const meta = this.state.projects.find(m => m.id === this.state.projectId);
    this.setState({ trackerNameEditing: true, trackerNameDraft: meta ? meta.name : '', switcherOpen: false });
  }
  onTrackerNameDraftChange(e) { this.setState({ trackerNameDraft: e.target.value }); }
  onTrackerNameFocus(e) { e.target.select(); }
  // Called from blur (Enter routes through e.target.blur(), same
  // convention as handleEditKey elsewhere) -- guarded on trackerNameEditing
  // so it's a no-op if already committed/cancelled.
  commitTrackerNameEdit() {
    if (!this.state.trackerNameEditing) return;
    const name = (this.state.trackerNameDraft || '').trim();
    if (!name) { this.cancelTrackerNameEdit(); return; }
    const meta = this.state.projects.find(m => m.id === this.state.projectId);
    const oldName = meta ? meta.name : '';
    this.requireAttribution(() => {
      this.setState({
        projects: this.state.projects.map(m => m.id === this.state.projectId ? { ...m, name } : m),
        trackerNameEditing: false, trackerNameDraft: ''
      });
      if (name !== oldName) this.appendProjectHistory({ text: 'Renamed project from "' + oldName + '" to "' + name + '"', field: PROJECT_NAME_FIELD_ID, value: name });
    });
  }
  cancelTrackerNameEdit() { this.setState({ trackerNameEditing: false, trackerNameDraft: '' }); }
  // Live-reported (Tom): a short, memorable project code ("SUP" rather
  // than a bare uuid prefix) -- same no-permission-gate norm as renaming
  // the project itself (requireAttribution is the only gate, same as
  // every other signed write), set from the same project panel. Empty
  // draft cancels rather than clears, same convention as
  // commitTrackerNameEdit's own "no blank name" rule -- clearing an
  // already-set code isn't offered here (not asked for; the field is
  // tombstone-capable in storage if that's ever wanted later).
  startEditProjectCode() {
    this.setState({ projectCodeEditing: true, projectCodeDraft: this.state.projectCode || '', projectCodeError: '' });
  }
  cancelEditProjectCode() { this.setState({ projectCodeEditing: false, projectCodeDraft: '', projectCodeError: '' }); }
  onProjectCodeDraftChange(e) { this.setState({ projectCodeDraft: e.target.value.toUpperCase(), projectCodeError: '' }); }
  commitProjectCodeEdit() {
    if (!this.state.projectCodeEditing) return;
    const code = (this.state.projectCodeDraft || '').trim().toUpperCase();
    if (!code) { this.cancelEditProjectCode(); return; }
    if (!isValidProjectCode(code)) {
      this.setState({ projectCodeError: '2-10 letters/numbers, starting with a letter -- no hyphens or other punctuation (same as a real Jira key).' });
      return;
    }
    const oldCode = this.state.projectCode;
    if (code === oldCode) { this.cancelEditProjectCode(); return; }
    this.requireAttribution(() => {
      this.setState({ projectCodeEditing: false, projectCodeDraft: '', projectCodeError: '' });
      this.appendProjectHistory({
        text: (oldCode ? 'Changed project code from "' + oldCode + '" to "' : 'Set project code to "') + code + '"',
        field: PROJECT_CODE_FIELD_ID, value: code
      });
    });
  }
  ensureHeaderPattern() {
    const id = this.state.projectId || '_default';
    const mount = document.querySelector('[data-testid="header-pattern-mount"]');
    if (!mount) { setTimeout(() => this.ensureHeaderPattern(), 60); return; }
    // Live-reported (Tom, 2026-10-03): crossing the mobile/desktop
    // breakpoint in either direction left the header permanently blank
    // (white) even after returning to the original viewport size. Root
    // cause: the desktop and mobile shells are two separate <sc-if>
    // branches, not one shell with CSS-hidden variants -- so toggling the
    // breakpoint destroys whichever header-pattern-mount was just filled
    // and mounts a brand new, empty one. The old guard above only tracked
    // "has the project id changed", with no way to notice the DOM node
    // itself got replaced -- it kept skipping the redraw against a
    // genuinely empty mount, in BOTH directions, since the project id
    // never actually changed. Checking the mount's own emptiness too
    // catches this with no cost on the common path (an already-filled
    // mount for an unchanged project still skips straight through).
    if (this._headerPatternProjectId === id && mount.firstChild) return;
    this._headerPatternProjectId = id;
    const { width, height, triangles } = computeHeaderMeshTriangles(id);
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    canvas.style.width = '100%'; canvas.style.height = '100%'; canvas.style.display = 'block';
    const ctx = canvas.getContext('2d');
    triangles.forEach(tri => {
      ctx.beginPath();
      ctx.moveTo(tri.points[0][0], tri.points[0][1]);
      ctx.lineTo(tri.points[1][0], tri.points[1][1]);
      ctx.lineTo(tri.points[2][0], tri.points[2][1]);
      ctx.closePath();
      ctx.fillStyle = tri.fill;
      ctx.fill();
    });
    mount.innerHTML = '';
    mount.appendChild(canvas);
  }
  // Same pattern as measureTableOverflow, one level per kanban column
  // instead of one level for the whole table -- see cornerRadius's own
  // comment (kanbanColumns build, renderVals) for why this exists.
  // kanbanColOverflow[id] means "square this column's bottom corners" --
  // true only while there's genuinely more content below the CURRENT
  // scroll position. Scrolling a column all the way to its own end (or
  // it never overflowing at all) rounds the corner back, matching
  // onKanbanColScroll's own re-measurement on every scroll tick.
  measureKanbanOverflow() {
    const bodies = document.querySelectorAll('[data-testid="kanban-col-body"]');
    if (!bodies.length) { if (Object.keys(this.state.kanbanColOverflow || {}).length) this.setState({ kanbanColOverflow: {} }); return; }
    const next = {};
    bodies.forEach(el => {
      const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      next[el.getAttribute('data-opt')] = el.scrollHeight > el.clientHeight + 1 && !atEnd;
    });
    const cur = this.state.kanbanColOverflow || {};
    const keys = Object.keys(next);
    const changed = keys.length !== Object.keys(cur).length || keys.some(k => next[k] !== cur[k]);
    if (changed) this.setState({ kanbanColOverflow: next });
  }
  maybeMeasureKanbanOverflow() {
    const s = this.state;
    const deps = [s.issues, s.filterQuery, s.columnFilters, s.columnFilterExcludedIds, s.kanbanColId, s.projectId];
    const lastDeps = this._lastMeasureKanbanOverflowDeps;
    if (lastDeps && deps.every((v, i) => v === lastDeps[i])) return;
    this._lastMeasureKanbanOverflowDeps = deps;
    this.measureKanbanOverflow();
  }
  // Only called from componentDidUpdate's own blanket fan-out -- see
  // measureTableOverflow's own comment for why this gate cannot live
  // inside that function itself (it has 4 other, non-state-driven callers).
  maybeMeasureTableOverflow() {
    const s = this.state;
    const deps = [s.issues, s.filterQuery, s.columnFilters, s.columnFilterExcludedIds, s.sort, s.columnWrap, s.columnNoTruncate, s.hiddenFieldIds, s.projectId];
    const lastDeps = this._lastMeasureOverflowDeps;
    if (lastDeps && deps.every((v, i) => v === lastDeps[i])) return;
    this._lastMeasureOverflowDeps = deps;
    this.measureTableOverflow();
  }
  // Only called from componentDidUpdate's own blanket fan-out -- see
  // measureTableOverflow's own comment for the same reasoning (this
  // gate cannot live inside measureStatusBarOverflow itself, which also
  // has non-state-driven callers: mount, resize).
  maybeMeasureStatusBarOverflow() {
    if (!this.isTauriWindowedRuntime()) return;
    const s = this.state;
    const deps = [s.installedAppVersion, s.updateCheckState, s.githubRepo, s.githubSyncStatus];
    const lastDeps = this._lastMeasureStatusBarDeps;
    if (lastDeps && deps.every((v, i) => v === lastDeps[i])) return;
    this._lastMeasureStatusBarDeps = deps;
    this.measureStatusBarOverflow();
  }
  measureStatusBarOverflow() {
    if (!this.isTauriWindowedRuntime()) return;
    const el = document.querySelector('[data-testid="status-bar-info-row"]');
    if (!el || el.offsetParent === null) return;
    const fits = el.scrollWidth <= el.clientWidth + 1;
    if (fits !== this.state.statusBarRowFits) this.setState({ statusBarRowFits: fits });
  }
  measureTableOverflow() {
    // Bottom padding only exists when the table actually scrolls, so a short
    // table sits the same distance above the add-item bar as it does below
    // the filter box. Subtracting the current spacer keeps the test stable
    // (adding the spacer can't flip the answer back).
    const el = document.querySelector('[data-testid="table-scroll-wrap"]');
    if (!el || el.offsetParent === null) return; // not actually laid out (e.g. an embedding host's iframe is still display:none) -- nothing meaningful to measure yet
    const currentSpacer = this.state.tableOverflow ? 14 : 0;
    const overflows = (el.scrollHeight - currentSpacer) > (el.clientHeight + 1);
    const patch = {};
    if (overflows !== this.state.tableOverflow) patch.tableOverflow = overflows;

    // Count rows whose bottom edge sits past the visible area. The 22px fade
    // band counts as "not visible" -- a row dissolving into it is exactly
    // the row a reader would miss. Measured with rects, not offsetTop: the
    // scroll wrap is position:static, so rows' offsetParent is an outer
    // element and offsetTop is in a different coordinate space from
    // scrollTop/clientHeight.
    const rows = el.querySelectorAll('[data-testid="row"]');
    const cutoff = el.getBoundingClientRect().bottom - 22;
    let below = 0;
    for (const r of rows) if (r.getBoundingClientRect().bottom > cutoff) below++;
    // At the very end of the scroll range nothing is below, whatever the
    // bottom spacer does to the measurement.
    const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
    if (!overflows || atEnd) below = 0;
    if (below !== this.state.rowsBelow) patch.rowsBelow = below;
    const fitting = rows.length - below;
    if (fitting !== this.state.rowsFitting) patch.rowsFitting = fitting;
    if (Object.keys(patch).length) this.setState(patch);
  }
  scrollTableToEnd() {
    const el = document.querySelector('[data-testid="table-scroll-wrap"]');
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }
  // ===== AI Access (wigwag-mcp-spec.md) =====
  // Replaces the old per-project HTTP server's ai-access:call listener --
  // same "emit a Tauri event, await a correlated command reply" bridge,
  // now carrying {kind:'hello'|'call', clientId, tool?, arguments?} from
  // the Unix socket instead of a project-scoped token+scopes (spec
  // section 6.1.1: "hello is also relayed, because the client registry
  // lives in the webview"). A thrown mcpError (reason+message) maps
  // straight onto mcp_respond's {reason,message} shape; anything else
  // thrown (a real bug, not an expected auth/validation outcome) falls
  // back to app_unresponsive rather than leaking a raw JS error reason
  // the app/sidecar protocol doesn't know about.
  mcpInitBridge() {
    if (!this.isTauriConnectorRuntime()) return;
    // The real Tauri runtime always has the event API; a partial stub (a
    // test's __TAURI__.core alone) must not make componentDidMount throw
    // here and skip everything registered after it (global shortcuts,
    // outside-click handling) -- that silently broke whole spec files.
    if (!window.__TAURI__.event || typeof window.__TAURI__.event.listen !== 'function') return;
    window.__TAURI__.event.listen('mcp:request', (event) => {
      const payload = event.payload || {};
      this.mcpHandleRequest(payload).then(result => {
        window.__TAURI__.core.invoke('mcp_respond', { requestId: payload.requestId, result, error: null });
      }).catch(err => {
        const reason = (err && err.reason) || 'app_unresponsive';
        const message = (err && err.message) || String(err);
        window.__TAURI__.core.invoke('mcp_respond', { requestId: payload.requestId, result: null, error: { reason, message } });
      });
    });
  }
  // Keeps the Rust side's project_id -> window_label registry current, so
  // an incoming tool call can prefer a window that already has the target
  // project's live state loaded (instant UI update, via the exact same
  // setState-coupled methods a human edit would use) over the headless
  // doc-level fallback a background call (nothing has it open) resolves
  // to instead. Only actually invokes when the project id genuinely
  // changed since the last call -- componentDidUpdate runs on every
  // state change, this shouldn't make a round trip on each one.
  mcpNoteActiveProject() {
    if (!this.isTauriConnectorRuntime()) return;
    if (this._lastNotedMcpProjectId === this.state.projectId) return;
    this._lastNotedMcpProjectId = this.state.projectId;
    window.__TAURI__.core.invoke('mcp_note_active_project', {
      windowLabel: window.__TAURI__.window.getCurrentWindow().label,
      projectId: this.state.projectId || null
    }).catch(() => {});
  }
  // Spec section 7's own turn-on/off rule: the socket binds once at
  // least one non-revoked AI Client exists, and unbinds once the last
  // one is revoked -- checked on every render, but only actually
  // invokes Rust when the answer genuinely changed.
  mcpSyncEnabled() {
    if (!this.isTauriConnectorRuntime()) return;
    const shouldBeEnabled = this.state.aiClients.some(c => !c.revoked);
    if (shouldBeEnabled === this._lastMcpEnabledSync) return;
    this._lastMcpEnabledSync = shouldBeEnabled;
    window.__TAURI__.core.invoke('mcp_set_enabled', { enabled: shouldBeEnabled }).then(() => {
      this.setState({ mcpEnabled: shouldBeEnabled });
    }).catch(() => {});
  }
  async mcpHandleRequest({ kind, clientId, tool, arguments: args }) {
    if (kind === 'hello') return this.mcpHandleHello(clientId);
    return this.mcpHandleCall(clientId, tool, args || {});
  }
  mcpHandleHello(clientId) {
    const client = this.state.aiClients.find(c => c.id === clientId);
    // Spec section 8.1 distinguishes "no such client" from "revoked" for
    // hello specifically (unlike `call`'s error table, section 8.2, which
    // only has client_revoked) -- unknown_client's message template
    // (wigwag-mcp-proto's ErrorReason::message) is unformatted, so the
    // full sentence is supplied here, not a substitutable detail.
    if (!client) throw mcpError('unknown_client', 'No AI client with this ID is configured in Wigwag.');
    if (client.revoked) throw mcpError('client_revoked', '');
    return { client_name: client.name };
  }
  // tool dispatch + authorization (spec section 10's ordered checks, via
  // mcpAuthorize). list_projects is the one tool scoped to the CLIENT
  // rather than a specific project (section 10 step 2). Every tool's
  // required scope is now fixed (v2, ai_access_improvements.zip: dropped
  // edit_field's old type-dependent status-vs-edit split).
  async mcpHandleCall(clientId, tool, args) {
    if (tool === 'list_projects') return this.aiListProjects(clientId);

    const projectId = args.project_id;
    if (!projectId) throw mcpError('invalid_arguments', 'project_id is required');
    const live = projectId === this.state.projectId;

    const requiredScope = AI_TOOL_SCOPES[tool] || null;
    const auth = mcpAuthorize(this.state.aiClients, this.state.aiGrants, clientId, projectId, requiredScope, Date.now());
    if (!auth.ok) {
      const detail = auth.reason === 'scope_insufficient' ? requiredScope : this.aiProjectNameFor(projectId);
      throw mcpError(auth.reason, detail);
    }

    switch (tool) {
      case 'get_fields': return this.aiGetFields(projectId, live);
      case 'list_issues': return this.aiListIssues(projectId, live, args.filters, !!args.include_comments);
      case 'get_issue': return this.aiGetIssue(projectId, live, args.issue_id);
      case 'add_comment': return this.aiAddComment(projectId, live, clientId, args.issue_id, args.text);
      case 'create_issue': return this.aiCreateIssue(projectId, live, clientId, args.title, args.href, args.fields);
      case 'edit_field': {
        const { fieldDefs } = await this.aiLoadProjectForRead(projectId, live);
        const editFieldDef = this.aiResolveFieldDef(fieldDefs, args.field);
        if (!editFieldDef) throw mcpError('not_found', 'field "' + args.field + '"');
        return this.aiEditField(projectId, live, clientId, args.issue_id, editFieldDef, args.value);
      }
      case 'delete_issue': return this.aiDeleteIssue(projectId, live, clientId, args.issue_id);
      case 'edit_schema': return this.aiEditSchema(projectId, live, clientId, args.operation, args);
      default: throw mcpError('invalid_arguments', 'Unknown tool: ' + tool);
    }
  }
  aiProjectNameFor(projectId) {
    const p = (this.state.projects || []).find(p => p.id === projectId);
    return (p && p.name) || projectId;
  }
  // Resolves a field by its real label OR its storage id (spec: every
  // write/filter input that names a field accepts either) -- label match
  // first since that's what a model actually reads off list_issues'
  // field_ids-keyed-by-label output; falls back to a direct id lookup.
  aiResolveFieldDef(fieldDefs, labelOrId) {
    if (!labelOrId) return null;
    for (const colId in fieldDefs) {
      if (fieldDefs[colId].label === labelOrId) return { colId, def: fieldDefs[colId] };
    }
    if (fieldDefs[labelOrId]) return { colId: labelOrId, def: fieldDefs[labelOrId] };
    return null;
  }
  // Loads either this.state (live) or a fresh doc fetch + hydrate
  // (headless) into one uniform {fieldDefs, issues} shape every read-only
  // handler below works from -- the one place "which source of truth"
  // gets decided, so list/get don't each re-derive it themselves.
  async aiLoadProjectForRead(projectId, live) {
    if (live) return { fieldDefs: this.state.fieldDefs, issues: this.state.issues };
    const doc = await docStore.getDoc(projectId);
    if (!doc) throw mcpError('not_found', 'project');
    const { fieldDefs } = hydrateProject(doc.fieldDefs, doc.projectHistory || [], doc.projectNotes || '');
    const issues = (doc.issues || []).map(iss => hydrateIssue(iss, fieldDefs));
    return { fieldDefs, issues };
  }
  // Spec section 9.1's output conventions, applied uniformly regardless
  // of field type -- this (not a per-type ad hoc guess at render time)
  // is what actually fixes the "[object Object]" assignee bug class for
  // MCP output specifically: a text-type field's raw value is always
  // explicitly coerced to a string or null here, never passed through an
  // object untouched.
  aiVisibleValues(fieldDefs, issue) {
    const values = {};
    const fieldIds = {};
    for (const colId in fieldDefs) {
      const def = fieldDefs[colId];
      if (def.type === 'commentStream') continue;
      const label = def.label || colId;
      fieldIds[label] = colId;
      const raw = issue.values[colId];
      if (def.type === 'select') values[label] = mcpSelectRef(raw, def);
      else if (def.type === 'multiselect') values[label] = mcpMultiSelectRefs(raw, def);
      else if (def.type === 'timestamp') values[label] = mcpIsoTimestamp(raw);
      else if (colId === 'title' || def.type === 'issue') values[label] = mcpTitleRef(raw, issue.fieldRefs && issue.fieldRefs[colId]);
      else values[label] = (raw === undefined || raw === null) ? null : String(raw);
    }
    return { values, fieldIds };
  }
  aiCommentsFor(issue) {
    const commentsField = issue.fields.comments;
    return latestCommentsById((commentsField && commentsField.history) || [])
      .filter(c => !c.redacted)
      .sort((a, b) => a.sortKey > b.sortKey ? 1 : -1)
      .map(c => ({ actor: c.actor, text: c.text, timestamp: mcpIsoTimestamp(c.sortKey) }));
  }
  async aiListProjects(clientId) {
    // Spec section 10: "Apply these checks on every call, in order: 1.
    // The client exists and is not revoked... 2. list_projects takes no
    // project; it returns the projects that have an active grant..." --
    // step 1 still applies to list_projects, it's not exempt from it.
    // Without this, a revoked client silently got an empty list instead
    // of client_revoked, while every other tool correctly rejected it --
    // reported live via Claude desktop testing.
    const client = this.state.aiClients.find(c => c.id === clientId);
    if (!client || client.revoked) throw mcpError('client_revoked', '');
    const nowMs = Date.now();
    const projects = (this.state.projects || [])
      .map(p => {
        const grant = mcpActiveGrant(this.state.aiGrants, clientId, p.id);
        if (!mcpGrantIsLive(grant, nowMs)) return null;
        const scopes = ['read'].concat(AI_SCOPE_DEFS.filter(d => grant.scopes[d.id]).map(d => d.id));
        return { id: p.id, name: p.name, scopes, expires_at: mcpIsoTimestamp(grant.expiresAt) };
      })
      .filter(Boolean);
    return { projects };
  }
  async aiGetFields(projectId, live) {
    const { fieldDefs } = await this.aiLoadProjectForRead(projectId, live);
    const fields = [];
    for (const colId in fieldDefs) {
      const def = fieldDefs[colId];
      if (def.type === 'commentStream') continue;
      const field = { id: colId, label: def.label || colId, type: def.type };
      if (def.type === 'select' || def.type === 'multiselect') field.options = (def.options || []).map(o => ({ id: o.id, label: o.label }));
      fields.push(field);
    }
    return { fields };
  }
  async aiListIssues(projectId, live, filters, includeComments) {
    const { fieldDefs, issues } = await this.aiLoadProjectForRead(projectId, live);
    const visible = issues.filter(iss => !issueIsDeleted(iss) && mcpIssueMatchesFilters(iss, fieldDefs, filters, this.aiResolveFieldDef.bind(this)));
    return {
      issues: visible.map(iss => {
        const { values, fieldIds } = this.aiVisibleValues(fieldDefs, iss);
        const out = { id: iss.id, fields: values, field_ids: fieldIds };
        if (includeComments) out.comments = this.aiCommentsFor(iss);
        return out;
      })
    };
  }
  async aiGetIssue(projectId, live, issueId) {
    if (!issueId) throw mcpError('invalid_arguments', 'issue_id is required');
    const { fieldDefs, issues } = await this.aiLoadProjectForRead(projectId, live);
    const issue = issues.find(i => i.id === issueId);
    if (!issue || issueIsDeleted(issue)) throw mcpError('not_found', 'issue "' + issueId + '"');
    const { values, fieldIds } = this.aiVisibleValues(fieldDefs, issue);
    return { id: issue.id, fields: values, field_ids: fieldIds, comments: this.aiCommentsFor(issue) };
  }
  // The one write path every AI-access mutation funnels through --
  // resolves the identity that OWNS the project (not this.state's active
  // one, since a headless call may target a project this window has
  // never opened), builds a fully-signed entry up front (no optimistic-
  // unsigned flash the way a human edit gets -- there's no interactive UI
  // watching to show one to), then applies it either straight to
  // this.state (live -- the same window already showing this project
  // updates immediately, through the exact state shape a human edit would
  // produce) or straight to the stored doc (headless, via docStore).
  // kind is 'comment' (fieldId='comments', entry carries `text`) or
  // 'field' (entry carries `value`) -- the two real shapes every existing
  // write path in this app already uses (addCommentStreamEntry/
  // appendSignedHistory), reused here unmodified.
  async aiResolveAssistant(projectId) {
    const owner = resolveProjectOwner(projectId, this.state.activeIdentityId);
    if (!owner) throw new Error('Could not resolve an identity for this project');
    if (!owner.identity.email || !owner.identity.email.trim()) {
      throw new Error('This project\'s identity has no email configured -- set one before enabling AI access');
    }
    return owner;
  }
  async aiSignEntry(entryBase, payloadStr, owner) {
    const sig = owner.identity.signingPrivateKeyJwk ? await aiSignPayload(owner.identity.signingPrivateKeyJwk, payloadStr) : null;
    return { ...entryBase, sig, pubKey: sig ? (owner.identity.signingPublicKeyJwk || null) : null };
  }
  // Resolves the client's own name for the `via` field (spec section 11:
  // "New via field: {kind:'ai', client_id, client_name}") -- separate
  // from `actor`, which stays the human identity that OWNS the grant
  // (aiAssistantLabel(owner.identity), unchanged), since a write is
  // attributed to the PERSON for every existing display purpose, with
  // `via` as the new, additional "which AI client actually made this
  // edit" provenance the UI can show distinctly.
  aiClientName(clientId) {
    const client = this.state.aiClients.find(c => c.id === clientId);
    return (client && client.name) || clientId;
  }
  // Appends a field-value entry (comments included, fieldId='comments')
  // to one issue, live or headless, re-deriving values/fieldRefs/deleted
  // for a real field but not for a comment (addCommentStreamEntry's own
  // insertUnsigned never re-derives either -- a comment isn't a value).
  async aiAppendFieldEntry(projectId, live, issueId, colId, entryShape, owner, isComment, via) {
    const actor = aiAssistantLabel(owner.identity);
    if (live) {
      const entryBase = { id: crypto.randomUUID(), actor, sortKey: this.nextSortKey(), via, ...entryShape };
      const payloadStr = isComment ? signableCommentEntryPayload(issueId, entryBase) : signableEntryPayload(issueId, entryBase);
      const entry = await this.aiSignEntry(entryBase, payloadStr, owner);
      this.setState(st => ({
        issues: st.issues.map(iss => {
          if (iss.id !== issueId) return iss;
          const fields = { ...iss.fields, [colId]: { history: [...((iss.fields[colId] && iss.fields[colId].history) || []), entry] } };
          if (isComment) return { ...iss, fields };
          const withFields = { ...iss, fields };
          return { ...withFields, values: deriveIssueValues(withFields, st.fieldDefs), fieldRefs: deriveIssueFieldRefs(withFields, st.fieldDefs), deleted: issueIsDeleted(withFields) };
        })
      }));
      return entry;
    }
    const doc = await docStore.getDoc(projectId);
    if (!doc) throw mcpError('not_found', 'project');
    const issue = (doc.issues || []).find(i => i.id === issueId);
    if (!issue) throw mcpError('not_found', 'issue "' + issueId + '"');
    const entryBase = { id: crypto.randomUUID(), actor, sortKey: nextSortKeyForDoc(doc), via, ...entryShape };
    const payloadStr = isComment ? signableCommentEntryPayload(issueId, entryBase) : signableEntryPayload(issueId, entryBase);
    const entry = await this.aiSignEntry(entryBase, payloadStr, owner);
    issue.fields = issue.fields || {};
    issue.fields[colId] = { history: [...((issue.fields[colId] && issue.fields[colId].history) || []), entry] };
    await docStore.putDoc(projectId, doc);
    return entry;
  }
  async aiAddComment(projectId, live, clientId, issueId, text) {
    if (!issueId) throw mcpError('invalid_arguments', 'issue_id is required');
    const trimmed = (text || '').trim();
    if (!trimmed) throw mcpError('invalid_arguments', 'text is required');
    const owner = await this.aiResolveAssistant(projectId);
    const via = { kind: 'ai', client_id: clientId, client_name: this.aiClientName(clientId) };
    await this.aiAppendFieldEntry(projectId, live, issueId, 'comments', { text: trimmed }, owner, true, via);
    await this.aiLogAccessEvent(projectId, live, owner, '"' + this.aiClientName(clientId) + '" (via ' + aiAssistantLabel(owner.identity) + ') commented on an issue');
    return { ok: true };
  }
  // editFieldDef ({colId,def}) is already resolved and its scope already
  // authorized by mcpHandleCall (the field's type decides status-vs-edit,
  // spec section 9.8) -- this just performs the write.
  async aiEditField(projectId, live, clientId, issueId, editFieldDef, value) {
    if (!issueId) throw mcpError('invalid_arguments', 'issue_id is required');
    const { colId, def } = editFieldDef;
    const shapedValue = (def.type === 'select' || def.type === 'multiselect') ? this.aiResolveWriteValue(value, def) : value;
    const owner = await this.aiResolveAssistant(projectId);
    const via = { kind: 'ai', client_id: clientId, client_name: this.aiClientName(clientId) };
    await this.aiAppendFieldEntry(projectId, live, issueId, colId, { value: shapedValue }, owner, false, via);
    await this.aiLogAccessEvent(projectId, live, owner, '"' + this.aiClientName(clientId) + '" (via ' + aiAssistantLabel(owner.identity) + ') edited "' + (def.label || colId) + '"');
    const { fieldDefs, issues } = await this.aiLoadProjectForRead(projectId, live);
    const issue = issues.find(i => i.id === issueId);
    const { values, fieldIds } = this.aiVisibleValues(fieldDefs, issue);
    return { id: issue.id, fields: values, field_ids: fieldIds };
  }
  // v2 (ai_access_improvements.zip): the 'delete' scope's own tool.
  // Writes the exact same tombstone the UI's own delete button writes
  // (appendSignedHistory(id, {field: ISSUE_DELETED_FIELD_ID, value:
  // true}), src/wigwag-app.js:9057) via aiAppendFieldEntry -- idempotent
  // on an already-deleted issue, since appending another tombstone
  // entry under the append-only "latest wins" model is harmless.
  async aiDeleteIssue(projectId, live, clientId, issueId) {
    if (!issueId) throw mcpError('invalid_arguments', 'issue_id is required');
    const owner = await this.aiResolveAssistant(projectId);
    const via = { kind: 'ai', client_id: clientId, client_name: this.aiClientName(clientId) };
    await this.aiAppendFieldEntry(projectId, live, issueId, ISSUE_DELETED_FIELD_ID, { value: true }, owner, false, via);
    await this.aiLogAccessEvent(projectId, live, owner, '"' + this.aiClientName(clientId) + '" (via ' + aiAssistantLabel(owner.identity) + ') deleted an issue');
    return { ok: true };
  }
  // A select/multiselect write may name an option by its real label
  // (case-insensitive) or its storage id (spec section 9.8) -- resolves
  // to the id form every other write path in this app expects. Reported
  // live: a value matching no option used to pass through unchanged
  // instead of being rejected, permanently writing garbage into the
  // signed history -- the read side then disguised it as real by
  // copying the bad value into both id and label (mcpSelectRef/
  // mcpMultiSelectRefs' own fix, below, addresses that half). Now a
  // value matching nothing is a hard invalid_arguments, naming the
  // field and listing its real options, thrown before any write
  // happens -- callers (aiEditField, aiCreateIssue) must resolve every
  // select/multiselect value before writing anything else so a bad
  // value fails the whole call, not just that one field.
  aiResolveWriteValue(value, def) {
    if (value === null || value === undefined) return null;
    const options = def.options || [];
    const resolveOne = v => {
      const byId = options.find(o => o.id === v);
      if (byId) return byId.id;
      const lower = String(v).toLowerCase();
      const byLabel = options.find(o => String(o.label).toLowerCase() === lower);
      return byLabel ? byLabel.id : undefined;
    };
    const fail = badValue => {
      const label = def.label || 'Field';
      const valid = options.map(o => o.label).join(', ');
      throw mcpError('invalid_arguments', label + ' must be one of: ' + valid + ' (got "' + badValue + '")');
    };
    if (def.type === 'multiselect') {
      const arr = Array.isArray(value) ? value : [value];
      return arr.map(v => {
        const resolved = resolveOne(v);
        if (resolved === undefined) fail(v);
        return resolved;
      });
    }
    const resolved = resolveOne(value);
    if (resolved === undefined) fail(value);
    return resolved;
  }
  async aiCreateIssue(projectId, live, clientId, title, href, fieldsMap) {
    const trimmed = (title || '').trim();
    if (!trimmed) throw mcpError('invalid_arguments', 'title is required');
    const { fieldDefs } = await this.aiLoadProjectForRead(projectId, live);
    // Resolve + validate every explicit field value BEFORE creating
    // anything. aiResolveWriteValue throws invalid_arguments on a
    // select/multiselect value matching no option -- that has to fail
    // the whole call with nothing written, not leave a half-created
    // issue (title already set) behind a thrown error.
    const resolvedFields = [];
    const explicitKeys = new Set();
    if (fieldsMap && typeof fieldsMap === 'object') {
      for (const key in fieldsMap) {
        const resolved = this.aiResolveFieldDef(fieldDefs, key);
        if (!resolved || resolved.colId === 'title') continue;
        const v = (resolved.def.type === 'select' || resolved.def.type === 'multiselect') ? this.aiResolveWriteValue(fieldsMap[key], resolved.def) : fieldsMap[key];
        resolvedFields.push({ colId: resolved.colId, value: v });
        explicitKeys.add(resolved.colId);
      }
    }
    const owner = await this.aiResolveAssistant(projectId);
    const via = { kind: 'ai', client_id: clientId, client_name: this.aiClientName(clientId) };
    const id = crypto.randomUUID();
    if (live) {
      this.setState(st => ({ issues: [...st.issues, { id, fieldRefs: {}, fieldLoading: {}, values: this.buildDefaultValues(), fields: {} }] }));
    } else {
      const doc = await docStore.getDoc(projectId);
      if (!doc) throw mcpError('not_found', 'project');
      doc.issues = [...(doc.issues || []), { id, fieldRefs: {}, fieldLoading: {}, fields: {} }];
      await docStore.putDoc(projectId, doc);
    }
    // A plain string title, or {title,href} when a link was given --
    // deriveIssueValues/deriveIssueFieldRefs unwrap that into
    // issue.values.title (plain string) + issue.fieldRefs.title ({href})
    // on the next read, the same shape any other linked title already
    // uses (spec section 9.7's optional href).
    const titleValue = href ? { title: trimmed, href } : trimmed;
    await this.aiAppendFieldEntry(projectId, live, id, 'title', { value: titleValue }, owner, false, via);
    // Mirrors createIssueFromText's own defaulting loop (the human
    // "add item" path) -- without this, a configured field default
    // (e.g. Priority defaulting to P2) silently never applied to an
    // AI-created issue, unlike every other way of creating one.
    // buildDefaultValues() (used for the live path's initial render)
    // only builds an empty-shape placeholder -- it has nothing to do
    // with a field's actual configured defaultValue.
    for (const colId in fieldDefs) {
      if (colId === 'title' || explicitKeys.has(colId)) continue;
      const def = fieldDefs[colId];
      if (!def.defaultValue) continue;
      await this.aiAppendFieldEntry(projectId, live, id, colId, { value: def.defaultValue }, owner, false, via);
    }
    for (const { colId, value } of resolvedFields) {
      await this.aiAppendFieldEntry(projectId, live, id, colId, { value }, owner, false, via);
    }
    await this.aiLogAccessEvent(projectId, live, owner, '"' + this.aiClientName(clientId) + '" (via ' + aiAssistantLabel(owner.identity) + ') created a new issue');
    const { fieldDefs: finalDefs, issues } = await this.aiLoadProjectForRead(projectId, live);
    const issue = issues.find(i => i.id === id);
    const { values, fieldIds } = this.aiVisibleValues(finalDefs, issue);
    return { id: issue.id, fields: values, field_ids: fieldIds };
  }
  // Project-level audit entry -- same appendProjectHistory shape/signing
  // every settings toggle already produces (e.g. setFieldColorGrade's own
  // one-liner), reused here instead of a second writer, so it renders via
  // the exact same grey-dot/italic history-row convention with no new
  // template code. Live path reuses appendProjectHistory directly (it
  // already targets this.state.projectId, which the caller has already
  // confirmed equals the target project); headless builds the equivalent
  // entry by hand against the fetched doc.
  async aiLogAccessEvent(projectId, live, owner, text) {
    if (live) { this.appendProjectHistory({ text }); return; }
    const doc = await docStore.getDoc(projectId);
    if (!doc) return;
    const entryBase = { id: crypto.randomUUID(), actor: aiAssistantLabel(owner.identity), email: owner.identity.email || '', text, field: null, value: undefined, origin: 'authored', sortKey: nextSortKeyForDoc(doc) };
    const entry = await this.aiSignEntry(entryBase, signableProjectEntryPayload(projectId, entryBase), owner);
    doc.projectHistory = [...(doc.projectHistory || []), entry];
    await docStore.putDoc(projectId, doc);
  }
  // v2 (ai_access_improvements.zip): the 'schema' scope's own writer.
  // Schema lives in projectHistory (fieldDefs is DERIVED from it, see
  // deriveFieldDefs/appendProjectHistory, src/wigwag-app.js:4493), not
  // per-issue fields like every other AI write this session -- mirrors
  // appendProjectHistory's own live-path mechanics (re-derive fieldDefs
  // after inserting) and aiLogAccessEvent's headless pattern, but
  // carries a real field/value (the new/updated field definition)
  // instead of just a log line.
  async aiAppendProjectFieldEntry(projectId, live, colId, value, owner, via) {
    const actor = aiAssistantLabel(owner.identity);
    if (live) {
      const entryBase = { id: crypto.randomUUID(), actor, email: owner.identity.email || '', field: colId, value, origin: 'authored', via, sortKey: this.nextSortKey() };
      const entry = await this.aiSignEntry(entryBase, signableProjectEntryPayload(projectId, entryBase), owner);
      this.setState(st => {
        const projectHistory = [...st.projectHistory, entry];
        return { projectHistory, fieldDefs: deriveFieldDefs(projectHistory) };
      });
      return entry;
    }
    const doc = await docStore.getDoc(projectId);
    if (!doc) throw mcpError('not_found', 'project');
    const entryBase = { id: crypto.randomUUID(), actor, email: owner.identity.email || '', field: colId, value, origin: 'authored', via, sortKey: nextSortKeyForDoc(doc) };
    const entry = await this.aiSignEntry(entryBase, signableProjectEntryPayload(projectId, entryBase), owner);
    doc.projectHistory = [...(doc.projectHistory || []), entry];
    await docStore.putDoc(projectId, doc);
    return entry;
  }
  async aiEditSchema(projectId, live, clientId, operation, args) {
    const owner = await this.aiResolveAssistant(projectId);
    const via = { kind: 'ai', client_id: clientId, client_name: this.aiClientName(clientId) };
    if (operation === 'add_field') return this.aiSchemaAddField(projectId, live, owner, via, args);
    if (operation === 'add_option') return this.aiSchemaAddOption(projectId, live, owner, via, args);
    throw mcpError('invalid_arguments', 'Unknown edit_schema operation "' + operation + '" -- must be "add_field" or "add_option"');
  }
  // v1 (ai_access_improvements.zip): edit_schema is deliberately scoped
  // to these two additive operations only -- delete_field, remove_option,
  // rename_field, rename_option and set_default_value are explicitly
  // excluded for now (destructive or lower-value for the "let the AI
  // extend my schema" use case this scope name suggests), not silently
  // dropped; can be added as new operations later without restructuring
  // this dispatch.
  async aiSchemaAddField(projectId, live, owner, via, args) {
    const label = String(args.label || '').trim();
    if (!label) throw mcpError('invalid_arguments', 'label is required');
    const type = args.type;
    if (!AI_SCHEMA_FIELD_TYPES.includes(type)) {
      throw mcpError('invalid_arguments', 'type must be one of: ' + AI_SCHEMA_FIELD_TYPES.join(', ') + ' (got "' + type + '")');
    }
    const { fieldDefs } = await this.aiLoadProjectForRead(projectId, live);
    const colId = newFieldId(type, label, Object.keys(fieldDefs));
    let options;
    if (type === 'select' || type === 'multiselect') {
      options = [];
      const usedIds = [];
      for (const raw of (Array.isArray(args.options) ? args.options : [])) {
        const optLabel = String(raw || '').trim();
        if (!optLabel) continue;
        const optId = newOptionId(optLabel, usedIds);
        usedIds.push(optId);
        options.push({ id: optId, label: optLabel, color: 'gray', emoji: '' });
      }
    }
    const definition = { label, type, options };
    await this.aiAppendProjectFieldEntry(projectId, live, colId, definition, owner, via);
    await this.aiLogAccessEvent(projectId, live, owner, '"' + via.client_name + '" (via ' + aiAssistantLabel(owner.identity) + ') created field "' + label + '"');
    const field = { id: colId, label, type };
    if (options) field.options = options.map(o => ({ id: o.id, label: o.label }));
    return field;
  }
  async aiSchemaAddOption(projectId, live, owner, via, args) {
    const label = String(args.label || '').trim();
    if (!label) throw mcpError('invalid_arguments', 'label is required');
    const { fieldDefs } = await this.aiLoadProjectForRead(projectId, live);
    const resolved = this.aiResolveFieldDef(fieldDefs, args.field);
    if (!resolved || (resolved.def.type !== 'select' && resolved.def.type !== 'multiselect')) {
      throw mcpError('not_found', 'select/multiselect field "' + args.field + '"');
    }
    const optId = newOptionId(label, (resolved.def.options || []).map(o => o.id));
    const options = [...(resolved.def.options || []), { id: optId, label, color: args.color || 'gray', emoji: '' }];
    const definition = { ...resolved.def, options };
    await this.aiAppendProjectFieldEntry(projectId, live, resolved.colId, definition, owner, via);
    await this.aiLogAccessEvent(projectId, live, owner, '"' + via.client_name + '" (via ' + aiAssistantLabel(owner.identity) + ') added option "' + label + '" to "' + (resolved.def.label || resolved.colId) + '"');
    return { id: resolved.colId, label: resolved.def.label || resolved.colId, type: resolved.def.type, options: options.map(o => ({ id: o.id, label: o.label })) };
  }
  // ----- Settings > AI Clients (spec section 12.1) -----
  // Client/grant state lives entirely in this.state (loaded once at
  // boot, loadAiClients()) -- no Rust round trip needed to know the
  // current state, unlike the old per-project HTTP design's Rust-owned
  // AiAccessState; mcpSyncEnabled() is the only thing that still talks to
  // Rust, and only to bind/unbind the socket when the clients list
  // itself changes.
  addAiClient() {
    const name = (this.state.aiClientNewName || '').trim();
    if (!name) return;
    const client = { id: mcpGenClientId(), name, createdAt: Date.now(), revoked: false };
    this.setState(s => ({ aiClients: [...s.aiClients, client], aiClientNewName: '' }));
  }
  renameAiClient(clientId, name) {
    const trimmed = (name || '').trim();
    if (!trimmed) return;
    this.setState(s => ({ aiClients: s.aiClients.map(c => c.id === clientId ? { ...c, name: trimmed } : c) }));
  }
  // Revoking also revokes every one of this client's grants immediately
  // (spec section 12.1: "Revoking a client also revokes all its grants
  // immediately") -- a client row disappearing from a project's "Share
  // with AI" list is the user-visible confirmation that already happened.
  revokeAiClient(clientId) {
    const nowMs = Date.now();
    this.setState(s => ({
      aiClients: s.aiClients.map(c => c.id === clientId ? { ...c, revoked: true } : c),
      aiGrants: s.aiGrants.map(g => g.clientId === clientId && !g.revokedAt ? { ...g, revokedAt: nowMs } : g)
    }));
  }
  // Resolves the real, installed sidecar path once per app session (spec
  // section 12.1: "Resolve the real sidecar path at runtime rather than
  // hardcoding it.") via a dedicated Rust command (current_exe()'s own
  // directory is where Tauri's externalBin convention installs it,
  // alongside the main binary) -- fetched once at componentDidMount,
  // same convention as installedAppVersion just above it, so every
  // render reads a plain state value rather than juggling a promise.
  fetchAiSidecarPath() {
    if (!this.isTauriConnectorRuntime()) return;
    window.__TAURI__.core.invoke('mcp_sidecar_path').then(path => this.setState({ aiSidecarPath: path })).catch(() => {});
  }
  aiClientConfigSnippet(client) {
    return JSON.stringify({
      mcpServers: { wigwag: { command: this.state.aiSidecarPath || '<wigwag-mcp path>', args: ['--client', client.id] } }
    }, null, 2);
  }
  copyAiClientConfig(client) {
    navigator.clipboard.writeText(this.aiClientConfigSnippet(client)).then(() => {
      this.setState({ aiClientConfigCopyLabel: 'Copied' });
      setTimeout(() => this.setState({ aiClientConfigCopyLabel: 'Copy' }), 1200);
    });
  }
  // Render-props for Settings > AI Clients -- gated on
  // isTauriConnectorRuntime() the same way Connected Sources' own
  // Tauri-only affordances are (nav entry always visible, controls
  // replaced by an explanatory note outside the desktop app).
  buildAiClientsSettingsPanel() {
    const s = this.state;
    const isTauri = this.isTauriConnectorRuntime();
    const nowMs = Date.now();
    return {
      isTauri,
      newName: s.aiClientNewName,
      onNewNameChange: e => this.setState({ aiClientNewName: e.target.value }),
      onAdd: () => this.addAiClient(),
      // Revoked is permanent (no un-revoke/reactivate path, spec section
      // 12.1) -- once revoked, a client row has nothing further anyone
      // can do with it, so it drops out of the list entirely rather than
      // sitting there inert forever.
      clients: s.aiClients.filter(c => !c.revoked).map(c => {
        const grantCount = s.aiGrants.filter(g => g.clientId === c.id && mcpGrantIsLive(g, nowMs)).length;
        return {
          id: c.id,
          name: c.name,
          // Spec 12.1 also asks for "whether currently connected" -- not
          // meaningful under this architecture's own v1 simplification
          // (the sidecar connects fresh per tool call, not a persistent
          // session, so there's no live connection state to show here).
          createdLabel: 'Added ' + new Date(c.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
          projectCountLabel: grantCount + ' project' + (grantCount === 1 ? '' : 's') + ' shared',
          configSnippet: this.aiClientConfigSnippet(c),
          copyLabel: s.aiClientConfigCopyLabel,
          onCopy: () => this.copyAiClientConfig(c),
          onRename: e => this.renameAiClient(c.id, e.target.value),
          onRevoke: () => this.revokeAiClient(c.id)
        };
      })
    };
  }
  // ----- Project panel: Share with AI (spec section 12.2) -----
  openShareWithAiDialog() {
    const firstActive = this.state.aiClients.find(c => !c.revoked);
    this.setState({
      aiShareClientId: firstActive ? firstActive.id : '',
      aiShareScopes: { comment: true, edit: true, delete: false, schema: false },
      aiShareDurationMs: AI_GRANT_DEFAULT_MS
    });
  }
  createAiGrant() {
    const { projectId, aiShareClientId, aiShareScopes, aiShareDurationMs } = this.state;
    if (!projectId || !aiShareClientId) return;
    const durationMs = Math.min(Math.max(aiShareDurationMs || AI_GRANT_DEFAULT_MS, 60000), AI_GRANT_MAX_MS);
    const grant = {
      id: crypto.randomUUID(), clientId: aiShareClientId, projectId,
      scopes: { ...aiShareScopes }, createdAt: Date.now(), expiresAt: Date.now() + durationMs, revokedAt: null
    };
    this.setState(s => ({
      // One live grant per (client, project) -- creating a new one
      // replaces rather than stacks, same "re-sharing overwrites" model
      // the old per-project toggle already had.
      aiGrants: [...s.aiGrants.filter(g => !(g.clientId === aiShareClientId && g.projectId === projectId)), grant]
    }));
    this.appendProjectHistory({ text: 'AI access granted to "' + this.aiClientName(aiShareClientId) + '" -- scope: ' + Object.keys(aiShareScopes).filter(k => aiShareScopes[k]).join(', ') + ' · expires ' + this.timeLabelFor({ sortKey: grant.expiresAt }) });
  }
  revokeAiGrant(grantId) {
    const nowMs = Date.now();
    const grant = this.state.aiGrants.find(g => g.id === grantId);
    this.setState(s => ({ aiGrants: s.aiGrants.map(g => g.id === grantId ? { ...g, revokedAt: nowMs } : g) }));
    if (grant) this.appendProjectHistory({ text: 'AI access revoked for "' + this.aiClientName(grant.clientId) + '"' });
  }
  buildShareWithAiPanel() {
    const s = this.state;
    const isTauri = this.isTauriConnectorRuntime();
    const nowMs = Date.now();
    const activeClients = s.aiClients.filter(c => !c.revoked);
    const projectId = s.projectId;
    const activeGrants = s.aiGrants.filter(g => g.projectId === projectId && mcpGrantIsLive(g, nowMs));
    return {
      isTauri,
      hasClients: activeClients.length > 0,
      clientOptions: activeClients.map(c => ({ id: c.id, label: c.name })),
      selectedClientId: s.aiShareClientId,
      onSelectClient: e => this.setState({ aiShareClientId: e.target.value }),
      scopeRows: AI_SCOPE_DEFS.map(d => ({
        id: d.id, label: d.label, hint: d.hint || null, checked: !!s.aiShareScopes[d.id],
        checkBg: s.aiShareScopes[d.id] ? 'var(--accent-fill)' : 'transparent',
        onToggle: () => this.setState(st => ({ aiShareScopes: { ...st.aiShareScopes, [d.id]: !st.aiShareScopes[d.id] } }))
      })),
      durationMs: s.aiShareDurationMs,
      onDurationChange: e => this.setState({ aiShareDurationMs: Number(e.target.value) || AI_GRANT_DEFAULT_MS }),
      onShare: () => this.createAiGrant(),
      activeGrants: activeGrants.map(g => ({
        id: g.id,
        clientName: this.aiClientName(g.clientId),
        expiryLabel: this.timeLabelFor({ sortKey: g.expiresAt }),
        onRevoke: () => this.revokeAiGrant(g.id)
      }))
    };
  }
  componentDidMount() {
    this._headerPatternProjectId = null;
    this.ensureHeaderPattern();
    if (window.__wigwagStopHidingOverlays) window.__wigwagStopHidingOverlays();
    // Tauri desktop app (tracker #85): target=_blank already opens a real
    // new browser tab everywhere else (PWA, plain browser), but a Tauri
    // webview has no browser chrome to open a tab in and won't route
    // target=_blank to the system browser on its own -- it needs the
    // opener plugin's own open_url command instead. window.__TAURI__ only
    // exists inside the desktop app (withGlobalTauri), so this is a no-op
    // everywhere else and the native target=_blank behavior is untouched.
    this._onExternalLinkClick = (e) => {
      if (!window.__TAURI__ || !window.__TAURI__.core) return;
      const a = e.target.closest('a[target="_blank"]');
      if (!a || !a.href) return;
      e.preventDefault();
      window.__TAURI__.core.invoke('plugin:opener|open_url', { url: a.href }).catch(err => console.warn('[tracker] failed to open external link:', err));
    };
    document.addEventListener('click', this._onExternalLinkClick, true);
    // notificationPermission's own initial-state computation can only be
    // synchronous (window.Notification.permission is a plain property) --
    // the Tauri plugin's isPermissionGranted() is async, so it starts as a
    // placeholder 'default' there and gets corrected here, once, on mount.
    if (this.isTauriNotificationRuntime()) {
      this.checkNotificationPermission().then(perm => this.setState({ notificationPermission: perm }));
    }
    if (window.__TAURI__ && window.__TAURI__.app) {
      window.__TAURI__.app.getVersion().then(v => this.setState({ installedAppVersion: v })).catch(() => {});
    }
    if (this.isTauriUpdaterRuntime()) {
      this.checkForUpdate();
    }
    this.refreshMediaStoreIndex();
    this.mcpInitBridge();
    this.fetchAiSidecarPath();
    this.mcpSyncEnabled();
    this.setupNativeDragDrop();
    // file: origins can't register a service worker at all (same restriction
    // mentionNotificationsFileOrigin already surfaces for in-tab notifications)
    // -- skip quietly rather than let the rejection hit the console.
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(e => console.warn('[tracker] service worker registration failed -- push notifications need one:', e));
    }
    this.checkForAppUpdate();
    this._onOutsideMouseDown = (e) => {
      const s = this.state;
      let patch = null;
      if (s.openColMenuId && !e.target.closest('[data-testid="col-header"]') && !e.target.closest('[data-testid="title-col-header"]')) {
        patch = Object.assign(patch || {}, { openColMenuId: null });
      }
      if (s.addFieldOpen && !e.target.closest('[data-testid="add-field-wrap"]')) {
        patch = Object.assign(patch || {}, { addFieldOpen: false });
      }
      if (s.bulkCopyMenuOpen && !e.target.closest('[data-testid="bulk-copy-menu-wrap"]')) {
        patch = Object.assign(patch || {}, { bulkCopyMenuOpen: false });
      }
      if (s.exportMenuOpen && !e.target.closest('[data-testid="export-menu-wrap"]')) {
        // Clear the copy-success auto-close timer too -- otherwise a stale
        // sendCopied:true can flash on the NEXT time this menu opens if
        // the user dismisses it (clicking away) before the 1100ms window
        // elapses.
        clearTimeout(this._sendCopiedTimer);
        patch = Object.assign(patch || {}, { exportMenuOpen: false, sendCopied: false });
      }
      if (s.proposeLayoutConfirmOpen && !e.target.closest('[data-testid="propose-layout-menu-wrap"]')) {
        patch = Object.assign(patch || {}, { proposeLayoutConfirmOpen: false });
      }
      if (s.settingsOpen && !e.target.closest('[data-testid="settings-modal"]') && !e.target.closest('[data-testid="connector-form-overlay"]') && !e.target.closest('[data-testid="connector-form-modal"]')) {
        patch = Object.assign(patch || {}, { settingsOpen: false });
      }
      if (s.switcherOpen && !e.target.closest('[data-testid="switcher-wrap"]')) {
        patch = Object.assign(patch || {}, { switcherOpen: false });
      }
      if (s.statusBarOverflowOpen && !e.target.closest('[data-testid="app-status-bar"]')) {
        patch = Object.assign(patch || {}, { statusBarOverflowOpen: false });
      }
      if (s.switcherRowContextMenu && !e.target.closest('[data-testid="switcher-row-context-menu"]')) {
        patch = Object.assign(patch || {}, { switcherRowContextMenu: null });
      }
      // Media attachments' missing-file popover (tracker e16588b6) -- its
      // OWN top-level flag, not activeCell (a media pill can appear
      // anywhere markdown renders -- comments, notes, text fields -- not
      // just inside one field cell). Added to this allowlist from the
      // start, the one checklist item this exact class of bug has
      // recurred 5 times over for forgetting.
      if (s.missingMediaPopover && !e.target.closest('[data-testid="missing-media-popover"]') && !e.target.closest('[data-testid="missing-media-card"]')) {
        patch = Object.assign(patch || {}, { missingMediaPopover: null });
      }
      // Send menu's "Send media by hash…" popover (e16588b6) -- same
      // allowlist discipline as missingMediaPopover above.
      if (s.sendMediaByHashOpen && !e.target.closest('[data-testid="send-media-by-hash-popover"]') && !e.target.closest('[data-testid="btn-send-media-by-hash"]')) {
        patch = Object.assign(patch || {}, { sendMediaByHashOpen: false });
      }
      if (!s.jumpDismissed && !e.target.closest('[data-testid="filter-input-wrap"]') && !e.target.closest('[data-testid="jump-panel"]') && !e.target.closest('[data-testid="mobile-filter-header"]') && !e.target.closest('[data-testid="mobile-row-list"]')) {
        patch = Object.assign(patch || {}, { jumpDismissed: true });
      }
      if (!s.filterSuggestDismissed && !e.target.closest('[data-testid="filter-input-wrap"]') && !e.target.closest('[data-testid="filter-suggest-panel"]') && !e.target.closest('[data-testid="btn-filter-field-picker"]')) {
        patch = Object.assign(patch || {}, { filterSuggestDismissed: true });
      }
      if (s.activeCell) {
        const def = s.fieldDefs[s.activeCell.colId];
        // Multi-issue linking's own 2+-entry popover reuses this exact
        // activeCell/togglePopover mechanism -- MUST be in this allowlist
        // or outside-click never closes it (this exact gotcha has
        // recurred 5 times already per project memory).
        // Gated on activeCell.popover for 'issue' specifically -- that
        // type's activeCell ALSO represents an ordinary textarea edit
        // (0/1 entries), which must keep relying on the textarea's own
        // native blur -> commitEdit, exactly like a 'text' field already
        // does, not this outside-mousedown path (which would otherwise
        // race setState's activeCell-clear against the browser's own
        // blur-driven commit).
        const isPopoverField = def && (def.type === 'select' || def.type === 'multiselect' || def.type === 'commentStream' || (def.type === 'issue' && s.activeCell.colId !== 'title' && s.activeCell.popover));
        const insidePopoverHost = e.target.closest('[data-testid="field-cell"]') || e.target.closest('[data-testid="slideover-field"]') || e.target.closest('[data-testid="slideover-description"]') || e.target.closest('[data-testid="mobile-field-picker-page"]') || e.target.closest('[data-testid="mobile-row-detail-field"]');
        if (isPopoverField && !insidePopoverHost) {
          patch = Object.assign(patch || {}, { activeCell: null, optionFilterQuery: '', issuesPopoverDraft: '' });
        }
      }
      if (s.selectedCell) {
        const insideCell = e.target.closest('[data-testid="field-cell"]') || e.target.closest('[data-testid="title-cell"]') || e.target.closest('[data-testid="slideover-field"]') || e.target.closest('[data-testid="slideover-title-wrap"]') || e.target.closest('[data-testid="slideover-description"]');
        if (!insideCell) patch = Object.assign(patch || {}, { selectedCell: null });
      }
      if (patch) this.setState(patch);
    };
    document.addEventListener('mousedown', this._onOutsideMouseDown, true);
    // Checklists (tracker f900d357): one delegated, capturing click
    // listener for every task box. Capturing so the cell's / field's own
    // click handler (select, edit) never sees a tick.
    this._onTaskClick = (e) => this.handleTaskClick(e);
    document.addEventListener('click', this._onTaskClick, true);
    this._onGlobalKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        if (this.state.globalSearchOpen) this.closeGlobalSearch(); else this.openGlobalSearch();
        return;
      }
      if (e.key === 'Escape') {
        if (this.state.globalSearchOpen) { this.closeGlobalSearch(); return; }
        if (this.state.widgetFilterOpen) { this.setState({ widgetFilterOpen: false }); return; }
        if (this._appearanceMenuOpen) { this.closeAppearanceMenu(); return; }
        if (this.state.mobileAddOpen) { this.setState({ mobileAddOpen: false, addItemDraft: '' }); return; }
        if (this.state.mobileAddIdentityOpen) { this.setState({ mobileAddIdentityOpen: false, newIdentityLabelDraft: '', newIdentityEmailDraft: '' }); return; }
        if (this.state.mobileSettingsSection) { this.setState({ mobileSettingsSection: null }); return; }
        if (this.state.mobileFilterOpen) { this.setState({ mobileFilterOpen: false, filterQuery: '', jumpDismissed: false }); return; }
        if (this.state.mobileActiveSheet) {
          if (this.state.mobileActiveSheet === 'row') this.closeSlideOver();
          this.setState({ mobileActiveSheet: null });
          return;
        }
        if (this.state.pendingMerge) { this.cancelPendingMerge(); return; }
        if (this.state.pasteImportOpen) { this.setState({ pasteImportOpen: false, pasteImportDraft: '' }); return; }
        if (this.state.pasteMergeOpen) { this.setState({ pasteMergeOpen: false, pasteMergeDraft: '' }); return; }
        if (this.state.ruleBuilderColId) { this.closeRuleBuilder(); return; }
        if (this.state.fieldEditorColId) { this.closeFieldEditor(); return; }
        if (this.state.openColMenuId) { this.setState({ openColMenuId: null }); return; }
        if (this.state.addFieldOpen) { this.setState({ addFieldOpen: false }); return; }
        if (this.state.addSourceTypePickerOpen) { this.closeAddSourceTypePicker(); return; }
        if (this.state.builtinFormOpen) { this.cancelBuiltinForm(); return; }
        if (this.state.connectorFormOpen) { this.cancelConnectorForm(); return; }
        if (this.state.settingsOpen) { this.setState({ settingsOpen: false }); return; }
        if (this.state.switcherOpen) { this.setState({ switcherOpen: false }); return; }
        if (this.state.exportMenuOpen) { clearTimeout(this._sendCopiedTimer); this.setState({ exportMenuOpen: false, sendCopied: false }); return; }
        if (this.state.sourceViewOpen) { this.closeSourceView(); return; }
        if (this.state.issueJsonViewOpen) { this.closeIssueJsonView(); return; }
        if (this.state.activeCell) { this.cancelEdit(); return; }
        if (this.state.foreignRef) { this.closeForeignSlideOver(); return; }
        if (this.state.slideOverIssueId) { this.closeSlideOver(); return; }
        if (this.state.selectedIssueIds.length) { this.setState({ selectedIssueIds: [] }); return; }
        if (this.state.deleteProjectConfirmOpen) { this.setState({ deleteProjectConfirmOpen: false, deleteProjectNameDraft: '' }); return; }
        if (this.state.projectNotesOpen) { this.closeProjectNotes(); return; }
        return;
      }
      const typingTarget = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable);
      if (!typingTarget && e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && ROOM_MODE_CAPABILITIES) {
        e.preventDefault();
        this.setState({ widgetFilterOpen: true });
        return;
      }
      if (!typingTarget && (e.key === 'x' || e.key === 'X') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        this.toggleFocusedRowByKeyboard();
        return;
      }
      // Manual row order (tracker 1e575643): Alt+Up/Down moves the focused
      // row one place, Alt+Shift+Up/Down to the top/bottom. Checked before
      // plain Shift+Up/Down (extend selection), which stays unchanged.
      if (!typingTarget && e.altKey && !e.metaKey && !e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        if (this.state.kanbanColId) return;
        e.preventDefault();
        const up = e.key === 'ArrowUp';
        this.moveFocusedRowByKeyboard(e.shiftKey ? (up ? 'top' : 'bottom') : (up ? -1 : 1));
        return;
      }
      if (!typingTarget && e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        this.moveFocusAndExtendSelection(e.key === 'ArrowUp' ? -1 : 1);
        return;
      }
      if (e.code !== 'Space' || !e.ctrlKey) return;
      const s = this.state;
      if (s.addItemOpen || s.fieldEditorColId || s.sourceViewOpen || s.slideOverIssueId) return;
      e.preventDefault();
      this.setState({ addItemOpen: true });
    };
    document.addEventListener('keydown', this._onGlobalKeyDown);
    this._onStorageEvent = (e) => {
      if (e.storageArea !== localStorage) return;
      if (e.key === PROJECTS_KEY) {
        try {
          const saved = e.newValue ? JSON.parse(e.newValue) : null;
          const milestones = saved && Array.isArray(saved.milestones) ? (ROOM_MODE_CAPABILITIES ? this.roomModeProjectListFromHost(saved.milestones) : saved.milestones) : null;
          if (milestones && JSON.stringify(milestones) !== JSON.stringify(this.state.projects)) {
            const hadNoMatchingProject = !this.state.projects.some(m => m.id === this.state.projectId);
            // The open project deleted (by anyone, tracker 5adde8ac): move to
            // another, or with none left the empty-room screen shows.
            const lostOpenProject = !hadNoMatchingProject && !milestones.some(m => m.id === this.state.projectId);
            this.setState({ projects: milestones });
            if (ROOM_MODE_CAPABILITIES && (hadNoMatchingProject || lostOpenProject) && milestones.length > 0) this.switchProject(milestones[0].id);
          }
        } catch (err) { console.warn('[tracker] failed to sync project list from another tab:', err); }
        return;
      }
      if (e.key === IDENTITIES_KEY) {
        try {
          const saved = e.newValue ? JSON.parse(e.newValue) : null;
          if (!saved || !Array.isArray(saved.identities)) return;
          if (typeof saved.rev === 'number' && saved.rev <= (this._lastKnownIdentitiesRev || 0)) return;
          if (typeof saved.rev === 'number') this._lastKnownIdentitiesRev = saved.rev;
          const cur = this.state;
          const savedActive = saved.identities.find(i => i.id === cur.activeIdentityId);
          const activeFieldsChanged = !!savedActive && (
            (savedActive.email || '') !== cur.identityEmail ||
            (savedActive.githubToken || '') !== cur.githubToken ||
            IDENTITY_PROXY_FIELDS.some(f => (savedActive[f.url] || '') !== cur[f.url] || (savedActive[f.secret] || '') !== cur[f.secret]) ||
            JSON.stringify(savedActive.signingPublicKeyJwk || null) !== JSON.stringify(cur.identityPublicKeyJwk || null) ||
            JSON.stringify(savedActive.signingPrivateKeyJwk || null) !== JSON.stringify(cur.identityPrivateKeyJwk || null)
          );
          const identitiesChanged = JSON.stringify(saved.identities) !== JSON.stringify(cur.identities);
          if (!identitiesChanged && !activeFieldsChanged) return;
          this.setState(s => {
            const patch = { identities: saved.identities };
            // Which identity THIS tab has active is this tab's own business
            // (same principle as PROJECTS_KEY above only refreshing the
            // list, never which project is currently open) -- but if the
            // active identity's OWN record is what changed elsewhere (its
            // email/token/repo/proxy/signing key edited in another tab),
            // the flat fields every existing call site reads need to catch
            // up too, or this tab would keep acting on stale values.
            const active = saved.identities.find(i => i.id === s.activeIdentityId);
            if (active) {
              patch.identityEmail = active.email || '';
              patch.githubToken = active.githubToken || '';
              Object.assign(patch, identityProxyFieldsFrom(active));
              patch.identityPublicKeyJwk = active.signingPublicKeyJwk || null;
              patch.identityPrivateKeyJwk = active.signingPrivateKeyJwk || null;
            }
            return patch;
          });
          this.hydrateGithubTokenFromKeychainIfNeeded(this.state.activeIdentityId);
        } catch (err) { console.warn('[tracker] failed to sync identities from another tab:', err); }
        return;
      }
      if (e.key === this.docKey(this.state.projectId)) {
        try {
          const doc = e.newValue ? JSON.parse(e.newValue) : null;
          this._applyRemoteDocUpdate(doc);
        } catch (err) { console.warn('[tracker] failed to sync active project content from another tab:', err); }
        return;
      }
      if (e.key === COLUMN_WIDTHS_KEY) {
        try {
          this._lastPersistedColumnWidthsJson = e.newValue;
          const all = e.newValue ? JSON.parse(e.newValue) : null;
          const incoming = all && this.state.projectId ? (all[this.state.projectId] || {}) : null;
          if (incoming && JSON.stringify(incoming) !== JSON.stringify(this.state.columnWidths)) this.setState({ columnWidths: incoming });
        } catch (err) { console.warn('[tracker] failed to sync column widths from another tab:', err); }
        return;
      }
      if (e.key === LOCAL_FIELD_BINDINGS_KEY) {
        try {
          const all = e.newValue ? JSON.parse(e.newValue) : null;
          if (all && this.state.projectId) this.setState({ localFieldBindings: all[this.storagePrefKey(this.state.projectId)] || {} });
        } catch (err) { console.warn('[tracker] failed to sync local field bindings from another tab:', err); }
        return;
      }
      if (e.key === WRAP_KEY) {
        try {
          const all = e.newValue ? JSON.parse(e.newValue) : null;
          if (all && this.state.projectId) this.setState({ columnWrap: all[this.storagePrefKey(this.state.projectId)] || {} });
        } catch (err) { console.warn('[tracker] failed to sync wrap preferences from another tab:', err); }
        return;
      }
      if (e.key === NO_TRUNCATE_KEY) {
        try {
          const all = e.newValue ? JSON.parse(e.newValue) : null;
          if (all && this.state.projectId) this.setState({ columnNoTruncate: all[this.storagePrefKey(this.state.projectId)] || {} });
        } catch (err) { console.warn('[tracker] failed to sync no-truncation preferences from another tab:', err); }
        return;
      }
      if (e.key === COLUMN_ORDER_KEY) {
        try {
          const all = e.newValue ? JSON.parse(e.newValue) : null;
          const override = all && this.state.projectId ? all[this.state.projectId] : null;
          if (override) this.setState({ columnOrder: reconcileColumnOrder(override, this.state.fieldDefs, this.state.hiddenFieldIds) });
        } catch (err) { console.warn('[tracker] failed to sync column order from another tab:', err); }
        return;
      }
      if (e.key === HIDDEN_FIELDS_KEY) {
        try {
          const all = e.newValue ? JSON.parse(e.newValue) : null;
          const override = all && this.state.projectId ? all[this.state.projectId] : null;
          if (override) this.setState({ hiddenFieldIds: override, columnOrder: reconcileColumnOrder(this.state.columnOrder, this.state.fieldDefs, override) });
        } catch (err) { console.warn('[tracker] failed to sync hidden fields from another tab:', err); }
        return;
      }
      if (e.key === COLUMN_FILTERS_KEY) {
        try {
          const all = e.newValue ? JSON.parse(e.newValue) : null;
          if (all && this.state.projectId) {
            const columnFilters = all[this.state.projectId] || {};
            this.setState(s => ({ columnFilters, columnFilterExcludedIds: computeColumnFilterExcludedIds(columnFilters, s.issues, s.fieldDefs) }));
          }
        } catch (err) { console.warn('[tracker] failed to sync column filters from another tab:', err); }
        return;
      }
      if (e.key === SORT_KEY) {
        try {
          const all = e.newValue ? JSON.parse(e.newValue) : null;
          if (all && this.state.projectId) this.setState({ sort: all[this.state.projectId] || { colId: null, dir: 'asc' } });
        } catch (err) { console.warn('[tracker] failed to sync sort from another tab:', err); }
        return;
      }
    };
    window.addEventListener('storage', this._onStorageEvent);
    this._docSyncChannel = new BroadcastChannel('wigwag:docsync');
    this._docSyncChannel.onmessage = (e) => this._onDocSyncMessage(e.data);
    this._githubPollTimer = setInterval(() => this.pollGithubForRemoteChanges(), window.__wigwagPollIntervalMs || 60000);
    this._onVisibilityChange = () => { if (!document.hidden) { this.onBecameVisible(); this.checkForAppUpdate(); } };
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    this.ensureIdentity();
    this.connectGithubRepoIfVisible();
    this.hydrateMarkdownBodies();
    this.autoGrowTextareas();
    this.measureTableOverflow();
    this.measureStatusBarOverflow();
    this._onWindowResize = () => { this.measureTableOverflow(); this.measureStatusBarOverflow(); this.measureKanbanOverflow(); this.recomputeAddItemPlaceholder(); };
    window.addEventListener('resize', this._onWindowResize);
    this.setupAppearanceControl();
    this._mobileMq = window.matchMedia('(max-width: 640px)');
    this._onMobileMqChange = e => this.setState({ isMobileViewport: e.matches }, () => this.setupAppearanceControl());
    this._mobileMq.addEventListener('change', this._onMobileMqChange);
    if (!window.location.hash && this.state.projectId) {
      history.replaceState(null, '', '#/project/' + encodeURIComponent(this.state.projectId));
    }
    this._onPopState = () => this.resolveDeepLinkFromHash(false);
    window.addEventListener('popstate', this._onPopState);
  }
  // Reads/applies/persists a "system" | "light" | "dark" preference
  // entirely outside this.state -- system is the ABSENCE of the
  // data-appearance attribute (an inline blocking script in <head>
  // already applied it before first paint, so there's no flash to fix
  // here; this just keeps the widget's own UI and the attribute in sync
  // from here on).
  setupAppearanceControl() {
    if (this._onAppearanceOutsideClick) document.removeEventListener('mousedown', this._onAppearanceOutsideClick, true);
    const wrap = document.querySelector('[data-testid="appearance-wrap"]');
    if (!wrap) return; // markup not present (e.g. an older exported copy, or the other viewport tree) -- nothing to wire up
    const btn = wrap.querySelector('[data-testid="btn-appearance"]');
    const menu = wrap.querySelector('[data-testid="appearance-menu"]');
    const footer = wrap.querySelector('[data-testid="appearance-footer"]');
    const options = wrap.querySelectorAll('[data-testid="appearance-option"]');
    const icons = {
      system: wrap.querySelector('[data-testid="appearance-icon-system"]'),
      light: wrap.querySelector('[data-testid="appearance-icon-light"]'),
      dark: wrap.querySelector('[data-testid="appearance-icon-dark"]')
    };
    let mode = 'system';
    try {
      const stored = localStorage.getItem('wigwag.appearance');
      if (stored === 'light' || stored === 'dark') mode = stored;
    } catch (e) {}
    this._appearanceMq = window.matchMedia('(prefers-color-scheme: dark)');
    this._appearanceMenuOpen = false;
    const applyAttribute = () => {
      if (mode === 'dark') document.documentElement.setAttribute('data-appearance', 'dark');
      else if (mode === 'light') document.documentElement.setAttribute('data-appearance', 'light');
      else document.documentElement.removeAttribute('data-appearance');
    };
    const updateUI = () => {
      Object.keys(icons).forEach(k => { icons[k].style.display = k === mode ? '' : 'none'; });
      const resolvedDark = mode === 'dark' || (mode === 'system' && this._appearanceMq.matches);
      const label = mode === 'system'
        ? ('Currently ' + (resolvedDark ? 'dark' : 'light') + ', matching your OS setting.')
        : ('Pinned to ' + mode + ', ignoring your OS setting.');
      const valueLabel = wrap.querySelector('[data-testid="appearance-value-label"]');
      if (valueLabel) valueLabel.textContent = mode === 'system' ? 'System' : mode === 'light' ? 'Light' : 'Dark';
      footer.textContent = label;
      btn.title = 'Appearance — ' + label;
      options.forEach(opt => {
        const isActive = opt.getAttribute('data-appearance-id') === mode;
        opt.querySelector('[data-testid="appearance-option-check"]').style.visibility = isActive ? 'visible' : 'hidden';
        opt.style.background = isActive ? 'var(--surface-selected)' : '';
      });
    };
    applyAttribute();
    updateUI();
    this._onAppearanceMqChange = () => updateUI();
    this._appearanceMq.addEventListener('change', this._onAppearanceMqChange);
    this._onAppearanceBtnClick = (e) => {
      e.stopPropagation();
      this._appearanceMenuOpen = !this._appearanceMenuOpen;
      menu.style.display = this._appearanceMenuOpen ? '' : 'none';
    };
    btn.addEventListener('click', this._onAppearanceBtnClick);
    this._onAppearanceOptionClick = (e) => {
      mode = e.currentTarget.getAttribute('data-appearance-id');
      try {
        if (mode === 'light' || mode === 'dark') localStorage.setItem('wigwag.appearance', mode);
        else localStorage.removeItem('wigwag.appearance');
      } catch (e) {}
      applyAttribute();
      updateUI();
      this.closeAppearanceMenu();
    };
    options.forEach(opt => opt.addEventListener('click', this._onAppearanceOptionClick));
    this._onAppearanceOutsideClick = (e) => {
      if (this._appearanceMenuOpen && !wrap.contains(e.target)) this.closeAppearanceMenu();
    };
    document.addEventListener('mousedown', this._onAppearanceOutsideClick, true);
    this._closeAppearanceMenuEl = menu;
  }
  closeAppearanceMenu() {
    this._appearanceMenuOpen = false;
    if (this._closeAppearanceMenuEl) this._closeAppearanceMenuEl.style.display = 'none';
  }
  _onDocSyncMessage(data) {
    if (!data) return;
    if (data.type === 'doc-saved') {
      if (data.projectId === this.state.projectId) {
        this._applyRemoteDocUpdate(data.doc);
      } else {
        this._projectSummaries[data.projectId] = buildProjectSummaryFromDoc(data.doc);
        this.setState({});
      }
    } else if (data.type === 'merge-log-appended' && data.projectId === this.state.projectId) {
      this.setState({ mergeLog: data.log });
    } else if (data.type === 'refresh-job-updated') {
      this.setState(s => {
        const next = { ...s.refreshJobs };
        if (data.job) next[data.projectId] = data.job; else delete next[data.projectId];
        return { refreshJobs: next };
      });
    } else if (data.type === 'doc-deleted' && data.projectId !== this.state.projectId) {
      delete this._projectSummaries[data.projectId];
      this.setState({});
    }
    // A doc-deleted for THIS tab's own active project is a no-op here --
    // that edge case (watching your own active project get deleted out
    // from under you by another tab) is pre-existing and unaddressed,
    // no worse than before this phase.
  }
  _applyRemoteDocUpdate(doc) {
    try {
      if (!doc) return;
      const newTimestampFieldIds = ['created', 'updated'].filter(tid => !(doc.fieldDefs && doc.fieldDefs[tid]));
      const hydratedProject = hydrateProject(doc.fieldDefs, doc.projectHistory || [], doc.projectNotes || '');
      const hydratedIssues = doc.issues.map(iss => hydrateIssue(iss, hydratedProject.fieldDefs));
      this._docIssuesBaseline[this.state.projectId] = JSON.stringify(doc.issues || []);
      this._lastDocSyncJson[this.state.projectId] = JSON.stringify(doc);
      this._projectSummaries[this.state.projectId] = buildProjectSummaryFromDoc(doc);
      const storedHiddenFieldIds2 = this.hiddenFieldIdsFor(this.state.projectId) || [];
      const hiddenFieldIds2 = [...storedHiddenFieldIds2, ...newTimestampFieldIds.filter(tid => !storedHiddenFieldIds2.includes(tid))];
      const activeProjectId = this.state.projectId;
      this.setState({
        fieldDefs: hydratedProject.fieldDefs, projectHistory: hydratedProject.projectHistory, issues: hydratedIssues, hiddenFieldIds: hiddenFieldIds2,
        columnOrder: reconcileColumnOrder(this.columnOrderFor(this.state.projectId), hydratedProject.fieldDefs, hiddenFieldIds2),
        projects: this.state.projects.map(m => m.id === activeProjectId && hydratedProject.projectName && hydratedProject.projectName !== m.name ? { ...m, name: hydratedProject.projectName } : m),
        projectNotes: hydratedProject.projectNotes != null ? hydratedProject.projectNotes : (doc.projectNotes || this.state.projectNotes),
        projectCode: hydratedProject.projectCode != null ? hydratedProject.projectCode : this.state.projectCode
      });
      this.checkForNewMentions(hydratedIssues);
      this.checkForSubscribedIssueUpdates(hydratedIssues);
    } catch (err) { console.warn('[tracker] failed to apply a remote doc update:', err); }
  }
  componentWillUnmount() {
    if (this._rowDragCleanup) this._rowDragCleanup();
    document.removeEventListener('click', this._onExternalLinkClick, true);
    document.removeEventListener('mousedown', this._onOutsideMouseDown, true);
    if (this._onTaskClick) document.removeEventListener('click', this._onTaskClick, true);
    document.removeEventListener('keydown', this._onGlobalKeyDown);
    window.removeEventListener('storage', this._onStorageEvent);
    if (this._docSyncChannel) this._docSyncChannel.close();
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    window.removeEventListener('resize', this._onWindowResize);
    clearInterval(this._githubPollTimer);
    if (this._appearanceMq) this._appearanceMq.removeEventListener('change', this._onAppearanceMqChange);
    document.removeEventListener('mousedown', this._onAppearanceOutsideClick, true);
    if (this._mobileMq) this._mobileMq.removeEventListener('change', this._onMobileMqChange);
    window.removeEventListener('popstate', this._onPopState);
  }
  // Lazily generates a per-browser ECDSA keypair the first time the app
  // runs with none saved yet. The private key never leaves localStorage
  // (persisted via persistSecrets, same as the GitHub token); the public
  // key travels on every signed history entry so it can be verified later.
  async ensureIdentity() {
    const activeId = this.state.activeIdentityId;
    const active = this.state.identities.find(i => i.id === activeId);
    if (active && active.signingPublicKeyJwk && active.signingPrivateKeyJwk) return;
    try {
      const keyPair = await crypto.subtle.generateKey(SIGN_ALG, true, ['sign', 'verify']);
      const [publicKeyJwk, privateKeyJwk] = await Promise.all([
        crypto.subtle.exportKey('jwk', keyPair.publicKey),
        crypto.subtle.exportKey('jwk', keyPair.privateKey)
      ]);
      // Bail if the user switched identity again while this was in flight --
      // don't stamp a freshly generated key onto whatever is active NOW.
      if (this.state.activeIdentityId !== activeId) return;
      this.setState(s => ({
        identityPublicKeyJwk: publicKeyJwk, identityPrivateKeyJwk: privateKeyJwk,
        identities: s.identities.map(i => i.id === activeId ? Object.assign({}, i, { signingPublicKeyJwk: publicKeyJwk, signingPrivateKeyJwk: privateKeyJwk }) : i)
      }));
    } catch (e) { console.warn('[tracker] failed to generate identity keypair:', e); }
  }
  async getSigningKey() {
    if (this._signingKey) return this._signingKey;
    const jwk = this.state.identityPrivateKeyJwk;
    if (!jwk) return null;
    this._signingKey = await importSigningKey(jwk);
    return this._signingKey;
  }
  async signPayload(payloadStr) {
    const key = await this.getSigningKey();
    return signWithKey(key, payloadStr);
  }
  // The one display name derived from identity: the local-part of the
  // configured email (before @), or "anonymous" until an email is set.
  // No separate editable display name exists any more -- set your email
  // once (Settings, or the header shortcut) and it drives both signing
  // and attribution everywhere.
  displayName() {
    return this.state.identityEmail || 'anonymous';
  }
  // The single funnel every history-append call site goes through (see
  // commitEdit/selectOption/toggleMultiOption/applyGithubLinkToField/
  // applyConnectorLinkToField/addIssue/applyLinkedRules). Appends immediately,
  // unsigned, so callers stay synchronous with no control-flow changes —
  // the signature is computed in the background and patched in once ready
  // (milliseconds later; nothing meaningful reads sig before an export
  // would ever happen). origin defaults to 'authored'; applyLinkedRules
  // passes 'derived' explicitly for rule-computed field changes.
  // A stable identity for a history/comment entry for union-dedup
  // purposes. Real entries (everything appended via appendSignedHistory
  // since this pass) always have an id; the original seed data's history
  // predates ids, so those fall back to a composite of their other fields
  // — stable enough to dedupe on, since two independently-authored entries
  // are exceedingly unlikely to collide on sortKey+actor+field+text.
  // Resolves a history entry's field-change text into {before, label,
  // emoji, bg, fg, after} for pill rendering, or null if it isn't a
  // select/multiselect change (or the option can't be resolved -- e.g.
  // the field's type changed since, or the value was cleared).
  // Finds the field label's own span within a history entry's narrative
  // text, if it's actually present in it (not every entry mentions the
  // label in exactly this form -- e.g. a fetch-failure message might not),
  // so the Activity feed can render it in a visually distinct weight from
  // the surrounding sentence.
  // Format v2: a field-value entry no longer carries its own narrative
  // `.text` to find a label/pill substring within (see docs/FORMAT_V2.md)
  // -- `text` here is the already-reconstructed sentence (built from the
  // field's own def + the entry's value, by buildIssueHistoryActivityEntries
  // below), and this still finds the label's own span within it exactly
  // like v1 did with a stored sentence.
  buildActivityFieldLabel(colId, fieldDefs, text) {
    const def = fieldDefs[colId];
    const label = def && def.label;
    if (!label) return null;
    const idx = text.indexOf(label);
    if (idx === -1) return null;
    return { before: text.slice(0, idx), label, after: text.slice(idx + label.length) };
  }
  // Format v2: same reconstructed-text search as buildActivityFieldLabel
  // above, not a stored sentence. select pills the option at wherever its
  // label appears; multiselect (toggleMultiOption's "added X"/"removed Y")
  // pills whichever option's label sits at the very END of the text, same
  // v1 convention -- a single just-toggled option, with "added "/"removed "
  // staying plain prefix text.
  buildActivityPill(colId, value, fieldDefs, text) {
    const def = fieldDefs[colId];
    if (!def) return null;
    if (def.type === 'select') {
      const opt = (def.options || []).find(o => o.id === value);
      if (!opt) return null;
      const idx = text.indexOf(opt.label);
      if (idx === -1) return null;
      return { before: text.slice(0, idx), label: opt.label, emoji: opt.emoji || '', bg: col(opt.color).bg, fg: col(opt.color).fg, after: text.slice(idx + opt.label.length) };
    }
    if (def.type === 'multiselect') {
      for (const opt of (def.options || [])) {
        const idx = text.indexOf(opt.label);
        if (idx !== -1 && idx + opt.label.length === text.length) {
          return { before: text.slice(0, idx), label: opt.label, emoji: '', bg: col(opt.color).bg, fg: col(opt.color).fg, after: '' };
        }
      }
    }
    return null;
  }
  // Reconstructs toggleMultiOption's "added X" / "removed Y" narrative
  // from field+value alone (format v2 never stores .text on a field
  // entry -- see appendSignedHistory) by diffing this entry's value
  // against whatever the field held just before it; a field's very
  // first entry diffs against an implicit empty baseline, same as
  // toggleMultiOption always starting from "nothing selected yet".
  // Falls back to the plain "set to {list}" phrasing when the diff is
  // empty (identical before/after -- a bulk Set-field replace, not a
  // single toggle) or there's nothing to describe either way.
  multiselectDiffText(def, prevValue, nextValue) {
    const label = def.label || '';
    const prevIds = Array.isArray(prevValue) ? prevValue : [];
    const nextIds = Array.isArray(nextValue) ? nextValue : [];
    const optLabel = id => { const o = (def.options || []).find(x => x.id === id); return o ? o.label : id; };
    const added = nextIds.filter(id => !prevIds.includes(id)).map(optLabel);
    const removed = prevIds.filter(id => !nextIds.includes(id)).map(optLabel);
    if (!added.length && !removed.length) return label + ' set to ' + displayValueForHistory(def, nextValue);
    const parts = [];
    if (added.length) parts.push('added ' + added.join(', '));
    if (removed.length) parts.push('removed ' + removed.join(', '));
    return label + ': ' + parts.join(', ');
  }
  // Format v2: an issue's history is now issue.fields[colId].history, not
  // one flat array with .field/.text/.origin per entry -- this flattens
  // every non-comment-stream field's own history back into one
  // chronological list (comment-stream fields render via their own
  // buildStreamActivityEntries-style path instead), reconstructing each
  // entry's display text from field+value since .text no longer exists.
  // Shared by the desktop slide-over and the mobile row-detail sheet.
  buildIssueHistoryActivityEntries(issue, fieldDefs) {
    const entries = [];
    for (const colId in (issue.fields || {})) {
      const def = fieldDefs[colId];
      if (def && def.type === 'commentStream') continue;
      // Manual reorders are silent (see RANK_FIELD_ID in wigwag-core.js).
      if (isRankFieldId(colId)) continue;
      const history = issue.fields[colId].history || [];
      let prevValue = [], hasPrev = false;
      for (const h of history) {
        const text = colId === ISSUE_DELETED_FIELD_ID ? 'Deleted issue'
          : (def && def.type === 'multiselect') ? this.multiselectDiffText(def, hasPrev ? prevValue : [], h.value)
          : ((def && def.label) || colId) + ' set to ' + displayValueForHistory(def || { type: 'text' }, h.value);
        const pill = this.buildActivityPill(colId, h.value, fieldDefs, text);
        const fieldLabelParts = !pill ? this.buildActivityFieldLabel(colId, fieldDefs, text) : null;
        entries.push({
          isComment: false, isHistory: true, actor: h.actor, time: this.timeLabelFor(h), text, sortKey: h.sortKey || 0,
          pill, hasPill: !!pill, fieldLabelParts, hasFieldLabel: !!fieldLabelParts, noPill: !pill && !h.redacted && !fieldLabelParts, isRedacted: !!h.redacted,
          showRedactBtn: !!h.id && !h.redacted,
          onRedact: () => this.redactHistoryEntry(issue.id, h.id)
        });
        prevValue = h.value; hasPrev = true;
      }
    }
    return entries.sort((a, b) => b.sortKey - a.sortKey);
  }
  // Shared entry point for the file-based and paste-based "Import
  // project" flows. If the file references a project id that already
  // exists locally, treat it as an update to that project (after
  // confirming) instead of silently forking a same-name duplicate under
  // a fresh random id.
  handleImportParsed(parsed, suggestedName) {
    if (!parsed.fields && !parsed.issues.length) { window.alert('Could not read that as a tracker export.'); return; }
    const match = parsed.projectId ? this.state.projects.find(m => m.id === parsed.projectId) : null;
    if (match) {
      this.confirmAction('This file is for the project "' + match.name + '", which you already have. Importing it will apply it as an update to that project instead of creating a new one. Continue?', () => {
        if (match.id === this.state.projectId) this.startMerge(parsed);
        else this.switchProject(match.id, () => this.startMerge(parsed));
      }, 'Continue');
      return;
    }
    this.importParsedAsNewProject(parsed, suggestedName);
  }
  // Always creates a NEW project rather than touching the current one --
  // called only once handleImportParsed has confirmed the incoming file
  // does not match a project we already have.
  async importParsedAsNewProject(parsed, suggestedName) {
    if (!parsed.fields && !parsed.issues.length) { window.alert('Could not read that as a tracker export.'); return; }
    const takenIds = new Set(this.state.projects.map(m => m.id));
    const id = (parsed.projectId && !takenIds.has(parsed.projectId)) ? parsed.projectId : crypto.randomUUID();
    const name = parsed.projectName || suggestedName || 'Imported project';
    const importedProjectHistory = parsed.projectHistory || [];
    const nameEntry = deriveProjectName(importedProjectHistory) ? null : this.buildUnsignedProjectNameEntry(name);
    const doc = {
      fieldDefs: parsed.fields || defaultFieldDefs(),
      projectHistory: nameEntry ? importedProjectHistory.concat([nameEntry]) : importedProjectHistory,
      issues: parsed.issues.map(iss => ({
        id: iss.id,
        fieldRefs: iss.fieldRefs || {}, fieldLoading: {},
        values: iss.values || {}, fields: iss.fields || {}
      })),
      columnOrder: defaultColumnOrder(),
      hiddenFieldIds: [], githubRepo: '', githubRepoPath: 'tracker.jsonl', githubRepoBranch: '', githubTokenOverride: '',
      projectNotes: parsed.projectNotes || '', projectComments: parsed.projectComments || []
    };
    await docStore.putDoc(id, doc);
    this.seedArrivedProjectHiddenFields(id, doc);
    this.state.projects = this.state.projects.concat([{ id, name, identityId: null }]);
    this.switchProject(id, () => { if (nameEntry) this.signInsertedProjectHistoryEntry(id, nameEntry); });
  }
  // Orchestrates a full merge: pairs up issues present on both sides,
  // brings in issues that only exist in the incoming file (tagged with an
  // unsigned system note, per plan — nobody "authored" the union itself),
  // and leaves local-only issues untouched. Always applies immediately --
  // nothing blocks on a human decision; overlappingFields (see
  // mergeIssuePair) becomes a lightweight, dismissible per-row notice
  // instead of a modal, since the union+re-derive already resolved
  // everything and nothing is ever silently lost (a losing edit is still
  // right there in that field's own history).
  // Applies immediately -- used by call sites with no real export
  // envelope/signature to gate on in the first place (GitHub sync, and
  // the Connect Remote first-pull), where the union+re-derive already
  // resolves everything and nothing is ever silently lost (a losing edit
  // is still right there in that field's own history). Apply Update's
  // own file/paste path goes through previewMerge/confirmPendingMerge
  // instead (tracker #124, 5c3051e9) -- see the comment there for why.
  startMerge(parsed, inboundInfo) {
    if (parsed.projectId && parsed.projectId !== this.state.projectId) {
      console.warn('[tracker] startMerge: refusing to merge -- parsed.projectId does not match the active project', parsed.projectId, this.state.projectId);
      return;
    }
    const computed = computeIssueMerge(this.state.issues, parsed.issues, this.state.fieldDefs, inboundInfo);
    this.applyComputedMerge(parsed, computed, inboundInfo);
  }
  // The apply half of a merge, shared by the immediate (startMerge) and
  // gated (confirmPendingMerge) paths: lands the union'd issues/fields,
  // then signs+appends one new entry per prose field that needed a real
  // diff3 merge (fired after applyMergedIssues so the union'd history
  // this builds on top of has already landed), patching each entry's
  // real id into the merge-log summary as it's created -- appendSignedHistory
  // returns the real entry synchronously even though signing itself
  // resolves async -- before finally recording the merge log.
  applyComputedMerge(parsed, computed, inboundInfo) {
    const { mergedIssues, notices, proseMergeEntries, mergeIssueSummaries, notesMergeEntries, notesChanged } = computed;
    const beforeEntryIdsByIssue = {};
    mergedIssues.forEach(iss => { beforeEntryIdsByIssue[iss.id] = latestEntryIdsByField(iss); });
    const fieldsMerge = computeFieldDefsMerge(this.state.projectHistory, parsed.fields, parsed.projectHistory);
    this.applyMergedIssues(mergedIssues, fieldsMerge ? fieldsMerge.mergedFieldDefs : null, fieldsMerge ? fieldsMerge.mergedProjectHistory : null, notices, parsed);
    if (notesChanged) {
      for (const entry of (notesMergeEntries || [])) {
        this.appendProjectHistory({ text: entry.text, field: PROJECT_NOTES_FIELD_ID, value: entry.value });
      }
      if (!notesMergeEntries.length) {
        // A real, non-conflicting change (incoming had Notes content the
        // local copy never saw) -- derive it for real from the
        // just-unioned history instead of applyMergedIssues' own crude
        // "fill if currently empty" guess above.
        this.setState(s => ({ projectNotes: deriveProjectNotes(s.projectHistory) ?? s.projectNotes }));
      }
    }
    let summaries = mergeIssueSummaries;
    for (const issueId in (proseMergeEntries || {})) {
      for (const entry of proseMergeEntries[issueId]) {
        const result = this.appendSignedHistory(issueId, { text: entry.text, field: entry.colId, value: entry.value, fieldRef: entry.fieldRef, origin: entry.origin });
        summaries = patchMergeSummaryResultEntryId(summaries, issueId, entry.colId, result.id);
      }
    }
    // Tracker #196: fold in derived/bound-field fallout, same before/after
    // diff refreshes use -- nothing else currently tracks it anywhere
    // revertible, including for a prose/notes-only merge that never
    // touched mergeIssueSummaries at all.
    const summariesByIssueId = {};
    (summaries || []).forEach(s => { summariesByIssueId[s.id] = s; });
    mergedIssues.forEach(iss => {
      const afterIssue = this.findIssue(iss.id);
      if (!afterIssue) return;
      const beforeIds = beforeEntryIdsByIssue[iss.id] || {};
      const afterIds = latestEntryIdsByField(afterIssue);
      const existing = summariesByIssueId[iss.id];
      const explicitFields = new Set(existing ? existing.fields.map(f => f.field) : []);
      const derivedExtra = [];
      for (const f in afterIds) {
        if (explicitFields.has(f)) continue;
        if (afterIds[f] !== beforeIds[f]) derivedExtra.push({ field: f, preMergeLocalEntryId: beforeIds[f] || null, resultEntryId: afterIds[f] });
      }
      // Live-reported bug: a bound field's own new value can land here
      // EITHER as derivedExtra (routine resettle fallout, e.g. a plain
      // "Apply update" merge) OR as an EXPLICIT mergeIssueSummaries entry
      // (a bulk/staged refresh job's own row-level cascade already
      // reports a refreshed bound field alongside its source field, not
      // deferred to the derivedExtra fallback above) -- in BOTH cases,
      // THIS device's own local bind-state bookkeeping
      // (LOCAL_DERIVED_ENTRY_IDS_KEY, read by fieldLocalBindState/
      // liveBindState to pick the bound vs. overridden glyph) needs the
      // same update logDerivedChanges (the single-row refresh path)
      // always makes for its own equivalent set of changed fields -- this
      // bulk/merge-gate path never made it at all, so a field already
      // holding a real, correctly-computed value kept showing the
      // override glyph (or a stale prior record as mismatched) after a
      // bulk refresh recomputed it. Confirmed live: a select field bound
      // via a hand-written rule, with a pre-existing manual value,
      // bulk-refreshed with 2+ rows selected -- showed the override
      // glyph on a value that was genuinely the rule's own computed
      // answer. Scoped to schema-bound fields only (def.linkedSourceId),
      // so a genuinely unbound field's own real incoming edit (e.g. the
      // refreshed source field itself) is never mistaken for derived.
      const fieldDefs = this.effectiveFieldDefs();
      for (const f in afterIds) {
        if (!fieldDefs[f] || !fieldDefs[f].linkedSourceId) continue;
        if (afterIds[f] !== beforeIds[f]) this.recordLocalDerivedEntryId(iss.id, f, afterIds[f]);
      }
      if (!derivedExtra.length) return;
      if (existing) existing.fields = [...existing.fields, ...derivedExtra];
      else { summariesByIssueId[iss.id] = { id: iss.id, fields: derivedExtra }; summaries = [...(summaries || []), summariesByIssueId[iss.id]]; }
    });
    if (summaries && summaries.length) this.recordMergeLog(inboundInfo, summaries);
  }
  // Apply Update's own pre-merge gate (tracker #124, 5c3051e9, merge_provenance.zip
  // handoff): computes the merge but does NOT apply it -- stashes the
  // result as pendingMerge so the ingest provenance card (merge-card) can
  // show real per-issue/per-field detail before a human decides. Per
  // Tom's own call: nothing here is ever a per-field choice -- "Merge
  // update" (confirmPendingMerge) applies the WHOLE computed result,
  // "Not now" (cancelPendingMerge) discards it entirely, with zero side
  // effects either way until a decision is made.
  previewMerge(parsed, inboundInfo) {
    if (parsed.projectId && parsed.projectId !== this.state.projectId) {
      console.warn('[tracker] previewMerge: refusing to merge -- parsed.projectId does not match the active project', parsed.projectId, this.state.projectId);
      return;
    }
    const computed = computeIssueMerge(this.state.issues, parsed.issues, this.state.fieldDefs, inboundInfo);
    const localProjectHistory = this.state.projectHistory;
    const incomingProjectHistory = parsed.projectHistory || [];
    // computeMergeProseEntries (format v2) reads a field's own history via
    // issue.fields[colId].history, no longer doing its own h.field===colId
    // filtering -- project history stays a flat, mixed-fields array (see
    // docs/FORMAT_V2.md's scoping note), so this fake "pseudo-issue"
    // wrapper must pre-filter down to just the Notes field's own entries
    // itself before handing them in under that shape.
    const notesMergeEntries = computeMergeProseEntries(
      { fields: { [PROJECT_NOTES_FIELD_ID]: { history: localProjectHistory.filter(h => h.field === PROJECT_NOTES_FIELD_ID) } } },
      { fields: { [PROJECT_NOTES_FIELD_ID]: { history: incomingProjectHistory.filter(h => h.field === PROJECT_NOTES_FIELD_ID) } } },
      { [PROJECT_NOTES_FIELD_ID]: { type: 'text', label: 'Notes' } },
      inboundInfo
    );
    const localNotesKeys = new Set(localProjectHistory.filter(h => h.field === PROJECT_NOTES_FIELD_ID).map(h => entryKey(h)));
    const notesChanged = notesMergeEntries.length > 0 || incomingProjectHistory.some(h => h.field === PROJECT_NOTES_FIELD_ID && !localNotesKeys.has(entryKey(h)));
    const localCommentKeys = new Set((this.state.projectComments || []).map(c => entryKey(c)));
    const commentsChanged = ((parsed.projectComments) || []).some(c => !localCommentKeys.has(entryKey(c)));
    this.setState({ pendingMerge: { parsed, inboundInfo: inboundInfo || null, computed: { ...computed, notesMergeEntries, notesChanged, commentsChanged } } });
  }
  // A refresh-sourced pendingMerge (inboundInfo.kind === 'refresh') has a
  // matching entry in state.refreshJobs this project's own id -- once
  // the user has actually decided (confirm or cancel), that job is done
  // and must be cleared, or switchProject's own "surface an unreviewed
  // job" logic and the header chip's job count both keep treating it as
  // still outstanding forever. Broadcast afterward so another tab
  // watching the same job's chip clears it too (mirrors stageRefreshJob's
  // own broadcast-after-setState pattern).
  clearRefreshJobFor(pending) {
    if (!pending || !pending.inboundInfo || pending.inboundInfo.kind !== 'refresh') return null;
    const projectId = this.state.projectId;
    this.setState(s => {
      if (!s.refreshJobs[projectId]) return null;
      const refreshJobs = { ...s.refreshJobs };
      delete refreshJobs[projectId];
      return { refreshJobs };
    });
    return projectId;
  }
  confirmPendingMerge() {
    const pending = this.state.pendingMerge;
    if (!pending) return;
    // "Merge update" is only cosmetically disabled (cursor:not-allowed)
    // when there's genuinely nothing to merge -- guard for real here too,
    // same as onConfirmDeleteProject's own name-match check.
    if (!mergeHasRealChanges(this.state.issues, pending.computed)) return;
    const clearedJobProjectId = this.clearRefreshJobFor(pending);
    this.setState({ pendingMerge: null, gateOpenTimelineIssueId: null });
    if (clearedJobProjectId) this.broadcastRefreshJob(clearedJobProjectId);
    this.applyComputedMerge(pending.parsed, pending.computed, pending.inboundInfo);
  }
  cancelPendingMerge() {
    const clearedJobProjectId = this.clearRefreshJobFor(this.state.pendingMerge);
    this.setState({ pendingMerge: null, gateOpenTimelineIssueId: null });
    if (clearedJobProjectId) this.broadcastRefreshJob(clearedJobProjectId);
  }
  // "Back out this update" (tracker #196): reverts a past merge-log
  // record -- real merge or refresh alike -- by DELETING the entries it
  // introduced, not appending a corrective entry. Safe unconditionally,
  // no per-field "has this changed since" gate: removing a non-latest
  // entry (superseded by a later, independent edit) is inert on current
  // derived state by construction, since deriveIssueValues' latest-
  // sortKey-wins scan was never going to pick it anyway -- there's no
  // failure mode left for a gate to prevent. Safe specifically because
  // mergeLog itself is local-only and never exported (see docs/FORMAT.md
  // and tests/merge-provenance.spec.js) -- this was never a shared fact
  // for a replay/merge elsewhere to get confused by its absence.
  // fieldStillSafeToRevert/computeMergeRollbackEntries are left in place,
  // unused by this path (nothing here depends on them).
  rollbackMerge(mergeId) {
    const record = (this.state.mergeLog || []).find(r => r.id === mergeId);
    if (!record || record.revertedAt) return;
    this.setState(s => ({
      issues: s.issues.map(iss => {
        const issueSummary = (record.issues || []).find(x => x.id === iss.id);
        if (!issueSummary) return iss;
        const deleteIds = new Set((issueSummary.fields || []).map(f => f.resultEntryId).filter(Boolean));
        if (!deleteIds.size) return iss;
        const fields = {};
        for (const colId in iss.fields) fields[colId] = { history: iss.fields[colId].history.filter(h => !deleteIds.has(h.id)) };
        const withFields = { ...iss, fields };
        return { ...withFields, values: deriveIssueValues(withFields, s.fieldDefs), fieldRefs: deriveIssueFieldRefs(withFields, s.fieldDefs), deleted: issueIsDeleted(withFields) };
      })
    }));
    const projectId = this.state.projectId;
    this.readMergeLog(projectId).then(log => {
      log = log.map(r => r.id === mergeId ? { ...r, revertedAt: new Date().toISOString() } : r);
      return docStore.putMergeLog(this.storagePrefKey(projectId), log).then(() => {
        this.setState({ mergeLog: log });
        if (!ROOM_MODE_CAPABILITIES) this._docSyncChannel.postMessage({ type: 'merge-log-appended', projectId, log });
      });
    }).catch(e => console.warn('[tracker] failed to save merge log after revert:', e));
  }
  // The state glyph + tint for Level 1's provenance line (README §3):
  // a 16px glyph in a tinted rounded square -- signed green, unsigned
  // neutral, changed/damaged amber (the handoff's own §1.4: "two failure
  // modes fold into changed's visual treatment"). Reuses the SAME
  // green/amber CSS tokens the RAG field's own On track/At risk options
  // already use elsewhere in the product, not raw values lifted from the
  // mockup -- this app's colors, not the prototype's.
  sigGlyphFor(sigState) {
    if (sigState === 'signed') return { glyph: '✓', bg: 'var(--c32)', ink: 'var(--c33)' };
    if (sigState === 'changed' || sigState === 'damaged') return { glyph: '!', bg: 'var(--c29)', ink: 'var(--c30)' };
    return { glyph: '○', bg: 'var(--surface-selected)', ink: 'var(--text-secondary)' };
  }
  // Shared per-field row view, used by BOTH the ingest gate and Merge
  // History (README §5: "the same component... only the language
  // differs") -- settled-value pill, origin note, and (for a prose field)
  // the real tinted inline diff lines, styled here once rather than
  // duplicated in two render paths.
  buildMergeFieldRowView(f) {
    const DIFF_TINT = {
      context: { bg: 'transparent', ink: 'var(--text-secondary)', sign: '' },
      local: { bg: 'var(--c32)', ink: 'var(--c33)', sign: '+' },
      inbound: { bg: 'var(--c20)', ink: 'var(--c3)', sign: '+' },
      marker: { bg: 'var(--c29)', ink: 'var(--c30)', sign: '!' }
    };
    const diffLines = (f.diffLines || []).map((l, i) => {
      const t = DIFF_TINT[l.kind] || DIFF_TINT.context;
      return { n: i + 1, text: l.text, bg: t.bg, ink: t.ink, sign: t.sign, weight: l.kind === 'marker' ? '700' : '400' };
    });
    return {
      field: f.field, label: f.label, markers: f.markers || 0,
      editCount: f.editCount, editCountLabel: f.editCount === 1 ? '1 edit' : f.editCount + ' edits',
      origin: f.origin || '',
      isProse: !!f.isProse,
      settledText: f.settledText || '', settledIsPill: !!f.settledIsPill,
      settledPillBg: f.settledPillBg, settledPillFg: f.settledPillFg,
      showPlainSettled: !f.isProse && !f.settledIsPill,
      hasDiffLines: diffLines.length > 0, diffLines
    };
  }
  // Level 3, shared by the gate and Merge History (README §5: "the same
  // component... only the language differs"). Per-issue (not per-field --
  // "Show the timeline" combines every field the merge touched into one
  // down-is-time, across-is-the-copy view, README §3). Resolves each
  // event's value/prevValue through resolveFieldValueView so a select
  // field's own opaque option id never leaks into the timeline the way
  // it does in raw history -- this is the same resolution the settled-
  // value column already gets.
  buildMergeTimelineView(issue, fields, isOpen, onToggle) {
    const s = this.state;
    const rawEdits = (fields || []).reduce((n, f) => n + (f.value !== undefined ? 1 : ((f.localEntryIds || []).length + (f.incomingEntryIds || []).length)), 0);
    const events = (isOpen && issue) ? buildMergeIssueTimeline(issue, fields || []).map(e => {
      const def = s.fieldDefs[e.field] || {};
      const isProse = def.type === 'text';
      const valView = isProse ? { text: truncate(e.value === undefined || e.value === null ? '' : String(e.value), 70), isPill: false } : resolveFieldValueView(def, e.value);
      const hasPrev = e.prevValue !== null && e.prevValue !== undefined;
      const prevView = !hasPrev ? null : (isProse ? { text: truncate(String(e.prevValue), 70), isPill: false } : resolveFieldValueView(def, e.prevValue));
      // sortKey is only a genuine epoch ms timestamp for entries the real
      // app itself created (advanceSortKey is always Date.now()-based) --
      // a legacy/backfilled entry predating that convention can carry a
      // small non-epoch sortKey, which relativeAge would otherwise render
      // as a nonsense "Nd ago". Guard: only trust it past year 2000
      // (946684800000ms); fall back to the entry's own real time string
      // otherwise, for both the shown label and the hover tooltip.
      const hasRealSortKey = !!(e.sortKey && e.sortKey > 946684800000);
      return {
        isLocal: e.side === 'local', isInbound: e.side !== 'local',
        sideAttr: e.side === 'local' ? 'local' : 'inbound',
        timeAgo: hasRealSortKey ? relativeAge(e.sortKey) : (e.time || ''),
        fullTime: hasRealSortKey ? formatDateLabel(new Date(e.sortKey)) : (e.time || ''),
        actor: e.actor,
        fieldLabel: def.label || e.field,
        valueText: valView.text, valueIsPill: valView.isPill, valueBg: valView.bg, valueFg: valView.fg,
        hasPrev, prevText: hasPrev ? prevView.text : '', prevIsPill: hasPrev ? prevView.isPill : false, prevBg: hasPrev ? prevView.bg : null, prevFg: hasPrev ? prevView.fg : null
      };
    }) : [];
    return {
      open: isOpen,
      chev: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
      toggleLabel: isOpen ? 'Hide the timeline' : ('Show the timeline — ' + rawEdits + (rawEdits === 1 ? ' edit' : ' edits') + ' across both copies'),
      onToggle,
      diverged: events.length ? ('both copies matched until ' + events[0].timeAgo) : '',
      events
    };
  }
  // Tracker 728eeac8 -- CSV re-import's OWN review step, rendered and
  // confirmed/cancelled BEFORE pendingMerge/buildMergeGateViewModel ever
  // sees anything (see openCsvImportReview/confirmCsvImportReview).
  // Recomputed fresh on every render straight from pendingCsvImport's
  // own stashed csv/plan -- cheap, and means a key-column override
  // (onCsvImportKeyColumnChange) or a type pick on a new field
  // (onCsvImportFieldTypeChange) just needs a plain setState, no
  // separate "patch the view model" step to keep in sync.
  buildCsvImportReviewViewModel(s) {
    const pending = s.pendingCsvImport;
    if (!pending) return null;
    const plan = pending.plan;
    const keyColDef = plan.keyColumnId ? s.fieldDefs[plan.keyColumnId] : null;
    const matchModeLabel = plan.idColumnTrusted
      ? 'Matching rows by the "' + CSV_ID_COLUMN_HEADER + '" column.'
      : (keyColDef
        ? ('No usable "' + CSV_ID_COLUMN_HEADER + '" column found — matching rows by "' + (keyColDef.label || plan.keyColumnId) + '".')
        : 'No usable id or key column found — every row will be treated as new.');
    const summaryParts = [];
    if (plan.matchedByIdCount) summaryParts.push(plan.matchedByIdCount + ' matched by id');
    if (plan.matchedByKeyCount) summaryParts.push(plan.matchedByKeyCount + ' matched by key column');
    if (plan.newCount) summaryParts.push(plan.newCount + ' new');
    if (plan.untouchedIssueIds.length) summaryParts.push(plan.untouchedIssueIds.length + ' unchanged, left alone');
    if (plan.blankRowsSkipped) summaryParts.push(plan.blankRowsSkipped + ' blank row' + (plan.blankRowsSkipped === 1 ? '' : 's') + ' skipped');
    // Deliberately excludes commentStream/timestamp/multiselect fields
    // as key-column candidates -- none of those are sensible things to
    // match a CSV row's own key cell against exactly.
    const keyColumnCandidates = Object.keys(s.fieldDefs).filter(id => {
      const t = s.fieldDefs[id].type;
      return t !== 'commentStream' && t !== 'timestamp' && t !== 'multiselect';
    });
    // Tom's live feedback: a CSV column must be explicitly confirmed
    // for the key/title field, not silently guessed by label match --
    // this is what actually lets a mismatched header get caught and
    // fixed by the user instead of leaving the key field blank.
    const keyHeaderCandidates = (pending.csv.headers || [])
      .map(h => h.trim()).filter(Boolean)
      .filter(h => !(plan.idColumnTrusted && h.toLowerCase() === CSV_ID_COLUMN_HEADER.toLowerCase()));
    const keyFieldUnresolved = !!plan.keyFieldId && !plan.keyHeaderText;
    const canConfirm = !keyFieldUnresolved;
    return {
      newFields: plan.newFields.map(nf => ({
        header: nf.label,
        type: (pending.fieldTypeOverrides && pending.fieldTypeOverrides[nf.label]) || nf.suggestedType,
        onTypeChange: e => this.onCsvImportFieldTypeChange(nf.label, e.target.value)
      })),
      hasNewFields: plan.newFields.length > 0,
      newOptionGroups: Object.keys(plan.newOptionsByField).map(colId => {
        const def = s.fieldDefs[colId];
        const startCount = (def.options || []).length;
        return {
          colId, fieldLabel: (def && def.label) || colId,
          options: plan.newOptionsByField[colId].map((opt, i) => ({ label: opt.label, dotColor: col(nextPaletteColor(startCount + i)).dot }))
        };
      }),
      hasNewOptions: Object.keys(plan.newOptionsByField).length > 0,
      keyColumnCandidates: keyColumnCandidates.map(id => ({ id, label: s.fieldDefs[id].label || id })),
      // Binds to keyFieldId (the FIELD choice alone), not keyColumnId --
      // otherwise this picker would blank itself out the instant its
      // header goes unresolved, even though a field IS still chosen.
      keyColumnId: plan.keyFieldId || '',
      onKeyColumnChange: e => this.onCsvImportKeyColumnChange(e.target.value),
      hasKeyField: !!plan.keyFieldId,
      keyHeaderCandidates: keyHeaderCandidates.map(h => ({ value: h, label: h })),
      keyHeaderText: plan.keyHeaderText || '',
      onKeyHeaderChange: e => this.onCsvImportKeyHeaderChange(e.target.value),
      keyFieldUnresolved,
      matchModeLabel,
      summaryLine: summaryParts.join(' · '),
      warnings: plan.warnings,
      hasWarnings: plan.warnings.length > 0,
      canConfirm,
      confirmCursor: canConfirm ? 'pointer' : 'not-allowed',
      confirmBg: canConfirm ? 'var(--accent-fill)' : 'var(--n28)',
      confirmColor: canConfirm ? 'var(--ink-on-accent)' : 'var(--text-muted)',
      onCancel: () => this.cancelCsvImportReview(),
      onConfirm: () => this.confirmCsvImportReview()
    };
  }
  // Merge History project-panel section's own render-ready view model
  // (tracker #124, 5c3051e9, Level 3): most-recent-first, expandable per
  // record (mergeReviewId) into its real per-field breakdown, each field
  // further expandable (mergeReviewTimelineIssueId) into its two-lane
  // timeline (buildMergeFieldTimeline). computeMergeRollbackEntries is
  // only run for the expanded record -- cheap, but no reason to run it
  // for rows nobody's looking at.
  buildMergeGateViewModel(s) {
    if (!s.pendingMerge) return null;
    const vm = buildMergePreviewViewModel(s.pendingMerge.computed, s.pendingMerge.inboundInfo, s.fieldDefs);
    const glyph = this.sigGlyphFor(vm.sigState);
    const headlines = {
      signed: 'Signed by ' + (vm.exportedBy || 'unknown sender'),
      unsigned: 'Unsigned' + (vm.exportedBy ? (' · exported by ' + vm.exportedBy) : ' update'),
      changed: 'Signed by ' + (vm.exportedBy || 'this sender') + ' with a key you have not seen',
      damaged: 'Signature check failed'
    };
    const detailParts = [];
    if (vm.exportedAt) detailParts.push('exported ' + formatDateLabel(vm.exportedAt));
    if (vm.reason) detailParts.push(vm.reason);
    const envelope = s.pendingMerge.inboundInfo && s.pendingMerge.inboundInfo.envelope;
    const hasRealChanges = mergeHasRealChanges(s.issues, s.pendingMerge.computed);
    return {
      sigState: vm.sigState,
      sigGlyph: glyph.glyph, sigGlyphBg: glyph.bg, sigGlyphInk: glyph.ink,
      provenanceHeadline: headlines[vm.sigState] || headlines.unsigned,
      provenanceDetail: detailParts.join(' · '),
      hasEnvelope: !!envelope,
      recordsCount: vm.recordsCount,
      contentSha256Short: vm.contentSha256 ? vm.contentSha256.slice(0, 12) : '',
      showKeyStrip: vm.sigState === 'changed',
      keyFingerprintShort: vm.fingerprint ? vm.fingerprint.slice(0, 20) : '',
      lede: 'The file says who exported it and when, and the hash covers every record after the envelope. That identity is what the conflict markers below are named after — a marker read in six months still says which update carried the text in.',
      onTrustKey: () => {
        if (!vm.fingerprint || !vm.exportedBy || !envelope || !envelope.sig) return;
        const updated = rememberSenderTrust(this.state.exportTrustStore, vm.exportedBy, vm.fingerprint, envelope.sig.pubKeyJwk, new Date().toISOString());
        this.setState({ exportTrustStore: updated });
        try { localStorage.setItem(EXPORT_TRUST_KEY, JSON.stringify(updated)); } catch (e) {}
      },
      onKeepKey: () => {},
      // vm.issues only ever contains an entry for an issue that had a
      // touched FIELD or prose entry -- it misses a brand-new issue or a
      // comment-only change, neither of which populate mergeIssueSummaries
      // (see mergeHasRealChanges's own comment in wigwag-core.js), so the
      // real "is there anything to land at all" check has to go through
      // that helper rather than vm.issues.length alone.
      hasNoChanges: !hasRealChanges,
      issues: vm.issues.map(iss => {
        const mergedIssue = (s.pendingMerge.computed.mergedIssues || []).find(mi => mi.id === iss.issueId);
        const rawSummary = (s.pendingMerge.computed.mergeIssueSummaries || []).find(sm => sm.id === iss.issueId);
        const timelineOpen = s.gateOpenTimelineIssueId === iss.issueId;
        return {
          issueId: iss.issueId, shortId: String(iss.issueId).slice(0, 8), title: iss.title,
          fields: iss.fields.map(f => this.buildMergeFieldRowView(f)),
          // Needs the RAW summary field rows (localEntryIds/incomingEntryIds),
          // not vm.issues' own already-transformed render fields, which drop
          // those ids once turned into settledText/diffLines.
          timeline: this.buildMergeTimelineView(mergedIssue, rawSummary ? rawSummary.fields : [], timelineOpen, () => this.setState(st => ({ gateOpenTimelineIssueId: st.gateOpenTimelineIssueId === iss.issueId ? null : iss.issueId })))
        };
      }),
      primaryBg: hasRealChanges ? 'var(--accent-fill)' : 'var(--n28)',
      primaryHoverBg: hasRealChanges ? 'var(--c22)' : 'var(--n28)',
      primaryCursor: hasRealChanges ? 'pointer' : 'not-allowed',
      onConfirm: () => this.confirmPendingMerge(),
      onCancel: () => this.cancelPendingMerge()
    };
  }
  buildMergeHistoryViewModel(issuesByIdForMerge) {
    const s = this.state;
    const records = (s.mergeLog || []).slice().reverse().map(record => {
      const isExpanded = s.mergeReviewId === record.id;
      const rollbackPreview = isExpanded ? computeMergeRollbackEntries(record, issuesByIdForMerge, s.fieldDefs) : [];
      const revertableCount = rollbackPreview.filter(r => !r.skipped).length;
      const skippedCount = rollbackPreview.filter(r => r.skipped).length;
      const sigState = (record.source && record.source.sig_state) || 'unsigned';
      const glyph = this.sigGlyphFor(sigState);
      const isRefresh = !!(record.source && record.source.kind === 'refresh');
      const exportedBy = isRefresh ? ('Refreshed ' + (record.issues || []).reduce((n, s) => n + (s.fields || []).length, 0) + ' linked field(s)') : ((record.source && record.source.exported_by) || 'this browser');
      return {
        id: record.id,
        exportedBy,
        isRefresh,
        ingestedAtLabel: record.ingested_at ? formatDateLabel(record.ingested_at) : '',
        sigState,
        sigGlyph: glyph.glyph, sigGlyphBg: glyph.bg, sigGlyphInk: glyph.ink,
        hasEnvelope: !!record.source,
        recordsCount: record.source ? record.source.records : null,
        contentSha256Short: (record.source && record.source.content_sha256) ? record.source.content_sha256.slice(0, 12) : '',
        issueCount: (record.issues || []).length,
        needsAttention: mergeRecordNeedsAttention(record, issuesByIdForMerge),
        isExpanded,
        onToggle: () => this.setState(st => ({ mergeReviewId: st.mergeReviewId === record.id ? null : record.id, mergeReviewTimelineIssueId: null })),
        issues: !isExpanded ? [] : (record.issues || []).map(issueSummary => {
          const issue = issuesByIdForMerge[issueSummary.id];
          const title = (issue && issue.values && issue.values.title) || '(deleted issue)';
          const timelineOpen = s.mergeReviewTimelineIssueId === (record.id + ':' + issueSummary.id);
          const fields = issueSummary.fields.map(f => {
            const def = s.fieldDefs[f.field] || {};
            const isProse = f.outcome === 'merged' || f.outcome === 'merged-with-markers';
            const diff = (isProse && issue) ? buildMergeFieldDiffLines(issue, f, record.source || {}) : null;
            const settled = (!isProse && issue) ? mergeSettledValueView(issue, f.field, def) : null;
            return this.buildMergeFieldRowView({
              field: f.field, label: def.label || f.field, markers: f.markers || 0,
              editCount: (f.localEntryIds || []).length + (f.incomingEntryIds || []).length,
              origin: isProse ? '' : (f.outcome === 'newest-edit-wins' ? 'newest edit wins' : 'one copy only'),
              isProse,
              settledText: settled ? settled.text : '', settledIsPill: settled ? settled.isPill : false,
              settledPillBg: settled ? settled.bg : null, settledPillFg: settled ? settled.fg : null,
              diffLines: diff ? diff.lines : []
            });
          });
          const timelineKey = record.id + ':' + issueSummary.id;
          return {
            issueId: issueSummary.id, shortId: String(issueSummary.id).slice(0, 8), title, fields,
            timeline: this.buildMergeTimelineView(issue, issueSummary.fields, timelineOpen, () => this.setState(st => ({ mergeReviewTimelineIssueId: st.mergeReviewTimelineIssueId === timelineKey ? null : timelineKey })))
          };
        }),
        revertableCount, skippedCount,
        canRevert: isExpanded && !record.revertedAt && (record.issues || []).some(x => (x.fields || []).length),
        isReverted: !!record.revertedAt,
        onRollback: () => {
          this.confirmAction('Back out this update? This deletes the entries it introduced. Anything that hasn\'t changed since falls back to its prior value; anything edited again since is left untouched.', () => this.rollbackMerge(record.id), 'Back out');
        }
      };
    });
    return { records, isEmpty: records.length === 0 };
  }
  // Local-only merge log (README §2.3/§4) -- NEVER exported (see
  // buildSourceText/the export-envelope section of docs/FORMAT.md,
  // neither of which this record type ever passes through). Stored per
  // project, capped to the most recent 200 entries so it can't grow
  // unbounded across a long-lived project's lifetime.
  recordMergeLog(inboundInfo, issues) {
    const info = inboundInfo || {};
    const envelope = info.envelope || null;
    // A refresh carries a real envelope too (tracker #196 follow-up) --
    // self-signed by this identity's own key over just this operation's
    // own delta, not the whole project. Same envelope-shaped fields
    // either way; kind:'refresh' is the only thing that distinguishes
    // it from a real cross-identity merge's source.
    const source = envelope ? {
      exported_by: envelope.exported_by, exported_at: envelope.exported_at,
      project: envelope.project, records: envelope.records, content_sha256: envelope.content_sha256,
      sig_state: info.provenance ? info.provenance.sigState : 'unsigned', keyid: info.fingerprint || null,
      ...(info.kind === 'refresh' ? { kind: 'refresh' } : {})
    } : null;
    const record = buildMergeRecord({
      id: 'mrg_' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)),
      ingestedAt: new Date().toISOString(),
      ingestedBy: this.state.identityEmail || '',
      source,
      issues
    });
    const projectId = this.state.projectId;
    this.readMergeLog(projectId).then(log => {
      log = [...log, record];
      if (log.length > 200) log = log.slice(log.length - 200);
      return docStore.putMergeLog(this.storagePrefKey(projectId), log).then(() => {
        this.setState({ mergeLog: log });
        if (!ROOM_MODE_CAPABILITIES) this._docSyncChannel.postMessage({ type: 'merge-log-appended', projectId, log });
      });
    }).catch(e => console.warn('[tracker] failed to save merge log:', e));
  }
  // Shared entry point for the file-based and paste-based "Apply update"
  // flows. An update is only ever applied to the project it's actually
  // for -- never force-merged into whatever's currently open. A file for
  // a DIFFERENT project you already have switches you there and applies
  // it (the "update the right project" path); a file matching no project
  // you have offers to bring it in as a new one instead (mirrors "Import
  // project from file…"'s own handling, reusing importParsedAsNewProject
  // directly). Declining either leaves the currently open project
  // untouched -- there is no remaining path that merges an update into
  // the wrong project.
  handleApplyUpdateParsed(parsed, suggestedName, inboundInfo) {
    if (!parsed.fields && !parsed.issues.length) { window.alert('Could not read that as a tracker export.'); return; }
    if (parsed.projectId && parsed.projectId === this.state.projectId) { this.previewMerge(parsed, inboundInfo); return; }
    const currentName = (this.state.projects.find(m => m.id === this.state.projectId) || {}).name || 'this project';
    const match = parsed.projectId ? this.state.projects.find(m => m.id === parsed.projectId) : null;
    if (match) {
      this.confirmAction('This file is an update for "' + match.name + '", not "' + currentName + '". Switch to "' + match.name + '" and apply it there?', () => {
        this.switchProject(match.id, () => this.previewMerge(parsed, inboundInfo));
      }, 'Switch');
      return;
    }
    const newProjectLabel = parsed.projectName ? ' ("' + parsed.projectName + '")' : '';
    this.confirmAction('This file looks like a brand new project' + newProjectLabel + ', not an update to "' + currentName + '". Import it as a new project instead?', () => {
      this.importParsedAsNewProject(parsed, suggestedName);
    }, 'Import');
  }
  // Lands a final issue list: re-runs applyLinkedRules (merged source data
  // may recompute bound fields differently) and logs any resulting
  // changes the same way setFieldRule/setFieldLinkedSource already do.
  // fieldDefs, if given, is the already-unioned result computed back in
  // startMerge(). notices merges into mergeNotices (transient, per-row,
  // cleared by viewing that row -- see onDismissMergeNotice).
  applyMergedIssues(mergedIssues, fieldDefs, projectHistory, notices, parsed) {
    let maxIncomingSortKey = this._lastSortKey;
    mergedIssues.forEach(iss => {
      for (const colId in (iss.fields || {})) {
        for (const h of (iss.fields[colId].history || [])) { if (h.sortKey > maxIncomingSortKey) maxIncomingSortKey = h.sortKey; }
      }
    });
    this._lastSortKey = maxIncomingSortKey;
    const beforeByIssue = {};
    mergedIssues.forEach(iss => { beforeByIssue[iss.id] = iss.values; });
    const notesPatch = (!this.state.projectNotes && parsed && parsed.projectNotes) ? { projectNotes: parsed.projectNotes } : {};
    // projectComments (comments on the PROJECT itself, distinct from an
    // issue's own commentStream field) stay a flat array, never folded
    // into any fields map -- entryKey (format v2's generic id-or-legacy-
    // composite key, already falling back to .text when there's no
    // .value) replaces the old comment-specific commentKey here, now
    // that comments use the same {id, actor, text, sortKey} shape as
    // every other entry rather than a dedicated commentKey/author pair.
    const commentsPatch = { projectComments: unionByKey(this.state.projectComments || [], (parsed && parsed.projectComments) || [], c => entryKey(c)) };
    this.setState(s => Object.assign(
      { issues: mergedIssues.map(iss => settleLinkedRules({ ...iss }, effectiveFieldDefs(s.fieldDefs, s.localFieldBindings), this.liveRuleCtx(iss.id))) },
      fieldDefs ? { fieldDefs, projectHistory, columnOrder: reconcileColumnOrder(this.state.columnOrder, fieldDefs, this.state.hiddenFieldIds) } : {},
      notesPatch, commentsPatch
    ));
    mergedIssues.forEach(iss => this.logDerivedChanges(iss.id, beforeByIssue[iss.id] || {}));
    this.checkForNewMentions(mergedIssues);
    this.checkForSubscribedIssueUpdates(mergedIssues);
  }
  logDerivedChanges(issueId, beforeValues, excludeColId, beforeFieldRefs) {
    const iss = this.findIssue(issueId);
    if (!iss) return;
    const entries = computeDerivedChangeEntries(iss, beforeValues, this.effectiveFieldDefs(), excludeColId, beforeFieldRefs);
    for (const e of entries) {
      const committed = this.appendSignedHistory(issueId, { text: e.text, field: e.colId, value: e.value, fieldRef: e.fieldRef || null });
      this.recordLocalDerivedEntryId(issueId, e.colId, committed.id);
    }
  }
  // Strictly-increasing sortKey for every history entry/comment this app
  // generates, so two events written in the same millisecond never tie.
  nextSortKey() {
    this._lastSortKey = advanceSortKey(this._lastSortKey);
    return this._lastSortKey;
  }
  // Real (if unsigned -- there's no live identity action to sign against
  // for a field the app itself is seeding, not a person adding) "Created
  // field" entries for a starter field set, one per field, in fieldDefs'
  // own key order. Mirrors submitNewField's own entry shape exactly so a
  // starter field's Activity history reads no differently from one a user
  // added by hand right after project creation.
  starterFieldHistory(fieldDefs, actor, email) {
    const entries = [];
    for (const id in fieldDefs) {
      entries.push({
        id: crypto.randomUUID(), actor, email,
        text: 'Created field "' + (fieldDefs[id].label || id) + '"',
        field: id, value: fieldDefs[id], origin: 'authored',
        sortKey: this.nextSortKey(), sig: null, pubKey: null
      });
    }
    return entries;
  }
  // Project-level history was NOT restructured by format v2 -- stays a
  // flat, field-tagged array (see docs/FORMAT_V2.md's scoping note, and
  // signableProjectEntryPayload's own comment in wigwag-core.js) -- only
  // the signature wrapper changed here.
  appendProjectHistory({ text, field, value, origin }) {
    const s = this.state;
    const entryBase = {
      id: crypto.randomUUID ? crypto.randomUUID() : 'ph-' + Date.now() + '-' + Math.random().toString(36).slice(2),
      actor: this.displayName(), email: s.identityEmail || '',
      text, field: field || null, value: field ? value : undefined,
      origin: origin || 'authored',
      sortKey: this.nextSortKey()
    };
    const projectId = this.state.projectId;
    commitSignedEntry(entryBase, {
      signable: signableProjectEntryPayload(projectId, entryBase),
      redacted: redactedProjectEntryPayload(projectId, entryBase)
    }, {
      sign: (payload) => this.signPayload(payload),
      insertUnsigned: (entry) => this.setState(st => {
        const projectHistory = [...st.projectHistory, entry];
        const derivedNotes = deriveProjectNotes(projectHistory);
        const derivedCode = deriveProjectCode(projectHistory);
        return { projectHistory, fieldDefs: deriveFieldDefs(projectHistory), projectNotes: derivedNotes != null ? derivedNotes : st.projectNotes, projectCode: derivedCode != null ? derivedCode : st.projectCode };
      }),
      patchSignature: (id, sortKey, sig, pubKey) => this.setState(st => ({
        projectHistory: st.projectHistory.map(h => h.id === id ? { ...h, sig, pubKey } : h)
      })),
      currentPubKey: () => this.state.identityPublicKeyJwk
    });
    return { ...entryBase, sig: null, pubKey: null };
  }
  // Format v2: an issue-level entry drops text/origin entirely (field
  // becomes the fields-map key, not stored on the entry itself) and
  // folds fieldRef into value as {title, href} when the field is linked
  // -- see docs/FORMAT_V2.md. One uniform shape for every system,
  // wigwag included: a wigwag-internal cross-project link's own href is
  // just a wigwag: URI (buildWigwagUri), resolved back into
  // {system:'wigwag', projectId, issueId, from, path, ref} on read by
  // deriveIssueFieldRefs (parseWigwagUri) -- this closes the "known
  // open item" FORMAT_V2.md itself flagged as not worked out, per Tom's
  // own suggestion to give it an href too instead of a second shape.
  // Every call site keeps passing `field` (the colId) and may still
  // pass a `text`/`origin` (now silently ignored -- left harmless
  // rather than ripped out of every caller, since neither carries any
  // remaining meaning to strip by hand at each site).
  // The fieldRef-folded-into-value shape (docs/FORMAT_V2.md) factored out
  // of appendSignedHistory so multi-issue linking's own popover add/
  // remove paths (which rebuild a raw per-element value directly from
  // issue.values/fieldRefs, never through appendSignedHistory itself for
  // every element) can fold ONE element the exact same way, instead of
  // duplicating this href/system check.
  foldIssueFieldRef(value, fieldRef) {
    const href = fieldRef && fieldRef.system === 'wigwag' ? buildWigwagUri(fieldRef) : (fieldRef && fieldRef.href);
    return href ? { title: value, href } : value;
  }
  appendSignedHistory(issueId, { field, value, fieldRef }) {
    const colId = field;
    // Multi-issue linking: a 2+-entry commit already builds its own
    // array of (string | {title, href}) elements and calls this with
    // that array as `value` directly (no sibling fieldRef -- each
    // element carries its own href already) -- pass it through as-is,
    // never re-wrap the whole array under one shared href.
    const finalValue = Array.isArray(value) ? value : this.foldIssueFieldRef(value, fieldRef);
    const entryBase = {
      id: crypto.randomUUID ? crypto.randomUUID() : 'h-' + Date.now() + '-' + Math.random().toString(36).slice(2),
      actor: this.displayName(),
      value: finalValue,
      sortKey: this.nextSortKey()
    };
    commitSignedEntry(entryBase, {
      signable: signableEntryPayload(issueId, entryBase),
      redacted: redactedEntryPayload(issueId, entryBase)
    }, {
      sign: (payload) => this.signPayload(payload),
      insertUnsigned: (entry) => this.setState(st => ({
        issues: st.issues.map(iss => {
          if (iss.id !== issueId) return iss;
          const fields = { ...iss.fields, [colId]: { history: [...((iss.fields[colId] && iss.fields[colId].history) || []), entry] } };
          const withFields = { ...iss, fields };
          return { ...withFields, values: deriveIssueValues(withFields, st.fieldDefs), fieldRefs: deriveIssueFieldRefs(withFields, st.fieldDefs), deleted: issueIsDeleted(withFields) };
        })
      })),
      patchSignature: (id, sortKey, sig, pubKey) => this.setState(st => ({
        issues: st.issues.map(iss => {
          if (iss.id !== issueId || !iss.fields[colId]) return iss;
          return { ...iss, fields: { ...iss.fields, [colId]: { history: iss.fields[colId].history.map(h => h.id === id ? { ...h, sig, pubKey } : h) } } };
        })
      })),
      currentPubKey: () => this.state.identityPublicKeyJwk
    });
    return { ...entryBase, sig: null, pubKey: null };
  }
  loadSecrets() {
    try {
      const raw = localStorage.getItem(SECRETS_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      Object.assign(this.state, {
        githubToken: saved.githubToken || this.state.githubToken,
        identityEmail: saved.identityEmail || this.state.identityEmail,
        identityPublicKeyJwk: saved.identityPublicKeyJwk || this.state.identityPublicKeyJwk,
        identityPrivateKeyJwk: saved.identityPrivateKeyJwk || this.state.identityPrivateKeyJwk,
        knownIdentities: saved.knownIdentities || this.state.knownIdentities
      });
      IDENTITY_PROXY_FIELDS.forEach(f => {
        this.state[f.url] = saved[f.url] || this.state[f.url];
        this.state[f.secret] = saved[f.secret] || this.state[f.secret];
      });
    } catch (e) { console.warn('[tracker] failed to load saved secrets:', e); }
  }
  persistSecrets() {
    try {
      const s = this.state;
      // GitHub-token keychain migration (tracker 46100efc): this legacy
      // blob mirrors s.githubToken into localStorage too, independent of
      // (and otherwise completely bypassing) persistIdentities' own
      // redaction -- writing the real token straight back to disk here
      // on every single render would silently defeat the whole
      // migration. Same Tauri+githubTokenConfigured gate as there.
      const active = this.state.identities.find(i => i.id === s.activeIdentityId);
      const redactToken = this.isTauriConnectorRuntime() && active && active.githubTokenConfigured;
      localStorage.setItem(SECRETS_KEY, JSON.stringify(Object.assign({
        githubToken: redactToken ? undefined : s.githubToken,
        identityEmail: s.identityEmail,
        identityPublicKeyJwk: s.identityPublicKeyJwk, identityPrivateKeyJwk: s.identityPrivateKeyJwk,
        knownIdentities: s.knownIdentities
      }, identityProxyFieldsFrom(s))));
    } catch (e) { console.warn('[tracker] failed to save secrets:', e); }
  }
  // Reads the ACTIVE project's own document -- this.state.projectId is
  // already set by loadProjectIndex() (which runs first in the
  // constructor) by the time this is called.
  async loadPersistedAsync() {
    const projectId = this.state.projectId;
    let doc = null;
    try {
      doc = await docStore.getDoc(projectId);
    } catch (e) {
      console.warn('[tracker] failed to load saved state:', e);
      this.setState({
        localDocLoading: false,
        columnFilterExcludedIds: computeColumnFilterExcludedIds(this.state.columnFilters, this.state.issues, this.state.fieldDefs),
        sortSnapshot: computeSortSnapshot(this.state.sort, this.state.issues, this.state.fieldDefs)
      }, () => { this.setupAppearanceControl(); this.resolveDeepLinkFromHash(true); });
      return;
    }
    if (!doc || typeof doc !== 'object') {
      // No doc at all yet (brand-new project with nothing persisted) --
      // mirrors the original's own early return, which likewise skipped
      // columnOrder/mergeLog recomputation in this exact case (whatever
      // defaults are already in state are already correct for a project
      // that was *just* created moments earlier by whichever path led
      // here). The one genuinely new thing Phase 3 adds is the loading
      // gate itself, which must still clear regardless.
      this.setState({
        localDocLoading: false,
        columnFilterExcludedIds: computeColumnFilterExcludedIds(this.state.columnFilters, this.state.issues, this.state.fieldDefs),
        sortSnapshot: computeSortSnapshot(this.state.sort, this.state.issues, this.state.fieldDefs)
      }, () => { this.setupAppearanceControl(); this.resolveDeepLinkFromHash(true); });
      return;
    }
    let patch = null;
    try {
      this._docIssuesBaseline[projectId] = JSON.stringify(doc.issues || []);
      const hiddenFieldIds0 = this.hiddenFieldIdsFor(projectId) || this.state.hiddenFieldIds;
      const fieldDefs0 = doc.fieldDefs || this.state.fieldDefs;
      const issues0 = doc.issues || this.state.issues;
      const projectHistory0 = doc.projectHistory || this.state.projectHistory;
      const projectNotes0 = doc.projectNotes || this.state.projectNotes;
      const hadTimestampFieldsBeforeHydrate = ['created', 'updated'].every(tid => fieldDefs0 && fieldDefs0[tid]);
      const hydratedProject = hydrateProject(fieldDefs0, projectHistory0, projectNotes0);
      const projectBackfillChanged = hydratedProject.projectHistory !== projectHistory0;
      const fieldDefs = hydratedProject.fieldDefs;
      const projectHistory = hydratedProject.projectHistory;
      let projects = this.state.projects;
      if (hydratedProject.projectName) {
        const meta = projects.find(m => m.id === projectId);
        if (meta && meta.name !== hydratedProject.projectName) {
          projects = projects.map(m => m.id === projectId ? { ...m, name: hydratedProject.projectName } : m);
        }
      }
      let projectNotes = projectNotes0;
      if (hydratedProject.projectNotes != null && hydratedProject.projectNotes !== projectNotes0) {
        projectNotes = hydratedProject.projectNotes;
      }
      let projectCode = this.state.projectCode;
      if (hydratedProject.projectCode != null && hydratedProject.projectCode !== projectCode) {
        projectCode = hydratedProject.projectCode;
      }
      let hiddenFieldIds = hiddenFieldIds0;
      if (!hadTimestampFieldsBeforeHydrate) {
        hiddenFieldIds = [...hiddenFieldIds0, ...['created', 'updated'].filter(tid => !hiddenFieldIds0.includes(tid))];
      }
      const hydratedIssues = issues0.map(iss => hydrateIssue(iss, fieldDefs));
      // Format v2: hydrateIssue no longer backfills anything into an
      // issue's own fields (backfillIssueHistoryFromValues/
      // migrateLegacyComments are retired -- see docs/FORMAT_V2.md) --
      // this is permanently false now, kept only so _shouldPersist below
      // still reads correctly if a per-issue migration concern is ever
      // reintroduced.
      const backfillChangedSomething = hydratedIssues.some((iss, i) => iss.fields !== issues0[i].fields);
      patch = {
        fieldDefs, issues: hydratedIssues, projectHistory, projects, hiddenFieldIds, projectNotes, projectCode,
        githubRepo: doc.githubRepo || this.state.githubRepo,
        githubRepoPath: doc.githubRepoPath || this.state.githubRepoPath,
        githubRepoBranch: doc.githubRepoBranch || this.state.githubRepoBranch,
        githubTokenOverride: doc.githubTokenOverride || this.state.githubTokenOverride,
        projectComments: doc.projectComments || this.state.projectComments,
        _shouldPersist: backfillChangedSomething || projectBackfillChanged
      };
    } catch (e) {
      console.warn('[tracker] failed to load saved state:', e);
      patch = {};
    }
    patch.columnOrder = reconcileColumnOrder(this.columnOrderFor(projectId), patch.fieldDefs || this.state.fieldDefs, patch.hiddenFieldIds || this.state.hiddenFieldIds);
    patch.columnFilterExcludedIds = computeColumnFilterExcludedIds(this.state.columnFilters, patch.issues || this.state.issues, patch.fieldDefs || this.state.fieldDefs);
    patch.sortSnapshot = computeSortSnapshot(this.state.sort, patch.issues || this.state.issues, patch.fieldDefs || this.state.fieldDefs);
    patch.mergeLog = await this.readMergeLog(projectId);
    const shouldPersist = patch._shouldPersist;
    delete patch._shouldPersist;
    patch.localDocLoading = false;
    this.setState(patch, () => { this.setupAppearanceControl(); this.resolveDeepLinkFromHash(true); });
    if (shouldPersist) this.persist();
    const finalIssues = patch.issues || this.state.issues;
    this.checkForNewMentions(finalIssues);
    this.checkForSubscribedIssueUpdates(finalIssues);
  }
  // Local-only merge log (README §2.3/§4, tracker #123/#124) -- reads the
  // per-project localStorage list recordMergeLog appends to. Never part
  // of the synced doc (see docKey/persist above) and never exported.
  async readMergeLog(projectId) {
    try { return await docStore.getMergeLog(this.storagePrefKey(projectId)); } catch (e) { return []; }
  }
  persist() {
    this._persistChain = (this._persistChain || Promise.resolve())
      .then(() => this._persistOnce())
      .catch(e => console.warn('[tracker] failed to save state:', e));
    return this._persistChain;
  }
  async _persistOnce() {
    const s = this.state;
    if (!s.projectId) return;
    if (s.localDocLoading || s.roomModeBootstrapping) return;
    if (!s.projects.some(p => p.id === s.projectId)) return;
    const outgoingIssues = s.issues.map(({ values, fieldRefs, fieldLoading, ...rest }) => rest);
    const outgoingIssuesText = JSON.stringify(outgoingIssues);
    const onDisk = await docStore.getDoc(s.projectId);
    let onDiskIssuesText = null;
    if (onDisk) {
      try { onDiskIssuesText = JSON.stringify(onDisk.issues || []); } catch (e) { /* corrupt on-disk doc -- fall through and overwrite it */ }
    }
    const baseline = this._docIssuesBaseline[s.projectId];
    if (onDiskIssuesText != null && baseline != null && onDiskIssuesText !== baseline && onDiskIssuesText !== outgoingIssuesText) {
      this.adoptExternalIssues(onDisk);
      return;
    }
    const doc = {
      fieldDefs: s.fieldDefs,
      issues: outgoingIssues,
      projectHistory: s.projectHistory,
      githubRepo: s.githubRepo, githubRepoPath: s.githubRepoPath, githubRepoBranch: s.githubRepoBranch, githubTokenOverride: s.githubTokenOverride,
      projectNotes: s.projectNotes, projectComments: s.projectComments
    };
    await docStore.putDoc(s.projectId, doc);
    this._docIssuesBaseline[s.projectId] = outgoingIssuesText;
    this._projectSummaries[s.projectId] = buildProjectSummaryFromDoc(doc);
    if (!ROOM_MODE_CAPABILITIES) {
      const docJson = JSON.stringify(doc);
      if (docJson !== this._lastDocSyncJson[s.projectId]) {
        this._lastDocSyncJson[s.projectId] = docJson;
        this._docSyncChannel.postMessage({ type: 'doc-saved', projectId: s.projectId, doc });
      }
    }
  }
  // Pulls the on-disk issues for the active project into this tab's own
  // state instead of overwriting them -- persist()'s own reaction to
  // detecting that disk moved since this tab last saw it. fieldDefs comes
  // from the disk doc itself when present (matches how the storage-event
  // listener above hydrates), since this tab's own fieldDefs may not be
  // what actually produced these issues.
  adoptExternalIssues(doc) {
    try {
      const fieldDefsForHydration = doc.fieldDefs || this.state.fieldDefs;
      const hydratedIssues = (doc.issues || []).map(iss => hydrateIssue(iss, fieldDefsForHydration));
      this._docIssuesBaseline[this.state.projectId] = JSON.stringify(doc.issues || []);
      this.setState({ issues: hydratedIssues });
    } catch (err) { console.warn('[tracker] failed to adopt external issues:', err); }
  }
  componentDidUpdate() { this.ensureHeaderPattern(); this.persist(); this.persistSecrets(); this.persistProjectIndex(); this.persistIdentities(); this.persistAiClients(); this.persistCommentReads(); this.persistColumnWidths(); this.persistColumnWrap(); this.persistColumnNoTruncate(); this.persistColumnOrder(); this.persistHiddenFieldIds(); this.persistColumnFilters(); this.applyPendingForcedLayout(); this.persistSort(); this.maybeScheduleGithubPush(); this.hydrateMarkdownBodies(); this.autoGrowTextareas(); this.maybeMeasureTableOverflow(); this.maybeMeasureStatusBarOverflow(); this.maybeMeasureKanbanOverflow(); this.recomputeAddItemPlaceholder(); this.mcpNoteActiveProject(); this.mcpSyncEnabled(); }
  // Covers every markdown-rendered surface in the app -- issue/project
  // comments, project notes, and (as of the text-field markdown feature)
  // every plain 'text' field's cell/slide-over display -- all through the
  // same data-raw-text-attribute + innerHTML pattern, since the template
  // engine HTML-escapes every {{ }} interpolation (see the comment above
  // escapeHtml()).
  // In a table cell ('cell' mode) only the box ticks -- the item's text
  // still selects/edits the cell. In the slide-over ('line' mode) the
  // whole line ticks, except a link inside it, which still opens.
  handleTaskClick(e) {
    const t = e.target;
    if (!t || !t.closest) return;
    const host = t.closest('[data-task-mode]');
    if (!host) return;
    const mode = host.getAttribute('data-task-mode');
    if (mode !== 'cell' && mode !== 'line') return;
    let line = null;
    const box = t.closest('.md-task-box');
    if (box) line = box.getAttribute('data-task-line');
    else if (mode === 'line') {
      if (t.closest('a, .wigwag-ref-pill')) return;
      const li = t.closest('.md-task');
      if (li && host.contains(li)) line = li.getAttribute('data-task-line');
    }
    if (line == null) return;
    e.stopPropagation();
    e.preventDefault(); // state, not the DOM, decides the box -- the re-render shows the result
    if (host.getAttribute('data-task-locked') === 'true') return;
    const issueId = host.getAttribute('data-task-issue');
    const colId = host.getAttribute('data-task-col');
    if (box) this._pendingTaskFocus = { issueId, colId, mode, line: Number(line) };
    this.toggleTaskInField(issueId, colId, Number(line));
  }
  // Re-reads the field's CURRENT text from state (never the DOM), flips
  // the one character inside that line's brackets, and commits through
  // the same path as any text edit -- a signed history entry, sync, etc.
  // If the line is no longer a task (the text changed underneath), it
  // does nothing.
  toggleTaskInField(issueId, colId, line) {
    const iss = this.findIssue(issueId);
    const def = this.effectiveDef(colId);
    if (!iss || !def || def.type !== 'text' || def.linkedSourceId) return;
    const next = toggleTaskLine(iss.values[colId] || '', line);
    if (next == null) return;
    this.commitFieldValue(issueId, colId, next);
  }
  hydrateMarkdownBodies() {
    document.querySelectorAll('[data-testid="comment-md"], [data-testid="notes-body"], [data-testid="project-comment-md"], [data-testid="text-field-md"]').forEach(el => {
      const raw = el.getAttribute('data-raw-text') || '';
      // Checklists (tracker f900d357): only an element that opts in via
      // data-task-mode ('cell'/'line', set on text-field cells and the
      // slide-over's text fields) renders checkboxes -- comments, notes and
      // comment streams carry no such attribute and render as before.
      const taskMode = el.getAttribute('data-task-mode') || 'off';
      const taskLocked = el.getAttribute('data-task-locked') === 'true';
      const cacheKey = raw + '\u0000' + taskMode + (taskLocked ? ':locked' : '');
      if (el.__mdRaw !== cacheKey) {
        el.innerHTML = taskMode === 'off' ? renderMarkdown(raw) : renderMarkdown(raw, { tasks: 'interactive', disabled: taskLocked });
        el.__mdRaw = cacheKey;
        const pf = this._pendingTaskFocus;
        if (pf && taskMode !== 'off' && el.getAttribute('data-task-issue') === pf.issueId && el.getAttribute('data-task-col') === pf.colId && taskMode === pf.mode) {
          const box = el.querySelector('.md-task-box[data-task-line="' + pf.line + '"]');
          if (box) { box.focus({ preventScroll: true }); this._pendingTaskFocus = null; }
        }
      }
      el.querySelectorAll('.wigwag-ref-pill').forEach(pill => {
        const rawRef = pill.getAttribute('data-wigwag-ref') || '';
        const wg = this.wigwagUrlMatch(rawRef);
        const resolved = wg ? this.resolveWigwagRef(wg) : { found: false, label: 'Unknown wigwag reference' };
        const shortLabel = wg && wg.issueId ? '#' + wg.issueId.slice(0, 8) : resolved.label;
        pill.innerHTML = '<svg width="10" height="10" viewBox="0 0 44 44" style="margin-left:5px; margin-right:2px; vertical-align:0;"><path d="M0 0h44v44H0z" fill="#EF4755"></path><path d="M14 14h16v16H14z" fill="#fff"></path></svg>' + escapeHtml(shortLabel);
        pill.title = resolved.label;
        pill.style.cssText = 'font-size:12.5px; color: var(--c13); text-decoration:none; cursor:pointer;' + (resolved.found ? '' : ' opacity:0.6;');
        pill.onclick = e => { e.preventDefault(); if (wg) this.openWigwagRef(wg); };
      });
      // Media attachments (tracker e16588b6): same placeholder-pill ->
      // real-content hydration shape as wigwag-ref-pill just above, but
      // the "real content" lookup is a synchronous local Map read
      // (mediaIndexHasHash/mediaIndexSizeFor), never a fetch -- a
      // present reference becomes a file card, a missing one the same
      // footprint grayed/dashed with a click-to-ask popover, matching
      // the design doc's "same click target position/size so the layout
      // doesn't shift when a file arrives."
      const mediaAuthor = el.getAttribute('data-media-author') || '';
      const mediaContext = el.getAttribute('data-media-context') || '';
      const mediaIssueId = el.getAttribute('data-media-issue-id') || '';
      el.querySelectorAll('.wigwag-media-pill').forEach(pill => {
        const hash = pill.getAttribute('data-media-hash') || '';
        const filename = pill.getAttribute('data-media-filename') || '';
        const fileIconSvg = '<svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="M4 1.5h5l3 3v8.5a1 1 0 01-1 1H4a1 1 0 01-1-1v-10.5a1 1 0 011-1z"></path><path d="M9 1.5v3h3"></path></svg>';
        const present = this.mediaIndexHasHash(hash);
        // Images render inline instead of the generic file card (Tom:
        // "images should render inline... with a sensible max visual
        // size") -- mediaImageUrlFor returns null on the first render
        // after a reload (bytes not fetched yet), which falls through to
        // the ordinary present-file-card below as a loading state until
        // the async read resolves and setState() re-hydrates.
        const imageUrl = present && isImageFilename(filename) ? this.mediaImageUrlFor(hash) : null;
        if (imageUrl) {
          pill.style.cssText = 'display:inline-block; vertical-align:middle; cursor:pointer; padding:4px; border:1px solid var(--border); background:var(--surface); border-radius:8px; text-decoration:none; color:inherit; max-width:100%; box-sizing:border-box;';
          pill.innerHTML = '<img src="' + imageUrl + '" alt="' + escapeHtml(filename) + '" style="display:block; max-width:320px; max-height:320px; width:auto; height:auto; border-radius:4px; object-fit:contain;">' +
            '<span style="display:block; margin-top:4px; max-width:320px; font-size:10.5px; color:var(--text-tertiary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">' + escapeHtml(filename) + ' · ' + escapeHtml(humanFileSize(this.mediaIndexSizeFor(hash) || 0)) + '</span>';
          pill.setAttribute('data-testid', 'media-card-image');
          pill.onclick = e => { e.preventDefault(); this.openMediaFile(hash, filename, mediaIssueId); };
          return;
        }
        pill.style.cssText = 'display:inline-flex; align-items:center; gap:8px; width:200px; max-width:100%; box-sizing:border-box; padding:8px 10px; border-radius:8px; cursor:pointer; vertical-align:middle; text-decoration:none; color:inherit;';
        if (present) {
          pill.style.cssText += 'border:1px solid var(--border); background:var(--surface);';
          pill.innerHTML = '<span style="color:var(--text-secondary); display:flex;">' + fileIconSvg + '</span>' +
            '<span style="min-width:0; flex:1;"><span style="display:block; font-size:12px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--text-primary);">' + escapeHtml(filename) + '</span>' +
            '<span style="display:block; font-size:10.5px; color:var(--text-tertiary);">' + escapeHtml(humanFileSize(this.mediaIndexSizeFor(hash) || 0)) + '</span></span>';
          pill.setAttribute('data-testid', 'media-card-present');
          pill.onclick = e => { e.preventDefault(); this.openMediaFile(hash, filename, mediaIssueId); };
        } else {
          pill.style.cssText += 'border:1.5px dashed var(--border-strong); background:var(--surface-hover);';
          pill.innerHTML = '<span style="position:relative; display:inline-flex; color:var(--text-placeholder); flex-shrink:0;">' + fileIconSvg +
            '<svg width="11" height="11" viewBox="0 0 16 16" style="position:absolute; bottom:-2px; right:-3px; color:var(--text-tertiary);"><circle cx="8" cy="8" r="7" fill="var(--surface-hover)" stroke="currentColor" stroke-width="1.2"></circle><path d="M5 5l6 6M11 5l-6 6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"></path></svg></span>' +
            '<span style="min-width:0; flex:1;"><span style="display:block; font-size:12px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--text-tertiary);">' + escapeHtml(filename) + '</span>' +
            '<span style="display:block; font-size:10.5px; color:var(--text-placeholder);">not stored locally</span></span>';
          pill.setAttribute('data-testid', 'media-card-missing');
          pill.onclick = e => { e.preventDefault(); this.toggleMissingMediaPopover(hash, filename, mediaAuthor, mediaContext, e); };
        }
      });
    });
  }
  autoGrowTextareas() {
    const MAX_HEIGHT = 300;
    document.querySelectorAll('[data-testid="new-comment-input"], [data-testid="comment-edit-input"], [data-testid="text-field-edit-textarea"]').forEach(el => {
      if (el.__grownFor === el.value) return;
      // The table's in-place edit textarea must FILL its cell (align-self:
      // stretch to the row's height) while still growing the row when its
      // own content is taller -- an explicit height would defeat the
      // stretch, so it gets its content height as a min-height instead.
      // Measured at height:0 so a stretched textarea's scrollHeight
      // (never less than its clientHeight) can't ratchet min-height up.
      if (el.closest('[data-testid="field-cell"]')) {
        el.style.minHeight = '0';
        el.style.height = '0';
        const contentHeight = el.scrollHeight + (el.offsetHeight - el.clientHeight);
        el.style.height = '';
        el.style.minHeight = Math.max(34, Math.min(contentHeight, MAX_HEIGHT)) + 'px';
        el.style.overflowY = contentHeight > MAX_HEIGHT ? 'auto' : 'hidden';
        el.__grownFor = el.value;
        return;
      }
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, MAX_HEIGHT) + 'px';
      el.style.overflowY = el.scrollHeight > MAX_HEIGHT ? 'auto' : 'hidden';
      el.__grownFor = el.value;
    });
  }
  state = {
    projectId: null,
    bootOverlayPhase: 'visible',
    deepLinkNotice: null,
    appUpdateAvailable: false,
    markdownCopiedKey: null,
    unknownProjectNotice: null,
    unknownProjectCold: null,
    connectRemoteOpen: false,
    connectRemoteAddress: '',
    connectRemoteParsed: null,
    connectRemoteEditingParts: false,
    connectRemoteProbeResults: null,
    connectRemoteBusy: false,
    connectRemoteError: '',
    projects: [],
    identities: [],
    activeIdentityId: null,
    lastActiveProjectByIdentity: {},
    commentReads: {},
    issueSubscriptions: {},
    mentionNotificationsEnabled: (function () { try { return localStorage.getItem(MENTION_NOTIFICATIONS_KEY) === '1'; } catch (e) { return false; } })(),
    // wigwag-mcp-spec.md: AI Clients + Grants -- loaded for real in
    // loadAiClients() (constructor-time, pre-mount, like loadIdentities);
    // these []s are just the pre-load shape so every reader has
    // something iterable even before that runs.
    aiClients: [],
    aiGrants: [],
    aiClientNewName: '',
    aiClientConfigCopyLabel: 'Copy',
    mcpEnabled: false,
    aiSidecarPath: null,
    // Share-with-AI dialog drafts (project panel) -- reset each time the
    // dialog opens, see openShareWithAiDialog().
    aiShareClientId: '',
    aiShareScopes: { comment: true, edit: true, delete: false, schema: false },
    aiShareDurationMs: AI_GRANT_DEFAULT_MS,
    exportTrustStore: (function () { try { return JSON.parse(localStorage.getItem(EXPORT_TRUST_KEY) || '{}'); } catch (e) { return {}; } })(),
    lastIngestProvenance: null,
    // Tracker #124 (5c3051e9): the not-yet-applied result of previewMerge(),
    // shown as the ingest gate ("Merge update" / "Not now") -- see
    // previewMerge/confirmPendingMerge/cancelPendingMerge. Per-tab, not
    // per-project (a pending decision doesn't survive a project switch).
    pendingMerge: null,
    // Tracker 728eeac8: the not-yet-confirmed CSV import review step that
    // runs BEFORE pendingMerge/previewMerge -- resolves everything
    // CSV-specific (new fields, new select/multiselect options, which
    // row maps to which issue) first, so previewMerge's own gate only
    // ever has to show a real per-issue/per-field diff against fieldDefs
    // that already exist, exactly like a JSONL update. See
    // openCsvImportReview/confirmCsvImportReview below.
    pendingCsvImport: null,
    // Which issue's Level 3 timeline is expanded within the gate --
    // per-issue (not per-field, README §3: "Show the timeline" combines
    // every field an issue's merge touched into one view).
    gateOpenTimelineIssueId: null,
    // Local-only merge log (per project -- reloaded in loadPersisted/
    // switchProject, appended to by recordMergeLog). Backs the "Merge
    // history" project-panel section (Level 3).
    mergeLog: [],
    // Which past merge log record (if any) is expanded in the Merge
    // History project-panel section, and which one field's Level-3
    // timeline within it is expanded. Ephemeral UI state -- reset on
    // project switch/panel close like the rest of the panel's own state.
    mergeReviewId: null,
    mergeReviewTimelineIssueId: null,
    // The Tauri desktop app has no synchronous equivalent of the web
    // Notification.permission property (isPermissionGranted() below is
    // async) -- starts as 'default' there (same as a browser that's never
    // been asked) and componentDidMount kicks off the real check, updating
    // this once it resolves.
    notificationPermission: ((window.__TAURI__ && window.__TAURI__.notification) ? 'default' : (window.Notification ? Notification.permission : 'unsupported')),
    testNotificationResult: null,
    // Tracker #205: auto-update (Tauri desktop only). checkState tracks
    // the check() call itself; phase tracks what happens after the user
    // confirms (download/install/relaunch) -- kept separate since a
    // failed download shouldn't erase the fact an update IS available.
    installedAppVersion: '',
    updateCheckState: 'idle', updateInfo: null, pendingUpdate: null,
    updatePhase: 'idle', updateDismissed: false, updateError: '',
    // Connected Sources (Phase 1): custom, user-defined connectors --
    // global/device-wide, not per-project (see CONNECTED_SOURCES_KEY's
    // own comment in wigwag-core.js), hydrated once here rather than on
    // every project switch. connectorPickerOpen is the transient
    // pattern-conflict picker state ({ issueId, colId, matches }) when a
    // paste matches more than one custom connector's patterns.
    connectedSources: this.loadConnectedSources(),
    connectorPickerOpen: null,
    connectorFormOpen: null,
    // Visual half of the slide transition (Settings <-> connector
    // editor) -- connectorFormOpen is the slot (mounts/unmounts the
    // editor), this drives the actual transform, same dual-state idiom
    // as slideOverIssueId/slideOverVisible (see closeSlideOver).
    connectorFormVisible: false,
    builtinFormOpen: null,
    addSourceTypePickerOpen: false,
    switcherOpen: false,
    switcherScopeId: null,
    addIdentityOpen: false,
    newIdentityLabelDraft: '',
    newIdentityEmailDraft: '',
    emailGateOpen: false,
    emailGateDraft: '',
    attributionGateOpen: false,
    attributionGateMode: 'first',
    attributionGateSelectedId: null,
    attributionGateAddOpen: false,
    missingMediaPopover: null,
    tableOverflow: false,
    rowsBelow: 0,
    rowsFitting: 0,
    pasteImportOpen: false,
    pasteImportDraft: '',
    pasteMergeOpen: false,
    pasteMergeDraft: '',
    deleteProjectConfirmOpen: false,
    deleteProjectNameDraft: '',
    confirmDialog: null,
    trackerNameEditing: false,
    trackerNameDraft: '',
    identityEmail: '',
    identityPublicKeyJwk: null,
    identityPrivateKeyJwk: null,
    knownIdentities: {},
    githubToken: '',
    // null (not editing) means the field displays s.githubToken, the
    // real committed value -- typing sets this WITHOUT touching
    // s.githubToken/identities/localStorage at all (tracker 033296ea:
    // "saved on type" is a bad paradigm for a credential). Only
    // onSaveGithubToken commits it; onCancelGithubToken resets to null.
    githubTokenDraft: null,
    // undefined (never set) means "never confirmed" -- distinct from an
    // explicit null, which confirmGithubIdentityToken sets only after a
    // confirmation attempt actually failed. Both read as falsy via ==
    // null, so the view-model checks === undefined specifically where
    // that distinction matters (showGithubTokenConfirmedText).
    githubTokenConfirmedRepoCount: undefined,
    githubTokenExpiresAt: null,
    githubRepo: '',
    githubRepoPath: 'tracker.jsonl',
    githubRepoBranch: '',
    githubTokenOverride: '',
    githubSyncStatus: 'disconnected',
    githubSyncError: '',
    githubLastSyncedAt: null,
    jiraProxyUrl: 'http://localhost:8934',
    jiraProxySecret: '',
    salesforceProxyUrl: 'http://localhost:8936',
    salesforceProxySecret: '',
    githubProxyUrl: '',
    githubProxySecret: '',
    googleDriveProxyUrl: '',
    googleDriveProxySecret: '',
    pushRelayUrl: 'http://localhost:8939',
    pushRelaySecret: '',
    pushNotificationsStatus: '',
    pushNotificationsError: '',
    statusBarOverflowOpen: false,
    statusBarRowFits: true,
    switcherRowContextMenu: null,
    settingsOpen: false,
    settingsSection: 'identity',
    exportMenuOpen: false,
    proposeLayoutConfirmOpen: false,
    proposeLayoutForce: false,
    sendCopied: false,
    sourceViewOpen: false,
    copyLabel: 'Copy',
    addFieldOpen: false,
    addFieldAnchorLeft: 0, addFieldAnchorTopPx: 0, addFieldAnchorBottomPx: 0, addFieldOpenUpward: false, addFieldMaxHeightPx: 400,
    addItemOpen: false,
    addItemDraft: '',
    // Tauri-only context-connector hint on the add-item placeholder --
    // which of addItemPlaceholderVariants() currently fits the real
    // input width. Not reset on project switch (not per-project data);
    // recomputeAddItemPlaceholder keeps it correct via componentDidUpdate
    // and the window resize handler.
    addItemPlaceholderVariantIdx: 0,
    // Tracker #191: bulk-link-issues-from-a-multi-line-paste. bulkPasteLines
    // is null when inactive, else the raw pasted lines (array of strings) --
    // everything else is re-derived fresh from it every render (see
    // buildBulkPasteViewModel), same "recompute, don't cache" discipline as
    // the merge-gate's own pendingMerge/buildMergeGateViewModel.
    bulkPasteLines: null,
    bulkPasteReviewOpen: false,
    bulkPasteShowLinkedList: false,
    bulkPasteShowUnlinkedList: false,
    bulkSummaryOpen: false,
    bulkSummaryAnchorLeft: 0, bulkSummaryAnchorTopPx: 0, bulkSummaryAnchorBottomPx: 0, bulkSummaryOpenUpward: false, bulkSummaryMaxHeightPx: 400,
    newFieldName: '',
    newFieldType: 'text',
    filterQuery: '',
    widgetFilterOpen: false,
    jumpDismissed: false,
    jumpActiveIndex: 0,
    refreshJobsPopoverOpen: false,
    globalSearchOpen: false,
    globalSearchQuery: '',
    globalSearchIndex: 0,
    // Tracker #198: { [projectId]: RefreshJob }. Deliberately not reset
    // by switchProject -- a job must survive navigating away from its
    // own project (see stageRefreshJob/the header job chip).
    refreshJobs: {},
    filterSuggestDismissed: true,
    filterSuggestActiveIndex: 0,
    filterSuggestAnchorLeft: 0,
    filterSuggestAnchorTopPx: 0,
    sort: { colId: null, dir: 'asc' },
    sortSnapshot: null,
    columnFilters: {},
    columnFilterExcludedIds: [],
    selectedIssueIds: [],
    focusAnchorId: null, rowMoveAnnouncement: '', rowDrag: null,
    bulkFieldMenuOpen: false,
    bulkCopyMenuOpen: false,
    bulkFieldMenuColId: null,
    bulkTextDraft: '',
    bulkMultiDraft: {},
    isMobileViewport: false,
    mobileActiveSheet: null,
    mobileSheetDragY: 0,
    mobileSheetDragging: false,
    mobileHeaderCollapsed: false,
    mobileSyncDetailOpen: false,
    mobileOverflowOpen: false,
    // tracker #153 (45556022): the compact header's Receive toolbar
    // segment opens a small 2-item menu (Apply update / Import project)
    // instead of performing one action directly, since those were two
    // genuinely different existing flows before this -- separate from
    // the "···" overflow now that Share/Apply update/Project settings
    // have their own direct toolbar icons.
    mobileReceiveMenuOpen: false,
    mobileFilterOpen: false,
    mobileAddOpen: false,
    mobileAddIdentityOpen: false,
    mobileSettingsSection: null,
    columnWidths: {},
    columnWrap: {},
    columnNoTruncate: {},
    columnOrder: defaultColumnOrder(),
    draggingColId: null, dragOverColId: null, dragOverSide: null,
    kanbanColId: null, draggingKanbanIssueId: null, dragOverKanbanOptId: null, kanbanDragGhost: null, kanbanColOverflow: {}, freezeColId: null,
    draggingRuleRowIndex: null, dragOverRuleRowIndex: null, dragOverRuleRowSide: null,
    hiddenFieldIds: [],
    openColMenuId: null,
    colMenuAnchorLeft: 0, colMenuAnchorTopPx: 0, colMenuAnchorBottomPx: 0, colMenuOpenUpward: false, colMenuMaxHeightPx: 400,
    fieldEditorColId: null,
    fieldEditorNewOptLabel: '',
    fieldEditorLabelDraft: null,
    fieldEditorOptionLabelDrafts: {},
    colorPickerOptIndex: null,
    ruleBuilderColId: null,
    ruleBuilderVisible: false,
    ruleTestIssueId: null,
    ruleTestLiveOverride: null,
    ruleTestLiveLoading: false,
    ruleTestLiveError: '',
    activeCell: null,
    selectedCell: null,
    editDraft: '',
    optionFilterQuery: '',
    slideOverIssueId: null,
    slideOverVisible: false,
    foreignRef: null,
    foreignSlideOverVisible: false,
    foreignDoc: undefined,
    newCommentDraft: '',
    commentStreamDrafts: {},
    editingCommentFieldId: null,
    editingCommentId: null,
    editCommentDraft: '',
    editingProjectCommentId: null,
    editProjectCommentDraft: '',
    activityTab: 'comments',
    slideOverCopyLinkLabel: 'Copy link',
    issueJsonViewOpen: false,
    issueJsonCopyLabel: 'Copy JSON',
    projectNotes: '',
    projectComments: [],
    projectCode: null,
    projectCodeEditing: false,
    projectCodeDraft: '',
    projectCodeError: '',
    projectPanelSection: 'notes',
    projectLinkCopyLabel: 'Copy link',
    projectNotesOpen: false,
    projectNotesVisible: false,
    projectNoteEditing: false,
    projectNoteDraft: '',
    projectCommentDraft: '',
    fieldDefs: defaultFieldDefs(),
    issues: [],
    projectHistory: []
  };

  findIssue(id) { return this.state.issues.find(i => i.id === id); }

  startEdit(issueId, colId, current) { this.setState({ activeCell: { issueId, colId }, editDraft: current || '' }); }
  // The two-click gate itself: first click on a cell selects it; a second
  // click on the SAME already-selected cell runs onCommit (enter text
  // edit, or open the select/multiselect popover). Bypassed by the
  // dropdown arrow and by clicking a resolved Title, both of which act
  // immediately on one click -- see buildTextCell/buildSelectCell/buildMultiCell.
  cellClickGate(issueId, colId, onCommit) {
    const sel = this.state.selectedCell;
    const isSelected = sel && sel.issueId === issueId && sel.colId === colId;
    if (isSelected) {
      this.setState({ selectedCell: null });
      onCommit();
    } else {
      this.setState({ selectedCell: { issueId, colId }, activeCell: null });
    }
  }

  // Pure shape recognition, no gating -- the inverse used both by the
  // public gated matcher below (new paste-dispatch, where reachability
  // genuinely matters) and by matchedIdFromHref (re-deriving an
  // EXISTING ref's own matchedId for refresh/sameRef comparison, which
  // must work regardless of current configuration -- comparing
  // identity, not deciding reachability).
  parseGithubUrl(text) {
    const t = (text || '').trim();
    const full = t.match(/^https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/(?:issues|pull)\/(\d+)\/?$/i);
    if (full) return { owner: full[1], repo: full[2], num: full[3] };
    const shorthand = t.match(/^([\w.-]+)\/([\w.-]+)#(\d+)$/);
    if (shorthand) return { owner: shorthand[1], repo: shorthand[2], num: shorthand[3] };
    return null;
  }
  // Same duplication-for-consistency as parseGithubUrl just above --
  // real logic lives in wigwag-core.js's parseGithubShortId, this is
  // just the this.-callable mirror connectorMatches below uses.
  parseGithubShortId(text) {
    return parseGithubShortId(text);
  }
  // Pure shape recognition only -- gating (is this kind even reachable
  // right now) and the {fetchedVia, matchedId, href} paste-dispatch
  // shape live in connectorMatches below, which reuses these directly
  // (also still reused by matchedIdFromHref, unrelated to paste gating).
  parseJiraKey(text) {
    return parseJiraKey(text);
  }
  // URL-only -- a Salesforce Id (006Nz00000jD3mCIAS)
  // isn't something anyone types from memory the way a short Jira key is,
  // so there's no bare-id form to also accept. Handles both the modern
  // Lightning shape (object-name path segment optional -- some orgs' URLs
  // omit it) and the older classic-UI shape.
  // The Lightning pattern is deliberately domain-agnostic on the host
  // (matches the path shape anywhere, not just *.lightning.force.com) --
  // a PASTED link is typically on the org's own lightning.force.com
  // domain, but fetchSalesforceData's own constructed `url` (what
  // actually gets persisted as href, and what matchedIdFromHref later
  // re-parses on refresh) builds the SAME /lightning/r/<Type>/<id>/view
  // path on the SOAP login's returned instanceUrl instead, which is
  // typically *.my.salesforce.com -- restricting the host here used to
  // make a real refresh's own id re-derivation silently fail (confirmed
  // regression, caught by external-auth.spec.js's own bound-source-
  // rules-read-after-refresh coverage).
  parseSalesforceId(text) {
    const t = (text || '').trim();
    let m = t.match(/\/lightning\/r\/(?:[\w]+\/)?([a-zA-Z0-9]{15,18})\/view\/?(?:[?#].*)?$/i);
    if (m) return m[1];
    m = t.match(/^https?:\/\/[\w-]+\.(?:my\.)?salesforce\.com\/([a-zA-Z0-9]{15,18})\/?(?:[?#].*)?$/i);
    return m ? m[1] : null;
  }
  // The host of a pasted URL, for connectorMatches' own soft
  // disambiguation below -- null for anything that isn't a parseable
  // absolute URL (a bare Jira key, a Salesforce id, any plain text).
  hostFromUrl(text) {
    try { return new URL((text || '').trim()).host; } catch (e) { return null; }
  }
  // Unified paste-dispatch matcher -- replaces githubUrlMatch/
  // jiraKeyMatch/salesforceUrlMatch/customConnectorMatches. Every
  // connectedSources entry (real, or -- for GitHub specifically -- the
  // same synthetic always-reachable stand-in connectedSourcesForDispatch
  // appends -- see its own comment) is tried once: a kind-tagged entry
  // reuses the matching pure parser (parseGithubUrl/parseJiraKey/
  // parseSalesforceId), gated by builtinKindReachable (so an
  // unconfigured/disabled/Tauri-less instance never claims a shape it
  // can't actually fetch); an untagged (true macro) entry runs its own
  // saved patterns through the same regex engine customConnectorMatches
  // always used, gated on isTauriConnectorRuntime (every macro connector
  // needs it, unlike github). Returns the shared {connector, fetchedVia,
  // matchedId, href} shape every caller (commitEdit, createIssueFromText,
  // classifyBulkPasteLines) already expects.
  connectorMatches(draft) {
    const t = (draft || '').trim();
    if (!t) return [];
    const ctx = { tauriConnectorRuntime: this.isTauriConnectorRuntime() };
    const kindMatches = [];
    const macroMatches = [];
    for (const c of this.connectedSourcesForDispatch()) {
      if (c.enabled === false) continue;
      if (c.kind) {
        if (!builtinKindReachable(c, ctx)) continue;
        // A bare "#123" never carries which repo it means on its own --
        // unlike parseGithubUrl's owner/repo#N forms below, it only ever
        // resolves against THIS connector's own confirmed-repos list
        // (set once its credential has been verified live against the
        // API -- see confirmGithubCredentialRepos, Commit 2). Zero
        // confirmed repos (never verified, or verification failed) means
        // no candidates at all, same as any other non-match -- never
        // guess. One candidate per confirmed repo, same as a connector
        // whose patterns happen to match more than one way; the existing
        // ambiguous-match picker already generalizes to show them (see
        // connectorPickerMatches' repo-qualified name below).
        if (c.kind === 'github') {
          const shortNum = this.parseGithubShortId(t);
          if (shortNum != null) {
            for (const full of (c.confirmedRepos || [])) {
              const slash = full.indexOf('/');
              if (slash < 0) continue;
              const owner = full.slice(0, slash), repo = full.slice(slash + 1);
              kindMatches.push({ connector: c, fetchedVia: c.id, matchedId: { owner, repo, num: shortNum }, href: 'https://github.com/' + owner + '/' + repo + '/issues/' + shortNum });
            }
            continue;
          }
          // An internal alias convention (a made-up org-specific ticket
          // numbering scheme) for an issue that's secretly just a GitHub
          // issue in ONE specific repo -- this connector's own aliasPattern/aliasRepo
          // (Settings' Alias section, github-kind only) recognizes the
          // alias text directly and resolves straight to a plain,
          // portable github.com/owner/repo/issues/N href, no url-shape
          // trickery needed to keep this connector's own credential/
          // branding (see applyLinkToField's akaText handling for how
          // the alias text itself survives as a title prefix instead).
          if (c.aliasPattern && c.aliasRepo) {
            let aliasMatch = null;
            try { aliasMatch = new RegExp('^(?:' + c.aliasPattern + ')$').exec(t); } catch (e) {}
            if (aliasMatch && aliasMatch[1]) {
              const slash = c.aliasRepo.indexOf('/');
              if (slash > 0) {
                const owner = c.aliasRepo.slice(0, slash), repo = c.aliasRepo.slice(slash + 1);
                const num = aliasMatch[1];
                kindMatches.push({ connector: c, fetchedVia: c.id, matchedId: { owner, repo, num, akaText: t }, href: 'https://github.com/' + owner + '/' + repo + '/issues/' + num });
                continue;
              }
            }
          }
        }
        if (c.kind === 'gitlab') {
          // Only links on THIS instance's own host -- a self-hosted
          // instance must never claim (and fetch with its own token) a
          // gitlab.com link, or vice versa.
          const gl = parseGitlabUrl(t);
          if (!gl || gl.host !== (this.hostFromUrl(c.rootUrl) || '').toLowerCase()) continue;
          kindMatches.push({ connector: c, fetchedVia: c.id, matchedId: gl, href: gitlabWebUrl(gl) });
          continue;
        }
        const matchedId = c.kind === 'github' ? this.parseGithubUrl(t)
          : c.kind === 'jira' ? this.parseJiraKey(t)
          : c.kind === 'salesforce' ? this.parseSalesforceId(t)
          : null;
        if (matchedId == null) continue;
        const href = c.kind === 'github' ? 'https://github.com/' + matchedId.owner + '/' + matchedId.repo + '/issues/' + matchedId.num : null;
        kindMatches.push({ connector: c, fetchedVia: c.id, matchedId, href });
      } else {
        if (!ctx.tauriConnectorRuntime) continue;
        for (const p of c.patterns || []) {
          let re;
          try { re = new RegExp('^(?:' + p.regex + ')$'); } catch (e) { continue; }
          const m = re.exec(t);
          // href is left null here, same as the old jiraKeyMatch/
          // salesforceUrlMatch -- a connector's real record URL only
          // comes back from the macro's own fetch result (data.url).
          if (m) { macroMatches.push({ connector: c, fetchedVia: c.id, matchedId: (m[1] || m[0]), href: null }); break; }
        }
      }
    }
    // Kind-tagged (github/jira/salesforce) matches take strict priority
    // over untagged (macro) ones, same as the old gh||jira||sf chain
    // short-circuiting before customConnectorMatches ever ran -- an
    // unrelated custom connector whose own pattern happens to ALSO
    // match (e.g. a broad `[A-Z]+-\d+` ticket-key pattern colliding
    // with a real Jira key) must never turn a deterministic built-in
    // match into a false "matches more than one source" ambiguity.
    const raw = kindMatches.length ? kindMatches : macroMatches;
    // GitHub-specific soft disambiguation: 2+ GitHub instances matching
    // the SAME owner/repo (e.g. a full browse URL or owner/repo#N
    // shorthand, parsed identically for every candidate) narrows
    // silently to whichever one's own confirmedRepos actually includes
    // that repo -- mirrors resolveRefSystem's identical repo-aware
    // disambiguation, wigwag-core.js. Needed because the host-based
    // narrowing just below is always a no-op for GitHub specifically:
    // its rootUrl is the API base (api.github.com), never the browse
    // host (github.com) matchedId/href use here, so two cloud GitHub
    // instances could never otherwise be told apart even when only one
    // of them can actually see the repo being pasted. Left ambiguous
    // (raw, unfiltered) when 2+ candidates confirm the same repo --
    // that's a genuine "which credential" choice only the user can make.
    if (raw.length >= 2 && raw[0].matchedId && raw[0].matchedId.owner && raw[0].matchedId.repo) {
      const repoKey = (raw[0].matchedId.owner + '/' + raw[0].matchedId.repo).toLowerCase();
      const repoNarrowed = raw.filter(m => Array.isArray(m.connector.confirmedRepos) && m.connector.confirmedRepos.some(r => (r || '').toLowerCase() === repoKey));
      if (repoNarrowed.length === 1) return repoNarrowed;
    }
    // Soft disambiguation: when 2+ matches share a kind AND the pasted
    // text is itself a URL, a host match against each candidate's own
    // rootUrl narrows silently to the one actually-matching instance --
    // e.g. two configured Jira servers, paste a full browse URL on one
    // of them rather than a bare key (which has no host to narrow by,
    // and genuinely is ambiguous between them).
    const host = this.hostFromUrl(t);
    if (!host || raw.length < 2) return raw;
    const narrowed = raw.filter(m => this.hostFromUrl(m.connector.rootUrl) === host);
    return narrowed.length === 1 ? narrowed : raw;
  }
  // Matches EITHER a raw local-instance deep link (any scheme/origin/path,
  // since "local instance path" varies machine to machine -- only the
  // portable #/project/<id>(/issue/<id>) suffix matters) OR an
  // already-canonical wigwag: URI (so re-pasting an already-translated
  // link, e.g. copied from another project's field, still resolves).
  // Whole-string match, matching connectorMatches' own contract
  // (paste-to-resolve gates on the ENTIRE field value, not a substring).
  wigwagUrlMatch(text) {
    const t = (text || '').trim();
    let m = t.match(/^wigwag:\/project\/([^\/?\s]+)(?:\/issue\/([^\/?\s]+))?\/?(?:\?(\S*))?$/);
    if (m) {
      const q = this.parseWigwagQuery(m[3]);
      return { form: 'project', projectId: decodeURIComponent(m[1]), issueId: m[2] ? decodeURIComponent(m[2]) : null, from: q.from || null, path: q.path || null, ref: q.ref || null };
    }
    m = t.match(/^wigwag:\/remote\/([^\/?\s]+)\/([^\/?\s]+)\/([^\/?\s]+)(?:\/issue\/([^\/?\s]+))?\/?(?:\?(\S*))?$/);
    if (m) {
      const q = this.parseWigwagQuery(m[5]);
      return { form: 'remote', host: decodeURIComponent(m[1]), owner: decodeURIComponent(m[2]), repo: decodeURIComponent(m[3]), issueId: m[4] ? decodeURIComponent(m[4]) : null, path: q.path || null, ref: q.ref || null };
    }
    m = t.match(/^(?:(?:https?|file):\/\/[^\s#]*)?#\/project\/([^\/\s]+)(?:\/issue\/([^\/\s]+))?\/?$/);
    if (m) return { form: 'project', projectId: decodeURIComponent(m[1]), issueId: m[2] ? decodeURIComponent(m[2]) : null, from: null, path: null, ref: null };
    return null;
  }
  parseWigwagQuery(qs) {
    const out = {};
    if (!qs) return out;
    for (const pair of qs.split('&')) {
      const eq = pair.indexOf('=');
      const k = eq === -1 ? pair : pair.slice(0, eq);
      const v = eq === -1 ? '' : pair.slice(eq + 1);
      if (k) out[decodeURIComponent(k)] = decodeURIComponent(v);
    }
    return out;
  }
  resolveWigwagProjectId(wg) {
    if (!wg) return null;
    const form = wg.form || 'project';
    if (form === 'project') return wg.projectId;
    if (form === 'remote') {
      const ownerRepo = (wg.owner + '/' + wg.repo).toLowerCase();
      for (const p of this.state.projects) {
        const repo = p.id === this.state.projectId ? this.state.githubRepo : this.projectGithubRepo(p.id);
        if ((repo || '').toLowerCase() === ownerRepo) return p.id;
      }
    }
    return null;
  }
  // Reads another project's own stored githubRepo without switching to
  // it -- same lightweight cross-project doc read resolveWigwagRef and
  // the mobile sheet's own per-project summaries already use.
  projectGithubRepo(projectId) {
    const summary = this._projectSummaries[projectId];
    return summary ? summary.githubRepo : '';
  }
  // Same dual-path read resolveWigwagRef itself uses: the active
  // project's own code is read live off state (always fresh, including
  // an edit still mid-flight before persist() has a chance to refresh
  // _projectSummaries), any other project's off the summary cache.
  projectCodeFor(projectId) {
    if (projectId === this.state.projectId) return this.state.projectCode;
    const summary = this._projectSummaries[projectId];
    return summary ? summary.projectCode : null;
  }
  // Reads another project's own stored repo-sync path/branch alongside
  // its repo, for wigwagLinkSuffix below.
  projectGithubRepoInfo(projectId) {
    const summary = this._projectSummaries[projectId];
    if (!summary || !summary.githubRepo) return null;
    return { repo: summary.githubRepo, path: summary.githubRepoPath || 'tracker.jsonl', branch: summary.githubRepoBranch || '' };
  }
  // Builds the ?from=/path=/ref= suffix for a wigwag: link pointing at
  // projectId -- from= is emitted whenever that project has a connected
  // repo. path= is ALWAYS stated too, even when it's just 'tracker.jsonl'
  // -- deliberately not treated as an implicit default a reader has to
  // already know about; this is the ONLY information a recipient without
  // projectId locally gets to go on (see connectRemotePrefillFromWigwagRef),
  // so it has to carry everything the LINKING browser already knows about
  // where the file actually lives, explicitly, not by convention. ref= is
  // the one exception: when no branch is pinned (githubRepoBranch empty,
  // meaning "follow the repo's current default branch"), there's no
  // concrete value to state without an extra live GitHub API call at
  // link-creation time -- omitted there means exactly "no ref pinned",
  // not "forgot to say".
  wigwagLinkSuffix(projectId) {
    const info = projectId === this.state.projectId
      ? (this.state.githubRepo ? { repo: this.state.githubRepo, path: this.state.githubRepoPath || 'tracker.jsonl', branch: this.state.githubRepoBranch || '' } : null)
      : this.projectGithubRepoInfo(projectId);
    if (!info) return '';
    const params = ['from=' + encodeURIComponent('github.com/' + info.repo), 'path=' + encodeURIComponent(info.path)];
    if (info.branch) params.push('ref=' + encodeURIComponent(info.branch));
    return '?' + params.join('&');
  }
  // The monospace "which link failed" reference shown on the
  // unknown-project screens -- prefers the from= address hint (readable,
  // e.g. "acme-corp/wigwag#42") over the bare id, since we don't have the
  // project and so don't know its name.
  wigwagReferenceLabel(wg) {
    if (!wg) return 'unknown';
    if (wg.from) return wg.from + (wg.issueId ? '#' + wg.issueId : '');
    if (wg.form === 'remote') return wg.owner + '/' + wg.repo + (wg.issueId ? '#' + wg.issueId : '');
    return (wg.projectId ? wg.projectId.slice(0, 8) : 'project') + (wg.issueId ? '#' + wg.issueId : '');
  }
  // Prose (comments/notes/type:'text' fields) translation: rewrites every
  // raw local-instance deep link found ANYWHERE inside a larger string
  // into its canonical wigwag: form, at commit time -- so what's actually
  // PERSISTED is location-independent, not tied to this browser's own
  // origin/path. Already-canonical wigwag: links pass through untouched
  // (the regex only matches the http(s)/file raw-link shape).
  translateWigwagLinksInText(text) {
    if (!text) return text;
    return text.replace(/\b(?:(?:https?|file):\/\/[^\s#]*)?#\/project\/([^\/\s]+)(?:\/issue\/([^\/\s]+))?\/?/g, (m, pid, iid) => {
      const projectId = decodeURIComponent(pid);
      const issueId = iid ? decodeURIComponent(iid) : null;
      const suffix = this.wigwagLinkSuffix(projectId);
      return 'wigwag:/project/' + encodeURIComponent(projectId) + (issueId ? '/issue/' + encodeURIComponent(issueId) : '') + suffix;
    });
  }
  // Resolution is always local and synchronous (localStorage, never a
  // fetch) -- unlike GitHub/Jira/Salesforce there's no staleness to
  // guard against, so this can just be called fresh on every render
  // instead of needing a cache or a loading/refresh cycle. issueId's
  // doc may be the currently-active project (read from live state) or a
  // different one (read directly from its own stored doc, same pattern
  // already used by the mobile sheet's per-project issue counts).
  resolveWigwagRef(wg) {
    const projectId = this.resolveWigwagProjectId(wg);
    if (!projectId) {
      if (wg && wg.form === 'remote') return { found: false, label: wg.owner + '/' + wg.repo + ' (not connected)' };
      return { found: false, label: 'Unknown wigwag project' };
    }
    const project = this.state.projects.find(p => p.id === projectId);
    if (!project) return { found: false, label: 'Unknown wigwag project' };
    const issueId = wg.issueId || null;
    if (!issueId) return { found: true, label: project.name };
    let issueTitle = null;
    if (projectId === this.state.projectId) {
      const iss = this.state.issues.find(i => i.id === issueId);
      issueTitle = iss && iss.values ? iss.values.title : null;
    } else {
      const summary = this._projectSummaries[projectId];
      const iss = summary ? summary.issues.find(i => i.id === issueId) : null;
      issueTitle = iss ? iss.title : null;
    }
    return { found: true, label: project.name + (issueTitle ? ' / ' + issueTitle : ' / (issue not found)') };
  }
  // In-app navigation for a wigwag: link click -- reuses the exact same
  // hash route + resolveDeepLinkFromHash() the address bar/Back-Forward
  // already drive, so cross-identity switching and the "not in this
  // browser" notice both come for free instead of being reimplemented.
  openWigwagRef(wg) {
    const projectId = this.resolveWigwagProjectId(wg);
    if (!projectId || !this.state.projects.some(p => p.id === projectId)) {
      this.setState({ unknownProjectNotice: { reference: this.wigwagReferenceLabel(wg), wg } });
      return;
    }
    const issueId = wg.issueId || null;
    // A ref into the CURRENT project (or a bare project ref with no
    // issueId to preview) navigates immediately, same as always. A ref
    // into a DIFFERENT project, when it names a specific issue, instead
    // opens a read-only preview of that issue right here -- switching
    // projects out from under someone just to show them one issue is
    // disorienting, especially for anyone unfamiliar with the multi-
    // project switcher or without an obvious way back. The preview's own
    // "Switch to this project" button is the explicit, opt-in version of
    // what this used to do automatically.
    if (projectId !== this.state.projectId && issueId) {
      this.openForeignSlideOver(wg, projectId, issueId);
      return;
    }
    const hash = '#/project/' + encodeURIComponent(projectId) + (issueId ? '/issue/' + encodeURIComponent(issueId) : '');
    if (window.location.hash !== hash) history.pushState(null, '', hash);
    this.resolveDeepLinkFromHash(false);
  }
  // Mount hidden, flip visible a tick later so the transform actually
  // animates in -- same timing trick openSlideOver/closeSlideOver use.
  // Folded in with the doc fetch itself (docStore.getDoc is always async,
  // a real IndexedDB read in Local mode) so the panel never flashes a
  // false not-found state before the real doc arrives -- by the time
  // foreignSlideOverVisible flips true, foreignDoc is already populated.
  openForeignSlideOver(wg, projectId, issueId) {
    this.setState({ foreignRef: { wg, projectId, issueId }, foreignSlideOverVisible: false, foreignDoc: undefined });
    Promise.all([docStore.getDoc(projectId), new Promise(r => setTimeout(r, 20))]).then(([doc]) => {
      // A fast second click while this fetch was in flight may have
      // already replaced foreignRef with a newer open -- don't clobber it.
      if (this.state.foreignRef && this.state.foreignRef.issueId === issueId && this.state.foreignRef.projectId === projectId) {
        this.setState({ foreignDoc: doc, foreignSlideOverVisible: true });
      }
    });
  }
  // Arrow-bound (not a plain method) -- handed out bare as onClose below,
  // same as closeSlideOver's own binding convention.
  closeForeignSlideOver = () => {
    this.setState({ foreignSlideOverVisible: false });
    setTimeout(() => this.setState(s => (s.foreignSlideOverVisible ? {} : { foreignRef: null, foreignDoc: undefined })), 280);
  };
  // The explicit opt-in the preview banner offers: actually switch (with
  // identity-switching etc. all still handled by resolveDeepLinkFromHash,
  // same as any other deep link) and land on the real, editable slideover.
  // Arrow-bound -- handed out bare as onSwitch below.
  switchToForeignProject = () => {
    const ref = this.state.foreignRef;
    if (!ref) return;
    this.setState({ foreignRef: null, foreignSlideOverVisible: false, foreignDoc: undefined });
    const hash = '#/project/' + encodeURIComponent(ref.projectId) + (ref.issueId ? '/issue/' + encodeURIComponent(ref.issueId) : '');
    if (window.location.hash !== hash) history.pushState(null, '', hash);
    this.resolveDeepLinkFromHash(false);
  };
  // Read-only: resolves straight off the OTHER project's own stored doc
  // (fetched fresh via docStore.getDoc when the preview opened, never the
  // active project's live state). Deliberately a much lighter field/
  // comment rendering than the real slideover -- nothing here is
  // editable, so there's no cell-editing machinery to reuse, just enough
  // context to recognize the issue and decide whether to switch.
  // issue.fields[colId].history is the persisted source of truth
  // regardless of whether this project has ever been active in this
  // browser, so deriveIssueValues/latestCommentsById work straight off
  // the raw fetched doc with no extra derivation step.
  buildForeignSlideOverVals() {
    const ref = this.state.foreignRef;
    if (!ref) return null;
    const projectMeta = this.state.projects.find(p => p.id === ref.projectId);
    const projectName = projectMeta ? projectMeta.name : 'that project';
    const base = {
      projectName,
      transform: this.state.foreignSlideOverVisible ? 'translateX(0)' : 'translateX(100%)',
      overlayAlpha: this.state.foreignSlideOverVisible ? '0.28' : '0',
      onClose: this.closeForeignSlideOver, onSwitch: this.switchToForeignProject
    };
    const notFound = { ...base, found: false, shortRef: '#' + ref.issueId.slice(0, 8), title: '', hasDescription: false, description: null, hasFields: false, fields: [], hasComments: false, comments: [], commentsOverflow: 0 };
    const doc = this.state.foreignDoc;
    if (!doc) return notFound;
    const fieldDefs = doc.fieldDefs || {};
    const issue = Array.isArray(doc.issues) ? doc.issues.find(i => i.id === ref.issueId && !issueIsDeleted(i)) : null;
    if (!issue) return notFound;
    const values = deriveIssueValues(issue, fieldDefs);
    // The Object.keys(fieldDefs) fallback (no columnOrder persisted yet --
    // true for a project fetched before it's ever been hydrated/saved in
    // this browser) includes 'title' literally, unlike a real columnOrder
    // which only ever carries it as the '__title__' position sentinel --
    // realColumnOrder only strips the sentinel, so 'title' needs its own
    // explicit exclusion here too.
    const order = realColumnOrder((doc.columnOrder && doc.columnOrder.length) ? doc.columnOrder : Object.keys(fieldDefs)).filter(id => id !== 'title' && fieldDefs[id] && fieldDefs[id].type !== 'commentStream' && fieldDefs[id].type !== 'timestamp');
    const descriptionColId = order.find(id => fieldDefs[id].type === 'text' && (fieldDefs[id].label || '').trim().toLowerCase() === 'description');
    const description = descriptionColId ? { label: fieldDefs[descriptionColId].label, text: values[descriptionColId] ? String(values[descriptionColId]) : '' } : null;
    const fields = order.filter(id => id !== descriptionColId).map(colId => {
      const def = fieldDefs[colId];
      const v = values[colId];
      let displayValue = '', isPill = false, pillBg = '', pillFg = '';
      if (def.type === 'select' && v) {
        const opt = (def.options || []).find(o => o.id === v);
        if (opt) { displayValue = opt.label; isPill = true; pillBg = col(opt.color).bg; pillFg = col(opt.color).fg; }
      } else if (def.type === 'multiselect' && Array.isArray(v) && v.length) {
        displayValue = v.map(id2 => { const opt = (def.options || []).find(o => o.id === id2); return opt ? opt.label : id2; }).join(', ');
      } else if (def.type === 'issue' && Array.isArray(v)) {
        // Multi-issue linking: deriveIssueValues returns an array of
        // display strings for a 2+-entry 'issue'-type field -- joined
        // the same way multiselect's own labels are, above.
        displayValue = v.filter(Boolean).join(', ');
      } else if (v != null && v !== '') {
        displayValue = String(v);
      }
      return { colId, label: def.label, displayValue, isPill, pillBg, pillFg };
    }).filter(f => f.displayValue);
    const allComments = latestCommentsById((issue.fields.comments && issue.fields.comments.history) || []).filter(c => !c.redacted).sort((a, b) => (b.sortKey || 0) - (a.sortKey || 0));
    const comments = allComments.slice(0, 3).map(c => ({ initial: (c.actor || '?')[0].toUpperCase(), actor: c.actor || 'Someone', time: this.timeLabelFor(c), text: c.text }));
    return {
      ...base, found: true, shortRef: '#' + issue.id.slice(0, 8), title: values.title || '(untitled)',
      hasDescription: !!(description && description.text), description,
      hasFields: fields.length > 0, fields,
      hasComments: comments.length > 0, comments, commentsOverflow: Math.max(0, allComments.length - comments.length)
    };
  }
  // Field-scoped wigwag counterpart to applyGithubLinkToField/
  // applyConnectorLinkToField -- same fieldRef/history shape, but no
  // fetch/loading state at all since resolution is local and instant.
  applyWigwagLinkToField(issueId, colId, wg) {
    const fieldLabel = (this.state.fieldDefs[colId] && this.state.fieldDefs[colId].label) || colId;
    const iss0 = this.findIssue(issueId);
    const resolved = this.resolveWigwagRef(wg);
    const fieldRef = { system: 'wigwag', projectId: this.resolveWigwagProjectId(wg), issueId: wg.issueId || null, from: wg.from || null, path: wg.path || null, ref: wg.ref || null };
    const beforeFieldRef = iss0 && iss0.fieldRefs && iss0.fieldRefs[colId];
    const beforeValue = iss0 ? iss0.values[colId] : undefined;
    const unchanged = !!beforeFieldRef && JSON.stringify(beforeFieldRef) === JSON.stringify(fieldRef) && beforeValue === resolved.label;
    this.setState({ activeCell: null, editDraft: '' });
    if (!unchanged) this.appendSignedHistory(issueId, { text: 'Linked ' + fieldLabel + ' to a wigwag project', field: colId, value: resolved.label, fieldRef });
    this.setState(s => ({ issues: s.issues.map(iss => iss.id === issueId ? settleLinkedRules(iss, effectiveFieldDefs(s.fieldDefs, s.localFieldBindings), this.liveRuleCtx(issueId)) : iss) }));
  }
  withTimeout(promise, ms) {
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('timed out'), { isTimeout: true })), ms); });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
  }
  // Connected Sources (Phase 1) -- mirrors columnWidthsFor/
  // localFieldBindingsFor's own try/catch-JSON-parse shape, but global
  // (no storagePrefKey) since a connector is a cross-project resource.
  loadConnectedSources() {
    try {
      const raw = localStorage.getItem(CONNECTED_SOURCES_KEY);
      return raw ? (JSON.parse(raw).connectors || []) : [];
    } catch (e) { return []; }
  }
  saveConnectedSources(connectors) {
    try { localStorage.setItem(CONNECTED_SOURCES_KEY, JSON.stringify({ connectors })); }
    catch (e) { console.warn('[tracker] failed to save connected sources:', e); }
    this.setState({ connectedSources: connectors });
  }
  // Keeps the 3 original fixed-id built-in rows (GitHub/Jira/Salesforce,
  // ids/keys literally 'github'/'jira'/'salesforce' -- not
  // slugifyConnectorKey-derived, and permanently reserved against
  // collision with anything a user could create themselves, see
  // CONNECTED_SOURCE_RESERVED_KEYS, wigwag-core.js) in good shape --
  // does NOT seed them for a fresh install any more (see /home/dev/
  // .claude/plans/encapsulated-waddling-gizmo.md: Tom wants the
  // Connected Sources list to show only what's actually configured, and
  // to support more than one instance per system -- an unconditional
  // "always exactly 3 rows" seed is incompatible with both). A project
  // that already has one or more of these 3 ids (from before this
  // change, or from the one legacy-credential migration below) keeps
  // it; a brand-new install's connectedSources starts empty and the
  // user adds GitHub/Jira/Salesforce (or more than one of any of them)
  // explicitly via "+ Add source", same as a custom connector always
  // had to be.
  //
  // Each kind-tagged entry is config, not a macro -- {rootUrl,
  // username, credentialConfigured} -- matching BUILTIN_INTEGRATIONS'
  // own per-system field set (see its own comment for why the field set
  // differs per system). The actual fetch logic lives in
  // fetchJiraData/fetchSalesforceData/fetchGithubData, hardcoded ports of
  // the real bridges/*.js scripts, not a compiled user macro.
  migrateBuiltinConnectors() {
    const existing = this.state.connectedSources || [];
    // Live-reported bug: a project that already ran under the earlier,
    // now-superseded macro-based architecture (commits 979593f/e9da646,
    // corrected by 80f5003) seeded __builtin_jira/__builtin_salesforce/
    // __builtin_github with real patterns+macro fields -- this function
    // only ever filled in MISSING ids, never migrated an EXISTING one, so
    // those stale fields survived the correction untouched. Left alone,
    // connectorMatches would keep matching a Jira-shaped paste against
    // the stale __builtin_jira entry's own leftover patterns as if it
    // were a real custom connector -- showing up in the "matches more
    // than one connected source" picker even though Jira itself was
    // never configured under the current model. One-time, idempotent
    // cleanup: strip the old macro-shape fields from any EXISTING
    // builtin entry that still carries them, same self-heals-on-next-
    // boot convention as this codebase's other legacy migrations. Also
    // backfills the new `.kind` field onto any of the 3 fixed ids that
    // predate it -- the single source of truth every dispatch site now
    // reads, replacing id-slicing (see the plan above).
    const legacyShapeKeys = ['patterns', 'macro', 'glyph', 'color', 'linkTextTemplate'];
    const migrated = existing.map(c => {
      if (!c.id.startsWith('__builtin_')) return c;
      const kind = c.id.slice('__builtin_'.length);
      const stripped = legacyShapeKeys.some(k => k in c)
        ? (() => { const { patterns, macro, glyph, color, linkTextTemplate, ...cleaned } = c; return { ...cleaned, builtin: true, rootUrl: cleaned.rootUrl || '', username: cleaned.username || '' }; })()
        : c;
      return stripped.kind ? stripped : { ...stripped, kind };
    });
    const anyMigrated = migrated.some((c, i) => c !== existing[i]);
    // githubToken is the ONE real pre-existing credential still worth
    // migrating (it WAS literally the user's GitHub PAT, used directly
    // by the app's own fetch, from before connectedSources existed at
    // all) -- jiraProxySecret/salesforceProxySecret were never real
    // Jira/Salesforce credentials, only a shared secret with a separate
    // local proxy process holding the real ones, invisible to this app,
    // so there's nothing real to migrate for those two. This is the one
    // case that still CREATES a row -- migrating real user data, not
    // seeding an empty placeholder -- gated on "no github-kind entry
    // exists yet" so it only ever fires once, same as the old seeding
    // logic's own idempotency, and is a true no-op for a fresh install
    // (no githubToken, nothing to migrate, nothing created).
    const legacyToken = (this.state.githubToken || '').trim();
    const added = (!migrated.some(c => c.kind === 'github') && legacyToken) ? [{
      id: '__builtin_github', key: 'github', kind: 'github', name: BUILTIN_INTEGRATIONS.github.name, builtin: true,
      rootUrl: BUILTIN_INTEGRATIONS.github.rootUrlDefault || '', username: '', credentialConfigured: false
    }] : [];
    if (!anyMigrated && !added.length) return;
    const next = migrated.concat(added);
    try { localStorage.setItem(CONNECTED_SOURCES_KEY, JSON.stringify({ connectors: next })); }
    catch (e) { console.warn('[tracker] failed to save connected sources:', e); }
    this.state.connectedSources = next;
    if (!added.length || !this.isTauriConnectorRuntime()) return;
    // Migration (copying githubToken into the new entry's OS keychain
    // slot) only runs inside Tauri, since keychain access requires it,
    // and is fired without awaiting -- same non-blocking pattern as
    // warmProjectSummaries -- so a slow keychain round-trip never delays
    // boot. This part runs well after mount (a promise callback), so IT
    // goes through the normal saveConnectedSources/setState path -- but
    // the migration above runs inside runBootSequence, pre-mount, where
    // (per runBootSequence's own comment) this.state must be mutated
    // directly, never via setState.
    this.setConnectorCredential('__builtin_github', legacyToken).then(() => {
      this.saveConnectedSources((this.state.connectedSources || []).map(c => c.id === '__builtin_github' ? { ...c, credentialConfigured: true } : c));
    }).catch(e => console.warn('[tracker] failed to migrate legacy credential for __builtin_github', e));
  }
  // Looks up one of the 3 fixed-id built-in entries migrateBuiltinConnectors
  // preserves, if it still exists (deleting one is now possible -- see
  // deleteConnectorSource -- so unlike before this can legitimately be
  // absent).
  builtinConnector(key) { return (this.state.connectedSources || []).find(c => c.id === '__builtin_' + key); }
  // A built-in is actually usable (claims a paste pattern / is "Connected"
  // in Settings) only once it has a real root URL AND a real credential --
  // existence alone means nothing (a fixed-id row can now be entirely
  // absent, deleted, or newly-added-but-blank). GitHub is the one exception: its
  // real bridge/app-side fetch always allowed anonymous, unauthenticated
  // access (rate-limited, not blocked), so only its root URL needs to be
  // real -- a credential is optional, same as it always was. Delegates to
  // builtinKindConfigured (wigwag-core.js) against resolveFetchConnector
  // (not the bare builtinConnector lookup) -- GitHub must read as
  // configured even with NO row at all, via resolveFetchConnector's own
  // synthetic stand-in (real default rootUrl for github, empty for
  // jira/salesforce), same tolerance every other fetchedVia-based
  // dispatch site already gets; a plain "does a row exist" check would
  // wrongly deny this for a fresh install that's never had
  // migrateBuiltinConnectors seed anything. Signature unchanged --
  // every existing caller (including connectorMatches' own reachability
  // gate) keeps working for the grandfathered rows.
  builtinConfigured(key) {
    return builtinKindConfigured(this.resolveFetchConnector('__builtin_' + key));
  }
  // Tracker handoff "context_connector_hint" (Tauri-only add-item
  // placeholder hint), reworked per tracker ec7447d1: the names are the
  // connectors a paste would really dispatch to, from the same list
  // connectorMatches walks (connectedSourcesForDispatch), so the hint can't
  // drift from what pasting accepts. GitHub is always there (its links
  // paste anonymously in any project); Jira/Salesforce once an enabled
  // instance is reachable; custom connectors by their own name (Tauri
  // only, like their dispatch). One entry per kind or name, built-ins
  // first.
  configuredConnectorNames() {
    const ctx = { tauriConnectorRuntime: this.isTauriConnectorRuntime() };
    const KIND_NAMES = { github: 'GitHub', gitlab: 'GitLab', jira: 'Jira', salesforce: 'Salesforce' };
    const builtins = [], custom = [];
    for (const c of this.connectedSourcesForDispatch()) {
      if (!c || c.enabled === false) continue;
      if (c.kind) {
        const name = KIND_NAMES[c.kind];
        if (name && builtinKindReachable(c, ctx) && !builtins.includes(name)) builtins.push(name);
      } else if (ctx.tauriConnectorRuntime && (c.patterns || []).length) {
        const name = (c.name || '').trim();
        if (name && !custom.includes(name)) custom.push(name);
      }
    }
    const order = ['GitHub', 'GitLab', 'Jira', 'Salesforce'];
    builtins.sort((x, y) => order.indexOf(x) - order.indexOf(y));
    // Without a credential (and no GitHub-synced project) only public
    // issues resolve, so say so.
    const gh = this.resolveFetchConnector('__builtin_github');
    const ghPublicOnly = !this.state.githubRepo && !(gh && gh.credentialConfigured);
    const named = builtins.map(n => (n === 'GitHub' && ghPublicOnly) ? 'public GitHub' : n);
    return named.concat(custom.filter(n => !builtins.includes(n)));
  }
  joinWithOr(names) {
    if (names.length <= 1) return names.join('');
    if (names.length === 2) return names.join(' or ');
    return names.slice(0, -1).join(', ') + ', or ' + names[names.length - 1];
  }
  // Non-Tauri: the original, unchanged static placeholder. Tauri: blank
  // -- the overlay (addItemShowPlaceholderOverlay) takes over the whole
  // visual job once the draft is empty, and native placeholder text
  // sitting underneath it would double up as soon as it showed through.
  addItemNativePlaceholder() {
    return this.isTauriConnectorRuntime() ? '' : 'Start typing to create an item, or paste a public GitHub issue link';
  }
  // Ordered most to least verbose -- recomputeAddItemPlaceholder picks the
  // first one that actually fits the live input width, so the sentence
  // degrades gracefully instead of overflowing the field. The trailing
  // ", or add a context connector" is kept at every level. Names drop off
  // the end one at a time (tracker ec7447d1) rather than jumping from the
  // whole list straight to the first name.
  addItemPlaceholderVariants() {
    const names = this.configuredConnectorNames();
    const list = names.length ? names : ['public GitHub'];
    const cta = { mutedPrefix: ', or ', linkText: 'add a context connector' };
    const variants = [{ lead: 'Start typing to create an issue, paste a ' + this.joinWithOr(list) + ' link', ...cta }];
    for (let n = list.length; n >= 1; n--) variants.push({ lead: 'Paste a ' + this.joinWithOr(list.slice(0, n)) + ' link', ...cta });
    variants.push({ lead: 'Start typing to create an issue', ...cta });
    variants.push({ lead: '', mutedPrefix: '', linkText: 'Add a context connector' });
    return variants;
  }
  measureTextWidth(text, font) {
    if (!this._measureCanvasCtx) this._measureCanvasCtx = document.createElement('canvas').getContext('2d');
    this._measureCanvasCtx.font = font;
    return this._measureCanvasCtx.measureText(text).width;
  }
  // No ref-callback mount hook in this template engine (unlike the
  // design reference) -- queries the real input/textarea by testid
  // instead, same idiom goToAddItemInput already uses. Called from
  // componentDidUpdate's own measurement fan-out (covers mount, and as
  // a bonus over the design reference, a connector becoming configured
  // mid-session while the box is already open) and from the existing
  // window-resize handler (componentDidUpdate alone never fires on a
  // resize with no state change).
  recomputeAddItemPlaceholder() {
    if (!this.state.addItemOpen && !this.state.mobileAddOpen) return;
    const el = document.querySelector('[data-testid="add-item-input"]') || document.querySelector('[data-testid="mobile-add-input"]') || document.querySelector('[data-testid="widget-add-item-input"]');
    if (!el) return;
    const font = getComputedStyle(el).font || '13px -apple-system, sans-serif';
    // The text starts after the input's own left padding (12px desktop);
    // 4px spare so a near-exact fit is never clipped.
    const cs = getComputedStyle(el);
    const available = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) - 4;
    const variants = this.addItemPlaceholderVariants();
    let idx = variants.length - 1;
    for (let i = 0; i < variants.length; i++) {
      const text = variants[i].lead + variants[i].mutedPrefix + variants[i].linkText;
      if (this.measureTextWidth(text, font) <= available) { idx = i; break; }
    }
    if (idx !== this.state.addItemPlaceholderVariantIdx) this.setState({ addItemPlaceholderVariantIdx: idx });
  }
  // Mobile has its own full-screen settings sheet (mobileSettingsSection,
  // no separate "open" flag -- a real section id means open) rather than
  // the desktop settingsOpen/settingsSection pair, and its own full-
  // screen add-item page (mobileAddOpen) that this closes first rather
  // than stacking two full-screen overlays with no spec for how that
  // should look.
  onAddItemPlaceholderLinkClick = e => {
    e.stopPropagation();
    if (this.state.mobileAddOpen) this.setState({ mobileAddOpen: false, mobileSettingsSection: 'connectedDataSources' });
    else this.setState({ settingsOpen: true, settingsSection: 'connectedDataSources' });
  };
  // A real click fires mousedown (shifts focus, blurring the add-item
  // input) -> blur -> click, in that order -- onAddItemBlur reacts to
  // that blur by collapsing the whole box (addItemOpen: false) when the
  // draft is empty, which it always is while this overlay is even
  // showing. Without this, the box (and the CTA span itself) unmounts
  // before the click handler above ever runs, so the link silently did
  // nothing (confirmed live while building this). preventDefault on
  // mousedown stops the browser's default focus-shift, so blur never
  // fires at all -- same trick any dropdown/autocomplete item uses to
  // survive a click without the triggering input blurring out from
  // under it first.
  onAddItemPlaceholderLinkMouseDown = e => e.preventDefault();
  // Connected Sources (Phase 1) macro engine. isTauriConnectorRuntime
  // follows the same window.__TAURI__-namespace feature-detect idiom as
  // isTauriNotificationRuntime/isTauriUpdaterRuntime -- a macro always
  // gets SOME fetch implementation, real browser fetch outside Tauri (so
  // the exact same macro can be hand-tested against a CORS-friendly API
  // without a packaged build) or a shim forwarding to the Rust-side
  // connected_source_fetch command inside it (no CORS restriction at
  // all, since reqwest has no URL-scope of its own -- see
  // src-tauri/src/connected_sources.rs).
  isTauriConnectorRuntime = () => !!(window.__TAURI__ && window.__TAURI__.core);
  connectorFetchShim = () => {
    return async (url, options) => {
      options = options || {};
      const headers = {};
      if (options.headers instanceof Headers) { for (const pair of options.headers.entries()) headers[pair[0]] = pair[1]; }
      else if (options.headers) Object.assign(headers, options.headers);
      console.time('[diag] connector-fetch-ipc ' + url);
      const resp = await window.__TAURI__.core.invoke('connected_source_fetch', {
        url, method: options.method || 'GET', headers,
        body: options.body != null ? String(options.body) : null
      });
      console.timeEnd('[diag] connector-fetch-ipc ' + url);
      return {
        ok: resp.status >= 200 && resp.status < 300, status: resp.status,
        headers: new Headers(resp.headers),
        json: async () => JSON.parse(resp.body), text: async () => resp.body
      };
    };
  };
  // Deliberately NOT wrapped in withRetry (unlike fetchGithubData, the
  // one survivor of the old proxy-fronted fetch functions): that assumes
  // a GET-only, idempotent call safe to retry on 403/429/5xx. An
  // arbitrary user-authored macro can't be assumed idempotent (could be
  // a POST, could have side effects) -- only a timeout guard is
  // appropriate here.
  runConnectorMacro = (macroSource, id, credential) => {
    const fetchImpl = this.isTauriConnectorRuntime() ? this.connectorFetchShim() : window.fetch.bind(window);
    const macroFn = compileConnectorMacro(macroSource)(fetchImpl);
    return this.withTimeout(macroFn(id, credential), 15000);
  };
  getConnectorCredential = (connectorId) => {
    if (!this.isTauriConnectorRuntime()) return Promise.resolve('');
    console.time('[diag] connector-credential-ipc ' + connectorId);
    return window.__TAURI__.core.invoke('connected_source_get_credential', { connectorId }).then(v => v || '')
      .catch(e => { console.error('[wigwag] reading the keychain credential for connector ' + connectorId + ' failed: ' + e.message); return ''; })
      .finally(() => console.timeEnd('[diag] connector-credential-ipc ' + connectorId));
  };
  setConnectorCredential = (connectorId, value) => {
    if (!this.isTauriConnectorRuntime()) return Promise.resolve();
    // Every caller treats this as fire-and-forget (never awaited for
    // success/failure, matching its own void return) -- a keychain
    // write failing here (locked, denied, anything) was previously
    // indistinguishable from succeeding: the Save button closes either
    // way, and every confirm attempt from then on would see no
    // credential at all, consistently, with zero trace of why.
    return window.__TAURI__.core.invoke('connected_source_set_credential', { connectorId, value })
      .catch(e => console.error('[wigwag] saving the keychain credential for connector ' + connectorId + ' failed: ' + e.message));
  };
  deleteConnectorCredential = (connectorId) => {
    if (!this.isTauriConnectorRuntime()) return Promise.resolve();
    return window.__TAURI__.core.invoke('connected_source_delete_credential', { connectorId }).catch(() => {});
  };
  // Media attachments (design handoff attachments.zip, tracker
  // e16588b6), Tauri-only for now -- Tom: durable storage was the hard
  // requirement, a browser/widget version needs a different backing
  // store entirely and is an explicit second pass, not this one. Every
  // method here is a no-op (or the obvious empty-result equivalent)
  // outside Tauri, same isTauriConnectorRuntime gate every other
  // native-only feature in this file already uses -- the render/hydrate
  // side built on top of these stays inert with nothing to hydrate
  // against, rather than needing its own separate runtime branch.
  //
  // sha256 hex digest via the browser's own SubtleCrypto -- no reason
  // to also hash in Rust just to re-derive what's computed here first
  // and handed to media_store_write as the key.
  async hashBytes(bytes) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // In-memory index of every hash this device actually has bytes for
  // (plus its size), refreshed from the real store rather than
  // maintained incrementally -- cheap (one directory walk) and immune
  // to ever drifting from what's really on disk. Read synchronously by
  // every render (mediaIndexHasHash/mediaIndexSizeFor) since a
  // markdown/pill render can't itself await a promise -- this is the
  // same "cache refreshed on known triggers, read synchronously at
  // render time" shape plenty of other live-fetched state in this app
  // already uses (e.g. liveFetchedViaForRef).
  refreshMediaStoreIndex() {
    if (!this.isTauriConnectorRuntime()) return Promise.resolve();
    return window.__TAURI__.core.invoke('media_store_list').then(entries => {
      this._mediaStoreIndex = new Map(entries.map(e => [e.hash, e.size]));
      this.setState({});
    }).catch(e => console.error('[wigwag] failed to read the local media store: ' + e.message));
  }
  mediaIndexHasHash(hash) { return !!(this._mediaStoreIndex && this._mediaStoreIndex.has(hash)); }
  mediaIndexSizeFor(hash) { return this._mediaStoreIndex ? this._mediaStoreIndex.get(hash) : undefined; }
  // Stores bytes under their own hash (content-addressed -- the caller
  // always already knows the hash, either freshly computed via
  // hashBytes for a brand-new attach, or re-derived while verifying an
  // incoming Receive/zip-import candidate) and updates the in-memory
  // index so a render immediately after sees it as present, with no
  // extra round trip back to media_store_list.
  mediaStoreWrite(hash, bytes) {
    if (!this.isTauriConnectorRuntime()) return Promise.reject(new Error('media storage needs the desktop app'));
    return window.__TAURI__.core.invoke('media_store_write', { hash, bytes }).then(() => {
      if (this._mediaStoreIndex) this._mediaStoreIndex.set(hash, bytes.length);
    });
  }
  // Tauri's own command-return serialization hands a Vec<u8> back as a
  // plain JSON number array, not a typed array -- normalized to a real
  // Uint8Array here so every caller gets one consistent shape regardless
  // of transport.
  mediaStoreRead(hash) {
    if (!this.isTauriConnectorRuntime()) return Promise.resolve(null);
    return window.__TAURI__.core.invoke('media_store_read', { hash }).then(bytes => bytes ? new Uint8Array(bytes) : null);
  }
  mediaStoreRevealPath(hash) {
    if (!this.isTauriConnectorRuntime()) return Promise.resolve(null);
    return window.__TAURI__.core.invoke('media_store_reveal_path', { hash });
  }
  // tauri-plugin-opener's revealItemInDir needs a real absolute path (not
  // the hash) -- resolved fresh each click rather than cached, since this
  // is already a rare, deliberate user action, not a hot path.
  revealMediaInFolder(hash) {
    this.mediaStoreRevealPath(hash).then(path => {
      if (!path) return;
      if (window.__TAURI__ && window.__TAURI__.opener) return window.__TAURI__.opener.revealItemInDir(path);
    }).catch(e => console.error('[wigwag] failed to reveal attachment in folder: ' + ((e && e.message) || e)));
  }
  // Inline image previews (hydrateMarkdownBodies) need a real <img>-
  // decodable src -- a blob: URL built from the same bytes
  // mediaStoreRead already exposes for export, rather than a new Tauri
  // asset-protocol scope (that would need its own capabilities entry,
  // same class of fix as the opener scope above, for a feature that
  // doesn't need it: a blob: URL works identically in the Tauri webview
  // and in a plain browser). Cached per hash -- the content-addressed
  // store's own dedup key, so this is safe to share across every
  // project/issue that happens to reference the same bytes -- and never
  // evicted; one object URL per unique image a session actually views
  // is a small, bounded cost. Returns null (and kicks off the async
  // read, deduped via _mediaImageUrlRequests so a burst of renders
  // before the first resolves doesn't re-read the same hash) until the
  // real URL is ready, at which point setState({}) re-hydrates.
  mediaImageUrlFor(hash) {
    this._mediaImageUrlCache = this._mediaImageUrlCache || new Map();
    if (this._mediaImageUrlCache.has(hash)) return this._mediaImageUrlCache.get(hash);
    this._mediaImageUrlRequests = this._mediaImageUrlRequests || new Set();
    if (!this._mediaImageUrlRequests.has(hash)) {
      this._mediaImageUrlRequests.add(hash);
      this.mediaStoreRead(hash).then(bytes => {
        this._mediaImageUrlRequests.delete(hash);
        if (!bytes) return;
        this._mediaImageUrlCache.set(hash, URL.createObjectURL(new Blob([bytes])));
        this.setState({});
      }).catch(e => {
        this._mediaImageUrlRequests.delete(hash);
        console.error('[wigwag] failed to load image preview: ' + ((e && e.message) || e));
      });
    }
    return null;
  }
  // Materializes a friendly-named copy of a stored hash's bytes (real
  // filename, real extension) under this project/issue, so the OS can
  // actually tell what kind of file it is -- the raw hash store's
  // files have no extension at all, which is why opening/revealing
  // *those* directly just shows Finder a file it can't preview. Resolved
  // fresh each call rather than cached, same rationale as
  // mediaStoreRevealPath above.
  mediaStoreMaterializeFriendly(hash, issueId, filename) {
    if (!this.isTauriConnectorRuntime()) return Promise.resolve(null);
    return window.__TAURI__.core.invoke('media_store_materialize_friendly', {
      hash, projectId: this.state.projectId || '_project', issueId: issueId || '_project', filename: filename || hash
    });
  }
  // The actual "click a pdf, it opens in Preview" action -- distinct
  // from revealMediaInFolder (which just highlights it in Finder).
  openMediaFile(hash, filename, issueId) {
    this.mediaStoreMaterializeFriendly(hash, issueId, filename).then(path => {
      if (!path) return;
      if (window.__TAURI__ && window.__TAURI__.opener) return window.__TAURI__.opener.openPath(path);
    }).catch(e => console.error('[wigwag] failed to open attachment: ' + ((e && e.message) || e)));
  }
  toggleMissingMediaPopover(hash, filename, author, context, e) {
    const s = this.state;
    if (s.missingMediaPopover && s.missingMediaPopover.hash === hash) { this.setState({ missingMediaPopover: null }); return; }
    const a = this.computeAnchor(e.currentTarget, 320);
    const openUpward = a.spaceBelow < 260 && a.spaceAbove > a.spaceBelow;
    this.setState({
      missingMediaPopover: {
        hash, filename, author, context, openUpward,
        anchorLeft: a.left, anchorTopPx: a.top, anchorBottomPx: a.upwardOffsetPx
      }
    });
  }
  copyMissingMediaRequestMessage() {
    const m = this.state.missingMediaPopover;
    if (!m) return;
    const who = m.author ? ('Could you send me ' + m.filename + '?') : ('Could anyone send me ' + m.filename + '?');
    const text = who + '\nI don\'t have it locally — hash sha256:' + m.hash + '.' +
      (m.context ? ('\nFrom Wigwag · ' + m.context) : '');
    this.writeToClipboard(text);
    this.setState({ missingMediaRequestCopied: true });
    clearTimeout(this._missingMediaCopiedTimer);
    this._missingMediaCopiedTimer = setTimeout(() => this.setState({ missingMediaRequestCopied: false }), 1400);
  }
  // Generalizes insertIntoRule's own caret-insert pattern (a plain
  // data-testid query at click/drop time -- the template engine has no
  // ref-callback primitive) for any textarea, not just the rule-advanced
  // one -- used by the comment composer's attach flow below. Replaces
  // the current selection (or inserts at the caret when nothing's
  // selected), never just appends to the end.
  insertTextAtCaret(testid, insertText, applyNewValue) {
    const el = document.querySelector('[data-testid="' + testid + '"]');
    const current = el ? el.value : '';
    const hasSel = el && typeof el.selectionStart === 'number';
    const start = hasSel ? el.selectionStart : current.length;
    const end = hasSel ? el.selectionEnd : current.length;
    applyNewValue(current.slice(0, start) + insertText + current.slice(end));
    const pos = start + insertText.length;
    requestAnimationFrame(() => {
      const el2 = document.querySelector('[data-testid="' + testid + '"]');
      if (el2) { el2.focus(); el2.setSelectionRange(pos, pos); }
    });
  }
  // File attach (design handoff attachments.zip, tracker e16588b6):
  // hash the dropped/picked file, copy it into local storage, insert
  // [filename](wigwag-media:hash) at the cursor -- same mechanism as
  // pasting a GitHub/wigwag link, just a reference Wigwag itself
  // originates instead of one found in pasted text. Originally scoped
  // to the main Comments composer only (v1 only specced that one
  // surface); generalized to every markdown-capable multiline surface
  // (comment-stream fields, project notes, Description/other text
  // fields) -- testid + applyNewValue parameterize which real DOM
  // textarea/state field a given surface actually is, everything else
  // is shared.
  // Returns a promise so multi-file callers (an attach-input's onChange,
  // a drop) can chain attaches one at a time -- each one reads the
  // textarea's CURRENT value/caret via insertTextAtCaret, so running two
  // concurrently races: both read the pre-insert value and whichever
  // setState lands last silently discards the other's reference
  // (confirmed live, the hard way, by a two-file-drop test). The
  // resolved-promise wait after setState gives this custom framework's
  // own render a tick to actually commit the new value to the real DOM
  // textarea before the next file in the chain reads it.
  attachFileAt(testid, applyNewValue, file) {
    if (!this.isTauriConnectorRuntime()) { window.alert('Attaching files needs the desktop app.'); return Promise.resolve(); }
    // ']' would terminate the markdown label early (renderMarkdownInline's
    // own [^\]\n]+ label pattern) -- stripped rather than built out a
    // full escaping scheme for what's genuinely a rare filename
    // character to begin with.
    const label = file.name.replace(/[[\]]/g, '');
    return file.arrayBuffer().then(buf => {
      const bytes = new Uint8Array(buf);
      return this.hashBytes(bytes).then(hash => this.mediaStoreWrite(hash, bytes).then(() => hash));
    }).then(hash => {
      this.insertTextAtCaret(testid, '[' + label + '](wigwag-media:' + hash + ')', applyNewValue);
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }).catch(e => window.alert('Could not attach "' + file.name + '": ' + e.message));
  }
  attachFilesSequentiallyAt(testid, applyNewValue, files) {
    return Array.from(files || []).reduce((p, f) => p.then(() => this.attachFileAt(testid, applyNewValue, f)), Promise.resolve());
  }
  attachFileToComment(file) { return this.attachFileAt('new-comment-input', v => this.setState({ newCommentDraft: v }), file); }
  attachFilesSequentially(files) { return this.attachFilesSequentiallyAt('new-comment-input', v => this.setState({ newCommentDraft: v }), files); }
  // Description/other multiline text fields (table cell AND slide-over)
  // all share one real input testid/state field -- editDraft -- since
  // only one can ever be actively edited at a time (see onInputChange's
  // own definition, shared by all three render call sites).
  attachFileToTextField(file) { return this.attachFileAt('text-field-edit-textarea', v => this.setState({ editDraft: v }), file); }
  attachFilesToTextField(files) { return this.attachFilesSequentiallyAt('text-field-edit-textarea', v => this.setState({ editDraft: v }), files); }
  // A comment-stream field's own draft is keyed by colId (a project can
  // have more than one comment-stream field) -- unlike the single shared
  // editDraft above, this needs the specific field's id threaded through.
  attachFileToCommentStream(colId, file) { return this.attachFileAt('comment-stream-popover-textarea', v => this.setState(st => ({ commentStreamDrafts: { ...st.commentStreamDrafts, [colId]: v } })), file); }
  attachFilesToCommentStream(colId, files) { return this.attachFilesSequentiallyAt('comment-stream-popover-textarea', v => this.setState(st => ({ commentStreamDrafts: { ...st.commentStreamDrafts, [colId]: v } })), files); }
  attachFileToNotes(file) { return this.attachFileAt('notes-textarea', v => this.setState({ projectNoteDraft: v }), file); }
  attachFilesToNotes(files) { return this.attachFilesSequentiallyAt('notes-textarea', v => this.setState({ projectNoteDraft: v }), files); }
  onCommentAttachClick() {
    const el = document.querySelector('[data-testid="comment-attach-input"]');
    if (el) el.click();
  }
  onCommentAttachInputChange(e) {
    this.attachFilesSequentially(e.target.files);
    e.target.value = '';
  }
  // No real comment-specific logic in either -- shared verbatim by every
  // attach-capable composer below (generic name kept only on the comment
  // composer's own call sites for minimal diff).
  onComposerDragOver(e) { e.preventDefault(); }
  onComposerDrop(e, attachFilesFn) {
    e.preventDefault();
    attachFilesFn(e.dataTransfer && e.dataTransfer.files);
  }
  onCommentDragOver(e) { this.onComposerDragOver(e); }
  onCommentDrop(e) { this.onComposerDrop(e, f => this.attachFilesSequentially(f)); }
  // Pasting an image (a screenshot, or "Copy Image" from a browser/
  // Preview) attaches it the same way as the paperclip/drop zone --
  // same attachFileToComment chokepoint, just a third way to originate
  // files into it. clipboardData.items is the fallback read (some
  // engines never populate .files for a raw pasted image, only items) --
  // but a real File added via items.add() already shows up in .files
  // too, so this is "prefer files, fall back to items", not "files OR
  // items are mutually exclusive shapes".
  // A genuine OS file (e.g. copied in Finder, then pasted) always has a
  // real .name; a raw clipboard image never does. That's the signal
  // used to decide how to treat the WHOLE list: multiple genuinely
  // separate named files are all taken, but when the first entry has no
  // name this is a raw image paste -- and macOS commonly offers several
  // same-content representations of that one image (e.g. both TIFF and
  // PNG) as separate entries, not distinct images, so only the first is
  // taken and given a synthesized "Pasted image.<ext>" name -- taking
  // all of them would silently attach duplicates of the same picture.
  filesFromClipboardEvent(e) {
    const cd = e.clipboardData || window.clipboardData;
    if (!cd) return [];
    const direct = (cd.files && cd.files.length) ? Array.from(cd.files) : [];
    const files = direct.length ? direct : Array.from(cd.items || []).filter(i => i.kind === 'file').map(i => i.getAsFile()).filter(Boolean);
    if (!files.length) return [];
    if (files[0].name) return files;
    const blob = files[0];
    const ext = (blob.type.split('/')[1] || 'png').split('+')[0];
    return [new File([blob], 'Pasted image.' + ext, { type: blob.type })];
  }
  // Shared by every attach-capable composer (comments, comment-stream
  // fields, notes, Description/other text fields) -- a paste carrying no
  // file/image data falls through to the existing paste-a-URL-over-a-
  // selection handling unchanged.
  handleComposerPaste(e, applyNewValue, attachFilesFn) {
    const files = this.filesFromClipboardEvent(e);
    if (files.length) { e.preventDefault(); attachFilesFn(files); return; }
    this.handleMarkdownLinkPaste(e, applyNewValue);
  }
  handleCommentComposerPaste(e, applyNewValue) {
    this.handleComposerPaste(e, applyNewValue, f => this.attachFilesSequentially(f));
  }
  // Dragging a real OS file (e.g. from Finder) onto the composer is a
  // SEPARATE problem from the kanban drag-and-drop fixed above: a file
  // drag is never same-page, so there's no "replace HTML5 DnD with
  // mouse events" option here -- the browser/webview has to recognize
  // the pasteboard as real files, which only the native OS drag session
  // can do. On macOS/Tauri that native delivery is the same broken path
  // (tauri-apps/tauri#3277): with dragDropEnabled left false, the drop
  // never reaches onCommentDrop above at all. The fix is to stop relying
  // on it reaching the DOM: dragDropEnabled is back to true (tauri.conf.
  // json) so wry's own handler claims every drag and reports it via
  // Tauri's OWN event instead (tauri://drag-drop, exposed here as
  // getCurrentWebview().onDragDropEvent) -- which hands over real
  // absolute file paths directly, no DOM drop event, no File object,
  // needed at all. This still runs alongside onCommentDrop/onCommentDragOver
  // above unchanged -- those remain the only path (and still work) in a
  // plain browser or the widget, where there's no wry/Tauri layer to
  // fight in the first place.
  //
  // position arrives in PHYSICAL pixels relative to the webview's own
  // top-left corner (Tauri's documented contract for this event) --
  // divided by devicePixelRatio to land back in the CSS pixels
  // elementFromPoint expects. Hit-tests against every attach-capable
  // surface (same testids the DOM-level onDrop handlers above already
  // bind to) rather than just the main comment composer's own drop
  // zone, so a native OS drag lands in the right place regardless of
  // which text field it's dropped on; a drop landing on none of them is
  // a real no-op (dropped somewhere with no attach surface at all).
  setupNativeDragDrop() {
    if (!this.isTauriConnectorRuntime() || !window.__TAURI__.webview) return;
    window.__TAURI__.webview.getCurrentWebview().onDragDropEvent(event => {
      const p = event.payload;
      if (!p || p.type !== 'drop' || !p.paths || !p.paths.length) return;
      const scale = window.devicePixelRatio || 1;
      const el = document.elementFromPoint(p.position.x / scale, p.position.y / scale);
      if (!el || !el.closest) return;
      const files = () => p.paths.map(path => this.fileShimFromPath(path));
      if (el.closest('[data-testid="comment-composer-drop-zone"]')) { this.attachFilesSequentially(files()); return; }
      if (el.closest('[data-testid="text-field-edit-textarea"]')) {
        // Same isAttachable guard buildCell's own onInputDrop applies --
        // this textarea is also used for multi-issue-linking fields
        // (one issue reference per line), where a file attach makes no
        // sense even though the DOM element is identical.
        const colId = this.state.activeCell && this.state.activeCell.colId;
        const def = colId ? this.effectiveFieldDefs()[colId] : null;
        if (def && def.type === 'text') this.attachFilesToTextField(files());
        return;
      }
      if (el.closest('[data-testid="comment-stream-popover-textarea"]')) {
        const colId = this.state.activeCell && this.state.activeCell.colId;
        if (colId) this.attachFilesToCommentStream(colId, files());
        return;
      }
      if (el.closest('[data-testid="notes-textarea"]')) { this.attachFilesToNotes(files()); return; }
    }).catch(e => console.error('[wigwag] failed to set up native file drop: ' + ((e && e.message) || e)));
  }
  // A real File object (from <input type=file> or a same-origin HTML5
  // drop) already has .name and .arrayBuffer() -- attachFileToComment
  // only ever needs those two, so a native OS drop's bare path is
  // wrapped in the same shape rather than giving attachFileToComment a
  // second, parallel code path to read bytes from.
  fileShimFromPath(path) {
    const name = path.split(/[\\/]/).pop() || path;
    return { name, arrayBuffer: () => window.__TAURI__.core.invoke('read_external_file', { path }).then(bytes => new Uint8Array(bytes).buffer) };
  }
  // Every wigwag-media: reference visible in the CURRENTLY LOADED
  // project -- "visible to the user" scoped to the open project, not
  // every project ever opened on this device. hash -> {filename,
  // context}, context being WHERE it's attached (an issue's own title
  // + short id, or "project notes"/"a project comment"), not the
  // filename again -- used by both Receive's auto-match ("Matched ·
  // attached to X") and Send's hash lookup ("attached to CST-108" in
  // the design doc, translated to this app's own #<uuid-prefix>
  // convention since there's no sequential issue id here).
  findVisibleMediaReferences() {
    const found = new Map();
    const labelRe = /\[([^\]\n]*)\]\(wigwag-media:([a-f0-9]{64})\)/g;
    const scanText = (text, context) => {
      if (typeof text !== 'string') return;
      labelRe.lastIndex = 0;
      let m;
      while ((m = labelRe.exec(text))) { if (!found.has(m[2])) found.set(m[2], { filename: m[1], context }); }
    };
    this.state.issues.forEach(iss => {
      const context = (iss.values.title || 'an issue') + ' (#' + iss.id.slice(0, 8) + ')';
      // Comment-type entries carry their text in h.text, not h.value
      // (confirmed: addCommentStreamEntry's own entryBase has no .value
      // at all) -- scanning both covers comments and every other field
      // type uniformly.
      Object.values(iss.fields || {}).forEach(f => (f.history || []).forEach(h => { scanText(h.value, context); scanText(h.text, context); }));
    });
    const projectMeta = this.state.projects.find(p => p.id === this.state.projectId);
    const projectName = (projectMeta && projectMeta.name) || 'this project';
    scanText(this.state.projectNotes, projectName + ' · project notes');
    (this.state.projectComments || []).forEach(c => scanText(c.text, projectName + ' · a project comment'));
    return found;
  }
  findVisibleMissingMediaHashes() {
    const missing = new Map();
    this.findVisibleMediaReferences().forEach((info, hash) => { if (!this.mediaIndexHasHash(hash)) missing.set(hash, info.filename); });
    return missing;
  }
  // A match ingests straight into local storage immediately (tracker
  // e16588b6: "a match ingests straight into local storage"); a
  // non-match is NOT written yet -- its bytes sit in memory
  // (_pendingMediaBytes) until the user explicitly clicks Keep, so an
  // unrelated file dropped in by mistake isn't silently adopted into
  // the store.
  ingestMediaFile(file) {
    return file.arrayBuffer().then(buf => {
      const bytes = new Uint8Array(buf);
      return this.hashBytes(bytes).then(hash => {
        const refs = this.findVisibleMediaReferences();
        const info = refs.get(hash);
        const matched = !!info && !this.mediaIndexHasHash(hash);
        const row = {
          name: file.name, hash, matched, unmatched: !matched, kept: matched,
          sub: matched ? ('Matched · attached to ' + info.context) : ('sha256:' + hash.slice(0, 10) + '… · no matching request')
        };
        if (matched) return this.mediaStoreWrite(hash, bytes).then(() => row);
        this._pendingMediaBytes = this._pendingMediaBytes || new Map();
        this._pendingMediaBytes.set(hash, bytes);
        return row;
      });
    });
  }
  keepPendingMedia(hash) {
    const bytes = this._pendingMediaBytes && this._pendingMediaBytes.get(hash);
    if (!bytes) return;
    this.mediaStoreWrite(hash, bytes).then(() => {
      this.setState(s => ({ receiveMediaResults: (s.receiveMediaResults || []).map(r => r.hash === hash ? { ...r, kept: true } : r) }));
    });
  }
  // Send menu's "Send media by hash…" (e16588b6): someone asked for a
  // file OUTSIDE Wigwag (email/Slack) carrying its hash -- there's
  // deliberately no in-app request inbox for this (see the design
  // doc's own README). Paste the hash, check local storage, hand back
  // Reveal in folder on a match so the user attaches it to their reply
  // themselves. A truncated/partial hash is treated the same as a
  // non-match rather than a special "ambiguous" state -- simple and
  // honest, not worth a prefix-search UI for what's meant to be a
  // full hash pasted from elsewhere anyway.
  toggleSendMediaByHash(e) {
    const s = this.state;
    if (s.sendMediaByHashOpen) { this.setState({ sendMediaByHashOpen: false, exportMenuOpen: false }); return; }
    const a = this.computeAnchor(e.currentTarget, 300);
    this.setState({
      sendMediaByHashOpen: true, exportMenuOpen: false, sendMediaByHashDraft: '',
      sendMediaByHashAnchorLeft: a.left, sendMediaByHashAnchorTopPx: a.top
    });
  }
  sendMediaByHashResult() {
    const raw = (this.state.sendMediaByHashDraft || '').trim().replace(/^sha256:/i, '');
    if (!/^[a-f0-9]{64}$/i.test(raw)) return null;
    const hash = raw.toLowerCase();
    if (!this.mediaIndexHasHash(hash)) return { found: false };
    const info = this.findVisibleMediaReferences().get(hash);
    return {
      found: true, hash,
      name: (info && info.filename) || '(unknown filename)',
      size: humanFileSize(this.mediaIndexSizeFor(hash) || 0),
      context: (info && info.context) || null
    };
  }
  // Project Settings' Media section (e16588b6, doc section 6) -- stats
  // + bulk zip export/import, "same shape/position as the existing
  // 'Download all projects (.zip)'" per the design doc, reusing
  // xlsxBuildZip/parseZipEntries (Phase 8's own generalization/new
  // reader) rather than a separate zip implementation just for this.
  mediaProjectStats() {
    const index = this._mediaStoreIndex || new Map();
    let totalSize = 0;
    index.forEach(size => { totalSize += size; });
    return {
      fileCount: index.size,
      totalSizeLabel: humanFileSize(totalSize),
      missingCount: this.findVisibleMissingMediaHashes().size
    };
  }
  exportAllMediaZip() {
    const index = this._mediaStoreIndex || new Map();
    const hashes = Array.from(index.keys());
    Promise.all(hashes.map(hash => this.mediaStoreRead(hash).then(bytes => ({ name: 'media/' + hash, content: bytes }))))
      .then(entries => xlsxBuildZip(entries.filter(e => e.content)))
      .then(bytes => this.downloadTextFile(bytes, this.sanitizeFilename((this.state.projects.find(p => p.id === this.state.projectId) || {}).name || 'project') + ' - media.zip', 'application/zip'))
      .catch(e => window.alert('Could not build the media zip: ' + e.message));
  }
  // Each entry is re-hashed from its REAL decompressed bytes (never
  // trusted from its filename) and only ingested if that hash is
  // already referenced somewhere in this project -- protects against a
  // zip from the wrong project, or a tampered one, silently mismatching
  // records (same rationale the design doc itself gives).
  importMediaZip(file) {
    return file.arrayBuffer().then(buf => parseZipEntries(new Uint8Array(buf))).then(entries => {
      const refs = this.findVisibleMediaReferences();
      return Promise.all(entries.map(e => this.hashBytes(e.content).then(hash => ({ hash, content: e.content, matches: refs.has(hash) }))));
    }).then(candidates => {
      const toWrite = candidates.filter(c => c.matches);
      return Promise.all(toWrite.map(c => this.mediaStoreWrite(c.hash, c.content))).then(() => ({
        imported: toWrite.length, skipped: candidates.length - toWrite.length
      }));
    });
  }
  onImportMediaZipClick() {
    const el = document.querySelector('[data-testid="import-media-zip-input"]');
    if (el) el.click();
  }
  onImportMediaZipChange(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    this.importMediaZip(file).then(result => {
      // mediaStoreWrite already mutated _mediaStoreIndex directly (Phase
      // 2), but nothing here has triggered a render yet -- without this,
      // the stats line / any now-present card stays stale until some
      // unrelated state change happens to re-render.
      this.setState({});
      window.alert('Imported ' + result.imported + ' file(s)' + (result.skipped ? ('; skipped ' + result.skipped + ' not referenced by this project') : '') + '.');
    }).catch(e2 => window.alert('Could not read that zip: ' + e2.message));
  }
  // Shared by the Receive modal's file-input AND (new) drop handler --
  // a real filename/extension is the one honest, cheap signal for
  // "is this a project update or a media file" (vs. sniffing decoded
  // content, which risks misreading a short binary file as text, or
  // reading binary bytes through FileReader.readAsText at all and
  // corrupting them before they'd ever reach the hasher). .jsonl/.csv/
  // .txt -- the three extensions this input already accepted before
  // media attachments existed -- keep the exact existing CSV/JSONL
  // path unchanged; anything else is handled as a media candidate.
  handleReceivedFile(file) {
    if (/\.(jsonl|txt|csv)$/i.test(file.name)) {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || '');
        // Tracker 728eeac8: a .csv (by extension, or sniffed in case
        // it got renamed) always means "update THIS project" -- there
        // is no "new project from CSV" path, so this skips
        // handleApplyUpdateParsed's new-vs-update branching entirely
        // and goes straight to its own review step.
        if (/\.csv$/i.test(file.name) || looksLikeCsvText(text)) { this.openCsvImportReview(text); return; }
        const parsed = this.parseJsonl(text);
        this.classifyIngestProvenance(text).then(result => {
          const inboundInfo = { exportedBy: result.envelope ? result.envelope.exported_by : '', exportedAt: result.envelope ? result.envelope.exported_at : null, provenance: result.provenance, fingerprint: result.fingerprint, envelope: result.envelope };
          this.handleApplyUpdateParsed(parsed, file.name.replace(/\.[^.]+$/, ''), inboundInfo);
        });
      };
      reader.readAsText(file);
      return;
    }
    if (!this.isTauriConnectorRuntime()) { window.alert('Receiving media needs the desktop app.'); return; }
    this.ingestMediaFile(file).then(row => {
      this.setState(s => ({ pasteMergeOpen: true, receiveMediaResults: [...(s.receiveMediaResults || []), row] }));
    });
  }
  // Settings UI: Connected sources add/edit form (Phase 1's one
  // remaining piece -- see /home/dev/.claude/plans/encapsulated-waddling-gizmo.md).
  // A fresh draft each time the form opens -- editing an EXISTING
  // connector never mutates this.state.connectedSources directly, only
  // saveConnectorForm commits, mirroring every other immutable-draft
  // form in this codebase (addRuleRow/updateRuleRow/removeRuleRow).
  openAddSourceTypePicker() { this.setState({ addSourceTypePickerOpen: true }); }
  closeAddSourceTypePicker() { this.setState({ addSourceTypePickerOpen: false }); }
  // "+ Add source" opens this picker first (Jira/GitHub/Salesforce/Blank
  // custom), rather than jumping straight to a blank draft -- each option
  // seeds the SAME draft shape openAddConnectorForm below builds, just
  // pre-filled from CONNECTOR_TEMPLATES. "Blank custom" reuses the blank
  // template so there's one code path, not two.
  startConnectorFromTemplate(kind) {
    const tpl = CONNECTOR_TEMPLATES[kind] || CONNECTOR_TEMPLATES.blank;
    this.setState({
      addSourceTypePickerOpen: false, connectorFormVisible: false,
      connectorFormOpen: { id: null, draft: { name: tpl.name, glyph: tpl.glyph, color: tpl.color,
        patterns: tpl.patterns.map(p => ({ ...p })), macro: tpl.macro, credentialDraft: '',
        hasCredential: false, linkTextTemplate: tpl.linkTextTemplate || '', rootUrl: tpl.rootUrl || '' }, testId: '', testResult: null, testRunning: false }
    });
    // Mount off-screen first (connectorFormVisible still false), THEN
    // flip visible one tick later so the slide-in transform actually
    // animates from its start position instead of snapping -- same
    // idiom as openSlideOver (wigwag-app.js, search slideOverVisible).
    setTimeout(() => this.setState({ connectorFormVisible: true }), 20);
  }
  openEditConnectorForm(id) {
    const c = (this.state.connectedSources || []).find(x => x.id === id);
    if (!c) return;
    this.setState({ connectorFormVisible: false, connectorFormOpen: { id, draft: { name: c.name, glyph: c.glyph, color: c.color, patterns: (c.patterns || []).map(p => ({ regex: p.regex, label: p.label })), macro: c.macro, credentialDraft: '', hasCredential: !!c.credentialConfigured, linkTextTemplate: c.linkTextTemplate || '', rootUrl: c.rootUrl || '' }, testId: '', testResult: null, testRunning: false } });
    setTimeout(() => this.setState({ connectorFormVisible: true }), 20);
  }
  updateConnectorDraft(patch) {
    if (!this.state.connectorFormOpen) return;
    this.setState(s => ({ connectorFormOpen: s.connectorFormOpen ? { ...s.connectorFormOpen, draft: { ...s.connectorFormOpen.draft, ...patch } } : null }));
  }
  addConnectorPattern() {
    if (!this.state.connectorFormOpen) return;
    this.updateConnectorDraft({ patterns: this.state.connectorFormOpen.draft.patterns.concat([{ regex: '', label: '' }]) });
  }
  updateConnectorPattern(i, patch) {
    if (!this.state.connectorFormOpen) return;
    const patterns = this.state.connectorFormOpen.draft.patterns.slice();
    if (!patterns[i]) return;
    patterns[i] = { ...patterns[i], ...patch };
    this.updateConnectorDraft({ patterns });
  }
  removeConnectorPattern(i) {
    if (!this.state.connectorFormOpen) return;
    const patterns = this.state.connectorFormOpen.draft.patterns.slice();
    patterns.splice(i, 1);
    this.updateConnectorDraft({ patterns });
  }
  resolveTestInputId(rawInput, patterns) {
    const t = (rawInput || '').trim();
    if (!t) return { id: t, matchedPattern: false };
    for (const p of patterns || []) {
      if (!p.regex || !p.regex.trim()) continue;
      let re;
      try { re = new RegExp('^(?:' + p.regex + ')$'); } catch (e) { continue; }
      const m = re.exec(t);
      if (m) return { id: (m[1] || m[0]), matchedPattern: true };
    }
    return { id: t, matchedPattern: false };
  }
  onConnectorTestIdChange(v) {
    if (!this.state.connectorFormOpen) return;
    this.setState(s => ({ connectorFormOpen: s.connectorFormOpen ? { ...s.connectorFormOpen, testId: v, testResult: null } : null }));
  }
  // Runs the REAL macro against a real typed id, not a dry-run or lint --
  // the real thrown error on a bad field path or wrong auth header is the
  // whole point (runConnectorMacro, same as the dispatch path, is
  // deliberately not try/catch-wrapped itself; this is the one place
  // that needs to catch it, to show it rather than let it reach the UI).
  async runConnectorTest() {
    const f = this.state.connectorFormOpen;
    if (!f || !f.testId.trim() || !f.draft.macro.trim() || f.testRunning) return;
    const resolved = this.resolveTestInputId(f.testId, f.draft.patterns);
    this.setState(s => ({ connectorFormOpen: s.connectorFormOpen ? { ...s.connectorFormOpen, testRunning: true, testResult: null } : null }));
    try {
      const credential = f.draft.credentialDraft.trim() || (f.id ? await this.getConnectorCredential(f.id) : '');
      const data = await this.runConnectorMacro(f.draft.macro, resolved.id, credential);
      this.setState(s => ({ connectorFormOpen: s.connectorFormOpen ? { ...s.connectorFormOpen, testRunning: false, testResult: { ok: true, output: JSON.stringify(data, null, 2), resolvedId: resolved.id, matchedPattern: resolved.matchedPattern } } : null }));
    } catch (err) {
      this.setState(s => ({ connectorFormOpen: s.connectorFormOpen ? { ...s.connectorFormOpen, testRunning: false, testResult: { ok: false, output: err.message, resolvedId: resolved.id, matchedPattern: resolved.matchedPattern } } : null }));
    }
  }
  // Closes the custom connector editor (connectorFormOpen) -- the big
  // sliding modal, Settings shifting off-screen left while this slides
  // in from the right. Built-ins (builtinFormOpen) are a plain small
  // modal now (see cancelBuiltinForm) -- too little content (root URL/
  // username/credential) to earn the bigger sliding treatment Tom felt
  // was silly for them specifically. Flip invisible immediately (the
  // slide-out transform starts), THEN clear the slot 280ms later --
  // matching the transition duration -- so the element stays mounted
  // long enough to actually finish animating out. The s.connectorFormVisible
  // guard protects against a rapid re-open during that window (same idiom
  // as closeSlideOver).
  cancelConnectorForm() {
    this.setState({ connectorFormVisible: false });
    setTimeout(() => this.setState(s => (s.connectorFormVisible ? {} : { connectorFormOpen: null })), 280);
  }
  // Built-in editor (GitHub/Jira/Salesforce): root URL/username/credential
  // config, not a macro -- see BUILTIN_INTEGRATIONS. A plain small modal,
  // not the custom connector editor's sliding chrome (see
  // cancelConnectorForm's own comment) -- opens/closes immediately, no
  // animation state to coordinate. `id: null` opens a blank draft for a
  // NEW instance of `kind` (rootUrl pre-filled from its real default --
  // same real-world default BUILTIN_INTEGRATIONS/resolveFetchConnector
  // use elsewhere); `id` set edits that existing instance, draft started
  // from its real, currently-saved config -- today's behavior unchanged.
  openBuiltinSourceForm({ id, kind }) {
    // Looked up by the passed id directly (not builtinConnector(kind)'s
    // fixed-id lookup) -- a second real instance of a kind has its own
    // conn_<...> id, not __builtin_<kind>, and must still open correctly
    // for re-editing.
    const c = id ? (this.state.connectedSources || []).find(x => x.id === id) : null;
    if (id && !c) return;
    const spec = BUILTIN_INTEGRATIONS[kind];
    this.setState({
      addSourceTypePickerOpen: false,
      builtinFormOpen: { id, kind, draft: {
        name: c ? (c.name || spec.name) : spec.name,
        rootUrl: c ? (c.rootUrl || '') : (spec.rootUrlDefault || ''),
        username: c ? (c.username || '') : '',
        credentialDraft: '', hasCredential: c ? !!c.credentialConfigured : false,
        aliasPattern: c ? (c.aliasPattern || '') : '',
        aliasRepo: c ? (c.aliasRepo || '') : ''
      } }
    });
  }
  cancelBuiltinForm() {
    this.setState({ builtinFormOpen: null });
  }
  updateBuiltinDraft(patch) {
    if (!this.state.builtinFormOpen) return;
    this.setState(s => ({ builtinFormOpen: s.builtinFormOpen ? { ...s.builtinFormOpen, draft: { ...s.builtinFormOpen.draft, ...patch } } : null }));
  }
  // f.id null creates a brand-new instance of f.kind -- the original
  // __builtin_<kind> id/key scheme is reserved for the one grandfathered
  // row of each kind (see migrateBuiltinConnectors) and never reused, so
  // a new instance gets the same conn_<timestamp><rand> id + slugified
  // key scheme saveConnectorForm already uses for custom connectors.
  async saveBuiltinForm() {
    const f = this.state.builtinFormOpen;
    if (!f) return;
    const name = (f.draft.name || '').trim();
    if (!name) return;
    const rootUrl = f.draft.rootUrl.trim();
    const username = (f.draft.username || '').trim();
    const credentialTyped = f.draft.credentialDraft.trim();
    const aliasPattern = f.kind === 'github' ? (f.draft.aliasPattern || '').trim() : '';
    const aliasRepo = f.kind === 'github' ? (f.draft.aliasRepo || '').trim() : '';
    if (githubAliasFormError(aliasPattern, aliasRepo)) return;
    const aliasFields = f.kind === 'github' ? { aliasPattern, aliasRepo } : {};
    const existing = this.state.connectedSources || [];
    const id = f.id || ('conn_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
    let next;
    if (f.id) {
      // key stays whatever it was assigned at creation (slugified from
      // the name typed THEN) -- a later rename only updates the display
      // name, never the key, same stability guarantee saveConnectorForm
      // already gives custom connectors (a rule referencing source.<key>
      // would otherwise silently break on every rename).
      next = existing.map(c => c.id === id ? { ...c, name, rootUrl, username, credentialConfigured: credentialTyped ? true : c.credentialConfigured, ...aliasFields } : c);
    } else {
      const key = slugifyConnectorKey(name, existing.map(c => c.key));
      next = existing.concat([{ id, key, kind: f.kind, name, builtin: true, rootUrl, username, credentialConfigured: !!credentialTyped, enabled: true, ...aliasFields }]);
    }
    if (credentialTyped) await this.setConnectorCredential(id, credentialTyped);
    if (credentialTyped && f.kind === 'github') next = await this.confirmGithubCredentialRepos(id, next);
    this.saveConnectedSources(next);
    this.cancelBuiltinForm();
  }
  // Only ever runs right after a NEW GitHub credential was typed and
  // saved (see saveBuiltinForm) -- confirms what the token can actually
  // see, right now, against the real API, so a wrong repo-selection
  // mistake on GitHub's own page surfaces immediately instead of
  // silently (tracker 1e557816, Commit 2). Takes/returns the connectors
  // array being built up by the caller rather than touching state
  // directly, same reason saveBuiltinForm itself defers its own
  // saveConnectedSources call until after this resolves -- one state
  // write, not two races. Deliberately swallows any failure into
  // confirmedRepos staying unset -- this is a nicety, not something that
  // should ever block a save the user already committed to.
  async confirmGithubCredentialRepos(connectorId, connectors) {
    if (!this.isTauriConnectorRuntime()) return connectors;
    try {
      const credential = await this.getConnectorCredential(connectorId);
      // GitHub's edge rejects any request with no User-Agent header at
      // all (same gotcha ELEMENTSEC.md's own macro example already had
      // to work around) -- confirmed live (Tom): the identical token
      // against the identical /user/repos endpoint 200s via plain curl
      // (which sends its own default User-Agent) but 403s through this
      // call specifically, which never set one.
      const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'wigwag-app' };
      if (credential) headers.Authorization = 'Bearer ' + credential;
      let url = 'https://api.github.com/user/repos?per_page=100&affiliation=owner,collaborator,organization_member';
      let repos = [];
      let tokenExpiresAt = null;
      // Walks every page via the Link header's rel="next" (RFC 5988,
      // parseGithubNextLink) -- per_page=100 alone silently dropped
      // everything past a token's first 100 repos before this, with no
      // error or indication at all. GITHUB_REPO_PAGE_CAP bounds the
      // worst case (a credential with an implausible number of repos,
      // or a malformed Link header looping) to one extra confirm, not a
      // runaway fetch loop -- 50 pages is 5000 repos, comfortably past
      // any real org.
      for (let page = 0; page < GITHUB_REPO_PAGE_CAP && url; page++) {
        const res = await this.connectorFetchShim()(url, { headers });
        if (page === 0) {
          // Real GitHub sends GitHub-Authentication-Token-Expiration on
          // any authenticated response when the PAT has an expiry --
          // read here for free, same call, rather than a guess or a
          // second request (tracker 1e557816, follow-up to Commit 2/4).
          tokenExpiresAt = parseGithubTokenExpiryHeader(res.headers.get('github-authentication-token-expiration'));
          if (!res.ok) {
            // "Couldn't verify this token's access" (confirmedReposText,
            // below in this file) comes from exactly this branch, with
            // no detail of its own at all -- this is the only place
            // that ever explains WHY: a real HTTP response came back,
            // just not ok (bad/expired token -> 401, most commonly; a
            // fine-grained PAT scoped to zero repos can also 404 here).
            // Deliberately logged, not swallowed -- unlike the credential
            // itself staying unset below, a non-ok response here is real,
            // actionable signal worth a developer actually seeing.
            // Read the raw body FIRST, outside any try/catch of its own
            // -- a bug in the first version of this logging (fixed live,
            // Tom reported seeing just the bare status with no body at
            // all): parsing it as JSON inside the same try as the read
            // meant a parse failure (body genuinely empty, or not JSON)
            // threw past the `|| body` fallback entirely, before it
            // could ever run, leaving message silently blank exactly
            // like the thing this logging exists to fix.
            let body = '';
            try { body = await res.text(); } catch (e) {}
            let message = body;
            try { message = JSON.parse(body).message || body; } catch (e) {}
            console.error('[wigwag] GitHub repo-list confirmation failed for connector ' + connectorId + ': ' + res.status + (message ? ' -- ' + message : ' (empty response body)') + (credential ? '' : ' (no credential on file for this connector)'));
            return connectors.map(c => c.id === connectorId ? { ...c, confirmedRepos: null, confirmedReposAt: Date.now(), tokenExpiresAt: null } : c);
          }
        } else if (!res.ok) {
          break; // a later page failing (rare) keeps what's already collected rather than discarding it all
        }
        const data = await res.json();
        repos = repos.concat((Array.isArray(data) ? data : []).map(r => r.full_name).filter(Boolean));
        url = parseGithubNextLink(res.headers.get('link'));
      }
      return connectors.map(c => c.id === connectorId ? { ...c, confirmedRepos: repos, confirmedReposAt: Date.now(), tokenExpiresAt } : c);
    } catch (e) {
      // Confirmation failing is deliberately never allowed to block a
      // save the user already committed to (confirmedRepos just stays
      // whatever it was) -- but swallowing the exception itself with
      // zero trace made a genuine bug (a credential read/keychain IPC
      // throwing, a malformed response, anything not caught above)
      // indistinguishable from GitHub simply being unreachable.
      console.error('[wigwag] GitHub repo-list confirmation threw for connector ' + connectorId + ': ' + e.message);
      return connectors;
    }
  }
  // Repo-aware GitHub dispatch (resolveRefSystem, wigwag-core.js) only
  // narrows correctly among 2+ instances when the repo being resolved
  // is actually in SOME candidate's confirmedRepos -- which otherwise
  // only gets (re-)confirmed when a credential is typed and saved, so a
  // repo added to the org/PAT afterward goes stale until the user
  // thinks to re-save the same token. Re-confirming on every fetch
  // would fix that but pay an extra /user/repos call on every single
  // link fetch for something that changes rarely -- this only pays it
  // on an actual MISS (the repo genuinely isn't in this connector's
  // list yet), throttled to once per RECONFIRM_THROTTLE_MS so a
  // persistently-inaccessible repo (wrong name, revoked token) can't
  // make every fetch attempt pay double forever. Only re-confirms the
  // ALREADY-DISPATCHED connector, not every other GitHub instance --
  // if the repo actually belongs under a DIFFERENT, as-yet-unconfirmed
  // connector's token, that's the same disclosed multi-instance
  // ambiguity gap resolveRefSystem's own comment already covers, not
  // something this lazy refresh is meant to solve too.
  async ensureGithubRepoConfirmed(connector, matchedId) {
    if (!connector || !matchedId || !matchedId.owner) return connector;
    const repoKey = (matchedId.owner + '/' + matchedId.repo).toLowerCase();
    const already = Array.isArray(connector.confirmedRepos) && connector.confirmedRepos.some(r => (r || '').toLowerCase() === repoKey);
    if (already) return connector;
    if (connector.confirmedReposAt && (Date.now() - connector.confirmedReposAt) < RECONFIRM_THROTTLE_MS) return connector;
    const refreshed = await this.confirmGithubCredentialRepos(connector.id, this.state.connectedSources || []);
    this.saveConnectedSources(refreshed);
    const resolved = resolveRefSystem('https://github.com/' + matchedId.owner + '/' + matchedId.repo + '/issues/' + matchedId.num, { connectedSources: refreshed });
    return (resolved && resolved.connector) || refreshed.find(c => c.id === connector.id) || connector;
  }
  // Same confirmation idea as confirmGithubCredentialRepos just above,
  // for the identity-level default token (githubToken) -- there's no
  // connector id to scope this to, so the result is mirrored onto flat
  // state via updateActiveIdentityField (same pattern githubToken
  // itself already uses), which both persists it onto the active
  // identity's own record and survives a later identity switch.
  // Deliberately shows a REPO COUNT, not the full list a connector
  // gets: this token is explicitly the broad, shared one (see its own
  // Settings help text) -- a long repo list would undercut exactly the
  // "this reaches everything" warning that copy already gives, where a
  // count alone is enough signal without being unwieldy. _lastConfirmedGithubToken
  // guards against refiring on every keystroke of an onChange-bound
  // field (a real paste fires one change event with the full value;
  // only an actual different value re-triggers this).
  async confirmGithubIdentityToken(token) {
    const trimmed = (token || '').trim();
    if (trimmed === this._lastConfirmedGithubToken) return;
    this._lastConfirmedGithubToken = trimmed;
    if (!trimmed) {
      // undefined, not null -- null means "confirmation attempted and
      // failed" (shows an error note); a cleared field has nothing to
      // report at all, same as never having confirmed anything.
      this.updateActiveIdentityField('githubTokenConfirmedRepoCount', undefined, 'githubTokenConfirmedRepoCount');
      this.updateActiveIdentityField('githubTokenExpiresAt', null, 'githubTokenExpiresAt');
      return;
    }
    if (!this.isTauriConnectorRuntime()) return;
    try {
      const res = await this.connectorFetchShim()('https://api.github.com/user/repos?per_page=100', { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'wigwag-app', Authorization: 'Bearer ' + trimmed } });
      const tokenExpiresAt = parseGithubTokenExpiryHeader(res.headers.get('github-authentication-token-expiration'));
      if (!res.ok) {
        this.updateActiveIdentityField('githubTokenConfirmedRepoCount', null, 'githubTokenConfirmedRepoCount');
        this.updateActiveIdentityField('githubTokenExpiresAt', null, 'githubTokenExpiresAt');
        return;
      }
      const data = await res.json();
      this.updateActiveIdentityField('githubTokenConfirmedRepoCount', Array.isArray(data) ? data.length : 0, 'githubTokenConfirmedRepoCount');
      this.updateActiveIdentityField('githubTokenExpiresAt', tokenExpiresAt, 'githubTokenExpiresAt');
    } catch (e) {
      // swallow -- a nicety, never something that should block typing a token
    }
  }
  // Validates (non-blank name/macro, every non-blank pattern actually
  // compiles) and re-checks defensively even though the Save button's
  // own styling already reflects this -- same no-real-disabled-attribute,
  // guard-in-the-handler convention as deleteProject/onConfirmDeleteProject.
  // key is immutable once set (slugifyConnectorKey only runs for a brand
  // new connector) so existing rules referencing source.<key> never break
  // on a rename. The credential is only (re)written to the keychain when
  // the user actually typed something new -- an edit that leaves it blank
  // never clobbers an already-stored secret -- and credentialDraft is
  // never itself persisted into this.state.connectedSources, only the
  // cached credentialConfigured boolean is.
  async saveConnectorForm() {
    const f = this.state.connectorFormOpen;
    if (!f) return;
    const draft = f.draft;
    const name = draft.name.trim();
    const macro = draft.macro.trim();
    if (!name || !macro) return;
    for (const p of draft.patterns) {
      if (!p.regex.trim()) continue;
      try { new RegExp(p.regex); } catch (e) { return; }
    }
    const existing = this.state.connectedSources || [];
    const existingRecord = f.id ? existing.find(c => c.id === f.id) : null;
    const key = existingRecord ? existingRecord.key : slugifyConnectorKey(name, existing.map(c => c.key));
    const id = f.id || ('conn_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
    const credentialTyped = draft.credentialDraft.trim();
    // Spread existingRecord first -- this form has no field for `enabled`
    // (set only via the separate deactivate toggle), so without this an
    // edit-and-save of a deactivated connector silently reactivated it.
    const record = {
      ...(existingRecord || {}),
      id, key, name, glyph: (draft.glyph || name[0] || '?').slice(0, 2), color: draft.color,
      patterns: draft.patterns.filter(p => p.regex.trim()).map(p => ({ regex: p.regex.trim(), label: p.label.trim() })),
      macro, credentialConfigured: credentialTyped ? true : draft.hasCredential,
      linkTextTemplate: (draft.linkTextTemplate || '').trim(),
      rootUrl: (draft.rootUrl || '').trim()
    };
    const next = existingRecord ? existing.map(c => c.id === f.id ? record : c) : existing.concat([record]);
    if (credentialTyped) await this.setConnectorCredential(id, credentialTyped);
    this.saveConnectedSources(next);
    // Same slide-out-then-unmount sequencing as cancelConnectorForm.
    this.setState({ connectorFormVisible: false });
    setTimeout(() => this.setState(s => (s.connectorFormVisible ? {} : { connectorFormOpen: null })), 280);
  }
  deleteConnectorSource(id) {
    const next = (this.state.connectedSources || []).filter(c => c.id !== id);
    this.saveConnectedSources(next);
    this.deleteConnectorCredential(id);
    this.setState({ connectorFormVisible: false });
    setTimeout(() => this.setState(s => (s.connectorFormVisible ? {} : { connectorFormOpen: null })), 280);
  }
  // Deactivate: keeps all of a connector's own config/credentials in
  // place, but acts as if it weren't there at all -- isRefLocallyLive
  // and connectorMatches already read c.enabled === false as
  // unreachable (see their own comments). A distinct action from
  // deleteConnectorSource (both wanted, not alternatives, per Tom).
  // Absence of the field reads as enabled (c.enabled !== false
  // everywhere this is checked), so toggling simply flips the explicit
  // boolean, defaulting a never-toggled connector to true the first
  // time it's turned off.
  toggleConnectorEnabled(id) {
    const next = (this.state.connectedSources || []).map(c => c.id === id ? { ...c, enabled: c.enabled === false ? true : false } : c);
    this.saveConnectedSources(next);
  }
  // A retryable failure is a timeout, a network-level rejection (no
  // .status at all -- a real fetch() failure, not an HTTP error
  // response), or an HTTP 403/429/5xx. A 404 (issue genuinely gone/
  // moved) and any other 4xx fail fast -- retrying those would just
  // waste the attempt budget on something that will never resolve.
  async withRetry(fn, { maxRetries, baseDelayMs, timeoutMs, onRetry } = {}) {
    const retries = maxRetries != null ? maxRetries : 3;
    const base = baseDelayMs != null ? baseDelayMs : (window.__wigwagRefreshRetryBaseMs || 1000);
    const timeout = timeoutMs != null ? timeoutMs : (window.__wigwagRefreshTimeoutMs || 15000);
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.withTimeout(fn(), timeout);
      } catch (err) {
        const status = err && err.status;
        const isTimeout = !!(err && err.isTimeout);
        // A config error (e.g. "no proxy URL configured") throws
        // synchronously with no .status -- indistinguishable from a
        // real network-level rejection by that check alone, so it used
        // to get the full retry/backoff treatment even though retrying
        // can never fix a missing setting. Callers that know their
        // failure is a config problem, not a network one, mark it
        // nonRetryable so it fails fast instead.
        const nonRetryable = !!(err && err.nonRetryable);
        const retryable = !nonRetryable && (isTimeout || !status || status === 403 || status === 429 || (status >= 500 && status < 600));
        if (attempt >= retries || !retryable) throw err;
        if (onRetry) onRetry({ attempt, status, isTimeout });
        await new Promise(r => setTimeout(r, base * Math.pow(2, attempt) + Math.random() * 300));
      }
    }
  }
  // The 3 built-in fetch functions below are hardcoded ports of the real
  // bridges/jira-proxy.js, salesforce-proxy.js, github-data-proxy.js
  // scripts -- same REST calls, same field selection, same result shape
  // (so buildSource's existing pickJiraFields/pickSalesforceFields need
  // no changes at all) -- just running in-process against
  // connectorFetchShim's Tauri IPC (no CORS restriction) instead of a
  // separate local proxy holding the credentials. Jira/Salesforce built-in
  // linking is Tauri-only (confirmed with Tom): both require a credential
  // to do anything at all, and that credential lives in the OS keychain,
  // which only Tauri can reach -- there's no meaningful "direct browser
  // fetch" fallback left to offer. GitHub is NOT Tauri-only -- see
  // fetchGithubData's own comment for why.
  requireTauriBuiltin() {
    if (!this.isTauriConnectorRuntime()) throw Object.assign(new Error('Requires the desktop app'), { nonRetryable: true });
  }
  // Unlike Jira/Salesforce, GitHub's own real pre-retirement behavior
  // (and bridges/github-data-proxy.js before that) never needed Tauri or
  // a proxy for the common case: api.github.com sends CORS headers
  // permitting a direct, anonymous browser fetch (rate-limited, not
  // blocked) -- there's no credential requirement to gate on. Only a
  // CONFIGURED credential (optional, for higher rate limits/private
  // repos) needs Tauri, since it's stored in the OS keychain --
  // getConnectorCredential already degrades to '' outside Tauri on its
  // own, so the only other Tauri-specific piece is routing the fetch
  // itself through connectorFetchShim's IPC instead of a plain fetch()
  // (mirrors runConnectorMacro's own identical fetchImpl selection).
  async fetchGithubData(owner, repo, num, forceRefresh, connectorId) {
    connectorId = connectorId || '__builtin_github';
    const cacheKey = connectorId + ':' + owner + '/' + repo + '#' + num;
    if (!this.githubCache) this.githubCache = new Map();
    if (!forceRefresh && this.githubCache.has(cacheKey)) return this.githubCache.get(cacheKey);
    const cfg = (this.state.connectedSources || []).find(c => c.id === connectorId);
    const rootUrl = ((cfg && cfg.rootUrl) || 'https://api.github.com').trim().replace(/\/$/, '');
    // GitHub alone allows anonymous, unauthenticated access (rate-limited,
    // not blocked) -- a credential is optional, same as it always was.
    const credential = await this.getConnectorCredential(connectorId);
    // GitHub's edge rejects any request with no User-Agent at all --
    // confirmed live (Tom): the identical token/endpoint 200s via plain
    // curl (which sends its own default User-Agent) but 403s through
    // wigwag's own fetch calls, none of which set one. Harmless no-op
    // on the plain browser-fetch path below (User-Agent is a Fetch-spec
    // "forbidden header name" there, silently dropped in favor of the
    // browser's real one) -- only actually matters, and is needed, via
    // connectorFetchShim's Tauri IPC path, which has no such restriction.
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'wigwag-app' };
    if (credential) headers.Authorization = 'Bearer ' + credential;
    const fetchImpl = this.isTauriConnectorRuntime() ? this.connectorFetchShim() : window.fetch.bind(window);
    const res = await fetchImpl(rootUrl + '/repos/' + owner + '/' + repo + '/issues/' + num, { headers });
    if (!res.ok) {
      // GitHub's own error body (e.g. "Resource not accessible by
      // personal access token" -- the exact, documented symptom of a
      // fine-grained PAT missing "Issues: Read" even though the repo
      // itself is correctly selected) is otherwise silently discarded,
      // leaving "GitHub API returned 403" as the only signal anyone
      // ever sees -- not enough to tell a permission gap apart from a
      // bad/expired token or a genuinely wrong repo. connectorId/owner/
      // repo/num are attached too, for applyLinkToField's own console
      // logging below (which connector/credential was actually tried).
      let message = '';
      try { const body = await res.text(); message = (JSON.parse(body).message) || body; } catch (e) {}
      throw Object.assign(new Error('GitHub API returned ' + res.status + (message ? ': ' + message : '')), { status: res.status, connectorId, owner, repo, num });
    }
    const data = await res.json();
    const isPullRequest = !!data.pull_request;
    const result = {
      title: data.title,
      labels: (data.labels || []).map(l => (typeof l === 'string' ? l : l.name)),
      state: data.state,
      isPullRequest,
      description: data.body || '',
      key: owner + '/' + repo + '#' + num,
      status: data.state || '',
      statusCategory: data.state === 'closed' ? 'done' : 'new',
      issueType: isPullRequest ? 'Pull Request' : 'Issue',
      assignees: (data.assignees || []).map(a => a.login),
      reporter: (data.user && data.user.login) || '',
      created: data.created_at || '',
      updated: data.updated_at || '',
      resolution: data.state_reason || '',
      resolutionDate: data.closed_at || '',
      fixVersions: data.project ? [data.project.title] : [],
      project: owner + '/' + repo
    };
    this.githubCache.set(cacheKey, result);
    return result;
  }
  // Tracker 97a460ae: same access model as fetchGithubData -- gitlab.com's
  // REST API sends CORS headers, so a public project's issue/MR fetches
  // anonymously straight from the browser; a token (optional, read_api
  // scope) lives in the OS keychain and so only exists inside Tauri,
  // where the request also goes through connectorFetchShim (no CORS --
  // which is what makes most self-hosted instances reachable at all).
  // `id` is parseGitlabUrl's {host, project, type, num}; the API URL is
  // built from the CONNECTOR's own instance URL, never the pasted host
  // (connectorMatches/resolveRefSystem already guarantee they agree).
  async fetchGitlabData(id, connectorId) {
    const cfg = (this.state.connectedSources || []).find(c => c.id === connectorId);
    const rootUrl = ((cfg && cfg.rootUrl) || 'https://gitlab.com').trim().replace(/\/$/, '');
    const credential = await this.getConnectorCredential(connectorId);
    const headers = { Accept: 'application/json' };
    if (credential) headers['PRIVATE-TOKEN'] = credential;
    const fetchImpl = this.isTauriConnectorRuntime() ? this.connectorFetchShim() : window.fetch.bind(window);
    const res = await fetchImpl(rootUrl + '/api/v4/projects/' + encodeURIComponent(id.project) + '/' + id.type + '/' + id.num, { headers });
    if (!res.ok) {
      let message = '';
      try { const body = await res.text(); try { const j = JSON.parse(body); message = j.message || j.error || body; } catch (e) { message = body; } } catch (e) {}
      if (message && typeof message === 'object') message = JSON.stringify(message);
      throw Object.assign(new Error('GitLab returned ' + res.status + (message ? ': ' + message : '')), { status: res.status });
    }
    const data = await res.json();
    const isMergeRequest = id.type === 'merge_requests';
    const state = data.state || '';
    const issueTypeNames = { issue: 'Issue', incident: 'Incident', test_case: 'Test case', task: 'Task' };
    return {
      title: data.title || gitlabShortRef(id),
      url: data.web_url || gitlabWebUrl(id),
      labels: (data.labels || []).map(l => (typeof l === 'string' ? l : l.name)),
      state,
      isMergeRequest,
      description: data.description || '',
      key: gitlabShortRef(id),
      status: state,
      statusCategory: (state === 'closed' || state === 'merged') ? 'done' : 'new',
      issueType: isMergeRequest ? 'Merge request' : (issueTypeNames[data.issue_type] || 'Issue'),
      assignees: (data.assignees || (data.assignee ? [data.assignee] : [])).map(a => a.username),
      reporter: (data.author && data.author.username) || '',
      created: data.created_at || '',
      updated: data.updated_at || '',
      resolutionDate: data.merged_at || data.closed_at || '',
      milestone: (data.milestone && data.milestone.title) || '',
      dueDate: data.due_date || '',
      project: id.project
    };
  }
  // Whichever credential pair is present picks Cloud (Basic, API v3) vs.
  // Server/Data Center (Bearer PAT, API v2) -- mirrors jira-proxy.js's own
  // authConfig() exactly.
  async fetchJiraData(key, connectorId) {
    connectorId = connectorId || '__builtin_jira';
    this.requireTauriBuiltin();
    const cfg = (this.state.connectedSources || []).find(c => c.id === connectorId);
    const rootUrl = ((cfg && cfg.rootUrl) || '').trim().replace(/\/$/, '');
    if (!rootUrl) throw Object.assign(new Error('no Jira base URL configured — see Settings'), { nonRetryable: true });
    const credential = await this.getConnectorCredential(connectorId);
    if (!credential) throw Object.assign(new Error('no Jira credential configured — see Settings'), { nonRetryable: true });
    const username = ((cfg && cfg.username) || '').trim();
    const authHeader = username ? 'Basic ' + btoa(username + ':' + credential) : 'Bearer ' + credential;
    const apiVersion = username ? '3' : '2';
    // Live-reported (Tom): the curated field list below never fetched a
    // genuine Jira CUSTOM field at all, extra or otherwise -- *all asks
    // for every field, and expand=names adds the internal-id -> real-
    // label map every custom field needs (it comes back keyed by an
    // opaque id like customfield_10001, not its label), in the same
    // response, no extra request.
    const fetchImpl = this.connectorFetchShim();
    const res = await fetchImpl(rootUrl + '/rest/api/' + apiVersion + '/issue/' + encodeURIComponent(key) + '?fields=*all&expand=names', {
      headers: { Authorization: authHeader, Accept: 'application/json' }
    });
    if (!res.ok) throw Object.assign(new Error('Jira returned ' + res.status), { status: res.status });
    const data = await res.json();
    const f = data.fields || {};
    const names = data.names || {};
    // Jira's own hard convention: every user-defined (custom) field is
    // named customfield_NNNNN; every system/built-in field (including
    // the curated ones above, and a long noisy tail *all also returns --
    // comment, attachment, worklog, watches, issuelinks, timetracking,
    // ...) uses a plain lowercase name. Filtering on that prefix is a
    // precise way to get exactly the org's own custom fields into extra
    // and nothing else -- excluding only the curated names above would
    // let all of that noise through too.
    const extra = {};
    for (const fieldId in f) {
      if (!fieldId.startsWith('customfield_')) continue;
      const unwrapped = jiraUnwrapFieldValue(f[fieldId]);
      if (unwrapped === '' || (Array.isArray(unwrapped) && !unwrapped.length)) continue; // unset -- don't clutter extra with noise
      extra[names[fieldId] || fieldId] = unwrapped;
    }
    return {
      title: f.summary || key,
      description: adfToText(f.description).trim(),
      labels: f.labels || [],
      browseUrl: rootUrl + '/browse/' + key,
      key,
      status: (f.status && f.status.name) || '',
      statusCategory: (f.status && f.status.statusCategory && f.status.statusCategory.key) || '',
      issueType: (f.issuetype && f.issuetype.name) || '',
      priority: (f.priority && f.priority.name) || '',
      assignee: (f.assignee && f.assignee.displayName) || '',
      // Jira Cloud's GDPR-era privacy rules mean emailAddress is only
      // actually present on the assignee/reporter object when this
      // token's account has permission to see it (commonly admin-only) --
      // an ordinary token legitimately gets no emailAddress at all, same
      // as any other field this issue doesn't have; '' either way, never
      // an error.
      assigneeEmail: (f.assignee && f.assignee.emailAddress) || '',
      reporter: (f.reporter && f.reporter.displayName) || '',
      reporterEmail: (f.reporter && f.reporter.emailAddress) || '',
      created: f.created || '',
      updated: f.updated || '',
      dueDate: f.duedate || '',
      resolution: (f.resolution && f.resolution.name) || '',
      resolutionDate: f.resolutiondate || '',
      components: (f.components || []).map(c => c.name),
      fixVersions: (f.fixVersions || []).map(v => v.name),
      project: (f.project && f.project.key) || '',
      extra
    };
  }
  // The older SOAP login() call -- no Connected App needed at all, just
  // username/password/security-token (the same thing tools like
  // simple-salesforce default to, and what Tom specifically asked for --
  // ported from salesforce-proxy.js's own soapFlowAuth). Returns a session
  // Id that works directly as a REST API Bearer token, plus a serverUrl
  // whose origin is the instance URL for subsequent calls. Cached
  // in-memory (per app session, not persisted) until a downstream 401
  // forces a re-authentication -- Salesforce's login call doesn't hand
  // back an expiry.
  async salesforceAuth(forceRefresh, connectorId) {
    connectorId = connectorId || '__builtin_salesforce';
    if (!this._sfAuthCacheByConnector) this._sfAuthCacheByConnector = {};
    if (this._sfAuthCacheByConnector[connectorId] && !forceRefresh) return this._sfAuthCacheByConnector[connectorId];
    const cfg = (this.state.connectedSources || []).find(c => c.id === connectorId);
    const loginUrl = ((cfg && cfg.rootUrl) || 'https://login.salesforce.com').trim().replace(/\/$/, '');
    const username = (cfg && cfg.username || '').trim();
    if (!username) throw Object.assign(new Error('no Salesforce username configured — see Settings'), { nonRetryable: true });
    const credential = await this.getConnectorCredential(connectorId);
    if (!credential) throw Object.assign(new Error('no Salesforce credential configured — see Settings'), { nonRetryable: true });
    const envelope = '<?xml version="1.0" encoding="utf-8"?>' +
      '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:urn="urn:partner.soap.sforce.com">' +
      '<soapenv:Body><urn:login><urn:username>' + escapeXml(username) + '</urn:username>' +
      '<urn:password>' + escapeXml(credential) + '</urn:password></urn:login></soapenv:Body></soapenv:Envelope>';
    const fetchImpl = this.connectorFetchShim();
    const res = await fetchImpl(loginUrl + '/services/Soap/u/59.0', {
      method: 'POST', headers: { 'Content-Type': 'text/xml; charset=UTF-8', SOAPAction: 'login' }, body: envelope
    });
    const text = await res.text();
    const sessionId = (text.match(/<sessionId>([\s\S]*?)<\/sessionId>/) || [])[1];
    const serverUrl = (text.match(/<serverUrl>([\s\S]*?)<\/serverUrl>/) || [])[1];
    if (!res.ok || !sessionId || !serverUrl) {
      const fault = (text.match(/<faultstring>([\s\S]*?)<\/faultstring>/) || [])[1];
      throw new Error('Salesforce login failed' + (fault ? ': ' + fault : ''));
    }
    this._sfAuthCacheByConnector[connectorId] = { accessToken: sessionId, instanceUrl: new URL(serverUrl).origin };
    return this._sfAuthCacheByConnector[connectorId];
  }
  // Compact-layout fields only (the record's admin-configured Compact
  // Layout, same as a record's default card view) -- the real bridge also
  // offers an auto-describe mode that fetches EVERY field on the object
  // (two extra, cacheable describe calls), deliberately not ported here to
  // keep this first in-process version simple; Compact-only is also
  // exactly what the real bridge itself falls back to when its own
  // describe calls fail, so it's a real, intentional mode, not a half
  // implementation.
  async fetchSalesforceData(id, connectorId) {
    this.requireTauriBuiltin();
    let auth = await this.salesforceAuth(false, connectorId);
    const fetchImpl = this.connectorFetchShim();
    const fetchRecord = (a) => fetchImpl(
      a.instanceUrl + '/services/data/v59.0/ui-api/records/' + encodeURIComponent(id) + '?layoutTypes=Compact&modes=View',
      { headers: { Authorization: 'Bearer ' + a.accessToken, Accept: 'application/json' } }
    );
    let res = await fetchRecord(auth);
    if (res.status === 401) { auth = await this.salesforceAuth(true, connectorId); res = await fetchRecord(auth); }
    if (!res.ok) throw Object.assign(new Error('Salesforce returned ' + res.status), { status: res.status });
    const body = await res.json();
    const rawFields = body.fields || {};
    const flat = {};
    for (const k in rawFields) {
      const f = rawFields[k];
      flat[k] = (f && typeof f === 'object') ? (f.displayValue != null ? f.displayValue : (f.value != null ? f.value : '')) : (f || '');
    }
    const objectType = body.apiName || '';
    return {
      id, objectType,
      name: flat.Name || flat.Subject || flat.CaseNumber || id,
      status: flat.Status || flat.StageName || '',
      owner: flat.Owner || '',
      url: auth.instanceUrl + '/lightning/r/' + (objectType || 'Record') + '/' + id + '/view',
      lastModified: body.lastModifiedDate || '',
      fields: flat
    };
  }
  // Replaces sameLink/sameJiraLink/sameSalesforceLink/sameConnectorLink
  // -- one comparison for every system now that they all persist the
  // same {title, href} value shape (format v2 -- fetchedVia/matchedId
  // are never persisted any more, see docs/FORMAT_V2.md; a linked
  // field's own connector is re-resolved live from href via
  // resolveRefSystem instead). href isn't always directly comparable
  // pre-fetch (jira/salesforce/a custom connector only learn their real
  // href FROM the fetch -- see connectorMatches' own comment), so this
  // compares matchedId instead, re-deriving BOTH sides' matchedId from
  // href via matchedIdFromHref -- there is no more "already carries its
  // own bare matchedId" shortcut to take, since nothing persists it any
  // more, on a failed fetch included (see applyLinkToField's own catch
  // block, which no longer writes anything to signed history on error).
  sameRef(ref, fetchedVia, matchedId) {
    if (!ref || !ref.href) return false;
    const resolved = resolveRefSystem(ref.href, { connectedSources: this.connectedSourcesForDispatch() });
    if (!resolved || !resolved.connector || resolved.connector.id !== fetchedVia) return false;
    const existingMatchedId = this.matchedIdFromHref(fetchedVia, ref.href);
    return JSON.stringify(existingMatchedId) === JSON.stringify(matchedId);
  }
  // Given a normalized ref's fetchedVia + href, re-derives the
  // "matchedId" a fresh paste/refresh would use to re-fetch this same
  // link -- the inverse of each builtin's own shape-recognition regex
  // (parseGithubUrl/parseJiraKey/parseSalesforceId, reused directly --
  // deliberately UNGATED, since re-deriving an EXISTING ref's own
  // identity must work regardless of current Tauri/configuration
  // state, unlike the public gated matchers used for NEW paste-
  // dispatch). For a custom connector, re-runs ITS OWN current
  // patterns against href (patterns can change after the fact; the
  // connector itself, not a stale capture, is the source of truth) --
  // falls back to the raw href itself if no pattern currently
  // matches, same honesty discipline the Test button already has
  // (never silently drop the only identifying string on hand).
  // Resolves the connector behind a persisted fetchedVia for fetch/
  // refresh dispatch -- a real connectedSources entry when one exists,
  // or (for the 3 grandfathered ids specifically) a synthetic stand-in
  // carrying the right kind/name even when NO row has ever been seeded
  // for it. GitHub/Jira/Salesforce dispatch has always tolerated this
  // (fetchGithubData/fetchJiraData/salesforceAuth already degrade
  // gracefully from a missing/blank cfg on their own, and a project
  // with nothing configured never had a connectedSources row for them
  // even before migrateBuiltinConnectors stopped auto-seeding) -- this
  // is that same tolerance, centralized, so every fetchedVia-based
  // lookup (matchedIdFromHref, stageFieldRefresh, refreshField,
  // applyLinkToField) sees one real-or-synthetic connector object
  // instead of re-deriving kind from the id string itself.
  resolveFetchConnector(fetchedVia) {
    const c = (this.state.connectedSources || []).find(x => x.id === fetchedVia);
    if (c) return c;
    if (fetchedVia === '__builtin_github' || fetchedVia === '__builtin_jira' || fetchedVia === '__builtin_salesforce') {
      const kind = fetchedVia.slice('__builtin_'.length);
      const spec = BUILTIN_INTEGRATIONS[kind];
      // Carries the exact same default rootUrl migrateBuiltinConnectors
      // used to seed unconditionally pre-redesign -- real for GitHub
      // ('https://api.github.com', needing no further setup to be
      // reachable), empty for Jira/Salesforce (which genuinely need a
      // user-entered root URL + credential before builtinKindConfigured
      // calls them configured).
      return { id: fetchedVia, key: kind, kind, name: spec.name, builtin: true, rootUrl: spec.rootUrlDefault || '', username: '', credentialConfigured: false };
    }
    return null;
  }
  matchedIdFromHref(fetchedVia, href) {
    if (!href) return null;
    const c = this.resolveFetchConnector(fetchedVia);
    // A builtin kind is recognized structurally from the href's own shape
    // (parseGithubUrl/parseJiraKey/parseSalesforceId), independent of
    // whether any connector row currently backs it -- falling through to
    // resolveRefSystem's kind here (not just bailing when `c` is null)
    // is what lets resolveRefreshDispatch's self-healing re-match still
    // work when the ORIGINAL system is completely unconfigured (no
    // connectedSources row at all), not just disabled-but-present.
    // Confirmed regression: migrateBuiltinConnectors stopped auto-seeding
    // empty shells, making "zero rows" the common case, not an edge case.
    const kind = c ? c.kind : (resolveRefSystem(href, { connectedSources: this.connectedSourcesForDispatch() }) || {}).kind;
    if (kind === 'github') return this.parseGithubUrl(href);
    if (kind === 'gitlab') return parseGitlabUrl(href);
    if (kind === 'jira') return this.parseJiraKey(href);
    if (kind === 'salesforce') return this.parseSalesforceId(href);
    if (!c) return null;
    for (const p of c.patterns || []) {
      let re;
      try { re = new RegExp('^(?:' + p.regex + ')$'); } catch (e) { continue; }
      const m = re.exec(href);
      if (m) return m[1] || m[0];
    }
    return href; // no pattern currently matches -- fall back to the raw href
  }
  // Recovers a github-kind connector's own alias prefix (the whole
  // string its aliasPattern matched at paste time, e.g.
  // "TICKET-2026-1752") from a previously-composed "<alias>:
  // <title>" field value -- the href itself deliberately carries no
  // trace of it (see connectorMatches' aliasPattern branch), so this is
  // the only way it survives a refresh. Re-validated against the
  // connector's CURRENT aliasPattern every time, not trusted as a bare
  // string split -- same "the connector, not a stale capture, is the
  // source of truth" principle matchedIdFromHref's own pattern re-run
  // above already follows (a title that merely happens to contain
  // ": " for an unrelated reason, or an aliasPattern edited/removed
  // since, must not be mistaken for one).
  githubAkaPrefixFromTitle(connector, title) {
    if (!connector || !connector.aliasPattern || !title || typeof title !== 'string') return null;
    const idx = title.indexOf(': ');
    if (idx < 0) return null;
    const prefix = title.slice(0, idx);
    let re;
    try { re = new RegExp('^(?:' + connector.aliasPattern + ')$'); } catch (e) { return null; }
    return re.test(prefix) ? prefix : null;
  }
  // Is this connector object currently usable for a background fetch
  // (refresh), as opposed to merely existing? Deactivated (enabled ===
  // false) always fails this, same as "weren't there at all" everywhere
  // else; a kind-tagged entry additionally needs builtinKindReachable
  // (Tauri-gated for jira/salesforce, configured); an untagged (macro)
  // entry needs the real Tauri connector runtime, same as it always has.
  isConnectorReachableForRefresh(connector) {
    if (!connector || connector.enabled === false) return false;
    if (connector.kind) return builtinKindReachable(connector, { tauriConnectorRuntime: this.isTauriConnectorRuntime() });
    return this.isTauriConnectorRuntime();
  }
  // Resolves what to ACTUALLY fetch when refreshing an existing ref --
  // the originally-matched connector when it's still usable, or (when
  // it's not: unconfigured, deactivated, or deleted outright) whatever
  // currently matches the same bare identifier instead, in ANY
  // direction and between ANY two connectors (builtin<->custom,
  // builtin<->builtin, custom<->custom) -- e.g. a ref that matched a
  // custom connector which has since been deactivated in favor of a
  // newly-configured/re-enabled builtin Jira follows that migration on
  // refresh, not just the other way around. fieldRefs are historical/
  // immutable, so a ref's own fetchedVia never updates itself just
  // because the matching system changed -- this is what makes that
  // self-healing happen anyway, on the next refresh. Self-healing: once
  // applyLinkToField/stageFieldRefresh actually writes a fresh
  // fetchedVia-tagged ref, every refresh after this first one takes the
  // ordinary branch with no re-matching needed. Only re-matches when
  // matchedId is a plain string -- github's own {owner,repo,num} object
  // was never a candidate for migrating to a DIFFERENT system's shape.
  // Ambiguous (2+) matches just take the first -- refresh (single-row
  // or staged) has no picker UI to disambiguate through.
  // Format v2: fetchedVia is never persisted on a ref any more (see
  // docs/FORMAT_V2.md) -- "the originally-matched connector" is now
  // resolved LIVE via resolveRefSystem against the ref's own href, every
  // time. This is the same self-healing mechanism the comment above
  // already describes, just with the live lookup standing in for what
  // used to be a stored pointer. connectedSourcesForDispatch(), not a
  // bare this.state.connectedSources -- same zero-config GitHub
  // tolerance (connectorMatches' paste-time dispatch, liveRuleCtx's
  // write-side gate) every other dispatch-facing lookup in this file
  // already goes through; a bare find() here silently broke GitHub
  // refresh for any project with no connectedSources row configured at
  // all (confirmed live regression: stageFieldRefresh always failed
  // with "connector no longer exists" for a zero-config GitHub link).
  liveFetchedViaForRef(n) {
    if (!n || !n.href) return null;
    const resolved = resolveRefSystem(n.href, { connectedSources: this.connectedSourcesForDispatch() });
    return resolved && resolved.connector ? resolved.connector.id : null;
  }
  resolveRefreshDispatch(n) {
    const fetchedVia = this.liveFetchedViaForRef(n);
    const matchedId = this.matchedIdFromHref(fetchedVia, n.href);
    const original = this.resolveFetchConnector(fetchedVia);
    if (this.isConnectorReachableForRefresh(original)) return { connector: original, matchedId };
    if (typeof matchedId !== 'string') return { connector: null, matchedId };
    const migrated = this.connectorMatches(matchedId)[0];
    return migrated ? { connector: migrated.connector, matchedId: migrated.matchedId } : { connector: null, matchedId };
  }
  // Best-known matchedId for DISPLAY purposes only (buildTextCell's
  // refLabel, editValueForRef's edit-affordance value) -- NOT used for
  // sameRef/retry comparison, which has its own narrower matchedId-via-
  // href-only derivation (matchedIdFromHref alone). A legacy jira/
  // salesforce ref that was NEVER successfully resolved (no browseUrl/
  // url yet) has no href for matchedIdFromHref to re-parse, but its own
  // bare key/id IS sitting right there on the raw ref, unused --
  // confirmed regression, caught by external-auth.spec.js's own "legacy
  // seed Jira reference (never live-fetched) still renders as a plain
  // unlinked chip" coverage, which needs the bare key shown even with
  // no href at all.
  resolveMatchedIdForDisplay(ref, n) {
    if (!n) return null;
    const viaHref = this.matchedIdFromHref(this.liveFetchedViaForRef(n), n.href);
    if (viaHref != null) return viaHref;
    return ref.key || ref.id || null;
  }
  // Shared fetch core for applyLinkToField (single-row write) and
  // stageFieldRefresh (staged/bulk, pure compute) below -- given a
  // resolved fetchedVia + matchedId (+ the live connector object
  // itself for a custom connector -- callers resolve it by id first
  // so they can report "no longer exists" distinctly before even
  // attempting a fetch), returns the live fetch result plus the href
  // to persist. github/jira/salesforce are withRetry-wrapped (the
  // retryable-error handling both call sites already needed); a
  // custom connector's own macro is NOT (an arbitrary macro can't be
  // assumed idempotent -- runConnectorMacro's own 15s timeout is the
  // only guard, same as always). fetchCache, when given, dedupes a
  // repeat fetch of the exact same identity within one bulk-refresh
  // job.
  // The `system` argument applyLiveLinkedRules wants for a connector: the
  // kind for the three original built-ins (their fixed source.<kind>
  // slot), the connector's own key for a macro connector, and an object
  // for GitLab -- see applyLiveLinkedRules' own gitlab comment for why a
  // bare 'gitlab' string would be ambiguous.
  liveRuleKeyFor(connector) {
    const kind = connector && connector.kind;
    if (kind === 'gitlab') return { kind: 'gitlab', key: connector.key };
    return kind || (connector && connector.key);
  }
  async fetchLinkData(fetchedVia, matchedId, connector, { onRetry, fetchCache } = {}) {
    const cacheKey = fetchedVia + ':' + JSON.stringify(matchedId);
    if (fetchCache && fetchCache.has(cacheKey)) return fetchCache.get(cacheKey);
    let data, href;
    const kind = connector && connector.kind;
    if (kind === 'github') {
      connector = await this.ensureGithubRepoConfirmed(connector, matchedId);
      data = await this.withRetry(() => this.fetchGithubData(matchedId.owner, matchedId.repo, matchedId.num, true, connector.id), { onRetry });
      href = 'https://github.com/' + matchedId.owner + '/' + matchedId.repo + '/issues/' + matchedId.num;
    } else if (kind === 'gitlab') {
      data = await this.withRetry(() => this.fetchGitlabData(matchedId, connector.id), { onRetry });
      href = gitlabWebUrl(matchedId);
    } else if (kind === 'jira') {
      data = await this.withRetry(() => this.fetchJiraData(matchedId, connector.id), { onRetry });
      href = data.browseUrl || null;
    } else if (kind === 'salesforce') {
      data = await this.withRetry(() => this.fetchSalesforceData(matchedId, connector.id), { onRetry });
      href = data.url || null;
    } else {
      const credential = await this.getConnectorCredential(connector.id);
      data = await this.runConnectorMacro(connector.macro, matchedId, credential);
      href = data.url || null;
    }
    const result = { data, href };
    if (fetchCache) fetchCache.set(cacheKey, result);
    return result;
  }
  // Tracker #198: pure fetch+compute for ONE linked field against a
  // plain SNAPSHOT issue (never this.state directly) -- returns what
  // WOULD be written, writes nothing itself. Mirrors
  // applyLinkToField/applyWigwagLinkToField's own success-path
  // value/no-op logic exactly. Used by the staged refresh job path
  // (2+ rows); the 1-row direct-apply path still uses applyLinkToField.
  // Fetches and applies live data for ONE linked field against the
  // accumulating issue a row-level refresh is building up (never live
  // this.state) -- returns the updated issue plus (for a field that
  // isn't itself bound) the prose entry for ITS OWN link having
  // changed. A BOUND field that also carries its own real (row-based
  // "copy field") ref still gets fetched and cascaded here -- that's
  // the only way anything bound to IT in turn ever sees live source
  // data -- but never produces its own entry; its change is reported
  // exactly once, by the row-level diff run after every hop settles.
  // fetchCache dedupes a repeat fetch of the same underlying resource
  // within one row (a bound field's copied ref is often identical to
  // its source's), so a multi-hop chain doesn't multiply real network
  // calls/rate-limit exposure per hop.
  async stageFieldRefresh(issue, colId, ref, fieldDefsForRules, onRetry, fetchCache) {
    const fieldLabel = (fieldDefsForRules[colId] && fieldDefsForRules[colId].label) || colId;
    const isBound = !!(fieldDefsForRules[colId] && fieldDefsForRules[colId].linkedSourceId);
    if (ref.system === 'wigwag') {
      const resolved = this.resolveWigwagRef(ref);
      const fieldRef = { system: 'wigwag', projectId: this.resolveWigwagProjectId(ref), issueId: ref.issueId || null, from: ref.from || null, path: ref.path || null, ref: ref.ref || null };
      const beforeFieldRef = issue.fieldRefs && issue.fieldRefs[colId];
      const beforeValue = issue.values[colId];
      const unchanged = !!beforeFieldRef && JSON.stringify(beforeFieldRef) === JSON.stringify(fieldRef) && beforeValue === resolved.label;
      const rootEntry = (!isBound && !unchanged) ? { field: colId, text: 'Linked ' + fieldLabel + ' to a wigwag project', value: resolved.label, fieldRef } : null;
      const patchedIssue = { ...issue, values: { ...issue.values, [colId]: resolved.label }, fieldRefs: { ...issue.fieldRefs, [colId]: fieldRef } };
      const afterIssue = settleLinkedRules(patchedIssue, fieldDefsForRules, this.liveRuleCtx(issue.id));
      return { failed: false, afterIssue, rootEntry };
    }
    const n = normalizeRef(ref);
    if (!n || !n.href) return { failed: true, errorText: 'Could not refresh: link no longer resolvable' };
    const dispatch = this.resolveRefreshDispatch(n);
    if (!dispatch.connector) return { failed: true, errorText: 'Could not refresh: connector no longer exists' };
    const connector = dispatch.connector;
    const matchedId = dispatch.matchedId;
    const fetchedVia = connector.id;
    const kind = connector.kind;
    const isBuiltin = !!kind;
    const systemLabel = connector.name;
    let fetched;
    try {
      fetched = await this.fetchLinkData(fetchedVia, matchedId, connector, { onRetry, fetchCache });
    } catch (err) {
      // tracker 1e557816, Commit 4: a 401 means the credential itself
      // is rejected -- retrying (withRetry already excludes 401 from
      // its own retryable set, see its own comment) or waiting it out
      // can never help, unlike a genuine transient failure. Named
      // distinctly so the user knows to go fix the credential, not
      // just "try refreshing again".
      if (kind === 'github' && err.status === 401) {
        return { failed: true, errorText: 'GitHub rejected this token for ' + systemLabel + ' -- it may have expired or been revoked. Regenerate it at ' + GITHUB_TOKEN_LIST_URL };
      }
      return { failed: true, errorText: 'Could not fetch from ' + systemLabel + ' (' + err.message + ')' };
    }
    const { data, href } = fetched;
    // Format v2: a ref never persists fetchedVia/matchedId any more --
    // which connector/identity it resolves to is re-derived live from
    // href alone every time (resolveRefSystem: the builtins' own
    // canonical-URL parsers for github/jira/salesforce, host-matching
    // against rootUrl for a custom connector -- see docs/FORMAT_V2.md's
    // "Resolved since the first draft"). So the only thing worth
    // persisting here is href itself.
    const fieldRef = { href };
    // A refresh's matchedId is always re-derived purely from href
    // (matchedIdFromHref/resolveRefreshDispatch), which never carries
    // akaText -- so a connector's own alias prefix (see connectorMatches'
    // aliasPattern branch) can only survive a refresh by being recovered
    // from the field's OWN current value, not from matchedId. This is
    // the staged/bulk refresh twin of applyLinkToField's identical logic.
    const akaPrefix = kind === 'github' ? this.githubAkaPrefixFromTitle(connector, issue.values[colId]) : null;
    const value = kind === 'salesforce' ? data.name : (akaPrefix ? akaPrefix + ': ' + data.title : data.title);
    const beforeValue = issue.values[colId];
    const beforeFieldRef = issue.fieldRefs && issue.fieldRefs[colId];
    // Compares against the NORMALIZED before-ref, not the raw one -- a
    // legacy-shaped ref migrating to the new {href}-only shape with the
    // exact same identity/value is purely a representation change, not
    // real news from the source system, so it must not surface as a
    // spurious "refreshed" entry (confirmed: this was a real regression
    // caught by row-selection.spec.js's own no-op-refresh coverage --
    // every pre-existing legacy-shaped link would otherwise show as
    // "changed" on its first touch after this redesign). When unchanged,
    // no entry is appended at all (append-only history is the only thing
    // that actually persists state), so a legacy ref that never changes
    // simply keeps its legacy shape on disk forever, read correctly via
    // normalizeRef every time -- it only actually migrates to the new
    // shape the next time a REAL value/href change gives it something
    // worth writing anyway.
    const unchanged = value === beforeValue && JSON.stringify(fieldRef) === JSON.stringify(normalizeRef(beforeFieldRef));
    const rootEntry = (!isBound && !unchanged) ? { field: colId, text: fieldLabel + ' refreshed from ' + systemLabel, value, fieldRef } : null;
    const patchedIssue = { ...issue, values: { ...issue.values, [colId]: value }, fieldRefs: { ...issue.fieldRefs, [colId]: fieldRef } };
    const liveKey = this.liveRuleKeyFor(connector);
    const confirmedBoundColIds = [];
    const afterIssue = settleLinkedRules(applyLiveLinkedRules(patchedIssue, fieldDefsForRules, colId, liveKey, data, this.liveRuleCtx(issue.id), confirmedBoundColIds), fieldDefsForRules, this.liveRuleCtx(issue.id));
    // Live-reported bug: a bound field this refresh reconfirms but whose
    // value doesn't actually change gets no new history entry at all (see
    // applyLiveLinkedRules' own comment) -- nothing for the later merge-
    // confirm step to notice as "changed" and record. Safe to update this
    // device's own local derived-entry bookkeeping for it RIGHT NOW,
    // before the user has even confirmed the merge gate: this field's
    // value and entry aren't changing either way, so its bind-state
    // glyph isn't contingent on what the user decides for the rest of
    // the staged job. A field that DID change still only gets recorded
    // once the merge actually lands (applyComputedMerge), since its new
    // entry doesn't exist for real until then.
    const afterIds = latestEntryIdsByField(afterIssue);
    confirmedBoundColIds.forEach(f => {
      if (afterIssue.values[f] === issue.values[f]) this.recordLocalDerivedEntryId(issue.id, f, afterIds[f]);
    });
    return { failed: false, afterIssue, rootEntry };
  }
  // Stages every linked field on ONE issue (snapshot, never live state).
  // Row-level failure semantics: if ANY linked field on this row could
  // not be fetched after retries, the WHOLE row is excluded from the
  // merge -- a consistent, all-or-nothing-per-row outcome ("this issue
  // could not be fully refreshed, try again") rather than a partially-
  // refreshed issue with some fields silently stale. Threads ONE
  // accumulating issue through every linked field in fieldDefs order
  // (matching refreshRow's own single-row equivalent) so a field bound
  // to an earlier one in this same pass sees its just-propagated
  // fieldRef/value -- the only way a multi-hop chain's second+ hop ever
  // gets live source data during a staged refresh.
  async stageRefreshRow(issue, fieldDefsForRules, onRetry) {
    const beforeIds = latestEntryIdsByField(issue);
    const initialValues = issue.values;
    let afterIssue = issue;
    const rootEntries = [];
    const fetchCache = new Map();
    for (const colId in fieldDefsForRules) {
      const ref = afterIssue.fieldRefs && afterIssue.fieldRefs[colId];
      if (!ref) continue;
      const result = await this.stageFieldRefresh(afterIssue, colId, ref, fieldDefsForRules, onRetry, fetchCache);
      if (result.failed) return { id: issue.id, failed: true, errorText: result.errorText };
      afterIssue = result.afterIssue;
      if (result.rootEntry) rootEntries.push(result.rootEntry);
    }
    const entries = rootEntries.slice();
    for (const e of computeDerivedChangeEntries(afterIssue, initialValues, fieldDefsForRules)) entries.push({ field: e.colId, text: e.text, value: e.value, fieldRef: e.fieldRef || null, origin: 'derived' });
    const withIds = entries.map(entry => ({ ...entry, preMergeLocalEntryId: beforeIds[entry.field] || null }));
    return withIds.length ? { id: issue.id, failed: false, entries: withIds } : null;
  }
  // nothing changed at all (including the applyWigwagLinkToField no-op
  // case now that it diffs too).
  async refreshField(issueId, colId) {
    const iss = this.findIssue(issueId);
    const ref = iss && iss.fieldRefs && iss.fieldRefs[colId];
    if (!ref) return null;
    const beforeIds = latestEntryIdsByField(iss);
    if (ref.system === 'wigwag') {
      this.applyWigwagLinkToField(issueId, colId, { projectId: ref.projectId, issueId: ref.issueId, from: ref.from, path: ref.path, ref: ref.ref });
    } else {
      const n = normalizeRef(ref);
      if (n && n.href) {
        // resolveRefreshDispatch handles the self-healing migration in
        // either direction (builtin<->custom, builtin<->builtin,
        // custom<->custom) when the originally-matched connector is no
        // longer reachable -- see its own comment.
        const dispatch = this.resolveRefreshDispatch(n);
        if (dispatch.connector) await this.applyLinkToField(issueId, colId, { fetchedVia: dispatch.connector.id, matchedId: dispatch.matchedId });
      }
    }
    const afterIssue = this.findIssue(issueId);
    if (!afterIssue) return null;
    const afterIds = latestEntryIdsByField(afterIssue);
    const changed = [];
    for (const f in afterIds) {
      if (afterIds[f] !== beforeIds[f]) changed.push({ field: f, preMergeLocalEntryId: beforeIds[f] || null, resultEntryId: afterIds[f] });
    }
    return changed.length ? changed : null;
  }
  // One field at a time, not all at once -- see the comment above
  // applyGithubLinkToField's return change for why. Collects every
  // changed field (explicit + derived) across the whole row into one
  // revertible bundle entry, or null if nothing on this row changed.
  async refreshRow(issueId) {
    const fields = [];
    for (const colId of Object.keys(this.state.fieldDefs)) {
      const changed = await this.refreshField(issueId, colId);
      if (changed) fields.push(...changed);
    }
    return fields.length ? { id: issueId, fields } : null;
  }
  async refreshAll() {
    const colIds = Object.keys(this.state.fieldDefs);
    for (const iss of this.state.issues) {
      for (const colId of colIds) {
        await this.refreshField(iss.id, colId);
      }
    }
  }
  // Replaces applyGithubLinkToField/applyJiraLinkToField/
  // applySalesforceLinkToField/applyConnectorLinkToField -- one
  // shared write path for every system, now that paste-dispatch
  // (connectorMatches) and refresh-dispatch both produce the
  // same {fetchedVia, matchedId} shape. Resolves the live connector
  // itself from fetchedVia (rather than trusting a caller-passed one)
  // so every caller -- a builtin shape-match that has never carried a
  // connector, or a custom-connector match that already has one --
  // converges on the exact same lookup. Writes fieldRef: {href, fetchedVia}.
  applyLinkToField(issueId, colId, { fetchedVia, matchedId }) {
    const connector = this.resolveFetchConnector(fetchedVia);
    if (!connector) return; // deleted/missing connector -- same silent no-op a vanished custom connector always had
    const kind = connector.kind;
    const isBuiltin = !!kind;
    if (!isBuiltin && !this.isTauriConnectorRuntime()) return; // same silent no-op applyConnectorLinkToField always had outside Tauri
    const systemLabel = connector.name;
    const fieldLabel = (this.state.fieldDefs[colId] && this.state.fieldDefs[colId].label) || colId;
    const iss0 = this.findIssue(issueId);
    const beforeTitle = iss0 ? iss0.values[colId] : undefined;
    this.setState({
      activeCell: null, editDraft: '', connectorPickerOpen: null,
      issues: this.state.issues.map(i => i.id === issueId ? { ...i, fieldLoading: { ...(i.fieldLoading || {}), [colId]: true } } : i)
    });
    // Format v2: the "Linked X to Y" narrative-only entry (no field/
    // value of its own -- just announcing the attempt was starting) is
    // gone; the real, value-bearing "fetched from"/"refreshed from"
    // entry below is the only one this writes now.
    if (!isBuiltin) console.time('[diag] connector-link-total ' + matchedId);
    return this.fetchLinkData(fetchedVia, matchedId, connector).then(({ data, href }) => {
      const issNow = this.findIssue(issueId);
      const isRefresh = issNow && this.sameRef(issNow.fieldRefs && issNow.fieldRefs[colId], fetchedVia, matchedId);
      const beforeValues = (issNow && issNow.values) || {};
      // Tracker #112 (b564316d) / format v2: the persisted fieldRef is
      // display-only -- just {href} now (see docs/FORMAT_V2.md: no more
      // fetchedVia/matchedId persisted for ANY system, github/jira/
      // salesforce included -- a custom connector's own identity is
      // re-resolved live from href via resolveRefSystem's rootUrl host-
      // match, not from a stored pointer). The live `data`'s own full
      // picked set is used ONLY in-memory, right below, to recompute any
      // bound field while real data is in hand -- it never reaches
      // appendSignedHistory/disk.
      const fieldRef = { href };
      // matchedId.akaText only exists on the very first fresh alias
      // paste (connectorMatches' own match result, passed straight
      // through) -- every later refresh recomputes matchedId purely
      // from href (matchedIdFromHref), which never carries it, so the
      // alias prefix has to be recovered from the field's own current
      // (pre-refresh) value instead. See githubAkaPrefixFromTitle.
      const akaPrefix = kind === 'github' ? ((matchedId && matchedId.akaText) || this.githubAkaPrefixFromTitle(connector, beforeTitle)) : null;
      const value = kind === 'salesforce' ? data.name : (akaPrefix ? akaPrefix + ': ' + data.title : data.title);
      const beforeFieldRef = issNow && issNow.fieldRefs && issNow.fieldRefs[colId];
      if (!isRefresh) this.appendSignedHistory(issueId, { text: fieldLabel + ' fetched from ' + systemLabel, field: colId, value, fieldRef });
      // Deliberately RAW beforeFieldRef here (unlike stageFieldRefresh's
      // own equivalent comparison below applyLinkToField in this file --
      // see its comment) -- this is the single-row immediate-refresh
      // path, which writes straight to signed history/Merge History, not
      // a staged job's pre-confirm gate. Merge History bundles the root
      // field's entry together with whatever it derives (tracker #196),
      // so a legacy ref's first post-redesign touch must still produce a
      // real entry here -- confirmed by merge-provenance.spec.js's own
      // "refresh... records a revertible bundle... covering the derived
      // field" coverage, which needs BOTH fields' entries even when the
      // root field's visible value didn't change. The pre-confirm GATE
      // (stageFieldRefresh, used by the 2+-row staged job) is the one
      // place that must stay quiet about a pure shape migration -- it has
      // its own, separate, normalized comparison for exactly that reason.
      else if (value !== beforeTitle || JSON.stringify(fieldRef) !== JSON.stringify(beforeFieldRef)) this.appendSignedHistory(issueId, { text: fieldLabel + ' refreshed from ' + systemLabel, field: colId, value, fieldRef });
      const liveKey = this.liveRuleKeyFor(connector);
      // fieldRefs[colId] is patched to the clean fieldRef here IN-MEMORY,
      // not just via appendSignedHistory's own rehydration -- when
      // nothing really changed (unchanged, above) no entry gets written
      // at all, so this is the only place a legacy ref's stale embedded
      // rich data (e.g. old labels) actually gets cleared before
      // settleLinkedRules's own applyLinkedRules pass runs immediately
      // below. Without this, settleLinkedRules would still see the OLD
      // legacy ref, sourceRefHasFullData would call it "has full data"
      // (the embedded, now-stale labels), and re-derive every field
      // bound to colId from that STALE snapshot -- clobbering the
      // correct value applyLiveLinkedRules just computed from the
      // genuinely fresh `data` a moment ago (confirmed regression,
      // caught by row-selection.spec.js's own "recomputes from fresh
      // live data even when ... unchanged" coverage).
      const confirmedBoundColIds = [];
      this.setState(s => ({
        issues: s.issues.map(iss => {
          if (iss.id !== issueId) return iss;
          const patched = { ...iss, fieldLoading: { ...(iss.fieldLoading || {}), [colId]: false }, fieldRefs: { ...iss.fieldRefs, [colId]: fieldRef } };
          const defs = effectiveFieldDefs(s.fieldDefs, s.localFieldBindings);
          return settleLinkedRules(applyLiveLinkedRules(patched, defs, colId, liveKey, data, this.liveRuleCtx(issueId), confirmedBoundColIds), defs, this.liveRuleCtx(issueId));
        })
      }));
      this.logDerivedChanges(issueId, beforeValues, colId);
      // Live-reported bug: a bound field this refresh reconfirms but whose
      // value doesn't actually change gets no new history entry at all
      // (see applyLiveLinkedRules' own comment) -- logDerivedChanges just
      // above only ever records THIS device's own local derived-entry
      // bookkeeping for a field whose value genuinely changed. Update it
      // directly for a reconfirmed-but-unchanged field too, against its
      // own existing entry, so fieldLocalBindState/liveBindState (the
      // bound vs. overridden glyph) sees the reconfirmation even though
      // nothing new was written.
      const afterIssueForBookkeeping = this.findIssue(issueId);
      if (afterIssueForBookkeeping) {
        const afterIds = latestEntryIdsByField(afterIssueForBookkeeping);
        confirmedBoundColIds.forEach(f => {
          if (afterIssueForBookkeeping.values[f] === beforeValues[f]) this.recordLocalDerivedEntryId(issueId, f, afterIds[f]);
        });
      }
      if (!isBuiltin) console.timeEnd('[diag] connector-link-total ' + matchedId);
    }).catch(err => {
      if (!isBuiltin) console.timeEnd('[diag] connector-link-total ' + matchedId);
      // Format v2 (docs/FORMAT_V2.md, "what got removed and why"): a
      // fetch error is transient/operational, not a fact about the
      // issue worth preserving forever -- it no longer gets a signed
      // history entry at all (there's also nothing in the UI that ever
      // read one back; this was a disk-only audit trail). A retry after
      // a failure is simply treated as a fresh link attempt -- sameRef
      // correctly reads it as "not a refresh" either way, since nothing
      // was ever persisted for the failed attempt.
      // connector.id/kind (not just its display name, systemLabel --
      // easy to confuse when 2+ instances share the same name, e.g.
      // two connectors both just called "GitHub") plus matchedId (the
      // actual owner/repo/num a github-kind connector was dispatched
      // against) is what's actually needed to tell "which connector,
      // against what" apart in the console -- err.message now also
      // carries GitHub's own real error body (see fetchGithubData),
      // not just a bare status code.
      console.error('[wigwag] link fetch failed: ' + systemLabel + ' (id=' + connector.id + (kind ? ', kind=' + kind : '') + ') for ' + JSON.stringify(matchedId) + ' -- ' + err.message);
      // A FIRST attempt's typed text (matchedId) must stay visible as a
      // plain, unlinked placeholder rather than leaving the field looking
      // totally unset -- distinct from the error-logging concern above
      // (retired per format v2), this is a value-only fallback entry, no
      // fieldRef, no narrative text. A REFRESH failure writes nothing at
      // all, so an already-resolved title/fieldRef is never clobbered.
      // matchedId is a plain string for jira/salesforce/a custom
      // connector's own capture group, but github's is always the
      // {owner, repo, num[, akaText]} object fetchGithubData needs --
      // writing that object straight through as `value` isn't just the
      // wrong display, it's exactly the kind of non-string value
      // deriveIssueValues/refInfo already had to be hardened against
      // elsewhere (confirmed live: a failed first attempt silently went
      // blank instead of showing a fallback at all). akaText (an alias
      // paste) is the most faithful fallback -- the user's own typed
      // text; otherwise the same owner/repo#num shape refLabel already
      // shows for a resolved github ref elsewhere.
      const matchedIdDisplay = (matchedId && typeof matchedId === 'object')
        ? (matchedId.akaText || (matchedId.owner ? matchedId.owner + '/' + matchedId.repo + '#' + matchedId.num : JSON.stringify(matchedId)))
        : matchedId;
      const issNow = this.findIssue(issueId);
      const isRefresh = issNow && this.sameRef(issNow.fieldRefs && issNow.fieldRefs[colId], fetchedVia, matchedId);
      if (!isRefresh) this.appendSignedHistory(issueId, { field: colId, value: matchedIdDisplay });
      this.setState(s => ({
        issues: s.issues.map(iss => iss.id === issueId ? { ...iss, fieldLoading: { ...(iss.fieldLoading || {}), [colId]: false } } : iss)
      }));
    });
  }
  // source.github / source.jira are null unless the bound field is linked
  // to that specific system -- isLinked reflects whether the bound field
  // has ANY real link right now; source.github/source.jira on top of that
  // tell a rule WHICH one, so system-agnostic rule text can branch with a
  // plain truthy check (source.github ? ... : source.jira ? ... : ...) or
  // optional chaining (source.jira?.status). fieldRefs[linkedSourceId]
  // carries either kind, tagged by .system ('github' by default for old
  // data with no tag, since that's all that ever existed before Jira
  // linking).
  pickSourcePreview(linkedSourceId) {
    const empty = { text: '', isLinked: false, github: null, jira: null, salesforce: null };
    if (!this.state.issues.length) return empty;
    const linkedIssue = this.state.issues.find(iss => buildSource(iss, linkedSourceId, this.connectedSourcesForDispatch()).isLinked);
    const source = buildSource(linkedIssue || this.state.issues[0], linkedSourceId, this.connectedSourcesForDispatch());
    return {
      text: truncate(source.text, 60),
      isLinked: source.isLinked,
      github: source.github ? { ...source.github, description: truncate(source.github.description, 80) } : null,
      jira: source.jira ? { ...source.jira, description: truncate(source.jira.description, 80) } : null,
      salesforce: source.salesforce ? { ...source.salesforce } : null
    };
  }
  // { isLinked:false } short-circuits before the rule even runs, for fields
  // with no rule/no bound source AND for bound-but-not-yet-linked rows —
  // callers use isLinked to decide whether to lock the cell / overwrite its
  // materialized value at all.
  // select: computed matched against option id/label -> that option's id (or
  // null if nothing matches). multiselect: computed may be an array or a
  // single value; each entry is matched the same way and invalid entries are
  // dropped. text: computed is coerced to a string directly.
  lockTitle(def) {
    const src = this.state.fieldDefs[def.linkedSourceId];
    return "Linked to " + (src ? src.label : def.linkedSourceId) + "'s data";
  }
  // Bindable SOURCES are narrower than bindable TARGETS: only the Issue
  // field (Title) and fields explicitly typed 'issue' can hold a
  // GitHub/Jira link, so only those show up in the "Bound source" dropdown
  // — plain text fields (e.g. Mitigation) are valid rule TARGETS but not
  // valid sources.
  bindableSources(excludeColId) {
    const fieldDefs = this.state.fieldDefs;
    const list = 'title' === excludeColId ? [] : [{ id: 'title', label: fieldDefs.title.label }];
    for (const id in fieldDefs) {
      if (id !== 'title' && id !== excludeColId && fieldDefs[id].type === 'issue') list.push({ id, label: fieldDefs[id].label });
    }
    return list;
  }
  // Per-kind item-list builders, factored out of subjectGroups so a
  // second real instance of a kind (keyed by its own .key, named
  // whatever Tom calls it) gets the exact same rich field list as the
  // one grandfathered __builtin_<kind> row -- called once below with
  // ('github','GitHub') etc. for byte-identical output to the old fixed
  // array, and again per additional kind-tagged connector.
  githubGroupItems(keyPrefix, displayName) {
    return [
      { path: 'source.' + keyPrefix + '?.labels', label: displayName + ': Labels', kind: 'list' },
      { path: 'source.' + keyPrefix + '?.status', label: displayName + ': Status', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.issueType', label: displayName + ': Issue type', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.assignees', label: displayName + ': Assignees', kind: 'list' },
      { path: 'source.' + keyPrefix + '?.description', label: displayName + ': Description', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.key', label: displayName + ': Key', kind: 'text' }
    ];
  }
  gitlabGroupItems(keyPrefix, displayName) {
    return [
      { path: 'source.' + keyPrefix + '?.labels', label: displayName + ': Labels', kind: 'list' },
      { path: 'source.' + keyPrefix + '?.status', label: displayName + ': State', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.issueType', label: displayName + ': Type', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.assignees', label: displayName + ': Assignees', kind: 'list' },
      { path: 'source.' + keyPrefix + '?.milestone', label: displayName + ': Milestone', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.dueDate', label: displayName + ': Due date', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.description', label: displayName + ': Description', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.key', label: displayName + ': Key', kind: 'text' }
    ];
  }
  jiraGroupItems(keyPrefix, displayName) {
    return [
      { path: 'source.' + keyPrefix + '?.status', label: displayName + ': Status', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.statusCategory', label: displayName + ': Status category', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.priority', label: displayName + ': Priority', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.labels', label: displayName + ': Labels', kind: 'list' },
      { path: 'source.' + keyPrefix + '?.issueType', label: displayName + ': Issue type', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.components', label: displayName + ': Components', kind: 'list' },
      { path: 'source.' + keyPrefix + '?.description', label: displayName + ': Description', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.key', label: displayName + ': Key', kind: 'text' }
    ];
  }
  salesforceGroupItems(keyPrefix, displayName) {
    return [
      { path: 'source.' + keyPrefix + '?.name', label: displayName + ': Name', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.objectType', label: displayName + ': Object type', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.status', label: displayName + ': Status', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.owner', label: displayName + ': Owner', kind: 'text' },
      { path: 'source.' + keyPrefix + '?.id', label: displayName + ': Record Id', kind: 'text' }
    ];
  }
  // Every path a rule can read, grouped for the subject dropdown. The
  // paths are written with ?. so a row bound to a Jira issue can be
  // interrogated for GitHub labels (and vice versa) without a guard --
  // matching buildSource(), which sets the non-matching system to null.
  subjectGroups() {
    const groups = [
      { label: 'The linked issue', items: [
        { path: 'source.text', label: 'Its text in this row', kind: 'text' },
        { path: 'source.isLinked', label: 'Is actually linked', kind: 'bool' },
        { path: '!!source.github', label: 'Source is GitHub', kind: 'bool' },
        { path: '!!source.jira', label: 'Source is Jira', kind: 'bool' },
        { path: '!!source.salesforce', label: 'Source is Salesforce', kind: 'bool' }
      ] },
      { label: 'GitHub', items: this.githubGroupItems('github', 'GitHub') },
      { label: 'Jira', items: this.jiraGroupItems('jira', 'Jira') },
      { label: 'Salesforce', items: this.salesforceGroupItems('salesforce', 'Salesforce') }
    ];
    // The 3 grandfathered __builtin_* rows already have their own fixed,
    // rich-field group above (GitHub/Jira/Salesforce) -- skip them here
    // so a bound source doesn't show up twice. A SECOND real instance of
    // a kind (not one of the 3 fixed ids) gets its own rich group too,
    // keyed by its own .key and named after it.
    (this.state.connectedSources || []).filter(c => c.kind && !c.id.startsWith('__builtin_')).forEach(c => {
      const items = c.kind === 'github' ? this.githubGroupItems(c.key, c.name)
        : c.kind === 'gitlab' ? this.gitlabGroupItems(c.key, c.name)
        : c.kind === 'jira' ? this.jiraGroupItems(c.key, c.name)
        : this.salesforceGroupItems(c.key, c.name);
      groups.push({ label: c.name, items });
    });
    // A true macro connector (no .kind) only ever gets the generic thin
    // title/state/labels/assignee shape pickConnectorFields exposes.
    (this.state.connectedSources || []).filter(c => !c.kind).forEach(c => {
      groups.push({ label: c.name, items: [
        { path: '!!source.' + c.key, label: 'Source is ' + c.name, kind: 'bool' },
        { path: 'source.' + c.key + '?.title', label: c.name + ': Title', kind: 'text' },
        { path: 'source.' + c.key + '?.state', label: c.name + ': State', kind: 'text' },
        { path: 'source.' + c.key + '?.labels', label: c.name + ': Labels', kind: 'list' },
        { path: 'source.' + c.key + '?.assignee', label: c.name + ': Assignee', kind: 'text' }
      ] });
    });
    const others = [];
    for (const id in this.state.fieldDefs) {
      if (id === 'title' || id === this.state.ruleBuilderColId) continue;
      const d = this.state.fieldDefs[id];
      others.push({ path: 'values.' + id, label: d.label, kind: d.type === 'multiselect' ? 'list' : 'text', optionsFrom: id });
    }
    if (others.length) groups.push({ label: 'Other fields in this row', items: others });
    return groups;
  }
  subjectMeta(path) {
    const groups = this.subjectGroups();
    for (const g of groups) for (const it of g.items) if (it.path === path) return it;
    return null;
  }
  // Tracker 7dd22899: the "From source" THEN toggle's own candidate list
  // -- a select/multiselect target can copy a VALUE straight from the
  // bound source instead of picking a literal option. Only kind-matching
  // paths make sense as a copy source (a 'text'-kind path for select, a
  // 'list'-kind path for multiselect -- matching what the target itself
  // holds); "Other fields in this row" is excluded, same reasoning
  // insertChips (expression mode) uses -- those are already reachable as
  // ordinary values, not source data.
  sourceSubjectOptions(kind) {
    const out = [];
    for (const g of this.subjectGroups()) {
      if (g.label === 'Other fields in this row') continue;
      for (const it of g.items) if (it.kind === kind) out.push({ id: it.path, label: it.label });
    }
    return out;
  }
  opsFor(kind) {
    if (kind === 'list') return [
      { id: 'includes', label: 'includes' }, { id: 'notIncludes', label: 'does not include' },
      { id: 'isNotEmpty', label: 'is not empty' }, { id: 'isEmpty', label: 'is empty' }
    ];
    if (kind === 'bool') return [{ id: 'isTrue', label: 'is true' }, { id: 'isFalse', label: 'is false' }];
    return [
      { id: 'is', label: 'is' }, { id: 'isNot', label: 'is not' },
      { id: 'contains', label: 'contains' }, { id: 'notContains', label: 'does not contain' },
      { id: 'startsWith', label: 'starts with' }, { id: 'matches', label: 'matches regex' },
      { id: 'isNotEmpty', label: 'is not empty' }, { id: 'isEmpty', label: 'is empty' }
    ];
  }
  ruleDefRows(def) { return Array.isArray(def.ruleRows) ? def.ruleRows : null; }
  // Tracker 7dd22899: mode must be driven purely by def.ruleRows's own
  // shape (undefined on a brand-new/never-touched field, or a real array,
  // both -> 'rows'; explicit null, set only by switchRuleToAdvanced ->
  // 'advanced') -- NOT by whether the compiled rule STRING happens to be
  // truthy right now. ruleDefRows alone can't tell "explicitly advanced"
  // apart from "brand new" (both return null), which is exactly why the
  // call sites below used to fall back to checking !def.rule -- but that
  // fallback also fires the instant someone clears the advanced textarea
  // to retype an expression (def.rule briefly '', ruleRows still
  // correctly null), silently bouncing the panel back to rows mode mid-
  // edit. This is the one place mode is ever decided; ruleBuilderVals'
  // isRows/isAdvanced and ruleSummary both read it instead of re-deriving
  // their own version of the same check.
  //
  // The undefined case still needs ITS OWN truthy-rule fallback (confirmed
  // by a real regression caught re-running this suite): ruleRows is
  // undefined both for a brand-new, never-touched field (no rule either --
  // defaults to rows) AND for a LEGACY field whose rule was embedded
  // directly in projectHistory from before the rows/ruleRows split
  // existed (a real, truthy expression, no ruleRows key at all -- see
  // local-field-bindings.spec.js's own legacy-fixture coverage). Only an
  // EXPLICIT null (switchRuleToAdvanced) is exempt from this fallback,
  // since that's the one case with a durable, unambiguous flag -- which
  // is exactly what fixes the original bug for every field reached via
  // "Edit directly". A legacy field retains the same narrower edge this
  // fallback always had (clearing ITS textarea fully can still bounce it
  // back to rows mode) -- pre-existing, not a regression, and resolved
  // for good the moment it's ever actually edited (setFieldRule's own
  // migration comment).
  ruleMode(def) {
    if (def.ruleRows === null) return 'advanced';
    if (Array.isArray(def.ruleRows)) return 'rows';
    return def.rule ? 'advanced' : 'rows';
  }
  defaultThenFor(def) {
    if (def.type === 'multiselect') return [];
    if (def.type === 'select') return (def.options || [])[0] ? def.options[0].id : null;
    if (def.type === 'issue') return null;
    return '';
  }
  // Shared by every schema write that can change a bound field's computed
  // value: snapshot each issue's values, run the actual schema mutation
  // (which must itself call appendProjectHistory), recompute bound values
  // across every issue in a callback (so applyLinkedRules sees the NEW
  // fieldDefs, not the pre-history-append ones), then log whatever
  // actually changed as a result.
  recomputeAndLogDerived(mutate) {
    const beforeByIssue = {};
    this.state.issues.forEach(iss => { beforeByIssue[iss.id] = iss.values; });
    mutate();
    this.setState(s => ({ issues: s.issues.map(iss => settleLinkedRules({ ...iss }, effectiveFieldDefs(s.fieldDefs, s.localFieldBindings), this.liveRuleCtx(iss.id))) }));
    this.state.issues.forEach(iss => this.logDerivedChanges(iss.id, beforeByIssue[iss.id] || {}));
  }
  // Single write path for every row edit: recompile, log the field's whole
  // new definition (rows + fallback + compiled expression together) via
  // appendProjectHistory -- same "log the whole new value" pattern every
  // other schema-mutating method uses.
  commitRuleRows(colId, rows, fallback) {
    const def = this.effectiveDef(colId);
    const fb = fallback === undefined ? (def.ruleFallback === undefined ? null : def.ruleFallback) : fallback;
    const rule = compileRuleRows(rows, fb, def);
    this.recomputeAndLogDerived(() => {
      this.setLocalFieldBinding(colId, { linkedSourceId: def.linkedSourceId || null, rule, ruleRows: rows, ruleFallback: fb });
    });
  }
  addRuleRow(colId) {
    const def = this.effectiveDef(colId);
    const rows = (this.ruleDefRows(def) || []).concat([
      { criteria: [{ subject: 'source.github?.labels', op: 'includes', operand: '' }], then: this.defaultThenFor(def) }
    ]);
    this.commitRuleRows(colId, rows);
  }
  updateRuleRow(colId, i, patch) {
    const rows = (this.ruleDefRows(this.effectiveDef(colId)) || []).slice();
    if (!rows[i]) return;
    rows[i] = Object.assign({}, rows[i], patch);
    this.commitRuleRows(colId, rows);
  }
  removeRuleRow(colId, i) {
    const rows = (this.ruleDefRows(this.effectiveDef(colId)) || []).slice();
    rows.splice(i, 1);
    this.commitRuleRows(colId, rows);
  }
  // Every row normalized to the current {criteria:[...]} shape -- a row
  // touched through these methods is fully migrated off the legacy flat
  // shape from that point on, same "self-heals on next edit" approach as
  // the rest of this app's schema handling.
  normalizedRuleRows(colId) {
    return (this.ruleDefRows(this.effectiveDef(colId)) || []).map(r => ({ ...r, criteria: ruleRowCriteria(r).slice() }));
  }
  // Drops the legacy flat subject/op/operand keys once a row has a real
  // criteria array, so a migrated row never carries both shapes at once.
  stripLegacyRowFields(row) {
    delete row.subject; delete row.op; delete row.operand;
  }
  addRuleCriterion(colId, rowIndex) {
    const rows = this.normalizedRuleRows(colId);
    if (!rows[rowIndex]) return;
    rows[rowIndex].criteria.push({ subject: 'source.github?.labels', op: 'includes', operand: '' });
    this.stripLegacyRowFields(rows[rowIndex]);
    this.commitRuleRows(colId, rows);
  }
  updateRuleCriterion(colId, rowIndex, critIndex, patch) {
    const rows = this.normalizedRuleRows(colId);
    if (!rows[rowIndex] || !rows[rowIndex].criteria[critIndex]) return;
    const next = Object.assign({}, rows[rowIndex].criteria[critIndex], patch);
    // Changing the subject can invalidate the operator (a list has no
    // "starts with") -- fall back to that kind's first operator rather
    // than silently compiling a condition that can never be true.
    if (patch.subject) {
      const meta = this.subjectMeta(patch.subject);
      const ops = this.opsFor(meta ? meta.kind : 'text');
      if (!ops.some(o => o.id === next.op)) next.op = ops[0].id;
    }
    rows[rowIndex].criteria[critIndex] = next;
    this.stripLegacyRowFields(rows[rowIndex]);
    this.commitRuleRows(colId, rows);
  }
  // Removing a row's only remaining criterion removes the row itself --
  // a criterion-less row can't compile to anything, and the row-level ✕
  // already covers "delete this whole WHEN".
  removeRuleCriterion(colId, rowIndex, critIndex) {
    const rows = this.normalizedRuleRows(colId);
    if (!rows[rowIndex]) return;
    rows[rowIndex].criteria.splice(critIndex, 1);
    if (!rows[rowIndex].criteria.length) rows.splice(rowIndex, 1);
    else this.stripLegacyRowFields(rows[rowIndex]);
    this.commitRuleRows(colId, rows);
  }
  moveRuleRow(colId, i, dir) {
    const rows = (this.ruleDefRows(this.effectiveDef(colId)) || []).slice();
    const j = i + dir;
    if (j < 0 || j >= rows.length) return;
    const tmp = rows[i]; rows[i] = rows[j]; rows[j] = tmp;
    this.commitRuleRows(colId, rows);
  }
  setRuleFallback(colId, value) {
    this.commitRuleRows(colId, this.ruleDefRows(this.effectiveDef(colId)) || [], value);
  }
  switchRuleToAdvanced(colId) {
    const def = this.effectiveDef(colId);
    const rule = def.rule || compileRuleRows(this.ruleDefRows(def) || [], def.ruleFallback === undefined ? null : def.ruleFallback, def);
    this.setLocalFieldBinding(colId, { linkedSourceId: def.linkedSourceId || null, rule, ruleRows: null, ruleFallback: def.ruleFallback === undefined ? null : def.ruleFallback });
  }
  // Fallback is deliberately null, not the field's first option: rebuilding
  // starts from "no conditions", and a zero-condition rule compiles to just
  // its fallback -- seeding that with a real option would write a value the
  // user never picked onto every linked row, the exact clobber this whole
  // panel exists to make visible.
  rebuildRuleAsRows(colId) { this.commitRuleRows(colId, [], this.effectiveDef(colId).type === 'multiselect' ? [] : null); }
  ruleSyntaxError(def) {
    if (!def.rule) return '';
    try { new Function('source', 'values', 'return (' + def.rule + ');'); return ''; }
    catch (e) { return e.message; }
  }
  ruleSummary(def) {
    if (!def.linkedSourceId) return 'Not bound';
    if (this.ruleMode(def) === 'advanced') return 'Custom expression';
    const rows = this.ruleDefRows(def) || [];
    if (!rows.length) return 'No conditions yet';
    return rows.length === 1 ? '1 condition' : rows.length + ' conditions';
  }
  // Tracker 7dd22899: the rule panel's whole feedback surface, rebuilt
  // around ONE issue instead of the whole project -- a bound field only
  // ever materializes what it needs post-refresh, so a table scanning
  // every issue's stored (deliberately trimmed) snapshot was really
  // showing stale/partial data, making a correct rule look broken.
  // Testing one issue at a time lets a real refresh pull its live linked
  // fields in full and show exactly what the expression sees.
  groupSourceKey(g) {
    for (const it of g.items) { const m = /^!{0,2}source\.(\w+)/.exec(it.path); if (m) return m[1]; }
    return null;
  }
  ruleTestVals(colId, def) {
    // Live-reported (Tom): a deleted issue is a tombstone, not gone from
    // state.issues (see issueIsDeleted/.deleted, hydrated onto every
    // issue) -- every other issue listing in this file filters it out
    // (e.g. the grid's own rows, :8262); this picker was the one place
    // that didn't, so a deleted issue kept showing up as a selectable
    // test subject.
    const issues = this.state.issues.filter(iss => !iss.deleted);
    if (!issues.length) return { hasIssues: false, notReadyText: 'No issues in this project yet to test with.' };
    if (!def.linkedSourceId) return { hasIssues: false, notReadyText: 'Bind a source above to test with an issue.' };
    const connectedSources = this.connectedSourcesForDispatch();
    let selectedId = this.state.ruleTestIssueId;
    if (!selectedId || !issues.some(i => i.id === selectedId)) {
      const firstLinked = issues.find(i => buildSource(i, def.linkedSourceId, connectedSources).isLinked);
      selectedId = (firstLinked || issues[0]).id;
    }
    const issue = issues.find(i => i.id === selectedId) || issues[0];
    const issueOptions = issues.map(i => ({ id: i.id, label: truncate(i.values.title || '(untitled)', 50) }));
    let source = buildSource(issue, def.linkedSourceId, connectedSources);
    // A live re-fetch (refreshRuleTestSource) overwrites whichever keyed
    // sub-object(s) the fetch actually resolved to with the just-fetched
    // picked-fields payload -- same shape buildSource itself produces, so
    // every path below reads identically either way. Scoped to this exact
    // issue so switching the test issue (which clears it) never shows a
    // stale fetch against the wrong row.
    const live = this.state.ruleTestLiveOverride;
    if (live && live.issueId === issue.id && source.isLinked) {
      const merged = { ...source };
      live.keys.forEach(k => { merged[k] = live.picked; });
      source = merged;
    }
    const sourceFields = [];
    if (source.isLinked) {
      for (const g of this.subjectGroups()) {
        if (g.label === 'The linked issue' || g.label === 'Other fields in this row') continue;
        const key = this.groupSourceKey(g);
        if (!key || !source[key]) continue;
        for (const it of g.items) {
          if (it.path.indexOf('!!') === 0) continue; // existence checks aren't "fields" to list
          const val = evalRule(it.path, source, issue.values);
          const isEmpty = val == null || val === '' || (Array.isArray(val) && !val.length);
          sourceFields.push({ path: it.path, value: isEmpty ? '(empty)' : (Array.isArray(val) ? val.join(', ') : String(val)), isEmpty });
        }
        // Tracker fad55d95: a Jira custom field / custom connector's own
        // extra bag is per-org/per-connector-author, so subjectGroups()
        // can never hardcode its keys the way the static items above are
        // -- list whatever's actually present on THIS issue's live source
        // instead, so a custom field is discoverable (and its exact,
        // directly-pasteable path visible) without already knowing it's
        // there.
        const extra = source[key].extra;
        for (const label in extra) {
          const val = extra[label];
          const isEmpty = val == null || val === '' || (Array.isArray(val) && !val.length);
          sourceFields.push({ path: sourceExtraFieldPath(key, label), value: isEmpty ? '(empty)' : (Array.isArray(val) ? val.join(', ') : String(val)), isEmpty });
        }
      }
    }
    const mode = this.ruleMode(def);
    const rows = this.ruleDefRows(def) || [];
    let matchedLabel = '', matchedColor = 'var(--text-tertiary)';
    let hasPills = false, pills = [], hasText = true, resultText = 'unchanged', resultColor = 'var(--n46)';
    let hasRef = false, ref = null;
    const base = {
      hasIssues: true, issueOptions, selectedId,
      onSelectedChange: e => { this.setState({ ruleTestIssueId: e.target.value, ruleTestLiveOverride: null, ruleTestLiveError: '' }); this.autoFetchRuleTestSource(colId, e.target.value); },
      canRefreshLive: source.isLinked, liveLoading: !!this.state.ruleTestLiveLoading, liveError: this.state.ruleTestLiveError || '',
      liveLabel: this.state.ruleTestLiveLoading ? 'Refreshing…' : 'Refresh ↻',
      onRefreshLive: () => this.refreshRuleTestSource(def, issue),
      hasSource: source.isLinked, sourceFields
    };
    if (!source.isLinked) return Object.assign(base, { matchedLabel, matchedColor, hasPills, pills, hasText, hasRef, ref, resultText, resultColor });
    if (mode === 'rows' && rows.length) {
      let matched = -1;
      const conds = rows.map(r => ruleRowCondition(r));
      for (let i = 0; i < conds.length; i++) { if (evalRule(conds[i], source, issue.values) === true) { matched = i; break; } }
      matchedLabel = matched >= 0 ? 'Matched: ' + (matched === 0 ? 'WHEN 1' : 'ELSE WHEN ' + (matched + 1)) : 'Matched: OTHERWISE';
      matchedColor = matched >= 0 ? 'var(--c3)' : 'var(--text-tertiary)';
    }
    // evalRule's own try/catch swallows a RUNTIME error (e.g. calling a
    // method that doesn't exist, like .contains() instead of .includes())
    // into a plain `undefined` -- fine for every other caller, which only
    // needs "did the rule produce a real answer", but it means this exact
    // mistake rendered as an unexplained "blank" with nothing pointing at
    // the typo. Re-running it here, uncaught, surfaces the real JS error.
    let ruleError = '';
    try { new Function('source', 'values', 'S', 'return (' + (def.rule || 'null') + ');')(source, issue.values, S); }
    catch (e) { ruleError = e.message; }
    const computed = evalRule(def.rule || 'null', source, issue.values);
    const next = applyComputedToField(issue.values, colId, def, computed)[colId];
    const opts = def.options || [];
    const resultRef = computeBoundFieldRef(issue, def, this.liveRuleCtx(issue.id));
    if (ruleError) {
      return Object.assign(base, { matchedLabel, matchedColor, hasPills: false, pills: [], hasText: true, hasRef: false, ref: null, resultText: 'Threw: ' + ruleError, resultColor: 'var(--c51)' });
    }
    if (def.type === 'issue' && resultRef) {
      return Object.assign(base, { matchedLabel, matchedColor, hasPills: false, pills: [], hasText: true,
        resultText: next || '(untitled)', resultColor: 'var(--text-primary)', hasRef: true, ref: this.boundRefParts(resultRef) });
    }
    if (def.type === 'select' || def.type === 'multiselect') {
      const ids = def.type === 'multiselect' ? (next || []) : (next == null ? [] : [next]);
      pills = ids.map(id => {
        const o = opts.find(x => x.id === id);
        const c = col(o ? o.color : 'gray');
        return { label: o ? o.label : id, bg: c.bg, fg: c.fg };
      });
      hasPills = pills.length > 0; hasText = !hasPills;
      if (!hasPills) {
        const attempted = computed == null ? '' : String(computed);
        resultText = attempted ? 'no option matches “' + truncate(attempted, 40) + '”' : 'blank';
        resultColor = attempted ? 'var(--c51)' : 'var(--n46)';
      }
    } else if (def.type === 'issue' && computed != null && typeof computed === 'object') {
      resultText = 'Resolves to an object this field\'s source doesn\'t carry a real link for — left blank.';
      resultColor = 'var(--c51)';
    } else {
      resultText = next ? String(next) : 'blank';
      resultColor = next ? 'var(--text-secondary)' : 'var(--n46)';
    }
    return Object.assign(base, { matchedLabel, matchedColor, hasPills, pills, hasText, hasRef, ref, resultText, resultColor });
  }
  // Tracker 7dd22899: a read-only, display-only counterpart to
  // buildTextCell's own ref-branding logic (kind detection, refLabel
  // construction) -- used by the RESULT card above when a bound
  // issue-type field resolves to a real copied link, so it can render the
  // exact same "title above / small icon + link below" pattern every
  // other linked-issue cell uses, without any of buildTextCell's click/
  // edit/active-cell machinery (this is a live preview of a hypothetical
  // row, not a real editable cell).
  boundRefParts(ref) {
    if (!ref) return null;
    if (ref.system === 'wigwag') {
      const resolved = this.resolveWigwagRef(ref);
      return { isWigwagRef: true, isGithubRef: false, isGitlabRef: false, isJiraRef: false, isSalesforceRef: false, isConnectorRef: false,
        connectorGlyph: '', connectorColor: '', refLabel: resolved.label, refHref: null, hasHref: false, noHref: true };
    }
    const n = normalizeRef(ref);
    const fetchedVia = this.liveFetchedViaForRef(n);
    const matchedId = this.resolveMatchedIdForDisplay(ref, n);
    const connDef = fetchedVia ? this.connectedSourcesForDispatch().find(c => c.id === fetchedVia) : null;
    const resolvedKind = n && n.href ? (resolveRefSystem(n.href, { connectedSources: this.connectedSourcesForDispatch() }) || {}).kind : null;
    const isGithubRef = resolvedKind === 'github';
    const isGitlabRef = resolvedKind === 'gitlab';
    const isJiraRef = resolvedKind === 'jira';
    const isSalesforceRef = resolvedKind === 'salesforce';
    const isConnectorRef = !!connDef && !connDef.kind;
    const href = n ? n.href : null;
    const refLabel = isGithubRef ? (matchedId ? matchedId.owner + '/' + matchedId.repo + '#' + matchedId.num : (href || ''))
      : isGitlabRef ? (matchedId && matchedId.project ? gitlabShortRef(matchedId) : (href || ''))
      : isConnectorRef ? connectorLinkText(connDef.linkTextTemplate, '', matchedId)
      : (matchedId != null ? String(matchedId) : (href || ''));
    return { isWigwagRef: false, isGithubRef, isGitlabRef, isJiraRef, isSalesforceRef, isConnectorRef,
      connectorGlyph: isConnectorRef ? connDef.glyph : '', connectorColor: isConnectorRef ? connDef.color : '',
      refLabel, refHref: href || null, hasHref: !!href, noHref: !href };
  }
  // Pulls a FRESH copy straight from the system this test issue is
  // actually linked to, via the SAME resolveRefreshDispatch/fetchLinkData
  // dispatch the real per-field "refresh" buttons use (so every connector
  // kind, additional configured instance, and custom macro connector all
  // work identically here, not a cruder per-kind reimplementation).
  // Scoped to the preview only: never written to the issue/history, just
  // stashed in ruleTestLiveOverride for ruleTestVals to read. `keys` is
  // every source key this fetch should overwrite -- the fixed kind slot
  // (source.github/jira/salesforce, read by the common form most rules
  // use) AND the connector's own specific key when it differs (an
  // additional configured instance, or a custom connector), so a rule
  // written against either form sees the live data.
  refreshRuleTestSource(def, issue) {
    const ref = issue.fieldRefs && issue.fieldRefs[def.linkedSourceId];
    if (!ref || ref.system === 'wigwag') return;
    const n = normalizeRef(ref);
    if (!n || !n.href) return;
    const dispatch = this.resolveRefreshDispatch(n);
    if (!dispatch.connector) { this.setState({ ruleTestLiveError: 'Could not refresh: connector no longer exists' }); return; }
    const connector = dispatch.connector, matchedId = dispatch.matchedId;
    this.setState({ ruleTestLiveLoading: true, ruleTestLiveError: '' });
    this.fetchLinkData(connector.id, matchedId, connector).then(({ data }) => {
      const kind = connector.kind;
      // Jira gets the same "flatten extra's own keys onto the object
      // itself" treatment the custom-connector branch below already has
      // -- a custom field needs to be live here too, not just via
      // buildSource's own persisted-ref path, since this IS the preview's
      // live-fetch override that supersedes it (see ruleTestVals above).
      const picked = kind === 'github' ? pickGithubFields(data)
        : kind === 'gitlab' ? pickGitlabFields(data)
        : kind === 'jira' ? (() => { const raw = pickJiraFields(data); return { ...raw.extra, ...raw }; })()
        : kind === 'salesforce' ? pickSalesforceFields(data)
        : (() => { const raw = pickConnectorFields(data); return { ...raw.extra, ...raw }; })();
      const keys = new Set();
      if (kind) keys.add(kind);
      if (connector.key) keys.add(connector.key);
      this.setState({ ruleTestLiveOverride: { issueId: issue.id, keys: Array.from(keys), picked }, ruleTestLiveLoading: false });
    }).catch(err => this.setState({ ruleTestLiveLoading: false, ruleTestLiveError: err.message }));
  }
  // Loading the preview's source fields used to wait on a manual
  // "Refresh" click, which usually opened empty (buildSource only ever
  // has whatever's already stored on the issue). Every bound source is
  // itself an issue-type link, so there's always a real system to go
  // fetch -- firing this the moment the panel opens, and again every time
  // the test issue changes, means the preview is populated with the live
  // record by default; the manual button stays for a deliberate re-pull.
  autoFetchRuleTestSource(colId, issueId) {
    const def = this.effectiveDef(colId);
    if (!def || !def.linkedSourceId) return;
    const issues = this.state.issues.filter(iss => !iss.deleted); // see ruleTestVals' own comment
    if (!issues.length) return;
    const connectedSources = this.connectedSourcesForDispatch();
    let issue = issueId ? issues.find(i => i.id === issueId) : null;
    if (!issue) {
      const firstLinked = issues.find(i => buildSource(i, def.linkedSourceId, connectedSources).isLinked);
      issue = firstLinked || issues[0];
    }
    if (!buildSource(issue, def.linkedSourceId, connectedSources).isLinked) return;
    this.refreshRuleTestSource(def, issue);
  }
  ruleBuilderVals() {
    const s = this.state;
    const colId = s.ruleBuilderColId;
    if (!colId || !s.fieldDefs[colId]) return null;
    const def = this.effectiveDef(colId);
    const rows = this.ruleDefRows(def);
    const thenParts = (value, setter, copyFieldRefFrom, onCopyFieldChange, isFallback) => {
      const isSelect = def.type === 'select', isMulti = def.type === 'multiselect', isIssueType = def.type === 'issue';
      const opts = def.options || [];
      if (isIssueType && isFallback) {
        return { thenShowModeToggle: false, thenIsSelect: false, thenIsMulti: false, thenIsText: false, thenIsFieldCopy: false, thenIsFixedBlank: true };
      }
      if (isIssueType) {
        const candidates = [];
        for (const id in s.fieldDefs) {
          if (id === colId) continue;
          if (s.fieldDefs[id].type === 'issue') candidates.push({ id, label: s.fieldDefs[id].label });
        }
        return {
          thenShowModeToggle: false, thenIsSelect: false, thenIsMulti: false, thenIsText: false, thenIsFixedBlank: false, thenIsFieldCopy: true,
          thenCopyFieldValue: copyFieldRefFrom || '',
          thenCopyFieldOptions: candidates,
          onThenCopyFieldChange: onCopyFieldChange
        };
      }
      // Tracker 7dd22899: a select/multiselect target can ALSO copy
      // straight from the linked source instead of picking a literal
      // option -- a leading "=" on `then` (the same escape hatch plain
      // text fields already get) marks that mode, so it round-trips with
      // no new schema field at all. Reuses the thenIsFieldCopy template
      // branch the issue-type "copy field" dropdown already has; only the
      // candidate list (source value paths, not other issue-type fields)
      // and what onThenCopyFieldChange writes (=<path>, not =values.<id>)
      // differ.
      if (isSelect || isMulti) {
        const isCopyMode = typeof value === 'string' && value.charAt(0) === '=';
        const activeBg = 'var(--accent-fill)', activeFg = '#fff', idleBg = 'transparent', idleFg = 'var(--text-secondary)';
        const modeToggle = {
          thenShowModeToggle: true,
          thenModeValueBg: isCopyMode ? idleBg : activeBg, thenModeValueFg: isCopyMode ? idleFg : activeFg,
          thenModeSourceBg: isCopyMode ? activeBg : idleBg, thenModeSourceFg: isCopyMode ? activeFg : idleFg,
          thenModeOnValue: () => setter(isMulti ? [] : (opts[0] ? opts[0].id : null)),
          thenModeOnSource: () => {
            const candidates = this.sourceSubjectOptions(isMulti ? 'list' : 'text');
            setter(candidates.length ? '=' + candidates[0].id : (isMulti ? [] : null));
          }
        };
        if (isCopyMode) {
          const candidates = this.sourceSubjectOptions(isMulti ? 'list' : 'text');
          return Object.assign(modeToggle, {
            thenIsSelect: false, thenIsMulti: false, thenIsText: false, thenIsFixedBlank: false, thenIsFieldCopy: true,
            thenCopyFieldValue: value.slice(1),
            thenCopyFieldOptions: candidates,
            onThenCopyFieldChange: e => setter(e.target.value ? '=' + e.target.value : (isMulti ? [] : null))
          });
        }
        return Object.assign(modeToggle, {
          thenIsSelect: isSelect, thenIsMulti: isMulti, thenIsText: false, thenIsFieldCopy: false, thenIsFixedBlank: false,
          thenValue: isMulti ? '' : (value == null ? '' : String(value)),
          onThenChange: e => setter(isSelect ? (e.target.value || null) : e.target.value),
          thenOptions: isMulti
            ? opts.map(o => {
                const sel = (value || []).indexOf(o.id) >= 0;
                const c = col(o.color);
                return { id: o.id, label: o.label,
                  bg: sel ? c.bg : 'var(--surface)', fg: sel ? c.fg : 'var(--text-secondary)',
                  border: sel ? c.bg : 'var(--border)',
                  onToggle: () => setter(sel ? (value || []).filter(x => x !== o.id) : (value || []).concat([o.id])) };
              })
            : opts.map(o => ({ id: o.id, label: o.label }))
        });
      }
      return {
        thenShowModeToggle: false,
        thenIsSelect: false, thenIsMulti: false, thenIsText: true, thenIsFieldCopy: false, thenIsFixedBlank: false,
        thenValue: value == null ? '' : String(value),
        onThenChange: e => setter(e.target.value)
      };
    };
    const rowVals = (rows || []).map((r, i) => {
      const rowCriteria = ruleRowCriteria(r);
      const criteria = rowCriteria.map((c, ci) => {
        const meta = this.subjectMeta(c.subject);
        const ops = this.opsFor(meta ? meta.kind : 'text');
        const needsOperand = RULE_NO_OPERAND_OPS.indexOf(c.op) < 0;
        const srcDef = meta && meta.optionsFrom ? s.fieldDefs[meta.optionsFrom] : null;
        const operandOpts = srcDef ? (srcDef.options || []) : [];
        return {
          notFirst: ci > 0, canRemove: rowCriteria.length > 1,
          subject: c.subject, op: c.op, operand: c.operand == null ? '' : String(c.operand),
          ops, operandIsText: needsOperand && !operandOpts.length, operandIsSelect: needsOperand && operandOpts.length > 0,
          operandOptions: operandOpts.map(o => ({ id: o.id, label: o.label })),
          operandPlaceholder: c.op === 'matches' ? 'regular expression' : 'value',
          onSubjectChange: e => this.updateRuleCriterion(colId, i, ci, { subject: e.target.value }),
          onOpChange: e => this.updateRuleCriterion(colId, i, ci, { op: e.target.value }),
          onOperandChange: e => this.updateRuleCriterion(colId, i, ci, { operand: e.target.value }),
          onRemove: () => this.removeRuleCriterion(colId, i, ci)
        };
      });
      const isDraggingRows = s.draggingRuleRowIndex != null;
      return Object.assign({
        keyword: i === 0 ? 'WHEN' : 'ELSE WHEN',
        criteria,
        onAddCriterion: () => this.addRuleCriterion(colId, i),
        onRemove: () => this.removeRuleRow(colId, i),
        onMoveUp: () => this.moveRuleRow(colId, i, -1),
        onMoveDown: () => this.moveRuleRow(colId, i, 1),
        upOpacity: i === 0 ? 0.25 : 1,
        downOpacity: i === rows.length - 1 ? 0.25 : 1,
        idx: i,
        onRowMouseDown: e => this.ruleRowMouseDown(colId, i, e),
        dragOpacity: s.draggingRuleRowIndex === i ? 0.4 : 1,
        showIndicatorBefore: isDraggingRows && s.dragOverRuleRowIndex === i && s.dragOverRuleRowSide === 'before' && s.draggingRuleRowIndex !== i,
        showIndicatorAfter: isDraggingRows && s.dragOverRuleRowIndex === i && s.dragOverRuleRowSide === 'after' && s.draggingRuleRowIndex !== i
      }, thenParts(r.then, v => this.updateRuleRow(colId, i, { then: v }), r.thenCopyFieldRefFrom,
         e => { const fid = e.target.value || null; this.updateRuleRow(colId, i, { then: fid ? ('=values.' + fid) : null, thenCopyFieldRefFrom: fid }); },
         false));
    });
    const srcDef = s.fieldDefs[def.linkedSourceId];
    return {
      fieldLabel: def.label,
      transform: s.ruleBuilderVisible ? 'translateX(0)' : 'translateX(100%)',
      overlayAlpha: s.ruleBuilderVisible ? 0.22 : 0,
      linkedSourceId: def.linkedSourceId || '',
      sourceOptions: this.bindableSources(colId),
      onLinkedSourceChange: e => this.setFieldLinkedSource(colId, e.target.value),
      sourceHint: def.linkedSourceId
        ? 'Conditions read the issue linked in ' + (srcDef ? srcDef.label : def.linkedSourceId) + '. Rows with nothing linked there are left alone.'
        : 'Pick the column whose linked issue this field should follow.',
      // Driven purely by ruleMode(def) -- see its own comment for why the
      // old "!rows || !def.rule" fallback silently bounced an advanced
      // field back to rows mode the instant its expression textarea was
      // cleared to retype.
      isRows: !!def.linkedSourceId && this.ruleMode(def) === 'rows',
      isAdvanced: !!def.linkedSourceId && this.ruleMode(def) === 'advanced',
      rows: rowVals,
      subjectGroups: this.subjectGroups(),
      fallback: thenParts(def.ruleFallback === undefined ? null : def.ruleFallback, v => this.setRuleFallback(colId, v), null, null, true),
      onAddRow: () => this.addRuleRow(colId),
      // Nullish, not ||: def.rule === '' (mid-retype, textarea genuinely
      // emptied) must stay empty, not keep getting replaced by the
      // literal text "null" on every render -- only a true absence of
      // any rule at all (brand new field) shows that placeholder.
      expression: def.rule != null ? def.rule : 'null',
      onEditAsExpression: () => this.switchRuleToAdvanced(colId),
      onRebuildAsRows: () => this.rebuildRuleAsRows(colId),
      ruleValue: def.rule || '',
      onRuleChange: e => this.setFieldRule(colId, e.target.value),
      error: this.ruleSyntaxError(def),
      targetHint: def.type === 'multiselect' ? 'Return an array of option ids or labels.'
        : def.type === 'select' ? 'Return an option id or label.'
        : def.type === 'issue' ? 'Return a string (e.g. values.related), or return source.github / source.jira / source.salesforce itself to copy the bound source\'s own real link.'
        : 'Return a string.',
      // Tracker 7dd22899: the expression box has no autocomplete, so
      // every readable path/option is offered as a click-to-insert chip
      // instead -- same subjectGroups() the row editor's own subject
      // dropdown reads, minus "Other fields in this row" (plain values
      // already reachable as values.<id>, not source data).
      insertChips: this.subjectGroups().filter(g => g.label !== 'Other fields in this row').flatMap(g => g.items)
        .map(it => ({ label: it.path, title: it.label, onInsert: () => this.insertIntoRule(colId, it.path) })),
      // A select/multiselect target's own valid answers (an option's id
      // OR label, per applyComputedToField's match) are otherwise
      // invisible here -- an expression returning anything else just
      // silently fails to match, with nothing pointing at the typo.
      targetOptions: (def.type === 'select' || def.type === 'multiselect')
        ? (def.options || []).map(o => { const c = col(o.color); return { id: o.id, label: o.label, bg: c.bg, fg: c.fg, onInsert: () => this.insertIntoRule(colId, JSON.stringify(o.label)) }; })
        : [],
      hasTargetOptions: (def.type === 'select' || def.type === 'multiselect') && (def.options || []).length > 0,
      test: this.ruleTestVals(colId, def)
    };
  }
  // Replaces the advanced textarea's current selection (or inserts at the
  // caret when nothing's selected) rather than always appending to the
  // end -- a plain data-testid DOM query at click time (this app's
  // established pattern for reaching a specific rendered element; the
  // template engine has no ref-callback primitive, and none is needed),
  // since clicking a chip steals focus from the textarea before this
  // runs but selectionStart/End survive that regardless of which element
  // currently has focus.
  insertIntoRule(colId, text) {
    const def = this.effectiveDef(colId);
    const el = document.querySelector('[data-testid="rule-advanced-textarea"]');
    const current = def.rule || '';
    const hasSel = el && typeof el.selectionStart === 'number';
    const start = hasSel ? el.selectionStart : current.length;
    const end = hasSel ? el.selectionEnd : current.length;
    this.setFieldRule(colId, current.slice(0, start) + text + current.slice(end));
    const pos = start + text.length;
    requestAnimationFrame(() => {
      const el2 = document.querySelector('[data-testid="rule-advanced-textarea"]');
      if (el2) { el2.focus(); el2.setSelectionRange(pos, pos); }
    });
  }
  openRuleBuilder(colId) {
    this.setState({ ruleBuilderColId: colId, ruleBuilderVisible: false, fieldEditorColId: null, openColMenuId: null, ruleTestLiveOverride: null, ruleTestLiveError: '' });
    setTimeout(() => this.setState({ ruleBuilderVisible: true }), 20);
    this.autoFetchRuleTestSource(colId);
  }
  closeRuleBuilder = () => {
    this.setState({ ruleBuilderVisible: false });
    setTimeout(() => this.setState({ ruleBuilderColId: null }), 280);
  };
  cancelEdit() { this.setState({ activeCell: null, editDraft: '' }); }
  // Multi-issue linking: resolves ONE line of a multi-entry draft (the
  // textarea commit, or the popover's own add-entry input -- decision 3,
  // same rule in both places) into a final per-entry value. Same
  // connectorMatches-then-wigwagUrlMatch-then-plain-text order
  // commitEdit's single-entry path already uses, but an AMBIGUOUS (2+)
  // connector match falls through to plain text silently here (decision
  // 2) -- classifyBulkPasteLines/createIssueFromText's own no-picker
  // precedent, not commitEdit's connectorPickerOpen UI, since there's no
  // picker affordance for one line out of a multi-line commit. Returns a
  // Promise resolving to null for an empty line, a plain string, or
  // {title, href} -- the exact per-element shape appendSignedHistory's
  // array branch expects, never written itself (no per-line history
  // entry -- see commitIssueFieldRawEntries for the one combined write).
  resolveIssueFieldEntry(text) {
    const t = (text || '').trim();
    if (!t) return Promise.resolve(null);
    const connMatches = this.connectorMatches(t);
    if (connMatches.length === 1) return this.fetchIssueFieldEntry(connMatches[0]);
    if (connMatches.length === 0) {
      const wg = this.wigwagUrlMatch(t);
      if (wg && this.resolveWigwagProjectId(wg)) {
        const fieldRef = { system: 'wigwag', projectId: this.resolveWigwagProjectId(wg), issueId: wg.issueId || null, from: wg.from || null, path: wg.path || null, ref: wg.ref || null };
        return Promise.resolve({ title: this.resolveWigwagRef(wg).label, href: buildWigwagUri(fieldRef) });
      }
    }
    return Promise.resolve(this.translateWigwagLinksInText(t));
  }
  // The async connector-fetch half of resolveIssueFieldEntry -- mirrors
  // applyLinkToField's own value computation (kind-specific akaPrefix/
  // salesforce-name branching) and its failed-fetch fallback (the typed
  // identifier survives as plain text, never left blank), but RETURNS
  // the value instead of writing it -- there's no per-line history
  // entry, only the one combined array commit in commitIssueFieldRawEntries.
  fetchIssueFieldEntry(match) {
    const connector = this.resolveFetchConnector(match.fetchedVia);
    const matchedIdDisplay = (match.matchedId && typeof match.matchedId === 'object')
      ? (match.matchedId.akaText || (match.matchedId.owner ? match.matchedId.owner + '/' + match.matchedId.repo + '#' + match.matchedId.num : JSON.stringify(match.matchedId)))
      : match.matchedId;
    if (!connector) return Promise.resolve(matchedIdDisplay);
    const kind = connector.kind;
    return this.fetchLinkData(match.fetchedVia, match.matchedId, connector).then(({ data, href }) => {
      const akaPrefix = kind === 'github' ? (match.matchedId && match.matchedId.akaText) : null;
      const value = kind === 'salesforce' ? data.name : (akaPrefix ? akaPrefix + ': ' + data.title : data.title);
      return { title: value, href };
    }).catch(err => {
      console.error('[wigwag] multi-issue link fetch failed: ' + (connector.name || match.fetchedVia) + ' for ' + JSON.stringify(match.matchedId) + ' -- ' + err.message);
      return matchedIdDisplay;
    });
  }
  // Rebuilds the raw per-element (string | {title, href}) values a
  // multi-entry issue field's CURRENT state represents -- from the
  // already-derived display values[colId]/fieldRefs[colId] arrays (or,
  // for a field currently at 0/1 entries, their scalar equivalents),
  // via the exact same fold rule appendSignedHistory itself uses. Lets
  // the popover's add/remove paths write a correct combined array
  // without ever touching the issue's actual signed history directly.
  rebuildIssueFieldRawEntries(iss, colId) {
    const v = iss.values ? iss.values[colId] : undefined;
    const r = iss.fieldRefs ? iss.fieldRefs[colId] : undefined;
    const values = Array.isArray(v) ? v : (v ? [v] : []);
    const refs = Array.isArray(r) ? r : (r ? [r] : []);
    return values.map((val, i) => this.foldIssueFieldRef(val, refs[i] || null));
  }
  // Shared commit tail for multi-issue linking's textarea commit AND the
  // popover's add/remove paths -- 2+ raw entries write the array value
  // (one combined signed entry); 0 or 1 remaining quietly unwraps back
  // to today's ordinary scalar value/fieldRef shape, so a field demoted
  // by removal renders exactly like any other 0/1-entry issue field
  // (no separate "was once multi" residue).
  commitIssueFieldRawEntries(issueId, colId, raw) {
    const fieldLabel = (this.state.fieldDefs[colId] && this.state.fieldDefs[colId].label) || colId;
    const iss0 = this.findIssue(issueId);
    const beforeValues = iss0 ? iss0.values : {};
    const beforeFieldRefs = iss0 ? iss0.fieldRefs : {};
    if (raw.length >= 2) {
      this.appendSignedHistory(issueId, { text: fieldLabel + ' set to ' + raw.length + ' linked entries', field: colId, value: raw });
    } else {
      const el = raw[0];
      const value = (el && typeof el === 'object') ? el.title : (el || '');
      const fieldRef = (el && typeof el === 'object' && el.href) ? { href: el.href } : null;
      this.appendSignedHistory(issueId, { text: value ? (fieldLabel + ' set to "' + truncate(value, 60) + '"') : (fieldLabel + ' cleared'), field: colId, value, fieldRef });
    }
    // Demoting to 0/1 entries (a popover remove, never the textarea path
    // -- that already cleared activeCell itself before this ever runs)
    // also closes the now-inapplicable popover, so the cell returns to
    // its ordinary plain/editable display instead of activeCell staying
    // set and the SAME cell's buildTextCell active-check silently
    // flipping it into the edit textarea with no click to cause it.
    this.setState(s => ({
      activeCell: raw.length >= 2 ? s.activeCell : null,
      issues: s.issues.map(iss => iss.id === issueId ? settleLinkedRules(iss, effectiveFieldDefs(s.fieldDefs, s.localFieldBindings), this.liveRuleCtx(issueId)) : iss)
    }));
    this.logDerivedChanges(issueId, beforeValues, colId, beforeFieldRefs);
  }
  // Multi-issue linking (Phase 2): commits 2+ newline-separated textarea
  // lines as one combined array-valued entry -- each line is
  // independently re-resolved (even an untouched line from before, per
  // the design's own "every line is independently re-resolved" rule),
  // fetched in parallel, then handed to the one shared commit tail.
  commitIssueFieldMultiEntry(issueId, colId, lines) {
    this.setState({
      activeCell: null, editDraft: '',
      issues: this.state.issues.map(i => i.id === issueId ? { ...i, fieldLoading: { ...(i.fieldLoading || {}), [colId]: true } } : i)
    });
    Promise.all(lines.map(l => this.resolveIssueFieldEntry(l))).then(raw => {
      this.setState(s => ({ issues: s.issues.map(i => i.id === issueId ? { ...i, fieldLoading: { ...(i.fieldLoading || {}), [colId]: false } } : i) }));
      this.commitIssueFieldRawEntries(issueId, colId, raw);
    });
  }
  // Multi-issue linking: popover's x (decision 4: commits immediately,
  // not staged).
  removeIssueFieldEntry(issueId, colId, index) {
    const iss = this.findIssue(issueId);
    if (!iss) return;
    const raw = this.rebuildIssueFieldRawEntries(iss, colId).filter((_, i) => i !== index);
    this.requireAttribution(() => this.commitIssueFieldRawEntries(issueId, colId, raw));
  }
  // Multi-issue linking: the popover's own add-entry footer input
  // (decision 3: same silent-fallback resolution rule as the textarea).
  addIssueFieldEntry(issueId, colId) {
    const draft = (this.state.issuesPopoverDraft || '').trim();
    if (!draft) return;
    this.setState({ issuesPopoverDraft: '' });
    this.requireAttribution(() => {
      this.resolveIssueFieldEntry(draft).then(entry => {
        if (entry === null) return;
        const iss = this.findIssue(issueId);
        if (!iss) return;
        const raw = this.rebuildIssueFieldRawEntries(iss, colId).concat([entry]);
        this.commitIssueFieldRawEntries(issueId, colId, raw);
      });
    });
  }
  // Unified for every text-like field, Title included (colId 'title' is not
  // special-cased) — a resolvable GitHub link always does a fresh (cache-
  // bypassing) fetch on submit; anything else saves as plain text and
  // explicitly clears this field's loading/ref flags, which is what actually
  // fixes the stuck-on-"Loading" bug (previously only the fetch's own
  // success/failure handlers cleared them, so a plain-text commit landing on
  // a field whose loading flag was already stuck true — reachable via the
  // slide-over, which never guarded editing on isLoadingTitle — left it
  // stuck forever).
  commitEdit(issueId, colId) {
    let draft = this.state.editDraft;
    const commitDef = this.state.fieldDefs[colId];
    // Paste-to-resolve linking only applies to type:'issue' fields -- a
    // plain type:'text' field always just commits as (markdown) text,
    // even if the pasted string happens to look like a GitHub/Jira/
    // Salesforce URL, so someone can't end up with a partially-linked
    // column they later can't bind to.
    if (commitDef && commitDef.type === 'issue') {
      // Multi-issue linking: 2+ non-empty newline-separated lines (never
      // for Title -- see the plan's decision #1) diverts to the array
      // commit path entirely, BEFORE the single-entry no-op/ambiguity
      // logic below ever runs. 0 or exactly 1 line falls straight
      // through to that existing logic completely unchanged, using the
      // ORIGINAL raw `draft` (not this split/trimmed/filtered copy) --
      // keeps the common 0/1-entry case byte-identical, whitespace
      // included.
      if (colId !== 'title') {
        const lines = draft.split(/\r\n|\r|\n/).map(l => l.trim()).filter(l => l.length > 0);
        if (lines.length >= 2) { this.requireAttribution(() => this.commitIssueFieldMultiEntry(issueId, colId, lines)); return; }
      }
      // A genuine no-op check BEFORE any paste-match recognition runs --
      // editValueForRef is exactly what populated `draft` in the first
      // place when this field already has a link; if the user changed
      // nothing, draft is still EXACTLY that same string. The match
      // functions below are gated on CURRENT reachability (Tauri runtime
      // + the builtin actually configured), which is a real, live-
      // reported, DESTRUCTIVE bug: if the system that originally
      // resolved this link is no longer configured (e.g. Jira's proxy
      // URL cleared since), re-submitting the unedited text silently
      // fails to re-recognize it as a link at all, falls through to the
      // plain-text branch below, and overwrites the resolved value with
      // the bare key/identifier -- wiping the real fieldRef to null in
      // the process, as a normal signed "field set to X" entry. Checking
      // unchanged-ness directly here, independent of whether a match
      // would currently be recognized, is what actually prevents that.
      const iss0 = this.findIssue(issueId);
      const currentRef0 = iss0 && iss0.fieldRefs && iss0.fieldRefs[colId];
      if (currentRef0 && draft === this.editValueForRef(currentRef0, iss0.values[colId])) { this.cancelEdit(); return; }
      // editValueForRef is what populated `draft` in the first place when
      // this field already has a link -- clicking in and clicking back out
      // with no real edit re-submits the EXACT SAME text, which re-matches
      // here (expected: that's what lets the same link stay editable) and
      // would otherwise unconditionally kick off a real fetch/macro call
      // and the loading-shimmer flicker every single time, even though
      // nothing changed. Live-reported: this made it look like the field
      // was being freshly (re-)linked/bound on every click-in/click-out.
      // sameRef is the same "is this a refresh of what's already there"
      // check applyLinkToField uses internally -- checked here first so a
      // genuine no-op never starts the fetch at all. connectorPickerOpen
      // is the one place ambiguity (2+ matches, now possibly across
      // kinds too -- e.g. two configured Jira instances) surfaces a real
      // UI -- createIssueFromText/classifyBulkPasteLines have no picker
      // and fall through to plain text instead (unchanged precedent).
      const connMatches = this.connectorMatches(draft);
      if (connMatches.length === 1) {
        const iss = this.findIssue(issueId);
        const currentRef = iss && iss.fieldRefs && iss.fieldRefs[colId];
        if (this.sameRef(currentRef, connMatches[0].fetchedVia, connMatches[0].matchedId)) { this.cancelEdit(); return; }
        this.requireAttribution(() => this.applyLinkToField(issueId, colId, connMatches[0]));
        return;
      }
      if (connMatches.length > 1) { this.setState({ connectorPickerOpen: { issueId, colId, matches: connMatches } }); return; }
      const wg = this.wigwagUrlMatch(draft);
      if (wg && this.resolveWigwagProjectId(wg)) { this.requireAttribution(() => this.applyWigwagLinkToField(issueId, colId, wg)); return; }
      draft = this.translateWigwagLinksInText(draft);
    } else if (commitDef && commitDef.type === 'text') {
      draft = this.translateWigwagLinksInText(draft);
    }
    this.commitFieldValue(issueId, colId, draft);
  }
  // The tail of what commitEdit used to do inline once it had a final
  // value to write -- pulled out so bulk Set-field can drive it directly
  // with a value of its own, instead of going through the single shared
  // this.state.editDraft commitEdit reads from.
  commitFieldValue(issueId, colId, value) {
    const fieldLabel = (this.state.fieldDefs[colId] && this.state.fieldDefs[colId].label) || colId;
    const iss0 = this.findIssue(issueId);
    const changed = iss0 && value !== (iss0.values[colId] || '');
    const beforeValues = iss0 ? iss0.values : {};
    // True PRE-settle snapshot, same spirit as beforeValues -- without
    // this, computeDerivedChangeEntries's own beforeFieldRef would read
    // straight off issue.fieldRefs AFTER the settle below has already
    // run (same object, by the time logDerivedChanges calls findIssue
    // again), which trivially always matches a fresh recompute on that
    // SAME already-patched object -- making a stale/missing fieldRef
    // undetectable as "changed," ever, no matter how many times this
    // field is committed. See logDerivedChanges's own call below.
    const beforeFieldRefs = iss0 ? iss0.fieldRefs : {};
    const commit = () => {
      if (changed) {
        this.appendSignedHistory(issueId, {
          text: value ? (fieldLabel + ' set to "' + truncate(value, 60) + '"') : (fieldLabel + ' cleared'),
          field: colId, value, fieldRef: null
        });
      }
      this.setState(s => ({
        activeCell: null,
        issues: s.issues.map(iss => iss.id === issueId ? settleLinkedRules({
          ...iss,
          fieldLoading: iss.fieldLoading ? { ...iss.fieldLoading, [colId]: false } : iss.fieldLoading
        }, effectiveFieldDefs(s.fieldDefs, s.localFieldBindings), this.liveRuleCtx(issueId)) : iss)
      }));
      // Live-reported bug: colId is only excluded here to avoid
      // double-logging/mislabeling ITS OWN change -- correct when
      // `changed` is true (appendSignedHistory just wrote its own
      // dedicated entry above), but when the commit was a no-op
      // (`changed` false, e.g. clicking into a bound field and back out
      // with nothing typed), nothing was written for colId at all -- not
      // the direct entry (skipped, nothing changed) and, with the
      // exclusion, not a derived correction either. That left a bound
      // field with no way to ever persist its own stale/missing fieldRef
      // fixing itself back up: the settle just above corrects it in
      // local render state only, invisible again on the next reload.
      // Only exclude when colId's own entry actually was written.
      this.logDerivedChanges(issueId, beforeValues, changed ? colId : undefined, beforeFieldRefs);
    };
    if (changed) this.requireAttribution(commit); else commit();
  }
  handleEditKey(e, issueId, colId) {
    if (e.key === 'Enter') {
      // Live-reported (Tom): submitting a title edit (outside the slide-
      // over) hands focus back to the add-item box -- goToAddItemInput's
      // own focus() call blurs this input first (same implicit
      // blur-before-focus the ArrowDown bottom-out below already relies
      // on), so the edit still commits via the normal onInputBlur path.
      if (colId === 'title' && this.state.slideOverIssueId !== issueId) this.goToAddItemInput();
      else e.target.blur();
    }
    else if (e.key === 'Escape') { e.stopPropagation(); this.cancelEdit(); }
    else if (e.key === 'ArrowUp' && colId === 'title' && this.state.slideOverIssueId !== issueId && e.target.selectionStart === 0 && e.target.selectionEnd === 0) {
      // Tracker 69502216: Element-style chained walk-up -- a single-line
      // input has no native meaning for ArrowUp at all, so only steal it
      // once the caret is truly collapsed at the start (not mid-text,
      // where ArrowUp staying a no-op is the least surprising thing).
      // Reuses the same _visibleIssueOrder the add-item composer's own
      // first hop (onAddItemKeyDown) walks into -- one row up at a time,
      // landing on the title immediately above the one just edited;
      // autofocus already puts the caret at the end of that row's text
      // (confirmed empirically), so repeating ArrowUp keeps climbing.
      // Scoped out of the slide-over's own title field (single-issue
      // context, no neighbouring row to walk into).
      const order = this._visibleIssueOrder || [];
      const idx = order.indexOf(issueId);
      if (idx > 0) {
        e.preventDefault();
        const prevIssue = this.findIssue(order[idx - 1]);
        if (prevIssue) this.startEdit(order[idx - 1], 'title', this.editValueForRef(prevIssue.fieldRefs && prevIssue.fieldRefs.title, prevIssue.values.title || ''));
      }
    }
    else if (e.key === 'ArrowDown' && colId === 'title' && this.state.slideOverIssueId !== issueId && e.target.selectionStart === e.target.value.length && e.target.selectionEnd === e.target.value.length) {
      // Mirrors the ArrowUp climb above: steals ArrowDown (another native
      // no-op in a single-line input) only once the caret is collapsed at
      // the END -- where autofocus already leaves it after every hop, so
      // repeated bare ArrowDown keeps walking down with no extra
      // navigation needed, unlike the ArrowUp climb which requires
      // explicitly returning to the start each time. Bottoms out by
      // handing focus back to the add-item box, same row order either
      // direction walks.
      const order = this._visibleIssueOrder || [];
      const idx = order.indexOf(issueId);
      if (idx !== -1) {
        e.preventDefault();
        if (idx < order.length - 1) {
          const nextIssue = this.findIssue(order[idx + 1]);
          if (nextIssue) this.startEdit(order[idx + 1], 'title', this.editValueForRef(nextIssue.fieldRefs && nextIssue.fieldRefs.title, nextIssue.values.title || ''));
        } else {
          this.goToAddItemInput();
        }
      }
    }
  }
  // Shared by the ArrowDown-from-bottom-row walk above -- the add-item
  // input is always mounted (addItemOpen only toggles its styling, see
  // onAddItemBlur), so refocusing it is a plain DOM query + .focus(),
  // same idiom as selectFilterSuggestion's own filter-input refocus.
  // Desktop and the widget-embedded layout render two different inputs;
  // only one is ever actually present.
  goToAddItemInput() {
    const input = document.querySelector('[data-testid="add-item-input"]') || document.querySelector('[data-testid="widget-add-item-input"]');
    if (input) input.focus();
    this.setState({ addItemOpen: true });
  }
  // Multiline markdown text fields commit like project notes do (see
  // onDraftKeyDown/saveNoteEdit): plain Enter inserts a newline (falls
  // through to the textarea's own default behavior, not intercepted
  // here), Cmd/Ctrl+Enter commits via the same blur -> commitEdit() path
  // every other field type already uses, Escape cancels.
  handleMarkdownEditKey(e, issueId, colId) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.target.blur(); }
    else if (e.key === 'Escape') { e.stopPropagation(); this.cancelEdit(); }
  }
  // Live-reported (Tom): the multiline-text convention above (plain Enter
  // = newline, Cmd/Ctrl+Enter = commit) tripped him up on the Issues
  // field specifically -- deliberately INVERTED here, scoped to this one
  // field type only: plain Enter commits (same blur -> commitEdit() path).
  // Cmd/Ctrl+Enter must insert a newline, but a textarea's native default
  // action for Enter does NOT fire when a modifier key is held (confirmed
  // empirically -- unlike plain/Shift+Enter, Ctrl/Cmd+Enter inserts
  // nothing at all left to its own devices), so it has to be done by
  // hand via execCommand('insertText', ...) -- the standard trick for
  // "insert text as if typed", which fires a real 'input' event (so
  // onInputChange's own state sync still picks it up) and keeps the
  // caret position and undo stack intact, unlike splicing e.target.value
  // directly. Plain Text fields (Title's description, Mitigation, notes,
  // comments) keep handleMarkdownEditKey's original convention untouched
  // -- this split is Issues-field-only, not an app-wide reversal.
  handleIssuesFieldEditKey(e, issueId, colId) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); document.execCommand('insertText', false, '\n'); }
    else if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
    else if (e.key === 'Escape') { e.stopPropagation(); this.cancelEdit(); }
  }

  // See the comment above computeAnchor(): position:fixed popups need
  // coordinates relative to the nearest transformed ancestor (the
  // slide-over), not the viewport, plus a right-edge clamp. Used by every
  // popup this app renders (field popover, column menu, row menu).
  computeAnchor(el, width) {
    const rect = el.getBoundingClientRect();
    const ancestor = el.closest('[data-testid="slideover"]');
    const origin = ancestor ? ancestor.getBoundingClientRect() : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    const containerWidth = origin.right - origin.left;
    const containerHeight = origin.bottom - origin.top;
    let left = rect.left - origin.left;
    const maxLeft = containerWidth - width - 8;
    if (left > maxLeft) left = Math.max(8, maxLeft);
    const top = rect.top - origin.top;
    const bottom = rect.bottom - origin.top;
    return { left, top, bottom, spaceBelow: containerHeight - bottom, spaceAbove: top, upwardOffsetPx: containerHeight - top + 6 };
  }
  togglePopover(issueId, colId, e, width) {
    const isOpen = this.state.activeCell && this.state.activeCell.issueId === issueId && this.state.activeCell.colId === colId;
    let openUpward = false, anchorLeft = 0, anchorTopPx = 0, anchorBottomPx = 0, spaceBelow = 0, spaceAbove = 0;
    const anchorEl = e && e.target && (e.target.closest('[data-testid="field-cell"]') || e.target.closest('[data-testid="slideover-field"]') || e.target.closest('[data-testid="title-cell"]') || e.currentTarget);
    if (!isOpen && anchorEl && anchorEl.getBoundingClientRect) {
      // Rough estimate of the popover's own height (header + up to ~220px
      // of scrollable option list) — good enough for a flip decision, no
      // need to be exact. Only flips when there's actually more room above
      // than below, not just whenever below is merely tight.
      const a = this.computeAnchor(anchorEl, width || 240);
      const estimatedPopoverHeight = 320;
      openUpward = a.spaceBelow < estimatedPopoverHeight && a.spaceAbove > a.spaceBelow;
      anchorLeft = a.left; anchorTopPx = a.bottom + 6; anchorBottomPx = a.upwardOffsetPx;
      // Live-reported (Tom, widget mode): the flip decision above picks a
      // side but never actually bounds the popover to how much room that
      // side really has -- a genuinely short viewport can still push a
      // tall popover off the opposite edge. Carried through so a
      // consumer (currently just the mini-pills popover) can clamp its
      // own max-height to real available space; harmless/unused by
      // select/multiselect/commentStream's popovers, which don't read it.
      spaceBelow = a.spaceBelow; spaceAbove = a.spaceAbove;
    }
    // popover:true distinguishes this from startEdit's own activeCell
    // (same state field, two meanings) -- only matters for an 'issue'-
    // type field, which (unlike select/multiselect/commentStream) also
    // has its own textarea-editing use of activeCell via buildTextCell's
    // `active` check; without this tag, opening the popover on a 2+-
    // entry field was indistinguishable from "start editing" and the
    // textarea won every time instead of the popover ever showing.
    this.setState({ activeCell: isOpen ? null : { issueId, colId, openUpward, anchorLeft, anchorTopPx, anchorBottomPx, spaceBelow, spaceAbove, popover: true }, optionFilterQuery: '', issuesPopoverDraft: '' });
  }
  selectOption(issueId, colId, optionId) {
    const fieldLabel = (this.state.fieldDefs[colId] && this.state.fieldDefs[colId].label) || colId;
    const iss0 = this.findIssue(issueId);
    const changed = iss0 && iss0.values[colId] !== optionId;
    const opt = changed && (this.state.fieldDefs[colId].options || []).find(o => o.id === optionId);
    const commit = () => {
      this.setState({ activeCell: null });
      if (changed) {
        this.appendSignedHistory(issueId, { text: optionId ? (fieldLabel + ' set to ' + (opt ? opt.label : optionId)) : (fieldLabel + ' cleared'), field: colId, value: optionId });
      }
    };
    if (changed) this.requireAttribution(commit); else commit();
  }
  toggleMultiOption(issueId, colId, optionId) {
    this.requireAttribution(() => {
      const fieldLabel = (this.state.fieldDefs[colId] && this.state.fieldDefs[colId].label) || colId;
      const iss0 = this.findIssue(issueId);
      const cur0 = (iss0 && iss0.values[colId]) || [];
      const adding = !cur0.includes(optionId);
      const next = adding ? [...cur0, optionId] : cur0.filter(x => x !== optionId);
      const opt = (this.state.fieldDefs[colId].options || []).find(o => o.id === optionId);
      const optLabel = opt ? opt.label : optionId;
      this.appendSignedHistory(issueId, { text: fieldLabel + ': ' + (adding ? 'added ' : 'removed ') + optLabel, field: colId, value: next });
    });
  }
  // Bulk Set-field's multiselect path: replaces the whole option-id array
  // in one entry, rather than toggleMultiOption's one-option-at-a-time
  // add/remove -- matches how select/text/date bulk-set all replace the
  // value outright (one mental model across every field type this
  // feature touches).
  setMultiValue(issueId, colId, optionIds) {
    this.requireAttribution(() => {
      const fieldLabel = (this.state.fieldDefs[colId] && this.state.fieldDefs[colId].label) || colId;
      const iss0 = this.findIssue(issueId);
      const cur0 = (iss0 && iss0.values[colId]) || [];
      if (JSON.stringify(cur0) === JSON.stringify(optionIds)) return;
      const labels = optionIds.map(id => { const opt = (this.state.fieldDefs[colId].options || []).find(o => o.id === id); return opt ? opt.label : id; });
      this.appendSignedHistory(issueId, { text: fieldLabel + ' set to ' + (labels.length ? labels.join(', ') : 'none'), field: colId, value: optionIds });
    });
  }

  // The filtered+sorted issue-id order renderVals() last computed rows
  // from -- stashed as a plain instance field (not state) the same way
  // other render-time bookkeeping is (e.g. _lastSortKey), so shift-click
  // ranges and Shift+Up/Down keyboard extension operate on exactly what's
  // currently on screen without duplicating the filter/sort logic.
  currentRowOrderIds() {
    return this._visibleIssueOrder || [];
  }
  effectiveSelectedIds() {
    const visible = new Set(this.currentRowOrderIds());
    return this.state.selectedIssueIds.filter(id => visible.has(id));
  }
  // Selection conventions (the design handoff didn't specify the exact
  // mechanics, so this follows familiar file-manager/mail-client norms):
  // a plain click/x starts a fresh single-row selection and moves the
  // anchor there; shift-click ranges from whatever the anchor currently
  // is WITHOUT moving it, so repeated shift-clicks keep extending or
  // shrinking from the same origin; cmd/ctrl-click toggles just one row
  // without touching the rest, and moves the anchor to it.
  toggleRowSelection(issueId) {
    this.setState(s => {
      const has = s.selectedIssueIds.includes(issueId);
      return {
        selectedIssueIds: has ? s.selectedIssueIds.filter(id => id !== issueId) : s.selectedIssueIds.concat([issueId]),
        focusAnchorId: issueId
      };
    });
  }
  toggleRowSelectionAdditive(issueId) {
    this.toggleRowSelection(issueId);
  }
  selectRowRange(toIssueId) {
    this.setState(s => {
      const orderedIds = this.currentRowOrderIds();
      const fromIssueId = (s.focusAnchorId && orderedIds.includes(s.focusAnchorId)) ? s.focusAnchorId : toIssueId;
      const fromIdx = orderedIds.indexOf(fromIssueId);
      const toIdx = orderedIds.indexOf(toIssueId);
      if (fromIdx === -1 || toIdx === -1) {
        return { selectedIssueIds: s.selectedIssueIds.includes(toIssueId) ? s.selectedIssueIds : s.selectedIssueIds.concat([toIssueId]) };
      }
      const lo = Math.min(fromIdx, toIdx), hi = Math.max(fromIdx, toIdx);
      const rangeIds = orderedIds.slice(lo, hi + 1);
      return { selectedIssueIds: rangeIds };
    });
  }
  toggleHeaderCheckbox() {
    this.setState(s => {
      const orderedIds = this.currentRowOrderIds();
      const allSelected = orderedIds.length > 0 && orderedIds.every(id => s.selectedIssueIds.includes(id));
      return { selectedIssueIds: allSelected ? [] : orderedIds.slice() };
    });
  }
  // Gutter click handler -- the gutter is checkbox-only, so a plain click
  // always toggles; shift/cmd-click range-select/additive-toggle same as
  // everywhere else. Refreshing one row is: check its box, then Refresh
  // in the bulk bar.
  onGutterClick(issueId, e) {
    if (e.shiftKey) { this.selectRowRange(issueId); return; }
    if (e.metaKey || e.ctrlKey) { this.toggleRowSelectionAdditive(issueId); return; }
    this.toggleRowSelection(issueId);
  }
  // tracker issue #99 (fad640df): shift-clicking the checkbox to range-
  // select also triggered the browser's own native "extend text
  // selection to here" gesture, which fires on mousedown -- before our
  // click handler (and its shiftKey check) ever runs -- highlighting the
  // text of every row in between as a side effect. Suppressing it only
  // for the shift-held case leaves a plain click's normal behavior (and
  // any actual text selection elsewhere on the row) untouched.
  onGutterMouseDown(e) {
    if (e.shiftKey) e.preventDefault();
  }
  // tracker issue #104 (29e69c41): pasting a bare URL over a text
  // selection wraps that selection in a markdown link instead of
  // replacing it -- matches the common "paste over selection ->
  // linkify" convention. Reads the pasted text and the field's own
  // native selectionStart/selectionEnd directly off the event target,
  // so this one method works identically on every markdown-capable
  // surface regardless of which state key that field's own draft
  // lives under -- the caller just supplies its existing setter.
  handleMarkdownLinkPaste(e, applyNewValue) {
    const el = e.target;
    if (el.selectionStart === el.selectionEnd) return;
    const pasted = (e.clipboardData || window.clipboardData).getData('text/plain');
    if (!isPastedTextASingleUrl(pasted)) return;
    e.preventDefault();
    applyNewValue(wrapSelectionWithMarkdownLink(el.value, el.selectionStart, el.selectionEnd, pasted.trim()));
  }
  // tracker issue #101 (0b2c30ea): "copy as Markdown" for a linked-issue
  // reference in the slideover. Deliberately NOT touching buildTextCell/
  // buildCell (shared with the main grid, out of scope) -- this reads the
  // already-built cell's own ref fields instead, so it only ever affects
  // the two slideover call sites that use it.
  markdownCopyInfoFor(cell) {
    if (!cell.isRef && !cell.hasRef) return null;
    const hasRealText = cell.displayText && cell.displayText !== '\u2014';
    const text = hasRealText ? cell.displayText : (cell.refLabel || '');
    const url = cell.hasHref ? cell.refHref : null;
    return { text, url };
  }
  copyFieldAsMarkdown = (key, text, url) => {
    const payload = url ? ('[' + text + '](' + url + ')') : text;
    this.writeToClipboard(payload).catch(() => {});
    this.setState({ markdownCopiedKey: key });
    clearTimeout(this._markdownCopyTimer);
    this._markdownCopyTimer = setTimeout(() => {
      this.setState(s => s.markdownCopiedKey === key ? { markdownCopiedKey: null } : {});
    }, 1400);
  };
  // Merges showMarkdownCopy/markdownCopied/onCopyMarkdown into an
  // already-built cell object in place, only when it actually has a ref
  // to copy -- keeps both slideover call sites (title, field grid) to a
  // one-line call instead of repeating this logic twice.
  withMarkdownCopy(cell, key) {
    const info = this.markdownCopyInfoFor(cell);
    if (!info) { cell.showMarkdownCopy = false; return cell; }
    cell.showMarkdownCopy = true;
    cell.markdownCopied = this.state.markdownCopiedKey === key;
    cell.onCopyMarkdown = e => { if (e) e.stopPropagation(); this.copyFieldAsMarkdown(key, info.text, info.url); };
    return cell;
  }
  // 'x' toggles the row at the keyboard focus anchor, defaulting to the
  // first visible row if nothing has been focused yet (a previous click,
  // 'x', or Shift+Up/Down all set the anchor).
  toggleFocusedRowByKeyboard() {
    const orderedIds = this.currentRowOrderIds();
    if (!orderedIds.length) return;
    const targetId = (this.state.focusAnchorId && orderedIds.includes(this.state.focusAnchorId)) ? this.state.focusAnchorId : orderedIds[0];
    this.toggleRowSelection(targetId);
  }
  // Shift+Up/Down: moves the anchor itself one row at a time and unions
  // the newly-reached row into the selection -- deliberately simpler than
  // mouse shift-click's fixed-origin range (documented in the
  // corresponding plan/PR notes): growing a selection this way just keeps
  // adding the next row; reversing direction adds the row on the other
  // side rather than shrinking the far end. Good enough for the
  // "extend by a few rows via keyboard" case this exists for.
  moveFocusAndExtendSelection(direction) {
    const orderedIds = this.currentRowOrderIds();
    if (!orderedIds.length) return;
    const s = this.state;
    const curIdx = s.focusAnchorId ? orderedIds.indexOf(s.focusAnchorId) : -1;
    const fromIdx = curIdx === -1 ? 0 : curIdx;
    const nextIdx = Math.max(0, Math.min(orderedIds.length - 1, fromIdx + direction));
    const nextId = orderedIds[nextIdx];
    this.setState(st => ({
      focusAnchorId: nextId,
      selectedIssueIds: st.selectedIssueIds.includes(nextId) ? st.selectedIssueIds : st.selectedIssueIds.concat([nextId])
    }));
  }
  deleteIssue(issueId) {
    const wasOpen = this.state.slideOverIssueId === issueId;
    this.requireAttribution(() => {
      this.appendSignedHistory(issueId, { text: 'Deleted issue', field: ISSUE_DELETED_FIELD_ID, value: true });
      if (wasOpen) this.setState({ slideOverIssueId: null });
    });
    if (wasOpen) {
      this._issueOpenedViaPush = false;
      if (!this._navigatingFromHistory && this.state.projectId) {
        const hash = '#/project/' + encodeURIComponent(this.state.projectId);
        if (window.location.hash !== hash) history.replaceState(null, '', hash);
      }
    }
  }
  openBulkFieldValuePicker(colId) {
    const def = this.state.fieldDefs[colId];
    const ids = this.state.selectedIssueIds;
    const values = ids.map(id => { const iss = this.findIssue(id); return iss ? iss.values[colId] : undefined; });
    let seedText = '';
    let seedMulti = [];
    if (def.type === 'multiselect') {
      const first = values[0];
      if (Array.isArray(first) && values.every(v => Array.isArray(v) && v.length === first.length && v.every(x => first.includes(x)))) seedMulti = first.slice();
    } else if (def.type === 'text' || def.type === 'date') {
      const first = values[0];
      if (values.every(v => v === first)) seedText = first || '';
    }
    this.setState(s => ({ bulkFieldMenuColId: colId, bulkTextDraft: seedText, bulkMultiDraft: Object.assign({}, s.bulkMultiDraft, { [colId]: seedMulti }) }));
  }
  toggleBulkMultiDraftOption(colId, optionId) {
    this.setState(s => {
      const cur = (s.bulkMultiDraft && s.bulkMultiDraft[colId]) || [];
      const next = cur.includes(optionId) ? cur.filter(x => x !== optionId) : cur.concat([optionId]);
      return { bulkMultiDraft: Object.assign({}, s.bulkMultiDraft, { [colId]: next }) };
    });
  }
  // Builds the standalone (non-per-cell) value picker for whichever field
  // is currently drilled into in the bulk Set-field menu. Select commits
  // immediately on click (matching selectOption's own single-cell
  // convention); multiselect/text/date compose a draft first since
  // there's no single atomic click that fully specifies the value.
  buildBulkValuePicker(colId, def, selectedIssuesFull) {
    const label = def.label;
    const currentValues = selectedIssuesFull.map(iss => iss.values[colId]);
    if (def.type === 'select') {
      const noValueCount = currentValues.filter(v => !v).length;
      // Mirrors the per-cell picker's own "— No value —" entry
      // (buildSelectCell's clearEntry) -- bulk Set-field had no way to
      // clear a select field across a selection at all before this,
      // only ever able to pick a real option.
      const clearOpt = {
        id: null, label: '— No value —', ringFill: 'transparent',
        matchNote: noValueCount > 0 ? (noValueCount + '/' + selectedIssuesFull.length + ' already') : '',
        onSelect: () => this.applyBulkFieldValue(colId, null)
      };
      const options = [clearOpt].concat((def.options || []).map(opt => {
        const matchCount = currentValues.filter(v => v === opt.id).length;
        return {
          id: opt.id, label: opt.label, ringFill: col(opt.color).bg,
          matchNote: matchCount > 0 ? (matchCount + '/' + selectedIssuesFull.length + ' already') : '',
          onSelect: () => this.applyBulkFieldValue(colId, opt.id)
        };
      }));
      return { label, isSelect: true, isMultiselect: false, isText: false, isDate: false, options };
    }
    if (def.type === 'multiselect') {
      const draft = (this.state.bulkMultiDraft && this.state.bulkMultiDraft[colId]) || [];
      const options = (def.options || []).map(opt => {
        const matchCount = currentValues.filter(v => Array.isArray(v) && v.includes(opt.id)).length;
        return {
          id: opt.id, label: opt.label, ringFill: col(opt.color).bg,
          selected: draft.includes(opt.id), checkBg: draft.includes(opt.id) ? 'var(--accent-fill)' : 'transparent',
          matchNote: matchCount > 0 ? (matchCount + '/' + selectedIssuesFull.length + ' already') : '',
          onToggle: () => this.toggleBulkMultiDraftOption(colId, opt.id)
        };
      });
      return { label, isSelect: false, isMultiselect: true, isText: false, isDate: false, options, onApply: () => this.applyBulkFieldValue(colId, draft) };
    }
    if (def.type === 'date') {
      return { label, isSelect: false, isMultiselect: false, isText: false, isDate: true, value: this.state.bulkTextDraft || '',
        onChange: e => this.setState({ bulkTextDraft: e.target.value }), onApply: () => this.applyBulkFieldValue(colId, this.state.bulkTextDraft || '') };
    }
    return { label, isSelect: false, isMultiselect: false, isText: true, isDate: false, value: this.state.bulkTextDraft || '',
      onChange: e => this.setState({ bulkTextDraft: e.target.value }), onApply: () => this.applyBulkFieldValue(colId, this.state.bulkTextDraft || '') };
  }
  // Bulk Set-field's commit path. Locked (rule-derived on at least one
  // selected row) fields never reach here -- the menu disables them --
  // but rows that are individually locked within an otherwise-unlocked
  // field selection are still filtered out defensively. The whole batch
  // goes through exactly one requireAttribution(...) call: the
  // per-issue setters below (selectOption/setMultiValue/commitFieldValue)
  // each call requireAttribution themselves too, but once attribution is
  // already resolved (which it will be, since this outer call resolved
  // it first) those nested calls fall straight through to running
  // synchronously -- see requireAttribution/requireIdentityEmail's own
  // single-slot _pendingAttributionAction/_pendingGatedAction fields,
  // which would otherwise silently drop all but the last queued action
  // if this loop called requireAttribution N times before any of them
  // resolved.
  applyBulkFieldValue(colId, value) {
    const def = this.effectiveDef(colId);
    if (!def) return;
    const ids = this.effectiveSelectedIds().filter(id => !!this.findIssue(id));
    this.requireAttribution(() => {
      for (const issueId of ids) {
        if (def.type === 'select') this.selectOption(issueId, colId, value);
        else if (def.type === 'multiselect') this.setMultiValue(issueId, colId, value);
        else this.commitFieldValue(issueId, colId, value);
      }
    });
    this.setState({ bulkFieldMenuOpen: false, bulkFieldMenuColId: null });
  }
  // refreshRow already refreshes every linked field on one issue,
  // sequentially; this is that same shape (refreshAll's own loop body)
  // scoped to the selection instead of every issue in the project.
  // Tracker #198: "Review" from the header chip/popover -- if the
  // job's project is already active, the gate is just a setState away
  // (and may already be showing, if this job finished while active);
  // otherwise switchProject itself now surfaces a waiting job's gate
  // automatically (see switchProject's own pendingMerge computation),
  // so a plain switch is all that's needed here.
  openRefreshJobReview(projectId) {
    this.setState({ refreshJobsPopoverOpen: false });
    const job = this.state.refreshJobs[projectId];
    if (!job || !job.preparedMerge) return;
    if (projectId === this.state.projectId) this.setState({ pendingMerge: job.preparedMerge });
    else this.switchProject(projectId);
  }
  // Aggregate view model for the global header's job chip + popover --
  // deliberately simple for the multi-job-across-projects case (the
  // handoff itself flagged this as not fully explored visually): while
  // ANY job anywhere is fetching, show one spinner + the summed
  // fraction across all of them; once none are, show a Review
  // affordance (a single job's own "N ready, M failed" if there's only
  // one, else a plain count). The popover always lists every job
  // individually regardless.
  // Live-reported (Tom): the old per-project toggle's "AI access off"
  // muted text next to Project/Send/Receive read as visual clutter in
  // practice -- follows buildHeaderJobChip's own "omit entirely when
  // there's nothing to show" convention instead. wigwag-mcp-spec.md's own
  // open question 5 (recommended): a visible indicator while any project
  // is actually shared, since opening the window is now the thing that
  // turns AI access on at all, globally, not per-project -- shows a live
  // count of currently-shared projects rather than a single project's
  // own expiry, since "shared with AI" is no longer a single-project
  // concept. Clicking it opens Settings > AI Clients, where every client
  // and its shared projects are visible together.
  // v2 (ai_access_improvements.zip): one chip split into two --
  // device-wide "global" pill (titlebar, next to global search) plus a
  // project-specific pill (project header, next to Project/Send/Receive)
  // that only appears when the CURRENTLY OPEN project is itself shared.
  // Co-occurrence rule: when there's exactly one shared project and it's
  // the one open right now, the global pill would say the exact same
  // thing the project pill already does -- suppressed there, shown
  // everywhere else (nothing shared and current shared but others too
  // -> both are self-evidently non-redundant; current not shared but
  // others are -> global only, since there's no project pill to show).
  buildAiGlobalPill() {
    if (!this.isTauriConnectorRuntime() || !this.state.mcpEnabled) return null;
    const nowMs = Date.now();
    const liveGrants = this.state.aiGrants.filter(g => mcpGrantIsLive(g, nowMs));
    if (!liveGrants.length) return null;
    const projectIds = new Set(liveGrants.map(g => g.projectId));
    if (projectIds.size === 1 && liveGrants[0].projectId === this.state.projectId) return null;
    const soonest = liveGrants.slice().sort((a, b) => a.expiresAt - b.expiresAt)[0];
    return {
      clientName: this.aiClientName(soonest.clientId),
      countLabel: projectIds.size + ' project' + (projectIds.size === 1 ? '' : 's'),
      expiryLabel: this.timeLabelFor({ sortKey: soonest.expiresAt }),
      onClick: () => this.setState({ settingsOpen: true, settingsSection: 'aiClients' })
    };
  }
  buildAiProjectPill() {
    if (!this.isTauriConnectorRuntime() || !this.state.mcpEnabled) return null;
    const grant = this.state.aiGrants.find(g => g.projectId === this.state.projectId && mcpGrantIsLive(g, Date.now()));
    if (!grant) return null;
    return {
      clientName: this.aiClientName(grant.clientId),
      expiryLabel: this.timeLabelFor({ sortKey: grant.expiresAt }),
      onClick: this.openProjectAiPanel
    };
  }
  // Opens the project panel straight to its AI access section -- same
  // mechanics as toggleProjectNotes (src/wigwag-app.js:10106), plus
  // seeding the share dialog the same way the section's own nav-click
  // handler does (openShareWithAiDialog -- without this, the dialog's
  // client dropdown silently stays on its stale/empty previous value,
  // the exact bug reported live earlier this session).
  openProjectAiPanel = () => {
    this.openShareWithAiDialog();
    this.setState(s => ({ projectNotesOpen: true, projectNotesVisible: false, projectNoteEditing: false, projectNoteDraft: s.projectNotes, projectPanelSection: 'aiAccess', switcherOpen: false, activeCell: null, activityTab: 'comments' }));
    setTimeout(() => this.setState({ projectNotesVisible: true }), 20);
  };
  buildHeaderJobChip(s) {
    const entries = Object.keys(s.refreshJobs || {}).map(pid => s.refreshJobs[pid]).filter(Boolean);
    if (!entries.length) return null;
    const fetching = entries.filter(j => j.status === 'fetching');
    const completed = entries.filter(j => j.status === 'ready' || j.status === 'partial');
    const isFetching = fetching.length > 0;
    let label;
    if (isFetching) {
      const totalCompleted = fetching.reduce((n, j) => n + j.completed, 0);
      const totalAll = fetching.reduce((n, j) => n + j.total, 0);
      label = totalCompleted + '/' + totalAll;
    } else if (completed.length === 1) {
      const j = completed[0];
      const readyCount = (j.preparedMerge && j.preparedMerge.computed.mergeIssueSummaries.length) || 0;
      label = j.status === 'partial' ? (readyCount + ' ready, ' + j.failedCount + ' failed') : 'Review';
    } else {
      label = 'Review (' + completed.length + ')';
    }
    const rows = entries.map(j => {
      const meta = s.projects.find(p => p.id === j.projectId);
      const name = meta ? meta.name : 'Unknown project';
      let statusText;
      if (j.status === 'fetching') statusText = 'Refreshing ' + j.total + ' issue' + (j.total === 1 ? '' : 's') + ' (' + j.completed + '/' + j.total + ')';
      else if (j.status === 'partial') statusText = ((j.preparedMerge && j.preparedMerge.computed.mergeIssueSummaries.length) || 0) + ' ready, ' + j.failedCount + ' failed';
      else statusText = 'Ready to review';
      const canView = j.status !== 'fetching';
      return {
        projectId: j.projectId, name, statusText, canView,
        cursorStyle: canView ? 'pointer' : 'default',
        onView: canView ? (() => this.openRefreshJobReview(j.projectId)) : undefined
      };
    });
    return {
      isFetching, label, anyRateLimited: fetching.some(j => j.rateLimited),
      popoverOpen: s.refreshJobsPopoverOpen,
      onToggle: () => this.setState(st => ({ refreshJobsPopoverOpen: !st.refreshJobsPopoverOpen })),
      rows
    };
  }
  async bulkRefreshSelected() {
    if (ROOM_MODE_CAPABILITIES) return; // connector-backed (Jira/Salesforce/custom) refresh needs the Tauri keychain+macro runtime, unreachable in widget mode
    const ids = this.effectiveSelectedIds();
    // Tracker #198: exactly 1 row is still quick enough to just apply
    // directly, same shape as always (now retry/timeout-wrapped via the
    // Stage 1/2 changes to applyGithubLinkToField/applyConnectorLinkToField)
    // -- nothing worth pausing to review for one row. 2+ rows stage a
    // job first (stageRefreshJob): nothing in
    // the grid changes until every row has resolved or been excluded,
    // then the existing merge gate takes over unmodified.
    if (ids.length === 1) {
      const result = await this.refreshRow(ids[0]);
      if (!result) return;
      const iss = this.findIssue(result.id);
      const lines = (result.fields || []).map(fieldRow => {
        const entry = iss && iss.fields[fieldRow.field] && (iss.fields[fieldRow.field].history || []).find(h => h.id === fieldRow.resultEntryId);
        return entry ? JSON.stringify({ type: 'entry', issueId: result.id, ...entry }) : null;
      }).filter(Boolean);
      const recordsBody = lines.join('\n');
      const s = this.state;
      const meta = s.projects.find(m => m.id === s.projectId);
      const envelope = await buildExportEnvelope({
        exportedBy: s.identityEmail || '', exportedAt: new Date().toISOString(),
        project: meta ? meta.name : undefined, tracker: 'Issues', recordsBody,
        publicKeyJwk: s.identityPublicKeyJwk, privateKeyJwk: s.identityPrivateKeyJwk
      });
      const { hashValid, sigValid } = await verifyExportEnvelope(envelope, recordsBody);
      const provenance = classifyExportProvenance({ envelope, hashValid, sigValid, senderTrust: null });
      const fingerprint = (envelope.sig && envelope.sig.pubKeyJwk) ? await fingerprintPublicKey(envelope.sig.pubKeyJwk) : null;
      this.recordMergeLog({ kind: 'refresh', envelope, provenance, fingerprint }, [result]);
      return;
    }
    this.stageRefreshJob(this.state.projectId, ids);
  }
  // Broadcasts this project's current refresh-job state (or its
  // absence, once removed) to every other open tab, regardless of which
  // project is active there -- the header chip has to reflect every
  // job, everywhere (confirmed: the existing doc-saved/merge-log-
  // appended channel types are insufficient for this, see tracker #198's
  // plan).
  broadcastRefreshJob(projectId) {
    if (ROOM_MODE_CAPABILITIES) return;
    this._docSyncChannel.postMessage({ type: 'refresh-job-updated', projectId, job: this.state.refreshJobs[projectId] || null });
  }
  // Tracker #198: fetches and computes an entire 2+-row refresh into an
  // in-memory job BEFORE touching anything live -- nothing in this
  // project's stored doc (or this.state, if it happens to be the active
  // project) changes until the user confirms the resulting merge gate.
  // Survives navigating away: reads/writes only via docStore +
  // state.refreshJobs, never this.state.issues directly, and
  // state.refreshJobs is deliberately excluded from switchProject's
  // reset (same precedent as globalSearchOpen/Query/Index).
  async stageRefreshJob(projectId, issueIds) {
    const doc = await docStore.getDoc(projectId);
    if (!doc) return;
    const { fieldDefs: hydratedFieldDefs, projectHistory: hydratedProjectHistory, projectNotes: hydratedProjectNotes } = hydrateProject(doc.fieldDefs, doc.projectHistory || [], doc.projectNotes || '');
    const hydratedIssues = doc.issues.map(iss => hydrateIssue(iss, hydratedFieldDefs));
    const issuesById = {};
    hydratedIssues.forEach(iss => { issuesById[iss.id] = iss; });
    const localFieldBindings = projectId === this.state.projectId ? this.state.localFieldBindings : this.localFieldBindingsFor(projectId);
    const fieldDefsForRules = effectiveFieldDefs(hydratedFieldDefs, localFieldBindings);
    const jobId = 'rj_' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2));
    this.setState(s => ({ refreshJobs: { ...s.refreshJobs, [projectId]: {
      id: jobId, projectId, status: 'fetching', total: issueIds.length, completed: 0, rateLimited: false, rows: {}
    } } }));
    this.broadcastRefreshJob(projectId);
    const succeeded = [];
    let failedCount = 0;
    for (const issueId of issueIds) {
      const issue = issuesById[issueId];
      if (!issue) continue;
      const onRetry = () => this.setState(s => {
        const job = s.refreshJobs[projectId];
        if (!job) return null;
        return { refreshJobs: { ...s.refreshJobs, [projectId]: { ...job, rateLimited: true } } };
      });
      const result = await this.stageRefreshRow(issue, fieldDefsForRules, onRetry);
      if (result && result.failed) failedCount++;
      else if (result) succeeded.push(result);
      this.setState(s => {
        const job = s.refreshJobs[projectId];
        if (!job) return null;
        return { refreshJobs: { ...s.refreshJobs, [projectId]: {
          ...job, completed: job.completed + 1, rateLimited: false,
          rows: { ...job.rows, [issueId]: (result && result.failed) ? { status: 'failed', errorText: result.errorText } : { status: 'done' } }
        } } };
      });
      this.broadcastRefreshJob(projectId);
    }
    const mergeIssueSummaries = succeeded.map(r => ({ id: r.id, fields: r.entries.map(e => ({ field: e.field, preMergeLocalEntryId: e.preMergeLocalEntryId, resultEntryId: null, value: e.value })) }));
    const proseMergeEntries = {};
    succeeded.forEach(r => { proseMergeEntries[r.id] = r.entries.map(e => ({ colId: e.field, text: e.text, value: e.value, fieldRef: e.fieldRef, origin: e.origin })); });
    const lines = [];
    succeeded.forEach(r => r.entries.forEach(e => lines.push(JSON.stringify({ type: 'entry', issueId: r.id, field: e.field, text: e.text, value: e.value }))));
    const recordsBody = lines.join('\n');
    const s0 = this.state;
    const meta = s0.projects.find(m => m.id === projectId);
    const envelope = await buildExportEnvelope({
      exportedBy: s0.identityEmail || '', exportedAt: new Date().toISOString(),
      project: meta ? meta.name : undefined, tracker: 'Issues', recordsBody,
      publicKeyJwk: s0.identityPublicKeyJwk, privateKeyJwk: s0.identityPrivateKeyJwk
    });
    const { hashValid, sigValid } = await verifyExportEnvelope(envelope, recordsBody);
    const provenance = classifyExportProvenance({ envelope, hashValid, sigValid, senderTrust: null });
    const fingerprint = (envelope.sig && envelope.sig.pubKeyJwk) ? await fingerprintPublicKey(envelope.sig.pubKeyJwk) : null;
    const preparedMerge = {
      parsed: { issues: [] },
      inboundInfo: { kind: 'refresh', envelope, provenance, fingerprint },
      computed: {
        mergedIssues: hydratedIssues, notices: {}, proseMergeEntries, mergeIssueSummaries,
        notesMergeEntries: [], notesChanged: false, commentsChanged: false
      }
    };
    this.setState(s => {
      const job = s.refreshJobs[projectId];
      if (!job) return null;
      const nextJob = { ...job, status: failedCount ? 'partial' : 'ready', rateLimited: false, preparedMerge, failedCount };
      const patch = { refreshJobs: { ...s.refreshJobs, [projectId]: nextJob } };
      if (s.projectId === projectId) patch.pendingMerge = preparedMerge;
      return patch;
    });
    this.broadcastRefreshJob(projectId);
  }
  // Matches single-delete exactly (same confirm copy/pattern, no history
  // entry either way) -- just batched into one setState instead of N.
  bulkDeleteSelected() {
    const ids = this.effectiveSelectedIds();
    if (!ids.length) return;
    this.confirmAction('Delete ' + ids.length + ' issue' + (ids.length === 1 ? '' : 's') + '? This can\'t be undone.', () => {
      this.requireAttribution(() => {
        const idSet = new Set(ids);
        ids.forEach(id => this.appendSignedHistory(id, { text: 'Deleted issue', field: ISSUE_DELETED_FIELD_ID, value: true }));
        this.setState(s => ({
          slideOverIssueId: idSet.has(s.slideOverIssueId) ? null : s.slideOverIssueId,
          selectedIssueIds: []
        }));
      });
    }, 'Delete');
  }
  buildDefaultValues() {
    const values = {};
    for (const id in this.state.fieldDefs) {
      if (id === 'title') continue;
      const def = this.state.fieldDefs[id];
      values[id] = def.type === 'multiselect' ? [] : (def.type === 'text' || def.type === 'issue' ? '' : null);
    }
    return values;
  }
  // Tracker #191: the actual per-line match/create logic, shared by
  // single-paste (addIssue, below) and bulk-paste (confirmBulkPaste) --
  // deliberately has NO requireAttribution of its own, so a caller
  // creating many rows at once can gate attribution exactly once for the
  // whole batch rather than once per row.
  createIssueFromText(text) {
    const trimmed = (text || '').trim();
    if (!trimmed) return;
    const connMatches = this.connectorMatches(trimmed);
    const conn = connMatches.length === 1 ? connMatches[0] : null; // ambiguous (>1) deliberately falls through to plain text -- no picker UI exists in this flow
    const wgParsed = !conn && this.wigwagUrlMatch(trimmed);
    const wg = wgParsed && this.resolveWigwagProjectId(wgParsed) ? wgParsed : null;
    const match = conn || null;
    const id = crypto.randomUUID ? crypto.randomUUID() : 'i-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    this.setState(s => {
      const values = this.buildDefaultValues();
      values.title = match ? 'Fetching…' : (wg ? this.resolveWigwagRef(wg).label : trimmed);
      return {
        addItemOpen: true, addItemDraft: '',
        issues: [...s.issues, { id, fieldRefs: {}, fieldLoading: {}, values, fields: {} }]
      };
    });
    requestAnimationFrame(() => {
      const el = document.querySelector('[data-testid="table-scroll-wrap"]');
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    });
    // Format v2: no more value-less "Created" narrative entry (see
    // docs/FORMAT_V2.md) -- created/updated are 100% derivable from the
    // min/max sortKey across every field's own history, so whichever
    // entry gets written first below (the title set, or a fresh link)
    // IS the issue's creation marker, with nothing extra to log.
    // Manual row order (tracker 1e575643): rank it at the bottom NOW, in
    // creation order -- see newIssueRankKey for why the first real entry
    // (written only after a linked fetch resolves) can't stand in for it.
    this.appendSignedHistory(id, { field: RANK_FIELD_ID, value: newIssueRankKey(this.nextSortKey()) });
    if (match) this.applyLinkToField(id, 'title', match);
    else if (wg) this.applyWigwagLinkToField(id, 'title', wg);
    else this.appendSignedHistory(id, { text: 'Title set to "' + truncate(trimmed, 60) + '"', field: 'title', value: trimmed });
    for (const colId in this.state.fieldDefs) {
      if (colId === 'title') continue;
      const fdef = this.state.fieldDefs[colId];
      if (!fdef.defaultValue) continue;
      const fieldLabel = fdef.label || colId;
      if (fdef.type === 'select') {
        const opt = (fdef.options || []).find(o => o.id === fdef.defaultValue);
        this.appendSignedHistory(id, { text: fieldLabel + ' defaulted to ' + (opt ? opt.label : fdef.defaultValue), field: colId, value: fdef.defaultValue });
      } else {
        this.appendSignedHistory(id, { text: fieldLabel + ' defaulted to "' + truncate(fdef.defaultValue, 60) + '"', field: colId, value: fdef.defaultValue });
      }
    }
  }
  addIssue = (text) => {
    this.requireAttribution(() => this.createIssueFromText(text));
  };
  // Tracker #191: cross-system ref equality for duplicate detection --
  // delegates to sameRef (normalizeRef + fetchedVia/matchedId compare)
  // for every github/jira/salesforce/connector match. wigwag refs stay
  // out of scope for the fieldRef-shape unification (see the plan's own
  // "explicitly out of scope" section), so they keep their own, separate
  // equality here.
  sameWigwagRef(ref, projectId, issueId) {
    return !!ref && ref.system === 'wigwag' && ref.projectId === projectId && (ref.issueId || null) === (issueId || null);
  }
  // Same precedence/parsing as createIssueFromText, plus duplicate
  // detection against (a) every existing issue's already-hydrated
  // fieldRefs (any column, not just title -- a ref could be bound to a
  // different field) or exact title text, and (b) anything already
  // accepted EARLIER in this same paste (seenMatches/seenWigwag/
  // seenTitles) -- so an accidental repeated line within one paste only
  // ever creates one row, not two, same as it would if it existed as a
  // real prior row.
  classifyBulkPasteLines(lines, s) {
    const seenMatches = [];
    const seenWigwag = [];
    const seenTitles = [];
    return lines.map(text => {
      const trimmed = (text || '').trim();
      // Same connectorMatches-then-wigwag order as createIssueFromText;
      // ambiguous (2+) matches fall through to unlinked, same as that
      // function (no picker UI in this flow).
      const connMatches = this.connectorMatches(trimmed);
      const conn = connMatches.length === 1 ? connMatches[0] : null;
      const wgParsed = !conn && this.wigwagUrlMatch(trimmed);
      const wg = wgParsed && this.resolveWigwagProjectId(wgParsed) ? wgParsed : null;
      const match = conn || null;
      let duplicate;
      if (match) {
        duplicate = s.issues.some(iss => Object.values(iss.fieldRefs || {}).some(r => this.sameRef(r, match.fetchedVia, match.matchedId)))
          || seenMatches.some(m => m.fetchedVia === match.fetchedVia && JSON.stringify(m.matchedId) === JSON.stringify(match.matchedId));
        if (!duplicate) seenMatches.push(match);
      } else if (wg) {
        const wgProjectId = this.resolveWigwagProjectId(wg);
        const wgIssueId = wg.issueId || null;
        duplicate = s.issues.some(iss => Object.values(iss.fieldRefs || {}).some(r => this.sameWigwagRef(r, wgProjectId, wgIssueId)))
          || seenWigwag.some(w => w.projectId === wgProjectId && w.issueId === wgIssueId);
        if (!duplicate) seenWigwag.push({ projectId: wgProjectId, issueId: wgIssueId });
      } else {
        duplicate = s.issues.some(iss => iss.values && iss.values.title === trimmed) || seenTitles.includes(trimmed);
        if (!duplicate) seenTitles.push(trimmed);
      }
      return { text: trimmed, linked: !!(match || wg), duplicate };
    });
  }
  buildBulkPasteViewModel(s) {
    if (!s.bulkPasteLines) return null;
    const classified = this.classifyBulkPasteLines(s.bulkPasteLines, s);
    const linked = classified.filter(c => c.linked && !c.duplicate);
    const unlinked = classified.filter(c => !c.linked && !c.duplicate);
    const duplicates = classified.filter(c => c.duplicate);
    const totalToAdd = linked.length + unlinked.length;
    const n = s.bulkPasteLines.length;
    return {
      lineCount: n,
      lineCountLabel: n + ' line' + (n === 1 ? '' : 's') + ' pasted',
      rawLines: s.bulkPasteLines,
      reviewOpen: s.bulkPasteReviewOpen,
      linkedCount: linked.length, unlinkedCount: unlinked.length, duplicateCount: duplicates.length,
      linkedCountLabel: linked.length + ' will be added, linked',
      unlinkedCountLabel: unlinked.length + ' will be added, unlinked',
      linkedListToggleLabel: s.bulkPasteShowLinkedList ? 'Hide list' : 'Show list',
      unlinkedListToggleLabel: s.bulkPasteShowUnlinkedList ? 'Hide list' : 'Show list',
      duplicateCountLabel: duplicates.length + ' skipped — already in this project',
      showLinkedList: s.bulkPasteShowLinkedList,
      showUnlinkedList: s.bulkPasteShowUnlinkedList,
      linkedLines: linked.map(c => c.text),
      unlinkedLines: unlinked.map(c => c.text),
      duplicateSummary: duplicates.map(c => c.text).join(', '),
      totalToAdd,
      confirmLabel: 'Add ' + totalToAdd + ' issue' + (totalToAdd === 1 ? '' : 's'),
      widgetSummaryLabel: n + ' line' + (n === 1 ? '' : 's') + ' pasted · ' + linked.length + ' linked · ' + unlinked.length + ' unlinked · ' + duplicates.length + ' duplicate' + (duplicates.length === 1 ? '' : 's'),
      onReview: () => this.setState({ bulkPasteReviewOpen: true }),
      onToggleLinkedList: () => this.setState(st => ({ bulkPasteShowLinkedList: !st.bulkPasteShowLinkedList })),
      onToggleUnlinkedList: () => this.setState(st => ({ bulkPasteShowUnlinkedList: !st.bulkPasteShowUnlinkedList })),
      onCancel: () => this.cancelBulkPaste(),
      onConfirm: () => this.confirmBulkPaste()
    };
  }
  onAddItemPaste = (e) => {
    const text = (e.clipboardData || window.clipboardData).getData('text');
    const lines = text.split(/\r\n|\r|\n/).map(l => l.trim()).filter(l => l.length > 0);
    if (lines.length > 1) {
      e.preventDefault();
      this.setState({ bulkPasteLines: lines, addItemDraft: '', bulkPasteReviewOpen: false, bulkPasteShowLinkedList: false, bulkPasteShowUnlinkedList: false });
    }
  };
  cancelBulkPaste() {
    this.setState({ bulkPasteLines: null, bulkPasteReviewOpen: false, bulkPasteShowLinkedList: false, bulkPasteShowUnlinkedList: false, bulkSummaryOpen: false });
  }
  confirmBulkPaste() {
    const s = this.state;
    const lines = s.bulkPasteLines || [];
    const classified = this.classifyBulkPasteLines(lines, s);
    const toCreate = classified.filter(c => !c.duplicate).map(c => c.text);
    this.requireAttribution(() => { toCreate.forEach(text => this.createIssueFromText(text)); });
    this.cancelBulkPaste();
  }
  // 6th computeAnchor() call site (column menu/title menu/add-field/bulk-
  // field menu/filter-suggest are the other 5) -- same pattern: toggle,
  // compute geometry, pick flip-upward + max-height when it's open.
  toggleBulkSummaryPopover = (e) => {
    e.stopPropagation();
    const willOpen = !this.state.bulkSummaryOpen;
    if (!willOpen) { this.setState({ bulkSummaryOpen: false }); return; }
    const a = this.computeAnchor(e.currentTarget, 260);
    const openUpward = a.spaceBelow < 280 && a.spaceAbove > a.spaceBelow;
    const maxHeightPx = Math.max(120, (openUpward ? a.spaceAbove : a.spaceBelow) - 8);
    this.setState({ bulkSummaryOpen: true, bulkSummaryAnchorLeft: a.left, bulkSummaryAnchorTopPx: a.top, bulkSummaryAnchorBottomPx: a.upwardOffsetPx, bulkSummaryOpenUpward: openUpward, bulkSummaryMaxHeightPx: maxHeightPx });
  };
  onAddItemBoxClick = () => { if (!this.state.addItemOpen) this.setState({ addItemOpen: true }); };
  onAddItemPlusClick = (e) => {
    e.stopPropagation();
    if (this.state.addItemOpen) this.addIssue(this.state.addItemDraft);
    else this.setState({ addItemOpen: true });
  };
  onAddItemKeyDown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); this.addIssue(this.state.addItemDraft); }
    else if (e.key === 'Escape') { e.stopPropagation(); this.setState({ addItemOpen: false, addItemDraft: '' }); }
    else if (e.key === 'ArrowUp') {
      // Live-reported (Tom): with text typed into the draft, a bare
      // ArrowUp should behave like it would in any text input -- home the
      // caret to the start -- NOT immediately steal focus into the last
      // issue. Only a caret already collapsed at position 0 (trivially
      // true for an empty draft too, so the original "jump straight away"
      // behavior is unchanged there) falls through to the jump below;
      // same caret-at-start gate handleEditKey's own ArrowUp climb uses.
      const atStart = e.target.selectionStart === 0 && e.target.selectionEnd === 0;
      if (!atStart) { e.preventDefault(); e.target.setSelectionRange(0, 0); return; }
      // Tracker 69502216: jump straight into editing the bottommost
      // (last-displayed, respecting the current sort/filter) issue's
      // title, same row order _visibleIssueOrder already tracks for
      // bulk-select range math -- the add-item draft itself is left
      // untouched (onAddItemBlur's own rule already decides whether the
      // box stays open once focus leaves it).
      const order = this._visibleIssueOrder || [];
      const lastId = order[order.length - 1];
      if (lastId) {
        e.preventDefault();
        const iss = this.findIssue(lastId);
        if (iss) this.startEdit(lastId, 'title', this.editValueForRef(iss.fieldRefs && iss.fieldRefs.title, iss.values.title || ''));
      }
    }
  };
  onAddItemBlur = () => { if (!this.state.addItemDraft.trim()) this.setState({ addItemOpen: false }); };

  openSlideOver(issueId) {
    if (this.state.slideOverIssueId === issueId && this.state.slideOverVisible) return;
    this.setState({ slideOverIssueId: issueId, slideOverVisible: false, activeCell: null, editingCommentFieldId: null, editingCommentId: null, editCommentDraft: '', slideOverCopyLinkLabel: 'Copy link', issueJsonViewOpen: false, issueJsonCopyLabel: 'Copy JSON', activityTab: 'comments' });
    setTimeout(() => this.setState({ slideOverVisible: true }), 20);
    this.markCommentsRead(issueId);
    if (!this._navigatingFromHistory && this.state.projectId) {
      const hash = '#/project/' + encodeURIComponent(this.state.projectId) + '/issue/' + encodeURIComponent(issueId);
      if (window.location.hash !== hash) { history.pushState(null, '', hash); this._issueOpenedViaPush = true; }
    }
  }
  // Tracker: the Tauri desktop app's webview never implements the web
  // Notification API's own native permission prompt (no host-side glue for
  // it was ever wired up), so Notification.permission just reports
  // 'denied' forever with no UI to ever change it -- there's no "this
  // page" to go allow notifications for, unlike a real browser tab. These
  // three helpers are the one place that branches on which backend is
  // live; every other call site below just reads this.state.
  // notificationPermission and calls these, same for either platform.
  // Auto-update (tracker #205) -- Tauri desktop only, no web equivalent
  // (there's nothing analogous to self-replace a page in a browser tab).
  isTauriUpdaterRuntime = () => !!(window.__TAURI__ && window.__TAURI__.updater);
  checkForUpdate = async () => {
    if (!this.isTauriUpdaterRuntime()) return;
    this.setState({ updateCheckState: 'checking', updatePhase: 'idle', updateError: '' });
    try {
      const update = await window.__TAURI__.updater.check();
      if (update) {
        this.setState({ updateCheckState: 'available', pendingUpdate: update, updateInfo: { version: update.version, body: update.body || '' }, updateDismissed: false });
      } else {
        this.setState({ updateCheckState: 'none', pendingUpdate: null, updateInfo: null });
      }
    } catch (e) {
      console.warn('[tracker] update check failed:', e);
      this.setState({ updateCheckState: 'error', updateError: e.message || String(e) });
    }
  };
  confirmUpdate = async () => {
    if (!this.state.pendingUpdate) return;
    this.setState({ updatePhase: 'downloading' });
    try {
      await this.state.pendingUpdate.downloadAndInstall();
      this.setState({ updatePhase: 'installing' });
      await window.__TAURI__.process.relaunch();
    } catch (e) {
      console.warn('[tracker] update install failed:', e);
      this.setState({ updatePhase: 'error', updateError: e.message || String(e) });
    }
  };
  dismissUpdate = () => this.setState({ updateDismissed: true });
  isTauriNotificationRuntime = () => !!(window.__TAURI__ && window.__TAURI__.notification);
  isTauriWindowedRuntime = () => !!(window.__TAURI__ && window.__TAURI__.window);
  isTauriMacOS = () => /Mac/.test(navigator.platform || navigator.userAgent || '');
  onWindowMinimize = () => window.__TAURI__.window.getCurrentWindow().minimize();
  onWindowToggleMaximize = () => window.__TAURI__.window.getCurrentWindow().toggleMaximize();
  onWindowClose = () => window.__TAURI__.window.getCurrentWindow().close();
  // Multiple independent windows, same data (tracker: "look at two
  // projects simultaneously/on different desktops"). The new window
  // boots straight into the existing #/project/<id> deep-link route
  // (resolveDeepLinkFromHash), which already calls switchProject/
  // switchIdentity -- no new boot-time logic needed here, this just
  // asks Rust to create the window at that URL. open_project_window is
  // a real Rust command (src-tauri/src/main.rs), not the JS-exposed
  // window.__TAURI__.window.WebviewWindow constructor, so no window-
  // create ACL permission is needed on this side.
  openProjectInNewWindow = (projectId, projectName) => {
    window.__TAURI__.core.invoke('open_project_window', { projectId, projectName })
      .catch(err => window.alert('Could not open a new window: ' + err.message));
  };
  checkNotificationPermission = async () => {
    if (this.isTauriNotificationRuntime()) {
      const granted = await window.__TAURI__.notification.isPermissionGranted();
      return granted ? 'granted' : 'default';
    }
    if (!window.Notification) return 'unsupported';
    return Notification.permission;
  };
  requestNotificationPermission = () => {
    if (this.isTauriNotificationRuntime()) return window.__TAURI__.notification.requestPermission();
    if (!window.Notification) return Promise.resolve('unsupported');
    return Notification.requestPermission();
  };
  // onClick/tag are web-Notification-only (Tauri's basic sendNotification
  // has no per-call click callback) -- a Tauri notification still fires,
  // it just can't focus the window and jump to the issue on click yet.
  fireNotification = ({ title, body, tag, onClick }) => {
    if (this.isTauriNotificationRuntime()) { window.__TAURI__.notification.sendNotification({ title, body }); return; }
    const n = new Notification(title, { body, tag });
    if (onClick) n.onclick = () => { window.focus(); onClick(); n.close(); };
  };
  toggleMentionNotifications = () => {
    if (this.state.mentionNotificationsEnabled) {
      try { localStorage.setItem(MENTION_NOTIFICATIONS_KEY, '0'); } catch (e) {}
      this.setState({ mentionNotificationsEnabled: false });
      return;
    }
    if (this.state.notificationPermission === 'unsupported') return;
    if (this.state.notificationPermission === 'denied') return;
    this.requestNotificationPermission().then(perm => {
      this.setState({ notificationPermission: perm });
      if (perm !== 'granted') return;
      this.seedNotifiedMentions();
      try { localStorage.setItem(MENTION_NOTIFICATIONS_KEY, '1'); } catch (e) {}
      this.setState({ mentionNotificationsEnabled: true });
    });
  };
  sendTestNotification = () => {
    if (this.state.notificationPermission === 'unsupported') { this.setState({ testNotificationResult: 'unsupported' }); return; }
    const fire = () => {
      try {
        this.fireNotification({ title: 'Test notification from wigwag', body: "If you can see this, notifications are working end to end." });
        this.setState({ testNotificationResult: 'sent' });
      } catch (e) {
        console.warn('[tracker] test notification failed to fire:', e);
        this.setState({ testNotificationResult: 'error', testNotificationError: e.message });
      }
    };
    if (this.state.notificationPermission === 'granted') { fire(); return; }
    if (this.state.notificationPermission === 'denied') { this.setState({ testNotificationResult: 'denied' }); return; }
    this.requestNotificationPermission().then(perm => {
      this.setState({ notificationPermission: perm });
      if (perm === 'granted') fire();
      else this.setState({ testNotificationResult: 'denied' });
    });
  };
  // Subscribes this device to Web Push via a self-hosted push-relay.js (see
  // that file's own header comment) -- tracker issue #72 (67fa1ba2). Unlike
  // sendTestNotification/checkForNewMentions (a same-tab Notification, only
  // fires while this tab is open), this survives the app being fully
  // closed, at the cost of needing that separate relay process running.
  enablePushNotifications = async () => {
    this.setState({ pushNotificationsStatus: 'subscribing', pushNotificationsError: '' });
    try {
      if (!window.Notification || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        throw new Error('This browser does not support push notifications.');
      }
      // iOS specifically only grants Web Push to a page already added to the
      // home screen (Settings > Share > Add to Home Screen), never a plain
      // Safari tab -- matches.standalone is Safari's own (non-standard,
      // pre-dating the Manifest spec) way of exposing that same fact.
      const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
      if (!isStandalone) {
        throw new Error('Add wigwag to your home screen first (iOS: Share > Add to Home Screen), then open it from there and try again.');
      }
      const relayUrl = (this.state.pushRelayUrl || '').trim();
      if (!relayUrl) throw new Error('Set a push relay URL above first.');
      const email = (this.state.identityEmail || '').trim();
      if (!email) throw new Error('Set your identity email first -- see Settings > Identity.');
      const perm = await Notification.requestPermission();
      this.setState({ notificationPermission: perm });
      if (perm !== 'granted') throw new Error('Notification permission was not granted.');
      const reg = await navigator.serviceWorker.register('sw.js');
      await navigator.serviceWorker.ready;
      const keyRes = await fetch(relayUrl.replace(/\/$/, '') + '/vapid-public-key', {
        headers: { 'X-Wigwag-Proxy-Secret': this.state.pushRelaySecret || '' }
      });
      if (!keyRes.ok) throw new Error('Could not reach the push relay at ' + relayUrl + ' (HTTP ' + keyRes.status + ').');
      const { publicKey } = await keyRes.json();
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(publicKey) });
      const subRes = await fetch(relayUrl.replace(/\/$/, '') + '/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Wigwag-Proxy-Secret': this.state.pushRelaySecret || '' },
        body: JSON.stringify({
          email,
          subscription: sub.toJSON(),
          repo: this.state.githubRepo,
          path: this.state.githubRepoPath,
          branch: this.state.githubRepoBranch,
          origin: location.href.replace(/#.*$/, '')
        })
      });
      if (!subRes.ok) throw new Error('Push relay rejected the subscription (HTTP ' + subRes.status + ').');
      this.setState({ pushNotificationsStatus: 'subscribed' });
      this.syncIssueSubscriptionsToRelay();
    } catch (e) {
      console.warn('[tracker] enabling push notifications failed:', e);
      this.setState({ pushNotificationsStatus: 'error', pushNotificationsError: e.message });
    }
  };
  // Marks every mention that already exists right now as notified, without
  // firing anything -- run once, right as notifications are switched on,
  // so the backlog of mentions that predate enabling them doesn't all fire
  // at once the next time checkForNewMentions() runs.
  seedNotifiedMentions = () => {
    const email = this.state.identityEmail;
    if (!email) return;
    const ids = [];
    for (const iss of this.state.issues) {
      for (const c of this.allCommentStreamEntries(iss)) {
        if (c.redacted || !c.text || (c.actor && c.actor === email)) continue;
        if (textMentionsEmail(c.text, email)) ids.push(c.id);
      }
    }
    this.markMentionsNotified(ids);
  };
  loadNotifiedMentionIds = () => {
    try { return new Set(JSON.parse(localStorage.getItem(NOTIFIED_MENTIONS_KEY) || '[]')); } catch (e) { return new Set(); }
  };
  markMentionsNotified = (ids) => {
    if (!ids.length) return;
    try {
      const existing = JSON.parse(localStorage.getItem(NOTIFIED_MENTIONS_KEY) || '[]');
      const merged = existing.concat(ids);
      localStorage.setItem(NOTIFIED_MENTIONS_KEY, JSON.stringify(merged.slice(Math.max(0, merged.length - NOTIFIED_MENTIONS_CAP))));
    } catch (e) {}
  };
  // Project-level comments don't currently flow through the merge path at
  // all (startMerge/applyMergedIssues never reads parsed.projectComments;
  // it's only ever wholesale-replaced on connect/reconnect), so there's
  // nothing for this to sweep there yet. Out of scope for #65; would need
  // its own union-by-key merge first.
  //
  // Deliberately a full sweep of every current comment rather than a
  // before/after diff of one specific merge: NOTIFIED_MENTIONS_KEY already
  // dedups anything already told to the user, which means this is safe (and
  // cheap -- a no-op past the dedup check) to call from *every* place new
  // comments can land, not just the one background-poll call site a
  // before/after diff would have had to be threaded through individually.
  // issues defaults to current state; callers merging in fresh data pass
  // the merged list directly so this doesn't have to wait for setState to
  // flush first.
  checkForNewMentions = (issues) => {
    const email = this.state.identityEmail;
    if (!email || !this.state.mentionNotificationsEnabled || this.state.notificationPermission !== 'granted') return;
    const alreadyNotified = this.loadNotifiedMentionIds();
    const newlyNotified = [];
    const fire = (title, body, onClick, tag) => {
      try {
        this.fireNotification({ title, body, tag: 'wigwag-mention-' + tag, onClick });
        return true;
      } catch (e) {
        console.warn('[tracker] mention notification failed to fire -- will retry next sweep:', e);
        return false;
      }
    };
    for (const iss of (issues || this.state.issues)) {
      if (iss.deleted) continue;
      for (const c of this.allCommentStreamEntries(iss)) {
        if (alreadyNotified.has(c.id) || newlyNotified.includes(c.id)) continue;
        if (c.redacted || !c.text || (c.actor && c.actor === email) || !textMentionsEmail(c.text, email)) continue;
        const fired = fire((c.actor || 'Someone') + ' mentioned you', truncate(c.text, 140) + ' — ' + (iss.values.title || 'an issue'), () => this.openSlideOver(iss.id), c.id);
        if (fired) newlyNotified.push(c.id);
      }
    }
    if (newlyNotified.length) this.markMentionsNotified(newlyNotified);
  };
  checkForSubscribedIssueUpdates = (issues) => {
    const email = this.state.identityEmail;
    if (!email || this.state.notificationPermission !== 'granted') return;
    const subscribedIds = Object.keys(this.state.issueSubscriptions || {}).filter(id => this.state.issueSubscriptions[id]);
    if (!subscribedIds.length) return;
    const alreadyNotified = this.loadNotifiedMentionIds();
    const newlyNotified = [];
    const fire = (title, body, onClick, tag) => {
      try {
        this.fireNotification({ title, body, tag: 'wigwag-mention-' + tag, onClick });
        return true;
      } catch (e) {
        console.warn('[tracker] subscribed-issue notification failed to fire -- will retry next sweep:', e);
        return false;
      }
    };
    for (const iss of (issues || this.state.issues)) {
      if (iss.deleted || !subscribedIds.includes(iss.id)) continue;
      for (const c of this.allCommentStreamEntries(iss)) {
        const key = entryKey(c);
        if (alreadyNotified.has(key) || newlyNotified.includes(key)) continue;
        if (c.redacted || !c.text || (c.actor && c.actor === email)) continue;
        const fired = fire((c.actor || 'Someone') + ' commented', truncate(c.text, 140) + ' — ' + (iss.values.title || 'an issue'), () => this.openSlideOver(iss.id), key);
        if (fired) newlyNotified.push(key);
      }
      // Format v2: comment-stream fields live in iss.fields too now --
      // skip them here (already covered by allCommentStreamEntries just
      // above) so a new comment doesn't fire BOTH a "commented" and a
      // generic "Update on ..." notification for the same entry. `text`
      // is gone from a plain field-value entry (see docs/FORMAT_V2.md),
      // so the notification body is reconstructed the same "field set to
      // value" way the Activity feed already does
      // (buildIssueHistoryActivityEntries), not a generic fallback.
      const fieldDefs = this.effectiveFieldDefs();
      for (const colId in (iss.fields || {})) {
        const def = fieldDefs[colId];
        const fieldHistory = iss.fields[colId].history || [];
        // Same structural (not fieldDefs-based) comment-stream detection
        // as allCommentStreamEntries -- see its own comment for the
        // real, live-reported setState-batching race this avoids. Checks
        // every entry, not just the first -- a leading redacted
        // tombstone carries neither `text` nor `value`, so checking only
        // fieldHistory[0] would misdetect a real comment-stream field as
        // a plain value field whenever its oldest comment happened to be
        // deleted.
        if (fieldHistory.some(h => h.text !== undefined)) continue;
        // A manual reorder never notifies (see RANK_FIELD_ID).
        if (isRankFieldId(colId)) continue;
        for (const h of fieldHistory) {
          const key = entryKey(h);
          if (alreadyNotified.has(key) || newlyNotified.includes(key)) continue;
          if (h.actor && h.actor === email) continue;
          const body = colId === ISSUE_DELETED_FIELD_ID ? 'Deleted issue'
            : ((def && def.label) || colId) + ' set to ' + (def ? displayValueForHistory(def, h.value) : h.value);
          const fired = fire('Update on ' + (iss.values.title || 'an issue'), body, () => this.openSlideOver(iss.id), key);
          if (fired) newlyNotified.push(key);
        }
      }
    }
    if (newlyNotified.length) this.markMentionsNotified(newlyNotified);
  };
  closeSlideOver = () => {
    if (this.state.activeCell && this.state.activeCell.issueId === this.state.slideOverIssueId) {
      this.commitEdit(this.state.activeCell.issueId, this.state.activeCell.colId);
    }
    this.setState({ slideOverVisible: false, newCommentDraft: '', commentStreamDrafts: {}, editingCommentFieldId: null, editingCommentId: null, editCommentDraft: '', jumpDismissed: false, issueJsonViewOpen: false });
    setTimeout(() => this.setState(s => (s.slideOverVisible ? {} : { slideOverIssueId: null })), 280);
    if (!this._navigatingFromHistory) {
      if (this._issueOpenedViaPush) {
        // We pushed this entry ourselves when the issue was opened in-app --
        // consuming it via back() (rather than replaceState) is what lets
        // the Forward button redo the open.
        this._issueOpenedViaPush = false;
        history.back();
      } else if (this.state.projectId) {
        // No entry of ours to consume (e.g. the page loaded directly on an
        // issue link) -- back() here would navigate away from the app
        // entirely, so just correct the address bar in place instead.
        const hash = '#/project/' + encodeURIComponent(this.state.projectId);
        if (window.location.hash !== hash) history.replaceState(null, '', hash);
      }
    }
  };
  startEditCommentStreamEntry(fieldId, commentId, currentText) { this.setState({ editingCommentFieldId: fieldId, editingCommentId: commentId, editCommentDraft: currentText }); }
  cancelEditComment = () => { this.setState({ editingCommentFieldId: null, editingCommentId: null, editCommentDraft: '' }); };
  saveEditComment = () => {
    const fieldId = this.state.editingCommentFieldId;
    const id = this.state.editingCommentId;
    const text = this.translateWigwagLinksInText(this.state.editCommentDraft.trim());
    if (!fieldId || !id || !text || !this.state.slideOverIssueId) { this.cancelEditComment(); return; }
    this.requireAttribution(() => {
      const issueId = this.state.slideOverIssueId;
      const entryBase = {
        id, actor: this.displayName(), text,
        sortKey: this.nextSortKey()
      };
      commitSignedEntry(entryBase, {
        signable: signableCommentEntryPayload(issueId, entryBase),
        redacted: redactedEntryPayload(issueId, entryBase)
      }, {
        sign: (payload) => this.signPayload(payload),
        insertUnsigned: (entry) => this.setState(s => ({
          editingCommentFieldId: null, editingCommentId: null, editCommentDraft: '',
          issues: s.issues.map(iss => iss.id === issueId ? {
            ...iss,
            fields: {
              ...iss.fields,
              [fieldId]: {
                history: [
                  ...((iss.fields[fieldId] && iss.fields[fieldId].history) || []).map(c => (c.id === id && !c.redacted) ? redactEntry(c) : c),
                  entry
                ]
              }
            }
          } : iss)
        })),
        patchSignature: (pid, sortKey, sig, pubKey) => this.setState(st => ({
          issues: st.issues.map(iss => iss.id === issueId ? { ...iss, fields: { ...iss.fields, [fieldId]: { history: ((iss.fields[fieldId] && iss.fields[fieldId].history) || []).map(c => c.id === pid && c.sortKey === sortKey ? { ...c, sig, pubKey } : c) } } } : iss)
        })),
        currentPubKey: () => this.state.identityPublicKeyJwk
      });
    });
  };
  addCommentStreamEntry = (issueId, fieldId, draft) => {
    const text = this.translateWigwagLinksInText((draft || '').trim());
    if (!text || !issueId) return;
    this.requireAttribution(() => {
      const entryBase = {
        id: crypto.randomUUID ? crypto.randomUUID() : 'c-' + Date.now() + '-' + Math.random().toString(36).slice(2),
        actor: this.displayName(), text,
        sortKey: this.nextSortKey()
      };
      commitSignedEntry(entryBase, {
        signable: signableCommentEntryPayload(issueId, entryBase),
        redacted: redactedEntryPayload(issueId, entryBase)
      }, {
        sign: (payload) => this.signPayload(payload),
        insertUnsigned: (entry) => this.setState(s => ({
          newCommentDraft: fieldId === 'comments' ? '' : s.newCommentDraft,
          commentStreamDrafts: { ...s.commentStreamDrafts, [fieldId]: '' },
          activeCell: null,
          issues: s.issues.map(iss => iss.id === issueId ? { ...iss, fields: { ...iss.fields, [fieldId]: { history: [...((iss.fields[fieldId] && iss.fields[fieldId].history) || []), entry] } } } : iss),
          commentReads: fieldId === 'comments' ? { ...s.commentReads, [issueId]: Math.max(s.commentReads[issueId] || 0, entry.sortKey) } : s.commentReads
        })),
        patchSignature: (id, sortKey, sig, pubKey) => this.setState(st => ({
          issues: st.issues.map(iss => iss.id === issueId ? { ...iss, fields: { ...iss.fields, [fieldId]: { history: ((iss.fields[fieldId] && iss.fields[fieldId].history) || []).map(c => c.id === id && c.sortKey === sortKey ? { ...c, sig, pubKey } : c) } } } : iss)
        })),
        currentPubKey: () => this.state.identityPublicKeyJwk
      });
    });
  };
  addComment = () => { this.addCommentStreamEntry(this.state.slideOverIssueId, 'comments', this.state.newCommentDraft); };
  // Opens the project-wide notes/comments panel -- same anatomy and mount/
  // animate timing as openSlideOver/closeSlideOver (mount hidden, flip
  // visible on a 20ms timeout so the transform actually animates in;
  // closing reverses that, unmounting 280ms after the transform starts so
  // the panel is still there to slide out). The overlay covers the whole
  // viewport including the header, so there's no reachable way to open this
  // while an issue slide-over is already open (or vice versa) -- no extra
  // mutual-exclusion state needed.
  toggleProjectNotes() {
    if (this.state.projectNotesOpen) { this.closeProjectNotes(); return; }
    this.setState(s => ({ projectNotesOpen: true, projectNotesVisible: false, projectNoteEditing: false, projectNoteDraft: s.projectNotes, projectPanelSection: 'notes', switcherOpen: false, activeCell: null, activityTab: 'comments' }));
    setTimeout(() => this.setState({ projectNotesVisible: true }), 20);
  }
  closeProjectNotes = () => {
    this.setState({ projectNotesVisible: false, projectCommentDraft: '', projectLinkCopyLabel: 'Copy link' });
    setTimeout(() => this.setState(s => (s.projectNotesVisible ? {} : { projectNotesOpen: false, projectNoteEditing: false })), 280);
  };
  startNoteEdit() { this.setState(s => ({ projectNoteEditing: true, projectNoteDraft: s.projectNotes })); }
  cancelNoteEdit() { this.setState(s => ({ projectNoteEditing: false, projectNoteDraft: s.projectNotes })); }
  // Closing the panel discards unsaved edits (closeProjectNotes never
  // touches projectNotes) -- only this commits.
  saveNoteEdit() {
    const text = this.translateWigwagLinksInText(this.state.projectNoteDraft);
    this.setState({ projectNoteEditing: false });
    this.appendProjectHistory({ text: 'Notes updated', field: PROJECT_NOTES_FIELD_ID, value: text });
  }
  postProjectComment() {
    const text = this.translateWigwagLinksInText((this.state.projectCommentDraft || '').trim());
    if (!text) return;
    this.requireAttribution(() => {
      const projectId = this.state.projectId;
      const entryBase = {
        id: crypto.randomUUID ? crypto.randomUUID() : 'pc-' + Date.now() + '-' + Math.random().toString(36).slice(2),
        actor: this.displayName(), text,
        sortKey: this.nextSortKey()
      };
      commitSignedEntry(entryBase, {
        signable: signableProjectCommentEntryPayload(projectId, entryBase),
        redacted: redactedEntryPayload(projectId, entryBase)
      }, {
        sign: (payload) => this.signPayload(payload),
        insertUnsigned: (entry) => this.setState(s => ({ projectCommentDraft: '', projectComments: [...s.projectComments, entry] })),
        patchSignature: (id, sortKey, sig, pubKey) => this.setState(st => ({
          projectComments: st.projectComments.map(c => c.id === id ? { ...c, sig, pubKey } : c)
        })),
        currentPubKey: () => this.state.identityPublicKeyJwk
      });
    });
  }

  sortBy(colId, forceDir) {
    this.setState(s => {
      const sort = forceDir ? { colId, dir: forceDir } : (s.sort.colId === colId ? { colId, dir: s.sort.dir === 'asc' ? 'desc' : 'asc' } : { colId, dir: 'asc' });
      return { sort, sortSnapshot: computeSortSnapshot(sort, s.issues, s.fieldDefs), openColMenuId: null };
    });
  }
  clearSort() { this.setState({ sort: { colId: null, dir: 'asc' }, sortSnapshot: null, openColMenuId: null }); }
  // The rows a given row can be moved among, in on-screen order: every
  // visible row in manual order, or only the rows sharing its value for
  // the sorted-by field while a field sort is on (handoff 2c: moving a
  // row never changes a field value, so it stays in its group). The
  // group is read from current values, not the frozen snapshot, so a row
  // whose value was edited since the sort moves among its NEW group.
  reorderGroupFor(issueId) {
    const s = this.state;
    const ordered = this.currentRowOrderIds().map(id => s.issues.find(i => i.id === id)).filter(Boolean);
    const issue = ordered.find(i => i.id === issueId);
    if (!issue) return null;
    if (!s.sort.colId) return { ids: ordered.map(i => i.id), groupLabel: null };
    const colId = s.sort.colId;
    const def = colId === 'title' ? null : s.fieldDefs[colId];
    const key = sortValue(issue, colId, def);
    const ids = ordered.filter(i => sortValue(i, colId, def) === key).map(i => i.id);
    return { ids, groupLabel: this.reorderGroupLabel(issue, colId, def) };
  }
  reorderGroupLabel(issue, colId, def) {
    const v = issue.values[colId];
    if (def && def.type === 'select') { const o = (def.options || []).find(x => x.id === v); return o ? o.label : 'No ' + def.label.toLowerCase(); }
    if (def && def.type === 'multiselect') {
      const ids = Array.isArray(v) ? v : [];
      const opts = (def.options || []).filter(o => ids.includes(o.id));
      return opts.length ? opts[0].label : 'No ' + def.label.toLowerCase();
    }
    return v ? String(v) : 'blank';
  }
  sortedByLabel() {
    const s = this.state;
    if (!s.sort.colId) return '';
    return s.sort.colId === 'title' ? ((s.fieldDefs.title && s.fieldDefs.title.label) || 'Title') : ((s.fieldDefs[s.sort.colId] && s.fieldDefs[s.sort.colId].label) || '');
  }
  // Moves a row within its reorder group: by -1/+1 places, or to 'top'/
  // 'bottom'. Returns { moved, position, total } for the announcement,
  // or null when the row isn't on screen.
  moveIssueWithinGroup(issueId, where) {
    const group = this.reorderGroupFor(issueId);
    if (!group) return null;
    const ids = group.ids, from = ids.indexOf(issueId), total = ids.length;
    let to = where === 'top' ? 0 : where === 'bottom' ? total - 1 : Math.max(0, Math.min(total - 1, from + where));
    if (to === from) return { moved: false, position: from + 1, total, groupLabel: group.groupLabel };
    const rest = ids.filter(id => id !== issueId);
    const beforeId = to > 0 ? rest[to - 1] : null;
    const afterId = to < rest.length ? rest[to] : null;
    this.moveIssueBetween(issueId, beforeId, afterId);
    return { moved: true, position: to + 1, total, groupLabel: group.groupLabel };
  }
  // Keyboard path (handoff 2d): acts on the focused row -- the selection
  // focus anchor (last clicked / 'x' / Shift+Up/Down), else the issue
  // open in the slide-over. Announces the result through the ARIA live
  // region (rowMoveAnnouncement), so a screen-reader user gets feedback.
  moveFocusedRowByKeyboard(where) {
    const s = this.state;
    const visible = this.currentRowOrderIds();
    const issueId = [s.focusAnchorId, s.slideOverIssueId].find(id => id && visible.includes(id));
    if (!issueId) return;
    const group = this.reorderGroupFor(issueId);
    if (!group) return;
    if (s.sort.colId && group.ids.length === 1) {
      this.announceRowMove('Sorted by ' + this.sortedByLabel() + '. Clear the sort to reorder.');
      return;
    }
    this.requireAttribution(() => {
      let r = null;
      this.animateRowReorder(issueId, () => { r = this.moveIssueWithinGroup(issueId, where); });
      if (!r) return;
      this.setState({ focusAnchorId: issueId });
      this.announceRowMove('Moved to position ' + r.position + ' of ' + r.total + (r.groupLabel ? ' in ' + r.groupLabel : ''));
      this.scrollIssueRowIntoView(issueId);
    });
  }
  // A repeat of the same message must still be re-read, so the region is
  // cleared first and refilled on the next frame.
  announceRowMove(text) {
    this.setState({ rowMoveAnnouncement: '' }, () => requestAnimationFrame(() => this.setState({ rowMoveAnnouncement: text })));
  }
  scrollIssueRowIntoView(issueId) {
    requestAnimationFrame(() => {
      const idx = this.currentRowOrderIds().indexOf(issueId);
      if (idx === -1) return;
      const rows = document.querySelectorAll('[data-testid="row"]');
      const el = rows[idx];
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    });
  }
  // A subtle FLIP settle after a reorder: snapshot every row's top
  // before the write, then once the re-render lands, start each row at
  // its old offset and ease it to 0. Rows are matched by issue id, not
  // DOM node (rendered rows are 1:1 with currentRowOrderIds() but nodes
  // are reused by position). `fromTop` lets a drop settle the moved row
  // from where the lifted card was rather than from its old slot.
  // Skipped under prefers-reduced-motion.
  animateRowReorder(issueId, mutate, fromTop) {
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rowsNow = () => document.querySelectorAll('[data-testid="row"]');
    const before = new Map();
    if (!reduce) {
      const ids = this.currentRowOrderIds(), els = rowsNow();
      ids.forEach((id, i) => { if (els[i]) before.set(id, els[i].getBoundingClientRect().top); });
      if (typeof fromTop === 'number') before.set(issueId, fromTop);
    }
    mutate();
    if (reduce || !before.size) return;
    this.setState({}, () => {
      const ids = this.currentRowOrderIds(), els = rowsNow();
      const vh = window.innerHeight;
      ids.forEach((id, i) => {
        const el = els[i];
        if (!el || !before.has(id) || typeof el.animate !== 'function') return;
        const top = el.getBoundingClientRect().top;
        const dy = before.get(id) - top;
        if (Math.abs(dy) < 1 || top > vh + 40 || top + el.offsetHeight < -40) return;
        el.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'translateY(0)' }],
          { duration: id === issueId ? 200 : 160, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
      });
    });
  }
  // --- Row drag (handoff 2a/2b) -----------------------------------------
  // Pointer-driven, same shape as kanbanCardMouseDown: starts only from
  // the grip, only after a 4px move (so a plain press just focuses the
  // row for the keyboard path), and tracks everything else off the real
  // DOM -- rendered rows are 1:1 with currentRowOrderIds(), so the
  // drop slot is hit-tested against live row rects, never cached ones
  // (auto-scroll moves them under a still pointer).
  //
  // Nothing reflows during the drag: the source row stays put at 38%,
  // a lifted one-line card follows the pointer, and a 3px insertion
  // line marks the gap (rows never part to open a gap -- at 34px rows a
  // moving gap makes the target jitter). Only rows the dragged row can
  // move among are targets: every visible row in manual order, its own
  // group while sorted (reorderGroupFor). Esc cancels; a drop writes
  // one rank via moveIssueBetween, or nothing if it lands where it was.
  rowGripMouseDown(issueId, e) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const group = this.reorderGroupFor(issueId);
    if (!group) return;
    const groupIds = group.ids, from = groupIds.indexOf(issueId);
    const startX = e.clientX, startY = e.clientY;
    const grabOffsetY = 17;
    let dragging = false, lastX = startX, lastY = startY, gap = from, scrollRaf = null;
    const scrollWrap = document.querySelector('[data-testid="table-scroll-wrap"]');
    const rowEl = id => {
      const idx = this.currentRowOrderIds().indexOf(id);
      return idx === -1 ? null : document.querySelectorAll('[data-testid="row"]')[idx] || null;
    };
    // The gap (0..n, "before groupIds[gap]") whose boundary is nearest
    // the pointer: before the first member whose midpoint is below it.
    const gapAt = y => {
      for (let i = 0; i < groupIds.length; i++) {
        const el = rowEl(groupIds[i]);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (y < r.top + r.height / 2) return i;
      }
      return groupIds.length;
    };
    const lineFor = g => {
      const el = g < groupIds.length ? rowEl(groupIds[g]) : rowEl(groupIds[groupIds.length - 1]);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const clip = scrollWrap ? scrollWrap.getBoundingClientRect() : { left: r.left, right: r.right, top: -Infinity, bottom: Infinity };
      const left = Math.max(r.left, clip.left) + 4, right = Math.min(r.right, clip.right) - 4;
      const top = (g < groupIds.length ? r.top : r.bottom) - 1.5;
      const visible = top >= clip.top - 2 && top <= clip.bottom + 2;
      return { left, top, width: Math.max(0, right - left), visible };
    };
    const update = () => {
      gap = gapAt(lastY);
      const line = lineFor(gap);
      this.setState({
        rowDrag: {
          issueId, gap,
          card: { left: lastX - 22, top: lastY - grabOffsetY },
          line: line && line.visible ? line : null
        }
      });
    };
    // Auto-scroll within 40px of the scroll container's top/bottom edge,
    // faster nearer the edge; re-hit-tests every frame since the rows
    // move under a still pointer.
    const autoScroll = () => {
      scrollRaf = null;
      if (!dragging || !scrollWrap) return;
      const r = scrollWrap.getBoundingClientRect();
      const EDGE = 40, MAX = 16;
      let dy = 0;
      if (lastY < r.top + EDGE) dy = -Math.ceil(MAX * Math.min(1, (r.top + EDGE - lastY) / EDGE));
      else if (lastY > r.bottom - EDGE) dy = Math.ceil(MAX * Math.min(1, (lastY - (r.bottom - EDGE)) / EDGE));
      if (!dy) return;
      const before = scrollWrap.scrollTop;
      scrollWrap.scrollTop = before + dy;
      if (scrollWrap.scrollTop !== before) update();
      scrollRaf = requestAnimationFrame(autoScroll);
    };
    const cleanup = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onCancel);
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
      document.body.style.cursor = '';
      delete document.body.dataset.rowDragging;
      this._rowDragCleanup = null;
    };
    const onCancel = () => { cleanup(); if (dragging) this.setState({ rowDrag: null }); };
    const onKey = ev => {
      if (ev.key !== 'Escape') return;
      // Capture phase + stopPropagation: Esc cancels the drag ONLY, never
      // also falls through to the global Esc chain (clear selection, close
      // the slide-over...).
      ev.preventDefault();
      ev.stopPropagation();
      onCancel();
    };
    const onMove = ev => {
      lastX = ev.clientX; lastY = ev.clientY;
      if (!dragging) {
        if (Math.abs(lastX - startX) < 4 && Math.abs(lastY - startY) < 4) return;
        dragging = true;
        document.body.style.cursor = 'grabbing';
        document.body.dataset.rowDragging = '1';
      }
      update();
      if (!scrollRaf) scrollRaf = requestAnimationFrame(autoScroll);
    };
    const onUp = () => {
      cleanup();
      if (!dragging) {
        // A press that never moved: focus the row for Alt+Up/Down.
        this.setState({ focusAnchorId: issueId });
        return;
      }
      const g = gap;
      const cardTop = this.state.rowDrag && this.state.rowDrag.card ? this.state.rowDrag.card.top : undefined;
      this.setState({ rowDrag: null });
      const rest = groupIds.filter(id => id !== issueId);
      const at = g > from ? g - 1 : g;
      if (at === from) return;
      this.requireAttribution(() => {
        this.animateRowReorder(issueId, () => this.moveIssueBetween(issueId, at > 0 ? rest[at - 1] : null, at < rest.length ? rest[at] : null), cardTop);
        this.setState({ focusAnchorId: issueId });
        this.announceRowMove('Moved to position ' + (at + 1) + ' of ' + groupIds.length + (group.groupLabel ? ' in ' + group.groupLabel : ''));
      });
    };
    if (this._rowDragCleanup) this._rowDragCleanup();
    this._rowDragCleanup = onCancel;
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onCancel);
  }
  rowDragRenderProps() {
    const s = this.state, d = s.rowDrag;
    if (!d) return { rowDragActive: false };
    const issue = s.issues.find(i => i.id === d.issueId);
    const values = (issue && issue.values) || {};
    // The card's pill: the sorted-by select field's value, else a field
    // that looks like Status (guessStatusFieldId), else none.
    const pillColId = [s.sort.colId, guessStatusFieldId(s.fieldDefs)].find(id => id && s.fieldDefs[id] && s.fieldDefs[id].type === 'select' && values[id]);
    const opt = pillColId ? (s.fieldDefs[pillColId].options || []).find(o => o.id === values[pillColId]) : null;
    return {
      rowDragActive: true,
      rowDragCardLeft: Math.round(d.card.left), rowDragCardTop: Math.round(d.card.top),
      rowDragCardTitle: values.title || 'Untitled',
      rowDragCardHasPill: !!opt, rowDragCardPill: opt ? opt.label : '',
      rowDragCardPillBg: opt ? col(opt.color).bg : '', rowDragCardPillFg: opt ? col(opt.color).fg : '',
      rowDropLineDisplay: d.line ? 'block' : 'none',
      rowDropLineLeft: d.line ? Math.round(d.line.left) : 0, rowDropLineTop: d.line ? Math.round(d.line.top) : 0,
      rowDropLineWidth: d.line ? Math.round(d.line.width) : 0
    };
  }
  // Manual row order (tracker 1e575643): puts one issue between the two
  // rows it was dropped/moved between -- the VISIBLE neighbours at that
  // point (either null for the very top/bottom), so in a filtered view it
  // may land between issues the user can't see, which the handoff
  // accepts. Writes exactly one signed __rank__ entry on that one issue;
  // nothing else is renumbered.
  //
  // While a field sort is on, the row order on screen is a frozen
  // snapshot (computeSortSnapshot) that a rank change alone wouldn't
  // touch until the next re-sort -- so an own move also splices the
  // issue straight into the snapshot at its new spot. (Someone ELSE's
  // move only shows once the sort is re-applied or the page reloads, the
  // same as their field edits.)
  moveIssueBetween(issueId, beforeId, afterId) {
    const s = this.state;
    const find = id => (id ? s.issues.find(i => i.id === id) : null) || null;
    const issue = find(issueId);
    if (!issue || beforeId === issueId || afterId === issueId) return null;
    let before = find(beforeId), after = find(afterId);
    // An open end (top/bottom of a sorted group, or of a filtered view)
    // is bounded by the row's REAL neighbour in the full manual order,
    // not the very start/end of the key space -- moving a row to the top
    // of the P1 group must not also fling it to the top of manual order.
    if (!before !== !after) {
      const order = s.issues.filter(i => !i.deleted && i.id !== issueId)
        .map(i => ({ i, r: issueRank(i) })).sort((x, y) => compareByRank(x.r, y.r, x.i.id, y.i.id)).map(x => x.i);
      if (after) { const k = order.indexOf(after); before = k > 0 ? order[k - 1] : null; }
      else { const k = order.indexOf(before); after = k >= 0 && k < order.length - 1 ? order[k + 1] : null; }
    }
    const a = before ? issueRank(before) : null;
    let b = after ? issueRank(after) : null;
    // Neighbours sharing one identical key (only possible from a
    // suffix-less write elsewhere) -- land just after `before`.
    if (a !== null && b !== null && a >= b) b = null;
    const key = rankKeyBetween(a, b);
    this.appendSignedHistory(issueId, { field: RANK_FIELD_ID, value: key });
    if (s.sort.colId && s.sortSnapshot) {
      this.setState(st => {
        if (!st.sortSnapshot) return {};
        const snap = st.sortSnapshot.filter(id => id !== issueId);
        // Next to whichever neighbour the snapshot has: after `before`,
        // else before `after` (a move to the top of a sorted GROUP has no
        // `before`, and must not jump to the top of the whole table).
        const at = beforeId && snap.includes(beforeId) ? snap.indexOf(beforeId) + 1
          : afterId && snap.includes(afterId) ? snap.indexOf(afterId) : snap.length;
        snap.splice(at, 0, issueId);
        return { sortSnapshot: snap };
      });
    }
    return key;
  }
  setGroupBy(colId) { this.setState({ kanbanColId: colId, openColMenuId: null, selectedIssueIds: [] }); }
  clearGroupBy() { this.setState({ kanbanColId: null }); }
  toggleFreeze(colId) { this.setState(s => ({ freezeColId: s.freezeColId === colId ? null : colId, openColMenuId: null })); }
  clearFreeze() { this.setState({ freezeColId: null }); const w = document.querySelector('[data-testid="table-scroll-wrap"]'); if (w) w.scrollLeft = 0; }
  // Tracker #169/4f07e72b: moderator-proposed table layouts, sent as a
  // Matrix STATE event (see WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE's own
  // comment in wigwag-core.js) -- a purely local cosmetic-pref exchange:
  // never appended to project history, never exported/merged. proposedBy
  // is the sender's own room display label (cosmetic, same as
  // resolveRoomModeIdentity's own identity.label), just for the banner's
  // "X proposed a layout" text -- not an attribution/signature field.
  getOrCreateDeviceId() {
    try {
      let id = localStorage.getItem('git_native_tracker_device_id_v1');
      if (!id) {
        id = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
          ? crypto.randomUUID()
          // Fallback for a non-secure context (crypto.randomUUID throws
          // there -- plain http:// on anything but localhost, e.g. a LAN
          // IP reached from a second real device): not cryptographically
          // strong, but this id is only ever a cosmetic de-dup key, never
          // a security boundary, so that's fine.
          : ('dev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
        localStorage.setItem('git_native_tracker_device_id_v1', id);
      }
      return id;
    } catch (e) { return null; }
  }
  buildLayoutProposalSnapshot(forced) {
    const s = this.state;
    const identity = s.identities.find(i => i.id === s.activeIdentityId);
    return {
      columnOrder: s.columnOrder,
      columnWidths: s.columnWidths,
      hiddenFieldIds: s.hiddenFieldIds,
      freezeColId: s.freezeColId || null,
      kanbanColId: s.kanbanColId || null,
      proposedBy: (identity && identity.label) || null,
      proposedByMatrixUserId: (identity && identity.matrixUserId) || null,
      proposedByDeviceId: (identity && identity.matrixDeviceId) || this.getOrCreateDeviceId(),
      proposedAt: Date.now(),
      forced: !!forced
    };
  }
  // Live-reported (Tom, 2026-09-29): a moderator proposing a layout
  // doesn't need to see their own just-sent proposal reflected back as a
  // banner -- Matrix delivers a state event to its own sender the same as
  // any other member, so without this the sender's device would otherwise
  // show their own proposal to themselves on the very next poll tick.
  // Pre-marking it "already handled" (same mechanism accept/dismiss use)
  // suppresses exactly that reflection, for this project only.
  sendLayoutProposal() {
    const projectId = this.state.projectId;
    const content = this.buildLayoutProposalSnapshot(this.state.proposeLayoutForce);
    this.markLayoutProposalHandled(projectId, content);
    window.parent.postMessage({ type: 'wigwag:propose-layout', projectId, content }, '*');
    this.setState({ proposeLayoutConfirmOpen: false, proposeLayoutForce: false });
  }
  layoutProposalKey(proposal) { return proposal ? (proposal.proposedBy + ':' + proposal.proposedAt) : null; }
  // Used both to decide whether an incoming push should (re)open a given
  // project's banner, and (via acceptLayoutProposal/dismissLayoutProposal
  // below) to remember that this exact proposal was already handled for
  // that project -- a poll tick re-delivers every project's CURRENT
  // proposal unconditionally on every change (wigwag-matrix-host.html's
  // own comment), so without this an already-accepted/dismissed proposal
  // would reopen its own banner on the very next tick. Scoped per
  // project id (_handledLayoutProposalKeyByProject), not globally -- a
  // room can hold more than one project (#149), each with its own
  // independent proposal/accept/dismiss history.
  layoutProposalIfNotHandled(projectId, proposal) {
    const key = this.layoutProposalKey(proposal);
    return (!key || key === this.handledLayoutProposalKey(projectId)) ? null : proposal;
  }
  // Handled proposals are also remembered per device (real localStorage,
  // keyed like any other per-project pref), not just for this page load:
  // a forced proposal for another project switches you to it, and that
  // must happen once, not every time the widget is reopened.
  handledLayoutProposalKey(projectId) {
    if (projectId in this._handledLayoutProposalKeyByProject) return this._handledLayoutProposalKeyByProject[projectId];
    try {
      const all = JSON.parse(localStorage.getItem(LAYOUT_PROPOSALS_HANDLED_KEY) || '{}') || {};
      return all[this.storagePrefKey(projectId)] || null;
    } catch (e) { return null; }
  }
  markLayoutProposalHandled(projectId, proposal) {
    const key = this.layoutProposalKey(proposal);
    this._handledLayoutProposalKeyByProject[projectId] = key;
    try {
      const all = JSON.parse(localStorage.getItem(LAYOUT_PROPOSALS_HANDLED_KEY) || '{}') || {};
      all[this.storagePrefKey(projectId)] = key;
      localStorage.setItem(LAYOUT_PROPOSALS_HANDLED_KEY, JSON.stringify(all));
    } catch (e) { /* per-device convenience only */ }
  }
  // Returns the state patch (columnOrder/columnWidths/hiddenFieldIds/
  // freezeColId/kanbanColId) a proposal maps to, purely as local state --
  // reuses the exact same fields (and, via componentDidUpdate, the exact
  // same persistColumnWidths/persistColumnOrder/persistHiddenFieldIds
  // functions) a manual drag-resize/reorder/hide/freeze already goes
  // through, so the result is freely editable afterward with no special-
  // cased "came from a proposal" residue anywhere. reconcileColumnOrder
  // guards against a proposal naming a field id this device doesn't
  // currently have. Shared by acceptLayoutProposal (explicit Accept) and
  // processIncomingLayoutProposals (a forced proposal, applied with no
  // Accept step at all) -- same apply, different trigger.
  layoutProposalApplyPatch(proposal) {
    const hiddenFieldIds = proposal.hiddenFieldIds || [];
    const columnOrder = reconcileColumnOrder(proposal.columnOrder, this.effectiveFieldDefs(), hiddenFieldIds);
    // Same "this device might not have what was proposed" guard as
    // reconcileColumnOrder above, for the field a proposal wants grouped
    // by -- a renamed/deleted/retyped field falls back to plain table
    // view rather than pointing kanbanColId at something that no longer
    // makes sense to group by.
    const proposedGroupDef = proposal.kanbanColId ? this.effectiveFieldDefs()[proposal.kanbanColId] : null;
    const kanbanColId = (proposedGroupDef && proposedGroupDef.type === 'select') ? proposal.kanbanColId : null;
    return { columnOrder, columnWidths: proposal.columnWidths || {}, hiddenFieldIds, freezeColId: proposal.freezeColId || null, kanbanColId };
  }
  // Self-exclusion (never show/apply your own just-sent proposal back to
  // yourself) plus the handled-proposal filter (layoutProposalIfNotHandled)
  // every incoming push/boot-time hydration needs -- PLUS, new for forced
  // proposals, actually applying them with no Accept step at all. Only
  // ever force-applies for the CURRENTLY ACTIVE project: columnOrder/
  // columnWidths/etc are this device's live state for whichever project
  // is open (same scoping acceptLayoutProposal's own comment already
  // documents), so there's nothing real to apply a background project's
  // forced layout TO yet -- it degrades to a plain, acceptable suggestion
  // instead (kept in layoutProposals, Accept/Dismiss same as always),
  // permanently, not just until the next switch -- this function only
  // ever runs again on a NEW incoming push/poll tick, never on
  // switchProject, so switching into that project later does not
  // retroactively force-apply it. Returns a flat object meant to be used
  // directly as a setState patch (live postMessage handler) or merged via
  // Object.assign(this.state, ...) (boot-time, pre-mount, same idiom this
  // function's predecessor already used).
  processIncomingLayoutProposals(proposalsByProjectId) {
    const s = this.state;
    const myIdentity = s.identities.find(i => i.id === s.activeIdentityId);
    const myDeviceId = (myIdentity && myIdentity.matrixDeviceId) || this.getOrCreateDeviceId();
    const layoutProposals = {};
    const appliedLayoutNotices = Object.assign({}, s.appliedLayoutNotices);
    let forcedPatch = null, pendingForcedLayout = null;
    for (const projectId in proposalsByProjectId) {
      const proposal = proposalsByProjectId[projectId];
      if (myDeviceId && proposal && proposal.proposedByDeviceId === myDeviceId) continue;
      const kept = this.layoutProposalIfNotHandled(projectId, proposal);
      if (!kept) continue;
      if (kept.forced && projectId === s.projectId) {
        this.markLayoutProposalHandled(projectId, kept);
        appliedLayoutNotices[projectId] = kept;
        forcedPatch = this.layoutProposalApplyPatch(kept);
      } else if (kept.forced && (!pendingForcedLayout || (kept.proposedAt || 0) > (pendingForcedLayout.proposal.proposedAt || 0))) {
        if (pendingForcedLayout) layoutProposals[pendingForcedLayout.projectId] = pendingForcedLayout.proposal;
        pendingForcedLayout = { projectId, proposal: kept };
      } else {
        layoutProposals[projectId] = kept;
      }
    }
    // A forced proposal for the open project always wins; one for another
    // project switches there and applies it (applyPendingForcedLayout,
    // once the switch can actually happen) -- any others stay suggestions.
    if (pendingForcedLayout && forcedPatch) { layoutProposals[pendingForcedLayout.projectId] = pendingForcedLayout.proposal; pendingForcedLayout = null; }
    return Object.assign({ layoutProposals, appliedLayoutNotices }, pendingForcedLayout ? { pendingForcedLayout } : {}, forcedPatch || {});
  }
  // Runs from componentDidUpdate: a forced proposal for a project other
  // than the open one switches to that project, applies it there, and
  // leaves the usual dismiss-only notice saying what just happened.
  // Waits until the project is actually known here and nothing is
  // mid-load.
  applyPendingForcedLayout() {
    const s = this.state, pending = s.pendingForcedLayout;
    if (!pending || this._applyingForcedLayout) return;
    if (s.localDocLoading || s.roomModeBootstrapping || !s.projects.some(m => m.id === pending.projectId)) return;
    this._applyingForcedLayout = true;
    this.markLayoutProposalHandled(pending.projectId, pending.proposal);
    this.setState({ pendingForcedLayout: null }, () => {
      this.switchProject(pending.projectId, () => {
        this._applyingForcedLayout = false;
        const patch = this.layoutProposalApplyPatch(pending.proposal);
        this.setState(st => Object.assign({}, patch, {
          appliedLayoutNotices: Object.assign({}, st.appliedLayoutNotices, { [pending.projectId]: Object.assign({}, pending.proposal, { switchedTo: true }) })
        }));
      });
    });
  }
  // A suggestion for another project opens that project first, then
  // applies -- the patch is built after the switch, against that
  // project's own fields.
  acceptLayoutProposal(projectId, proposal) {
    this.markLayoutProposalHandled(projectId, proposal);
    const apply = () => {
      const patch = this.layoutProposalApplyPatch(proposal);
      this.setState(s => {
        const layoutProposals = Object.assign({}, s.layoutProposals);
        delete layoutProposals[projectId];
        return Object.assign({}, patch, { layoutProposals });
      });
    };
    if (projectId === this.state.projectId) apply(); else this.switchProject(projectId, apply);
  }
  // Live-reported (Tom, 2026-09-29): dismissing the one currently showing
  // should clear every other project's pending proposal too, not just
  // this one -- in practice a viewer dismissing a proposal means "not
  // interested in any of these right now," not "only this specific
  // project's." Marks every project this device currently knows about as
  // handled, not just the one actually shown.
  dismissLayoutProposal(projectId, proposal) {
    this.setState(s => {
      for (const pid in s.layoutProposals) this.markLayoutProposalHandled(pid, s.layoutProposals[pid]);
      this.markLayoutProposalHandled(projectId, proposal);
      return { layoutProposals: {} };
    });
  }
  // The dismiss-only confirmation left behind once a forced proposal has
  // already been auto-applied (see processIncomingLayoutProposals) --
  // there's nothing left to accept, this just clears the notice.
  dismissAppliedLayoutNotice(projectId) {
    this.setState(s => {
      const appliedLayoutNotices = Object.assign({}, s.appliedLayoutNotices);
      delete appliedLayoutNotices[projectId];
      return { appliedLayoutNotices };
    });
  }
  // Always resolves from the real stored value now -- never hard-locked,
  // per the bound-field visibility redesign. isOverridden/isBoundLive are
  // purely informational (kanban's own lock icon -> bound/override icon;
  // draggable is unconditional now, see the kanban card builder below).
  resolveSelectOption(issue, colId) {
    const def = this.effectiveDef(colId);
    if (!def) return { opt: null, isBoundLive: false, isOverridden: false };
    const opt = (def.options || []).find(o => o.id === issue.values[colId]);
    const bindState = def.linkedSourceId ? liveBindState(issue, colId, def, this.liveRuleCtx(issue.id)) : 'plain';
    return { opt: opt || null, isBoundLive: bindState === 'bound', isOverridden: bindState === 'overridden' };
  }
  // Native HTML5 drag-and-drop is unreliable in the Tauri desktop app on
  // macOS -- wry's WKWebView subclass always overrides AppKit's own drag
  // destination methods regardless of the dragDropEnabled config, and
  // its fallback to native WKWebView behavior doesn't actually restore
  // drag/drop delivery (confirmed, long-standing, unfixed upstream bug:
  // tauri-apps/tauri#3277 -- toggling dragDropEnabled either way hits the
  // same broken fallback). Reimplemented as plain mouse events instead --
  // same mousedown/mousemove/mouseup pattern startColumnResize already
  // uses -- which works identically in the browser, the widget, and
  // Tauri, with zero dependency on any platform's native drag machinery.
  // optIdAt hit-tests the real DOM under the cursor (data-opt, already
  // on every kanban-col-body) rather than tracking column bounding boxes
  // by hand. A small movement threshold tells a real drag apart from a
  // plain click, so the card's own onOpen (slide-over) still fires for
  // a click that never moves -- see _suppressKanbanCardClick below.
  //
  // preventDefault on mousedown matters for real -- without it, the
  // browser's own native text-selection drag kicks in over the card's
  // text as the mouse moves (confirmed live: Tom saw the card's own
  // text highlighting instead of anything actually moving).
  // kanbanDragGhost drives the card's visual lift: the SAME card
  // element switches to position:fixed, tracking the cursor 1:1 from
  // wherever it was grabbed (offsetX/offsetY, captured once up front
  // from the card's own real bounding rect) -- not a second cloned
  // element, and not just an opacity dim, which alone reads as "nothing
  // is happening" (also confirmed live). pointer-events:none on the
  // floating card is required, not cosmetic: without it, elementFromPoint
  // below would hit the floating card itself (now sitting exactly at
  // the cursor) instead of the column underneath, breaking dragOverKanbanOptId.
  kanbanCardMouseDown(issueId, e) {
    if (e.button !== 0) return;
    e.preventDefault();
    const cardRect = e.currentTarget.getBoundingClientRect();
    const grabOffsetX = e.clientX - cardRect.left, grabOffsetY = e.clientY - cardRect.top;
    const ghostWidth = cardRect.width;
    const startX = e.clientX, startY = e.clientY;
    const THRESHOLD = 4;
    let dragging = false;
    const optIdAt = (x, y) => {
      const el = document.elementFromPoint(x, y);
      const body = el && el.closest && el.closest('[data-testid="kanban-col-body"]');
      return body ? body.getAttribute('data-opt') : null;
    };
    const onMove = ev => {
      if (!dragging) {
        if (Math.abs(ev.clientX - startX) < THRESHOLD && Math.abs(ev.clientY - startY) < THRESHOLD) return;
        dragging = true;
        this._suppressKanbanCardClick = true;
      }
      const optId = optIdAt(ev.clientX, ev.clientY);
      this.setState({
        draggingKanbanIssueId: issueId,
        dragOverKanbanOptId: optId,
        kanbanDragGhost: { left: ev.clientX - grabOffsetX, top: ev.clientY - grabOffsetY, width: ghostWidth }
      });
    };
    const onUp = ev => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      if (!dragging) return;
      const optId = optIdAt(ev.clientX, ev.clientY);
      const colId = this.state.kanbanColId;
      this.setState({ draggingKanbanIssueId: null, dragOverKanbanOptId: null, kanbanDragGhost: null });
      if (colId) this.selectOption(issueId, colId, optId === '__none__' ? null : optId);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }
  // Row order should only change when the sort itself is set/changed or
  // the page is reloaded -- never as a side effect of editing a field,
  // even the sorted-by column. Captured once, here, at the only two
  // places sort criteria actually change (this and switchProject); NOT
  // re-armed by edits and NOT recomputed on every render, so there's no
  // per-tick mechanism that could misbehave under unrelated load the way
  // an earlier version of this fix (reverted) did.
  toggleColumnFilterValue(colId, optionId) {
    this.setState(s => {
      const current = s.columnFilters[colId] || [];
      const next = current.includes(optionId) ? current.filter(x => x !== optionId) : [...current, optionId];
      const columnFilters = { ...s.columnFilters };
      if (next.length) columnFilters[colId] = next; else delete columnFilters[colId];
      return { columnFilters, columnFilterExcludedIds: computeColumnFilterExcludedIds(columnFilters, s.issues, s.fieldDefs) };
    });
  }
  clearColumnFilter(colId) {
    this.setState(s => {
      const columnFilters = { ...s.columnFilters };
      delete columnFilters[colId];
      return { columnFilters, columnFilterExcludedIds: computeColumnFilterExcludedIds(columnFilters, s.issues, s.fieldDefs) };
    });
  }
  // Tracker #105: "Clear column filters" on the hidden-matches hint --
  // resets every column filter at once, leaves the keyword filter alone.
  clearAllColumnFilters() {
    this.setState({ columnFilters: {}, columnFilterExcludedIds: [] });
  }
  selectAllColumnFilter(colId, allIds) {
    this.setState(s => {
      const columnFilters = { ...s.columnFilters, [colId]: allIds };
      return { columnFilters, columnFilterExcludedIds: computeColumnFilterExcludedIds(columnFilters, s.issues, s.fieldDefs) };
    });
  }
  setColumnDateFilter(colId, key, value) {
    this.setState(s => {
      const current = (s.columnFilters[colId] && !Array.isArray(s.columnFilters[colId])) ? s.columnFilters[colId] : { from: '', to: '' };
      const next = { ...current, [key]: value };
      const columnFilters = { ...s.columnFilters };
      if (next.from || next.to) columnFilters[colId] = next; else delete columnFilters[colId];
      return { columnFilters, columnFilterExcludedIds: computeColumnFilterExcludedIds(columnFilters, s.issues, s.fieldDefs) };
    });
  }
  applyDatePreset(colId, presetKey) {
    const preset = dateFilterPresetRanges(new Date()).find(p => p.key === presetKey);
    if (!preset) return;
    this.setState(s => {
      const columnFilters = { ...s.columnFilters, [colId]: { from: preset.from, to: preset.to } };
      return { columnFilters, columnFilterExcludedIds: computeColumnFilterExcludedIds(columnFilters, s.issues, s.fieldDefs) };
    });
  }

  // Column-header reorder is plain mouse events, not native HTML5
  // drag-and-drop -- same reasoning/pattern as kanbanCardMouseDown above
  // (wry's WKWebView on macOS never delivers native drag/drop to the
  // Tauri desktop app regardless of config, tauri-apps/tauri#3277; this
  // was the actual cause of "works on kanban, not for table columns").
  // headerAt hit-tests the real DOM under the cursor against every valid
  // drop target (regular columns, plus Title/Comments which stay
  // non-draggable sources but are still valid targets) rather than
  // tracking header bounding boxes by hand.
  columnHeaderMouseDown(colId, e) {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX, startY = e.clientY;
    const THRESHOLD = 4;
    let dragging = false;
    const headerAt = (x, y) => {
      const el = document.elementFromPoint(x, y);
      const header = el && el.closest && el.closest('[data-testid="col-header"], [data-testid="title-col-header"], [data-testid="comments-col-header"]');
      if (!header) return null;
      const rect = header.getBoundingClientRect();
      const side = (x - rect.left) < rect.width / 2 ? 'before' : 'after';
      const testid = header.dataset.testid;
      const id = header.dataset.col || (testid === 'title-col-header' ? TITLE_COL_ID : COMMENTS_COL_ID);
      return { id, side };
    };
    const onMove = ev => {
      if (!dragging) {
        if (Math.abs(ev.clientX - startX) < THRESHOLD && Math.abs(ev.clientY - startY) < THRESHOLD) return;
        dragging = true;
      }
      const hit = headerAt(ev.clientX, ev.clientY);
      this.setState({ draggingColId: colId, dragOverColId: hit ? hit.id : null, dragOverSide: hit ? hit.side : null });
    };
    const onUp = ev => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      if (!dragging) return;
      const hit = headerAt(ev.clientX, ev.clientY);
      this.setState({ draggingColId: null, dragOverColId: null, dragOverSide: null });
      if (hit && hit.id !== colId) this.reorderColumn(colId, hit.id, hit.side);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }
  reorderColumn(draggedColId, targetColId, side) {
    this.setState(s => {
      const order = [...s.columnOrder];
      const from = order.indexOf(draggedColId);
      if (from === -1) return {};
      order.splice(from, 1);
      let to = order.indexOf(targetColId);
      if (to === -1) to = order.length;
      else if (side === 'after') to += 1;
      order.splice(to, 0, draggedColId);
      return { columnOrder: order };
    });
  }
  // Same mousedown/mousemove/mouseup pattern as columnHeaderMouseDown/
  // kanbanCardMouseDown, replacing native HTML5 draggable/dragstart/
  // dragover/drop for the same reason (tauri-apps/tauri#3277, tracker
  // ab6e4339) -- rowAt hit-tests the real rule-row DOM under the cursor
  // (data-idx, newly added) rather than tracking row bounding boxes by
  // hand.
  ruleRowMouseDown(colId, i, e) {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX, startY = e.clientY;
    const THRESHOLD = 4;
    let dragging = false;
    const rowAt = (x, y) => {
      const el = document.elementFromPoint(x, y);
      const row = el && el.closest && el.closest('[data-testid="rule-row"]');
      if (!row) return null;
      const idx = parseInt(row.dataset.idx, 10);
      if (Number.isNaN(idx)) return null;
      const rect = row.getBoundingClientRect();
      const side = (y - rect.top) < rect.height / 2 ? 'before' : 'after';
      return { idx, side };
    };
    const onMove = ev => {
      if (!dragging) {
        if (Math.abs(ev.clientX - startX) < THRESHOLD && Math.abs(ev.clientY - startY) < THRESHOLD) return;
        dragging = true;
      }
      const hit = rowAt(ev.clientX, ev.clientY);
      this.setState({ draggingRuleRowIndex: i, dragOverRuleRowIndex: hit ? hit.idx : null, dragOverRuleRowSide: hit ? hit.side : null });
    };
    const onUp = ev => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      if (!dragging) return;
      const hit = rowAt(ev.clientX, ev.clientY);
      this.setState({ draggingRuleRowIndex: null, dragOverRuleRowIndex: null, dragOverRuleRowSide: null });
      if (hit && hit.idx !== i) this.reorderRuleRow(colId, i, hit.idx, hit.side);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }
  reorderRuleRow(colId, draggedIdx, targetIdx, side) {
    const rows = (this.ruleDefRows(this.effectiveDef(colId)) || []).slice();
    if (!rows[draggedIdx]) return;
    const [moved] = rows.splice(draggedIdx, 1);
    let to = draggedIdx < targetIdx ? targetIdx - 1 : targetIdx;
    if (side === 'after') to += 1;
    rows.splice(to, 0, moved);
    this.commitRuleRows(colId, rows);
  }

  toggleColMenu(colId, e) {
    const isOpen = this.state.openColMenuId === colId;
    let anchorLeft = 0, anchorTopPx = 0, anchorBottomPx = 0, openUpward = false, maxHeightPx = 400;
    if (!isOpen && e && e.currentTarget && e.currentTarget.getBoundingClientRect) {
      const a = this.computeAnchor(e.currentTarget, 200);
      const estimatedMenuHeight = 280;
      openUpward = a.spaceBelow < estimatedMenuHeight && a.spaceAbove > a.spaceBelow;
      anchorLeft = a.left; anchorTopPx = a.bottom + 4; anchorBottomPx = a.upwardOffsetPx;
      maxHeightPx = Math.max(120, (openUpward ? a.spaceAbove : a.spaceBelow) - 8);
    }
    this.setState({ openColMenuId: isOpen ? null : colId, colMenuAnchorLeft: anchorLeft, colMenuAnchorTopPx: anchorTopPx, colMenuAnchorBottomPx: anchorBottomPx, colMenuOpenUpward: openUpward, colMenuMaxHeightPx: maxHeightPx });
  }
  toggleAddField(e) {
    const isOpen = this.state.addFieldOpen;
    let anchorLeft = 0, anchorTopPx = 0, anchorBottomPx = 0, openUpward = false;
    let maxHeightPx = 400;
    if (!isOpen && e && e.currentTarget && e.currentTarget.getBoundingClientRect) {
      const a = this.computeAnchor(e.currentTarget, 230);
      const estimatedPopoverHeight = 280;
      openUpward = a.spaceBelow < estimatedPopoverHeight && a.spaceAbove > a.spaceBelow;
      anchorLeft = a.left; anchorTopPx = a.bottom + 4; anchorBottomPx = a.upwardOffsetPx;
      maxHeightPx = Math.max(120, (openUpward ? a.spaceAbove : a.spaceBelow) - 16);
    }
    this.setState(st => ({ addFieldOpen: !st.addFieldOpen, addFieldAnchorLeft: anchorLeft, addFieldAnchorTopPx: anchorTopPx, addFieldAnchorBottomPx: anchorBottomPx, addFieldOpenUpward: openUpward, addFieldMaxHeightPx: maxHeightPx }));
  }
  startMobileSheetDrag(e) {
    const touch = e.touches && e.touches[0];
    if (!touch) return;
    const startY = touch.clientY;
    const onMove = (ev) => {
      const t2 = ev.touches && ev.touches[0];
      if (!t2) return;
      if (ev.cancelable) ev.preventDefault();
      const delta = Math.max(0, t2.clientY - startY);
      this.setState({ mobileSheetDragging: true, mobileSheetDragY: delta });
    };
    const onEnd = () => {
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      const delta = this.state.mobileSheetDragY || 0;
      const wasRow = this.state.mobileActiveSheet === 'row';
      this.setState({ mobileSheetDragging: false, mobileSheetDragY: 0 });
      if (delta > 90) {
        this.setState({ mobileSettingsSection: null });
        const mq = () => this.setState({ mobileActiveSheet: null });
        mq();
        if (wasRow) this.closeSlideOver();
      }
    };
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
  }
  startColumnResize(colId, defaultWidth, e) {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = this.state.columnWidths[colId] || defaultWidth;
    const onMove = (ev) => {
      const next = Math.max(28, startWidth + (ev.clientX - startX));
      this.setState(s => ({ columnWidths: { ...s.columnWidths, [colId]: next } }));
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }
  moveColumn(colId, dir) {
    this.setState(s => {
      const order = [...s.columnOrder];
      const from = order.indexOf(colId);
      if (from === -1) return {};
      order.splice(from, 1);
      let to = from;
      if (dir === 'left') to = Math.max(0, from - 1);
      else if (dir === 'right') to = Math.min(order.length, from + 1);
      else if (dir === 'start') to = 0;
      else if (dir === 'end') to = order.length;
      order.splice(to, 0, colId);
      return { columnOrder: order, openColMenuId: null };
    });
  }
  hideField(colId) {
    this.setState(s => ({ columnOrder: s.columnOrder.filter(id => id !== colId), hiddenFieldIds: [...s.hiddenFieldIds, colId], openColMenuId: null }));
  }
  showField(colId) {
    this.setState(s => ({ hiddenFieldIds: s.hiddenFieldIds.filter(id => id !== colId), columnOrder: [...s.columnOrder, colId] }));
  }
  deleteField(colId) {
    this.setState({ openColMenuId: null });
    this.confirmAction('Delete this field for every issue? This cannot be undone.', () => {
      const label = (this.state.fieldDefs[colId] || {}).label || colId;
      this.appendProjectHistory({ text: '"' + label + '" deleted', field: colId, value: null });
      this.setState(s => {
        const issues = s.issues.map(iss => { const values = { ...iss.values }; delete values[colId]; return { ...iss, values }; });
        return {
          issues,
          columnOrder: s.columnOrder.filter(id => id !== colId),
          hiddenFieldIds: s.hiddenFieldIds.filter(id => id !== colId)
        };
      });
    }, 'Delete');
  }

  // Keeps only the latest field-tagged entry per field (any origin);
  // narrative entries (create, link start/error, merge notes — anything
  // with no .field) are always retained, same as comments always are —
  // matching docs/FORMAT.md's original full-vs-squashed distinction, just
  // applied to this app's actual history shape instead of an events array.
  redactHistoryEntry(issueId, entryId) {
    this.confirmAction('Redact this history entry? Its content will be permanently removed -- this can\'t be undone.', () => {
      this.setState(s => ({
        issues: s.issues.map(iss => {
          if (iss.id !== issueId) return iss;
          const fields = { ...iss.fields };
          for (const colId in fields) {
            const history = fields[colId].history || [];
            if (!history.some(h => h.id === entryId && !h.redacted)) continue;
            fields[colId] = { history: history.map(h => h.id === entryId ? redactEntry(h) : h) };
          }
          return { ...iss, fields };
        })
      }));
    }, 'Redact');
  }
  redactProjectHistoryEntry(entryId) {
    this.confirmAction('Redact this history entry? Its content will be permanently removed -- this can\'t be undone.', () => {
      this.setState(s => ({
        projectHistory: s.projectHistory.map(h => h.id !== entryId || h.redacted ? h : redactProjectEntry(h))
      }));
    }, 'Redact');
  }
  redactCommentStreamEntry(issueId, fieldId, commentId) {
    this.confirmAction('Redact this comment? Its content will be permanently removed -- this can\'t be undone.', () => {
      this.setState(s => ({
        issues: s.issues.map(iss => iss.id !== issueId ? iss : {
          ...iss, fields: { ...iss.fields, [fieldId]: { history: ((iss.fields[fieldId] && iss.fields[fieldId].history) || []).map(c => c.id !== commentId || c.redacted ? c : redactEntry(c)) } }
        })
      }));
    }, 'Redact');
  }
  redactProjectComment(commentId) {
    this.confirmAction('Redact this comment? Its content will be permanently removed -- this can\'t be undone.', () => {
      this.setState(s => ({
        projectComments: s.projectComments.map(c => c.id !== commentId || c.redacted ? c : redactEntry(c))
      }));
    }, 'Redact');
  }
  startEditProjectComment(commentId, currentText) { this.setState({ editingProjectCommentId: commentId, editProjectCommentDraft: currentText }); }
  cancelEditProjectComment = () => { this.setState({ editingProjectCommentId: null, editProjectCommentDraft: '' }); };
  saveEditProjectComment = () => {
    const id = this.state.editingProjectCommentId;
    const text = this.translateWigwagLinksInText(this.state.editProjectCommentDraft.trim());
    if (!id || !text) { this.cancelEditProjectComment(); return; }
    this.requireAttribution(() => {
      const projectId = this.state.projectId;
      const entryBase = {
        id, actor: this.displayName(), text,
        sortKey: this.nextSortKey()
      };
      commitSignedEntry(entryBase, {
        signable: signableProjectCommentEntryPayload(projectId, entryBase),
        redacted: redactedEntryPayload(projectId, entryBase)
      }, {
        sign: (payload) => this.signPayload(payload),
        insertUnsigned: (entry) => this.setState(s => ({
          editingProjectCommentId: null, editProjectCommentDraft: '',
          projectComments: [
            ...s.projectComments.map(c => (c.id === id && !c.redacted) ? redactEntry(c) : c),
            entry
          ]
        })),
        patchSignature: (pid, sortKey, sig, pubKey) => this.setState(st => ({
          projectComments: st.projectComments.map(c => c.id === pid && c.sortKey === sortKey ? { ...c, sig, pubKey } : c)
        })),
        currentPubKey: () => this.state.identityPublicKeyJwk
      });
    });
  };
  buildSourceText(mode) {
    const s = this.state;
    const meta = s.projects.find(m => m.id === s.projectId);
    return buildSourceText(mode, {
      projectId: s.projectId, projectName: meta ? meta.name : undefined,
      fieldDefs: s.fieldDefs, projectHistory: s.projectHistory,
      projectNotes: s.projectNotes, projectComments: s.projectComments, issues: s.issues
    });
  }
  // Tracker #122 (a61676e0): the real "share this with someone else"
  // export text -- buildSourceText's existing output, with a signed
  // envelope prepended (see wigwag-core.js's own comment on
  // buildExportEnvelope for why this reuses the existing per-entry
  // ECDSA identity keys rather than real SSH signatures).
  async buildSignedExportText(mode) {
    const s = this.state;
    const meta = s.projects.find(m => m.id === s.projectId);
    const recordsBody = this.buildSourceText(mode);
    const envelope = await buildExportEnvelope({
      exportedBy: s.identityEmail || '',
      exportedAt: new Date().toISOString(),
      project: meta ? meta.name : undefined,
      tracker: 'Issues',
      recordsBody,
      publicKeyJwk: s.identityPublicKeyJwk,
      privateKeyJwk: s.identityPrivateKeyJwk
    });
    return JSON.stringify(envelope) + '\n' + recordsBody;
  }
  parseJsonl(text) {
    return parseJsonl(text, this.state.fieldDefs);
  }
  // Tracker #122 (a61676e0): parses/verifies any envelope on an incoming
  // file/paste and classifies its provenance -- runs alongside (not
  // instead of) the existing parseJsonl/startMerge pipeline, since
  // parseJsonl already tolerates an envelope line fine (unrecognized
  // `type`s are silently skipped). On a genuinely first-seen signed
  // sender, records their fingerprint immediately (no gate to pass, per
  // the handoff's own "nothing here is a gate" rule); a KEY CHANGE is
  // never auto-trusted -- accepting a rotated key is the one real
  // decision in this whole flow, and stays unresolved until a future
  // "Trust this key" UI (tracker #124) acts on it.
  async classifyIngestProvenance(text) {
    const { envelope, recordsBody } = parseExportEnvelope(text);
    const { hashValid, sigValid } = await verifyExportEnvelope(envelope, recordsBody);
    let senderTrust = null, fingerprint = null;
    if (envelope && envelope.sig && envelope.sig.pubKeyJwk) {
      fingerprint = await fingerprintPublicKey(envelope.sig.pubKeyJwk);
      senderTrust = classifySenderTrust(this.state.exportTrustStore, envelope.exported_by, fingerprint);
      if (senderTrust.state === 'first-seen') {
        const updated = rememberSenderTrust(this.state.exportTrustStore, envelope.exported_by, fingerprint, envelope.sig.pubKeyJwk, new Date().toISOString());
        this.setState({ exportTrustStore: updated });
        try { localStorage.setItem(EXPORT_TRUST_KEY, JSON.stringify(updated)); } catch (e) {}
      }
    }
    const provenance = classifyExportProvenance({ envelope, hashValid, sigValid, senderTrust });
    this.setState({ lastIngestProvenance: { envelope, provenance, fingerprint } });
    return { envelope, provenance, fingerprint };
  }
  // Strips characters illegal (or awkward) in filenames on any common OS;
  // spaces and case are left as-is for readability.
  sanitizeFilename(s) {
    let out = s || 'tracker';
    '\\/:*?"<>|'.split('').forEach(ch => { out = out.split(ch).join('-'); });
    return out.trim() || 'tracker';
  }
  // One real signed "Save full project file…" export per project OWNED
  // BY ONE IDENTITY (tracker 46b36422: the original version of this
  // bundled every local project regardless of identity -- "you shouldn't
  // send all your projects" across an identity boundary that's meant to
  // stay strictly separate, so this is scoped by identityId instead, and
  // only reachable from that identity's own Settings panel, not a
  // global Send-menu button). Same docStore.getDoc + hydrateProject/
  // hydrateIssue pattern stageRefreshJob already uses to read another
  // project's data without switching into it, zipped together via the
  // existing xlsxBuildZip (a plain, format-agnostic zip builder despite
  // the name -- entries are just {name, content} strings). A
  // disambiguating numeric suffix handles two projects that happen to
  // share a sanitized filename.
  async buildIdentityProjectsZip(identityId) {
    const s = this.state;
    // Sourced from the identity record itself, not s.identityEmail/
    // s.identityPublicKeyJwk/s.identityPrivateKeyJwk -- those happen to
    // match identityId today (the only call site switches to this
    // identity before ever reaching this), but reading them from the
    // identity directly means this function is correct regardless, not
    // reliant on that always being true.
    const identity = s.identities.find(i => i.id === identityId) || {};
    const usedNames = new Set();
    const entries = [];
    for (const meta of s.projects) {
      if (meta.identityId !== identityId) continue;
      const doc = await docStore.getDoc(meta.id);
      if (!doc) continue;
      const { fieldDefs, projectHistory, projectNotes } = hydrateProject(doc.fieldDefs, doc.projectHistory || [], doc.projectNotes || '');
      const issues = (doc.issues || []).map(iss => hydrateIssue(iss, fieldDefs));
      const recordsBody = buildSourceText('full', {
        projectId: meta.id, projectName: meta.name,
        fieldDefs, projectHistory, projectNotes,
        projectComments: doc.projectComments, issues
      });
      const envelope = await buildExportEnvelope({
        exportedBy: identity.email || '', exportedAt: new Date().toISOString(),
        project: meta.name, tracker: 'Issues', recordsBody,
        publicKeyJwk: identity.signingPublicKeyJwk, privateKeyJwk: identity.signingPrivateKeyJwk
      });
      let name = this.sanitizeFilename(meta.name || 'tracker') + '.jsonl';
      let suffix = 2;
      while (usedNames.has(name)) { name = this.sanitizeFilename(meta.name || 'tracker') + ' (' + suffix + ').jsonl'; suffix++; }
      usedNames.add(name);
      entries.push({ name, content: JSON.stringify(envelope) + '\n' + recordsBody });
    }
    return xlsxBuildZip(entries);
  }
  exportFilename(ext) {
    const meta = this.state.projects.find(m => m.id === this.state.projectId);
    const name = this.sanitizeFilename(meta ? meta.name : 'tracker');
    const maxTs = this.lastChangeTimestamp();
    const d = maxTs ? new Date(maxTs) : new Date();
    const pad = n => String(n).padStart(2, '0');
    const stamp = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + pad(d.getMinutes());
    return name + ' ' + stamp + '.' + (ext || 'jsonl');
  }
  // Fetches this page's own current source, strips any stale embedded
  // snapshot from a previous export, and inserts a fresh one (this
  // project's squashed JSONL, same reduced form the "JSONL squashed"
  // download already offers) right before </body> -- the result is a
  // complete, independently-editable copy of this same app, not a read-only
  // rendering.
  async buildHtmlExport() {
    const ownHtml = window.__wigwagOwnSource;
    if (!ownHtml) throw new Error('this page\'s own source hasn\'t been captured yet -- try reloading first');
    // Strip any snapshot from an earlier export/re-export before inserting
    // a fresh one -- bounded by distinctive comment markers rather than a
    // generic terminator like the assignment's own trailing ";", since the
    // squashed JSONL payload itself could easily contain a literal
    // semicolon (prose, comments, titles) that would otherwise truncate a
    // naive non-greedy match early.
    const stripped = ownHtml.replace(/<script>\/\*wigwag-export-snapshot\*\/[\s\S]*?\/\*\/wigwag-export-snapshot\*\/<\/script>\s*/g, '');
    const snapshotJson = JSON.stringify(this.buildSourceText('squashed')).replace(/<\//g, '<\\u002F');
    const snapshotScript = '<script>/*wigwag-export-snapshot*/window.__wigwagExportSnapshot = ' + snapshotJson + ';/*\/wigwag-export-snapshot*/<\/script>\n';
    const headIdx = stripped.indexOf('<head>');
    if (headIdx === -1) throw new Error('could not find <head> in this page\'s own source');
    const insertAt = headIdx + '<head>'.length;
    return stripped.slice(0, insertAt) + '\n' + snapshotScript + stripped.slice(insertAt);
  }
  commentStreamLatestText(issue, fieldId) {
    const entries = latestCommentsById((issue.fields[fieldId] && issue.fields[fieldId].history) || []);
    if (!entries.length) return '';
    return entries.reduce((a, b) => (a.sortKey || 0) >= (b.sortKey || 0) ? a : b).text || '';
  }
  csvCellValue(def, value) {
    if (def && def.type === 'timestamp') return value == null ? '' : new Date(value).toISOString();
    if (def && def.type === 'select') {
      const opt = (def.options || []).find(o => o.id === value);
      return opt ? opt.label : (value == null ? '' : String(value));
    }
    if (def && def.type === 'multiselect') {
      const ids = Array.isArray(value) ? value : (value ? [value] : []);
      return ids.map(id => { const opt = (def.options || []).find(o => o.id === id); return opt ? opt.label : id; }).join('; ');
    }
    return value == null ? '' : String(value);
  }
  csvEscape(v) {
    const str = String(v == null ? '' : v);
    return /[",\r\n]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
  }
  // Leading id column (tracker 728eeac8) -- closes the round-trip for
  // re-importing this same CSV later to update the project it came
  // from: CSV_ID_COLUMN_HEADER's own header text is chosen to be
  // unlikely for a real field to share, and import never trusts it
  // positionally anyway (only by this exact header match, and only if
  // its values actually look like real existing issue ids -- see
  // buildCsvImportPlan, wigwag-core.js). A plain, non-field sentinel
  // id ('__wigwag_id__') keeps it out of the normal fieldDefs-lookup
  // path below rather than needing a real fieldDef for it.
  buildCsvText() {
    const s = this.state;
    const fieldDefs = s.fieldDefs;
    const colIds = ['__wigwag_id__', 'title', ...realColumnOrder(s.columnOrder)];
    const header = colIds.map(id => this.csvEscape(id === '__wigwag_id__' ? CSV_ID_COLUMN_HEADER : (fieldDefs[id] ? fieldDefs[id].label : id))).join(',');
    const rows = s.issues.filter(iss => !iss.deleted).map(iss => colIds.map(id => {
      if (id === '__wigwag_id__') return this.csvEscape(iss.id);
      return this.csvEscape(this.csvCellValue(fieldDefs[id], fieldDefs[id].type === 'commentStream' ? this.commentStreamLatestText(iss, id) : iss.values[id]));
    }).join(','));
    return [header, ...rows].join('\r\n');
  }
  // Bulk bar "Copy as…" (Markdown / CommonMark HTML): the selected rows
  // as a table, limited to what's actually on screen -- only selected rows
  // still visible under the current filter (effectiveSelectedIds), in the
  // table's current row order, and only the visible columns (Title +
  // columnOrder, which already excludes hidden fields), in on-screen
  // order. Each cell is first reduced to format-neutral "parts" (plain
  // strings and { label, url } links) from the same readOnly cell
  // view-models the grid renders, so a value reads the way it does on
  // screen (option labels, formatted dates, a resolved ref's label/title);
  // each output format then renders those parts its own way.
  refUrlForCopy(ref) {
    if (!ref) return null;
    if (ref.system === 'wigwag') return this.editValueForRef(ref, '');
    const n = normalizeRef(ref);
    return (n && n.href) || null;
  }
  copyPartsForTextCell(cell, ref) {
    const text = cell.displayText && cell.displayText !== '—' ? cell.displayText : '';
    if (cell.isMarkdownText) return cell.rawText ? [cell.rawText] : [];
    if (cell.isRef) return [{ label: cell.refLabel, url: cell.hasHref ? cell.refHref : null }];
    if (!cell.hasRef) return text ? [text] : [];
    const url = cell.isWigwagRef ? this.refUrlForCopy(ref) : (cell.hasHref ? cell.refHref : null);
    const label = cell.refLabel || '';
    if (!text || text === label) return [{ label: label || text, url }];
    return [text + ' (', { label, url }, ')'];
  }
  copyCellParts(issue, colId) {
    if (colId === 'title') {
      const cell = this.buildTextCell(issue, 'title', issue.values.title, '', true, true);
      return this.copyPartsForTextCell(cell, issue.fieldRefs && issue.fieldRefs.title);
    }
    const def = this.effectiveDef(colId);
    if (!def) return [];
    const value = issue.values[colId];
    const optPill = o => ({ label: (o.emoji ? o.emoji + ' ' : '') + o.label, color: o.color || 'gray' });
    if (def.type === 'select') {
      const opt = (def.options || []).find(o => o.id === value);
      return opt ? [{ pills: [optPill(opt)] }] : [];
    }
    if (def.type === 'multiselect') {
      const ids = Array.isArray(value) ? value : (value ? [value] : []);
      const order = (def.options || []).map(o => o.id);
      const pills = ids.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b))
        .map(id => { const o = (def.options || []).find(x => x.id === id); return o ? optPill(o) : { label: id, color: 'gray' }; });
      return pills.length ? [{ pills }] : [];
    }
    if (def.type === 'date') return value ? [formatDateDisplay(value, def)] : [];
    // Absolute, not the grid's relative "3d ago" -- a pasted table outlives
    // the moment it was copied in, and a relative age would silently rot.
    if (def.type === 'timestamp') {
      if (!value) return [];
      const d = new Date(value), pad = n => String(n).padStart(2, '0');
      return [d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())];
    }
    if (def.type === 'commentStream') { const t = this.commentStreamLatestText(issue, colId); return t ? [t] : []; }
    if (def.type === 'issue' && Array.isArray(value)) {
      const refs = Array.isArray(issue.fieldRefs && issue.fieldRefs[colId]) ? issue.fieldRefs[colId] : [];
      const parts = [];
      value.forEach((text, i) => {
        if (i > 0) parts.push(', ');
        const ref = refs[i] || null;
        parts.push(ref ? { label: this.resolveIssuePillLabel(ref, text) || text, url: this.refUrlForCopy(ref) } : text);
      });
      return parts;
    }
    const cell = this.buildTextCell(issue, colId, value, '', true, false);
    return this.copyPartsForTextCell(cell, issue.fieldRefs && issue.fieldRefs[colId]);
  }
  selectionCopyGrid() {
    const s = this.state;
    const colIds = ['title', ...realColumnOrder(s.columnOrder).filter(id => s.fieldDefs[id])];
    const issues = this.effectiveSelectedIds().map(id => this.findIssue(id)).filter(Boolean);
    const header = colIds.map(id => id === 'title' ? ((s.fieldDefs.title && s.fieldDefs.title.label) || 'Title') : s.fieldDefs[id].label);
    const rows = issues.map(iss => colIds.map(id => this.copyCellParts(iss, id)));
    return { header, rows };
  }
  markdownTableEscape(text) {
    return String(text == null ? '' : text).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
  }
  markdownFromParts(parts) {
    return parts.map(p => {
      if (typeof p === 'string') return this.markdownTableEscape(p);
      if (p.pills) return this.markdownTableEscape(p.pills.map(x => x.label).join(', '));
      const text = this.markdownTableEscape(p.label || p.url || '').replace(/([\[\]])/g, '\\$1');
      return p.url ? '[' + text + '](' + String(p.url).replace(/[()\s|]/g, c => encodeURIComponent(c)) + ')' : text;
    }).join('').trim();
  }
  buildSelectionMarkdownTable() {
    const { header, rows } = this.selectionCopyGrid();
    const head = header.map(h => this.markdownTableEscape(h).trim());
    const body = rows.map(r => r.map(parts => this.markdownFromParts(parts)));
    // Padded to a common width per column so the raw text reads as a
    // table too, not just once rendered. Array.from counts code points,
    // close enough for alignment (wide CJK/emoji can still drift by a
    // column, harmless -- any GFM renderer ignores padding entirely).
    const len = t => Array.from(t).length;
    const widths = head.map((_, c) => Math.max(3, ...[head, ...body].map(r => len(r[c]))));
    const line = cells => '| ' + cells.map((t, c) => t + ' '.repeat(widths[c] - len(t))).join(' | ') + ' |';
    return [line(head), '| ' + widths.map(w => '-'.repeat(w)).join(' | ') + ' |', ...body.map(line)].join('\n');
  }
  // Select/multiselect pill colours for the HTML copy, as literal hex:
  // Matrix's HTML subset strips style= (so no border-radius/padding), but
  // Element keeps data-mx-bg-color / data-mx-color on <span>, which takes
  // only #rrggbb -- not the oklch()/var() tokens COLORS holds. These are
  // the light-theme --c26..--c42 / --surface-selected / --n59 values
  // converted to sRGB; light bg + dark fg stays readable on Element's
  // dark theme too. Non-breaking spaces stand in for the pill's padding.
  static COPY_PILL_HEX = {
    gray: { bg: '#eceff1', fg: '#4b4d50' }, blue: { bg: '#d9effd', fg: '#005589' },
    red: { bg: '#ffe3df', fg: '#90101a' }, amber: { bg: '#fcedcd', fg: '#7e4b00' },
    green: { bg: '#d5f5da', fg: '#0b5d2a' }, teal: { bg: '#d1f3f2', fg: '#005e60' },
    pink: { bg: '#ffe2ee', fg: '#8a2b60' }, purple: { bg: '#efe6ff', fg: '#603b93' }
  };
  // CommonMark HTML: a plain <table>/<thead>/<tbody> block in exactly the
  // shape Tom specified. No "/html " prefix (that was Element's slash
  // command, so it only made sense pasted into Element). Text is
  // HTML-escaped, newlines become <br>, refs become <a>.
  htmlFromParts(parts) {
    const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return parts.map(p => {
      if (typeof p === 'string') return esc(p).replace(/\r?\n/g, '<br>');
      if (p.pills) return p.pills.map(x => {
        const c = this.constructor.COPY_PILL_HEX[x.color] || this.constructor.COPY_PILL_HEX.gray;
        return '<span data-mx-bg-color="' + c.bg + '" data-mx-color="' + c.fg + '">&nbsp;' + esc(x.label) + '&nbsp;</span>';
      }).join(' ');
      const label = esc(p.label || p.url || '');
      return p.url ? '<a href="' + esc(p.url) + '">' + label + '</a>' : label;
    }).join('').trim();
  }
  buildSelectionHtmlTable() {
    const { header, rows } = this.selectionCopyGrid();
    const esc = t => this.htmlFromParts([t]);
    const out = ['<table>', '  <thead>', '    <tr>'];
    header.forEach(h => out.push('      <th>' + esc(h) + '</th>'));
    out.push('    </tr>', '  </thead>', '  <tbody>');
    rows.forEach(r => {
      out.push('    <tr>');
      r.forEach(parts => out.push('      <td>' + this.htmlFromParts(parts) + '</td>'));
      out.push('    </tr>');
    });
    out.push('  </tbody>', '</table>');
    return out.join('\n');
  }
  copySelectionAs = format => {
    const text = format === 'html' ? this.buildSelectionHtmlTable() : this.buildSelectionMarkdownTable();
    this.writeToClipboard(text).catch(() => {});
    this.setState({ markdownCopiedKey: 'bulk-table', bulkCopyMenuOpen: false });
    clearTimeout(this._markdownCopyTimer);
    this._markdownCopyTimer = setTimeout(() => {
      this.setState(st => st.markdownCopiedKey === 'bulk-table' ? { markdownCopiedKey: null } : {});
    }, 1400);
  };
  buildXlsxBytes() {
    const s = this.state;
    const colIds = ['title', ...realColumnOrder(s.columnOrder)];
    const meta = s.projects.find(p => p.id === s.projectId);
    // buildXlsxWorkbook reads issue.values[colId] directly and has no
    // concept of commentStreams -- pre-resolve those fields' cells to
    // their latest entry text on a throwaway copy, same value a CSV
    // export would show, rather than teaching the shared xlsx builder
    // about a field type it otherwise never needs to know exists.
    const commentStreamColIds = colIds.filter(id => s.fieldDefs[id] && s.fieldDefs[id].type === 'commentStream');
    const liveIssues = s.issues.filter(iss => !iss.deleted);
    const issuesForXlsx = commentStreamColIds.length
      ? liveIssues.map(iss => ({ ...iss, values: { ...iss.values, ...Object.fromEntries(commentStreamColIds.map(id => [id, this.commentStreamLatestText(iss, id)])) } }))
      : liveIssues;
    return buildXlsxWorkbook({ sheetName: meta ? meta.name : 'Sheet1', colIds, fieldDefs: s.fieldDefs, issues: issuesForXlsx });
  }
  // Downloads never actually worked in the real desktop app: every export
  // path (JSONL/CSV/XLSX/HTML) funneled through the browser-only Blob+
  // <a download> mechanism below, which WRY's webview has no native
  // download manager to catch -- it silently did nothing. Tauri-aware
  // now: when the dialog/fs plugins are present, shows a real native
  // "Save As" dialog and writes the file directly. `text` may be a
  // plain string (JSONL/CSV/HTML) or a Uint8Array (XLSX/zip bytes) --
  // fs.writeFile always wants bytes, so a string input is encoded here
  // rather than needing two separate write calls.
  isTauriDownloadRuntime = () => !!(window.__TAURI__ && window.__TAURI__.dialog && window.__TAURI__.fs);
  downloadTextFile(text, filename, mimeType) {
    if (this.isTauriDownloadRuntime()) {
      const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : text;
      window.__TAURI__.dialog.save({ defaultPath: filename }).then(path => {
        if (!path) return; // user cancelled the save dialog
        return window.__TAURI__.fs.writeFile(path, bytes);
      }).catch(err => window.alert('Could not save the file: ' + err.message));
      return;
    }
    const blob = new Blob([text], { type: mimeType || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  lastChangeTimestamp() {
    let maxTs = 0;
    // issueActivitySortKeys (format v2) already walks every field on the
    // issue, comment-stream fields included, in one pass.
    for (const iss of this.state.issues) {
      for (const sk of issueActivitySortKeys(iss)) { if (sk > maxTs) maxTs = sk; }
    }
    for (const c of (this.state.projectComments || [])) { if (c.sortKey && c.sortKey > maxTs) maxTs = c.sortKey; }
    return maxTs;
  }
  lastUpdatedLabel() {
    const maxTs = this.lastChangeTimestamp();
    return maxTs ? new Date(maxTs).toISOString() : '';
  }
  githubSyncLabel() {
    const status = this.state.githubSyncStatus;
    if (status === 'syncing') return 'Syncing…';
    if (status === 'error') return '⚠ Sync error — click to retry';
    if (status === 'synced') return 'Synced' + this.githubSyncRelativeSuffix();
    return 'Not connected';
  }
  githubSyncRelativeSuffix() {
    const at = this.state.githubLastSyncedAt;
    if (!at) return '';
    const mins = Math.round((Date.now() - at) / 60000);
    if (mins < 1) return ' just now';
    if (mins < 60) return ' ' + mins + 'm ago';
    return ' ' + Math.round(mins / 60) + 'h ago';
  }
  githubSyncColor() {
    const colors = {
      syncing: 'var(--text-muted)',
      error: 'var(--danger-ink)',
      synced: 'var(--c50)',
      disconnected: 'var(--text-muted)'
    };
    return colors[this.state.githubSyncStatus] || colors.disconnected;
  }
  onGithubSyncIndicatorClick() {
    const status = this.state.githubSyncStatus;
    // Retrying a connect can never fix a rejected credential -- it would
    // just fail the exact same way again. Route straight to where it
    // gets fixed instead (tracker 1e557816, Commit 4).
    if (status === 'error' && this.state.githubSyncTokenExpired) window.open(GITHUB_TOKEN_LIST_URL, '_blank', 'noopener');
    else if (status === 'error') this.connectGithubRepo();
    else window.open(this.githubFileUrl(), '_blank', 'noopener');
  }
  githubFileUrl() {
    const repo = (this.state.githubRepo || '').trim();
    const path = (this.state.githubRepoPath || 'tracker.jsonl').trim();
    const branch = (this.state.githubRepoBranch || '').trim() || 'HEAD';
    const encodedPath = path.split('/').filter(Boolean).map(encodeURIComponent).join('/');
    return 'https://github.com/' + repo + '/blob/' + encodeURIComponent(branch) + '/' + encodedPath;
  }
  // Any change to WHICH file is being synced (repo, path, branch, or the
  // token used to reach it) invalidates everything this instance thinks
  // it knows about the previous target and re-verifies against the new
  // one immediately, rather than silently coasting on stale status until
  // some unrelated content edit happens to trigger the next auto-push.
  // See connectGithubRepo's own comment for the incident this closes.
  // Tracker 033296ea: the GitHub token field used to commit (and retry
  // sync) on every keystroke, same as onGithubConnectionSettingChange's
  // other fields -- a bad paradigm for editing a credential specifically
  // (Tom: typing a replacement character-by-character hammered sync
  // with a half-typed token the whole time). onGithubTokenChange now
  // only ever updates githubTokenDraft; nothing commits/retries until
  // onSaveGithubToken.
  onSaveGithubToken() {
    const value = (this.state.githubTokenDraft || '').trim();
    this.setState({ githubTokenDraft: null });
    this.updateActiveIdentityField('githubToken', value, 'githubToken');
    if (this.isTauriConnectorRuntime()) {
      const identityId = this.state.activeIdentityId;
      // githubTokenConfigured only flips once the keychain write/delete
      // has actually CONFIRMED -- flipping it first (optimistically)
      // would let persistIdentities redact the real token out of
      // localStorage before the keychain genuinely has it, silently
      // losing it for good if that write then fails (same resilience
      // reasoning setConnectorCredential's own comment already gives).
      const op = value
        ? window.__TAURI__.core.invoke('identity_credential_set', { identityId, field: 'githubToken', value })
        : window.__TAURI__.core.invoke('identity_credential_delete', { identityId, field: 'githubToken' });
      op.then(() => {
        this.setState(s => ({ identities: s.identities.map(i => i.id === identityId ? { ...i, githubTokenConfigured: !!value } : i) }));
      }).catch(e => console.error('[wigwag] failed to save GitHub token to the keychain: ' + e.message));
    }
    // Same invalidate-stale-state-then-retry this field's siblings
    // (repo/path/branch/override) already do on every change -- this is
    // also the fix for tracker 03b7aeea (nothing used to re-trigger
    // sync after fixing a broken token; only a full reload did).
    this.setState({ githubSyncStatus: 'disconnected', githubSyncError: '', githubSyncTokenExpired: false }, () => {
      if (document.hidden) return;
      if ((this.state.githubRepo || '').trim().includes('/')) this.connectGithubRepo();
    });
  }
  onCancelGithubToken() {
    this.setState({ githubTokenDraft: null });
    this.confirmGithubIdentityToken(this.state.githubToken); // re-checks the real committed token (cheap no-op if unchanged since it was last confirmed)
  }
  onGithubConnectionSettingChange(patch) {
    this._githubFileSha = null;
    this._githubEtag = null;
    this._githubLastSyncedText = null;
    this.setState({ ...patch, githubSyncStatus: 'disconnected', githubSyncError: '', githubSyncTokenExpired: false }, () => {
      if (document.hidden) return; // onBecameVisible picks this up once the tab is actually visible
      if ((this.state.githubRepo || '').trim().includes('/')) this.connectGithubRepo();
    });
  }
  // Connects (or reconnects) to the configured repo: pulls the current
  // remote file and reconciles it with local state via the SAME merge
  // path "Import & merge..." already uses -- empty/fresh local just
  // adopts remote, local with unsynced work merges instead of being
  // clobbered. A remote file that doesn't exist yet (404) means local is
  // authoritative -- push it as the initial commit.
  async connectGithubRepo() {
    const repo = (this.state.githubRepo || '').trim();
    if (!repo.includes('/')) {
      this.setState({ githubSyncStatus: 'error', githubSyncError: 'Set "owner/repo" in Settings first.', githubSyncTokenExpired: false });
      return;
    }
    // Captured up front -- a stale fetch resolving after the user has
    // switched to a different project must not attribute its result to
    // whatever project happens to be active by then (a real, plausible
    // cause of issues from one project turning up in an unrelated one).
    // Every step below re-checks this before touching shared state.
    const id = this.state.projectId;
    this.setState({ githubSyncStatus: 'syncing', githubSyncError: '' });
    const path = (this.state.githubRepoPath || 'tracker.jsonl').trim();
    const branch = (this.state.githubRepoBranch || '').trim();
    const token = (this.state.githubTokenOverride || '').trim() || this.state.githubToken;
    const result = await pullGithubFile({ fetchImpl: fetch, repo, path, branch, token });
    if (this.state.projectId !== id) return;
    if (result.status === 'not-found') { await this.pushToGithub(); return; }
    if (result.status === 'unauthorized') {
      this.setState(this.githubUnauthorizedSyncPatch());
      return;
    }
    if (result.status !== 'ok') {
      this.setState({ githubSyncStatus: 'error', githubSyncError: result.message || 'GitHub sync failed', githubSyncTokenExpired: false });
      return;
    }
    this._githubEtag = result.etag;
    this._githubFileSha = result.sha;
    try {
      const parsed = this.parseJsonl(result.text);
      if (this.state.projectId !== id) return;
      if (!parsed.fields && !parsed.issues.length) throw new Error('Remote file is not a valid tracker export.');
      // Tracker #133 (0b22b69e): classifyIngestProvenance already does
      // everything the paste/file "Apply update" flow uses (parse+verify
      // the envelope, record TOFU sender trust) -- reused here so a pull
      // via reconnect attributes to a real signer, not the generic "this
      // browser" fallback. Doesn't change startMerge's own "applies
      // immediately, no gate" behavior at all -- only enriches what gets
      // recorded in the merge log.
      const { envelope, provenance, fingerprint } = await this.classifyIngestProvenance(result.text);
      if (this.state.projectId !== id) return;
      const inboundInfo = { exportedBy: envelope ? envelope.exported_by : '', exportedAt: envelope ? envelope.exported_at : null, provenance, fingerprint, envelope };
      this.startMerge(parsed, inboundInfo);
      this.setState({ githubSyncStatus: 'synced', githubSyncError: '', githubSyncTokenExpired: false, githubLastSyncedAt: Date.now() });
    } catch (err) {
      if (this.state.projectId === id) this.setState({ githubSyncStatus: 'error', githubSyncError: err.message, githubSyncTokenExpired: false });
    }
  }
  // tracker 1e557816, Commit 4: a 401 from either pull or push is a
  // different, actionable situation from a generic sync failure --
  // GitHub rejected the credential outright, retrying the SAME request
  // can never fix that (unlike a transient network/5xx blip). Centralized
  // here so connectGithubRepo/pushToGithub both produce the exact same
  // message + flag, and onGithubSyncIndicatorClick can route to
  // regenerating the token (GITHUB_TOKEN_LIST_URL) instead of blindly
  // retrying a connect that's guaranteed to fail the same way again.
  githubUnauthorizedSyncPatch() {
    return { githubSyncStatus: 'error', githubSyncTokenExpired: true, githubSyncError: 'GitHub rejected this token -- it may have expired or been revoked. Regenerate it on GitHub, then try again.' };
  }
  // Background polling: every VISIBLE tab periodically re-checks the
  // remote file so a collaborator's push shows up without anyone
  // reloading -- no leader election, each tab decides independently via
  // document.hidden (multiple simultaneously-visible tabs each polling is
  // accepted, deliberately: GitHub's per-token rate limit has ample
  // headroom for this, see the ETag-based conditional polling below which
  // makes a routine no-op poll not count against it at all). Deliberately
  // quiet when nothing changed (no status flicker, no startMerge call) --
  // only a genuinely different blob sha triggers a real pull-and-merge,
  // via the exact same startMerge() path connect and "Import & merge..."
  // already use. Skips entirely while the tab is hidden, while a sync is
  // already in flight, or with no token configured -- and stays silent on
  // transient failures (network blip, rate limit) rather than surfacing
  // an error the way an explicit connect/push failure does; it just
  // tries again next interval.
  async pollGithubForRemoteChanges() {
    if (document.hidden) return;
    const id = this.state.projectId;
    const repo = (this.state.githubRepo || '').trim();
    if (!id || !repo.includes('/')) return;
    if (this.state.githubSyncStatus === 'syncing') return;
    const token = (this.state.githubTokenOverride || '').trim() || this.state.githubToken;
    if (!token) return;
    const path = (this.state.githubRepoPath || 'tracker.jsonl').trim();
    const branch = (this.state.githubRepoBranch || '').trim();
    try {
      const result = await pullGithubFile({ fetchImpl: fetch, repo, path, branch, token, etag: this._githubEtag });
      if (this.state.projectId !== id) return; // switched away while this was in flight
      if (result.status === 'not-modified' || result.status === 'not-found' || result.status === 'error' || result.status === 'unauthorized') return;
      this._githubEtag = result.etag || this._githubEtag;
      if (result.sha === this._githubFileSha) return;
      const parsed = this.parseJsonl(result.text);
      if (!parsed.fields && !parsed.issues.length) return;
      this.setState({ githubSyncStatus: 'syncing', githubSyncError: '' });
      this._githubFileSha = result.sha;
      // Tracker #133 (0b22b69e): same real-attribution treatment as
      // connectGithubRepo's own pull -- see that method's comment.
      const { envelope, provenance, fingerprint } = await this.classifyIngestProvenance(result.text);
      if (this.state.projectId !== id) return;
      const inboundInfo = { exportedBy: envelope ? envelope.exported_by : '', exportedAt: envelope ? envelope.exported_at : null, provenance, fingerprint, envelope };
      this.startMerge(parsed, inboundInfo);
      this.setState({ githubSyncStatus: 'synced', githubSyncError: '', githubSyncTokenExpired: false, githubLastSyncedAt: Date.now() });
    } catch (e) {
      // quiet -- see method comment
    }
  }
  // Pushes the current working copy. GitHub's own sha-conditional PUT is
  // what actually keeps this safe (a 409/422 means the file moved under
  // us; it never gets silently overwritten) -- connectGithubRepo() pulls
  // and merges the same way "Import & merge..." does, then this retries
  // the push itself right away, rather than leaving it to the next
  // debounced auto-push (componentDidUpdate's own
  // maybeScheduleGithubPush would otherwise re-arm a full fresh timer,
  // so a single conflict used to cost an entire extra debounce cycle
  // before recovering). retryDepth caps immediate retries at 3 so a
  // remote that's changing faster than we can catch up degrades to the
  // normal debounce cadence instead of hammering the API in a tight loop.
  async pushToGithub(retryDepth) {
    const repo = (this.state.githubRepo || '').trim();
    if (!repo.includes('/')) return;
    if (this._githubPushTimer) { clearTimeout(this._githubPushTimer); this._githubPushTimer = null; }
    const id = this.state.projectId;
    this.setState({ githubSyncStatus: 'syncing', githubSyncError: '' });
    const path = (this.state.githubRepoPath || 'tracker.jsonl').trim();
    const branch = (this.state.githubRepoBranch || '').trim();
    const token = (this.state.githubTokenOverride || '').trim() || this.state.githubToken;
    const recordsBody = this.buildSourceText('full');
    // Tracker #133 (0b22b69e): GitHub sync now carries a real signed
    // export envelope, the same one "Save project file..."/"Copy to
    // clipboard" already build via buildSignedExportText -- previously
    // GitHub sync pushed the bare records body, so any pull (background
    // poll or reconnect) had no exported_by to show, and Merge History
    // fell back to the generic "this browser" label for every one of
    // them. _githubLastSyncedText intentionally keeps tracking the
    // UNWRAPPED recordsBody, not this enveloped text -- every future
    // edit-check compares against buildSourceText('full') directly
    // (maybeScheduleGithubPush, and this method's own conflict-retry
    // guard just below), and the envelope's own exported_at timestamp
    // would otherwise make that comparison spuriously mismatch on every
    // check, even with zero real content changes.
    const meta = this.state.projects.find(m => m.id === this.state.projectId);
    const envelope = await buildExportEnvelope({
      exportedBy: this.state.identityEmail || '',
      exportedAt: new Date().toISOString(),
      project: meta ? meta.name : undefined,
      tracker: 'Issues',
      recordsBody,
      publicKeyJwk: this.state.identityPublicKeyJwk,
      privateKeyJwk: this.state.identityPrivateKeyJwk
    });
    const text = JSON.stringify(envelope) + '\n' + recordsBody;
    const result = await pushGithubFile({
      fetchImpl: fetch, repo, path, branch, token, text, sha: this._githubFileSha,
      commitMessage: buildGithubCommitMessage(this.state.issues.length),
      authorName: this.displayName(), authorEmail: (this.state.identityEmail && principalKind(this.state.identityEmail) === 'email') ? this.state.identityEmail : 'unknown@example.invalid'
    });
    if (this.state.projectId !== id) return;
    if (result.status === 'conflict') {
      await this.connectGithubRepo();
      const depth = (retryDepth || 0) + 1;
      if (this.state.projectId === id && depth <= 3 && this.buildSourceText('full') !== this._githubLastSyncedText) await this.pushToGithub(depth);
      return;
    }
    if (result.status === 'unauthorized') {
      this.setState(this.githubUnauthorizedSyncPatch());
      return;
    }
    if (result.status !== 'ok') {
      this.setState({ githubSyncStatus: 'error', githubSyncError: result.message || 'GitHub sync failed', githubSyncTokenExpired: false });
      return;
    }
    this._githubFileSha = result.sha;
    this._githubLastSyncedText = recordsBody;
    this.setState({ githubSyncStatus: 'synced', githubSyncError: '', githubSyncTokenExpired: false, githubLastSyncedAt: Date.now() });
  }
  // Debounced auto-push: fires a few seconds after the exportable state
  // (fieldDefs/issues/columnOrder, via buildSourceText) actually stops
  // changing, rather than on every render or every keystroke.
  maybeScheduleGithubPush() {
    const repo = (this.state.githubRepo || '').trim();
    if (!repo.includes('/')) return;
    // A hidden tab's edits still get persist()'d locally (unconditional,
    // unaffected) but don't auto-push until the tab is visible again --
    // see onBecameVisible, which checks immediately on refocus rather
    // than waiting for the next edit or debounce cycle.
    if (document.hidden) return;
    const text = this.buildSourceText('full');
    if (text === this._githubLastSyncedText) {
      if (this._githubPushTimer) { clearTimeout(this._githubPushTimer); this._githubPushTimer = null; }
      return;
    }
    if (this._githubPushTimer) clearTimeout(this._githubPushTimer);
    this._githubPushTimer = setTimeout(() => {
      this._githubPushTimer = null;
      if (document.hidden) return;
      if (this.state.githubSyncStatus === 'syncing') { this.maybeScheduleGithubPush(); return; }
      this.pushToGithub();
    }, this.githubPushDebounceMs || window.__wigwagPushDebounceMs || 4000);
  }
  toggleSourceView = () => this.setState(s => ({ sourceViewOpen: !s.sourceViewOpen, copyLabel: 'Copy' }));
  closeSourceView = () => this.setState({ sourceViewOpen: false });
  stopClick = e => e.stopPropagation();
  // See onCopyToClipboard's own comment for why a fallback exists at all:
  // navigator.clipboard.writeText() depends on a Permissions-Policy
  // delegation chain that, inside a third-party widget host (Element),
  // includes at least one ancestor frame wigwag itself has no way to add
  // an `allow` attribute to.
  writeToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => this.writeToClipboardFallback(text));
    }
    return this.writeToClipboardFallback(text);
  }
  writeToClipboardFallback(text) {
    return new Promise((resolve, reject) => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.left = '0';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) resolve(); else reject(new Error('execCommand copy failed'));
    });
  }
  copySource = () => {
    this.writeToClipboard(this.buildSourceText()).catch(() => {});
    this.setState({ copyLabel: 'Copied!' });
    setTimeout(() => this.setState({ copyLabel: 'Copy' }), 1500);
  };
  // The link is just this page's own current URL plus a hash -- portable
  // when wigwag.html is served from a stable, shared location, but a link
  // copied from a file:// -opened copy (or the desktop app's own internal
  // load URL) only resolves back on that same machine/install.
  copyShortRef = () => {
    if (!this.state.slideOverIssueId) return;
    this.writeToClipboard(this.state.slideOverIssueId).catch(() => {});
    this.setState({ slideOverRefCopyLabel: 'Copied' });
    setTimeout(() => this.setState({ slideOverRefCopyLabel: '' }), 1200);
  };
  // Live-reported (Tom): the project panel's header just said the static
  // word "project" above the name, unlike the issue slide-over's own
  // clickable short-id above an issue's title -- same pattern here too.
  copyProjectRef = () => {
    if (!this.state.projectId) return;
    this.writeToClipboard(this.state.projectId).catch(() => {});
    this.setState({ projectRefCopyLabel: 'Copied' });
    setTimeout(() => this.setState({ projectRefCopyLabel: '' }), 1200);
  };
  openJumpResult = (issueId) => {
    // Enter-triggered opens leave keyboard focus on the filter input (a
    // key event doesn't itself move focus) -- without this, the input's
    // own onFilterKeyDown would intercept the next Escape (dismissing the
    // panel instead of closing the slide-over that's now covering it,
    // since it stopPropagation()s before the global handler ever sees it).
    // A click-triggered open naturally blurs it already; this just makes
    // both paths land in the same state afterward.
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    this.openSlideOver(issueId);
  };
  // Global search (tracker #144, e9d61424): one flat index across every
  // project in this browser, built once per open (not per keystroke) --
  // the current project comes from live state, every other project from
  // its own localStorage doc, same source readActiveMilestoneDoc-style
  // helpers already use elsewhere for cross-project reads.
  buildGlobalSearchIndex() {
    const s = this.state;
    return s.projects.map(p => {
      if (p.id === s.projectId) {
        // Reported live: global search surfaced deleted issues -- not
        // filtered here (deliberately unlike summary.issues below, whose
        // OWN other consumers still want a deleted issue findable).
        return { project: p, issues: s.issues.filter(iss => !issueIsDeleted(iss)).map(iss => {
          let title = '';
          try { title = deriveIssueValues(iss, s.fieldDefs).title || ''; } catch (e) { title = (iss.values && iss.values.title) || ''; }
          const refTexts = Object.values(iss.fieldRefs || {}).flatMap(r => Array.isArray(r) ? r : [r]).map(fieldRefSearchText).filter(Boolean).map(t => t.toLowerCase());
          return { id: iss.id, title: String(title), refTexts };
        }) };
      }
      const summary = this._projectSummaries[p.id];
      return { project: p, issues: summary ? summary.issues.filter(iss => !iss.deleted) : [] };
    });
  }
  globalSearchMatches(q) {
    const raw = String(q || '').trim().toLowerCase();
    if (!raw) return [];
    const idq = raw.replace(/^#/, '');
    const idOk = idq.length >= 2 && /^[0-9a-f-]+$/.test(idq);
    const textOk = raw.length >= 2 && !raw.startsWith('#');
    const cur = this.state.projectId;
    const out = [];
    // Score tiers (lower = higher priority): 0 is an exact id/key match --
    // as deliberate a lookup as either kind gets, so it outranks kind
    // entirely. Below that, projects rank ahead of issues on a plain text
    // match (1 vs 2), and a linked-ref substring match (e.g. part of a
    // Jira key like CSI-123) is the weakest tier since it's a secondary
    // field, not the issue's own identity.
    (this._gsIndex || []).forEach(({ project, issues }) => {
      if (idOk && project.id.toLowerCase().startsWith(idq)) out.push({ kind: 'project', score: 0, project });
      else if (textOk && project.name.toLowerCase().includes(raw)) out.push({ kind: 'project', score: 1, project });
      issues.forEach(iss => {
        const refTexts = iss.refTexts || [];
        const refExact = textOk && refTexts.some(t => t === raw || t.endsWith('/' + raw));
        if ((idOk && iss.id.toLowerCase().startsWith(idq)) || refExact) out.push({ kind: 'issue', score: 0, project, iss });
        else if (textOk && iss.title.toLowerCase().includes(raw)) out.push({ kind: 'issue', score: 2, project, iss });
        else if (textOk && refTexts.some(t => t.includes(raw))) out.push({ kind: 'issue', score: 3, project, iss });
      });
    });
    out.sort((a, b) => (a.score - b.score) || ((b.project.id === cur) - (a.project.id === cur)));
    return out.slice(0, 30);
  }
  openGlobalSearch = () => {
    this._gsIndex = this.buildGlobalSearchIndex();
    this._gsPendingQuery = '';
    clearTimeout(this._gsDebounceTimer);
    this.setState({ globalSearchOpen: true, globalSearchQuery: '', globalSearchIndex: 0, switcherOpen: false, exportMenuOpen: false });
  };
  closeGlobalSearch = () => {
    clearTimeout(this._gsDebounceTimer);
    this.setState({ globalSearchOpen: false, globalSearchQuery: '', globalSearchIndex: 0 });
  };
  openGlobalSearchResult = (m) => {
    this.closeGlobalSearch();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const pid = m.project.id;
    const issueId = m.kind === 'issue' ? m.iss.id : null;
    if (pid === this.state.projectId) { if (issueId) this.openSlideOver(issueId); return; }
    const hash = '#/project/' + encodeURIComponent(pid) + (issueId ? '/issue/' + encodeURIComponent(issueId) : '');
    if (window.location.hash !== hash) history.pushState(null, '', hash);
    this.resolveDeepLinkFromHash(false);
  };
  onGlobalSearchKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.closeGlobalSearch(); return; }
    if (e.key === 'Enter') {
      // The query committed to state may be a debounce tick behind what's
      // actually typed (see globalSearchVals' onChange) -- Enter must act
      // on what's really in the box right now, not a stale prior query,
      // so it recomputes matches from the pending value directly rather
      // than trusting whatever's currently rendered.
      e.preventDefault();
      clearTimeout(this._gsDebounceTimer);
      const query = this._gsPendingQuery !== undefined ? this._gsPendingQuery : this.state.globalSearchQuery;
      const matches = this.globalSearchMatches(query);
      const m = matches[Math.min(this.state.globalSearchIndex || 0, matches.length - 1)];
      if (m) this.openGlobalSearchResult(m);
      return;
    }
    const matches = this.globalSearchMatches(this.state.globalSearchQuery);
    if (e.key === 'ArrowDown') { e.preventDefault(); this.setState(s => ({ globalSearchIndex: Math.min((s.globalSearchIndex || 0) + 1, Math.max(matches.length - 1, 0)) })); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); this.setState(s => ({ globalSearchIndex: Math.max((s.globalSearchIndex || 0) - 1, 0) })); return; }
  };
  globalSearchVals() {
    const s = this.state;
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
    const base = { open: s.globalSearchOpen, shortcutLabel: isMac ? '⌘K' : 'Ctrl K', onOpen: this.openGlobalSearch };
    if (!s.globalSearchOpen) return base;
    const q = s.globalSearchQuery || '';
    const qt = q.trim();
    const idq = qt.replace(/^#/, '');
    const matches = this.globalSearchMatches(q);
    const active = Math.min(s.globalSearchIndex || 0, Math.max(matches.length - 1, 0));
    const results = matches.map((m, i) => {
      const id = m.kind === 'issue' ? m.iss.id : m.project.id;
      const title = m.kind === 'issue' ? (m.iss.title || 'Untitled') : m.project.name;
      return {
        idSegments: splitHighlightSegments(id.slice(0, 8), idq),
        titleSegments: splitHighlightSegments(title, qt.startsWith('#') ? '' : qt),
        titleWeight: m.kind === 'project' ? 700 : 500,
        meta: m.kind === 'issue' ? m.project.name : 'Project',
        bg: i === active ? 'var(--c25)' : 'transparent',
        enterVisibility: i === active ? 'visible' : 'hidden',
        onClick: () => this.openGlobalSearchResult(m),
        onHover: () => { if ((this.state.globalSearchIndex || 0) !== i) this.setState({ globalSearchIndex: i }); }
      };
    });
    const n = (this._gsIndex || []).length;
    const nLabel = n + ' project' + (n === 1 ? '' : 's');
    return Object.assign(base, {
      results,
      // Debounced (tracker #144 follow-up, live report): typing a
      // character calls setState, which -- regardless of what actually
      // changed -- re-runs this app's one monolithic renderVals(),
      // rebuilding the whole table's view-model. On a large project that
      // blocks the main thread long enough that keystrokes visibly lag.
      // Deferring the setState (not the DOM update -- the browser already
      // shows the typed character natively, instantly) means a fast burst
      // of typing costs one expensive render at the end instead of one
      // per keystroke; _gsPendingQuery keeps Enter/matching correct in
      // between (see onGlobalSearchKeyDown). The systemic fix -- render
      // shouldn't rebuild the whole table for state changes that don't
      // touch it -- is filed separately (tracker #146, 70a52f00).
      onChange: e => {
        const val = e.target.value;
        this._gsPendingQuery = val;
        clearTimeout(this._gsDebounceTimer);
        this._gsDebounceTimer = setTimeout(() => {
          if (this.state.globalSearchOpen) this.setState({ globalSearchQuery: val, globalSearchIndex: 0 });
        }, 150);
      },
      onKeyDown: this.onGlobalSearchKeyDown,
      onBackdrop: e => { if (e.target === e.currentTarget) this.closeGlobalSearch(); },
      hasEmpty: results.length === 0,
      emptyText: qt ? ('Nothing matches “' + qt + '” across ' + nLabel + '.') : 'Type an issue or project id (e.g. #67fa) or part of a title.',
      footerText: 'Searching ' + nLabel + ' in this browser'
    });
  }
  onOpenWidgetFilter = () => this.setState({ widgetFilterOpen: true });
  onWidgetFilterKeyDown = (e) => {
    if (e.key === 'Escape' && !this.state.filterQuery) { e.preventDefault(); e.stopPropagation(); this.setState({ widgetFilterOpen: false }); return; }
    this.onFilterKeyDown(e);
  };
  onWidgetFilterBlur = () => { if (!this.state.filterQuery.trim()) this.setState({ widgetFilterOpen: false }); };
  onClearWidgetFilter = () => this.setState({ filterQuery: '', widgetFilterOpen: false });
  onFilterKeyDown = (e) => {
    // Id-jumping moved up to the global Ctrl+K/Cmd+K search (tracker
    // #144, e9d61424) -- this box is keyword/field-token only now.
    const suggest = this.state.filterSuggestDismissed ? { mode: null, items: [] } : computeFilterSuggestions(this.state.filterQuery, this.state.fieldDefs);
    if (suggest.mode) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.setState({ filterSuggestDismissed: true }); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); this.setState(s => ({ filterSuggestActiveIndex: Math.min((s.filterSuggestActiveIndex || 0) + 1, suggest.items.length - 1) }), () => this.scrollActiveFilterSuggestionIntoView()); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); this.setState(s => ({ filterSuggestActiveIndex: Math.max((s.filterSuggestActiveIndex || 0) - 1, 0) }), () => this.scrollActiveFilterSuggestionIntoView()); return; }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        this.selectFilterSuggestion(Math.min(this.state.filterSuggestActiveIndex || 0, suggest.items.length - 1));
        return;
      }
    }
    if (e.key === 'Escape' && this.state.filterQuery) {
      e.preventDefault(); e.stopPropagation(); this.setState({ filterQuery: '' });
    }
  };
  scrollActiveFilterSuggestionIntoView() {
    const el = document.querySelector('[data-testid="filter-suggest-row"][data-active="true"]');
    if (el) el.scrollIntoView({ block: 'nearest' });
  }
  selectFilterSuggestion(idx) {
    const suggest = computeFilterSuggestions(this.state.filterQuery, this.state.fieldDefs);
    const suggestion = suggest.items[idx];
    if (!suggestion) return;
    // Refocusing (below) synchronously fires onFilterFocus, which resets
    // filterSuggestDismissed:false -- done FIRST so the real, authoritative
    // state update below (particularly dismissed:true for a value pick)
    // always has the last word, not the focus handler's generic default.
    const input = document.querySelector('[data-testid="filter-input"]') || document.querySelector('[data-testid="widget-filter-input"]');
    if (input) input.focus();
    this.setState({
      filterQuery: commitFilterSuggestion(this.state.filterQuery, suggestion, this.state.fieldDefs),
      filterSuggestActiveIndex: 0,
      // A field pick opens straight into that field's value suggestions;
      // a value pick closes the panel -- the just-picked value re-showing
      // itself as the only "suggestion" is redundant, not useful.
      filterSuggestDismissed: suggestion.kind === 'value'
    });
  }
  copySlideOverLink = () => {
    if (!this.state.slideOverIssueId || !this.state.projectId) return;
    const suffix = this.wigwagLinkSuffix(this.state.projectId);
    const url = 'wigwag:/project/' + encodeURIComponent(this.state.projectId) + '/issue/' + encodeURIComponent(this.state.slideOverIssueId) + suffix;
    this.writeToClipboard(url).catch(() => {});
    this.setState({ slideOverCopyLinkLabel: 'Copied!' });
    setTimeout(() => this.setState({ slideOverCopyLinkLabel: 'Copy link' }), 1500);
  };
  // The same { type: 'issue', ... } shape buildSourceText writes per issue
  // line -- full, unsquashed history, pretty-printed for readability since
  // this is for pasting into a chat/ticket/debugger, not for re-applying
  // as an update (that's what Export -> Save project file is for).
  issueJsonText() {
    const issue = this.findIssue(this.state.slideOverIssueId);
    if (!issue) return '';
    return JSON.stringify({ type: 'issue', id: issue.id, fields: issue.fields }, null, 2);
  }
  openIssueJsonView = () => this.setState({ issueJsonViewOpen: true, issueJsonCopyLabel: 'Copy JSON' });
  closeIssueJsonView = () => this.setState({ issueJsonViewOpen: false });
  // Same pretty-printing + syntax highlighting as the project-wide "View
  // source" (highlightJson, see prettySourceNodes above) applied to just
  // this one issue's own JSON rather than the whole file -- no per-line
  // div/onSourceCopy record-compaction, since a single pretty-printed
  // object has no multi-record boundary to preserve on copy; the
  // dedicated Copy JSON button below is the primary way to get this out,
  // not drag-select.
  issueJsonPretty() {
    const text = this.issueJsonText();
    if (text === this._lastIssueJsonText) return this._lastIssueJsonPrettyNodes;
    this._lastIssueJsonText = text;
    this._lastIssueJsonPrettyNodes = text.length > 200000 ? text : this.highlightJson(text);
    return this._lastIssueJsonPrettyNodes;
  }
  copyIssueJson = () => {
    this.writeToClipboard(this.issueJsonText()).catch(() => {});
    this.setState({ issueJsonCopyLabel: 'Copied!' });
    setTimeout(() => this.setState({ issueJsonCopyLabel: 'Copy JSON' }), 1500);
  };
  copyProjectLink = () => {
    if (!this.state.projectId) return;
    const suffix = this.wigwagLinkSuffix(this.state.projectId);
    const url = 'wigwag:/project/' + encodeURIComponent(this.state.projectId) + suffix;
    this.writeToClipboard(url).catch(() => {});
    this.setState({ projectLinkCopyLabel: 'Copied!' });
    setTimeout(() => this.setState({ projectLinkCopyLabel: 'Copy link' }), 1500);
  };
  // A line matching /^\}/ marks a record boundary (top-level closing brace
  // sits at column 0 under the 2-space indent prettySourceNodes uses), so
  // a manual drag-select can be split back into per-record chunks and
  // re-compacted -- this is what makes a partial selection still copy as
  // valid JSONL instead of a fragment of indented display text.
  compactJsonBlock(t) {
    try { return JSON.stringify(JSON.parse(t)); }
    catch (err) { return t.split('\n').map(l => l.trim()).filter(Boolean).join(' '); }
  }
  onSourceCopy = e => {
    const sel = window.getSelection ? String(window.getSelection()) : '';
    if (!sel.trim() || !e.clipboardData) return;
    const out = [];
    let buf = [];
    sel.split('\n').forEach(line => {
      buf.push(line);
      if (/^\}/.test(line)) { out.push(this.compactJsonBlock(buf.join('\n'))); buf = []; }
    });
    if (buf.join('').trim()) out.push(this.compactJsonBlock(buf.join('\n')));
    e.preventDefault();
    e.clipboardData.setData('text/plain', out.join('\n') + '\n');
  };
  // Above ~200KB of compact JSONL, per-
  // token regex syntax highlighting is skipped -- it emits one DOM node
  // PER TOKEN (every string/number/boolean), which for a large project's
  // full history can mean tens of thousands of nodes and dominates the
  // open cost regardless of caching. Plain text keeps the view fast; full
  // highlighting still applies to any normal-sized project.
  prettySourceNodes() {
    const text = this.buildSourceText();
    if (text === this._lastSourceText) return this._lastPrettyNodes;
    this._lastSourceText = text;
    const plain = text.length > 200000 /* ~200KB compact JSONL */;
    this._lastPrettyNodes = text.split('\n').filter(l => l.trim()).map((line, i) => {
      let lineText;
      try { lineText = JSON.stringify(JSON.parse(line), null, 2); } catch (e) { lineText = line; }
      return React.createElement('div', { key: i },
        plain ? lineText : this.highlightJson(lineText),
        React.createElement('span', {
          key: 'nl',
          'aria-hidden': 'true',
          style: { color: 'var(--n60)', userSelect: 'none', WebkitUserSelect: 'none', paddingLeft: '7px', fontSize: '17px', lineHeight: '1' }
        }, '\u21B5')
      );
    });
    return this._lastPrettyNodes;
  }
  highlightJson(text) {
    const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;
    const nodes = [];
    let last = 0, m, k = 0;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) nodes.push(text.slice(last, m.index));
      let color;
      if (m[1] && m[2]) color = 'var(--c44)';
      else if (m[1]) color = 'var(--c45)';
      else if (m[3]) color = 'var(--c46)';
      else color = 'var(--c47)';
      nodes.push(React.createElement('span', { key: 'k' + (k++), style: { color } }, m[0]));
      last = m.index + m[0].length;
    }
    if (last < text.length) nodes.push(text.slice(last));
    return nodes;
  }

  openFieldEditor(colId) { this.setState({ fieldEditorColId: colId, openColMenuId: null, colorPickerOptIndex: null, fieldEditorLabelDraft: null, fieldEditorOptionLabelDrafts: {} }); }
  // Live-reported (Tom): the field name and option-label inputs used to
  // commit a real, signed appendProjectHistory entry on every keystroke
  // (sc-camel-on-change fires per input event, same as any controlled
  // input) -- in the widget view that's a real push to the Matrix room
  // per letter typed, not just a local write. Now staged as a local draft,
  // committed on blur/Enter (commitFieldLabelDraft/commitOptionLabelDraft)
  // -- one real history entry per actual edit instead of one per
  // keystroke. The field editor has no separate Cancel action (only
  // Done), so every way of leaving it -- the Done button, the overlay
  // click, Escape -- must commit any still-focused, not-yet-blurred
  // draft too, not silently drop it; closeFieldEditor does that itself
  // rather than relying on a blur event that a click-to-close may not
  // reliably fire first.
  closeFieldEditor = () => {
    const colId = this.state.fieldEditorColId;
    if (colId) {
      this.commitFieldLabelDraft(colId);
      Object.keys(this.state.fieldEditorOptionLabelDrafts).forEach(idx => this.commitOptionLabelDraft(colId, Number(idx)));
    }
    this.setState({ fieldEditorColId: null, colorPickerOptIndex: null, fieldEditorLabelDraft: null, fieldEditorOptionLabelDrafts: {} });
  };
  commitFieldLabelDraft(colId) {
    const draft = this.state.fieldEditorLabelDraft;
    if (draft === null || draft === undefined) return;
    this.setState({ fieldEditorLabelDraft: null });
    const def = this.state.fieldDefs[colId];
    if (def && draft !== (def.label || '')) this.setFieldLabel(colId, draft);
  }
  commitOptionLabelDraft(colId, idx) {
    const drafts = this.state.fieldEditorOptionLabelDrafts;
    if (!Object.prototype.hasOwnProperty.call(drafts, idx)) return;
    const draft = drafts[idx];
    this.setState(s => {
      const next = { ...s.fieldEditorOptionLabelDrafts };
      delete next[idx];
      return { fieldEditorOptionLabelDrafts: next };
    });
    const def = this.state.fieldDefs[colId];
    const current = def && def.options && def.options[idx] ? (def.options[idx].label || '') : '';
    if (draft !== current) this.setOptionLabel(colId, idx, draft);
  }
  // Every schema-mutating method below describes what changed via
  // appendProjectHistory instead of touching fieldDefs directly -- it logs
  // the field's WHOLE new definition (label/type/options/linkedSourceId/
  // rule together), the same "log the whole new value, not a delta"
  // pattern toggleMultiOption already used for issue values. fieldDefs
  // itself is re-derived from projectHistory inside appendProjectHistory,
  // in the same update.
  setFieldLabel(colId, value) {
    const def = this.state.fieldDefs[colId];
    this.appendProjectHistory({ text: 'Renamed "' + (def.label || colId) + '" to "' + value + '"', field: colId, value: { ...def, label: value } });
  }
  setFieldDefaultValue(colId, value) {
    const def = this.state.fieldDefs[colId];
    const label = def.label || colId;
    let display = value;
    if (def.type === 'select' && value) {
      const opt = (def.options || []).find(o => o.id === value);
      display = opt ? opt.label : value;
    }
    this.appendProjectHistory({ text: '"' + label + '" default value ' + (value ? ('set to "' + display + '"') : 'cleared'), field: colId, value: { ...def, defaultValue: value || null } });
  }
  setFieldDateFormat(colId, value) {
    const def = this.state.fieldDefs[colId];
    this.appendProjectHistory({ text: '"' + (def.label || colId) + '" format set to ' + (value === 'relative' ? 'relative' : 'absolute'), field: colId, value: { ...def, dateFormat: value === 'relative' ? 'relative' : 'absolute' } });
  }
  setFieldColorGrade(colId, checked) {
    const def = this.state.fieldDefs[colId];
    this.appendProjectHistory({ text: '"' + (def.label || colId) + '" color grading ' + (checked ? 'enabled' : 'disabled'), field: colId, value: { ...def, colorGrade: !!checked } });
  }
  setFieldRule(colId, value) {
    const def = this.effectiveDef(colId);
    this.recomputeAndLogDerived(() => {
      // Pass ruleRows through UNCHANGED -- never coerce to null. This is
      // only ever called from the advanced textarea, so ruleRows is
      // already correctly null (switchRuleToAdvanced set it); a stray
      // "|| null" here used to also turn an UNSET ruleRows (undefined,
      // a brand-new field) into an explicit null the moment anything
      // else called this -- harmless in that one path today, but not a
      // guarantee worth relying on, and ruleMode() depends on this
      // distinction staying real everywhere it's written.
      this.setLocalFieldBinding(colId, { linkedSourceId: def.linkedSourceId || null, rule: value, ruleRows: def.ruleRows, ruleFallback: def.ruleFallback === undefined ? null : def.ruleFallback });
    });
  }
  setFieldLinkedSource(colId, value) {
    const def = this.effectiveDef(colId);
    this.recomputeAndLogDerived(() => {
      this.setLocalFieldBinding(colId, { linkedSourceId: value || null, rule: def.rule || null, ruleRows: def.ruleRows, ruleFallback: def.ruleFallback === undefined ? null : def.ruleFallback });
    });
  }
  setOptionLabel(colId, idx, value) {
    const def = this.state.fieldDefs[colId];
    const opts = [...def.options]; opts[idx] = { ...opts[idx], label: value };
    this.appendProjectHistory({ text: '"' + (def.label || colId) + '": renamed option to "' + value + '"', field: colId, value: { ...def, options: opts } });
  }
  moveOption(colId, idx, dir) {
    const def = this.state.fieldDefs[colId];
    const opts = [...def.options];
    const to = idx + dir;
    if (to < 0 || to >= opts.length) return;
    const tmp = opts[idx]; opts[idx] = opts[to]; opts[to] = tmp;
    this.appendProjectHistory({ text: '"' + (def.label || colId) + '": reordered options', field: colId, value: { ...def, options: opts } });
  }
  removeOption(colId, idx) {
    const def = this.state.fieldDefs[colId];
    const removed = def.options[idx];
    const opts = def.options.filter((_, i) => i !== idx);
    this.appendProjectHistory({ text: '"' + (def.label || colId) + '": removed option "' + (removed ? removed.label : '') + '"', field: colId, value: { ...def, options: opts } });
    this.setState({ colorPickerOptIndex: null });
  }
  toggleColorPicker(idx) { this.setState(s => ({ colorPickerOptIndex: s.colorPickerOptIndex === idx ? null : idx })); }
  pickOptionColor(colId, idx, colorName) {
    const def = this.state.fieldDefs[colId];
    const opts = [...def.options]; opts[idx] = { ...opts[idx], color: colorName };
    this.appendProjectHistory({ text: '"' + (def.label || colId) + '": recolored option "' + (opts[idx].label || '') + '" to ' + colorName, field: colId, value: { ...def, options: opts } });
    this.setState({ colorPickerOptIndex: null });
  }
  // Tracker 728eeac8: extracted out of addFieldEditorOption/
  // submitNewField below (unchanged behavior, same history-entry text/
  // shape) so the CSV re-import confirm step can reuse the exact same
  // field/option-creation logic the Settings-driven editor already
  // uses, rather than a second, divergent copy. Both take an
  // ALREADY-COMPUTED id, not computing their own -- creating several
  // new fields/options in one synchronous pass (CSV import) needs a
  // locally-tracked id set, since this.state.fieldDefs won't reflect
  // an EARLIER call in the same batch yet (React setState is async).
  createField(id, label, type) {
    const definition = { label, type, options: (type === 'select' || type === 'multiselect') ? [] : undefined };
    this.setState(s => ({
      fieldDefs: { ...s.fieldDefs, [id]: definition },
      columnOrder: [...s.columnOrder, id],
      issues: s.issues.map(iss => type === 'commentStream'
        ? { ...iss, fields: { ...iss.fields, [id]: { history: [] } } }
        : { ...iss, values: { ...iss.values, [id]: type === 'multiselect' ? [] : null } })
    }));
    this.appendProjectHistory({ text: 'Created field "' + label + '"', field: id, value: definition });
  }
  addOptionToField(colId, optId, label, color) {
    const def = this.state.fieldDefs[colId];
    const opts = [...def.options, { id: optId, label, color: color || 'gray', emoji: '' }];
    this.appendProjectHistory({ text: '"' + (def.label || colId) + '": added option "' + label + '"', field: colId, value: { ...def, options: opts } });
  }
  // Bulk variant of addOptionToField, one combined history entry per
  // field rather than N sequential ones -- calling the single-option
  // path N times in a tight synchronous loop would race its own
  // this.state.fieldDefs[colId] read (each call would miss options an
  // EARLIER call in the same loop just added, since nothing has
  // flushed yet), silently keeping only the last. CSV import (which
  // can propose several new options for the same field at once) needs
  // exactly this instead.
  addOptionsToField(colId, newOptions) {
    if (!newOptions.length) return;
    const def = this.state.fieldDefs[colId];
    const opts = [...def.options, ...newOptions];
    const n = newOptions.length;
    this.appendProjectHistory({ text: '"' + (def.label || colId) + '": added ' + n + ' option' + (n === 1 ? '' : 's') + ' via CSV import', field: colId, value: { ...def, options: opts } });
  }
  addFieldEditorOption(colId) {
    const label = this.state.fieldEditorNewOptLabel.trim();
    if (!label) return;
    const def = this.state.fieldDefs[colId];
    const optId = newOptionId(label, def.options.map(o => o.id));
    this.addOptionToField(colId, optId, label);
    this.setState({ fieldEditorNewOptLabel: '' });
  }

  submitNewField = () => {
    const name = this.state.newFieldName.trim();
    if (!name) return;
    const newFieldType = this.state.newFieldType;
    const id = newFieldId(newFieldType, name, Object.keys(this.state.fieldDefs));
    this.createField(id, name, newFieldType);
    this.setState({ addFieldOpen: false, newFieldName: '', newFieldType: 'text' });
  };

  // Tracker 728eeac8 -- CSV re-import review step (plan:
  // /home/dev/.claude/plans/encapsulated-waddling-gizmo.md). text is the
  // raw CSV (from a .csv file pick or a sniffed paste); parses + plans
  // it fresh every time rather than caching, since it's cheap and keeps
  // a key-column override (onCsvImportKeyColumnChange) trivially
  // correct -- just re-run the plan with the override, no separate
  // incremental-update path to keep in sync.
  openCsvImportReview(text) {
    const csv = parseCsvText(text);
    const plan = buildCsvImportPlan(csv, this.state.fieldDefs, this.state.issues, {});
    this.setState({ pendingCsvImport: { text, csv, plan, fieldTypeOverrides: {}, keyColumnOverride: null } });
  }
  onCsvImportFieldTypeChange(header, type) {
    this.setState(s => ({ pendingCsvImport: { ...s.pendingCsvImport, fieldTypeOverrides: { ...s.pendingCsvImport.fieldTypeOverrides, [header]: type } } }));
  }
  onCsvImportKeyColumnChange(colId) {
    this.setState(s => {
      // Switching the FIELD re-guesses a header for it from scratch
      // (no keyHeader key passed) -- any header the user had explicitly
      // picked for the PREVIOUS field isn't necessarily meaningful here.
      const plan = buildCsvImportPlan(s.pendingCsvImport.csv, this.state.fieldDefs, this.state.issues, { keyColumnId: colId });
      return { pendingCsvImport: { ...s.pendingCsvImport, plan, keyColumnOverride: colId, keyHeaderOverride: null } };
    });
  }
  // Tom's live feedback on the first real re-import (tracker 728eeac8
  // comment thread): the key/title field silently went unpopulated
  // whenever the CSV's own header text didn't literally match the
  // field's label -- matching failed AND the text landed in a spurious
  // duplicate field instead. Fixing that for real means a CSV column
  // must be explicitly, visibly chosen for the key field rather than
  // guessed -- this handler drives that picker; confirmCsvImportReview
  // (and canConfirm in the view model) refuse to proceed without it.
  onCsvImportKeyHeaderChange(headerText) {
    this.setState(s => {
      const keyColumnId = s.pendingCsvImport.keyColumnOverride || undefined;
      const plan = buildCsvImportPlan(s.pendingCsvImport.csv, this.state.fieldDefs, this.state.issues, { keyColumnId, keyHeader: headerText || '' });
      return { pendingCsvImport: { ...s.pendingCsvImport, plan, keyHeaderOverride: headerText || null } };
    });
  }
  cancelCsvImportReview() { this.setState({ pendingCsvImport: null }); }
  // The real work: creates whatever new fields/options the review step
  // resolved (immediate, like every other field/option creation in this
  // app -- see the plan's own note on why cancelling the LATER merge-gate
  // doesn't undo this), then synthesizes a parsed-shaped payload (one
  // unsigned history entry per touched cell, same shape every other
  // not-yet-signed write in this app already uses) and hands off into
  // the EXISTING, unmodified previewMerge for the real per-issue diff --
  // this function does no issue-level merging of its own.
  confirmCsvImportReview() {
    const pending = this.state.pendingCsvImport;
    if (!pending) return;
    const plan = pending.plan;
    // Guard-in-the-handler, same convention as deleteProject/
    // onConfirmDeleteProject -- the confirm button's own disabled
    // styling (buildCsvImportReviewViewModel's canConfirm) is cosmetic,
    // this is what actually stops it: a key field exists but no CSV
    // column has been confirmed to supply it.
    if (plan.keyFieldId && !plan.keyHeaderText) return;
    // mergedFieldDefs is this call's own up-to-date view of field
    // existence/type/options -- createField/addOptionsToField below
    // setState() asynchronously, so this.state.fieldDefs won't reflect
    // an earlier field/option created in this SAME synchronous pass yet.
    const mergedFieldDefs = { ...this.state.fieldDefs };
    const headerToColId = { ...plan.matchedHeaderToColId };
    const usedFieldIds = Object.keys(this.state.fieldDefs);
    const newFieldTypeByHeader = {};

    plan.newFields.forEach(nf => {
      const type = (pending.fieldTypeOverrides && pending.fieldTypeOverrides[nf.label]) || nf.suggestedType;
      newFieldTypeByHeader[nf.label] = type;
      const id = newFieldId(type, nf.label, usedFieldIds);
      usedFieldIds.push(id);
      headerToColId[nf.label] = id;
      mergedFieldDefs[id] = { label: nf.label, type, options: (type === 'select' || type === 'multiselect') ? [] : undefined };
      this.createField(id, nf.label, type);
    });

    // buildCsvImportPlan's own newOptionsByField only ever proposes
    // options for a header that matched an ALREADY-EXISTING select/
    // multiselect field -- it has no way to know a brand-new field's
    // type at plan time. If the review step's type picker turns a new
    // field INTO select/multiselect, its column needs the exact same
    // treatment (collect distinct cell values as new options) or every
    // value in it would silently resolve to null below. Extending a
    // local copy of newOptionsByField here, rather than plan's own,
    // keeps buildCsvImportPlan itself a pure function of its real inputs.
    const effectiveNewOptionsByField = { ...plan.newOptionsByField };
    plan.newFields.forEach(nf => {
      const type = newFieldTypeByHeader[nf.label];
      if (type !== 'select' && type !== 'multiselect') return;
      const colId = headerToColId[nf.label];
      const seen = new Set();
      const opts = [];
      plan.rowPlans.forEach(rp => {
        const cell = rp.cells.find(c => c.header === nf.label);
        if (!cell || !cell.text) return;
        const parts = type === 'multiselect' ? cell.text.split(';').map(p => p.trim()).filter(Boolean) : [cell.text];
        parts.forEach(p => { const k = p.toLowerCase(); if (!seen.has(k)) { seen.add(k); opts.push({ label: p }); } });
      });
      if (opts.length) effectiveNewOptionsByField[colId] = opts;
    });

    // colId -> { lowerLabel -> optId }, seeded from mergedFieldDefs (so
    // it sees brand-new fields created just above too) and then extended
    // with the ids minted for proposed new options in the same loop that
    // mints them -- the only way to resolve a CSV cell's option TEXT to
    // the right id later in this same pass, since nothing has reached
    // this.state yet.
    const optionIdByFieldLabel = {};
    Object.keys(mergedFieldDefs).forEach(colId => {
      const def = mergedFieldDefs[colId];
      if (def.type !== 'select' && def.type !== 'multiselect') return;
      const map = {};
      (def.options || []).forEach(o => { map[o.label.toLowerCase()] = o.id; });
      optionIdByFieldLabel[colId] = map;
    });
    Object.keys(effectiveNewOptionsByField).forEach(colId => {
      const def = mergedFieldDefs[colId];
      const existingOptionIds = def.options.map(o => o.id);
      const startCount = def.options.length;
      const map = optionIdByFieldLabel[colId] || (optionIdByFieldLabel[colId] = {});
      const newOpts = effectiveNewOptionsByField[colId].map((opt, i) => {
        const optId = newOptionId(opt.label, existingOptionIds);
        existingOptionIds.push(optId);
        map[opt.label.toLowerCase()] = optId;
        return { id: optId, label: opt.label, color: nextPaletteColor(startCount + i), emoji: '' };
      });
      mergedFieldDefs[colId] = { ...def, options: [...def.options, ...newOpts] };
      this.addOptionsToField(colId, newOpts);
    });

    const actor = this.displayName();
    const valuesEqual = (type, a, b) => {
      if (type === 'multiselect') {
        const sa = [...(a || [])].sort(), sb = [...(b || [])].sort();
        return sa.length === sb.length && sa.every((v, i) => v === sb[i]);
      }
      return (a || null) === (b || null);
    };
    const rawIssues = plan.rowPlans.map(rp => {
      const existing = rp.isNew ? null : this.findIssue(rp.issueId);
      const fields = {};
      rp.cells.forEach(cell => {
        const colId = headerToColId[cell.header];
        if (!colId) return; // every non-read-only header resolves to a real colId by this point
        const type = mergedFieldDefs[colId].type;
        let value;
        if (type === 'select') {
          value = cell.text ? ((optionIdByFieldLabel[colId] || {})[cell.text.toLowerCase()] || null) : null;
        } else if (type === 'multiselect') {
          const parts = cell.text ? cell.text.split(';').map(p => p.trim()).filter(Boolean) : [];
          value = parts.map(p => (optionIdByFieldLabel[colId] || {})[p.toLowerCase()]).filter(Boolean);
        } else {
          value = cell.text;
        }
        // Skip writing a cell that matches the existing issue's current
        // value -- without this, re-importing an UNCHANGED CSV would
        // still mint a fresh history entry for every cell on every row
        // (CSV rows carry no identity of their own to dedupe against,
        // unlike a JSONL re-merge's real entry ids), bloating history
        // for no real change every single time.
        if (existing && valuesEqual(type, value, existing.values ? existing.values[colId] : undefined)) return;
        fields[colId] = { history: [{ id: crypto.randomUUID(), actor, value, sortKey: this.nextSortKey(), sig: null, pubKey: null }] };
      });
      return { id: rp.issueId, fields, isNew: rp.isNew };
    }).filter(iss => iss.isNew || Object.keys(iss.fields).length > 0)
      .map(({ isNew, ...iss }) => iss);

    const hydratedIssues = rawIssues.map(iss => hydrateIssue(iss, mergedFieldDefs));
    const parsed = { fields: null, issues: hydratedIssues, projectId: this.state.projectId, projectName: null, projectNotes: null, projectComments: null, formatVersion: null };

    this.setState({ pendingCsvImport: null });
    // CSV text never carries a signed envelope -- classifyIngestProvenance
    // runs on it anyway rather than special-cased: parseExportEnvelope's
    // own JSON.parse of the first line simply fails on a CSV header row,
    // so this naturally classifies as {sigState:'unsigned',
    // reason:'no-envelope'}, the exact same inboundInfo shape
    // onMergeFileChange/onSubmitPasteMerge already build for every other
    // unsigned update -- the merge-gate's "Unsigned update" banner comes
    // for free, no new provenance state needed.
    this.classifyIngestProvenance(pending.text).then(result => {
      const inboundInfo = { exportedBy: '', exportedAt: null, provenance: result.provenance, fingerprint: result.fingerprint, envelope: null };
      this.previewMerge(parsed, inboundInfo);
    });
  }

  withEmbeddedWigwagLinks(cell, text, filterQuery, wrapEnabled, fullLabelOnly) {
    if (!cell.isPlain) return cell; // only the no-fieldRef plain-text path applies
    const segs = splitEmbeddedWigwagLinks(text);
    if (segs.length <= 1 && !(segs[0] && segs[0].isLink)) return cell; // nothing embedded -- unchanged
    const q = filterQuery || '';
    const boundedPillStyle = 'font-size:12px; color: var(--c13); text-decoration:none; cursor:pointer;';
    const segments = segs.map(seg => {
      if (!seg.isLink) return { isLink: false, highlightSegments: splitHighlightSegments(seg.text, q) };
      const wg = this.wigwagUrlMatch(seg.text);
      const resolved = wg ? this.resolveWigwagRef(wg) : null;
      const fullLabel = resolved ? resolved.label : seg.text;
      const shortLabel = (!fullLabelOnly && wg && wg.issueId) ? '#' + wg.issueId.slice(0, 8) : fullLabel;
      return { isLink: true, label: shortLabel, fullLabel, found: !!(resolved && resolved.found),
        pillStyle: boundedPillStyle,
        onClick: e => { if (e) { e.stopPropagation(); e.preventDefault(); } if (wg) this.openWigwagRef(wg); } };
    });
    return { ...cell, isPlain: false, isMixedText: true, segments };
  }
  // Shared with the ArrowUp row-to-row jump (onAddItemKeyDown/
  // handleEditKey) so "what would clicking this title reveal to edit"
  // has exactly one implementation -- see buildTextCell's own comment
  // on why editing always surfaces the source, not the resolved value.
  editValueForRef(ref, currentText) {
    if (!ref) return currentText;
    if (ref.system === 'wigwag') return 'wigwag:/project/' + ref.projectId + (ref.issueId ? '/issue/' + ref.issueId : '');
    const n = normalizeRef(ref);
    if (!n) return currentText;
    const connector = this.resolveFetchConnector(this.liveFetchedViaForRef(n));
    if (connector && (connector.kind === 'github' || connector.kind === 'gitlab')) return n.href || currentText;
    const matchedId = this.resolveMatchedIdForDisplay(ref, n);
    return matchedId != null ? matchedId : currentText;
  }
  // Multi-issue linking: seeds the edit textarea for a 2+-entry field --
  // "edit the source," literally, one line per entry, in the exact same
  // per-element shape editValueForRef already reconstructs for a single
  // ref (an unresolved entry's own ref is null, which editValueForRef
  // already treats as "just return the current text").
  editValueForMultiIssueField(issue, colId) {
    const values = Array.isArray(issue.values[colId]) ? issue.values[colId] : [];
    const refs = Array.isArray(issue.fieldRefs && issue.fieldRefs[colId]) ? issue.fieldRefs[colId] : [];
    return values.map((v, i) => this.editValueForRef(refs[i] || null, v)).join('\n');
  }
  // Multi-issue linking: the short-form id shown on ONE mini-pill --
  // mirrors the single-value ref branch's own refLabel computation
  // below closely enough for visual consistency (github owner/repo#num,
  // a connector's own linkTextTemplate, or the resolved matchedId/href
  // for anything else) without refactoring that branch.
  resolveIssuePillLabel(ref, text) {
    if (!ref) return text;
    // Pills stay compact -- unlike the single-ref field's own display
    // (which shows the full "Project / Issue title", see
    // resolveWigwagRef's own doc), a Wigwag pill shows a short id. Live-
    // reported (Tom): a bare issue-uuid prefix (the old '#'+8 convention,
    // still used elsewhere e.g. withEmbeddedWigwagLinks) carries no
    // project context at all, unlike e.g. "SUP-101" -- prefers that
    // project's own set code (projectCodeFor) when there is one, same
    // "<code>-<suffix>" shape as a real Jira key; falls back to a short
    // project-id prefix (still better than nothing) when no code has
    // been set yet. ref.projectId is always the already-resolved
    // concrete id by the time a fieldRef is persisted (see
    // applyWigwagLinkToField), not the raw pasted 'remote' form, so no
    // extra resolution is needed here. A project-only link (no issueId)
    // has no uuid to shorten, so it keeps the resolved project-name label.
    if (ref.system === 'wigwag') {
      if (!ref.issueId) return this.resolveWigwagRef(ref).label || text;
      const code = this.projectCodeFor(ref.projectId);
      return (code || ref.projectId.slice(0, 3)) + '-' + ref.issueId.slice(0, 6);
    }
    const n = normalizeRef(ref);
    if (!n) return text;
    const fetchedVia = this.liveFetchedViaForRef(n);
    const matchedId = this.resolveMatchedIdForDisplay(ref, n);
    const connDef = fetchedVia ? this.connectedSourcesForDispatch().find(c => c.id === fetchedVia) : null;
    const resolvedKind = n.href ? (resolveRefSystem(n.href, { connectedSources: this.connectedSourcesForDispatch() }) || {}).kind : null;
    if (resolvedKind === 'github') return matchedId ? matchedId.owner + '/' + matchedId.repo + '#' + matchedId.num : (n.href || text);
    if (resolvedKind === 'gitlab') { const gl = parseGitlabUrl(n.href); return gl ? gitlabShortRef(gl) : (n.href || text); }
    if (connDef && !connDef.kind) return connectorLinkText(connDef.linkTextTemplate, text, matchedId);
    return matchedId != null ? String(matchedId) : (n.href || text);
  }
  // Mini-pill source glyph (better_multi_pills handoff): same branding
  // detection buildTextCell's own single-ref branch already does
  // (~line 10108), just returning the flags alone -- resolveIssuePillLabel
  // above already owns the label text, kept separate so the popover's
  // plain-text id column (which deliberately has no glyph per the
  // handoff) doesn't have to carry this around unused.
  resolveIssuePillGlyph(ref) {
    const empty = { isGithubRef: false, isGitlabRef: false, isJiraRef: false, isSalesforceRef: false, isWigwagRef: false, isConnectorRef: false, connectorGlyph: '', connectorColor: '' };
    if (!ref) return empty;
    if (ref.system === 'wigwag') return { ...empty, isWigwagRef: true };
    const n = normalizeRef(ref);
    if (!n) return empty;
    const fetchedVia = this.liveFetchedViaForRef(n);
    const connDef = fetchedVia ? this.connectedSourcesForDispatch().find(c => c.id === fetchedVia) : null;
    const resolvedKind = n.href ? (resolveRefSystem(n.href, { connectedSources: this.connectedSourcesForDispatch() }) || {}).kind : null;
    const isConnectorRef = !!connDef && !connDef.kind;
    return { isGithubRef: resolvedKind === 'github', isGitlabRef: resolvedKind === 'gitlab', isJiraRef: resolvedKind === 'jira', isSalesforceRef: resolvedKind === 'salesforce',
      isWigwagRef: false, isConnectorRef, connectorGlyph: isConnectorRef ? connDef.glyph : '', connectorColor: isConnectorRef ? connDef.color : '' };
  }
  buildTextCell(issue, colId, currentText, placeholderColor, readOnly, suppressTitlePeek, width) {
    const s = this.state;
    const isTitle = colId === 'title' && !suppressTitlePeek;
    const isSelected = s.selectedCell && s.selectedCell.issueId === issue.id && s.selectedCell.colId === colId;
    const cellHighlight = isSelected ? 'outline:2px solid var(--accent-fill); outline-offset:-2px;' : '';
    const def = this.effectiveDef(colId);
    // Always editable now -- no early-return "computed, display-only"
    // branch any more. isBoundLive/isOverridden are purely informational,
    // computed once here and merged into every return branch below.
    const bindState = def && def.linkedSourceId ? liveBindState(issue, colId, def, this.liveRuleCtx(issue.id)) : 'plain';
    const isBoundLive = bindState === 'bound', isOverridden = bindState === 'overridden';
    // Multi-issue linking: editing is ALWAYS the multiline textarea for a
    // non-Title 'issue'-type field, regardless of how many entries it
    // currently holds (isMultiIssueField) -- but the ref/display
    // computation just below (which assumes a single ref object
    // throughout) only gets bypassed once the CURRENT value is actually
    // an array, i.e. 2+ entries (isMultiIssueEntries). A 0/1-entry
    // non-Title issue field still falls through every line below
    // completely unchanged.
    const isMultiIssueField = !!def && def.type === 'issue' && colId !== 'title';
    const isMultiIssueEntries = isMultiIssueField && Array.isArray(issue.values[colId]);
    const rawRef = isMultiIssueEntries ? null : (issue.fieldRefs && issue.fieldRefs[colId]);
    // Live-reported (Tom): a bound issue-type field must render like its
    // source issue -- title + link, exactly as if the link had been
    // pasted in directly -- not just when its OWN persisted fieldRef
    // happens to still be a real copy of it. computeBoundFieldRef (the
    // same row-condition-match logic that WRITES the copied ref in the
    // first place -- see its own comment, wigwag-core.js) is re-run here
    // live, at render time, so display is resilient to the copy ever
    // going stale/missing on THIS field's own history (a plain-value
    // commit -- bulk Set field, an old client, anything -- can still
    // wipe fieldRefs[colId] to null without touching the row condition
    // or the field it actually copies from) as long as the underlying
    // condition/source field it copies FROM is still real and linked.
    // Gated on bindState alone now (liveBindState's own live comparison
    // already covers the old narrow "overridden but value still matches"
    // special case generically, for every field type, not just issue-type).
    const liveBoundRef = isBoundLive && def && def.type === 'issue' && def.linkedSourceId
      ? computeBoundFieldRef(issue, def, this.liveRuleCtx(issue.id))
      : null;
    const ref = liveBoundRef || rawRef;
    // Deliberately keyed off rawRef, not the (possibly live-recomputed)
    // ref above -- the glyph/tooltip's own bound-vs-overridden story is
    // about THIS field's actual persisted state, unaffected by whether
    // the override's value happens to coincide with what the rule would
    // currently derive.
    const boundGlyphTitle = isOverridden ? this.overrideTitle(def, rawRef) : (isBoundLive ? this.lockTitle(def) : '');
    // Live-reported (Tom): text fields were the last holdout still using
    // the old inline dropdown-arrow-style glyph (showBoundGlyph) -- every
    // other field type (select/multi/date/issues-multi) already moved to
    // the small top-right corner badge (hollow ring = bound, filled =
    // overridden), same shape as buildSelectCell's own badgeFill/badgeColor.
    // Unlike the old glyph, the corner badge is a tiny absolutely-
    // positioned dot that sits clear of the text's own layout flow, so it
    // no longer needs a reserved right-hand gutter.
    const showCornerBadge = isBoundLive || isOverridden;
    const badgeFill = isOverridden ? 'var(--accent-fill)' : 'transparent';
    const badgeColor = isOverridden ? 'var(--accent-fill)' : 'var(--text-tertiary)';
    const boundGlyphGutterStyle = '';
    const isBoundField = !!(def && def.linkedSourceId);
    const titleFontWeight = (isBoundField && ref) ? '600' : '400';
    // Editing always shows the editable SOURCE, not a derived/fetched value:
    // the reconstructed URL if resolved (or the bare key for Jira, which is
    // exactly what a user would re-type), the raw stored text otherwise.
    // Multi-issue linking: a 2+-entry field seeds one line per entry
    // instead (editValueForMultiIssueField), via the array-aware sibling
    // of the exact same per-ref reconstruction.
    const editValue = isMultiIssueEntries ? this.editValueForMultiIssueField(issue, colId) : this.editValueForRef(ref, currentText);
    // Multi-issue linking: activeCell.popover (set by togglePopover) means
    // the pill popover is open, not "start editing" -- without excluding
    // it here, clicking a pill on a 2+-entry field opened the edit
    // textarea instead of ever showing the popover.
    const active = !readOnly && s.activeCell && s.activeCell.issueId === issue.id && s.activeCell.colId === colId && !s.activeCell.popover;
    if (active) {
      // Plain 'text' fields, and now any non-Title 'issue'-type field
      // regardless of its current entry count, get the multiline/
      // markdown textarea -- Title alone keeps the original single-line
      // input untouched.
      const isMultiline = !!def && (def.type === 'text' || isMultiIssueField);
      // Attaching a file only makes sense for real prose/markdown text --
      // NOT a multi-issue-linking field, which also gets the multiline
      // textarea (isMultiline above) but expects one issue reference per
      // line, never a file.
      const isAttachable = !!def && def.type === 'text';
      return { isText: true, isEditing: true, isDisplay: false, isMultiline, isPlainInput: !isMultiline, inputValue: s.editDraft, onCellClick: undefined,
        onInputChange: e => this.setState({ editDraft: e.target.value }),
        onInputPaste: isAttachable
          ? (e => this.handleComposerPaste(e, v => this.setState({ editDraft: v }), f => this.attachFilesToTextField(f)))
          : (e => this.handleMarkdownLinkPaste(e, v => this.setState({ editDraft: v }))),
        onInputDragOver: isAttachable ? (e => this.onComposerDragOver(e)) : undefined,
        onInputDrop: isAttachable ? (e => this.onComposerDrop(e, f => this.attachFilesToTextField(f))) : undefined,
        onInputBlur: () => this.commitEdit(issue.id, colId),
        onInputKeyDown: isMultiIssueField ? (e => this.handleIssuesFieldEditKey(e, issue.id, colId))
          : isMultiline ? (e => this.handleMarkdownEditKey(e, issue.id, colId)) : (e => this.handleEditKey(e, issue.id, colId)),
        cellHighlight: '' };
    }
    // Multi-issue linking: 2+ entries renders as a pill row instead of
    // every branch below (all of which assume a single ref object) --
    // completely separate builder, see its own comment.
    if (isMultiIssueEntries) {
      return this.buildIssuesMultiDisplayCell(issue, colId, readOnly, width, { isBoundLive, isOverridden, boundGlyphTitle, cellHighlight, editValue });
    }
    const commitEditFn = () => this.startEdit(issue.id, colId, editValue);
    // A bound field's own ref-link row still opens on a modified click
    // (ctrl/cmd/shift/middle) -- a plain click edits instead, so clicking
    // "the value" of a bound field reliably reaches the edit affordance
    // rather than risking a stray real click landing on the nested <a>
    // and navigating away with no way to edit at all.
    const onBoundAwareRefClick = navigateFn => e => {
      if (e && (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1)) return;
      if (isBoundField) { if (e) { e.preventDefault(); e.stopPropagation(); } commitEditFn(); return; }
      if (e) e.stopPropagation();
      if (navigateFn) { if (e) e.preventDefault(); navigateFn(); }
    };
    const gatedClick = readOnly ? undefined : e => { if (e && e.target.closest && e.target.closest('a')) return; this.cellClickGate(issue.id, colId, commitEditFn); };
    const titleClick = readOnly ? undefined : e => { if (e) e.stopPropagation(); this.openSlideOver(issue.id); };
    // Non-title: leave the inner text span's own onClick unset so its
    // click bubbles to onCellClick on the wrapper instead of firing the
    // gate twice (once here, once on the bubbled wrapper click).
    const isSuppressedTitle = colId === 'title' && suppressTitlePeek;
    const textClick = isTitle ? titleClick : (isSuppressedTitle ? gatedClick : undefined);
    if (issue.fieldLoading && issue.fieldLoading[colId]) {
      return { isText: true, isEditing: false, isDisplay: true, isLoading: true, isRef: false, isPlain: false, cellHighlight: '', reservesRefLine: !!ref, isBoundLive, isOverridden, showCornerBadge, badgeFill, badgeColor, boundGlyphTitle };
    }
    if (ref && ref.system === 'wigwag') {
      return { isText: true, isEditing: false, isDisplay: true, isLoading: false, isRef: false, isPlain: true, isWigwagRef: true, isConnectorRef: false, connectorGlyph: '', connectorColor: '',
        displayText: currentText || '—', textColor: currentText ? 'var(--text-primary)' : placeholderColor,
        onClick: textClick, onCellClick: gatedClick,
        hasRef: true, refLabel: this.resolveWigwagRef(ref).label, refHref: '#', hasHref: true, noHref: false,
        onRefLinkClick: onBoundAwareRefClick(() => this.openWigwagRef(ref)), cellHighlight, isBoundLive, isOverridden, showCornerBadge, badgeFill, badgeColor, boundGlyphTitle, boundGlyphGutterStyle, titleFontWeight };
    }
    // Every other ref system (github/jira/salesforce/connector, new-shape
    // or legacy) collapses to one branch via normalizeRef -- branding is
    // derived LIVE from the current connectedSources entry for fetchedVia,
    // never from a persisted system/kind tag (see the plan's confirmed
    // decision #2: a deleted connector's ref falls back to this branch's
    // own unbranded-pill shape, all isXRef flags false, rather than a
    // crash). Format v2: fetchedVia is never persisted either -- resolved
    // live from href via liveFetchedViaForRef/resolveRefSystem, same as
    // every other former fetchedVia read in this file now. matchedId is
    // re-derived from the persisted href via matchedIdFromHref, same
    // helper refreshField/sameRef use.
    if (ref) {
      const n = normalizeRef(ref);
      const fetchedVia = this.liveFetchedViaForRef(n);
      const matchedId = this.resolveMatchedIdForDisplay(ref, n);
      const connDef = fetchedVia ? this.connectedSourcesForDispatch().find(c => c.id === fetchedVia) : null;
      // Branding is a pure structural read of the href's own shape (same
      // resolveRefSystem kind detection buildSource's source.github/jira/
      // salesforce population already uses) -- independent of whether a
      // connector is actually configured/reachable right now. Confirmed
      // regression: gating this on fetchedVia/connDef meant an
      // unconfigured Jira/Salesforce link rendered with no branding at
      // all (same "GitHub works with zero config" class of bug fixed
      // elsewhere this session).
      const resolvedKind = n && n.href ? (resolveRefSystem(n.href, { connectedSources: this.connectedSourcesForDispatch() }) || {}).kind : null;
      const isGithubRef = resolvedKind === 'github';
      const isGitlabRef = resolvedKind === 'gitlab';
      const isJiraRef = resolvedKind === 'jira';
      const isSalesforceRef = resolvedKind === 'salesforce';
      const isConnectorRef = !!connDef && !connDef.kind;
      const href = n ? n.href : null;
      const refLabel = isGithubRef ? (matchedId ? matchedId.owner + '/' + matchedId.repo + '#' + matchedId.num : (href || ''))
        : isGitlabRef ? (matchedId && matchedId.project ? gitlabShortRef(matchedId) : (href || ''))
        : isConnectorRef ? connectorLinkText(connDef.linkTextTemplate, currentText, matchedId)
        : (matchedId != null ? String(matchedId) : (href || ''));
      return { isText: true, isEditing: false, isDisplay: true, isLoading: false, isRef: false, isPlain: true,
        isGithubRef, isGitlabRef, isJiraRef, isSalesforceRef, isWigwagRef: false, isConnectorRef,
        connectorGlyph: isConnectorRef ? connDef.glyph : '', connectorColor: isConnectorRef ? connDef.color : '',
        displayText: currentText || '—', textColor: currentText ? 'var(--text-primary)' : placeholderColor,
        onClick: textClick, onCellClick: gatedClick,
        hasRef: true, refLabel, refHref: href || null, hasHref: !!href, noHref: !href,
        onRefLinkClick: onBoundAwareRefClick(null), cellHighlight, isBoundLive, isOverridden, showCornerBadge, badgeFill, badgeColor, boundGlyphTitle, boundGlyphGutterStyle, titleFontWeight };
    }
    // The static "this plain text merely looks like a link" fallback is
    // also gated to type:'issue' -- only issue-type fields hold/show
    // links at all now, matching the paste-time gate in commitEdit().
    if (def && def.type === 'issue') {
      const staticRef = refInfo(currentText);
      if (staticRef) {
        return { isText: true, isEditing: false, isDisplay: true, isLoading: false, isRef: true, isPlain: false, hasHref: !!staticRef.href,
          refLabel: staticRef.label, refHref: staticRef.href, onClick: textClick, onCellClick: gatedClick,
          onRefLinkClick: e => { e.stopPropagation(); }, cellHighlight, isBoundLive, isOverridden, showCornerBadge, badgeFill, badgeColor, boundGlyphTitle };
      }
    }
    // Plain 'text' fields (not linked to any external system, no static
    // ref match) render as markdown -- same renderMarkdown() engine as
    // comments/notes, hydrated via hydrateMarkdownBodies() into the
    // data-testid="text-field-md" div the template leaves empty (see the
    // comment above escapeHtml() for why this can't just be a {{ }} prop).
    if (def && def.type === 'text') {
      // Checklists (tracker f900d357): task lines render as checkboxes --
      // 'cell' mode (only the box ticks) in the table, 'line' mode (the
      // whole line ticks) in the slide-over; the template picks which.
      // A bound field renders none (ticking would override its source),
      // a read-only cell renders them disabled.
      const progress = isBoundField ? { done: 0, total: 0 } : taskListProgress(currentText);
      const progressComplete = progress.total > 0 && progress.done === progress.total;
      return { isText: true, isEditing: false, isDisplay: true, isLoading: false, isRef: false, isPlain: false,
        isMarkdownText: true, isEmptyMarkdown: !currentText, hasMarkdown: !!currentText, rawText: currentText,
        taskModeCell: isBoundField ? 'off' : 'cell', taskModeLine: isBoundField ? 'off' : 'line',
        taskIssueId: issue.id, taskColId: colId, taskLocked: readOnly ? 'true' : 'false',
        hasTaskProgress: progress.total > 0, taskProgressComplete: progressComplete, taskProgressIncomplete: !progressComplete,
        taskProgressLabel: progress.done + '/' + progress.total,
        taskProgressFillStyle: 'width:' + (progress.total ? Math.round(100 * progress.done / progress.total) : 0) + '%; background:' + (progressComplete ? 'var(--c34)' : 'var(--accent-fill)') + ';',
        taskProgressTextColor: progressComplete ? 'var(--c33)' : 'var(--text-tertiary)',
        markdownClampClass: this.markdownClampClassFor(colId),
        onClick: textClick, onCellClick: gatedClick, cellHighlight, isBoundLive, isOverridden, showCornerBadge, badgeFill, badgeColor, boundGlyphTitle, boundGlyphGutterStyle };
    }
    return { isText: true, isEditing: false, isDisplay: true, isLoading: false, isRef: false, isPlain: true, hasRef: false,
      displayText: currentText || '—', textColor: currentText ? 'var(--text-primary)' : placeholderColor,
      onClick: textClick, onCellClick: gatedClick, cellHighlight, isBoundLive, isOverridden, showCornerBadge, badgeFill, badgeColor, boundGlyphTitle, boundGlyphGutterStyle, titleFontWeight: '400' };
  }
  // Multi-issue linking's popover status pill (Tom: every BUILT-IN
  // connector has a field that's clearly "status" -- true, see
  // pickGithubFields/pickJiraFields/pickSalesforceFields). The earlier
  // cut wasn't "there's no such concept," it was "no persisted ref
  // carries it" (format v2 trims every fieldRef to {href[, matchedId]},
  // tracker #227) -- sidestepped here the same way refreshRuleTestSource
  // already does for the rule-test preview: a live, read-only fetch via
  // the SAME resolveRefreshDispatch/fetchLinkData dispatch the real
  // per-field refresh button uses, never written back to the issue.
  // Custom (macro) connectors are deliberately excluded -- they carry
  // `state`, not a curated `status`, and Tom's ask was built-ins only.
  // Cached per session, keyed the same way fetchLinkData's own internal
  // fetchCache is (never evicted -- a handful of distinct linked issues
  // per project is a small, bounded cost, same tradeoff mediaImageUrlFor
  // already makes for image previews). Returns undefined (no status
  // concept applies -- wigwag ref, plain text, unreachable/custom
  // connector), null (resolved but still fetching -- caller shows a
  // loading placeholder), or { status, statusCategory }.
  issuesPopoverStatusFor(ref) {
    const n = normalizeRef(ref);
    if (!n || !n.href) return undefined;
    const dispatch = this.resolveRefreshDispatch(n);
    if (!dispatch.connector || dispatch.matchedId == null) return undefined;
    const kind = dispatch.connector.kind;
    if (kind !== 'github' && kind !== 'gitlab' && kind !== 'jira' && kind !== 'salesforce') return undefined;
    const cacheKey = dispatch.connector.id + ':' + JSON.stringify(dispatch.matchedId);
    this._issuesStatusCache = this._issuesStatusCache || new Map();
    if (this._issuesStatusCache.has(cacheKey)) return this._issuesStatusCache.get(cacheKey);
    this._issuesStatusRequests = this._issuesStatusRequests || new Set();
    if (!this._issuesStatusRequests.has(cacheKey)) {
      this._issuesStatusRequests.add(cacheKey);
      this.fetchLinkData(dispatch.connector.id, dispatch.matchedId, dispatch.connector).then(({ data }) => {
        this._issuesStatusRequests.delete(cacheKey);
        const picked = kind === 'github' ? pickGithubFields(data) : kind === 'gitlab' ? pickGitlabFields(data) : kind === 'jira' ? pickJiraFields(data) : pickSalesforceFields(data);
        // `false` (not null) marks "fetched, nothing to show" -- the
        // function's own return convention uses null exclusively for
        // "still in flight," so a resolved-but-empty result must be
        // cached as something else or a status that's genuinely blank
        // would be indistinguishable from never having been requested.
        this._issuesStatusCache.set(cacheKey, picked.status ? { status: picked.status, statusCategory: picked.statusCategory || '' } : false);
        this.setState({});
      }).catch(() => {
        this._issuesStatusRequests.delete(cacheKey);
        this._issuesStatusCache.set(cacheKey, false);
        this.setState({});
      });
    }
    return null; // still in flight
  }
  // Multi-issue linking's popover status pill, for a link to another
  // wigwag issue (Tom: "why are we not guessing and taking the Status
  // value from wigwag issues?"). Unlike issuesPopoverStatusFor above,
  // this never fetches anything -- resolveWigwagRef's own comment
  // already established resolution is always local and synchronous, no
  // staleness/caching concern at all, so this is too. guessStatusFieldId
  // picks which field IS "Status" for that project; the color shown is
  // the real one the project's own author picked for that option (a
  // wigwag select option always carries a real authored color), not a
  // guessed category the way the GitHub/Jira/Salesforce pill above has
  // to. Returns undefined whenever there's nothing to show (not a
  // wigwag ref, project not locally resolvable, issue/field not found,
  // or the field's current value is empty) -- never null, since there's
  // no "still loading" state possible here.
  wigwagRefStatusFor(ref) {
    if (!ref || ref.system !== 'wigwag') return undefined;
    const projectId = this.resolveWigwagProjectId(ref);
    if (!projectId || !ref.issueId) return undefined;
    let fieldDefs, values;
    if (projectId === this.state.projectId) {
      const iss = this.state.issues.find(i => i.id === ref.issueId);
      if (!iss) return undefined;
      fieldDefs = this.state.fieldDefs; values = iss.values;
    } else {
      const summary = this._projectSummaries[projectId];
      const iss = summary && summary.issues.find(i => i.id === ref.issueId);
      return (iss && iss.status) ? { label: iss.status.label, color: col(iss.status.colorName) } : undefined;
    }
    const statusFieldId = guessStatusFieldId(fieldDefs);
    const raw = statusFieldId ? values[statusFieldId] : null;
    if (!raw) return undefined;
    const def = fieldDefs[statusFieldId];
    const opt = def.type === 'select' ? (def.options || []).find(o => o.id === raw) : null;
    return { label: opt ? opt.label : String(raw), color: col(opt ? (opt.color || 'gray') : 'gray') };
  }
  // Multi-issue linking: the 2+-entry display -- a row of mini-pills (one
  // per resolved entry, id-only, monospace) with any plain-text entries
  // rendered inline alongside them, collapsing to a single count pill
  // when the column is too narrow (mirrors buildSelectCell/buildMultiCell's
  // own width-driven affordance pattern, just a hard collapse instead of
  // a fade). Click a pill/the count pill -> popover (inspect/add/remove);
  // click anywhere else in the cell -> the same multiline edit textarea
  // buildTextCell's own active-edit branch already builds for this field.
  buildIssuesMultiDisplayCell(issue, colId, readOnly, width, extra) {
    const s = this.state;
    const { isBoundLive, isOverridden, boundGlyphTitle, cellHighlight, editValue } = extra;
    const values = Array.isArray(issue.values[colId]) ? issue.values[colId] : [];
    const refs = Array.isArray(issue.fieldRefs && issue.fieldRefs[colId]) ? issue.fieldRefs[colId] : [];
    const entries = values.map((text, i) => {
      const ref = refs[i] || null;
      if (!ref) return { isPill: false, text };
      return { isPill: true, label: this.resolveIssuePillLabel(ref, text) || text, fullTitle: text, ...this.resolveIssuePillGlyph(ref) };
    });
    const collapsed = width != null && width < 120;
    const commitEditFn = () => this.startEdit(issue.id, colId, editValue);
    const gatedClick = readOnly ? undefined : e => { if (e && e.target.closest && e.target.closest('[data-testid="issues-pill"]')) return; this.cellClickGate(issue.id, colId, commitEditFn); };
    const popoverOpen = !readOnly && s.activeCell && s.activeCell.issueId === issue.id && s.activeCell.colId === colId && !!s.activeCell.popover;
    const openPopover = readOnly ? undefined : e => { e.stopPropagation(); this.togglePopover(issue.id, colId, e, 720); };
    const cell = {
      isIssuesMulti: true, isBoundLive, isOverridden, boundGlyphTitle,
      showCornerBadge: isBoundLive || isOverridden,
      badgeFill: isOverridden ? 'var(--accent-fill)' : 'transparent', badgeColor: isOverridden ? 'var(--accent-fill)' : 'var(--text-tertiary)',
      collapsed, countLabel: values.length + ' issue' + (values.length === 1 ? '' : 's'),
      entries,
      onClick: gatedClick, onPillClick: openPopover, popoverOpen, cellHighlight
    };
    if (popoverOpen) {
      cell.popoverStyle = 'position:fixed; left:' + s.activeCell.anchorLeft + 'px; ' +
        (s.activeCell.openUpward ? ('bottom:' + s.activeCell.anchorBottomPx + 'px;') : ('top:' + s.activeCell.anchorTopPx + 'px;'));
      // Live-reported (Tom, widget mode): bounds the WHOLE popover (header
      // + rows + footer) to however much room genuinely exists on
      // whichever side it opened on, instead of just the old fixed
      // 220px-for-the-rows-area-only -- a short widget viewport can still
      // only offer e.g. 180px total, and the popover (with its own
      // internal rows scroll) now shrinks to fit that instead of running
      // off the opposite edge. 20px margin for breathing room, floor/
      // ceiling keep it sane if spaceBelow/spaceAbove ever came back 0.
      const available = (s.activeCell.openUpward ? s.activeCell.spaceAbove : s.activeCell.spaceBelow) - 20;
      cell.popoverMaxHeightPx = Math.max(160, Math.min(420, available));
      cell.headerLabel = 'ISSUES (' + values.length + ')';
      cell.rows = values.map((text, i) => {
        const ref = refs[i] || null;
        const isWg = ref && ref.system === 'wigwag';
        const liveStatus = ref && !isWg ? this.issuesPopoverStatusFor(ref) : undefined;
        const wgStatus = ref && isWg ? this.wigwagRefStatusFor(ref) : undefined;
        const statusColor = liveStatus && typeof liveStatus === 'object' ? col(statusCategoryColorName(liveStatus.statusCategory)) : (wgStatus ? wgStatus.color : null);
        const statusLabel = liveStatus && typeof liveStatus === 'object' ? liveStatus.status : (wgStatus ? wgStatus.label : '');
        // Live-reported (Tom): clicking anywhere in the row should open
        // the issue, not just the small id link -- wigwag via the same
        // openWigwagRef chokepoint every other wigwag click goes through,
        // any other resolved system via its own real href (a new tab,
        // same as the id link's own target=_blank already did). A
        // plain-text entry (no ref at all) has nothing to open. The row
        // handler defers to a nested real <a> or the remove (x) button
        // when the click actually landed on either of those, same
        // "don't double-fire" pattern buildTextCell's own gatedClick uses.
        const isOpenable = !!ref && (isWg || !!ref.href);
        const openRef = () => { if (isWg) this.openWigwagRef(ref); else if (ref && ref.href) window.open(ref.href, '_blank', 'noopener,noreferrer'); };
        return {
          idLabel: ref ? (this.resolveIssuePillLabel(ref, text) || text) : '', titleLabel: text,
          hasHref: !!ref, href: ref ? (isWg ? '#' : (ref.href || null)) : null,
          isOpenable, rowCursor: isOpenable ? 'pointer' : 'default',
          onIdClick: isWg ? (e => { e.preventDefault(); e.stopPropagation(); openRef(); }) : undefined,
          onRowClick: isOpenable ? (e => {
            if (e && e.target.closest && (e.target.closest('a') || e.target.closest('[data-testid="issues-popover-remove"]'))) return;
            openRef();
          }) : undefined,
          statusLoading: liveStatus === null,
          showStatus: !!statusColor,
          statusLabel,
          statusBg: statusColor ? statusColor.bg : '',
          statusFg: statusColor ? statusColor.fg : '',
          onRemove: e => { if (e) e.stopPropagation(); this.removeIssueFieldEntry(issue.id, colId, i); }
        };
      });
      cell.addDraft = s.issuesPopoverDraft || '';
      cell.onAddDraftChange = e => this.setState({ issuesPopoverDraft: e.target.value });
      cell.onAddKeyDown = e => { if (e.key === 'Enter') { e.preventDefault(); this.addIssueFieldEntry(issue.id, colId); } };
    }
    return cell;
  }

  buildSelectCell(issue, colId, def, readOnly, width, inTable) {
    const s = this.state;
    const affordance = computeAffordanceFade(width);
    const affordanceOpacity = affordance.opacity, affordanceWidth = affordance.width, affordanceGap = affordance.gap;
    // Always editable now -- resolves from the real stored value in every
    // case. isBoundLive/isOverridden are purely informational (same icon
    // slot the old lock icon used), never gating click/arrow/popover.
    const curId = issue.values[colId];
    const opt = (def.options || []).find(o => o.id === curId);
    const bindState = def.linkedSourceId ? liveBindState(issue, colId, def, this.liveRuleCtx(issue.id)) : 'plain';
    const isBoundLive = bindState === 'bound', isOverridden = bindState === 'overridden';
    const isSelected = s.selectedCell && s.selectedCell.issueId === issue.id && s.selectedCell.colId === colId;
    const popoverOpen = !readOnly && s.activeCell && s.activeCell.issueId === issue.id && s.activeCell.colId === colId;
    const isBoundCol = isBoundLive || isOverridden;
    // The down arrow is a table-only affordance now -- live-reported
    // (Tom): the whole cell is already clickable regardless, and the
    // individual-issue (slide-over) view keeps it for a plain,
    // not-yet-bound cell (only a bound/overridden cell there drops it,
    // same as the table, via the corner badge above).
    const cell = { isSelect: true, isBoundLive, isOverridden, showArrow: !isBoundCol && !inTable, showCornerBadge: isBoundCol,
      badgeFill: isOverridden ? 'var(--accent-fill)' : 'transparent', badgeColor: isOverridden ? 'var(--accent-fill)' : 'var(--text-tertiary)',
      affordanceOpacity, affordanceWidth, affordanceGap, hasOption: !!opt, noOption: !opt,
      optionLabel: opt ? opt.label : '', optionEmoji: opt ? opt.emoji : '', optionBg: opt ? col(opt.color).bg : '', optionFg: opt ? col(opt.color).fg : '',
      onClick: readOnly ? undefined : e => this.cellClickGate(issue.id, colId, () => this.togglePopover(issue.id, colId, e)),
      onArrowClick: readOnly ? undefined : e => { e.stopPropagation(); this.togglePopover(issue.id, colId, e); },
      popoverOpen,
      // Tracker 9b5cd23b: there used to be a "Resync to rule" clear
      // option here, implying it would recompute/refetch the rule's
      // actual value -- it never did (selectOption(.., null) just clears
      // to empty, same as plain "No value"). Tom: that affordance should
      // just go away -- refreshing (the real refetch-and-resettle path)
      // is how you actually get the bound value back.
      boundGlyphTitle: isOverridden ? 'Manually set — overrides the rule. Refresh to pull the rule\'s value back in.' : (isBoundLive ? this.lockTitle(def) + ' — click to override.' : ''),
      cellHighlight: (popoverOpen || isSelected) ? 'outline:2px solid var(--accent-fill); outline-offset:-2px;' : '' };
    if (popoverOpen) {
      cell.popoverStyle = 'position:fixed; left:' + s.activeCell.anchorLeft + 'px; ' +
        (s.activeCell.openUpward ? ('bottom:' + s.activeCell.anchorBottomPx + 'px;') : ('top:' + s.activeCell.anchorTopPx + 'px;'));
      cell.clearEntry = { id: null, label: '— No value —', emoji: '', ringColor: 'var(--n41)', ringFill: 'transparent',
            selected: !curId, rowBg: !curId ? 'var(--surface-selected)' : 'transparent',
            onSelect: () => this.selectOption(issue.id, colId, null) };
      cell.options = (def.options || []).map(o => ({
        id: o.id, label: o.label, emoji: o.emoji, ringColor: col(o.color).dot, ringFill: o.id === curId ? col(o.color).dot : 'transparent',
        selected: o.id === curId, rowBg: o.id === curId ? 'var(--surface-selected)' : 'transparent',
        onSelect: () => this.selectOption(issue.id, colId, o.id)
      }));
    }
    return cell;
  }

  buildMultiCell(issue, colId, def, readOnly, width, inTable) {
    const s = this.state;
    const affordance = computeAffordanceFade(width);
    const affordanceOpacity = affordance.opacity, affordanceWidth = affordance.width, affordanceGap = affordance.gap;
    // Always editable now -- resolves from the real stored value in every
    // case. isBoundLive/isOverridden are purely informational.
    const ids = issue.values[colId] || [];
    const bindState = def.linkedSourceId ? liveBindState(issue, colId, def, this.liveRuleCtx(issue.id)) : 'plain';
    const isBoundLive = bindState === 'bound', isOverridden = bindState === 'overridden';
    const optionOrder = (def.options || []).map(o => o.id);
    const idRank = id => { const i = optionOrder.indexOf(id); return i === -1 ? Infinity : i; };
    const sortedIds = [...ids].sort((a, b) => idRank(a) - idRank(b));
    const isSelected = s.selectedCell && s.selectedCell.issueId === issue.id && s.selectedCell.colId === colId;
    const popoverOpen = !readOnly && s.activeCell && s.activeCell.issueId === issue.id && s.activeCell.colId === colId;
    const isBoundCol = isBoundLive || isOverridden;
    // Same table-only arrow removal as buildSelectCell -- see its own
    // comment.
    const cell = { isMulti: true, isBoundLive, isOverridden, showArrow: !isBoundCol && !inTable, showCornerBadge: isBoundCol,
      badgeFill: isOverridden ? 'var(--accent-fill)' : 'transparent', badgeColor: isOverridden ? 'var(--accent-fill)' : 'var(--text-tertiary)',
      affordanceOpacity, affordanceWidth, affordanceGap, hasChips: ids.length > 0, noChips: ids.length === 0,
      chips: sortedIds.map(id => { const o = (def.options || []).find(x => x.id === id); return { id, label: o ? o.label : id, bg: o ? col(o.color).bg : col('gray').bg, fg: o ? col(o.color).fg : col('gray').fg }; }),
      onClick: readOnly ? undefined : e => this.cellClickGate(issue.id, colId, () => this.togglePopover(issue.id, colId, e)),
      onArrowClick: readOnly ? undefined : e => { e.stopPropagation(); this.togglePopover(issue.id, colId, e); },
      popoverOpen,
      // Tracker 9b5cd23b: same fix as buildSelectCell's own -- "Clear all
      // to resync" implied clearing would bring the rule's value back;
      // it never did. Refreshing is the real way to get it back.
      boundGlyphTitle: isOverridden ? 'Manually set — overrides the rule. Refresh to pull the rule\'s value back in.' : (isBoundLive ? this.lockTitle(def) + ' — click to override.' : ''),
      cellHighlight: (popoverOpen || isSelected) ? 'outline:2px solid var(--accent-fill); outline-offset:-2px;' : '' };
    if (popoverOpen) {
      cell.popoverStyle = 'position:fixed; left:' + s.activeCell.anchorLeft + 'px; ' +
        (s.activeCell.openUpward ? ('bottom:' + s.activeCell.anchorBottomPx + 'px;') : ('top:' + s.activeCell.anchorTopPx + 'px;'));
      const q = s.optionFilterQuery.trim().toLowerCase();
      cell.filterQuery = s.optionFilterQuery;
      cell.onFilterChange = e => this.setState({ optionFilterQuery: e.target.value });
      cell.options = (def.options || []).filter(o => !q || o.label.toLowerCase().includes(q)).map(o => ({
        id: o.id, label: o.label, selected: ids.includes(o.id), ringColor: col(o.color).dot,
        ringFill: ids.includes(o.id) ? col(o.color).dot : 'transparent', rowBg: ids.includes(o.id) ? 'var(--surface-selected)' : 'transparent',
        onToggle: () => this.toggleMultiOption(issue.id, colId, o.id)
      }));
    }
    return cell;
  }

  // Design handoff "Date Field Binding, Relative Format & Color Grading":
  // dateRangeForColumn/dateGradePill below. isBoundLive/isOverridden
  // follow the exact same "always resolves from the real stored value,
  // badge is purely informational" convention buildSelectCell/
  // buildMultiCell already use -- issue.values[colId] is already settled
  // by applyLinkedRules by the time this runs, so no separate
  // computeBoundValue call is needed here just to get a display value.
  buildDateCell(issue, colId, def, readOnly) {
    const s = this.state;
    const raw = issue.values[colId];
    const bindState = def.linkedSourceId ? liveBindState(issue, colId, def, this.liveRuleCtx(issue.id)) : 'plain';
    const isBoundLive = bindState === 'bound', isOverridden = bindState === 'overridden';
    const isBoundCol = isBoundLive || isOverridden;
    const grade = def.colorGrade ? this.dateGradePill(raw, colId) : null;
    const displayText = raw ? formatDateDisplay(raw, def) : '—';
    const isSelected = s.selectedCell && s.selectedCell.issueId === issue.id && s.selectedCell.colId === colId;
    const cellHighlight = isSelected ? 'outline:2px solid var(--accent-fill); outline-offset:-2px;' : '';
    const active = !readOnly && s.activeCell && s.activeCell.issueId === issue.id && s.activeCell.colId === colId;
    const badgeProps = { showCornerBadge: isBoundCol,
      badgeFill: isOverridden ? 'var(--accent-fill)' : 'transparent', badgeColor: isOverridden ? 'var(--accent-fill)' : 'var(--text-tertiary)',
      boundGlyphTitle: isOverridden ? 'Manually set — overrides the rule. Refresh to pull the rule\'s value back in.' : (isBoundLive ? this.lockTitle(def) + ' — click to override.' : '') };
    if (active) {
      return Object.assign({ isDate: true, isEditing: true, isDisplay: false, inputValue: s.editDraft, onCellClick: undefined,
        onInputChange: e => this.setState({ editDraft: e.target.value }),
        onInputPaste: e => this.handleMarkdownLinkPaste(e, v => this.setState({ editDraft: v })),
        onInputBlur: () => this.commitEdit(issue.id, colId),
        onInputKeyDown: e => this.handleEditKey(e, issue.id, colId), cellHighlight: '' }, badgeProps);
    }
    const commitEditFn = () => this.startEdit(issue.id, colId, raw || '');
    const gatedClick = readOnly ? undefined : () => this.cellClickGate(issue.id, colId, commitEditFn);
    return Object.assign({ isDate: true, isEditing: false, isDisplay: true, displayText,
      textColor: raw ? 'var(--text-primary)' : 'var(--text-placeholder)',
      isPill: !!grade, pillBg: grade ? grade.bg : '', pillFg: grade ? grade.fg : '',
      onClick: gatedClick, onCellClick: gatedClick, cellHighlight }, badgeProps);
  }
  // Column-wide earliest/latest resolved value cache, recomputed only
  // when the issues array identity changes (not per cell) -- the
  // README's own "once per render pass, not per cell" requirement.
  dateRangeForColumn(colId) {
    const issues = this.state.issues;
    this._dateRangeCache = this._dateRangeCache || {};
    const cached = this._dateRangeCache[colId];
    if (cached && cached.issues === issues) return cached.range;
    let min = null, max = null;
    for (const issue of issues) {
      if (issueIsDeleted(issue)) continue;
      const d = parseFlexibleDate(issue.values[colId]);
      if (!d) continue;
      const t = d.getTime();
      if (min == null || t < min) min = t;
      if (max == null || t > max) max = t;
    }
    const range = { min, max };
    this._dateRangeCache[colId] = { issues, range };
    return range;
  }
  // Pivoted on "now": a past date shades red, more saturated the further
  // back it is relative to the column's OWN earliest value; a future
  // date shades blue, more saturated the further out relative to the
  // column's own latest value. Uses color-mix against --surface so no
  // new design tokens are needed beyond the existing red/blue pill pair.
  dateGradePill(raw, colId) {
    const d = parseFlexibleDate(raw);
    if (!d) return null;
    const now = Date.now();
    const t = d.getTime();
    const diff = t - now;
    if (diff === 0) return null;
    const isPast = diff < 0;
    const range = this.dateRangeForColumn(colId);
    const span = isPast ? (range.min != null ? now - range.min : 0) : (range.max != null ? range.max - now : 0);
    const frac = span > 0 ? Math.min(1, Math.abs(diff) / span) : 1;
    const pct = Math.round(25 + frac * 75);
    const tierBg = isPast ? 'var(--c26)' : 'var(--c20)';
    return { bg: 'color-mix(in oklch, ' + tierBg + ' ' + pct + '%, var(--surface) ' + (100 - pct) + '%)', fg: isPast ? 'var(--c27)' : 'var(--c3)' };
  }
  // Tracker #148 (0c46404d): Created/Updated -- always read-only (no
  // click-to-edit at all, unlike other field types which are only
  // conditionally read-only), since the value is computed from the
  // issue's own history/comments, never written via a history entry.
  buildTimestampCell(issue, colId) {
    const s = this.state;
    const raw = issue.values[colId];
    const isSelected = s.selectedCell && s.selectedCell.issueId === issue.id && s.selectedCell.colId === colId;
    const cellHighlight = isSelected ? 'outline:2px solid var(--accent-fill); outline-offset:-2px;' : '';
    return {
      isTimestamp: true, isDisplay: true, isEditing: false,
      displayText: raw ? relativeAge(raw) : '—',
      titleAttr: raw ? new Date(raw).toLocaleString() : '',
      textColor: raw ? 'var(--text-secondary)' : 'var(--text-placeholder)',
      cellHighlight
    };
  }
  buildRefreshProgressView(job) {
    if (!job) return null;
    const pct = job.total ? Math.round((job.completed / job.total) * 100) : 0;
    return {
      label: 'Refreshing ' + job.total + ' issue' + (job.total === 1 ? '' : 's'),
      fraction: job.completed + '/' + job.total,
      pct: pct + '%',
      rateLimited: !!job.rateLimited,
      onClear: () => this.setState({ selectedIssueIds: [] })
    };
  }
  buildBulkBar(s, fieldDefs, isSelecting) {
    if (!isSelecting) return null;
    const jobFetchingPeek = !!(s.refreshJobs[s.projectId] && s.refreshJobs[s.projectId].status === 'fetching');
    if (jobFetchingPeek) return null;
    const selectedIssuesFull = this.effectiveSelectedIds().map(id => this.findIssue(id)).filter(Boolean);
    const linkedCount = selectedIssuesFull.filter(iss => Object.keys(fieldDefs).some(colId => iss.fieldRefs && iss.fieldRefs[colId])).length;
    const activeJob = s.refreshJobs[s.projectId];
    const jobFetching = !!(activeJob && activeJob.status === 'fetching');
    const canRefresh = linkedCount > 0 && !ROOM_MODE_CAPABILITIES && !jobFetching;
    const fieldRows = realColumnOrder(s.columnOrder).filter(colId => fieldDefs[colId].type !== 'commentStream' && fieldDefs[colId].type !== 'timestamp').map(colId => {
      const def = fieldDefs[colId];
      const derivedCount = def.linkedSourceId ? selectedIssuesFull.filter(iss => liveBindState(iss, colId, def, this.liveRuleCtx(iss.id)) === 'bound').length : 0;
      const hasDerived = derivedCount > 0;
      return {
        colId, label: def.label, locked: false, unlocked: true, hasDerivedNote: hasDerived,
        cursorStyle: 'pointer',
        rowOpacity: '1',
        derivedNote: hasDerived ? (derivedCount + ' of these ' + selectedIssuesFull.length + ' row' + (selectedIssuesFull.length === 1 ? '' : 's') + ' currently sync' + (derivedCount === 1 ? 's' : '') + ' this from a linked issue -- setting a value here will override ' + (derivedCount === 1 ? 'it' : 'them') + '.') : '',
        onOpen: () => this.openBulkFieldValuePicker(colId)
      };
    });
    let valuePicker = null;
    if (s.bulkFieldMenuColId) valuePicker = this.buildBulkValuePicker(s.bulkFieldMenuColId, fieldDefs[s.bulkFieldMenuColId], selectedIssuesFull);
    return {
      selectionCount: selectedIssuesFull.length,
      linkedSuffix: linkedCount > 0 ? (linkedCount + ' linked') : '',
      refreshOpacity: canRefresh ? '1' : '0.4',
      refreshCursor: canRefresh ? 'pointer' : 'default',
      refreshHoverStyle: canRefresh ? 'background: var(--n21);' : '',
      onRefresh: canRefresh ? (() => this.bulkRefreshSelected()) : undefined,
      copied: s.markdownCopiedKey === 'bulk-table',
      copyAriaLabel: s.markdownCopiedKey === 'bulk-table' ? 'Copied' : 'Copy as…',
      copyIconColor: s.markdownCopiedKey === 'bulk-table' ? 'var(--c34)' : 'inherit',
      showCopyMenu: !!s.bulkCopyMenuOpen,
      onToggleCopyMenu: e => {
        let left = 0, bottomPx = 0;
        if (!s.bulkCopyMenuOpen && e && e.currentTarget && e.currentTarget.getBoundingClientRect) {
          // Right-aligned to the icon: it sits at the bar's far right edge.
          const r = e.currentTarget.getBoundingClientRect();
          const a = this.computeAnchor(e.currentTarget, 190);
          left = Math.max(8, r.right - 190); bottomPx = a.upwardOffsetPx;
        }
        this.setState(st => ({ bulkCopyMenuOpen: !st.bulkCopyMenuOpen, bulkCopyMenuAnchorLeft: left, bulkCopyMenuAnchorBottomPx: bottomPx, bulkFieldMenuOpen: false, bulkFieldMenuColId: null }));
      },
      // The widget bar scrolls horizontally (overflow-x:auto), which would
      // clip an absolutely-positioned menu -- same fixed-anchor approach
      // as its Set field menu (widgetMenuAnchorStyle).
      widgetCopyMenuStyle: 'position:fixed; bottom:' + (s.bulkCopyMenuAnchorBottomPx || 0) + 'px; left:' + (s.bulkCopyMenuAnchorLeft || 0) + 'px;',
      onCopyMarkdown: () => this.copySelectionAs('markdown'),
      onCopyHtml: () => this.copySelectionAs('html'),
      onDelete: () => this.bulkDeleteSelected(),
      onClear: () => this.setState({ selectedIssueIds: [] }),
      onToggleMenu: e => {
        const isOpen = s.bulkFieldMenuOpen;
        let anchorLeft = 0, anchorBottomPx = 0;
        let maxHeightPx = 320;
        if (!isOpen && e && e.currentTarget && e.currentTarget.getBoundingClientRect) {
          const a = this.computeAnchor(e.currentTarget, 220);
          anchorLeft = a.left; anchorBottomPx = a.upwardOffsetPx;
          maxHeightPx = Math.max(120, a.spaceAbove - 16);
        }
        this.setState(st => ({ bulkFieldMenuOpen: !st.bulkFieldMenuOpen, bulkFieldMenuColId: null, bulkFieldMenuAnchorLeft: anchorLeft, bulkFieldMenuAnchorBottomPx: anchorBottomPx, bulkFieldMenuMaxHeightPx: maxHeightPx }));
      },
      showFieldList: s.bulkFieldMenuOpen && !s.bulkFieldMenuColId,
      showValuePicker: s.bulkFieldMenuOpen && !!s.bulkFieldMenuColId,
      widgetMenuAnchorStyle: 'position:fixed; bottom:' + (s.bulkFieldMenuAnchorBottomPx || 0) + 'px; left:' + (s.bulkFieldMenuAnchorLeft || 0) + 'px; max-height:' + (s.bulkFieldMenuMaxHeightPx || 320) + 'px; overflow-y:auto;',
      fieldRows,
      valuePicker,
      onBackToFields: () => this.setState({ bulkFieldMenuColId: null })
    };
  }
  // Tracker #108 (a91db807): a generic append-only "comment stream"
  // field -- the table cell shows only the latest entry + a relative
  // timestamp (the actual ask: "the next thing I'm going to share with
  // the customer, visible at the top level"); the slide-over's copy of
  // the same cell additionally gets the full entry list and a composer,
  // since history needs to stay reachable, just not inline in the grid.
  buildCommentStreamCell(issue, colId, readOnly) {
    const s = this.state;
    const entries = latestCommentsById((issue.fields && issue.fields[colId] && issue.fields[colId].history) || []).sort((a, b) => b.sortKey - a.sortKey);
    const latest = entries[0] || null;
    const isSelected = s.selectedCell && s.selectedCell.issueId === issue.id && s.selectedCell.colId === colId;
    const popoverOpen = !readOnly && s.activeCell && s.activeCell.issueId === issue.id && s.activeCell.colId === colId;
    const cell = {
      isCommentStream: true,
      hasLatest: !!latest,
      latestRawText: latest ? latest.text : '',
      markdownClampClass: this.markdownClampClassFor(colId),
      latestTimestamp: latest ? relativeAge(latest.sortKey) : '',
      onClick: readOnly ? undefined : e => this.cellClickGate(issue.id, colId, () => this.togglePopover(issue.id, colId, e, 340)),
      popoverOpen,
      cellHighlight: (popoverOpen || isSelected) ? 'outline:2px solid var(--accent-fill); outline-offset:-2px;' : '',
      draft: s.commentStreamDrafts[colId] || '',
      onDraftChange: e => this.setState(st => ({ commentStreamDrafts: { ...st.commentStreamDrafts, [colId]: e.target.value } })),
      onDraftPaste: e => this.handleComposerPaste(e, v => this.setState(st => ({ commentStreamDrafts: { ...st.commentStreamDrafts, [colId]: v } })), f => this.attachFilesToCommentStream(colId, f)),
      onDraftDragOver: e => this.onComposerDragOver(e),
      onDraftDrop: e => this.onComposerDrop(e, f => this.attachFilesToCommentStream(colId, f)),
      // Single shared testid, not per-colId -- popoverOpen (below) gates
      // the whole popover, so only one comment-stream field's composer is
      // ever actually in the DOM at a time, same precedent the main
      // comment composer's own comment-attach-input already relies on.
      onAttachClick: () => { const el = document.querySelector('[data-testid="comment-stream-attach-input"]'); if (el) el.click(); },
      onAttachInputChange: e => { this.attachFilesToCommentStream(colId, e.target.files); e.target.value = ''; },
      onDraftKeyDown: e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); this.addCommentStreamEntry(issue.id, colId, this.state.commentStreamDrafts[colId]); } },
      onPost: () => this.addCommentStreamEntry(issue.id, colId, this.state.commentStreamDrafts[colId]),
      // Detail-view field block only: jump the Activity area to this
      // field's own dedicated tab (see slideOver.tabs) rather than posting
      // inline -- a second posting surface here would duplicate the tab's
      // own post box (this was tried and explicitly reverted per the
      // handoff's own decision history).
      onJumpToActivity: readOnly ? undefined : e => { if (e) e.stopPropagation(); this.setState({ activityTab: colId }); }
    };
    if (popoverOpen) {
      cell.popoverStyle = 'position:fixed; left:' + s.activeCell.anchorLeft + 'px; ' +
        (s.activeCell.openUpward ? ('bottom:' + s.activeCell.anchorBottomPx + 'px;') : ('top:' + s.activeCell.anchorTopPx + 'px;'));
    }
    return cell;
  }
  buildCell(issue, colId, def, readOnly, width, inTable) {
    let cell;
    if (def.type === 'select') cell = this.buildSelectCell(issue, colId, def, readOnly, width, inTable);
    else if (def.type === 'multiselect') cell = this.buildMultiCell(issue, colId, def, readOnly, width, inTable);
    else if (def.type === 'date') cell = this.buildDateCell(issue, colId, def, readOnly);
    else if (def.type === 'timestamp') cell = this.buildTimestampCell(issue, colId);
    else if (def.type === 'commentStream') cell = this.buildCommentStreamCell(issue, colId, readOnly);
    // 'text' and 'issue' field types render identically — both detect/live-fetch
    // GitHub references, matching how the Title column already behaves.
    else cell = this.buildTextCell(issue, colId, issue.values[colId], 'var(--text-placeholder)', readOnly, false, width);
    this.applyPendingState(cell, this.pendingStatusFor(issue.id, colId));
    return cell;
  }
  // Tracker #158 (design handoff pending_and_failed.zip, direction 5c/5b):
  // Room state is the source of truth; a local edit sits visibly 'pending'
  // until the room's own history actually confirms it, and only becomes
  // 'failed' once a send genuinely errors/is rejected -- never for merely
  // being slow. Colours reused from the existing accent/danger tokens, not
  // invented, per the handoff's own instruction.
  pendingStatusFor(issueId, colId) {
    if (!ROOM_MODE_CAPABILITIES) return null;
    const summary = (this.state.pendingEditsByProject || {})[this.state.projectId];
    return (summary && summary.issues && summary.issues[issueId] && summary.issues[issueId][colId]) || null;
  }
  projectPendingStatusFor(field) {
    if (!ROOM_MODE_CAPABILITIES) return null;
    const summary = (this.state.pendingEditsByProject || {})[this.state.projectId];
    return (summary && summary.project && summary.project[field]) || null;
  }
  applyPendingState(cell, status) {
    if (!status) { cell.pendingVisible = false; cell.pendingOverlayVisible = false; cell.pendingCellStyle = ''; return; }
    const failed = status === 'failed';
    cell.pendingVisible = true;
    cell.pendingIsFailed = failed;
    // The in-flight (non-failed) look is a scrolling gradient overlay
    // (see the template's data-testid="pending-overlay"), not the dot --
    // the dot is kept only for the failed state, and for the detail
    // panel's own field-label indicator, which this didn't change.
    cell.pendingOverlayVisible = !failed;
    cell.pendingDotColor = failed ? 'var(--danger-ink)' : 'var(--accent-fill)';
    cell.pendingDotAnimStyle = failed ? '' : 'animation: pendingPulse 1.6s ease-in-out infinite;';
    cell.pendingDotTitle = failed ? 'Failed to sync' : 'Pending — waiting to be confirmed by the room';
    cell.pendingCellStyle = failed
      ? 'background:color-mix(in oklch, var(--danger-ink) 6%, transparent); border-left:2px solid var(--danger-ink); margin-left:-1px;'
      : '';
    cell.pendingCaptionText = failed ? 'Failed to sync' : 'Pending, syncing to the room';
    cell.pendingCaptionColor = failed ? 'var(--danger-ink)' : 'var(--text-secondary)';
    cell.onRetryPending = failed ? () => this.retryPendingEdits() : null;
  }
  // Re-runs the send pass for every currently-unconfirmed local edit in
  // this project -- the failed entry is already sitting in the local doc
  // (nothing was ever rolled back), so this is the same mechanism any
  // other edit's own auto-push already uses, just triggered explicitly
  // rather than waiting on the next one.
  retryPendingEdits() {
    if (!ROOM_MODE_CAPABILITIES || !this.state.projectId) return;
    window.parent.postMessage({ type: 'wigwag:retry-pending', projectId: this.state.projectId }, '*');
  }

  renderVals() {
    const s = this.state;
    if (s.roomModeBootstrapping) return { bootOverlayVisible: window.parent === window && s.bootOverlayPhase !== 'hidden', bootOverlayOpacity: s.bootOverlayPhase === 'fading' ? 0 : 1, bootOverlayPointerEvents: s.bootOverlayPhase === 'fading' ? 'none' : 'auto', roomModeBootstrapping: true, notRoomModeBootstrapping: false, roomHasNoProjects: false, hasRoomWriteRejectedMessage: false, roomWriteRejectedMessage: null, onDismissRoomWriteRejected: () => {}, onCreateFirstProject: () => {}, isRoomModerator: false, roomNoProjectsHint: '' };
    // Tracker #187, Phase 3: Local Mode's own "still loading the active
    // project's doc from IndexedDB" gate -- same boot-overlay shape as
    // roomModeBootstrapping above (reuses the exact same boot-splash
    // component, no new markup needed), set true in the constructor
    // (Local Mode only -- Room Mode keeps its own gate, never sets this
    // one) and cleared once loadPersistedAsync() resolves.
    if (s.localDocLoading) return { bootOverlayVisible: window.parent === window && s.bootOverlayPhase !== 'hidden', bootOverlayOpacity: s.bootOverlayPhase === 'fading' ? 0 : 1, bootOverlayPointerEvents: s.bootOverlayPhase === 'fading' ? 'none' : 'auto', roomModeBootstrapping: false, notRoomModeBootstrapping: true, roomHasNoProjects: false, hasRoomWriteRejectedMessage: false, roomWriteRejectedMessage: null, onDismissRoomWriteRejected: () => {}, onCreateFirstProject: () => {}, isRoomModerator: false, roomNoProjectsHint: '' };
    // Room Scoped Widget Mode's real "no projects yet" state (tracker
    // f6b39bf0) -- checked after the bootstrapping gate above (a host
    // that hasn't even answered yet must still show "Connecting…", not
    // this), before the normal full-app vals computation below (which
    // assumes at least one project exists throughout).
    if (ROOM_MODE_CAPABILITIES && s.projects.length === 0) {
      return {
        bootOverlayVisible: window.parent === window && s.bootOverlayPhase !== 'hidden', bootOverlayOpacity: s.bootOverlayPhase === 'fading' ? 0 : 1, bootOverlayPointerEvents: s.bootOverlayPhase === 'fading' ? 'none' : 'auto',
        roomModeBootstrapping: false, notRoomModeBootstrapping: false, roomHasNoProjects: true,
        hasRoomWriteRejectedMessage: !!s.roomWriteRejectedMessage, roomWriteRejectedMessage: s.roomWriteRejectedMessage || null,
        onDismissRoomWriteRejected: () => this.setState({ roomWriteRejectedMessage: null }),
        // Tracker #169/4f07e72b follow-up: now that isRoomModerator is a
        // real, live power-level check (built for the layout-proposal
        // feature), the create/receive actions here -- already moderator-
        // gated server-side via Matrix's own power-level check on the
        // project-creation state write -- are hidden entirely for a non-
        // moderator too, the same "hidden, not just disabled" rule that
        // feature uses, instead of always showing them and letting the
        // write bounce.
        isRoomModerator: !!s.isRoomModerator,
        roomNoProjectsHint: s.isRoomModerator ? 'Add the first project, or receive one someone sent you.' : 'Ask a room moderator to add one.',
        onCreateFirstProject: () => this.createBlankProject(this.nextUntitledProjectName()),
        receiveProjectOpen: s.pasteMergeOpen,
        receiveProjectDraft: s.pasteMergeDraft,
        onToggleReceiveProject: () => this.setState(st => ({ pasteMergeOpen: !st.pasteMergeOpen, pasteMergeDraft: '' })),
        onReceiveProjectDraftChange: e => this.setState({ pasteMergeDraft: e.target.value }),
        onCancelReceiveProject: () => this.setState({ pasteMergeOpen: false, pasteMergeDraft: '' }),
        onReceiveProjectBackdrop: e => { if (e.target === e.currentTarget) this.setState({ pasteMergeOpen: false, pasteMergeDraft: '' }); },
        onSubmitReceiveProject: () => {
          const text = this.state.pasteMergeDraft;
          const parsed = this.parseJsonl(text);
          this.setState({ pasteMergeOpen: false, pasteMergeDraft: '' });
          if (!parsed.fields && !parsed.issues.length) { window.alert('Could not read that as a tracker export.'); return; }
          this.importParsedAsNewProject(parsed, 'Pasted update');
        },
        onReceiveProjectOpenFileClick: () => { this.setState({ pasteMergeOpen: false, pasteMergeDraft: '' }); const el = document.querySelector('[data-testid="room-no-projects-file-input"]'); if (el) el.click(); },
        onReceiveProjectFileChange: e => {
          const file = e.target.files && e.target.files[0];
          e.target.value = '';
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            const text = String(reader.result || '');
            const parsed = this.parseJsonl(text);
            if (!parsed.fields && !parsed.issues.length) { window.alert('Could not read that as a tracker export.'); return; }
            this.importParsedAsNewProject(parsed, file.name.replace(/\.[^.]+$/, ''));
          };
          reader.readAsText(file);
        }
      };
    }
    const fieldDefs = this.effectiveFieldDefs();
    const cellPadding = '7px 12px';

    let issues = s.issues.filter(iss => !iss.deleted).map(iss => ({ ...iss, values: deriveIssueValues(iss, fieldDefs) }));
    const jumpMatches = matchingIssuesByIdPrefix(issues, s.filterQuery);
    const jumpMode = jumpMatches.length > 0 && !s.jumpDismissed;
    const jumpQueryStripped = s.filterQuery.trim().replace(/^#/, '');
    const jumpResults = jumpMode ? jumpMatches.map((iss, idx) => ({
      id: iss.id,
      shortRefSegments: splitHighlightSegments(iss.id.slice(0, 8), jumpQueryStripped),
      title: iss.values.title || '',
      isActive: idx === Math.min(s.jumpActiveIndex || 0, jumpMatches.length - 1),
      rowStyle: 'display:flex; align-items:center; gap:10px; padding:8px 9px; border-radius:5px; cursor:pointer;' +
        (idx === Math.min(s.jumpActiveIndex || 0, jumpMatches.length - 1) ? ' background: var(--surface-selected);' : ''),
      onClick: () => this.openJumpResult(iss.id)
    })) : [];
    const filterParsed = parseFilterQuery(s.filterQuery, fieldDefs);
    const hasFieldTokens = filterParsed.fieldTokens.length > 0;
    const filterSuggest = (!jumpMode && !s.filterSuggestDismissed) ? computeFilterSuggestions(s.filterQuery, fieldDefs) : { mode: null, colId: null, items: [] };
    const filterSuggestOpen = filterSuggest.mode !== null;
    const filterSuggestActiveIdx = filterSuggestOpen ? Math.min(s.filterSuggestActiveIndex || 0, filterSuggest.items.length - 1) : 0;
    const filterSuggestItems = filterSuggest.items.map((item, idx) => ({
      ...item,
      isField: item.kind === 'field',
      text: item.kind === 'field' ? item.label : item.value,
      dotColor: item.color ? col(item.color).dot : '',
      hasDot: !!item.color,
      isActive: idx === filterSuggestActiveIdx,
      rowStyle: 'display:flex; align-items:center; gap:8px; padding:8px 9px; border-radius:5px; cursor:pointer;' +
        (idx === filterSuggestActiveIdx ? ' background: var(--surface-selected);' : ''),
      onClick: () => this.selectFilterSuggestion(idx),
      // Suppress the browser's default mousedown focus-shift so the
      // filter input never blurs from this click -- see the incident
      // note above filterSuggestItems' definition.
      onMouseDown: e => e.preventDefault()
    }));
    if (filterParsed.keyword.trim() || hasFieldTokens) {
      const q = filterParsed.keyword.trim().toLowerCase();
      issues = issues.filter(i =>
        issueMatchesFieldTokens(i, filterParsed.fieldTokens, fieldDefs) &&
        (!q || (i.values.title || '').toLowerCase().includes(q) ||
          Object.values(i.fieldRefs || {}).flatMap(r => Array.isArray(r) ? r : [r]).some(ref => fieldRefSearchText(ref).toLowerCase().includes(q)))
      );
    }
    // Tracker #105: a keyword match that an active column filter is
    // silently excluding is easy to miss entirely -- surface it with a
    // hint next to the filter box rather than leaving no trace it ever
    // matched. Snapshot the keyword-only result before column filters
    // apply below, so the diff is exactly what the column filters hid.
    const keywordMatchedIssues = issues;
    const hasActiveColumnFilter = Object.keys(s.columnFilters).some(colId => fieldDefs[colId] && columnFilterIsActive(s.columnFilters[colId]));
    const excludedSet = new Set(s.columnFilterExcludedIds);
    let hiddenByColumnFiltersIssues = [];
    if ((filterParsed.keyword.trim() || hasFieldTokens) && hasActiveColumnFilter) {
      hiddenByColumnFiltersIssues = keywordMatchedIssues.filter(iss => excludedSet.has(iss.id));
    }
    if (s.columnFilterExcludedIds.length) {
      // Purely frozen -- recomputed only at an explicit trigger
      // (toggleColumnFilterValue/clearColumnFilter, a cross-tab filter
      // sync, or page load/switchProject), same as sort's own snapshot.
      // An edit or a sync-driven merge re-renders with the same frozen
      // set, so it never silently hides or reveals a row.
      issues = issues.filter(iss => !excludedSet.has(iss.id));
    }
    // If the column filters would leave literally nothing on screen
    // despite real keyword matches existing, show those matches anyway,
    // dimmed -- an empty table with no explanation is worse than a
    // faded one with a hint saying why. Deliberately automatic (no manual
    // toggle) per the tracker discussion: this is a rare edge case, not
    // worth its own UI.
    // Table view only (per the tracker discussion) -- Kanban has its own
    // grouped-card rendering with no dimmed-card treatment, and an empty
    // Kanban column isn't the same "no explanation for a blank screen"
    // problem this fallback exists to solve.
    let hiddenByColumnFiltersFellBackToDimmed = false;
    if (!s.kanbanColId && hiddenByColumnFiltersIssues.length && issues.length === 0) {
      issues = keywordMatchedIssues.map(iss => ({ ...iss, __dimmedByColumnFilter: true }));
      hiddenByColumnFiltersFellBackToDimmed = true;
    }
    // issueRank walks every field's history when an issue has no rank
    // entry of its own (its implicit key is its creation time) --
    // memoised per render, not recomputed per comparison.
    const rankCache = new Map();
    const rankOf = iss => { let r = rankCache.get(iss.id); if (r === undefined) { r = issueRank(iss); rankCache.set(iss.id, r); } return r; };
    if (s.sort.colId) {
      const def = s.sort.colId === 'title' ? null : fieldDefs[s.sort.colId];
      if (s.sortSnapshot) {
        const orderIndex = new Map(s.sortSnapshot.map((id, i) => [id, i]));
        issues.sort((a, b) => {
          const ai = orderIndex.has(a.id) ? orderIndex.get(a.id) : Infinity;
          const bi = orderIndex.has(b.id) ? orderIndex.get(b.id) : Infinity;
          if (ai !== bi) return ai - bi;
          // Both new since the snapshot was frozen (added after a sort/
          // reload) -- order them by manual order (an unmoved new issue's
          // rank is its creation time), not by a live sort value
          // comparison that's meaningless for brand-new issues.
          if (ai === Infinity) return compareByRank(rankOf(a), rankOf(b), a.id, b.id);
          const av = sortValue(a, s.sort.colId, def), bv = sortValue(b, s.sort.colId, def);
          const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
          return s.sort.dir === 'asc' ? cmp : -cmp;
        });
      } else {
        issues.sort((a, b) => {
          const av = sortValue(a, s.sort.colId, def), bv = sortValue(b, s.sort.colId, def);
          const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
          if (cmp !== 0) return s.sort.dir === 'asc' ? cmp : -cmp;
          return compareByRank(rankOf(a), rankOf(b), a.id, b.id);
        });
      }
    } else {
      // Manual order (tracker 1e575643): "no sort" means ordered by rank,
      // live -- a rank only ever changes when someone actually moves a
      // row, so unlike a field sort there's no edit-induced reshuffle to
      // freeze against.
      issues.sort((a, b) => compareByRank(rankOf(a), rankOf(b), a.id, b.id));
    }

    this._visibleIssueOrder = issues.map(i => i.id);
    const selectedSet = new Set(s.selectedIssueIds);
    const isSelecting = selectedSet.size > 0;
    const visibleIssueCount = issues.length;
    const headerAllSelected = visibleIssueCount > 0 && issues.every(iss => selectedSet.has(iss.id));
    const headerSomeSelected = isSelecting && !headerAllSelected;

    const isKanbanView = !!s.kanbanColId;
    const isTableView = !isKanbanView;
    // Live-reported (Tom): the board's own top padding (added for the
    // widget, which has no "Filter this project" row of its own above it
    // to provide breathing room) was shared with desktop/Tauri, which
    // DOES have that row -- doubling up on space there. Scoped to widget
    // mode only now. Bottom padding is scoped too: widget's own add-item
    // row sits directly below with nothing in between (0 here means
    // "touch the bar"), while desktop/Tauri's add-item box already gets
    // its own 16px top padding from the generic wrapper around
    // showDesktopAddItem -- 2px here plus that 16px lands on the
    // requested ~18px gap, without touching that shared wrapper (which
    // the table view also uses unchanged).
    const kanbanBoardPadding = ROOM_MODE_CAPABILITIES ? '18px 28px 0' : '0 28px 2px';
    // Widget mode's column body (the actual scrolling element) gets its
    // own 18px bottom padding, so that scrolling a column all the way to
    // its end still leaves ~18px of breathing room -- and reveals the
    // column's own rounded bottom corner (clipped by kanban-col's
    // overflow:hidden) -- above the add-item bar, matching the "touch
    // the bar" gap the column's outer edge already has in that mode.
    // Tauri/desktop already gets this for free from kanbanBoardPadding's
    // own outer bottom gap, so it keeps the plain 10px on every side.
    const kanbanColBodyPadding = ROOM_MODE_CAPABILITIES ? '10px 10px 18px' : '10px';
    let kanbanColumns = [];
    let groupByLabel = '';
    if (isKanbanView) {
      const groupDef = fieldDefs[s.kanbanColId];
      groupByLabel = groupDef ? groupDef.label : '';
      const otherSelectIds = realColumnOrder(s.columnOrder).filter(id => id !== s.kanbanColId && fieldDefs[id] && fieldDefs[id].type === 'select');
      const buildCard = issue => {
        const chips = otherSelectIds.map(cid => {
          const { opt } = this.resolveSelectOption(issue, cid);
          return opt ? { id: cid + ':' + opt.id, label: opt.label, bg: col(opt.color).bg, fg: col(opt.color).fg } : null;
        }).filter(Boolean);
        const groupRes = this.resolveSelectOption(issue, s.kanbanColId);
        return {
          id: issue.id,
          title: issue.values.title || '(untitled)',
          shortRef: '#' + issue.id.slice(0, 8),
          // _suppressKanbanCardClick (set by kanbanCardMouseDown once a
          // real drag -- not just a click -- is detected) swallows the
          // click the mouseup/mousedown pair would otherwise also fire,
          // so dropping a card never also pops its slide-over open.
          onOpen: () => { if (this._suppressKanbanCardClick) { this._suppressKanbanCardClick = false; return; } this.openSlideOver(issue.id); },
          onMouseDown: e => this.kanbanCardMouseDown(issue.id, e),
          // The dragged card itself switches to position:fixed and tracks
          // the cursor (kanbanDragGhost, set by kanbanCardMouseDown) --
          // not a second cloned element, and not just an opacity dim
          // (confirmed live: a dim alone reads as "nothing is happening").
          // pointer-events:none keeps the floating card out of its own
          // elementFromPoint hit-testing.
          dragStyle: (s.draggingKanbanIssueId === issue.id && s.kanbanDragGhost)
            ? ('position:fixed; left:' + s.kanbanDragGhost.left + 'px; top:' + s.kanbanDragGhost.top + 'px; width:' + s.kanbanDragGhost.width + 'px; z-index:1000; pointer-events:none; transform:rotate(-1.5deg); box-shadow:0 14px 28px var(--sh3);')
            : '',
          isBoundLive: groupRes.isBoundLive, isOverridden: groupRes.isOverridden, showCornerBadge: groupRes.isBoundLive || groupRes.isOverridden,
          badgeFill: groupRes.isOverridden ? 'var(--accent-fill)' : 'transparent', badgeColor: groupRes.isOverridden ? 'var(--accent-fill)' : 'var(--text-tertiary)',
          boundGlyphTitle: groupRes.isOverridden ? this.overrideTitle(fieldDefs[s.kanbanColId]) : (groupRes.isBoundLive ? this.lockTitle(fieldDefs[s.kanbanColId]) : ''),
          chips, hasChips: chips.length > 0
        };
      };
      // Live-reported (Tom): a column whose cards don't all fit the
      // available height always looked like it simply ended there (full
      // rounded bottom corners, same as a column that genuinely fits) --
      // confusing, since there's really more content below, scrollable.
      // kanbanColOverflow is a real DOM measurement (measureKanbanOverflow,
      // same pattern as tableOverflow), keyed by column id, re-measured on
      // every scroll tick (onKanbanColScroll) as well as content/resize
      // changes -- true only while there's still more below the current
      // scroll position. Scroll a column all the way to its own end (or
      // it never overflowed to begin with) and it gets the "this is where
      // it naturally ends" rounded-bottom treatment back.
      const cornerRadius = id => (s.kanbanColOverflow && s.kanbanColOverflow[id]) ? '8px 8px 0 0' : '8px';
      const opts = groupDef ? (groupDef.options || []) : [];
      kanbanColumns = opts.map(opt => {
        const cards = issues.filter(iss => this.resolveSelectOption(iss, s.kanbanColId).opt && this.resolveSelectOption(iss, s.kanbanColId).opt.id === opt.id).map(buildCard);
        return {
          id: opt.id, label: opt.label, dotColor: col(opt.color).dot, count: cards.length, cards,
          hasCards: cards.length > 0, noCards: cards.length === 0, cornerRadius: cornerRadius(opt.id),
          dragOverStyle: s.dragOverKanbanOptId === opt.id ? 'background: var(--surface-hover); outline:2px dashed var(--border-strong); outline-offset:-2px;' : ''
        };
      });
      const noneCards = issues.filter(iss => !this.resolveSelectOption(iss, s.kanbanColId).opt).map(buildCard);
      // Live-reported (Tom): "(No value)" should be the LEFTMOST kanban
      // column, not the rightmost -- unshift, not push.
      kanbanColumns.unshift({
        id: '__none__', label: 'No ' + groupByLabel.toLowerCase(), dotColor: 'var(--text-tertiary)', count: noneCards.length, cards: noneCards,
        hasCards: noneCards.length > 0, noCards: noneCards.length === 0, cornerRadius: cornerRadius('__none__'),
        dragOverStyle: s.dragOverKanbanOptId === '__none__' ? 'background: var(--surface-hover); outline:2px dashed var(--border-strong); outline-offset:-2px;' : ''
      });
    }
    const order = realColumnOrder(s.columnOrder);
    const colorFn = col;
    const columns = order.map((id, i) => {
      const def = fieldDefs[id];
      const isBindableType = def.type === 'select' || def.type === 'multiselect' || def.type === 'text' || def.type === 'issue' || def.type === 'date';
      const isTextLike = def.type === 'text' || def.type === 'issue' || def.type === 'commentStream';
      const width = s.columnWidths[id] || WIDTHS[id] || 160;
      const isSorted = s.sort.colId === id;
      const showIndicatorBefore = s.dragOverColId === id && s.dragOverSide === 'before' && s.draggingColId && s.draggingColId !== id;
      const showIndicatorAfter = s.dragOverColId === id && s.dragOverSide === 'after' && s.draggingColId && s.draggingColId !== id;
      const hasOptions = def.type === 'select' || def.type === 'multiselect';
      const isDateType = def.type === 'date' || def.type === 'timestamp';
      const activeColumnFilter = s.columnFilters[id] || (isDateType ? { from: '', to: '' } : []);
      const isFiltered = isDateType ? !!(activeColumnFilter.from || activeColumnFilter.to) : activeColumnFilter.length > 0;
      const datePresets = isDateType ? dateFilterPresetRanges(new Date()).map(p => ({
        label: p.label,
        isActive: activeColumnFilter.from === p.from && activeColumnFilter.to === p.to,
        fontWeight: (activeColumnFilter.from === p.from && activeColumnFilter.to === p.to) ? '700' : '400',
        color: (activeColumnFilter.from === p.from && activeColumnFilter.to === p.to) ? 'var(--accent-ink)' : 'var(--n10)',
        bg: (activeColumnFilter.from === p.from && activeColumnFilter.to === p.to) ? 'var(--surface-selected)' : 'transparent',
        onClick: () => this.applyDatePreset(id, p.key)
      })) : [];
      const filterOptions = isDateType ? [] : [
        {
          id: UNSET_FILTER_VALUE, label: '(No value)', dotColor: colorFn('gray').dot,
          checked: activeColumnFilter.includes(UNSET_FILTER_VALUE),
          checkBg: activeColumnFilter.includes(UNSET_FILTER_VALUE) ? 'var(--accent-fill)' : 'var(--surface)',
          onToggle: () => this.toggleColumnFilterValue(id, UNSET_FILTER_VALUE)
        },
        ...(def.options || []).map(o => ({
          id: o.id, label: o.label, dotColor: colorFn(o.color).dot,
          checked: activeColumnFilter.includes(o.id),
          checkBg: activeColumnFilter.includes(o.id) ? 'var(--accent-fill)' : 'var(--surface)',
          onToggle: () => this.toggleColumnFilterValue(id, o.id)
        }))
      ];
      const allFilterIds = filterOptions.map(o => o.id);
      const headerCompression = computeHeaderCompression(def.label, width);
      const col = {
        id, width,
        label: headerCompression.label, fullLabel: headerCompression.fullLabel,
        headerPadding: headerCompression.headerPadding, compactIndicator: headerCompression.compactIndicator,
        iconOpacity: headerCompression.iconOpacity, showIcon: headerCompression.showIcon,
        iconBoxWidth: headerCompression.iconBoxWidth, iconBoxMarginLeft: headerCompression.iconBoxMarginLeft,
        iconPointerEvents: headerCompression.compactIndicator ? 'none' : 'auto',
        sortArrow: isSorted ? (s.sort.dir === 'asc' ? '↑' : '↓') : '',
        sortIconColor: 'var(--accent-ink)',
        showDescIcon: isSorted && s.sort.dir === 'desc',
        showAscIcon: isSorted && s.sort.dir !== 'desc',
        isSorted,
        isSortAsc: isSorted && s.sort.dir === 'asc',
        isSortDesc: isSorted && s.sort.dir === 'desc',
        // One combined icon trigger instead of separate sort/filter/idle
        // icons -- frees up horizontal space on narrow columns (tracker #170).
        showNoneIcon: !isSorted && !isFiltered,
        showFilterOnlyIcon: isFiltered && !isSorted,
        showSortOnlyIcon: isSorted && !isFiltered,
        showBothIcon: isSorted && isFiltered,
        menuIconColor: (isSorted || isFiltered) ? 'var(--accent-ink)' : 'var(--text-muted)',
        menuIconTitle: (isSorted && isFiltered) ? 'Sorted & filtered' : isSorted ? 'Sorted' : isFiltered ? 'Filtered' : 'Column options',
        labelColor: (headerCompression.compactIndicator && (isSorted || isFiltered)) ? 'var(--accent-ink)' : 'var(--n5)',
        isBindableType,
        onSort: () => this.sortBy(id),
        onHeaderMouseDown: e => this.columnHeaderMouseDown(id, e),
        headerDragOpacity: s.draggingColId === id ? 0.4 : 1,
        showIndicatorBefore, showIndicatorAfter,
        menuOpen: s.openColMenuId === id,
        menuStyle: 'position:fixed; left:' + s.colMenuAnchorLeft + 'px; max-height:' + s.colMenuMaxHeightPx + 'px; overflow-y:auto; ' + (s.colMenuOpenUpward ? ('bottom:' + s.colMenuAnchorBottomPx + 'px;') : ('top:' + s.colMenuAnchorTopPx + 'px;')),
        onToggleMenu: e => this.toggleColMenu(id, e),
        onSortAsc: () => (isSorted && s.sort.dir === 'asc') ? this.clearSort() : this.sortBy(id, 'asc'),
        onSortDesc: () => (isSorted && s.sort.dir === 'desc') ? this.clearSort() : this.sortBy(id, 'desc'),
        onEditField: () => this.openFieldEditor(id),
        isGroupable: def.type === 'select',
        onGroupByThis: () => this.setGroupBy(id),
        isFrozenHere: s.freezeColId === id,
        onToggleFreeze: () => this.toggleFreeze(id),
        onHide: () => this.hideField(id),
        canDeleteField: def.type !== 'timestamp' && def.type !== 'commentStream',
        onDelete: () => this.deleteField(id),
        onMoveLeft: () => this.moveColumn(id, 'left'),
        onMoveRight: () => this.moveColumn(id, 'right'),
        onMoveStart: () => this.moveColumn(id, 'start'),
        onMoveEnd: () => this.moveColumn(id, 'end'),
        onStartResize: e => this.startColumnResize(id, WIDTHS[id] || 160, e),
        moveLeftOpacity: s.columnOrder.indexOf(id) === 0 ? 0.35 : 1,
        moveRightOpacity: s.columnOrder.indexOf(id) === s.columnOrder.length - 1 ? 0.35 : 1,
        moveStartOpacity: s.columnOrder.indexOf(id) === 0 ? 0.35 : 1,
        moveEndOpacity: s.columnOrder.indexOf(id) === s.columnOrder.length - 1 ? 0.35 : 1,
        hasOptions, isFiltered, filterOptions,
        isDateType, dateFrom: isDateType ? activeColumnFilter.from : '', dateTo: isDateType ? activeColumnFilter.to : '', datePresets,
        onDateFromChange: e => this.setColumnDateFilter(id, 'from', e.target.value),
        onDateToChange: e => this.setColumnDateFilter(id, 'to', e.target.value),
        onClearFilter: () => this.clearColumnFilter(id),
        onSelectAllFilter: () => this.selectAllColumnFilter(id, allFilterIds),
        isTextLike, wrapEnabled: !!s.columnWrap[id],
        onToggleWrap: () => this.toggleColumnWrap(id),
        // Markdown-rendered columns get a three-way Lines choice in place of
        // Wrap text; issue-type columns keep Wrap text, which has no line cap.
        hasLinesChoice: def.type === 'text' || def.type === 'commentStream',
        hasWrapToggle: isTextLike && !(def.type === 'text' || def.type === 'commentStream'),
        ...this.linesChoiceProps(id)
      };
      return col;
    });
    const columnsById = {};
    columns.forEach(c => { columnsById[c.id] = c; });
    const titleWidth = s.columnWidths.title || 300;
    const titleCellPadding = cellPaddingForWidth(titleWidth);
    // Header uses the same 90px trigger as the body cell so the title
    // column's padding pinches at one consistent width, top-to-bottom.
    const titleHeaderPadding = (titleWidth < 90) ? '9px 6px' : '9px 12px';
    const titleDragOverSide = s.dragOverColId === TITLE_COL_ID ? s.dragOverSide : null;
    const commentsDragOverSide = s.dragOverColId === COMMENTS_COL_ID ? s.dragOverSide : null;
    const freezeColId = s.freezeColId;
    const freezeIdx = freezeColId ? s.columnOrder.indexOf(freezeColId) : -1;
    const isFrozenActive = freezeIdx >= 0;
    const freezeGeom = {};
    {
      let runningLeft = 56;
      s.columnOrder.forEach((fid, fi) => {
        const w = fid === TITLE_COL_ID ? titleWidth : fid === COMMENTS_COL_ID ? 40 : (columnsById[fid] ? columnsById[fid].width : 160);
        if (isFrozenActive && fi <= freezeIdx) freezeGeom[fid] = { left: runningLeft, isBoundary: fi === freezeIdx };
        runningLeft += w;
      });
    }
    // Border-top/bottom are scoped to just the frozen columns (accent) vs the rest
    // (normal grey) by giving EVERY header/last-row cell its own 1px border of one
    // colour or the other -- never a mix of "some cells have a border, some don't",
    // which is what caused the earlier per-row height-mismatch wiggle. The row's own
    // shared border is turned off in this mode so there's only ever one line per cell.
    const darkBorder = '1px solid var(--accent-ink)';
    const lightBorder = '1px solid var(--n34)';
    const headerStickyStyle = fid => {
      const g = freezeGeom[fid];
      const topBorder = isFrozenActive ? ' border-top:' + (g ? darkBorder : lightBorder) + ';' : '';
      const bottomBorder = (isFrozenActive && issues.length === 0) ? ' border-bottom:' + (g ? darkBorder : lightBorder) + ';' : '';
      if (!g) return topBorder + bottomBorder;
      return 'position:sticky; left:' + g.left + 'px; z-index:50; background:var(--surface-header);' + topBorder + bottomBorder + (g.isBoundary ? ' border-right:' + darkBorder + ';' : '');
    };
    const bodyStickyStyle = (fid, rowBg, isLastRow) => {
      const g = freezeGeom[fid];
      const bottomBorder = (isFrozenActive && isLastRow) ? ' border-bottom:' + (g ? darkBorder : lightBorder) + ';' : '';
      if (!g) return bottomBorder;
      return 'position:sticky; left:' + g.left + 'px; z-index:5; background:' + rowBg + ';' + bottomBorder + (g.isBoundary ? ' border-right:' + darkBorder + ';' : '');
    };
    const gutterStickyStyle = (isHeader, rowBg, isLastRow) => {
      if (!isFrozenActive) return '';
      return 'position:sticky; left:0px; z-index:' + (isHeader ? 50 : 5) + '; background:' + (isHeader ? 'var(--surface-header)' : rowBg) + '; border-left:' + darkBorder + ';' + (isHeader ? ' border-top:' + darkBorder + ';' : '') + ((isLastRow || (isHeader && issues.length === 0)) ? ' border-bottom:' + darkBorder + ';' : '');
    };
    const headerSegments = s.columnOrder.map((id, i) => {
      const borderLeft = (i === 0 || i === freezeIdx + 1) ? 'none' : '1px solid var(--n28)';
      if (id === TITLE_COL_ID) {
        // Not draggable itself (never has been) -- only a valid drop
        // target, hit-tested by the dragged column's own mousemove
        // handler (columnHeaderMouseDown) rather than anything bound
        // here.
        return { isTitle: true, isComments: false, isField: false, borderLeft, stickyStyle: headerStickyStyle(TITLE_COL_ID),
          showIndicatorBefore: titleDragOverSide === 'before' && !!s.draggingColId,
          showIndicatorAfter: titleDragOverSide === 'after' && !!s.draggingColId };
      }
      if (id === COMMENTS_COL_ID) {
        return { isTitle: false, isComments: true, isField: false, borderLeft, stickyStyle: headerStickyStyle(COMMENTS_COL_ID),
          showIndicatorBefore: commentsDragOverSide === 'before' && s.draggingColId && s.draggingColId !== COMMENTS_COL_ID,
          showIndicatorAfter: commentsDragOverSide === 'after' && s.draggingColId && s.draggingColId !== COMMENTS_COL_ID };
      }
      return { isTitle: false, isComments: false, isField: true, col: { ...columnsById[id], borderLeft, stickyStyle: headerStickyStyle(id) } };
    });
    // The "+" add-field button isn't a real column (not in columnOrder, never
    // reorderable/freezable) but reuses the same sticky-border logic as a trailing
    // unfrozen entry, so it never needs its own hand-maintained border styling.
    headerSegments.push({ isAddField: true, stickyStyle: headerStickyStyle('__add_field__') });
    const totalWidth = 56 + titleWidth + 40 + 44 + columns.reduce((sum, c) => sum + c.width, 0);

    const rows = issues.map((issue, rowPos) => {
      const rowNumber = rowPos + 1;
      const rowReadOnly = issue.id === s.slideOverIssueId;
      const title = { ...this.withEmbeddedWigwagLinks(this.buildTextCell(issue, 'title', issue.values.title, 'var(--text-placeholder)', rowReadOnly), issue.values.title || '', s.filterQuery, !!s.columnWrap.title),
        textWrapStyle: this.wrapStyleFor('title'),
        highlightSegments: splitHighlightSegments(issue.values.title || '', s.filterQuery) };
      // Live-reported (Tom): the in-place multiline edit textarea sat
      // INSIDE field-cell's own padding (an in-flow flex child since
      // 37d3585), so it rendered visibly smaller than the cell it edits.
      // While that textarea is showing, the cell drops its padding and
      // the textarea carries it instead (editPadding) -- same text
      // position, but the textarea's border now meets the cell's edges.
      const cells = realColumnOrder(s.columnOrder).map(colId => {
        const w = s.columnWidths[colId] || WIDTHS[colId] || 160;
        const cell = this.buildCell(issue, colId, fieldDefs[colId], rowReadOnly, w, true);
        const editPadding = cellPaddingForWidth(w);
        const padding = cell.isEditing && cell.isMultiline ? '0' : editPadding;
        return { ...cell, width: w, padding, editPadding, colId, textWrapStyle: this.wrapStyleFor(colId) };
      });
      const cellsById = {};
      cells.forEach(c => { cellsById[c.colId] = c; });
      const rowIsSelected = selectedSet.has(issue.id);
      const rowBg = rowIsSelected ? 'var(--c21)' : 'var(--surface)';
      const isLastRow = rowPos === issues.length - 1;
      const segments = s.columnOrder.map((id, i) => {
        const rowBorderLeft = (i === 0 || i === freezeIdx + 1) ? 'none' : '1px solid var(--n32)';
        if (id === TITLE_COL_ID) return { isTitle: true, isComments: false, isField: false, rowBorderLeft, stickyStyle: bodyStickyStyle(TITLE_COL_ID, rowBg, isLastRow) };
        if (id === COMMENTS_COL_ID) return { isTitle: false, isComments: true, isField: false, rowBorderLeft, stickyStyle: bodyStickyStyle(COMMENTS_COL_ID, rowBg, isLastRow) };
        return { isTitle: false, isComments: false, isField: true, cell: { ...cellsById[id], rowBorderLeft, stickyStyle: bodyStickyStyle(id, rowBg, isLastRow) } };
      });
      segments.push({ isAddField: true, stickyStyle: bodyStickyStyle('__add_field__', rowBg, isLastRow) });
      const visibleComments = latestCommentsById((issue.fields.comments && issue.fields.comments.history) || []);
      const lastReadKey = s.commentReads[issue.id] || 0;
      const unreadCount = visibleComments.filter(c => (c.sortKey || 0) > lastReadKey).length;
      return {
        issue, title, cells, segments, rowNumber,
        dimOpacity: (s.rowDrag && s.rowDrag.issueId === issue.id) ? '0.38' : (issue.__dimmedByColumnFilter ? '0.5' : '1'),
        isDragSource: !!(s.rowDrag && s.rowDrag.issueId === issue.id),
        onGripMouseDown: (e) => this.rowGripMouseDown(issue.id, e),
        rowBg, gutterStickyStyle: gutterStickyStyle(false, rowBg, isLastRow),
        rowRadius: (isLastRow && !isFrozenActive) ? '0px 0px 8px 8px' : '0px',
        rowBorderBottom: isLastRow ? 'none' : '1px solid var(--border-subtle)',
        isSelected: rowIsSelected,
        checkboxBorder: rowIsSelected ? 'none' : '1.5px solid var(--n30)',
        checkboxBg: rowIsSelected ? 'var(--accent-fill)' : 'transparent',
        onGutterMouseDown: (e) => this.onGutterMouseDown(e),
        onGutterClick: (e) => this.onGutterClick(issue.id, e),
        onOpenDetail: () => this.openSlideOver(issue.id),
        hasUnread: unreadCount > 0,
        commentCount: unreadCount,
        commentIconColor: visibleComments.length > 0 ? 'var(--accent-ink)' : 'var(--n61)',
        // Tooltip stays on the raw (not deduped) array -- its last entry is
        // whatever most recently happened (a new comment OR an edit to an
        // older one), chronologically, which is the right thing to preview
        // on hover; latestCommentsById's array order is grouped by each
        // comment's first appearance, not sorted by latest activity.
        commentTooltip: visibleComments.length > 0 ? (((issue.fields.comments && issue.fields.comments.history) || []).reduce((a, b) => (!a || b.sortKey > a.sortKey) ? b : a)).text : 'Add a comment'
      };
    });

    let slideOver = null;
    if (s.slideOverIssueId) {
      const issue = this.findIssue(s.slideOverIssueId);
      if (issue) {
        const title = this.withMarkdownCopy(this.withEmbeddedWigwagLinks(this.buildTextCell(issue, 'title', issue.values.title, 'var(--text-placeholder)', false, true), issue.values.title || '', '', true, true), 'title');
        const buildStreamActivityEntries = (fieldId) => latestCommentsById((issue.fields[fieldId] && issue.fields[fieldId].history) || []).map(c => {
          const isEditing = s.editingCommentFieldId === fieldId && s.editingCommentId === c.id;
          const canEdit = !!(s.identityEmail && c.actor && c.actor === s.identityEmail);
          return { isComment: true, isHistory: false, actor: c.actor, initial: (c.actor || '?')[0].toUpperCase(),
            time: this.timeLabelFor(c), text: c.text, sortKey: c.sortKey, wasEdited: c.wasEdited, isRedacted: !!c.redacted,
            isEditing, isNotEditing: !isEditing, showCommentBody: !isEditing && !c.redacted,
            showEditBtn: canEdit && !isEditing && !!c.id && !c.redacted,
            showRedactBtn: !isEditing && !!c.id && !c.redacted,
            onStartEdit: () => this.startEditCommentStreamEntry(fieldId, c.id, c.text),
            onRedact: () => this.redactCommentStreamEntry(issue.id, fieldId, c.id),
            // Media attachments (e16588b6): "likely has it" -- this
            // comment's own author, plus enough issue context for a
            // copyable request message. Scoped to comments only for v1;
            // a media reference in notes/a plain text field falls back
            // to the doc's own documented "no source to suggest" path.
            mediaAuthor: c.actor || '', mediaContext: (issue.values.title || 'an issue') + ' (#' + issue.id.slice(0, 8) + ')', mediaIssueId: issue.id };
        }).sort((a, b) => b.sortKey - a.sortKey);
        const slideOverCommentEntries = buildStreamActivityEntries('comments');
        const streamFieldIds = Object.keys(fieldDefs).filter(id => fieldDefs[id].type === 'commentStream' && id !== 'comments');
        const streamEntriesByField = {};
        streamFieldIds.forEach(id => { streamEntriesByField[id] = buildStreamActivityEntries(id); });
        const activeStreamColId = streamFieldIds.find(id => id === s.activityTab) || null;
        const streamTabs = streamFieldIds.map(id => ({
          colId: id,
          label: (fieldDefs[id].label || id).toUpperCase(),
          count: streamEntriesByField[id].length,
          isActive: s.activityTab === id,
          onSwitch: () => this.setState({ activityTab: id })
        }));
        const slideOverHistoryEntries = this.buildIssueHistoryActivityEntries(issue, fieldDefs);
        const slideOverActiveList = activeStreamColId ? streamEntriesByField[activeStreamColId] : (s.activityTab === 'history' ? slideOverHistoryEntries : slideOverCommentEntries);
        // Heuristic: a text-type field literally labeled "Description" gets
        // its own full-width section immediately below the title, instead
        // of sitting in the regular fields grid -- prose reads better full-
        // width than squeezed into a 220px grid cell. Any other field type
        // named "Description" (unusual) is left in the regular grid as-is.
        const descriptionColId = Object.keys(fieldDefs).find(id => id !== 'title' && fieldDefs[id].type === 'text' && (fieldDefs[id].label || '').trim().toLowerCase() === 'description');
        slideOver = {
          issue, title,
          shortRef: '#' + issue.id.slice(0, 8),
          shortRefLabel: s.slideOverRefCopyLabel || ('#' + issue.id.slice(0, 8)),
          onCopyRef: () => this.copyShortRef(),
          copyLinkLabel: s.slideOverCopyLinkLabel,
          onCopyLink: () => this.copySlideOverLink(),
          onViewJson: () => this.openIssueJsonView(),
          jsonView: {
            open: s.issueJsonViewOpen,
            heading: '#' + issue.id.slice(0, 8) + (issue.values.title ? (' — ' + issue.values.title) : ''),
            sizeLabel: s.issueJsonViewOpen ? humanFileSize(new Blob([this.issueJsonText()]).size) : '',
            pretty: s.issueJsonViewOpen ? this.issueJsonPretty() : null,
            copyLabel: s.issueJsonCopyLabel,
            onCopy: () => this.copyIssueJson(),
            onClose: () => this.closeIssueJsonView(),
            onBackdrop: e => { if (e.target === e.currentTarget) this.closeIssueJsonView(); }
          },
          isSubscribed: !!s.issueSubscriptions[issue.id],
          subscribeLabel: s.issueSubscriptions[issue.id] ? 'Subscribed' : 'Subscribe',
          subscribeColor: s.issueSubscriptions[issue.id] ? 'var(--accent-ink)' : 'var(--text-secondary)',
          onToggleSubscribe: () => this.toggleIssueSubscription(issue.id),
          transform: s.slideOverVisible ? 'translateX(0)' : 'translateX(100%)',
          overlayAlpha: s.slideOverVisible ? '0.28' : '0',
          hasDescription: !!descriptionColId,
          description: descriptionColId ? { label: fieldDefs[descriptionColId].label, cell: this.buildCell(issue, descriptionColId, fieldDefs[descriptionColId]) } : null,
          fields: realColumnOrder(s.columnOrder).concat(Object.keys(fieldDefs).filter(id => id !== 'title' && s.hiddenFieldIds.includes(id)))
            .filter(id => id !== descriptionColId)
            .map(id => ({ colId: id, label: fieldDefs[id].label, width: s.columnWidths[id] || WIDTHS[id] || 160, cell: this.withMarkdownCopy(this.buildCell(issue, id, fieldDefs[id]), id) })),
          activity: slideOverActiveList,
          isCommentsTab: !activeStreamColId && s.activityTab !== 'history',
          isHistoryTab: !activeStreamColId && s.activityTab === 'history',
          isStreamTab: !!activeStreamColId,
          streamTabs,
          streamDraft: activeStreamColId ? (s.commentStreamDrafts[activeStreamColId] || '') : '',
          onStreamDraftChange: e => this.setState(st => ({ commentStreamDrafts: { ...st.commentStreamDrafts, [activeStreamColId]: e.target.value } })),
          onStreamKeyDown: e => { if (activeStreamColId && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); this.addCommentStreamEntry(issue.id, activeStreamColId, this.state.commentStreamDrafts[activeStreamColId]); } },
          onPostStream: () => { if (activeStreamColId) this.addCommentStreamEntry(issue.id, activeStreamColId, this.state.commentStreamDrafts[activeStreamColId]); },
          commentCount: slideOverCommentEntries.length,
          historyCount: slideOverHistoryEntries.length,
          onSwitchToComments: () => this.setState({ activityTab: 'comments' }),
          onSwitchToHistory: () => this.setState({ activityTab: 'history' }),
          noActivity: slideOverActiveList.length === 0,
          onDelete: () => { this.confirmAction('Delete this issue? This can\'t be undone.', () => this.deleteIssue(issue.id), 'Delete'); }
        };
      }
    }

    // Tracker #124 (5c3051e9): badge the Merge History nav item only when
    // something in it is genuinely unresolved (see mergeRecordNeedsAttention)
    // -- never just because a merge happened.
    const issuesByIdForMerge = {};
    s.issues.forEach(iss => { issuesByIdForMerge[iss.id] = iss; });
    const mergeHistoryNeedsAttention = (s.mergeLog || []).some(r => mergeRecordNeedsAttention(r, issuesByIdForMerge));
    const projectPanelSectionDefs = [
      { id: 'notes', label: 'Notes', configured: false, dotColor: 'var(--accent-fill)' },
      { id: 'sync', label: ROOM_MODE_CAPABILITIES ? 'Export' : 'Sync & Export', configured: !ROOM_MODE_CAPABILITIES && !!(s.githubRepo && s.githubRepo.trim()), dotColor: 'var(--accent-fill)' },
      { id: 'merge-history', label: 'Merge history', configured: mergeHistoryNeedsAttention, dotColor: 'var(--c31)' },
      { id: 'media', label: 'Media', configured: false, dotColor: 'var(--accent-fill)' },
      { id: 'aiAccess', label: 'Share with AI', configured: s.aiGrants.some(g => g.projectId === s.projectId && mcpGrantIsLive(g, Date.now())), dotColor: 'var(--accent-fill)' },
      { id: 'danger', label: 'Danger Zone', configured: false, dotColor: 'var(--accent-fill)' }
    ];
    const activeProjectPanelSectionId = s.projectPanelSection || 'notes';
    let note = null;
    if (s.projectNotesOpen) {
      const meta = s.projects.find(m => m.id === s.projectId);
      const rawNotes = s.projectNotes || '';
      const trimmedNotes = rawNotes.trim();
      const noteCommentEntries = latestCommentsById(s.projectComments).map(c => {
        const isEditing = s.editingProjectCommentId === c.id;
        const canEdit = !!(s.identityEmail && c.actor && c.actor === s.identityEmail);
        return { isComment: true, isHistory: false,
          id: c.id, initial: (c.actor || '?')[0].toUpperCase(), author: c.actor, actor: c.actor, time: this.timeLabelFor(c), rawText: c.text, sortKey: c.sortKey || 0,
          wasEdited: c.wasEdited, isRedacted: !!c.redacted,
          isEditing, showCommentBody: !isEditing && !c.redacted,
          showEditBtn: canEdit && !isEditing && !!c.id && !c.redacted,
          showRedactBtn: !isEditing && !!c.id && !c.redacted,
          onStartEdit: () => this.startEditProjectComment(c.id, c.text),
          onRedact: () => this.redactProjectComment(c.id),
          mediaAuthor: c.actor || '', mediaContext: (meta && meta.name ? meta.name : 'this project') + ' · project notes', mediaIssueId: '_project' };
      }).sort((a, b) => b.sortKey - a.sortKey);
      const noteHistoryEntries = s.projectHistory.filter(h => h.origin !== 'legacy-backfill').map(h => ({
        isComment: false, isHistory: true,
        actor: h.actor, time: this.timeLabelFor(h), text: h.text, sortKey: h.sortKey || 0, isRedacted: !!h.redacted,
        showHistoryText: !h.redacted,
        showRedactBtn: !!h.id && !h.redacted,
        onRedact: () => this.redactProjectHistoryEntry(h.id)
      })).sort((a, b) => b.sortKey - a.sortKey);
      const noteActiveList = s.activityTab === 'history' ? noteHistoryEntries : noteCommentEntries;
      note = {
        sections: projectPanelSectionDefs.map(d => ({
          id: d.id, label: d.label, configured: d.configured, dotColor: d.dotColor,
          weight: d.id === activeProjectPanelSectionId ? '600' : '450',
          color: d.id === 'danger' ? 'var(--c17)' : (d.id === activeProjectPanelSectionId ? 'var(--text-primary)' : 'var(--n23)'),
          bg: d.id === activeProjectPanelSectionId ? 'var(--surface-selected)' : 'transparent',
          // openShareWithAiDialog() seeds aiShareClientId/scopes/duration
          // fresh -- without this, aiShareClientId stayed '' forever
          // (its initial-state value) unless a user happened to manually
          // re-touch the client dropdown, even though a lone client's
          // <select> already visually showed it as chosen. createAiGrant()
          // then silently no-ops on an empty aiShareClientId, which is
          // exactly "clicking Share does nothing" -- reported live.
          onPick: () => { if (d.id === 'aiAccess') this.openShareWithAiDialog(); this.setState({ projectPanelSection: d.id }); }
        })),
        isNotes: activeProjectPanelSectionId === 'notes',
        isSync: activeProjectPanelSectionId === 'sync',
        showGithubSyncSection: activeProjectPanelSectionId === 'sync' && !ROOM_MODE_CAPABILITIES,
        isMergeHistory: activeProjectPanelSectionId === 'merge-history',
        isMedia: activeProjectPanelSectionId === 'media',
        mediaIsTauri: this.isTauriConnectorRuntime(),
        mediaStats: activeProjectPanelSectionId === 'media' && this.isTauriConnectorRuntime() ? this.mediaProjectStats() : { fileCount: 0, totalSizeLabel: '0 B', missingCount: 0 },
        onExportAllMedia: () => this.exportAllMediaZip(),
        onImportMediaZipClick: () => this.onImportMediaZipClick(),
        onImportMediaZipChange: e => this.onImportMediaZipChange(e),
        isAiAccess: activeProjectPanelSectionId === 'aiAccess',
        shareWithAiPanel: activeProjectPanelSectionId === 'aiAccess' ? this.buildShareWithAiPanel() : null,
        isDanger: activeProjectPanelSectionId === 'danger',
        mergeHistory: this.buildMergeHistoryViewModel(issuesByIdForMerge),
        projectName: meta ? meta.name : 'Untitled',
        shortRefLabel: s.projectRefCopyLabel || (s.projectId ? ('#' + s.projectId.slice(0, 8)) : ''),
        onCopyRef: () => this.copyProjectRef(),
        copyLinkLabel: s.projectLinkCopyLabel,
        onCopyLink: () => this.copyProjectLink(),
        transform: s.projectNotesVisible ? 'translateX(0)' : 'translateX(100%)',
        overlayAlpha: s.projectNotesVisible ? '0.28' : '0',
        isEditing: s.projectNoteEditing,
        isReading: !s.projectNoteEditing,
        draft: s.projectNoteDraft,
        onDraftChange: e => this.setState({ projectNoteDraft: e.target.value }),
        onDraftPaste: e => this.handleComposerPaste(e, v => this.setState({ projectNoteDraft: v }), f => this.attachFilesToNotes(f)),
        onDraftDragOver: e => this.onComposerDragOver(e),
        onDraftDrop: e => this.onComposerDrop(e, f => this.attachFilesToNotes(f)),
        onAttachClick: () => { const el = document.querySelector('[data-testid="notes-attach-input"]'); if (el) el.click(); },
        onAttachInputChange: e => { this.attachFilesToNotes(e.target.files); e.target.value = ''; },
        onDraftKeyDown: e => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); this.saveNoteEdit(); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.cancelNoteEdit(); }
        },
        onStartEdit: e => { if (e && e.target.closest && e.target.closest('a')) return; this.startNoteEdit(); },
        onCancelEdit: () => this.cancelNoteEdit(),
        onSaveEdit: () => this.saveNoteEdit(),
        isEmpty: !trimmedNotes,
        hasNotes: !!trimmedNotes,
        rawNotes,
        commentDraft: s.projectCommentDraft,
        onCommentChange: e => this.setState({ projectCommentDraft: e.target.value }),
        onCommentPaste: e => this.handleMarkdownLinkPaste(e, v => this.setState({ projectCommentDraft: v })),
        onCommentKeyDown: e => { if (e.key === 'Enter') { e.preventDefault(); this.postProjectComment(); } },
        onPostComment: () => this.postProjectComment(),
        editCommentDraft: s.editProjectCommentDraft,
        onEditCommentDraftChange: e => this.setState({ editProjectCommentDraft: e.target.value }),
        onEditCommentPaste: e => this.handleMarkdownLinkPaste(e, v => this.setState({ editProjectCommentDraft: v })),
        onEditCommentKeyDown: e => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); this.saveEditProjectComment(); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.cancelEditProjectComment(); }
        },
        saveEditComment: this.saveEditProjectComment,
        cancelEditComment: this.cancelEditProjectComment,
        onDeleteProject: () => this.openDeleteProjectConfirm(),
        // Tracker 5adde8ac: in a room, deleting removes the project for
        // everyone, and only moderators can (same gate as creating one).
        canDeleteProject: !ROOM_MODE_CAPABILITIES || !!s.isRoomModerator,
        cannotDeleteProject: !!ROOM_MODE_CAPABILITIES && !s.isRoomModerator,
        deleteProjectBlurb: ROOM_MODE_CAPABILITIES
          ? 'Removes this project for everyone in this room. Its history stays in the room, but no one will see the project.'
          : "Permanently removes this project and everything in it from this browser. This can't be undone.",
        rename: {
          isReading: !s.trackerNameEditing,
          isRenaming: s.trackerNameEditing,
          onKeyDown: e => { if (e.key === 'Enter') this.commitTrackerNameEdit(); else if (e.key === 'Escape') { e.stopPropagation(); this.cancelTrackerNameEdit(); } },
          onStart: () => this.startEditTrackerName(),
          onCancel: () => this.cancelTrackerNameEdit(),
          onCommit: () => this.commitTrackerNameEdit(),
        },
        code: {
          isReading: !s.projectCodeEditing,
          isEditing: s.projectCodeEditing,
          hasCode: !!s.projectCode,
          value: s.projectCode || '',
          editLabel: s.projectCode ? 'Edit…' : 'Set…',
          draft: s.projectCodeDraft,
          hasError: !!s.projectCodeError,
          errorText: s.projectCodeError || '',
          onDraftChange: e => this.onProjectCodeDraftChange(e),
          onKeyDown: e => { if (e.key === 'Enter') this.commitProjectCodeEdit(); else if (e.key === 'Escape') { e.stopPropagation(); this.cancelEditProjectCode(); } },
          onStart: () => this.startEditProjectCode(),
          onCancel: () => this.cancelEditProjectCode(),
          onCommit: () => this.commitProjectCodeEdit(),
        },
        activity: noteActiveList,
        isCommentsTab: s.activityTab !== 'history',
        isHistoryTab: s.activityTab === 'history',
        commentCount: noteCommentEntries.length,
        historyCount: noteHistoryEntries.length,
        onSwitchToComments: () => this.setState({ activityTab: 'comments' }),
        onSwitchToHistory: () => this.setState({ activityTab: 'history' }),
        noActivity: noteActiveList.length === 0
      };
    }

    let fieldEditor = null;
    if (s.fieldEditorColId) {
      const colId = s.fieldEditorColId;
      const def = fieldDefs[colId];
      if (def) {
        fieldEditor = {
          label: s.fieldEditorLabelDraft !== null ? s.fieldEditorLabelDraft : (def.label || ''),
          onLabelChange: e => this.setState({ fieldEditorLabelDraft: e.target.value }),
          onLabelBlur: () => this.commitFieldLabelDraft(colId),
          onLabelKeyDown: e => { if (e.key === 'Enter') e.target.blur(); },
          linkedSourceId: def.linkedSourceId || '',
          onLinkedSourceChange: e => this.setFieldLinkedSource(colId, e.target.value),
          sourceOptions: this.bindableSources(colId),
          ruleSummary: this.ruleSummary(def),
          ruleLinkLabel: def.linkedSourceId ? 'Edit rules…' : 'Set up…',
          isBindable: def.type === 'select' || def.type === 'multiselect' || def.type === 'text' || def.type === 'issue' || def.type === 'date',
          onOpenRules: () => this.openRuleBuilder(colId),
          hasOptions: def.type === 'select' || def.type === 'multiselect',
          bindHint: def.type === 'multiselect' ? 'Return an array of option ids or labels.' : def.type === 'text' ? 'Return a string.' : def.type === 'issue' ? 'Copies another field\'s real link, not just its text.' : def.type === 'date' ? 'Return a date — an ISO string, epoch number, or anything else "Mar 5 2026" is parsed automatically.' : '',
          isDateType: def.type === 'date',
          dateFormat: def.dateFormat || 'absolute',
          isDateFormatAbsolute: (def.dateFormat || 'absolute') === 'absolute',
          isDateFormatRelative: def.dateFormat === 'relative',
          onDateFormatChange: e => this.setFieldDateFormat(colId, e.target.value),
          colorGrade: !!def.colorGrade,
          colorGradeToggleTrackBg: def.colorGrade ? 'var(--accent-fill)' : 'var(--n28)',
          colorGradeToggleThumbTransform: def.colorGrade ? 'translateX(13px)' : 'translateX(1px)',
          onToggleColorGrade: () => this.setFieldColorGrade(colId, !def.colorGrade),
          newOptLabel: s.fieldEditorNewOptLabel,
          onNewOptLabelChange: e => this.setState({ fieldEditorNewOptLabel: e.target.value }),
          onAddOpt: () => this.addFieldEditorOption(colId),
          options: (def.options || []).map((o, idx) => ({
            index: idx,
            label: Object.prototype.hasOwnProperty.call(s.fieldEditorOptionLabelDrafts, idx) ? s.fieldEditorOptionLabelDrafts[idx] : o.label,
            dotColor: col(o.color).dot,
            onLabelChange: e => { const v = e.target.value; this.setState(prev => ({ fieldEditorOptionLabelDrafts: { ...prev.fieldEditorOptionLabelDrafts, [idx]: v } })); },
            onLabelBlur: () => this.commitOptionLabelDraft(colId, idx),
            onLabelKeyDown: e => { if (e.key === 'Enter') e.target.blur(); },
            onMoveUp: () => this.moveOption(colId, idx, -1),
            onMoveDown: () => this.moveOption(colId, idx, 1),
            upOpacity: idx === 0 ? 0.3 : 1,
            downOpacity: idx === (def.options.length - 1) ? 0.3 : 1,
            onRemove: () => this.removeOption(colId, idx),
            onToggleColorPicker: () => this.toggleColorPicker(idx),
            colorPickerOpen: s.colorPickerOptIndex === idx,
            palette: PALETTE_ORDER.map(name => ({ dot: col(name).dot, border: o.color === name ? '2px solid var(--n10)' : '1px solid var(--border-strong)', onPick: () => this.pickOptionColor(colId, idx, name) }))
          })),
          hasDefaultValue: def.type === 'select' || def.type === 'text',
          defaultValueIsSelect: def.type === 'select',
          defaultValueIsText: def.type === 'text',
          defaultValue: def.defaultValue || '',
          defaultValueOptions: (def.options || []).map(o => ({ id: o.id, label: o.label })),
          onDefaultValueSelectChange: e => this.setFieldDefaultValue(colId, e.target.value),
          onDefaultValueTextChange: e => this.setFieldDefaultValue(colId, e.target.value)
        };
      }
    }

    const activeIdentity = s.identities.find(i => i.id === s.activeIdentityId) || null;
    const projectCount = idy => s.projects.filter(p => p.identityId === idy).length;
    const countLabel = n => n + ' project' + (n === 1 ? '' : 's');
    const settingsSectionDefs = [
      { id: 'identity', label: 'Identity', title: 'Identity', blurb: 'Who your changes are attributed to.', configured: !!(activeIdentity && activeIdentity.email && activeIdentity.email.trim()) },
      // connectedSources now only ever holds what the user actually
      // added (no more fixed-3 auto-seed) -- existing at all is enough
      // signal for the nav dot, no need to separately check "and is it
      // actually configured."
      { id: 'connectedDataSources', label: 'Context connectors', title: 'Context connectors', blurb: 'Other systems wigwag can reference and pull state from -- GitHub, Jira, Salesforce, or your own custom connector.', configured: (s.connectedSources || []).length > 0 },
      { id: 'remoteDataStores', label: 'Project sync', title: 'Project sync', blurb: 'Where your project data is persisted outside this device -- GitHub today, more stores later.', configured: !!(activeIdentity && activeIdentity.githubToken && activeIdentity.githubToken.trim()) },
      { id: 'notifications', label: 'Notifications', title: 'Notifications', blurb: 'Get notified when someone @mentions you in a comment.', configured: !!s.mentionNotificationsEnabled },
      // wigwag-mcp-spec.md: deliberately placed here despite this modal's
      // own "applies to this identity only" framing -- AI Clients are
      // genuinely neither identity- nor project-scoped (one client can
      // reach projects across every identity on this device, per a
      // grant naming a client+project pair with no identity dimension at
      // all), and there's no third, truly app-wide settings surface to
      // put them in instead. The section's own blurb says so explicitly
      // rather than silently reproducing the exact "control lives
      // somewhere its framing doesn't admit" confusion Tom already
      // flagged once this session for the old per-project toggle.
      { id: 'aiClients', label: 'AI Clients', title: 'AI Clients', blurb: 'Shared across every identity on this device -- not scoped to this one. Lets an AI assistant (e.g. Claude desktop) read and act on whichever projects you share with it, once you grant access per project.', configured: s.aiClients.some(c => !c.revoked) }
    ];
    const activeSettingsSectionId = s.settingsSection || 'identity';
    const currentSettingsSectionDef = settingsSectionDefs.find(d => d.id === activeSettingsSectionId) || settingsSectionDefs[0];
    const ident = {
      lozengeText: activeIdentity ? activeIdentity.label : '',
      email: activeIdentity ? (activeIdentity.email || 'not set') : '',
      projectCountLabel: activeIdentity ? countLabel(projectCount(activeIdentity.id)) : '',
      dot: activeIdentity ? col(this.identityColor(activeIdentity.id)).dot : col('gray').dot,
      fg: activeIdentity ? col(this.identityColor(activeIdentity.id)).fg : col('gray').fg
    };
    // Unified switcher (desktop): one breadcrumb + two-column picker
    // replacing the old separate identity-pill / tracker-switcher
    // dropdowns. Left column ("scopes") previews on click without
    // committing anything -- switcherScopeId is purely a render-time
    // preview, never touches activeIdentityId/projectId until a PROJECT
    // row is actually clicked (selectSwitcherProject).
    const switcherActiveProject = s.projects.find(p => p.id === s.projectId) || null;
    const switcherHasShared = s.projects.some(p => !p.identityId);
    const switcherDefaultScopeId = switcherActiveProject
      ? (switcherActiveProject.identityId || 'shared')
      : (s.activeIdentityId || 'shared');
    const switcherScopeId = s.switcherScopeId || switcherDefaultScopeId;
    const switcherProjectsInScope = (scopeId) => {
      const list = scopeId === 'shared' ? s.projects.filter(p => !p.identityId) : s.projects.filter(p => p.identityId === scopeId);
      return list.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    };
    const switcherScopeRows = []
      .concat(switcherHasShared ? [{
        id: 'shared', isSelected: switcherScopeId === 'shared',
        dashed: true, notDashed: false, initial: '', tileBg: 'transparent',
        label: 'Shared with you',
        sub: countLabel(s.projects.filter(p => !p.identityId).length),
        subFontFamily: 'inherit',
        borderColor: switcherScopeId === 'shared' ? 'var(--accent-fill)' : 'transparent',
        bg: switcherScopeId === 'shared' ? 'var(--surface)' : 'transparent',
        weight: switcherScopeId === 'shared' ? '600' : '450',
        onSelect: () => this.setState({ switcherScopeId: 'shared' })
      }] : [])
      .concat([...s.identities].sort((a, b) => (a.label || '').toLowerCase().localeCompare((b.label || '').toLowerCase())).map(idy => ({
        id: idy.id, isSelected: switcherScopeId === idy.id,
        dashed: false, notDashed: true, initial: (idy.label || '?')[0].toUpperCase(), tileBg: col(this.identityColor(idy.id)).dot,
        label: idy.label, sub: idy.email || 'no email set', subFontFamily: 'ui-monospace,monospace',
        borderColor: switcherScopeId === idy.id ? 'var(--accent-fill)' : 'transparent',
        bg: switcherScopeId === idy.id ? 'var(--surface)' : 'transparent',
        weight: switcherScopeId === idy.id ? '600' : '450',
        onSelect: () => this.setState({ switcherScopeId: idy.id }),
        cogColor: switcherScopeId === idy.id ? 'var(--text-tertiary)' : 'var(--n30)',
        cogBg: switcherScopeId === idy.id ? 'var(--surface-hover)' : 'transparent',
        onOpenSettings: e => {
          if (e) e.stopPropagation();
          const openSettings = () => this.setState({ settingsOpen: true, settingsSection: 'identity', switcherOpen: false });
          if (idy.id !== this.state.activeIdentityId) this.switchIdentity(idy.id, undefined, openSettings);
          else openSettings();
        }
      })));
    // Room Scoped Widget Mode has exactly one identity and no "Shared
    // with you"/switching concept to expose (see docs/FORMAT.md) -- the
    // switcher's own "scope" grouping label should read "room" here
    // rather than naming the (real, per-viewer) resolved identity, even
    // though the identity/scope LIST column itself is already hidden
    // separately (showIdentityChrome) -- this is the right column
    // ("+ New project in X", "PROJECTS IN X"), deliberately left visible
    // for live project switching, which still names the identity unless
    // corrected here too. Live-reported (Tom): "New project in toml".
    const switcherScopeName = (ROOM_MODE_CAPABILITIES && !ROOM_MODE_CAPABILITIES.multiIdentity)
      ? 'room'
      : (switcherScopeId === 'shared' ? 'Shared with you' : ((s.identities.find(i => i.id === switcherScopeId) || {}).label || ''));
    const switcherScopeLabel = switcherScopeId === 'shared' ? 'SHARED WITH YOU' : ('PROJECTS IN ' + switcherScopeName.toUpperCase());
    // Folder tree by '/'-delimited name prefix (tracker 63f55b85, design
    // handoff folders.zip) -- buildProjectTree/flattenProjectTree
    // (wigwag-core.js) do the pure grouping/flattening; everything below
    // is view-model only (colors, handlers, pixel offsets), same
    // core-vs-app split as the rest of this file. A single unified row
    // shape covers both the design's "display-only folder header" and
    // "clickable folder header" row types (they differ only in a few
    // style values, not structure) -- `clickable` gates those
    // differences plus the highlight pill/checkmark/handlers, so there's
    // one template block to keep in sync instead of two near-duplicates.
    const switcherProjectsInView = switcherProjectsInScope(switcherScopeId);
    const switcherProjectRows = flattenProjectTree(buildProjectTree(switcherProjectsInView)).map(row => {
      const clickable = !!row.proj;
      const isLeaf = row.type === 'leaf';
      const isActive = clickable && row.proj.id === s.projectId;
      return {
        id: row.proj ? row.proj.id : '',
        name: row.label,
        depth: row.depth,
        isHeaderType: !isLeaf,
        // A header row's folder icon is itself a flex child, so its own
        // gap value already provides most of icon-to-label spacing; a
        // leaf row has no icon, so needs the larger gap directly between
        // label and checkmark to match the original design's spacing.
        gap: isLeaf ? '10px' : '6px',
        clickable, cursor: clickable ? 'pointer' : 'default',
        fontSize: (isLeaf || clickable) ? '13px' : '10.5px',
        color: (isLeaf || clickable) ? 'var(--n23)' : 'var(--text-tertiary)',
        iconOpacity: clickable ? 0.55 : 0.7,
        rowHeight: (isLeaf || clickable) ? 28 : 24,
        isActive, bg: isActive ? 'var(--c25)' : 'transparent',
        // indentPx/highlightLeft/trunkLeft/trunkHeight/guideRows pixel
        // formulas, and the elbow-tree-line design overall, are ported
        // from the handoff's own reference prototype verbatim.
        indentPx: 14 + row.depth * 22,
        highlightLeft: row.depth === 0 ? 8 : (20 + (row.depth - 1) * 22) + 10,
        trunkLeft: 20 + (row.depth - 1) * 22,
        trunkHeight: row.isLastInGroup ? '50%' : '100%',
        hasTrunk: row.depth > 0,
        guideRows: row.guides.slice(0, -1).map((on, gi) => ({ on, left: 20 + gi * 22 })),
        onSelect: clickable ? () => this.selectSwitcherProject(row.proj) : null,
        // "Open in new window" (right-click) only makes sense as a real OS
        // window, i.e. only inside the Tauri app -- left as the browser's
        // own native context menu everywhere else (no preventDefault, no
        // popover) rather than showing an item that can't do anything.
        onContextMenu: clickable ? (e) => {
          if (!this.isTauriWindowedRuntime()) return;
          e.preventDefault();
          this.setState({ switcherRowContextMenu: { projectId: row.proj.id, name: row.proj.name, x: e.clientX, y: e.clientY } });
        } : null
      };
    });
    const switcherBreadcrumbIdentityLabel = switcherActiveProject
      ? (switcherActiveProject.identityId ? ((s.identities.find(i => i.id === switcherActiveProject.identityId) || {}).label || '') : 'Shared with you')
      : '';
    const switcherBreadcrumbIdentityColor = (switcherActiveProject && switcherActiveProject.identityId)
      ? col(this.identityColor(switcherActiveProject.identityId)).dot
      : 'var(--n24)';
    const switcher = {
      open: s.switcherOpen,
      // Room Scoped Widget Mode has exactly one, auto-bootstrapped
      // identity (see docs/FORMAT.md) -- ROOM_MODE_CAPABILITIES is null in
      // Local Mode (always show), and { multiIdentity: false, ... } once a
      // real host's wigwag:hello-ack confirms Room Mode. Replaces the old
      // externally-injected CSS hack (wigwag-matrix-host.html's former
      // hideIdentityChrome) with a real, single render path.
      showIdentityChrome: !ROOM_MODE_CAPABILITIES || !!ROOM_MODE_CAPABILITIES.multiIdentity,
      menuGridTemplateColumns: (ROOM_MODE_CAPABILITIES && !ROOM_MODE_CAPABILITIES.multiIdentity) ? '1fr' : '238px 1fr',
      pillBg: s.switcherOpen ? 'color-mix(in oklch, var(--surface) 80%, transparent)' : 'transparent',
      pillBorderColor: s.switcherOpen ? 'var(--border)' : 'transparent',
      onToggle: () => this.setState(st => ({ switcherOpen: !st.switcherOpen, switcherScopeId: null })),
      breadcrumbIdentityLabel: switcherBreadcrumbIdentityLabel,
      scopeHeading: 'WHERE',
      scopes: switcherScopeRows,
      addIdentityOpen: s.addIdentityOpen,
      notAddIdentityOpen: !s.addIdentityOpen,
      onToggleAddIdentity: () => this.setState(st => ({ addIdentityOpen: !st.addIdentityOpen, newIdentityLabelDraft: '', newIdentityEmailDraft: '' })),
      onCancelAddIdentity: () => this.setState({ addIdentityOpen: false, newIdentityLabelDraft: '', newIdentityEmailDraft: '' }),
      newLabelDraft: s.newIdentityLabelDraft,
      newEmailDraft: s.newIdentityEmailDraft,
      onNewLabelChange: e => this.setState({ newIdentityLabelDraft: e.target.value }),
      onNewEmailChange: e => this.setState({ newIdentityEmailDraft: e.target.value }),
      onNewIdentityKeyDown: e => {
        if (e.key === 'Enter') this.createIdentity(this.state.newIdentityLabelDraft, this.state.newIdentityEmailDraft);
        else if (e.key === 'Escape') { e.stopPropagation(); this.setState({ addIdentityOpen: false, newIdentityLabelDraft: '', newIdentityEmailDraft: '' }); }
      },
      onCreateIdentity: () => this.createIdentity(s.newIdentityLabelDraft, s.newIdentityEmailDraft),
      scopeLabel: switcherScopeLabel,
      scopeName: switcherScopeName,
      projects: switcherProjectRows,
      // Real project count, not row count -- a folder tree has MORE rows
      // than projects once display-only headers exist, so row-length
      // would wrongly read as "has projects" even with zero of them.
      noProjects: switcherProjectsInView.length === 0,
      // Tracker #169/4f07e72b follow-up: in Room Mode, "New project in..."
      // is subject to the exact same real, live moderator check as the
      // no-projects screen and the layout-proposal icon -- hidden for a
      // non-moderator rather than shown and left to bounce server-side.
      // Local Mode (ROOM_MODE_CAPABILITIES null) is completely unaffected.
      canCreateProject: switcherScopeId !== 'shared' && (!ROOM_MODE_CAPABILITIES || s.isRoomModerator),
      onCreateProject: () => {
        const targetIdentity = s.identities.find(i => i.id === switcherScopeId);
        if (targetIdentity && switcherScopeId !== s.activeIdentityId) {
          this._signingKey = null;
          this.setState({
            activeIdentityId: switcherScopeId,
            identityEmail: targetIdentity.email || '',
            githubToken: targetIdentity.githubToken || '',
            ...identityProxyFieldsFrom(targetIdentity),
            identityPublicKeyJwk: targetIdentity.signingPublicKeyJwk || null,
            identityPrivateKeyJwk: targetIdentity.signingPrivateKeyJwk || null,
            commentReads: this.commentReadsFor(switcherScopeId),
            issueSubscriptions: this.issueSubscriptionsFor(switcherScopeId)
          });
        }
        this.createBlankProject(this.nextUntitledProjectName(switcherScopeId), switcherScopeId);
        this.setState({ switcherOpen: false });
      }
    };
    // Right-click "Open in new window" on a switcher project row --
    // first context-menu UI in this codebase, so deliberately minimal
    // (one item, no submenu machinery) rather than building out a
    // generic framework nothing else needs yet.
    const switcherRowContextMenu = s.switcherRowContextMenu ? {
      open: true, x: s.switcherRowContextMenu.x, y: s.switcherRowContextMenu.y,
      onOpenInNewWindow: () => {
        this.openProjectInNewWindow(s.switcherRowContextMenu.projectId, s.switcherRowContextMenu.name);
        this.setState({ switcherRowContextMenu: null });
      }
    } : { open: false, x: 0, y: 0, onOpenInNewWindow: () => {} };
    // Media attachments' missing-file popover (e16588b6) -- same
    // anchor/style shape as every other field popover (computeAnchor's
    // left/top/upwardOffsetPx), just not tied to activeCell since a
    // media pill can live in a comment, project notes, or a text field.
    const missingMediaPopover = s.missingMediaPopover ? {
      open: true,
      style: 'position:fixed; left:' + s.missingMediaPopover.anchorLeft + 'px; ' +
        (s.missingMediaPopover.openUpward ? ('bottom:' + s.missingMediaPopover.anchorBottomPx + 'px;') : ('top:' + s.missingMediaPopover.anchorTopPx + 'px;')),
      filename: s.missingMediaPopover.filename,
      hashLabel: 'sha256:' + s.missingMediaPopover.hash.slice(0, 16) + '…',
      hasAuthor: !!s.missingMediaPopover.author,
      author: s.missingMediaPopover.author,
      authorInitial: (s.missingMediaPopover.author || '?')[0].toUpperCase(),
      requestMessage: (s.missingMediaPopover.author ? ('Could you send me ' + s.missingMediaPopover.filename + '?') : ('Could anyone send me ' + s.missingMediaPopover.filename + '?')) +
        '\nI don\'t have it locally — hash sha256:' + s.missingMediaPopover.hash + '.' +
        (s.missingMediaPopover.context ? ('\nFrom Wigwag · ' + s.missingMediaPopover.context) : ''),
      copyLabel: s.missingMediaRequestCopied ? 'Copied!' : 'Copy request message',
      onCopy: () => this.copyMissingMediaRequestMessage()
    } : { open: false };
    const emailGate = {
      open: s.emailGateOpen,
      draft: s.emailGateDraft,
      onDraftChange: e => this.onEmailGateDraftChange(e),
      onCancel: () => this.cancelEmailGate(),
      onSubmit: () => this.submitEmailGate(),
      onKeyDown: e => {
        if (e.key === 'Enter') this.submitEmailGate();
        else if (e.key === 'Escape') { e.stopPropagation(); this.cancelEmailGate(); }
      }
    };
    const attributionGateProject = s.projects.find(p => p.id === s.projectId);
    const attributionGateLastIdentity = (attributionGateProject && s.attributionGateMode === 'mismatch')
      ? s.identities.find(i => i.id === attributionGateProject.identityId) : null;
    const attributionGateLastLabel = attributionGateLastIdentity ? attributionGateLastIdentity.label : '';
    const attributionGate = {
      open: s.attributionGateOpen,
      title: s.attributionGateMode === 'mismatch'
        ? ('Your last changes here were as ' + attributionGateLastLabel + '. Still ' + attributionGateLastLabel + '?')
        : 'Who’s making this change?',
      body: s.attributionGateMode === 'mismatch' ? '' : ((attributionGateProject ? attributionGateProject.name : 'This project') + ' was shared with you, so your name isn’t on it yet. Pick who you are here — it’ll be remembered.'),
      options: s.identities.map(idy => ({
        id: idy.id,
        label: idy.label,
        email: idy.email || 'no email set',
        initial: (idy.label || '?')[0].toUpperCase(),
        isSelected: idy.id === s.attributionGateSelectedId,
        tileBg: idy.id === s.attributionGateSelectedId ? col(this.identityColor(idy.id)).dot : 'var(--n15)',
        tileFg: idy.id === s.attributionGateSelectedId ? 'var(--ink-on-accent)' : 'var(--n13)',
        borderStyle: idy.id === s.attributionGateSelectedId ? '1.5px solid var(--accent-fill)' : '1px solid var(--border)',
        bgStyle: idy.id === s.attributionGateSelectedId ? 'var(--c25)' : 'transparent',
        onSelect: () => this.selectAttributionGateIdentity(idy.id)
      })),
      addOpen: s.attributionGateAddOpen,
      notAddOpen: !s.attributionGateAddOpen,
      onToggleAdd: () => this.openAttributionGateAdd(),
      onCancelAdd: () => this.setState({ attributionGateAddOpen: false, newIdentityLabelDraft: '', newIdentityEmailDraft: '' }),
      newLabelDraft: s.newIdentityLabelDraft,
      newEmailDraft: s.newIdentityEmailDraft,
      onNewLabelChange: e => this.setState({ newIdentityLabelDraft: e.target.value }),
      onNewEmailChange: e => this.setState({ newIdentityEmailDraft: e.target.value }),
      onCreateIdentity: () => this.createIdentityForAttributionGate(s.newIdentityLabelDraft, s.newIdentityEmailDraft),
      onCancel: () => this.cancelAttributionGate(),
      onSave: () => this.confirmAttributionGate()
    };

    // Mobile header + sheets + row list (design_handoff_mobile_header).
    // Desktop only loads the ACTIVE project's issues into state -- the
    // project sheet needs a count for every project in the identity, so
    // it reads each one's doc directly from localStorage, same
    // lightweight synchronous pattern switchProject() already uses for
    // the doc it's switching TO, just applied to every project in the
    // list instead of one.
    const mobileIssueCountFor = pid => {
      if (pid === s.projectId) return s.issues.filter(iss => !iss.deleted).length;
      const summary = this._projectSummaries[pid];
      return summary ? summary.issueCount : 0;
    };
    const mobileRepoFor = pid => {
      if (pid === s.projectId) return s.githubRepo || '';
      const summary = this._projectSummaries[pid];
      return summary ? summary.githubRepo : '';
    };
    // One-line rule description for a bound field's S5 second line --
    // the real condition for a single-row rule (same ruleRowCondition()
    // the rule builder itself uses to compile a row), a plain count/
    // "custom expression" fallback otherwise, same as ruleSummary().
    const mobileBoundSummary = def => {
      if (!def.linkedSourceId) return '';
      const rows = this.ruleDefRows(def);
      if (rows && rows.length === 1) return 'bound · ' + ruleRowCondition(rows[0]);
      return 'bound · ' + this.ruleSummary(def).toLowerCase();
    };
    const mobileMeta = s.projects.find(m => m.id === s.projectId) || null;
    const mobileMq = () => this.setState({ mobileActiveSheet: null });
    const mobileRowsSource = issues.map(issue => {
      const pillFields = [];
      const textFields = [];
      for (const colId of s.columnOrder) {
        const def = fieldDefs[colId];
        if (!def) continue;
        const v = issue.values[colId];
        if (def.type === 'select' && v) {
          const opt = (def.options || []).find(o => o.id === v);
          if (opt) pillFields.push({ id: colId + ':' + opt.id, label: opt.label, bg: col(opt.color).bg, fg: col(opt.color).fg, group: colId });
        } else if (def.type === 'multiselect' && Array.isArray(v) && v.length) {
          for (const optId of v) {
            const opt = (def.options || []).find(o => o.id === optId);
            if (opt) pillFields.push({ id: colId + ':' + optId, label: opt.label, bg: col(opt.color).bg, fg: col(opt.color).fg, group: colId });
          }
        } else if (def.type === 'text' && v && String(v).trim()) {
          textFields.push({ id: colId, label: def.label, value: String(v) });
        }
      }
      const linkedColId = Object.keys(fieldDefs).find(colId => {
        const r = issue.fieldRefs && issue.fieldRefs[colId];
        if (!r || r.system === 'wigwag') return false;
        const resolved = resolveRefSystem(r.href, { connectedSources: this.connectedSourcesForDispatch() });
        return resolved && resolved.kind === 'github';
      });
      const ref = linkedColId ? issue.fieldRefs[linkedColId] : null;
      const githubMatchedId = ref ? this.parseGithubUrl(ref.href) : null;
      const createdAt = issueCreatedAt(issue) || null;
      return {
        id: issue.id,
        title: issue.values.title || '(untitled)',
        shortId: issue.id.slice(0, 8),
        age: relativeAge(createdAt),
        pillFields, hasPillFields: pillFields.length > 0,
        textFields, hasTextFields: textFields.length > 0,
        hasGithubRef: !!githubMatchedId,
        githubRefLabel: githubMatchedId ? (githubMatchedId.owner + '/' + githubMatchedId.repo + '#' + githubMatchedId.num) : '',
        commentCount: latestCommentsById((issue.fields.comments && issue.fields.comments.history) || []).length,
        hasComments: latestCommentsById((issue.fields.comments && issue.fields.comments.history) || []).length > 0,
        onOpen: () => { this.openSlideOver(issue.id); this.setState({ mobileActiveSheet: 'row' }); },
        onOpenComments: (e) => { if (e) e.stopPropagation(); this.openSlideOver(issue.id); this.setState({ mobileActiveSheet: 'row', activityTab: 'comments' }); }
      };
    });
    const mobileJumpQueryStripped = s.filterQuery.trim().replace(/^#/, '');
    const mobileJumpResults = jumpMode ? jumpMatches.map(iss => ({
      id: iss.id,
      shortId: iss.id.slice(0, 8),
      title: iss.values.title || '(untitled)',
      onClick: () => { this.openJumpResult(iss.id); this.setState({ mobileActiveSheet: 'row', mobileFilterOpen: false, filterQuery: '', jumpDismissed: false }); }
    })) : [];
    let mobileRowDetail = null;
    if (s.mobileActiveSheet === 'row' && s.slideOverIssueId) {
      const issue = this.findIssue(s.slideOverIssueId);
      if (issue) {
        const mobileDescriptionColId = Object.keys(fieldDefs).find(id => id !== 'title' && fieldDefs[id].type === 'text' && (fieldDefs[id].label || '').trim().toLowerCase() === 'description');
        const mobileCommentEntries = latestCommentsById((issue.fields.comments && issue.fields.comments.history) || []).map(c => ({
          actor: c.actor || 'Someone', initial: (c.actor || '?')[0].toUpperCase(), time: this.timeLabelFor(c), text: c.text, isRedacted: !!c.redacted, sortKey: c.sortKey || 0,
          mediaAuthor: c.actor || '', mediaContext: (issue.values.title || 'an issue') + ' (#' + issue.id.slice(0, 8) + ')', mediaIssueId: issue.id
        })).sort((a, b) => b.sortKey - a.sortKey);
        const mobileHistoryEntries = this.buildIssueHistoryActivityEntries(issue, fieldDefs);
        const mobileActiveActivity = s.activityTab === 'history' ? mobileHistoryEntries : mobileCommentEntries;
        const mobilePickerColId = s.activeCell && s.activeCell.issueId === issue.id ? s.activeCell.colId : null;
        const mobilePickerDef = mobilePickerColId ? fieldDefs[mobilePickerColId] : null;
        const mobilePickerIsSelect = !!mobilePickerDef && mobilePickerDef.type === 'select';
        const mobilePickerIsMulti = !!mobilePickerDef && mobilePickerDef.type === 'multiselect';
        const mobileFieldPicker = (mobilePickerIsSelect || mobilePickerIsMulti) ? {
          isMulti: mobilePickerIsMulti,
          title: mobilePickerDef.label,
          closeLabel: 'Done',
          onClose: () => this.setState({ activeCell: null, optionFilterQuery: '' }),
          options: mobilePickerIsSelect
            ? [{ id: '__clear__', label: '\u2014 No value \u2014', selected: !issue.values[mobilePickerColId], dotColor: 'var(--n41)', onSelect: () => this.selectOption(issue.id, mobilePickerColId, null) }]
                .concat((mobilePickerDef.options || []).map(o => ({ id: o.id, label: o.label, selected: o.id === issue.values[mobilePickerColId], dotColor: col(o.color).dot, onSelect: () => this.selectOption(issue.id, mobilePickerColId, o.id) })))
            : (mobilePickerDef.options || []).map(o => { const ids = issue.values[mobilePickerColId] || []; return { id: o.id, label: o.label, selected: ids.includes(o.id), dotColor: col(o.color).dot, onSelect: () => this.toggleMultiOption(issue.id, mobilePickerColId, o.id) }; })
        } : null;
        mobileRowDetail = {
          hasFieldPicker: !!mobileFieldPicker,
          fieldPicker: mobileFieldPicker,
          isCommentsTab: s.activityTab !== 'history',
          isHistoryTab: s.activityTab === 'history',
          commentCount: mobileCommentEntries.length,
          historyCount: mobileHistoryEntries.length,
          onSwitchToComments: () => this.setState({ activityTab: 'comments' }),
          onSwitchToHistory: () => this.setState({ activityTab: 'history' }),
          activity: mobileActiveActivity,
          noActivity: mobileActiveActivity.length === 0,
          newCommentDraft: s.newCommentDraft,
          onNewCommentDraftChange: e => this.setState({ newCommentDraft: e.target.value }),
          onPostComment: () => this.addComment(),
          title: issue.values.title || '(untitled)',
          shortId: issue.id.slice(0, 8),
          age: relativeAge(issueCreatedAt(issue) || null),
          copyLinkLabel: s.slideOverCopyLinkLabel,
          onCopyLink: () => this.copySlideOverLink(),
          hasDescription: !!mobileDescriptionColId,
          description: mobileDescriptionColId ? { label: fieldDefs[mobileDescriptionColId].label, rawText: issue.values[mobileDescriptionColId] || '' } : null,
          fields: realColumnOrder(s.columnOrder).filter(colId => colId !== mobileDescriptionColId).map(colId => {
            const def = fieldDefs[colId];
            const v = issue.values[colId];
            const isBound = liveBindState(issue, colId, def, this.liveRuleCtx(issue.id)) !== 'plain';
            const isPickerType = def.type === 'select' || def.type === 'multiselect';
            const isDateType = def.type === 'date';
            const isEditingDate = isDateType && !isBound && s.activeCell && s.activeCell.issueId === issue.id && s.activeCell.colId === colId;
            // Same chokepoint as the main table/slide-over: a resolved
            // single wigwag ref taps through to openWigwagRef, same
            // preview-not-switch behavior for a different project. Only
            // the 0/1-entry shape -- a 2+-entry multi-issue field has no
            // mobile pill/popover UI of its own yet, out of scope here.
            const ref = def.type === 'issue' && !Array.isArray(v) ? (issue.fieldRefs && issue.fieldRefs[colId]) : null;
            const isWg = ref && ref.system === 'wigwag';
            let displayValue = '', isPill = false, pillBg = '', pillFg = '';
            if (def.type === 'select' && v) {
              const opt = (def.options || []).find(o => o.id === v);
              if (opt) { displayValue = opt.label; isPill = true; pillBg = col(opt.color).bg; pillFg = col(opt.color).fg; }
            } else if (def.type === 'multiselect' && Array.isArray(v) && v.length) {
              displayValue = v.map(id => { const opt = (def.options || []).find(o => o.id === id); return opt ? opt.label : id; }).join(', ');
            } else if (def.type === 'date' && v) {
              displayValue = formatDateDisplay(v, def);
              const grade = def.colorGrade ? this.dateGradePill(v, colId) : null;
              if (grade) { isPill = true; pillBg = grade.bg; pillFg = grade.fg; }
            } else {
              displayValue = v == null || v === '' ? '—' : (def.type === 'timestamp' ? relativeAge(v) : String(v));
            }
            let onTap;
            if (isBound) onTap = () => { this.setState({ mobileActiveSheet: null }); this.openRuleBuilder(colId); };
            else if (isWg) onTap = () => this.openWigwagRef(ref);
            else if (isPickerType) onTap = () => this.setState({ activeCell: { issueId: issue.id, colId }, optionFilterQuery: '' });
            else if (isDateType && !isEditingDate) onTap = () => this.startEdit(issue.id, colId, v || '');
            return {
              colId, label: def.label, displayValue, isPill, isPlainText: !isPill && !isEditingDate, pillBg, pillFg,
              isBound, boundSummary: isBound ? mobileBoundSummary(def) : '',
              showChevron: !isBound && (isPickerType || isDateType || isWg) && !isEditingDate,
              isEditingDate, dateDraft: isEditingDate ? s.editDraft : '',
              onDateDraftChange: e => this.setState({ editDraft: e.target.value }),
              onDateBlur: () => this.commitEdit(issue.id, colId),
              onTap
            };
          })
        };
      }
    }
    const mobile = {
      isSheetSwitcher: s.mobileActiveSheet === 'switcher',
      isSheetRow: s.mobileActiveSheet === 'row',
      isSheetSettings: s.mobileActiveSheet === 'settings',
      sheetVisible: !!s.mobileActiveSheet,
      onCloseSheet: () => { mobileMq(); this.setState({ mobileSettingsSection: null }); if (s.mobileActiveSheet === 'row') this.closeSlideOver(); },
      sheetTransform: s.mobileSheetDragY ? ('translateY(' + s.mobileSheetDragY + 'px)') : '',
      sheetTransition: s.mobileSheetDragging ? 'none' : 'transform 220ms cubic-bezier(0.2,0.8,0.2,1)',
      onSheetGripTouchStart: (e) => this.startMobileSheetDrag(e),
      onOpenSwitcher: () => this.setState({ mobileActiveSheet: 'switcher', switcherScopeId: null }),
      identityInitial: (switcherBreadcrumbIdentityLabel || '?')[0].toUpperCase(),
      identityColor: switcherBreadcrumbIdentityColor,
      projectName: mobileMeta ? mobileMeta.name : 'Untitled',
      headerCollapsed: s.mobileHeaderCollapsed,
      headerExpanded: !s.mobileHeaderCollapsed,
      onListScroll: e => {
        const collapsed = e.target.scrollTop > 24;
        if (collapsed !== s.mobileHeaderCollapsed) this.setState({ mobileHeaderCollapsed: collapsed });
      },
      headerPadding: s.mobileHeaderCollapsed ? '0 6px 0 14px' : '5px 6px 7px 14px',
      headerBorderColor: s.mobileHeaderCollapsed ? 'var(--n11)' : 'var(--n8)',
      headerShadow: s.mobileHeaderCollapsed ? '0 3px 8px rgba(0,0,0,0.07)' : 'none',
      projectFontSize: s.mobileHeaderCollapsed ? '15px' : '16px',
      projectFontWeight: s.mobileHeaderCollapsed ? '600' : '700',
      syncVisible: s.githubSyncStatus !== 'disconnected',
      syncSyncing: s.githubSyncStatus === 'syncing',
      syncSynced: s.githubSyncStatus === 'synced',
      syncError: s.githubSyncStatus === 'error',
      syncDetailOpen: s.mobileSyncDetailOpen,
      syncLabel: this.githubSyncLabel(),
      onToggleSyncDetail: () => this.setState(st => ({ mobileSyncDetailOpen: !st.mobileSyncDetailOpen })),
      onOverflowShare: () => { this.setState({ mobileOverflowOpen: false }); if (navigator.share) navigator.share({ title: mobileMeta ? mobileMeta.name : 'wigwag', text: this.buildSourceText() }).catch(() => {}); },
      overflowOpen: s.mobileOverflowOpen,
      onToggleOverflow: () => this.setState(st => ({ mobileOverflowOpen: !st.mobileOverflowOpen }), () => this.setupAppearanceControl()),
      onToggleReceiveMenu: () => this.setState(st => ({ mobileReceiveMenuOpen: !st.mobileReceiveMenuOpen })),
      receiveMenuOpen: s.mobileReceiveMenuOpen,
      onOverflowApplyUpdate: () => this.setState({ mobileReceiveMenuOpen: false, pasteMergeOpen: true, pasteMergeDraft: '' }),
      onOverflowImportProject: () => this.setState({ mobileReceiveMenuOpen: false, pasteImportOpen: true, pasteImportDraft: '' }),
      onOverflowSettings: () => this.setState({ mobileOverflowOpen: false, mobileActiveSheet: 'settings' }),
      onOverflowProjectSettings: () => { this.setState({ mobileOverflowOpen: false }); this.toggleProjectNotes(); },
      scopeTiles: []
        .concat(switcherHasShared ? [{
          id: 'shared', isShared: true, initial: '', name: 'Shared with you',
          subLabel: countLabel(s.projects.filter(m => !m.identityId).length),
          isActive: switcherScopeId === 'shared',
          rowBg: switcherScopeId === 'shared' ? 'var(--c25)' : 'transparent',
          avatarBg: 'transparent', avatarFg: 'var(--n24)', avatarBorder: '1.5px dashed var(--n24)',
          onSelect: () => this.setState({ switcherScopeId: 'shared' })
        }] : [])
        .concat([...s.identities].sort((a, b) => (a.label || '').toLowerCase().localeCompare((b.label || '').toLowerCase())).map(idy => ({
          id: idy.id, isShared: false, name: idy.label,
          subLabel: (idy.email || 'no email set') + ' · ' + countLabel(projectCount(idy.id)),
          initial: (idy.label || '?')[0].toUpperCase(),
          isActive: idy.id === switcherScopeId,
          rowBg: idy.id === switcherScopeId ? 'var(--c25)' : 'transparent',
          avatarBg: idy.id === switcherScopeId ? col(this.identityColor(idy.id)).dot : 'var(--n15)',
          avatarFg: idy.id === switcherScopeId ? 'var(--ink-on-accent)' : 'var(--n13)',
          avatarBorder: 'none',
          onSelect: () => this.setState({ switcherScopeId: idy.id })
        }))),
      onOpenAddIdentity: () => { this.setState({ mobileAddIdentityOpen: true, newIdentityLabelDraft: '', newIdentityEmailDraft: '' }); },
      projectsSectionLabel: switcherScopeLabel,
      scopedProjects: switcherProjectsInScope(switcherScopeId).map(m => {
        const repo = mobileRepoFor(m.id);
        return {
          id: m.id, name: m.name, isActive: m.id === s.projectId,
          rowBg: m.id === s.projectId ? 'var(--c25)' : 'transparent',
          countLabel: mobileIssueCountFor(m.id) + ' issue' + (mobileIssueCountFor(m.id) === 1 ? '' : 's'),
          hasLink: !!repo, linkLabel: repo,
          onSelect: () => {
            if (m.identityId && m.identityId !== s.activeIdentityId) this.switchIdentity(m.identityId, m.id);
            else this.switchProject(m.id);
            mobileMq();
          }
        };
      }),
      rows: mobileRowsSource,
      noRows: mobileRowsSource.length === 0,
      rowDetail: mobileRowDetail,
      filterOpen: s.mobileFilterOpen,
      onOpenFilter: () => this.setState({ mobileFilterOpen: true }),
      onCancelFilter: () => this.setState({ mobileFilterOpen: false, filterQuery: '', jumpDismissed: false }),
      filterQuery: s.filterQuery,
      onFilterChange: e => this.setState({ filterQuery: e.target.value, jumpDismissed: false, jumpActiveIndex: 0 }),
      jumpMode, jumpResults: mobileJumpResults,
      addOpen: s.mobileAddOpen,
      onOpenAdd: () => this.setState({ mobileAddOpen: true, addItemDraft: '' }),
      onCancelAdd: () => this.setState({ mobileAddOpen: false, addItemDraft: '' }),
      addItemDraft: s.addItemDraft,
      onAddItemDraftChange: e => this.setState({ addItemDraft: e.target.value }),
      onSubmitAdd: () => { if (s.addItemDraft.trim()) this.addIssue(s.addItemDraft); this.setState({ mobileAddOpen: false, addItemDraft: '' }); },
      addIdentityOpen: s.mobileAddIdentityOpen,
      onCancelAddIdentity: () => this.setState({ mobileAddIdentityOpen: false, newIdentityLabelDraft: '', newIdentityEmailDraft: '' }),
      newIdentityLabelDraft: s.newIdentityLabelDraft,
      onNewIdentityLabelDraftChange: e => this.setState({ newIdentityLabelDraft: e.target.value }),
      newIdentityEmailDraft: s.newIdentityEmailDraft,
      onNewIdentityEmailDraftChange: e => this.setState({ newIdentityEmailDraft: e.target.value }),
      onSubmitAddIdentity: () => { this.createIdentity(s.newIdentityLabelDraft, s.newIdentityEmailDraft); this.setState({ mobileAddIdentityOpen: false, newIdentityLabelDraft: '', newIdentityEmailDraft: '', mobileActiveSheet: null }); },
      // AI Clients has no mobile page (it's for an assistant on the desktop
      // app); listing it here opened a blank screen.
      settingsSectionsList: settingsSectionDefs.filter(d => d.id !== 'aiClients').map(d => ({
        id: d.id, label: d.label, configured: d.configured,
        onPick: () => this.setState({ mobileSettingsSection: d.id })
      })),
      settingsSection: s.mobileSettingsSection,
      onBackFromSettingsSection: () => this.setState({ mobileSettingsSection: null }),
      isSettingsIdentity: s.mobileSettingsSection === 'identity',
      // Stale sentinel ('github', from before the section was renamed to
      // 'remoteDataStores' -- see settingsSectionDefs/settingsIsRemoteDataStores
      // above) meant this never matched settingsSectionsList's real onPick
      // value: the mobile "Project sync" page has never actually shown the
      // GITHUB TOKEN field, found while fixing 033296ea/03b7aeea for mobile.
      isSettingsGithub: s.mobileSettingsSection === 'remoteDataStores',
      isSettingsNotifications: s.mobileSettingsSection === 'notifications',
      settingsSectionTitle: (settingsSectionDefs.find(d => d.id === s.mobileSettingsSection) || {}).title || ''
    };
    return {
      ident,
      switcher,
      switcherRowContextMenu,
      missingMediaPopover,
      globalSearch: this.globalSearchVals(),
      emailGate,
      attributionGate,
      mobile,
      trackerName: (s.projects.find(m => m.id === s.projectId) || {}).name || 'Untitled',
      trackerNameParts: (() => {
        const name = (s.projects.find(m => m.id === s.projectId) || {}).name || 'Untitled';
        const bits = name.split('/');
        const parts = [];
        bits.forEach((bit, i) => {
          if (i > 0) parts.push({ text: '/', style: 'font-weight:300; opacity:0.6; margin:0 9px;' });
          parts.push({ text: bit, style: 'font-weight:700;' });
        });
        return parts;
      })(),
      trackerNameDraft: s.trackerNameDraft,
      onTrackerNameDraftChange: e => this.onTrackerNameDraftChange(e),
      onTrackerNameFocus: e => this.onTrackerNameFocus(e),
      // Still used by the "unknown project" notices (data-testid
      // unknown-project-import-btn/unknown-project-cold-import-btn) --
      // the switcher's own former "Import project..." entry point is gone
      // (tracker #143, dfb378b2, new_bits.zip's Send/Receive/Search
      // handoff Part B), Receive now covers that job too, but these
      // notices are a separate, still-needed way to bring in the exact
      // file a stale/foreign link pointed at.
      onImportProjectClick: () => { const el = document.querySelector('[data-testid="import-project-file-input"]'); if (el) el.click(); },
      // Always creates a NEW project rather than touching the current
      // one -- no confirm() needed (unlike the existing "Open file..."
      // flow, which replaces the working copy), since nothing existing is
      // at risk of being overwritten.
      onImportProjectFileChange: e => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const parsed = this.parseJsonl(String(reader.result || ''));
          this.handleImportParsed(parsed, file.name.replace(/\.[^.]+$/, ''));
        };
        reader.readAsText(file);
      },
      deleteProjectConfirmOpen: s.deleteProjectConfirmOpen,
      deleteProjectName: (s.projects.find(p => p.id === s.projectId) || {}).name || '',
      deleteProjectConfirmLead: ROOM_MODE_CAPABILITIES ? 'This removes it for everyone in this room.' : "This permanently removes it from this browser and can't be undone.",
      deleteProjectNameDraft: s.deleteProjectNameDraft,
      onDeleteProjectNameDraftChange: e => this.setState({ deleteProjectNameDraft: e.target.value }),
      deleteProjectConfirmEnabled: !!s.projects.find(p => p.id === s.projectId) && s.deleteProjectNameDraft === (s.projects.find(p => p.id === s.projectId) || {}).name,
      deleteProjectConfirmBg: (s.deleteProjectNameDraft === (s.projects.find(p => p.id === s.projectId) || {}).name) ? 'var(--c17)' : 'var(--n28)',
      deleteProjectConfirmColor: (s.deleteProjectNameDraft === (s.projects.find(p => p.id === s.projectId) || {}).name) ? '#fff' : 'var(--text-muted)',
      deleteProjectConfirmCursor: (s.deleteProjectNameDraft === (s.projects.find(p => p.id === s.projectId) || {}).name) ? 'pointer' : 'not-allowed',
      onCancelDeleteProject: () => this.setState({ deleteProjectConfirmOpen: false, deleteProjectNameDraft: '' }),
      onConfirmDeleteProject: () => this.deleteProject(),
      confirmDialog: s.confirmDialog ? {
        message: s.confirmDialog.message,
        confirmLabel: s.confirmDialog.confirmLabel,
        onCancel: () => this.setState({ confirmDialog: null }),
        onConfirm: () => { const cb = s.confirmDialog.onConfirm; this.setState({ confirmDialog: null }); if (cb) cb(); }
      } : null,
      pasteImportOpen: s.pasteImportOpen,
      pasteImportDraft: s.pasteImportDraft,
      onPasteImportDraftChange: e => this.setState({ pasteImportDraft: e.target.value }),
      onCancelPasteImport: () => this.setState({ pasteImportOpen: false, pasteImportDraft: '' }),
      onSubmitPasteImport: () => {
        const parsed = this.parseJsonl(this.state.pasteImportDraft);
        this.handleImportParsed(parsed, 'Pasted project');
        this.setState({ pasteImportOpen: false, pasteImportDraft: '' });
      },
      lastUpdatedLabel: this.lastUpdatedLabel(),
      formatVersionLabel: 'v' + FORMAT_VERSION,
      // Live-reported (Tom): the widget can cross the 640px mobile
      // breakpoint on its own (Element's room list + member list panels
      // both open narrows it plenty), swapping collaborators mid-session
      // into the entirely separate mobile tree -- a different UI/
      // interaction model, not just a restyle. In-room collaboration
      // wants everyone looking at the same view regardless of how narrow
      // any one person's panel happens to be, so the widget is pinned to
      // the desktop tree unconditionally for now -- isMobileViewport
      // itself (and the underlying matchMedia tracking in
      // componentDidMount) is untouched, only what the template actually
      // sees is forced here, so the real web/Tauri narrow-viewport
      // behavior is completely unaffected.
      isMobileViewport: !ROOM_MODE_CAPABILITIES && s.isMobileViewport,
      isDesktopViewport: !!ROOM_MODE_CAPABILITIES || !s.isMobileViewport,
      // tracker #153 (45556022): a Matrix widget host confirms itself via
      // the same ROOM_MODE_CAPABILITIES handshake ack Room Scoped Widget
      // Mode already uses for storage -- reused here as the "are we
      // embedded, cramped-for-space" signal the compact header needs.
      isWidgetMode: !!ROOM_MODE_CAPABILITIES,
      bootOverlayVisible: window.parent === window && s.bootOverlayPhase !== 'hidden',
      bootOverlayOpacity: s.bootOverlayPhase === 'fading' ? 0 : 1,
      bootOverlayPointerEvents: s.bootOverlayPhase === 'fading' ? 'none' : 'auto',
      deepLinkNotice: s.deepLinkNotice,
      onDismissDeepLinkNotice: () => this.setState({ deepLinkNotice: null }),
      appUpdateAvailable: s.appUpdateAvailable,
      onReloadForUpdate: () => location.reload(),
      onDismissAppUpdate: () => this.setState({ appUpdateAvailable: false }),
      unknownProjectNotice: s.unknownProjectNotice,
      onDismissUnknownProjectNotice: () => this.dismissUnknownProjectState('unknownProjectNotice'),
      unknownProjectCold: s.unknownProjectCold,
      notUnknownProjectCold: !s.unknownProjectCold,
      roomModeBootstrapping: false,
      notRoomModeBootstrapping: true,
      roomHasNoProjects: false,
      hasRoomWriteRejectedMessage: !!s.roomWriteRejectedMessage,
      roomWriteRejectedMessage: s.roomWriteRejectedMessage || null,
      onDismissRoomWriteRejected: () => this.setState({ roomWriteRejectedMessage: null }),
      // Tracker #169/4f07e72b: hidden entirely for a non-moderator (design
      // handoff's own call -- no disabled state, the icon just isn't
      // there), not merely disabled. canProposeLayout (distinct from
      // isRoomModerator -- see its own comment) is a real, live Matrix
      // power-level check specifically against the room's
      // power_levels.events["work.wigwag.layout-proposal"] entry (see
      // currentCanProposeLayout in bridges/wigwag-matrix-host.html), not
      // a client-side-only guess, and not reusing project-creation's own
      // level; the actual send is still gated server-side regardless
      // (belt-and-braces, same as project creation). Gates both the
      // plain "suggest" send and the "force" toggle below -- force only
      // changes what a RECEIVING client does with an already-authorized
      // proposal, not who's allowed to send one.
      showProposeLayout: !!ROOM_MODE_CAPABILITIES && s.canProposeLayout,
      proposeLayoutConfirmOpen: s.proposeLayoutConfirmOpen,
      // Live-reported (Tom, 2026-09-29): a plain position:absolute popover
      // here silently did nothing visible -- the whole widget toolbar pill
      // has overflow:hidden (needed for its own rounded corners/clipping),
      // which clips ANY absolutely-positioned child that renders outside
      // the pill's own box, popover included. Same fix already used by
      // toggleExportMenu/widgetExportMenuAnchorStyle just below: compute
      // real, viewport-relative position:fixed coordinates from the
      // button's own getBoundingClientRect() at click time, escaping the
      // clip entirely.
      proposeLayoutConfirmAnchorStyle: 'position:fixed; top:' + (s.proposeLayoutConfirmAnchorTopPx || 0) + 'px; right:' + (s.proposeLayoutConfirmAnchorRightPx || 0) + 'px;',
      onToggleProposeLayoutConfirm: e => {
        const isOpen = s.proposeLayoutConfirmOpen;
        let anchorRightPx = 0, anchorTopPx = 0;
        if (!isOpen && e && e.currentTarget && e.currentTarget.getBoundingClientRect) {
          const rect = e.currentTarget.getBoundingClientRect();
          anchorRightPx = window.innerWidth - rect.right;
          anchorTopPx = rect.bottom + 6;
        }
        // Force defaults back to off every time this opens -- it's a
        // per-send choice, never something that should silently carry
        // over from a previous proposal.
        this.setState(st => ({ proposeLayoutConfirmOpen: !st.proposeLayoutConfirmOpen, proposeLayoutConfirmAnchorRightPx: anchorRightPx, proposeLayoutConfirmAnchorTopPx: anchorTopPx, proposeLayoutForce: false }));
      },
      onCancelProposeLayoutConfirm: () => this.setState({ proposeLayoutConfirmOpen: false, proposeLayoutForce: false }),
      onToggleProposeLayoutForce: () => this.setState(st => ({ proposeLayoutForce: !st.proposeLayoutForce })),
      proposeLayoutForce: s.proposeLayoutForce,
      proposeLayoutForceTrackBg: s.proposeLayoutForce ? 'var(--accent-fill)' : 'var(--n28)',
      proposeLayoutForceThumbTransform: s.proposeLayoutForce ? 'translateX(13px)' : 'translateX(1px)',
      // Default ("suggest"): the recipient decides via Accept/Dismiss,
      // same as always. "Force": applies immediately on every other
      // device with no Accept step -- the confirm step makes that
      // distinction explicit before it's ever sent, not just a toggle
      // label buried in the popover.
      proposeLayoutConfirmBodyText: s.proposeLayoutForce
        ? 'Force this layout on everyone in the room? It applies immediately -- no Accept step, no option to decline.'
        : 'Propose this layout to the room? Others can accept or dismiss it.',
      proposeLayoutConfirmButtonLabel: s.proposeLayoutForce ? 'Force' : 'Propose',
      proposeLayoutConfirmButtonBg: s.proposeLayoutForce ? 'var(--c17)' : 'var(--accent-fill)',
      onSendLayoutProposal: () => this.sendLayoutProposal(),
      layoutProposalBanner: (() => {
        // Only ever the ACTIVE project's proposal/notice -- a room can
        // hold more than one project (#149), but this device's
        // columnOrder/columnWidths/hiddenFieldIds/freezeColId state (what
        // Accept, or a forced apply, writes to) belongs to whichever
        // project is currently open, same as every other per-project
        // cosmetic pref. A forced proposal already auto-applied (see
        // processIncomingLayoutProposals) takes priority -- it's a
        // dismiss-only confirmation of something that already happened,
        // not something still awaiting a decision.
        const applied = s.appliedLayoutNotices[s.projectId];
        if (applied) {
          const projectName = (s.projects.find(m => m.id === s.projectId) || {}).name || 'this project';
          return {
            forced: true,
            proposedByLabel: applied.proposedBy || 'Someone',
            ageLabel: relativeAge(applied.proposedAt) || 'just now',
            forcedSubText: applied.switchedTo ? 'Switched you to ' + projectName + ' to apply it' : 'Already applied -- no action needed',
            onDismiss: () => this.dismissAppliedLayoutNotice(s.projectId)
          };
        }
        // The open project's own suggestion first; otherwise the newest
        // suggestion for another project in this room, whose Accept opens
        // that project and applies it there.
        let projectId = s.projectId, proposal = s.layoutProposals[s.projectId];
        if (!proposal) {
          for (const pid in s.layoutProposals) {
            const p = s.layoutProposals[pid];
            if (!s.projects.some(m => m.id === pid)) continue;
            if (!proposal || (p.proposedAt || 0) > (proposal.proposedAt || 0)) { projectId = pid; proposal = p; }
          }
        }
        if (!proposal) return null;
        const by = proposal.proposedBy || 'Someone';
        const elsewhere = projectId !== s.projectId;
        const otherName = elsewhere ? ((s.projects.find(m => m.id === projectId) || {}).name || 'another project') : '';
        return {
          forced: false,
          proposedByLabel: by,
          ageLabel: relativeAge(proposal.proposedAt) || 'just now',
          titleText: elsewhere ? by + ' has suggested a layout for ' + otherName : by + ' proposed a table layout',
          subText: elsewhere ? 'Accept to switch to ' + otherName + ' and apply it' : "Yours won't change unless you accept",
          acceptLabel: elsewhere ? 'Open and accept' : 'Accept',
          onAccept: () => this.acceptLayoutProposal(projectId, proposal),
          onDismiss: () => this.dismissLayoutProposal(projectId, proposal)
        };
      })(),
      onDismissUnknownProjectCold: () => this.dismissUnknownProjectState('unknownProjectCold'),
      onOpenSettingsFromCold: () => this.setState({ settingsOpen: true, settingsSection: 'identity' }),
      onOpenConnectRemote: () => this.openConnectRemote(),
      onOpenConnectRemoteFromNotice: () => this.openConnectRemote(s.unknownProjectNotice && s.unknownProjectNotice.wg),
      // Apply Update's own pre-merge gate (tracker #124, 5c3051e9) --
      // rendered top-level (see merge-overlay above), viewport-independent,
      // same as connectRemote below, since Apply Update is reachable from
      // both desktop and mobile.
      mergeGate: this.buildMergeGateViewModel(s),
      // Tracker 728eeac8: CSV review runs BEFORE mergeGate above -- see
      // buildCsvImportReviewViewModel's own comment.
      csvImportReview: this.buildCsvImportReviewViewModel(s),
      connectRemote: (() => {
        const outcome = this.connectRemoteOutcome();
        const probeRows = (s.connectRemoteProbeResults || []).map(r => {
          const idy = r.identityId !== 'public' ? s.identities.find(i => i.id === r.identityId) : null;
          const label = idy ? idy.label : 'Public access';
          let verdict = r.identityId === 'public' ? 'no credentials · checking…' : 'checking…';
          let squareBg = 'transparent', squareFg = '', dashed = true;
          if (r.status === 'write') { verdict = 'read and write'; squareBg = 'oklch(0.93 0.06 155)'; squareFg = 'oklch(0.42 0.11 155)'; dashed = false; }
          else if (r.status === 'read') { verdict = r.identityId === 'public' ? 'no credentials · public' : 'read only'; squareBg = 'oklch(0.93 0.06 155)'; squareFg = 'oklch(0.42 0.11 155)'; dashed = false; }
          else if (r.status === 'refused') { verdict = r.identityId === 'public' ? 'no credentials · private' : (r.reason === 'expired' ? 'token expired' : 'no access'); squareBg = 'var(--surface-selected)'; squareFg = 'var(--text-secondary)'; dashed = false; }
          return { identityId: r.identityId, label, verdict, squareBg, squareFg, dashed, notDashed: !dashed, isSuccess: r.status === 'write' || r.status === 'read', isRefused: r.status === 'refused' };
        });
        const parts = s.connectRemoteParsed || { host: '', owner: '', repo: '', branch: '', path: '' };
        return {
          open: s.connectRemoteOpen,
          address: s.connectRemoteAddress,
          onAddressChange: e => this.onConnectRemoteAddressChange(e),
          hasParsed: !!s.connectRemoteParsed,
          orgValue: parts.owner, repoValue: parts.repo, branchValue: parts.branch || '—', pathValue: parts.path || '—',
          editingParts: s.connectRemoteEditingParts,
          notEditingParts: !s.connectRemoteEditingParts,
          onToggleEditParts: () => this.setState(st => ({ connectRemoteEditingParts: !st.connectRemoteEditingParts })),
          editOwner: parts.owner, editRepo: parts.repo, editBranch: parts.branch, editPath: parts.path,
          onOwnerChange: e => this.onConnectRemotePartChange('owner', e),
          onRepoChange: e => this.onConnectRemotePartChange('repo', e),
          onBranchChange: e => this.onConnectRemotePartChange('branch', e),
          onPathChange: e => this.onConnectRemotePartChange('path', e),
          isProbing: !!s.connectRemoteProbeResults,
          probeRows,
          busy: s.connectRemoteBusy,
          error: s.connectRemoteError,
          hasError: !!s.connectRemoteError,
          isNoAccess: !!outcome && outcome.kind === 'no-access',
          canConnect: !!outcome && outcome.kind !== 'no-access' && !s.connectRemoteBusy,
          connectOpacity: (!!outcome && outcome.kind !== 'no-access' && !s.connectRemoteBusy) ? '1' : '0.45',
          connectLabel: s.connectRemoteBusy ? 'Connecting…' : 'Connect',
          onCancel: () => this.closeConnectRemote(),
          onConnect: () => this.onConnectRemoteConnect()
        };
      })(),
      settingsOpen: s.settingsOpen,
      toggleSettings: () => this.setState(st => ({ settingsOpen: !st.settingsOpen })),
      // settings-modal never unmounts for this transition (it just
      // slides) -- only needs the "visual" half, driven by the same
      // connectorFormVisible state the connector editor's own slide-in
      // uses, so both panels move in lockstep.
      settingsModalTransformOffset: s.connectorFormVisible ? '-100vw' : '0',
      // Shows the pending draft while editing, the real committed value
      // otherwise -- see githubTokenDraft's own state comment.
      githubToken: s.githubTokenDraft !== null ? s.githubTokenDraft : s.githubToken,
      onGithubTokenChange: e => { this.setState({ githubTokenDraft: e.target.value }); this.confirmGithubIdentityToken(e.target.value); },
      showGithubTokenSaveCancel: s.githubTokenDraft !== null && s.githubTokenDraft.trim() !== (s.githubToken || ''),
      onSaveGithubTokenClick: () => this.onSaveGithubToken(),
      onCancelGithubTokenClick: () => this.onCancelGithubToken(),
      // Tracker 46100efc: accurate per-runtime storage note -- real OS
      // keychain on the Tauri desktop app (identity_credential_set/get),
      // plain localStorage everywhere else (a browser tab/widget has no
      // secure-storage API to use instead). Either way: never exported,
      // never in "View source" -- unchanged from before.
      githubTokenStorageNote: this.isTauriConnectorRuntime()
        ? 'Stored in this device\'s OS keychain — never exported, never in "View source".'
        : 'Stored in this browser\'s localStorage (no OS keychain outside the desktop app) — never exported, never in "View source".',
      // Same deep-link mechanism as the builtin connector/sync-override
      // fields (tracker 1e557816) -- contents:write since this is the
      // default SYNC token (pushes), not tied to any one project's name
      // since it's identity-level and shared by design.
      githubTokenCreateUrl: githubTokenCreationUrl({
        name: 'Wigwag — default token',
        description: 'Default sync token for this identity. Shared across every project that doesn\'t set its own -- prefer a per-project token instead where possible.',
        permissions: { contents: 'write' },
        expiresInDays: 90
      }),
      // Repo COUNT, not a list (unlike a connector's confirmedReposText)
      // -- deliberately reinforces "this one's broad", see its own help
      // text. 100 is per_page's own cap, not necessarily the real total
      // -- shown as "100+" rather than implying that's the exact count.
      githubTokenConfirmedText: (() => {
        if (s.githubTokenConfirmedRepoCount === undefined) return '';
        if (s.githubTokenConfirmedRepoCount === null) return 'Couldn\'t verify this token\'s access';
        const n = s.githubTokenConfirmedRepoCount;
        const repoPart = 'Can see ' + (n >= 100 ? '100+' : n) + ' repositor' + (n === 1 ? 'y' : 'ies');
        const expiryPart = s.githubTokenExpiresAt
          ? 'Expires ' + new Date(s.githubTokenExpiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
          : 'No expiry';
        return repoPart + ' · ' + expiryPart;
      })(),
      showGithubTokenConfirmedText: s.githubTokenConfirmedRepoCount !== undefined,
      githubRepo: s.githubRepo,
      onGithubRepoChange: e => this.onGithubConnectionSettingChange({ githubRepo: e.target.value.trim() }),
      githubRepoPath: s.githubRepoPath,
      onGithubRepoPathChange: e => this.onGithubConnectionSettingChange({ githubRepoPath: e.target.value.trim() }),
      githubRepoBranch: s.githubRepoBranch,
      onGithubRepoBranchChange: e => this.onGithubConnectionSettingChange({ githubRepoBranch: e.target.value.trim() }),
      githubTokenOverride: s.githubTokenOverride,
      onGithubTokenOverrideChange: e => this.onGithubConnectionSettingChange({ githubTokenOverride: e.target.value }),
      // Same rationale as the builtin GitHub connector's create-token link
      // (tracker 1e557816) -- sync needs write access (it pushes), so the
      // minimum permission requested here is contents:write rather than
      // enrichment's issues:read.
      githubSyncTokenCreateUrl: githubTokenCreationUrl({
        name: 'Wigwag sync — ' + ((s.projects.find(p => p.id === s.projectId) || {}).name || 'project'),
        description: 'Write access for this project\'s sync target repo only. Select just that one repo.',
        permissions: { contents: 'write' },
        expiresInDays: 90
      }),
      githubSyncVisible: !!(s.githubRepo && s.githubRepo.includes('/')),
      githubSyncColor: this.githubSyncColor(),
      onGithubSyncClick: () => this.onGithubSyncIndicatorClick(),
      githubFooterPath: (s.githubRepo || '') + '/' + (s.githubRepoPath || 'tracker.jsonl'),
      githubFooterSyncing: s.githubSyncStatus === 'syncing',
      githubFooterNotSyncing: s.githubSyncStatus !== 'syncing',
      githubFooterTitle: s.githubSyncStatus === 'error' ? s.githubSyncError : this.githubSyncLabel(),
      githubFooterHasRelative: s.githubSyncStatus === 'synced' && !!s.githubLastSyncedAt,
      githubFooterRelative: this.githubSyncRelativeSuffix().trim(),
      identityEmail: s.identityEmail,
      onIdentityEmailChange: e => this.updateActiveIdentityField('email', e.target.value, 'identityEmail'),
      isMatrixIdentity: !!(activeIdentity && activeIdentity.matrixUserId),
      isEmailIdentity: !(activeIdentity && activeIdentity.matrixUserId),
      githubProxyUrl: s.githubProxyUrl,
      onGithubProxyUrlChange: e => this.updateActiveIdentityField('githubProxyUrl', e.target.value, 'githubProxyUrl'),
      githubProxySecret: s.githubProxySecret,
      onGithubProxySecretChange: e => this.updateActiveIdentityField('githubProxySecret', e.target.value, 'githubProxySecret'),
      settingsIdentityLabel: (s.identities.find(i => i.id === s.activeIdentityId) || {}).label || '',
      onSettingsIdentityLabelChange: e => this.updateActiveIdentityField('label', e.target.value),
      // Live-reported (Tom): the label is a context tag (e.g. the
      // employer/project bucket an identity is namespaced under, per its
      // own help text just above) -- aiAssistantLabel was wrongly deriving
      // the AI assistant's display name from it ("Element's Assistant"),
      // when what's actually wanted is the PERSON's name. This is a
      // separate, optional field; aiAssistantLabel falls back to the old
      // label-based name when it's blank, so nothing breaks for an
      // identity that never sets one.
      settingsIdentityName: (s.identities.find(i => i.id === s.activeIdentityId) || {}).name || '',
      onSettingsIdentityNameChange: e => this.updateActiveIdentityField('name', e.target.value),
      settingsIdentityAssistantPreview: aiAssistantLabel(s.identities.find(i => i.id === s.activeIdentityId) || {}),
      settingsSections: settingsSectionDefs.map(d => ({
        id: d.id, label: d.label, configured: d.configured, dotColor: 'var(--accent-fill)',
        weight: d.id === activeSettingsSectionId ? '600' : '450',
        color: d.id === activeSettingsSectionId ? 'var(--text-primary)' : 'var(--n23)',
        bg: d.id === activeSettingsSectionId ? 'var(--surface-selected)' : 'transparent',
        onPick: () => this.setState({ settingsSection: d.id })
      })),
      settingsSectionTitle: currentSettingsSectionDef.title,
      settingsSectionBlurb: currentSettingsSectionDef.blurb,
      settingsIsIdentity: activeSettingsSectionId === 'identity',
      settingsIsRemoteDataStores: activeSettingsSectionId === 'remoteDataStores',
      settingsIsConnectedDataSources: activeSettingsSectionId === 'connectedDataSources',
      // Tracker: this caption used to be true of every field in every
      // section -- no longer, since the GitHub token (remoteDataStores)
      // got its own explicit Save/Cancel (033296ea). Leaving the old
      // blanket claim up while viewing that one section is actively
      // wrong, not just stale -- it's exactly what told Tom his saved
      // token "didn't do anything" when in fact it just hadn't been
      // saved yet.
      settingsFooterCaption: activeSettingsSectionId === 'remoteDataStores'
        ? 'Saved as you type, in this browser only -- except the GitHub token above, which needs an explicit Save.'
        : 'Saved as you type, in this browser only.',
      connectedSourcesSettings: (() => {
        const form = s.connectorFormOpen;
        const draft = form ? form.draft : null;
        // GitHub/Jira/Salesforce: real, hardcoded integrations (bridges/*.js
        // ported in-process -- see fetchJiraData/fetchSalesforceData/
        // fetchGithubData), not a user-editable macro. Each gets a
        // homogeneous editor SCREEN with the custom connector editor
        // (same sliding-modal chrome, same Settings row shape) but its own
        // FIELDS (root URL/username/credential -- see BUILTIN_INTEGRATIONS
        // for why the field set differs per system) and its own real
        // brand logo instead of a glyph/color picker.
        const builtinForm = s.builtinFormOpen;
        const builtinDraft = builtinForm ? builtinForm.draft : null;
        const builtinSpec = builtinForm ? BUILTIN_INTEGRATIONS[builtinForm.kind] : null;
        const isTauri = this.isTauriConnectorRuntime();
        const allConnectedSources = s.connectedSources || [];
        // One row per connectedSources entry, directly -- no fixed-3
        // concat (Tom's own ask: list only what's actually configured,
        // not one row per built-in regardless of state; an unconfigured
        // kind-tagged row simply isn't in connectedSources at all for a
        // fresh install now that migrateBuiltinConnectors stopped auto-
        // seeding, so it naturally doesn't appear here either). A kind-
        // tagged entry is disabled (shown, not hidden) outside Tauri --
        // except GitHub, whose unauthenticated access works in any
        // browser (see fetchGithubData/connectorMatches' own comments).
        // A macro connector's editing/credential/fetch is Tauri-only
        // entirely, so it's hidden outside Tauri rather than shown
        // disabled, same precedent this already had.
        const rows = allConnectedSources.map(c => {
          // Deactivated overrides Connected/Not configured/Needs API key
          // -- a real, distinct state from either (config/credentials
          // are all still there, untouched; it just acts as if it
          // weren't). Shown for both kind-tagged and custom rows, same
          // toggle action either way.
          const isEnabled = c.enabled !== false;
          const enabledToggle = {
            enabled: isEnabled,
            toggleEnabledTitle: isEnabled ? 'Deactivate' : 'Activate',
            toggleTrackBg: isEnabled ? 'var(--accent-fill)' : 'var(--n28)',
            toggleThumbTransform: isEnabled ? 'translateX(13px)' : 'translateX(1px)',
            onToggleEnabled: () => this.toggleConnectorEnabled(c.id)
          };
          if (c.kind) {
            const configured = builtinKindConfigured(c);
            const disabled = c.kind !== 'github' && c.kind !== 'gitlab' && !isTauri;
            return {
              id: c.id, name: c.name, logoKind: c.kind, builtin: true,
              patternSummaryText: (c.rootUrl || '').trim() || 'Not configured',
              // Commit 2 (tracker 1e557816): what this GitHub token can
              // actually see right now, confirmed live against the API
              // when the credential was saved -- catches a wrong
              // repo-selection mistake immediately instead of silently.
              // Jira/Salesforce and custom connectors never set
              // confirmedRepos, so this is always blank for them.
              // A count, not the repo names themselves (same convention
              // as the identity-level default token's own
              // githubTokenConfirmedText, below) -- the full joined list
              // used to silently overflow this row's fixed width and
              // text-overflow:ellipsis would render as a lone "…" with
              // no visible text in front of it once there were enough
              // repos/a long enough name. Unlike that identity-level
              // count, this one walks every page (confirmGithubCredentialRepos
              // follows the Link header, not just the first 100), so the
              // number here is the real total, not capped at "100+".
              confirmedReposText: c.kind === 'github' && Array.isArray(c.confirmedRepos)
                ? 'Can see ' + c.confirmedRepos.length + ' repositor' + (c.confirmedRepos.length === 1 ? 'y' : 'ies')
                  + ' · ' + (c.tokenExpiresAt ? 'Expires ' + new Date(c.tokenExpiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'No expiry')
                : (c.kind === 'github' && c.confirmedRepos === null ? 'Couldn\'t verify this token\'s access' : ''),
              showConfirmedRepos: c.kind === 'github' && (Array.isArray(c.confirmedRepos) || c.confirmedRepos === null),
              statusLabel: !isEnabled ? 'Deactivated' : (configured ? 'Connected' : 'Not configured'),
              statusColor: !isEnabled ? col('gray').dot : (configured ? col('green').dot : col('gray').dot),
              showEdit: !disabled, disabled, disabledNote: disabled ? 'Requires the desktop app' : '', rowOpacity: disabled ? '0.55' : '1',
              onEdit: () => this.openBuiltinSourceForm({ id: c.id, kind: c.kind }),
              ...enabledToggle
            };
          }
          if (!isTauri) return null;
          const n = (c.patterns || []).length;
          return {
            id: c.id, name: c.name, glyph: c.glyph, color: c.color, builtin: false,
            patternSummaryText: n + ' pattern' + (n === 1 ? '' : 's') + (n ? ' · ' + (c.patterns[0].label || c.patterns[0].regex) : ''),
            statusLabel: !isEnabled ? 'Deactivated' : (c.credentialConfigured ? 'Connected' : 'Needs API key'),
            statusColor: !isEnabled ? col('gray').dot : (c.credentialConfigured ? col('green').dot : col('amber').dot),
            showEdit: true, disabled: false, disabledNote: '', rowOpacity: '1',
            onEdit: () => this.openEditConnectorForm(c.id),
            ...enabledToggle
          };
        }).filter(Boolean);
        const patterns = form ? draft.patterns.map((p, i) => {
          let errorText = '';
          if (p.regex.trim()) { try { new RegExp(p.regex); } catch (e) { errorText = 'Invalid regular expression'; } }
          return {
            regex: p.regex, label: p.label, hasError: !!errorText, errorText,
            onRegexChange: e => this.updateConnectorPattern(i, { regex: e.target.value }),
            onLabelChange: e => this.updateConnectorPattern(i, { label: e.target.value }),
            onRemove: () => this.removeConnectorPattern(i)
          };
        }) : [];
        const anyPatternError = patterns.some(p => p.hasError);
        const nameTrimmed = form ? draft.name.trim() : '';
        const macroTrimmed = form ? draft.macro.trim() : '';
        const canSave = !!form && !!nameTrimmed && !!macroTrimmed && !anyPatternError;
        const swatches = form ? PALETTE_ORDER.map(n => col(n).dot).map(c => ({
          color: c, border: draft.color === c ? '2px solid var(--text-strong)' : '2px solid transparent', onPick: () => this.updateConnectorDraft({ color: c })
        })) : [];
        const testResult = form ? form.testResult : null;
        const canRunTest = !!form && !!(form.testId && form.testId.trim()) && !!macroTrimmed && !form.testRunning;
        const builtinRootUrlTrimmed = builtinDraft ? builtinDraft.rootUrl.trim() : '';
        const githubAliasPatternTrimmed = (builtinForm && builtinForm.kind === 'github' && builtinDraft) ? (builtinDraft.aliasPattern || '').trim() : '';
        const githubAliasRepoTrimmed = (builtinForm && builtinForm.kind === 'github' && builtinDraft) ? (builtinDraft.aliasRepo || '').trim() : '';
        const githubAliasError = githubAliasFormError(githubAliasPatternTrimmed, githubAliasRepoTrimmed);
        const builtinNameTrimmed = builtinDraft ? (builtinDraft.name || '').trim() : '';
        const canSaveBuiltin = !!builtinForm && !!builtinNameTrimmed && !!builtinRootUrlTrimmed && !githubAliasError;
        return {
          rows,
          formVisible: !!form || !!builtinForm,
          // Both editors' markup lives as a sibling of the whole Settings
          // modal, not nested inside it (see docs/EDITING.md) --
          // settings-modal's own transform creates a new containing block
          // AND stacking context for any position:fixed descendant, which
          // a nested overlay couldn't out-rank no matter its own z-index.
          // customFormSlotOpen gates the custom connector editor's own
          // mount/unmount (the "slot" half of its slide-transition idiom
          // -- see connectorFormVisible/startConnectorFromTemplate);
          // connectorEditorSlideOffset drives its actual transform (the
          // "visual" half). builtinFormSlotOpen below is unrelated to any
          // of that -- the built-in editor is a plain small modal with no
          // slide animation (see cancelBuiltinForm's own comment), gated
          // directly on builtinFormOpen with nothing else to coordinate.
          customFormSlotOpen: !!form,
          builtinFormSlotOpen: !!builtinForm,
          connectorEditorSlideOffset: s.connectorFormVisible ? '0' : '100vw',
          builtinFormTitle: builtinSpec ? builtinSpec.name : '',
          builtinLogoKind: builtinForm ? builtinForm.kind : '',
          // Separate from builtinFormTitle (always the fixed kind label,
          // "GitHub"/"Jira"/"Salesforce") -- this is the instance's OWN
          // editable name, the thing that actually tells two GitHub
          // connectors apart anywhere they're listed (Settings rows,
          // dispatch-ambiguity prompts, rule-builder groups). Defaults
          // to the kind label for a brand-new instance (openBuiltinSourceForm's
          // own draft default) so saving without touching it still gets
          // a sensible name, same as today's behavior for a single instance.
          builtinNameValue: builtinDraft ? builtinDraft.name : '', onBuiltinNameChange: e => this.updateBuiltinDraft({ name: e.target.value }),
          builtinRootUrlLabel: builtinSpec ? builtinSpec.rootUrlLabel : '',
          builtinRootUrlValue: builtinDraft ? builtinDraft.rootUrl : '', onBuiltinRootUrlChange: e => this.updateBuiltinDraft({ rootUrl: e.target.value }),
          builtinRootUrlPlaceholder: builtinSpec ? builtinSpec.rootUrlPlaceholder : '',
          showBuiltinUsername: !!(builtinSpec && builtinSpec.usernameLabel),
          builtinUsernameLabel: builtinSpec ? builtinSpec.usernameLabel : '',
          builtinUsernameValue: builtinDraft ? builtinDraft.username : '', onBuiltinUsernameChange: e => this.updateBuiltinDraft({ username: e.target.value }),
          builtinUsernamePlaceholder: builtinSpec ? builtinSpec.usernamePlaceholder : '',
          builtinCredentialLabel: builtinSpec ? builtinSpec.credentialLabel : '',
          builtinCredentialValue: builtinDraft ? builtinDraft.credentialDraft : '', onBuiltinCredentialChange: e => this.updateBuiltinDraft({ credentialDraft: e.target.value }),
          builtinCredentialPlaceholder: (builtinDraft && builtinDraft.hasCredential) ? '•••••••••••••••• (unchanged)' : (builtinSpec ? builtinSpec.credentialPlaceholder : ''),
          builtinHelperText: builtinSpec ? builtinSpec.helperText : '',
          // Fine-grained PATs are the only GitHub credential mechanism
          // that's both genuinely repo-scoped by GitHub itself AND never
          // touches any wigwag-operated infrastructure -- see the plan's
          // rationale (tracker 1e557816). The link only ever appears for
          // the GitHub builtin specifically (Jira/Salesforce have no
          // equivalent pre-fillable creation page), pointed at this
          // connector's own name so the token GitHub shows the user
          // during creation is identifiable as belonging to it.
          showGithubTokenCreateLink: builtinForm && builtinForm.kind === 'github',
          githubTokenCreateUrl: (builtinForm && builtinForm.kind === 'github') ? githubTokenCreationUrl({
            name: 'Wigwag — ' + (builtinSpec ? builtinSpec.name : 'GitHub'),
            description: 'Read access for wigwag issue-link enrichment. Select only the repo(s) this connector should resolve against.',
            permissions: { issues: 'read' },
            expiresInDays: 90
          }) : '',
          // GitHub alone can be edited/used outside Tauri (root URL,
          // anonymous access) -- but a typed token still can't actually
          // be SAVED without keychain access, so swap the usual storage
          // note for one saying so, instead of letting it look like a
          // successful save that silently didn't persist.
          builtinKeychainNote: (builtinForm && (builtinForm.kind === 'github' || builtinForm.kind === 'gitlab') && !isTauri)
            ? 'A token needs the desktop app to save (OS keychain access) -- anonymous access to public ' + (builtinForm.kind === 'gitlab' ? 'projects' : 'repos') + ' already works without one.'
            : 'Stored in your OS keychain, never in the project file.',
          // Github-kind-only: recognizes an internal ticket id
          // (a made-up org-specific numbering scheme) as an alias for an issue in
          // ONE specific repo, resolved with THIS instance's own
          // credential -- see connectorMatches' aliasPattern branch and
          // githubAkaPrefixFromTitle. Both empty is the ordinary case.
          showGithubAlias: builtinForm && builtinForm.kind === 'github',
          githubAliasPatternValue: builtinDraft ? (builtinDraft.aliasPattern || '') : '', onGithubAliasPatternChange: e => this.updateBuiltinDraft({ aliasPattern: e.target.value }),
          githubAliasRepoValue: builtinDraft ? (builtinDraft.aliasRepo || '') : '', onGithubAliasRepoChange: e => this.updateBuiltinDraft({ aliasRepo: e.target.value }),
          githubAliasHasError: !!githubAliasError,
          githubAliasErrorText: githubAliasError,
          onSaveBuiltin: () => this.saveBuiltinForm(),
          onCancelBuiltin: () => this.cancelBuiltinForm(),
          // deleteConnectorSource is already fully generic (isBuiltin is
          // now "does a row exist", not a fixed-id special case) -- a
          // deleted builtin-kind row behaves exactly like a deleted
          // custom connector, same graceful "unreachable" degrade on any
          // field still pointing at it. Only shown when editing an
          // EXISTING instance (builtinForm.id set), same isEditing gate
          // the custom editor's own Delete link uses.
          isEditingBuiltin: !!(builtinForm && builtinForm.id),
          // deleteConnectorSource only resets the CUSTOM editor's own
          // slide state (connectorFormVisible/connectorFormOpen) --
          // harmless no-ops here, but it never touches builtinFormOpen,
          // so this modal needs its own explicit close too.
          onDeleteBuiltin: () => { if (builtinForm && builtinForm.id) { this.deleteConnectorSource(builtinForm.id); this.cancelBuiltinForm(); } },
          saveBuiltinButtonBg: canSaveBuiltin ? 'var(--accent-fill)' : 'var(--n28)', saveBuiltinButtonCursor: canSaveBuiltin ? 'pointer' : 'not-allowed',
          showAddSource: this.isTauriConnectorRuntime(),
          typePickerVisible: s.addSourceTypePickerOpen,
          onCloseTypePicker: () => this.closeAddSourceTypePicker(),
          typeOptions: [
            { kind: 'jira', logoKind: 'jira', name: 'Jira', glyph: 'J', color: col('blue').dot, blurb: 'Issue keys and browse URLs', onPick: () => this.openBuiltinSourceForm({ id: null, kind: 'jira' }) },
            { kind: 'github', logoKind: 'github', name: 'GitHub', glyph: 'G', color: col('gray').dot, blurb: 'Issue/PR URLs and owner/repo#123', onPick: () => this.openBuiltinSourceForm({ id: null, kind: 'github' }) },
            { kind: 'gitlab', logoKind: 'gitlab', name: 'GitLab', glyph: 'G', color: col('amber').dot, blurb: 'Issue and merge request URLs, gitlab.com or self-hosted', onPick: () => this.openBuiltinSourceForm({ id: null, kind: 'gitlab' }) },
            { kind: 'salesforce', logoKind: 'salesforce', name: 'Salesforce', glyph: 'S', color: col('teal').dot, blurb: 'Record Ids and Lightning URLs', onPick: () => this.openBuiltinSourceForm({ id: null, kind: 'salesforce' }) },
            { kind: 'blank', logoKind: '', name: 'Blank custom', glyph: '+', color: col('red').dot, blurb: 'Start from scratch', onPick: () => this.startConnectorFromTemplate('blank') }
          ],
          onAddClick: () => this.openAddSourceTypePicker(),
          formTitle: form && form.id ? 'Edit source' : 'Add a source',
          onCancel: () => this.cancelConnectorForm(),
          onSave: () => this.saveConnectorForm(),
          isEditing: !!(form && form.id),
          onDelete: () => { if (form && form.id) this.deleteConnectorSource(form.id); },
          saveButtonBg: canSave ? 'var(--accent-fill)' : 'var(--n28)', saveButtonCursor: canSave ? 'pointer' : 'not-allowed',
          nameValue: draft ? draft.name : '', onNameChange: e => this.updateConnectorDraft({ name: e.target.value }),
          glyphValue: draft ? draft.glyph : '', onGlyphChange: e => this.updateConnectorDraft({ glyph: e.target.value }),
          previewGlyph: draft ? (draft.glyph || (draft.name ? draft.name[0].toUpperCase() : '?')) : '?',
          previewColor: draft ? draft.color : col('gray').dot,
          swatches,
          credentialDraftValue: draft ? draft.credentialDraft : '', onCredentialChange: e => this.updateConnectorDraft({ credentialDraft: e.target.value }),
          credentialPlaceholder: (draft && draft.hasCredential) ? '•••••••••••••••• (unchanged)' : 'Paste your API key / token',
          patterns, onAddPattern: () => this.addConnectorPattern(),
          macroValue: draft ? draft.macro : '', onMacroChange: e => this.updateConnectorDraft({ macro: e.target.value }),
          linkTextTemplateValue: draft ? draft.linkTextTemplate : '', onLinkTextTemplateChange: e => this.updateConnectorDraft({ linkTextTemplate: e.target.value }),
          rootUrlValue: draft ? draft.rootUrl : '', onRootUrlChange: e => this.updateConnectorDraft({ rootUrl: e.target.value }),
          testIdValue: form ? form.testId : '', onTestIdChange: e => this.onConnectorTestIdChange(e.target.value),
          onRunTest: () => this.runConnectorTest(),
          runButtonLabel: form && form.testRunning ? 'Running…' : 'Run',
          runButtonBg: canRunTest ? 'var(--accent-fill)' : 'var(--n28)', runButtonCursor: canRunTest ? 'pointer' : 'not-allowed',
          testHasResult: !!testResult, testOk: testResult ? testResult.ok : false,
          testTitle: testResult ? (testResult.ok ? 'Shaped successfully' : 'Macro threw an error') : '',
          testTitleColor: testResult ? (testResult.ok ? col('green').fg : col('red').fg) : '',
          testBorderColor: testResult ? (testResult.ok ? col('green').dot : col('red').dot) : '',
          testBgColor: testResult ? (testResult.ok ? col('green').bg : col('red').bg) : '',
          testTextColor: testResult ? (testResult.ok ? col('green').fg : col('red').fg) : '',
          testOutputText: testResult ? testResult.output : '',
          testResolvedIdLabel: testResult ? (testResult.matchedPattern ? ('Pattern matched → testing with: ' + testResult.resolvedId) : ('No pattern matched — testing with the typed value as-is: ' + testResult.resolvedId)) : ''
        };
      })(),
      settingsIsNotifications: activeSettingsSectionId === 'notifications',
      settingsIsAiClients: activeSettingsSectionId === 'aiClients',
      aiClientsPanel: activeSettingsSectionId === 'aiClients' ? this.buildAiClientsSettingsPanel() : null,
      mentionNotificationsEnabled: s.mentionNotificationsEnabled,
      onToggleMentionNotifications: () => this.toggleMentionNotifications(),
      mentionToggleBorder: s.mentionNotificationsEnabled ? 'none' : '1.5px solid var(--n30)',
      mentionToggleBg: s.mentionNotificationsEnabled ? 'var(--accent-fill)' : 'transparent',
      mentionNotificationsUnsupported: s.notificationPermission === 'unsupported',
      mentionNotificationsFileOrigin: location.protocol === 'file:',
      mentionNotificationsBlocked: s.notificationPermission === 'denied' && location.protocol !== 'file:' && !(window.__TAURI__ && window.__TAURI__.notification),
      // Tauri has no per-site permission UI to send the user to -- "blocked"
      // there means the OS-level notification permission for the Wigwag app
      // itself was denied, fixed in System Settings (macOS)/Settings
      // (Windows)/notification settings (Linux), never "this page".
      mentionNotificationsBlockedTauri: s.notificationPermission === 'denied' && !!(window.__TAURI__ && window.__TAURI__.notification),
      installedAppVersion: s.installedAppVersion,
      canCheckForUpdates: this.isTauriUpdaterRuntime(),
      checkForUpdatesLabel: s.updateCheckState === 'checking' ? 'Checking\u2026' : s.updateCheckState === 'none' ? 'Up to date' : s.updateCheckState === 'error' ? 'Check failed' : s.updateCheckState === 'available' ? 'Update available' : 'Check for updates',
      onCheckForUpdatesClick: () => this.checkForUpdate(),
      connectorPickerMatches: s.connectorPickerOpen ? s.connectorPickerOpen.matches.map(m => ({
        glyph: m.connector.glyph, color: m.connector.color,
        // A bare "#123" disambiguated against one connector's own
        // multiple confirmed repos (Commit 3, tracker 1e557816) produces
        // several candidates that all share the same connector --
        // without the repo suffix here they'd render as identical rows
        // ("GitHub", "GitHub", ...) with no way to tell them apart.
        name: (m.connector.kind === 'github' && m.matchedId && m.matchedId.owner)
          ? m.connector.name + ' · ' + m.matchedId.owner + '/' + m.matchedId.repo
          : m.connector.name,
        // A kind-tagged match (github/jira/salesforce) carries no
        // glyph/color of its own (those are macro-connector-only
        // fields) -- logoKind names which real brand mark the template
        // should render instead, '' for a true macro connector.
        logoKind: m.connector.kind || '',
        // Same requireAttribution gate every other apply*LinkToField call
        // site goes through (the single-match path in commitEdit included)
        // -- a write triggered from the picker is still a write.
        onPick: () => this.requireAttribution(() => this.applyLinkToField(s.connectorPickerOpen.issueId, s.connectorPickerOpen.colId, m))
      })) : [],
      connectorPickerVisible: !!s.connectorPickerOpen,
      onDismissConnectorPicker: () => this.setState({ connectorPickerOpen: null }),
      updateAvailableBanner: (() => {
        if (s.updateDismissed) return null;
        if (s.updatePhase === 'downloading') return { titleLabel: 'Downloading update\u2026', statusLabel: "Wigwag will restart automatically once it's ready.", showActions: false };
        if (s.updatePhase === 'installing') return { titleLabel: 'Update downloaded', statusLabel: 'Restarting\u2026', showActions: false };
        if (s.updatePhase === 'error') return {
          titleLabel: 'Update failed',
          statusLabel: s.updateError || 'Something went wrong -- try again later.',
          showActions: true,
          actionLabel: 'Try again',
          onUpdateNow: () => this.checkForUpdate(),
          onDismiss: () => this.dismissUpdate()
        };
        if (s.updateCheckState === 'available' && s.updateInfo) {
          return {
            titleLabel: 'Wigwag ' + s.updateInfo.version + ' is available' + (s.installedAppVersion ? ' (you\u2019re on ' + s.installedAppVersion + ')' : ''),
            statusLabel: 'Update now, or keep working and update next time you restart.',
            showActions: true,
            actionLabel: 'Update & Restart',
            onUpdateNow: () => this.confirmUpdate(),
            onDismiss: () => this.dismissUpdate()
          };
        }
        return null;
      })(),
      onSendTestNotification: () => this.sendTestNotification(),
      testNotificationMessage: s.testNotificationResult === 'sent' ? ((window.__TAURI__ && window.__TAURI__.notification)
          ? 'Sent -- did a notification actually appear? If not, check your system\'s notification settings for Wigwag (System Settings on Mac, notification settings on Windows, or your desktop\'s notification daemon on Linux).'
          : 'Sent -- did a notification actually appear? If not, check your OS notification settings for this browser (System Settings on Mac, notification settings on Windows, or your desktop\'s notification daemon on Linux).')
        : s.testNotificationResult === 'denied' ? ((window.__TAURI__ && window.__TAURI__.notification)
          ? 'Notifications are blocked for Wigwag at the OS level -- allow them in your system\'s notification settings first.'
          : 'Notifications are blocked for this page in your browser -- allow them there first.')
        : s.testNotificationResult === 'unsupported' ? 'This browser does not support notifications.'
        : s.testNotificationResult === 'error' ? ('Failed to send: ' + (s.testNotificationError || 'unknown error')) : '',
      hasTestNotificationMessage: !!s.testNotificationResult,
      pushRelayUrl: s.pushRelayUrl,
      onPushRelayUrlChange: e => this.updateActiveIdentityField('pushRelayUrl', e.target.value, 'pushRelayUrl'),
      pushRelaySecret: s.pushRelaySecret,
      onPushRelaySecretChange: e => this.updateActiveIdentityField('pushRelaySecret', e.target.value, 'pushRelaySecret'),
      onEnablePushNotifications: () => this.enablePushNotifications(),
      pushNotificationsMessage: s.pushNotificationsStatus === 'subscribed' ? 'Subscribed -- this device should now receive push notifications for @mentions even when wigwag is closed, as long as push-relay.js keeps running somewhere.'
        : s.pushNotificationsStatus === 'subscribing' ? 'Subscribing…'
        : s.pushNotificationsStatus === 'error' ? ('Failed: ' + (s.pushNotificationsError || 'unknown error')) : '',
      hasPushNotificationsMessage: !!s.pushNotificationsStatus,
      onCloseSettings: () => this.setState({ settingsOpen: false }),
      identityDetail: {
        signing: (activeIdentity && activeIdentity.signingPublicKeyJwk && activeIdentity.signingPublicKeyJwk.x) || (activeIdentity && activeIdentity.signingPublicKeyJwk ? 'Generated in this browser' : 'None yet'),
        projectCountLabel: activeIdentity ? countLabel(projectCount(activeIdentity.id)) : '—',
        // Tracker 46b36422: replaces the old global "Download all
        // projects" Send-menu button, which bundled every local project
        // regardless of identity -- "you shouldn't send all your
        // projects" across an identity boundary that's meant to stay
        // strictly separate. Scoped to just this identity's own
        // projects instead, reachable only from its own Settings panel.
        onDownloadAllProjects: () => {
          if (!activeIdentity) return;
          if (projectCount(activeIdentity.id) === 0) { window.alert('This identity has no projects to download.'); return; }
          this.buildIdentityProjectsZip(activeIdentity.id)
            .then(zipBytes => this.downloadTextFile(zipBytes, this.sanitizeFilename(activeIdentity.label || 'identity') + ' - all projects.zip', 'application/zip'))
            .catch(err => window.alert('Could not build the all-projects download: ' + err.message));
        }
      },
      onExportCsv: () => this.downloadTextFile('\uFEFF' + this.buildCsvText(), this.exportFilename('csv'), 'text/csv'),
      onExportXlsx: () => this.buildXlsxBytes().then(bytes => this.downloadTextFile(bytes, this.exportFilename('xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')),
      // "Open a file instead..." lives INSIDE the Receive modal itself now
      // (tracker #143, dfb378b2) -- must close pasteMergeOpen (and clear
      // its draft) when triggering the file picker, or the modal stays
      // open underneath the native file-choose dialog and intercepts
      // every click once a file is actually processed (confirmed live:
      // a second Receive attempt after a dismissed "brand new project?"
      // confirm hung forever, blocked by the still-open overlay).
      onImportMergeClick: () => { this.setState({ pasteMergeOpen: false, pasteMergeDraft: '' }); const el = document.querySelector('[data-testid="merge-file-input"]'); if (el) el.click(); },
      onMergeFileChange: e => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (file) this.handleReceivedFile(file);
      },
      onPasteMergeDragOver: e => e.preventDefault(),
      onPasteMergeDrop: e => {
        e.preventDefault();
        Array.from((e.dataTransfer && e.dataTransfer.files) || []).forEach(f => this.handleReceivedFile(f));
      },
      receiveMediaResults: (s.receiveMediaResults || []).map(row => ({ ...row, showKeep: row.unmatched && !row.kept, onKeep: () => this.keepPendingMedia(row.hash) })),
      onTogglePasteMerge: () => { this._pendingMediaBytes = null; this.setState(st => ({ pasteMergeOpen: !st.pasteMergeOpen, pasteMergeDraft: '', receiveMediaResults: [] })); },
      pasteMergeOpen: s.pasteMergeOpen,
      pasteMergeDraft: s.pasteMergeDraft,
      onPasteMergeDraftChange: e => this.setState({ pasteMergeDraft: e.target.value }),
      onCancelPasteMerge: () => { this._pendingMediaBytes = null; this.setState({ pasteMergeOpen: false, pasteMergeDraft: '', receiveMediaResults: [] }); },
      // e.target === e.currentTarget means the mousedown landed on the
      // backdrop itself, not something inside the modal that bubbled up
      // -- so a drag-select starting inside the textarea and ending
      // outside it doesn't close the modal.
      onPasteMergeBackdrop: e => { if (e.target === e.currentTarget) { this._pendingMediaBytes = null; this.setState({ pasteMergeOpen: false, pasteMergeDraft: '', receiveMediaResults: [] }); } },
      onSubmitPasteMerge: () => {
        const text = this.state.pasteMergeDraft;
        this._pendingMediaBytes = null;
        this.setState({ pasteMergeOpen: false, pasteMergeDraft: '', receiveMediaResults: [] });
        // Tracker 728eeac8: the paste modal has no filename/extension to
        // go on, unlike the file-input path above -- looksLikeCsvText
        // sniffs it (a real JSONL line always parses as JSON; a CSV
        // header row essentially never does).
        if (looksLikeCsvText(text)) { this.openCsvImportReview(text); return; }
        const parsed = this.parseJsonl(text);
        this.classifyIngestProvenance(text).then(result => {
          const inboundInfo = { exportedBy: result.envelope ? result.envelope.exported_by : '', exportedAt: result.envelope ? result.envelope.exported_at : null, provenance: result.provenance, fingerprint: result.fingerprint, envelope: result.envelope };
          this.handleApplyUpdateParsed(parsed, 'Pasted update', inboundInfo);
        });
      },
      exportMenuOpen: s.exportMenuOpen,
      widgetExportMenuAnchorStyle: 'position:fixed; top:' + (s.exportMenuAnchorTopPx || 0) + 'px; right:' + (s.exportMenuAnchorRightPx || 0) + 'px;',
      toggleExportMenu: e => {
        clearTimeout(this._sendCopiedTimer);
        const isOpen = s.exportMenuOpen;
        let anchorRightPx = 0, anchorTopPx = 0;
        if (!isOpen && ROOM_MODE_CAPABILITIES && e && e.currentTarget && e.currentTarget.getBoundingClientRect) {
          const rect = e.currentTarget.getBoundingClientRect();
          anchorRightPx = window.innerWidth - rect.right;
          anchorTopPx = rect.bottom + 6;
        }
        this.setState(st => ({ exportMenuOpen: !st.exportMenuOpen, sendCopied: false, exportMenuAnchorRightPx: anchorRightPx, exportMenuAnchorTopPx: anchorTopPx }));
      },
      onExportJsonl: () => { this.buildSignedExportText('full').then(text => this.downloadTextFile(text, this.exportFilename(), 'application/x-jsonl')); this.setState({ exportMenuOpen: false }); },
      onExportJsonlSquashed: () => { this.buildSignedExportText('squashed').then(text => this.downloadTextFile(text, this.exportFilename(), 'application/x-jsonl')); this.setState({ exportMenuOpen: false }); },
      onCopyToClipboard: () => {
        clearTimeout(this._sendCopiedTimer);
        this.buildSignedExportText('full')
          .then(text => this.writeToClipboard(text))
          .then(() => {
            this.setState({ sendCopied: true });
            this._sendCopiedTimer = setTimeout(() => this.setState({ sendCopied: false, exportMenuOpen: false }), 1100);
          })
          .catch(() => {});
      },
      sendCopyDone: !!s.sendCopied,
      sendCopyNotDone: !s.sendCopied,
      sendCopyTitle: s.sendCopied ? 'Copied to clipboard' : 'Copy to clipboard',
      sendCopyTitleColor: s.sendCopied ? 'var(--accent-ink)' : 'inherit',
      onExportHtml: () => {
        this.setState({ exportMenuOpen: false });
        this.buildHtmlExport()
          .then(html => this.downloadTextFile(html, this.exportFilename('html'), 'text/html'))
          .catch(err => window.alert('Could not build the HTML export: ' + err.message));
      },
      onToggleSendMediaByHash: e => this.toggleSendMediaByHash(e),
      sendMediaByHash: (() => {
        if (!s.sendMediaByHashOpen) return { open: false };
        const result = this.sendMediaByHashResult();
        return {
          open: true,
          style: 'position:fixed; left:' + s.sendMediaByHashAnchorLeft + 'px; top:' + s.sendMediaByHashAnchorTopPx + 'px;',
          draft: s.sendMediaByHashDraft,
          onDraftChange: e => this.setState({ sendMediaByHashDraft: e.target.value }),
          found: !!(result && result.found),
          showNotFound: !!(result && !result.found),
          name: result && result.found ? result.name : '', size: result && result.found ? result.size : '',
          context: result && result.found ? result.context : '',
          onReveal: result && result.found ? (() => this.revealMediaInFolder(result.hash)) : (() => {})
        };
      })(),
      sourceView: s.sourceViewOpen,
      notSourceView: !s.sourceViewOpen,
      toggleSourceView: this.toggleSourceView,
      closeSourceView: this.closeSourceView,
      stopClick: this.stopClick,
      copySource: this.copySource,
      copyLabel: s.copyLabel,
      sourceFilename: s.sourceViewOpen ? this.exportFilename() : '',
      sourceSizeLabel: s.sourceViewOpen ? humanFileSize(new Blob([this.buildSourceText('full')]).size) : '',
      sourcePretty: s.sourceViewOpen ? this.prettySourceNodes() : null,
      onSourceCopy: this.onSourceCopy,
      filterQuery: s.filterQuery,
      // Tracker e8b52997: the FIELD-name suggestion list (Issue/Status/
      // Type/...) no longer pops open just from typing free text on the
      // desktop filter bar -- only the new "+ Field" button does that
      // now (see onOpenFilterFieldPicker below). A recognized "Label:"
      // prefix's own VALUE suggestions are a narrower, different kind of
      // autocomplete (the user has already committed to filtering by a
      // specific field) and keep auto-opening exactly as before, same
      // as continuing to type while the field panel is ALREADY open
      // (via the button) still live-narrows it -- this only gates the
      // panel's own OPENING trigger, not whether it tracks what's typed
      // once visible. Room/widget mode (no room for a separate button
      // in that compact UI, and out of this fix's own scope -- the
      // handoff spec is specifically about 'Issue Tracker.dc.html''s
      // filter-input, not the widget's) keeps the original always-
      // auto-open behavior unchanged.
      onFilterChange: e => {
        const filterQuery = e.target.value;
        this.setState(s2 => {
          const base = { filterQuery, jumpDismissed: false, jumpActiveIndex: 0, filterSuggestActiveIndex: 0 };
          if (ROOM_MODE_CAPABILITIES) return { ...base, filterSuggestDismissed: false };
          if (!s2.filterSuggestDismissed) return base; // already open -- recomputes fresh from filterQuery either way
          const suggest = computeFilterSuggestions(filterQuery, s2.fieldDefs);
          return { ...base, filterSuggestDismissed: suggest.mode !== 'value' };
        });
      },
      onFilterFocus: e => {
        let anchorLeft = 0, anchorTopPx = 0;
        // Anchor off the visibly-bordered wrap, not the bare (border:none)
        // input inside it -- the wrap's own padding otherwise puts the
        // input's rect several px above the wrap's real bottom border.
        const wrapEl = e && e.currentTarget && e.currentTarget.closest('[data-testid="filter-input-wrap"], [data-testid="widget-filter-field"]');
        if (wrapEl && wrapEl.getBoundingClientRect) {
          const a = this.computeAnchor(wrapEl, 280);
          anchorLeft = a.left; anchorTopPx = a.bottom + 3;
        }
        // Desktop: focusing the box no longer opens the field panel on
        // its own either (same tracker e8b52997 change as onFilterChange
        // above) -- still updates the anchor though, so it's correctly
        // positioned relative to the INPUT the moment VALUE-mode
        // suggestions (or a still-open field panel) actually need it.
        // Room/widget mode keeps today's behavior.
        const patch = { filterSuggestAnchorLeft: anchorLeft, filterSuggestAnchorTopPx: anchorTopPx };
        if (ROOM_MODE_CAPABILITIES) patch.filterSuggestDismissed = false;
        this.setState(patch);
      },
      // Tracker e8b52997: the one new way to reach the FIELD-name list on
      // desktop. Closes out whatever's mid-typed in the current token
      // (a trailing space, same mechanic commitFilterSuggestion already
      // relies on) so computeFilterSuggestions' own "emptyToken" branch
      // shows the FULL field list, same as focusing an empty box used
      // to -- then opens the panel anchored to the BUTTON itself, not
      // the input. Refocuses the input first (synchronously fires
      // onFilterFocus, which no longer opens anything but still resets
      // the anchor to the INPUT's position) so the real, authoritative
      // anchor/open state set below -- relative to the BUTTON -- always
      // has the last word, same precedent selectFilterSuggestion's own
      // refocus-then-setState ordering already established.
      onOpenFilterFieldPicker: e => {
        const btnEl = e && e.currentTarget;
        const input = document.querySelector('[data-testid="filter-input"]');
        if (input) input.focus();
        let anchorLeft = 0, anchorTopPx = 0;
        if (btnEl && btnEl.getBoundingClientRect) {
          const a = this.computeAnchor(btnEl, 280);
          anchorLeft = a.left; anchorTopPx = a.bottom + 3;
        }
        this.setState(s2 => ({
          filterQuery: (!s2.filterQuery || /\s$/.test(s2.filterQuery)) ? s2.filterQuery : s2.filterQuery + ' ',
          filterSuggestDismissed: false, filterSuggestActiveIndex: 0,
          filterSuggestAnchorLeft: anchorLeft, filterSuggestAnchorTopPx: anchorTopPx
        }));
      },
      onFilterKeyDown: this.onFilterKeyDown,
      hasFilterQuery: !!s.filterQuery.trim(),
      onClearFilterQuery: () => this.setState({ filterQuery: '' }),
      widgetFilterOpen: s.widgetFilterOpen,
      onOpenWidgetFilter: this.onOpenWidgetFilter,
      onWidgetFilterKeyDown: this.onWidgetFilterKeyDown,
      onWidgetFilterBlur: this.onWidgetFilterBlur,
      onClearWidgetFilter: this.onClearWidgetFilter,
      // Shared no-op mousedown suppressor -- see the widget-filter-clear-btn
      // and filter-suggest-row incident notes above for why this matters.
      onSuppressMouseDown: e => e.preventDefault(),
      widgetFilterCountLabel: visibleIssueCount + ' of ' + s.issues.filter(i => !i.deleted).length,
      widgetFunnelColor: s.filterQuery.trim() ? '#3b5bdb' : 'var(--text-strong)',
      widgetFunnelBg: s.filterQuery.trim() ? '#e6ebfb' : 'transparent',
      widgetFunnelFill: s.filterQuery.trim() ? 'currentColor' : 'none',
      widgetToolbarPillClass: s.widgetFilterOpen ? 'wigwag-toolbar-forced-compact' : '',
      filterSuggestOpen: filterSuggestOpen && (!ROOM_MODE_CAPABILITIES || s.widgetFilterOpen), filterSuggestItems, filterSuggestIsValue: filterSuggest.mode === 'value',
      filterSuggestPopoverStyle: 'position:fixed; left:' + s.filterSuggestAnchorLeft + 'px; top:' + s.filterSuggestAnchorTopPx + 'px;',
      onTableScroll: (e) => {
        const el = e.currentTarget;
        if (el._lastScrollTop === el.scrollTop) return;
        el._lastScrollTop = el.scrollTop;
        this.measureTableOverflow();
      },
      onKanbanColScroll: (e) => {
        const el = e.currentTarget;
        if (el._lastScrollTop === el.scrollTop) return;
        el._lastScrollTop = el.scrollTop;
        this.measureKanbanOverflow();
      },
      rowsBelow: s.rowsBelow || 0,
      rowsBelowVisible: (s.rowsBelow || 0) > 0 && (s.rowsFitting || 0) >= 3,
      rowsBelowLabel: (s.rowsBelow || 0) === 1 ? '1 more below' : (s.rowsBelow || 0) + ' more below',
      onJumpToTableEnd: () => this.scrollTableToEnd(),
      addFieldOpen: s.addFieldOpen,
      toggleAddField: e => this.toggleAddField(e),
      addFieldPopoverStyle: 'position:fixed; left:' + s.addFieldAnchorLeft + 'px; max-height:' + s.addFieldMaxHeightPx + 'px; overflow-y:auto; ' +
        (s.addFieldOpenUpward ? ('bottom:' + s.addFieldAnchorBottomPx + 'px;') : ('top:' + s.addFieldAnchorTopPx + 'px;')),
      hasHiddenFields: s.hiddenFieldIds.length > 0,
      hiddenFields: s.hiddenFieldIds.map(id => ({ label: fieldDefs[id] ? fieldDefs[id].label : id, onShow: () => this.showField(id) })),
      newFieldName: s.newFieldName,
      onNewFieldNameChange: e => this.setState({ newFieldName: e.target.value }),
      newFieldType: s.newFieldType,
      onNewFieldTypeChange: e => this.setState({ newFieldType: e.target.value }),
      submitNewField: this.submitNewField,
      titleMenuOpen: s.openColMenuId === TITLE_COL_ID,
      onToggleTitleMenu: e => this.toggleColMenu(TITLE_COL_ID, e),
      titleMenuStyle: 'position:fixed; left:' + s.colMenuAnchorLeft + 'px; max-height:' + s.colMenuMaxHeightPx + 'px; overflow-y:auto; ' + (s.colMenuOpenUpward ? ('bottom:' + s.colMenuAnchorBottomPx + 'px;') : ('top:' + s.colMenuAnchorTopPx + 'px;')),
      titleIsSortAsc: s.sort.colId === 'title' && s.sort.dir === 'asc',
      titleIsSortDesc: s.sort.colId === 'title' && s.sort.dir === 'desc',
      onTitleSortAsc: () => (s.sort.colId === 'title' && s.sort.dir === 'asc') ? this.clearSort() : this.sortBy('title', 'asc'),
      onTitleSortDesc: () => (s.sort.colId === 'title' && s.sort.dir === 'desc') ? this.clearSort() : this.sortBy('title', 'desc'),
      columns, headerSegments, rows, cellPadding, titleCellPadding, titleHeaderPadding, totalWidth, titleWidth,
      isTableView, isKanbanView, groupByLabel, kanbanColumns, kanbanBoardPadding, kanbanColBodyPadding,
      onClearGroupBy: () => this.clearGroupBy(),
      isSelecting, selectionCount: s.selectedIssueIds.length, visibleIssueCount,
      headerChecked: headerAllSelected, headerIndeterminate: headerSomeSelected,
      headerCheckboxBorder: (headerAllSelected || headerSomeSelected) ? 'none' : '1.5px solid var(--n30)',
      headerCheckboxBg: (headerAllSelected || headerSomeSelected) ? 'var(--accent-fill)' : 'transparent',
      // Widget-only: narrower gutter + smaller checkbox nudge lines the
      // checkbox up with the logo mark and "Issue" up with the project
      // title (live-reported, measured against real coordinates) --
      // desktop keeps its own separate gutter width.
      gutterWidth: ROOM_MODE_CAPABILITIES ? 36 : 56,
      // Desktop nudge bumped 8px->12px (live-reported, Tom): the first
      // column's own left padding (cellPaddingForWidth, 12px) meant the
      // gap to its right read wider than the gap to the checkbox's left
      // even though the checkbox itself sits centered in the gutter --
      // 12px is the exact value that equalizes both (checked against
      // real coordinates in tests/row-selection.spec.js).
      gutterCheckboxMarginLeft: ROOM_MODE_CAPABILITIES ? '3px' : '12px',
      // Row drag grip hit area (handoff 2a: 20x28 at left:3px). The
      // widget's 36px gutter has no room for that beside the checkbox --
      // it would sit on top of it and steal its clicks -- so there the
      // grip takes only the strip left of the checkbox.
      gripHitStyle: ROOM_MODE_CAPABILITIES ? 'left:0; width:11px;' : 'left:3px; width:20px;',
      onToggleHeaderCheckbox: () => this.toggleHeaderCheckbox(),
      onClearSelection: () => this.setState({ selectedIssueIds: [] }),
      bulkBar: this.buildBulkBar(s, fieldDefs, isSelecting),
      refreshProgress: this.buildRefreshProgressView(s.refreshJobs[s.projectId]),
      headerJobChip: this.buildHeaderJobChip(s),
      aiGlobalPill: this.buildAiGlobalPill(),
      aiProjectPill: this.buildAiProjectPill(),
      onGotoAiClientsSettings: () => { this.closeProjectNotes(); this.setState({ settingsOpen: true, settingsSection: 'aiClients' }); },
      statusBarOverflowOpen: s.statusBarOverflowOpen,
      onToggleStatusBarOverflow: () => this.setState(st => ({ statusBarOverflowOpen: !st.statusBarOverflowOpen })),
      statusBarRowFits: s.statusBarRowFits, statusBarRowOpacity: s.statusBarRowFits ? 1 : 0, statusBarRowPointerEvents: s.statusBarRowFits ? 'auto' : 'none',
      viewSourceSep: !!(s.githubRepo && s.githubRepo.includes('/')),
      appVersionLabel: s.installedAppVersion ? ('App ' + s.installedAppVersion + ((!this.isTauriUpdaterRuntime() || s.updateCheckState === 'none') ? '' : (' \u00b7 ' + (s.updateCheckState === 'checking' ? 'Checking\u2026' : s.updateCheckState === 'error' ? 'Check failed' : s.updateCheckState === 'available' ? 'Update available' : 'Check for updates')))) : '',
      isTauriWindowedRuntime: this.isTauriWindowedRuntime(),
      showMacTrafficLightSpacer: this.isTauriWindowedRuntime() && this.isTauriMacOS(),
      showCustomWindowControls: this.isTauriWindowedRuntime() && !this.isTauriMacOS(),
      onWindowMinimize: this.onWindowMinimize, onWindowToggleMaximize: this.onWindowToggleMaximize, onWindowClose: this.onWindowClose,
      tier2VerticalPadding: this.isTauriWindowedRuntime() ? '8px' : '20px',
      onStartResizeTitle: e => this.startColumnResize('title', 300, e),
      titleWrap: !!s.columnWrap.title,
      onToggleTitleWrap: () => this.toggleColumnWrap('title'),
      onToggleTitleFreeze: () => this.toggleFreeze(TITLE_COL_ID),
      titleIsFrozenHere: freezeColId === TITLE_COL_ID,
      isFrozenActive,
      // Each corner radius is its own single-token hole (never a multi-token
      // shorthand, never the literal word 'none') -- both forms intermittently
      // failed to resolve in this runtime, especially for the last item of a
      // looped list, which is what caused the "still broken" corners.
      tableRadius: ROOM_MODE_CAPABILITIES ? '0px' : (isFrozenActive ? '0px' : '0px 0px 8px 8px'),
      // The gutter's own border-left and the last row's own border-bottom already
      // draw the frozen block's edges (accent) -- keeping the table's own left/
      // bottom border too would put a second, normal-coloured line right beside them.
      tableBorderLeftOuter: ROOM_MODE_CAPABILITIES ? 'none' : (isFrozenActive ? '1px solid var(--surface)' : '1px solid var(--n34)'),
      tableBorderBottom: ROOM_MODE_CAPABILITIES ? 'none' : (isFrozenActive ? '1px solid var(--surface)' : '1px solid var(--n34)'),
      tableBorderRight: ROOM_MODE_CAPABILITIES ? 'none' : '1px solid var(--n34)',
      tableCardMargin: ROOM_MODE_CAPABILITIES ? '0' : ('0 28px ' + (s.tableOverflow ? '14px' : '0px') + ' ' + (isFrozenActive ? '-1px' : '28px')),
      headerRowBg: 'var(--surface-header)',
      tableCornerBorder: ROOM_MODE_CAPABILITIES ? 'none' : '1px solid var(--n34)',
      tableRegionInset: isFrozenActive ? 'padding-left:28px;' : '',
      // Tracker 0ff73acf: a short table stays content-height everywhere
      // EXCEPT the real Tauri window, where Tom wants the add-item bar
      // anchored to the bottom -- "it feels natural for a webpage to end
      // high up the page, but for a native window it feels unnatural."
      tableRegionFlex: this.isTauriWindowedRuntime() ? '1' : '0 1 auto',
      // Padding the scroll container by 1px (and pulling the content wrapper's
      // own margin in by the same 1px to net zero visually) keeps the sticky
      // frozen columns permanently past their "just became stuck" threshold --
      // even at scrollLeft:0 -- instead of sitting exactly on it, which is what
      // caused a 1px jump the moment scrolling started (a discrete browser
      // rounding difference between unstuck/static and stuck/sticky layout).
      tableScrollWrapPad: isFrozenActive ? 'padding-left:1px;' : '',
      tableInnerMarginLeftAdj: isFrozenActive ? '-1px' : '28px',
      showFreezePill: isFrozenActive && isTableView,
      // Manual row order (tracker 1e575643): the toolbar always names the
      // current row order in table view -- "Manual order" when unsorted,
      // so people learn the order is theirs to set, or "Sorted by X ↑ ✕",
      // a one-click way back to manual order (today a sort otherwise
      // shows only as an arrow in one column header).
      showManualOrderChip: isTableView && !s.sort.colId,
      showSortedChip: isTableView && !!s.sort.colId,
      sortedByLabel: s.sort.colId ? ((s.sort.colId === 'title' ? (fieldDefs.title && fieldDefs.title.label) || 'Title' : (fieldDefs[s.sort.colId] && fieldDefs[s.sort.colId].label)) || '') : '',
      sortedByArrow: s.sort.dir === 'desc' ? '↓' : '↑',
      onClearSortChip: () => this.clearSort(),
      rowMoveAnnouncement: s.rowMoveAnnouncement || '',
      ...this.rowDragRenderProps(),
      showHiddenByColumnFiltersHint: isTableView && hiddenByColumnFiltersIssues.length > 0,
      hiddenByColumnFiltersLabel: hiddenByColumnFiltersIssues.length + ' match' + (hiddenByColumnFiltersIssues.length === 1 ? '' : 'es') + ' hidden by column filters' + (hiddenByColumnFiltersFellBackToDimmed ? ' (shown faded below)' : ''),
      onClearAllColumnFilters: () => this.clearAllColumnFilters(),
      freezeLabel: freezeColId === TITLE_COL_ID ? 'Issue' : (freezeColId && fieldDefs[freezeColId] ? fieldDefs[freezeColId].label : ''),
      onClearFreeze: () => this.clearFreeze(),
      moreBelowBottom: ROOM_MODE_CAPABILITIES ? '32px' : '-5px',
      appRootHeightStyle: ROOM_MODE_CAPABILITIES
        ? ('height:100vh; min-height:' + (44 + 32 + 68 + 44) + 'px; overflow:hidden; box-sizing:border-box; border:1px solid var(--n34); border-radius:10px;')
        : 'height:100vh; overflow:hidden;',
      showDesktopAddItem: !isSelecting && !ROOM_MODE_CAPABILITIES,
      showDesktopBulkBar: isSelecting && !ROOM_MODE_CAPABILITIES && !(s.refreshJobs[s.projectId] && s.refreshJobs[s.projectId].status === 'fetching'),
      showDesktopRefreshProgress: isSelecting && !ROOM_MODE_CAPABILITIES && !!(s.refreshJobs[s.projectId] && s.refreshJobs[s.projectId].status === 'fetching'),
      addItemTextIndent: (titleWidth < 90) ? '6px' : '12px',
      tableScrollWrapBg: ROOM_MODE_CAPABILITIES ? 'var(--n33)' : 'transparent',
      addItemShortcutHint: /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '') ? '⌃ Space' : 'Ctrl Space',
      gutterHeaderStickyStyle: gutterStickyStyle(true, ''),
      headerRowBorderTop: ROOM_MODE_CAPABILITIES ? 'none' : (isFrozenActive ? 'none' : '1px solid var(--n34)'),
      headerRowBorderBottom: ROOM_MODE_CAPABILITIES ? '1px solid var(--n28)' : '1px solid var(--n15)',
      headerRadius: ROOM_MODE_CAPABILITIES ? '0px' : (isFrozenActive ? '0px' : (issues.length === 0 ? '8px' : '8px 8px 0px 0px')),
      headerGutterRadius: ROOM_MODE_CAPABILITIES ? '0px' : (isFrozenActive ? '0px' : (issues.length === 0 ? '8px 0px 0px 8px' : '8px 0px 0px 0px')),
      tableOverflow: s.tableOverflow,
      tableBottomSpacer: s.tableOverflow ? '14px' : '0px',
      addIssue: this.addIssue,
      addItemOpen: s.addItemOpen,
      addItemCollapsed: !s.addItemOpen,
      addItemDraft: s.addItemDraft,
      addItemBorderColor: s.addItemOpen ? 'var(--c54)' : 'var(--n34)',
      addItemCursor: s.addItemOpen ? 'text' : 'pointer',
      onAddItemBoxClick: this.onAddItemBoxClick,
      onAddItemPlusClick: this.onAddItemPlusClick,
      onAddItemDraftChange: e => this.setState({ addItemDraft: e.target.value }),
      onAddItemKeyDown: this.onAddItemKeyDown,
      onAddItemBlur: this.onAddItemBlur,
      onAddItemPaste: this.onAddItemPaste,
      addItemNativePlaceholder: this.addItemNativePlaceholder(),
      addItemShowPlaceholderOverlay: this.isTauriConnectorRuntime() && !s.addItemDraft.trim(),
      addItemPlaceholderLead: (this.addItemPlaceholderVariants()[s.addItemPlaceholderVariantIdx] || this.addItemPlaceholderVariants()[0]).lead,
      addItemPlaceholderMutedPrefix: (this.addItemPlaceholderVariants()[s.addItemPlaceholderVariantIdx] || this.addItemPlaceholderVariants()[0]).mutedPrefix,
      addItemPlaceholderLinkText: (this.addItemPlaceholderVariants()[s.addItemPlaceholderVariantIdx] || this.addItemPlaceholderVariants()[0]).linkText,
      onAddItemPlaceholderLinkClick: this.onAddItemPlaceholderLinkClick,
      onAddItemPlaceholderLinkMouseDown: this.onAddItemPlaceholderLinkMouseDown,
      // The mobile add-item sheet's own static caption under the textarea
      // (pre-existing, independent of this feature) always repeated the
      // same generic text regardless of draft content -- in Tauri it
      // would now sit directly below the new dynamic overlay showing a
      // different, connector-aware hint, so it's suppressed there rather
      // than show two conflicting hints at once.
      addItemCaptionHidden: this.isTauriConnectorRuntime(),
      bulkPaste: this.buildBulkPasteViewModel(s),
      bulkSummaryOpen: s.bulkSummaryOpen,
      onToggleBulkSummaryPopover: this.toggleBulkSummaryPopover,
      bulkSummaryPopoverStyle: 'position:fixed; left:' + s.bulkSummaryAnchorLeft + 'px; max-height:' + s.bulkSummaryMaxHeightPx + 'px; overflow-y:auto; ' + (s.bulkSummaryOpenUpward ? ('bottom:' + s.bulkSummaryAnchorBottomPx + 'px;') : ('top:' + s.bulkSummaryAnchorTopPx + 'px;')),
      fieldEditor, closeFieldEditor: this.closeFieldEditor,
      ruleBuilder: this.ruleBuilderVals(), closeRuleBuilder: this.closeRuleBuilder,
      slideOver, closeSlideOver: this.closeSlideOver,
      foreignSlideOver: this.buildForeignSlideOverVals(),
      newCommentDraft: s.newCommentDraft,
      onNewCommentChange: e => this.setState({ newCommentDraft: e.target.value }),
      onNewCommentPaste: e => this.handleCommentComposerPaste(e, v => this.setState({ newCommentDraft: v })),
      onCommentKeyDown: e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); this.addComment(); } },
      addComment: this.addComment,
      // Media attachments (e16588b6): paperclip + drag-drop onto the
      // composer, Tauri-only -- shown regardless of runtime (same as
      // every other always-visible affordance here), attachFileToComment
      // itself is what gates on isTauriConnectorRuntime.
      onCommentAttachClick: () => this.onCommentAttachClick(),
      onCommentAttachInputChange: e => this.onCommentAttachInputChange(e),
      onCommentDragOver: e => this.onCommentDragOver(e),
      onCommentDrop: e => this.onCommentDrop(e),
      editCommentDraft: s.editCommentDraft,
      onEditCommentDraftChange: e => this.setState({ editCommentDraft: e.target.value }),
      onEditCommentPaste: e => this.handleMarkdownLinkPaste(e, v => this.setState({ editCommentDraft: v })),
      onEditCommentKeyDown: e => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); this.saveEditComment(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.cancelEditComment(); }
      },
      saveEditComment: this.saveEditComment,
      cancelEditComment: this.cancelEditComment,
      note,
      closeProjectNotes: this.closeProjectNotes,
      onToggleNotes: () => this.toggleProjectNotes(),
      notesButtonColor: s.projectNotesOpen ? 'var(--n48)' : 'var(--text-strong)'
    };
  }
}
