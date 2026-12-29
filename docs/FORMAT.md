# Tracker file format (v1)

> **The per-issue JSONL shape described below (the `issue` line:
> `history`, `commentStreams`, `num`, flat field-tagged entries) is
> SUPERSEDED.** `formatVersion` is now `2` (tracker issue 3212e2ff) —
> an issue's own history moved from one flat array to a per-field
> `fields` map (`issue.fields[colId].history`), `num`/`commentStreams`/
> `fetchedVia`/`matchedId`/`origin`/per-entry `text` are gone, and
> every linked-field value (GitHub/Jira/Salesforce/custom connector/
> wigwag-internal alike) unified onto one `{title, href}` shape. See
> `docs/FORMAT_V2.md` for the current, authoritative per-issue shape.
> Everything else in THIS document — the `fields`-type schema line,
> project-level history, Matrix room backing, the merge algorithm,
> export modes — still describes real, mostly-unchanged behavior, but
> has not yet been individually re-audited line-by-line against the v2
> implementation; treat any example JSON showing an `issue` line's own
> internals as v1-shaped and outdated, cross-check against the real
> code for anything load-bearing.
>
> This document describes the format actually shipped by
> `wigwag.html` — the single bundled app that is now
> the real thing. An earlier prototype (a separate `schema/tracker.schema.json`
> and multi-file `app/`) explored a fuller lamport-clock event-sourcing
> design; most of it (vector-clock-free pairwise merge, full-vs-squashed
> export) carried over in spirit, but the concrete shapes below are what's
> actually implemented, and that old schema predated both the identity/
> signing work and the event-sourcing rework (see "History is the sole
> source of truth" below) entirely. It's been retired (repo-root `.junk/`,
> untracked) rather than kept around half-relevant — this file is current.

A tracker is a single JSONL file (saved as `.wigwag`, the extension the
desktop app opens; `.jsonl` and `.txt` are read too): one JSON object per line,
newline-delimited. No indentation-sensitive structure, so it diffs
predictably line-by-line in git, and travels intact as an email attachment
or Dropbox file.

Every line has a `type` discriminator:

- `fields` — exactly one per file, first line. Carries the milestone's own
  metadata alongside the schema and its own append-only history:
  `{ type: 'fields', formatVersion, generator, fields: {...fieldDefs}, projectHistory, id, name, projectNotes, projectComments }`.
  `id`/`name` identify the milestone this file represents (see
  "Milestones" below); `projectNotes` (a markdown string) and
  `projectComments` (array of `{author, email, time, text, sortKey}`) are
  milestone-level, not per-issue — see "Project notes & comments" below.
  All of these are optional on the way in (an older or hand-written file
  without them still parses fine) and omitted on the way out when empty,
  so a file with no notes/comments doesn't carry empty placeholders.
  `columnOrder` may still be present on an *incoming* file for backward
  compatibility with older exports, but is never written by the app
  anymore — column order is cosmetic, see below.
  `formatVersion` (a plain integer, currently `1`) is the single source of
  truth for this document's own `v1` header and the app's own footer
  ("Format v1") alike — one number, everywhere, so they can't drift out
  of sync with each other. It only changes when the JSONL *shape* itself
  changes in a way real migration code needs to branch on
  (`if (formatVersion >= 2)`). `generator` (currently always `'wigwag'`)
  identifies which tool wrote the file, so a hand-authored or
  third-party-written file can be told apart from a real export. Both are
  absent on files written before this was added, and optional on the way
  in for exactly that reason.
- `issue` — one per tracked issue, any order:
  `{ type: 'issue', id, num, commentStreams, history }`. `id` is always a UUID
  for anything the app itself writes, and is the sole identifier — it's
  what routing, `findIssue()`, and the slide-over's own short `#XXXXXXXX`
  reference (its first 8 characters) all use; an earlier version of the
  format carried a second, independently-random `uid` used only for that
  short reference, which meant the number shown on screen could never be
  correlated with the id in a URL. `uid` is no longer written; an
  incoming file that still has one has it silently ignored, not migrated.
  A non-UUID `id` (e.g. old hand-authored fixtures using short ids like
  `"i1"`) is out of scope, not specially handled. Note what's *absent*
  otherwise: no `values`, no `fieldRefs` — see the next section.

## History is the sole source of truth

There is no separate materialized-vs-event-log split for issue data.
`values` (a field's current value) and `fieldRefs` (GitHub/Jira/Salesforce link
metadata) are not stored or exported at all — they're derived fresh,
every time, from `history`, the append-only log, the same way
`fieldDefs` (below) is derived from `fields`' own log. This is
deliberate: two copies of a document can only diverge in ways that are
*visible and mergeable* (more history entries) rather than in ways that
are silent (a `values` object someone hand-edited, or that drifted from
its own history through a bug). A history entry looks like:

```json
{
  "id": "h_m5x2k1_ab12cd",
  "time": "Aug 3, 2:14pm",
  "actor": "tom",
  "email": "tom@example.com",
  "text": "Mitigation set to \"Root cause identified\"",
  "field": "mitigation",
  "value": "Root cause identified",
  "origin": "authored",
  "sortKey": 1738594440000,
  "sig": "base64…",
  "pubKey": { "kty": "EC", "crv": "P-256", "x": "…", "y": "…" }
}
```

(On disk, a signed entry more commonly carries `keyRef` instead of an
inline `pubKey` — see "The `keys` registry" under "Identity and signing"
below. Both forms mean the same thing once parsed.)

`field`/`value` are only present on entries that represent an actual field
mutation — narrative-only entries (issue creation, a merge's "added from
import" note) omit them. For a text/issue-type field that's linked to
GitHub, Jira, or Salesforce, the same entry additionally carries a `fieldRef` with the
link metadata (see "Field provenance" below) — so a field's value and its
link travel together on one entry, not as two separately-maintained
pieces of state. Comment-stream fields (see "Comment stream fields" below)
live in a separate `commentStreams` map, one array per such field, keyed by
field id — an `{ id, author, time, text, sortKey }` per entry. Comment-stream
entries are never contested on merge, only ever unioned, independently per
field.

**Deriving a field's current value**: scan `history` for entries with that
`field`, take the one with the highest `sortKey`, use its `value`. A field
with no matching entry at all falls back to a type-appropriate default
(`''` for text/issue, `null` for select/date, `[]` for multiselect) — the
same fallback a brand-new field gets before anyone's ever touched it.
Deriving `fieldRefs[colId]` works the same way but only considers entries
that explicitly carry a `fieldRef` key (a plain-text edit over a
previously-linked field logs `fieldRef: null` to correctly clear a stale
link, rather than being silently skipped by the derivation).

### Migrating older, values-shaped data

Data written before this change (or arriving from an older export, an
import, a paste, or a GitHub pull) may have real `values`/`fieldRefs` with
gaps in `history` that don't fully reconstruct them. On load, any field
with a real stored value but no history entry for it gets one synthesized
entry backfilled in, tagged `origin: "legacy-backfill"` — this is what
makes old data resolve correctly under derivation without a one-time
destructive rewrite. Backfilled entries are excluded from the
user-facing Activity timeline (they're migration bookkeeping, not
something that actually happened) but do participate in derivation like
any other entry. The same treatment applies independently for a field
that already has *value* history but predates `fieldRef` tracking (an
issue linked to GitHub before this shipped) — its link metadata gets its
own backfill entry (value-less, ref-only) so the link isn't silently lost
just because the field already "has history" in the narrower sense.

## Milestones: one file is one milestone, an installation holds many

The app manages multiple independent tracker documents ("milestones") per
browser, each with its own id, name, schema, issues, and project
notes/comments — switchable from a dropdown next to the milestone title.
**A single `.jsonl` file/export always represents exactly one milestone**;
the multi-milestone concept (which id is active, which ids exist at all)
exists only in the app's own per-browser storage (a small index of
`{id, name}` pairs in localStorage, plus one record per milestone
holding its actual document — in IndexedDB since tracker #187, Local
Mode's localStorage doc/merge-log having outgrown Firefox's ~5MB
per-origin quota; Room Mode keeps its own in-memory/room-backed copy
unchanged), never inside the file format itself. That local `name`
is a cache, though, not the source of truth — see "A project's name is
also derived from a log" below — kept around so the switcher has
*something* to show before a project has ever been hydrated. Importing a
file creates a new milestone rather than overwriting the current one
(unless using "Open file…", which explicitly replaces the current
milestone's working copy in place, with a confirmation prompt).
GitHub repo-sync target is also per-milestone (not global), specifically to
avoid one milestone's auto-push clobbering another's repo the moment a
second milestone is created — this was a deliberate fix, not an oversight.

## Field definitions are also derived from a log

`fieldDefs` (the schema — each field's label/type/options/bound-source/
rule) works the same way `values` does, one level up: `fields` in a
persisted/exported doc is the current, directly-maintained set of field
*ids that exist* (adding or deleting a field/column is a direct,
unlogged mutation — the same reasoning as issue deletion below: a
removal is a structural fact, not something that benefits from being
merge-friendly the way a value change does), but each existing field's
*content* is derived from `projectHistory`, the fields line's own
append-only log, the same shape as issue `history`:

```json
{
  "id": "ph_x9k2_ab12",
  "time": "Aug 3, 2:14pm",
  "actor": "tom",
  "email": "tom@example.com",
  "text": "Renamed \"Status\" to \"Workflow Status\"",
  "field": "status",
  "value": { "label": "Workflow Status", "type": "select", "options": [...] },
  "origin": "authored",
  "sortKey": 1738594440000,
  "sig": "base64…",
  "pubKey": { ... }
}
```

Note `value` here is the field's **entire new definition**, not a delta —
renaming a field, adding an option, or changing its bound-source rule all
log the field's complete resulting shape. Deriving a field's current
content: scan `projectHistory` for entries with that `field` id, take the
highest `sortKey`, use its `value`; a field with no matching entry (a
migration gap) falls back to whatever's already in the persisted `fields`
object for that key. The same `legacy-backfill` migration treatment as
issue history applies here too, for schema data written before this
shipped.

## A project's name is also derived from a log

A project's name (tracker #149) used to be purely local browser metadata —
`PROJECTS_KEY.milestones[].name` — with only a narrative, field-less
history entry ("Renamed project from X to Y") left behind for a human
reading the History tab. That was never derivable by another browser the
way a real field definition is: two browsers loading the same
`projectHistory` had no way to agree on the project's current name from
the log alone, only whatever each one happened to have cached locally.

The name is now promoted to a real, derivable value, following the exact
same "latest signed entry wins" pattern as field definitions above, using
a reserved, sentinel field id — `__project_name__` — that can never
collide with (or be created as) a real user-facing field, since
`deriveFieldDefs` explicitly excludes it:

```json
{
  "id": "ph_y7n3_cd45",
  "time": "Aug 3, 2:14pm",
  "actor": "tom",
  "email": "tom@example.com",
  "text": "Renamed project from \"Old Name\" to \"New Name\"",
  "field": "__project_name__",
  "value": "New Name",
  "origin": "authored",
  "sortKey": 1738594440100,
  "sig": "base64…",
  "pubKey": { ... }
}
```

`deriveProjectName(projectHistory)` scans for entries with this field id,
takes the highest `sortKey`, and returns its `value` (`null` counts as a
value here too — a tombstone, same convention as a deleted field — and
`null` is also what's returned when no such entry has ever been written,
e.g. a project imported before this shipped). `hydrateProject`'s return
now includes this derived `projectName` alongside `fieldDefs`/
`projectHistory`; every load path that hydrates a project (switching to
it, a cross-tab storage sync, boot) reconciles a non-null derived name
into the local `PROJECTS_KEY` cache, so a rename made by any peer —
another browser via GitHub sync, another Matrix room participant, a
Connect Remote source — eventually overwrites this browser's own stale
cached name rather than the reverse. The local cache is never treated as
authoritative once a real derived name exists; it only wins when nothing
has ever written this sentinel field, which is exactly the "migration
gap" fallback field definitions already use.

## A project's Notes field is also derived from a log

The project-level Notes field (shown from the "Notes" button, free-form
markdown) used to be plain cached-only browser state — a bare string,
written directly by `saveNoteEdit()` with no history entry at all. Two
copies of the same project that had each typed different Notes text had
no way to reconcile that on merge: `applyMergedIssues` would only ever
adopt the incoming file's Notes when the *local* copy's own Notes was
currently empty, so any local content at all — however stale — silently
blocked a genuinely newer incoming value forever (live-reported: "I just
exported a project and imported it on top of an older version — it
didn't pull in changes to the project Notes field").

Notes now follows the exact same pattern as the project name above,
using its own reserved sentinel field id — `__project_notes__`:

```json
{
  "id": "h_...",
  "time": "Aug 3, 2:14pm",
  "actor": "tom",
  "email": "tom@example.com",
  "text": "Notes updated",
  "field": "__project_notes__",
  "value": "Meeting notes: ...",
  "origin": "authored",
  "sortKey": 1738594440100,
  "sig": "base64…",
  "pubKey": { ... }
}
```

`deriveProjectNotes(projectHistory)` derives the current value the same
way `deriveProjectName` does (highest `sortKey` wins, `null` when no such
entry has ever been written), and `deriveFieldDefs` excludes this
sentinel the same way it excludes `__project_name__`. Because Notes now
has a real signed history, a genuine divergence between two copies gets
the identical three-way (diff3) merge real prose (`type:'text'`) fields
already get (see "Prose fields get a real three-way merge" above) —
`applyComputedMerge` treats `projectHistory` as a pseudo-issue's own
`history` and runs it through the very same `computeMergeProseEntries`,
rather than a separate mechanism. `mergeHasRealChanges` (the pre-merge
gate's own guard, see below) also checks for a genuine Notes divergence,
so a file that changed *only* Notes still enables "Merge update" rather
than looking like a no-op.

**This real diff3 treatment is deliberately limited to the interactive
gate** (`previewMerge`/`confirmPendingMerge` — file import, paste, "Apply
update…"), not `startMerge`'s own silent/automatic path (every GitHub
pull: initial connect, background poll). `previewMerge` is the only
place that computes `notesMergeEntries`/`notesChanged` at all;
`applyComputedMerge` only runs the real-merge override when
`notesChanged` is present, so a silent merge leaves Notes entirely to
`applyMergedIssues`' own older, more conservative guard — adopt an
incoming value only into a genuinely empty local slot, never overwrite
existing local content. That guard is itself a deliberate fix for a real
live incident (2026-09-07, "Project-level notes keep disappearing!" —
see `tests/github-sync.spec.js`'s "Project notes surviving a GitHub
pull/push cycle"): a background poll must never silently inject
unresolved conflict markers into Notes text nobody is watching to
resolve, nor clobber an in-progress local edit just because a stale
remote snapshot happened to poll in first. `wigwag-cli.js`'s own merge
command goes further still and doesn't touch `projectNotes` either way —
the same pre-existing "scalar-only, no diff3" limitation this doc
already notes for prose issue fields via the CLI.

A project that predates this (non-empty `projectNotes`, zero
`__project_notes__` history entries) gets one synthesized
`origin:'legacy-backfill'` entry the same way an old field definition
does — except its `id` is **content-derived**
(`'backfill-field-__project_notes__-' + simpleStringHash(projectNotes)`),
not the bare fixed string the per-field backfill below uses. Two
independent legacy devices whose Notes had already diverged before ever
seeing this feature must not collide on id — if they did, `unionByKey`
would silently keep only one side's backfilled entry and the other
device's entire legacy Notes history would vanish on the very first
merge between them, the same failure mode this whole feature exists to
fix, just moved one step earlier.

## Project-level comments merge by union, not by presence

`projectComments` (the project-level comment thread, separate from any
issue's own comments) is a plain array of already-individually-signed
entries (`signableProjectCommentPayload`/`commitSignedEntry`, same as
every comment in the app) — but merging it used to follow the exact same
crude pattern Notes did before the fix above: an incoming file's
comments were only ever adopted when the local copy currently had *zero*
project comments. Two copies that had each posted even one comment never
merged — the later import silently kept only its own side's comments,
permanently.

Since each entry is already a discrete, signed, dedupable record (not
free text needing a real diff3 pass), the fix is a plain `unionByKey`
merge by `commentKey(c)` — the exact primitive `mergeCommentStreams`
already uses for every issue's own comment stream — rather than Notes'
heavier three-way merge. Applied in `applyMergedIssues` unconditionally,
for **both** the interactive gate and `startMerge`'s own silent path:
unlike Notes, a union of discrete comments has no "surprise conflict
marker" risk — it's strictly additive, so there's no reason to withhold
it from a silent background poll the way Notes' real-text merge is.
`mergeHasRealChanges`/`previewMerge`'s own `commentsChanged` flag follows
the identical pattern to `notesChanged`, so a file that changed only
project comments still enables "Merge update" instead of looking like a
no-op.

## Issue deletion is also a tombstone, not a removal

Deleting an issue used to be a direct, unlogged removal from `issues[]` --
harmless for local-only and GitHub-sync usage, since both are
whole-document operations where an absent issue is simply absent from
what gets written. It broke the Matrix bridge (tracker #149,
live-reported): the bridge reconstructs state by replaying a room's
*entire* timeline on every reconnect, and since nothing recorded "this
issue was deleted," the room's still-present creation event was read as
newly-arrived and the issue came right back.

Deletion is now a real, derivable tombstone, the same reserved-sentinel
pattern as a project's name above, but on the issue's own `history`
rather than `projectHistory`:

```json
{
  "id": "h_...",
  "time": "...", "actor": "...", "email": "...",
  "text": "Deleted issue",
  "field": "__deleted__",
  "value": true,
  "origin": "authored",
  "sortKey": 1738594440200,
  "sig": "base64…",
  "pubKey": { ... }
}
```

`issueIsDeleted(history)` takes the highest-`sortKey` entry with this
field id and returns whether its value is `true` (a later entry can, in
principle, reverse it). No exclusion is needed in `deriveIssueValues` --
it only ever populates keys that exist in `fieldDefs`, and nobody defines
a real field named `__deleted__`. `hydrateIssue` and `mergeIssuePair` both
expose the result as `deleted` on the issue's own derived shape; the
history union in `mergeIssuePair` needs no special-case handling at all --
a tombstone is just another field entry flowing through the same generic
merge as everything else, which is also what fixes the resurrection bug:
a tombstoned issue stays present (just flagged) in `state.issues`, so a
reconnect's merge correctly folds histories together instead of treating
the room's copy as brand new.

**A tombstoned issue is never removed from the persisted doc, `git`-synced
file, or Matrix room** -- that fidelity is exactly what lets another
device/party see the deletion instead of resurrecting it. It's filtered
out of every human-facing view instead: the main grid/sort/filter/search
pipeline, CSV/XLSX export, per-project issue counts, and mention/
subscription notifications. The one place it's dropped entirely, not just
hidden, is a **squashed** export (`buildSourceText('squashed', ...)`,
used for the "Export as HTML" snapshot) -- a shared/archived snapshot has
no reason to carry a deleted issue's data at all, unlike a `'full'` export
(GitHub push, plain JSONL download, "View source", clipboard/share),
which keeps the tombstone for exactly the sync-fidelity reason above.

**Deleting also redacts (tracker 13e5abf7).** The tombstone stays, but
every other entry on the issue, comments included, is replaced by its
content-free redacted stub (`redactEntry`, which still verifies against
`sig.redacted`) the moment it's deleted, from the UI, bulk delete or the
AI `delete` tool alike. Live-reported: an issue dropped into the wrong
project auto-enriched, was deleted, and its content sat on in the synced
file. Issues deleted before this shipped are offered for redaction in the
project's Danger Zone. Not in a room yet: the Matrix bridge never sends a
redaction to the room (tracker a188ea5a).

**A redacted copy always wins a merge (tracker e6a1bf10).** `unionByKey`
keeps the local copy of an entry both sides carry, except that a redacted
copy beats an unredacted one from either side. Without that, a
collaborator still holding the full entry kept it on merge and pushed it
straight back. `mergeHasRealChanges` counts a redaction-only merge as a
change for the same reason. Limits: past git commits of the file, devices
still running an older build, and files already exported are out of reach.

Field deletion, by contrast, stays a direct, unlogged removal -- field
definitions aren't replayed from an external timeline the way issue
history is, so this asymmetry is deliberate, not an oversight.

## Field types

`fieldDefs[colId].type` is one of `text`, `select`, `multiselect`,
`issue` (the Key/Title-style field — can hold a GitHub/Jira/Salesforce link),
`date`, `commentStream` (see "Comment stream fields" below), or `timestamp`
(see "Created/Updated timestamp fields" below). Date fields store a plain
ISO 8601 string (`YYYY-MM-DD`) — the same format a native
`<input type="date">` already uses as its own `value`, so there's no
separate serialization step. Date, commentStream, and timestamp fields are
all deliberately **not** bindable via the rule DSL (no "Bound source"
option); date fields additionally have no wrap-text affordance, unlike
text/select fields; timestamp fields have no editing affordance of any
kind, at any level (see below).

`text` fields are multiline and render markdown — the exact same
`renderMarkdown`/`renderMarkdownInline` engine as comment-stream entries
and project notes (see "Project notes & comments" below), including bare
email/URL autolinking. The stored value is still just a plain string, no
different from before; only the editing UX and display changed. Editing
commits on blur or Cmd/Ctrl+Enter — plain Enter inserts a newline instead
of committing, matching how a comment-stream entry/note edit already
behaves. `issue`-type fields (Title, and any other field holding a
GitHub/Jira/Salesforce link) are unaffected — still single-line, no
markdown rendering, since a short reference/title isn't the same kind of
content.

## Comment stream fields

Tracker #108 (a91db807): `commentStream` is a generic append-only field
type — an independent, timestamped, signed log of entries, same shape and
signing scheme as a comment always had. A project can have any number of
these (e.g. "Comments", "Update", "My actions"), each with its own
entries living in `issue.commentStreams[fieldId]` (see "History is the
sole source of truth" above). Entries render markdown — the same
`renderMarkdown` engine every comment always used — both in the table
cell (line-clamped via the same "Wrap text" toggle a plain `text` field
already offers) and in the slide-over's Activity tab.

The table cell shows only the latest entry, and clicking it (the same
two-click select-then-commit gate every popover-backed cell uses) opens a
small posting popover right there — no need to open the slide-over just
to add an update. The slide-over's own field block is display-only: the
latest entry plus a "View updates" link that jumps the Activity area to a
dedicated tab for that field, inserted between the fixed "Comments" and
"History" tabs (one tab per `commentStream`-typed field on the issue).
That tab is where the full entry history, the add-entry composer, and the
edit-your-own-entry/redact affordances all live — sharing the exact same
markup and state (`editingCommentFieldId`/`editingCommentId`) the
"Comments" tab always used, just parameterized by field id instead of
hardcoded to `'comments'`.

**"Comments" is not a special case any more.** Every project has exactly
one `commentStream`-typed field synthesized automatically if none exists
(matching the exact `id: 'comments'` used historically, so it always ends
up as the one shown in the fixed comment-indicator gutter column) — but
underneath, it's just an ordinary field using the same mechanism as any
other `commentStream` field a user adds. Only its *position* stays fixed
(the same `__comments__` sentinel column mechanism Title also uses — see
`SENTINEL_COLUMN_IDS` in the app source); its data, signing, mentions,
and merge behavior are identical to every other comment-stream field.

**Migration**: files written before this shipped had a bare top-level
`comments` array per issue instead of `commentStreams`. On load, that
array is moved to `commentStreams.comments` and the old key is dropped
entirely — a one-time, idempotent, automatic migration (`hydrateIssue`),
the same pattern as the existing `legacy-backfill` history migrations.
There is no ongoing dual-support: once migrated, nothing in the app reads
or writes a top-level `comments` property again.

**Mentions and per-issue-subscription notifications are uniform across
every comment-stream field** — an `@`-mention or a new entry in "Update"
notifies exactly the same way one in "Comments" always has. There's no
per-field opt-in/out.

**Export**: CSV/XLSX/plain-value contexts show a comment-stream field's
latest entry text, the same "flatten to a display string" treatment
select (→ label) and multiselect (→ joined labels) already get. Bulk
"set field" excludes comment-stream fields entirely — there's no sensible
way to bulk-overwrite an append-only thread.

## Created/Updated timestamp fields

Tracker #148 (0c46404d): `created` and `updated` are two reserved field
ids, always present (synthesized automatically if missing — the same
"ensure it exists on hydrate" mechanism `comments` uses, see above — so
older data gets them for free the first time it's loaded), both
`type: 'timestamp'`.

**Never written via history.** Unlike every other field type, a
`timestamp` field's value is never the latest matching history entry —
`deriveIssueValues` computes it directly from the issue's own activity
every time: `created` is the earliest `sortKey` across the issue's
history, `updated` is the latest `sortKey` across BOTH the issue's history
AND all of its comment streams (a new comment counts as an update, the
same as any field edit would). The value is a raw ms-epoch number, not a
formatted string — full time-of-day precision, not just a calendar day,
so "updated 5 minutes ago" is meaningful. If a stray history entry with
`field: 'created'` or `field: 'updated'` ever existed (it shouldn't), the
derived value wins regardless — these fields are computed, not editable,
full stop.

**Read-only, unconditionally.** Every other field type — including a bound
one — is always editable by hand (see "Bound-field visibility" below); a
timestamp field is the one exception with no editing affordance at all,
ever, in the grid or the slide-over — there is no code path that lets a
value be typed into one.

**Hidden by default.** The first time these fields are introduced to a
project (its fieldDefs didn't already have them before that hydrate),
both ids are added to `hiddenFieldIds` at the same moment. This only
fires once, on first introduction — after that, showing/hiding them is a
normal, sticky per-project column preference like any other field.

**Filtering** reuses the same column-header range-filter UI a `date`
field gets (presets, from/to) — `issueValueMatchesFilter`/
`issueMatchesFieldToken` treat `timestamp` as date-like for that purpose,
converting the UI's `YYYY-MM-DD` boundary strings to ms-epoch bounds
before comparing, since the stored value itself is a number, not a date
string. The `field:value`-token filter-bar syntax only resolves against a
date preset keyword (`today`, `last7`, etc.) for a timestamp field — there
is no typed literal value a user could match verbatim the way a `date`
field's own `YYYY-MM-DD` value can.

**Not offered as a creatable field type** — the "Add field" type picker
has no `timestamp` option; these two ids are code-managed, not something
a user chooses to create. Also excluded from bulk "Set field" (same
reasoning as `commentStream`'s own exclusion: setting it would be a
silent no-op, since the derived value would just overwrite it on the next
hydrate). Deleting one via the column menu gets no special protection —
like `comments`, it simply reappears on the next hydrate.

**Export**: CSV gets an ISO 8601 string; XLSX gets a real date cell (a
fractional day serial preserving time-of-day, unlike a plain `date`
field's whole-day serial).

## Project notes & comments

Separate from any issue: a milestone-wide notes document (markdown, edited
via the "Notes" button on the header's metadata line — same slide-over
panel style as an issue's own detail view) and a simple comment thread
(no per-comment edit affordance, unlike issue comments — post-only). Both
live in the `fields` line (see above), not on any issue row, and both
persist and restore with the rest of the milestone when switching. Markdown
rendering (shared with issue comments — see `renderMarkdown`/
`renderMarkdownInline` in the app source) additionally turns any bare email
address into a person pill (`mailto:` link, dimmed domain) and any bare URL
into a real link, with no special markdown syntax required for either.

**Known gap**: `projectNotes`/`projectComments` are carried through by
"Open file…" (replaces the current milestone in place) and "Import from
file…" (creates a new milestone), but **not** by "Import & merge…"/"Apply
update…" — that path only reads and merges an incoming file's issue data
and schema, silently ignoring anything on the `fields` line beyond those.
Merging in a teammate's edited notes/project-comments doesn't currently
work; only issue-level data and the schema do.

## Cosmetic, per-browser preferences (never in the file)

Column width, column order, column wrap-vs-truncate, per-column value
filters, and sort are all **per-browser, per-milestone preferences** —
persisted in their own separate `localStorage` keys, never written into
`persist()`'s document blob and never exported into a `.jsonl` file or
shown in "View source". Reordering columns, resizing one, or sorting by RAG
before sending a teammate an export has zero effect on what they see; each
browser keeps its own arrangement independently. Deliberate: these are
presentation, not data.

## Export as HTML: a fully interactive standalone copy

Beyond `.jsonl`, "Export ▾" also offers "Export as HTML (interactive)" —
not a static rendering, but a real independently-editable copy of the app
itself, with the current milestone's data (squashed history — same reduced
form as "JSONL squashed") baked in. The recipient opens it (double-click,
no server needed) and gets the full app: edit fields, add comments, write
notes, then export their own changes back out as `.jsonl` for you to
"Import & merge…" against your original. See `docs/EDITING.md`'s "Editing the outer
shell" section for the mechanism (a cached copy of the page's own source,
captured at load time, with a small script injecting the milestone
snapshot before download — no network request involved, so it works
whether the *source* page is served or itself a downloaded copy someone's
re-exporting from).

## Field provenance: sourced vs. local vs. bound

A linked text/issue-type field's `fieldRef` (carried on the history entry
that set its value — see "History is the sole source of truth" above) is
a read-only pointer at an external system (GitHub issue/PR, Jira ticket,
Salesforce record, or a custom connector's own record) — **display-only,
not a cache of the record** (tracker #112, b564316d, since generalized by
the fieldRef-shape unification). Every field linked from here on gets
exactly one shape, regardless of system:

```
{ href, fetchedVia }
```

- `href` — the canonical URL/identifier (the real browse/record URL for
  GitHub/Jira/Salesforce; for a custom connector, whatever its own macro
  returns as `url`, or `null` if a fetch hasn't resolved one yet). `null`
  is a real, normal state — a field that's been pasted/matched but whose
  first fetch hasn't completed or succeeded yet.
- `fetchedVia` — the `connectedSources` entry id that actually resolved
  this link: `__builtin_github`/`__builtin_jira`/`__builtin_salesforce`
  for the three fixed built-ins, or a custom connector's own id. This is
  what a pattern-matched-but-never-actually-fetched piece of text can't
  fake — deciding "does this look like a GitHub URL" and "was this
  genuinely resolved through a configured connector" are different
  questions, and only the second one is ever persisted.

A custom connector's own ref additionally carries `matchedId` (the bare
identifier its pattern captured, e.g. a ticket key) on success, same as
GitHub/Jira/Salesforce's own refresh-retry error path already did — this
is identity, not content: a connector's fetched `url` has no guaranteed
relationship to the shape its own paste-pattern matched (a pasted ticket
URL vs. the system's own canonical record URL), so without persisting
`matchedId` directly there would be no reliable way to re-derive it from
`href` alone for display or duplicate-detection. GitHub/Jira/Salesforce
don't need this on a successful write — their `href` is deterministically
re-parseable back into the same identifying pieces (`matchedIdFromHref`).

Nothing richer than this is ever persisted — no labels, no status, no
assignee, no Salesforce Compact Layout. That data is used only in-memory,
at the moment of a fetch/refresh, and is gone again the instant that
finishes. Keeping it out of the file entirely means a link can never
*accidentally* ship unrelated bridged-source material (an Opportunity's
other fields, an issue's assignee list, ...) into the shared, git-synced
file just because someone pasted a reference — only what a bound field's
rule actually asked for, and only for as long as a refresh has it in hand.

**`normalizeRef` is a permanent read-time adapter, not a one-time
migration.** History is signed and immutable, so every field linked
before this redesign shipped keeps its old per-system shape forever:
`{system:'github', owner, repo, num}`, `{system:'jira', key, browseUrl}`,
`{system:'salesforce', id, name, url}`, or `{system:'connector',
connectorId, connectorKey, matchedId, title, url, state}` — each
possibly also still carrying that earlier maximalist picked field set
(`labels`, `description`, `status`, ...) from before tracker #112
trimmed even THAT. Every reader (`buildSource`, `buildTextCell`,
`isRefLocallyLive`, refresh dispatch, ...) runs every ref through
`normalizeRef` first, which maps any of those 4 legacy shapes (or an
already-new-shape ref, or `null`) into one consistent `{href,
fetchedVia[, matchedId]}` view before doing anything else with it — a
legacy ref self-heals into the new shape the next time it's actually
refreshed with something genuinely new to say (a pure shape-only
migration, with no real identity/value change, deliberately does **not**
write a new history entry just to relabel itself — see
`stageFieldRefresh`'s own `unchanged` comparison).

**Consequence: a bound field can no longer recompute live, on every
render, from an already-linked source** — the persisted fieldRef no
longer carries what the rule would need. Recomputation happens only when
the *source* field itself is fetched or refreshed, using the real payload
already in hand for that operation (`applyLiveLinkedRules`, called from
`applyLinkToField` right after `pickGithubFields`/`pickJiraFields`/
`pickSalesforceFields`/`pickConnectorFields` build the transient
in-memory object) — never from a bare rule edit, and never from a merge
or a page load bringing in someone else's already-synced (and therefore
already-trimmed) fieldRef. A collaborator with no GitHub/Jira/Salesforce
credentials of their own can no longer independently verify or
reconstruct *why* a bound field has its current value from the file
alone — only see whatever result someone else's refresh produced. This
is an intentional trade against the file's previous "bound fields are
fully reconstructable from the file alone" guarantee, made in favor of
not persisting the source data at all.

## Bound-field visibility is a purely local, display-only concern

A bound field is **always editable by hand, regardless of anything else**
— there is no "locked" state any more (`isFieldLocked` is gone entirely).
What varies is only whether the bound/override glyph shows at all, and
that's decided by two independent things:

- **Reachability** (`isRefLocallyLive`, write-side only): does THIS
  device have a working path to re-evaluate the binding right now —
  github/wigwag always do, jira/salesforce need that system's own proxy
  secret configured locally, a custom connector needs to exist in this
  device's own connector list. A field whose rule needs live source data
  it can't currently reach is simply left alone (`applyLinkedRules`/
  `applyLiveLinkedRules` hands off, same "undefined means don't touch
  what's there" rule as always) — critically, this no longer falls back
  to trusting history the way it once did (see below), so a field a
  *different* device derived and synced here never gets permanently
  stuck looking bound on a device that can never verify or refresh it.
- **Local bind-state** (`fieldLocalBindState`, display-side only): a
  purely local-record lookup, with zero live rule re-evaluation and zero
  dependency on any tag inside the signed history itself. `plain` (no
  icon) when this device has no record of ever having derived a value
  for this field on this issue; `bound` (the link icon) when it does and
  the record still matches the field's current latest entry; `overridden`
  (a `!` icon) when the record exists but no longer matches — almost
  always because the user typed over it by hand since.

The local record lives in its own localStorage key,
`LOCAL_DERIVED_ENTRY_IDS_KEY` (`git_native_tracker_local_derived_entry_ids_v1`),
shaped `{ [projectId]: { [issueId]: { [colId]: entryId } } }` — modeled
directly on the merge log's own "store entry *ids* only, never content,
never exported" discipline (see "A binding's rule is local-only" below
for the sibling `LOCAL_FIELD_BINDINGS_KEY`). It is written whenever a
derived value is actually committed (both the routine resettle path and
an explicit live refresh), recording *this device's own* latest entry id
for that field. An entry signed before this model existed (a legacy
`origin: 'derived'` tag, see below) gets no special recognition — it
simply reads as `plain` until the next time this device locally derives
that field again.

**Write-side**: a routine resettle (`applyLinkedRules`, runs after every
edit) always applies a real (non-empty) computed answer — binding a field
for the first time, or a rule starting to match where it didn't before,
is expected to actually take effect, even over whatever (never-derived)
value happened to be sitting there already. The only thing it won't do is
clobber a genuine *override*: once this device has derived a value here
at least once (`bound`), a later manual edit flips the local record out
of sync (`overridden`) and is never auto-reapplied by a routine resettle
again. A confidently-empty answer is narrower still — it only clears a
value this device's own local record shows it derived itself (`bound`),
never a value that's merely sitting there unseen. An **explicit live
refresh** (`applyLiveLinkedRules`) is the one path intentionally left
unconditional: a genuine fresh sync is allowed to land on top of an
override, override or not — it also updates the local record to the new
entry, naturally flipping the display back from `!` to the plain link
icon since the stored value matches again.

**Known limitation**: a "copy field" bound row's own row *condition*
(`computeBoundFieldRef`, tracker #66 Part 2) still evaluates against the
persisted (trimmed) fieldRef if that condition itself reads
`source.<system>.foo` — narrow enough (a row condition, not the common
case of a plain value rule) to leave as a documented gap rather than
threading the live payload through that path too.

**Historical data**: fieldRef trimming only applies going forward. History
is signed and immutable, so any field that was already linked and
fetched/refreshed by a build before this shipped has the old maximalist
shape baked permanently into that signed history entry — trimming what
gets *written* can't retroactively un-write what's already there. Nothing
in this repo's own tracker had ever linked anything as of this change, so
this was a live concern for exactly zero existing issues; a general
redaction mechanism for an already-signed fieldRef (distinct from the
existing comment/history-entry redaction, which blanks `text` but has no
notion of `fieldRef`) is out of scope here.

The later fieldRef-shape unification (collapsing all 4 per-system shapes
into the single `{href, fetchedVia[, matchedId]}` form above) is the same
story again, this time with real existing data: `normalizeRef` is what
makes that safe — every one of the legacy shapes above (the already-
trimmed one from this paragraph, or the earlier maximalist one from
before it) still reads correctly forever, forward-adapted at read time,
never rewritten in place.

Each system's picker (`pickGithubFields`/`pickJiraFields`/
`pickSalesforceFields`/`pickConnectorFields`) safely defaults every field
(`''`/`[]`/`{}`), so an old-shaped live payload missing newer fields (e.g.
a local proxy that hasn't been restarted since this expansion shipped)
still lets a rule reading one of those fields resolve to an empty default
rather than crashing — confirmed by a dedicated backward-compatibility
test. A field's `fieldRef` is only ever overwritten wholesale by a
refresh pull (a fresh history entry with a fresh `fieldRef`), never
merged piecemeal.

A field can additionally be **bound**: `fieldDefs[colId].linkedSourceId`
names another field to read from, and `fieldDefs[colId].rule` is a small JS
expression evaluated against that source. **A linked record is exposed as
`source.<key>`, where `<key>` is the fetching connector's own rule key** —
a user-set property of the connector (Settings → Context connectors; it
defaults to the name, so the first Salesforce connector is
`source.salesforce`). Every other connector's slot is absent
(`undefined`), not an empty-shaped object. A link with no connector at all
(zero-config GitHub, anonymous gitlab.com) lands under the kind's plain
name. Changing a connector's key keeps the old one as a hidden alias
(`keyAliases`), so existing rules keep evaluating. Jira custom fields and
every Salesforce record field are also flattened onto the object
(`source.jira?.StoryPoints`, `source.salesforce?.StageName`). Connector
keys are per-device config while rules are shared, so collaborators
should use the same key for the same system. (Tracker e53f2db4 replaced
fixed `source.github`/`source.jira`/`source.salesforce` slots that every
link of a kind filled, which forced added connectors onto auto-numbered
keys like `salesforce2`.) A rule branches with a plain truthy check or
optional chaining, e.g.
`source.jira ? source.jira.status : source.github ? source.github.status : 'Todo'`
— this also means a rule written assuming one system will silently produce
`undefined` (clearing the target field) if the actual link turns out to be
a different one, so guard accordingly.

`fieldDefs[colId].rule` is the single source of truth the engine actually
evaluates — everything below is purely how it gets authored. A field bound
via the Bound Value panel (WHEN/THEN condition rows, rather than a
hand-written expression) additionally carries `fieldDefs[colId].ruleRows`
(an array of `{ criteria: [{ subject, op, operand }, ...], then }`) and
`ruleFallback` (the OTHERWISE value), which compile to that same `rule`
string (`compileRuleRows`) — every criterion in a row is ANDed together
(each wrapped in parens, e.g. `(a) && (b)`) before rows are joined into the
usual first-match ternary chain. `ruleRows`/`ruleFallback` are the
*authored* form kept alongside the compiled expression for round-trip
editing; a field with no `ruleRows` (`undefined`, or explicitly `null`
after "Edit directly") is in hand-written-expression mode — the row editor
has nothing to show, so the panel falls back to a raw textarea over `rule`
itself. Rebuilding a hand-written expression back into rows always starts
from zero conditions and seeds the fallback with `null` (or `[]` for a
multiselect target), **never the field's first configured option** — a
real option is something the user must explicitly choose, not something
rebuilding silently writes onto every linked row.

A row's single-criterion form predates AND-support and is read
transparently: `{ subject, op, operand, then }` (criteria inlined directly
on the row, no `.criteria` array) is treated as a one-criterion row
(`ruleRowCriteria`) — existing persisted rules keep working with no
migration pass, and self-heal to the current shape the next time that row
is edited.

### Bound/derived fields are logged too — but no longer tagged

`applyLinkedRules` compares a bound field's newly-computed value against
what it was before. If unchanged, nothing is written (recomputation happens
on most state changes, and spamming the log on every no-op recompute would
drown out real activity). If it changed, a history entry is written exactly
like any other field mutation — same shape, same `origin: "authored"`
default, no narrative naming where it came from. This is a deliberate
reversal of the original design (which tagged these `origin: "derived"`
and wrote text like `"Type set to Bug (derived from Title)"`): per Tom's
own call, *how* a field got its value — derived vs. typed, and if derived,
from where — is "my own view of the project," not something that needs to
survive in an exported/signed copy at all (see "Bound-field visibility"
above for where that provenance actually lives instead: a local-only
record, never exported). A byte-for-byte diff of a derived write and a
manual edit to the same field is now indistinguishable, by design.

**Entries signed before this change keep their old `origin: "derived"`
tag** (`origin` isn't part of a fresh entry's `signablePayload`, so it's
free to omit going forward, but it IS part of `redactedPayload` — already-
signed historical entries must keep whatever origin they were signed
with for their signature to still verify). Nothing currently reads that
old tag for display any more; see the fallback note under "Bound-field
visibility" above.

**Known gap, not yet resolved**: `mergeIssuePair`/`buildMergeIssueSummary`/
`buildMergePreviewViewModel` still check `origin !== 'derived'` to decide
whether a field's divergence between two merging copies is a genuine
human-authorship overlap (surface a merge notice) or just two independent
recomputations that reconcile themselves once `applyLinkedRules` re-runs
(no notice). That check is now permanently blind to a *newly*-derived
entry from either side (new entries never carry the tag any more) — in
the worst case, two devices independently re-deriving a bound field to
different answers and then merging can surface a spurious "both changed
this" notice where the old behavior would have correctly suppressed it.
A local device COULD in principle recognize its *own* just-derived entries
via `LOCAL_DERIVED_ENTRY_IDS_KEY`, but that record is local-only by design
and tells it nothing about whether the *incoming* side's divergent entry
was itself derived or hand-typed there — there is no portable signal left
to answer that symmetrically. Not fixed as part of this redesign; flagged
for follow-up (not yet filed as its own tracker issue as of this writing).

### A binding's rule is local-only — it never travels with the portable object

`linkedSourceId`/`rule`/`ruleRows`/`ruleFallback` are **not** part of the
portable `fieldDefs[colId]` shape that travels in `projectHistory`, JSONL
export, paste-merge/import, or Matrix-room-scoped sync. Only `label`,
`type`, `options`, and other rendering-relevant keys do. The rationale:
a rule like `source.jira ? source.jira.status : 'Todo'` is only
meaningful on a device with that person's own Jira/Salesforce/GitHub-proxy
bridge configured — two different people (or a customer receiving a
shared project) binding the same field to their own different systems
must not clobber each other's binding.

Binding data instead lives in its own localStorage key,
`LOCAL_FIELD_BINDINGS_KEY` (`git_native_tracker_local_bindings_v1`),
shaped `{ [projectId]: { [colId]: { linkedSourceId, rule, ruleRows,
ruleFallback } } }` — per-device, per-project, per-field, deliberately
outside every export/sync path (the same "never read by `persist()`/
`buildSourceText()`" family as `COLUMN_WIDTHS_KEY`). `effectiveFieldDefs
(fieldDefs, localFieldBindings)` overlays this local map onto the
portable `fieldDefs` at evaluation/render time only.

**Shared bindings are not supported, and are never evaluated.** A
binding's `rule`, its `ruleRows` conditions and any `=`-prefixed THEN
value are expressions in wigwag's own rule language (below), so a rule
can no longer run code. Shared bindings still stay out: which rules apply
on a device is that device's choice, and a rule written for someone
else's connectors would read the wrong data. So a binding may only come
from this device's own local store, which only the local user's own edits
write. If binding keys (`FIELD_BINDING_KEYS`) turn up in shared data —
a project-scope entry from a room, a `.jsonl`, an import or merge, or an
entry written before bindings went local — they are dropped, not run:
`deriveFieldDefs` strips them from every def it builds, and
`effectiveFieldDefs` strips any still on a portable def before applying
the local overlay. History itself is never rewritten; the keys simply
have no effect. A field that was bound that way reads as an ordinary,
unbound field until someone binds it locally on their own device.

**The rule language.** Rules are parsed and interpreted by
`wigwag-core.js` (`parseRuleExpression`/`evaluateRuleExpression`), never
compiled to JavaScript, so nothing a rule says can reach the page, its
storage, the network or native commands. It reads like a JavaScript
expression, limited to: literals (numbers, quoted strings, `true` `false`
`null` `undefined`, `[lists]`); the names `source`, `values` and a
lambda's parameters; property access `a.b` `a?.b` `a[i]` (own properties
only, plus `.length`; `__proto__`, `constructor` and `prototype` never
resolve); the operators `! - + * / %`, comparisons, `&& || ??` and
`a ? b : c`; the functions `S` (lowercased text), `String`, `Number`,
`Boolean`, `Object.keys`, `Object.values`, `matches(text, pattern)` and
`new RegExp(pattern, flags).test(text)`; and a fixed list of text and
list methods (`includes`, `startsWith`, `slice`, `split`, `some`, `map`,
`filter`, `join` and so on), whose callbacks are lambdas such as
`x => S(x) === "bug"`. Anything else is a syntax or runtime error, shown
in the rule editor.

Editing a binding writes **only** to this local store — no
`projectHistory` entry, since none of label/type/options changed. The
resulting **computed value** is still logged as an ordinary history entry
exactly as described above (no tag distinguishing it from a manual edit);
only the rule itself is not portable.

## Identity and signing

On first use, the app lazily generates an ECDSA P-256 keypair via WebCrypto
and stores it (as JWK) alongside other browser-local secrets — the private
key is never exported, never appears in "View source" or any `.jsonl`
export. The public key travels with every signed history entry (issue-level
and project-level alike).

Every history entry is signed over a fixed-key-order JSON payload
(`{issueId, id, field, value, text, time, sortKey, actor, email}` for
issue-level entries; `{projectId, ...}` in place of `issueId` for
project-level ones) using that key. Verifying a signature confirms an
entry wasn't altered after the fact by whoever's file you're looking at
now, and a **TOFU (trust-on-first-use)** identity store remembers which
public key an email address used the first time it was seen locally — if
a later import claims the same email but signs with a *different* key,
that's flagged as a possible impersonation attempt.

**This is explicitly not a security boundary.** The email is
self-proclaimed, not verified by any authority; anyone can generate a fresh
keypair and claim to be a new "unknown" identity at will. It's a
lightweight "who did this, and did anything I signed get tampered with"
mechanism for sharing data between collaborators who are basically
trusting each other already — not protection against a motivated
adversary.

### The `email` field is really a principal

Tracker #149 (29e719c1): a signed entry's `email` is the author's
**principal** — a canonical, stable, human-readable identifier they act
under — not necessarily a literal email address. For a locally-configured
identity that's an email address; for an identity originating from the
Matrix widget (`wigwag-matrix-host.html`) it's a Matrix user id (e.g.
`@tom:lant.uk`), mirrored into the same `email` slot rather than added as
a new field: the signed payload's field set is fixed, and an *unsigned*
attribution field would be forgeable in exactly the way everything else on
the entry isn't. `wigwag-core.js`'s `principalKind(principal)` tells the
two apart with one rule — a principal starting with `@` is a Matrix user
id, anything else is an email — and `identityPrincipal(identity)` reads
whichever an identity record actually carries.

One consequence worth flagging for future TOFU work specifically: **one
principal legitimately having multiple signing keys is the normal, steady
state for a Matrix-originated identity**, not an anomaly — there's no
portable-key mechanism for any wigwag identity today (Matrix or not), so
the same person reconnecting from a different browser/device mints an
unrelated local keypair every time. If per-entry key-trust ever gets wired
up against render time (today's TOFU store above is populated but not
actually consulted anywhere), "known principal, new key" needs to be a
neutral fact worth recording, not a warning to raise — otherwise every
multi-device Matrix user would trip it constantly.

### The `keys` registry: deduping a repeated pubKey on disk

Tracker #132 (68d960f2): the public key above is the same ~180-byte JWK on
every entry from a given identity, and a project with real history quickly
accumulates hundreds of them — measured at ~20% of total file size on a
real, moderately-active project. Rather than inlining `pubKey` on every
entry, the `fields` line carries a `keys` map (short id → full JWK) and
each signed entry carries `keyRef` (e.g. `"k0"`) instead:

```json
{"type":"fields", ..., "keys":{"k0":{"kty":"EC","crv":"P-256","x":"…","y":"…"}}, ...}
{"type":"issue", ..., "history":[
  {"id":"h1", ..., "sig":"…", "sigRedacted":"…", "keyRef":"k0"}
]}
```

The registry is shared across `projectHistory`, every issue's `history`,
and every `commentStreams` entry in the file — the same identity signing a
project-history edit, an issue edit, and a comment all resolve to the same
`keyRef`. Ids are assigned in first-seen order during export and carry no
meaning beyond that file; they are not stable across separate exports and
are never compared against each other. Deduplication is keyed on the JWK's
own `(x, y)` curve coordinates (the actual key material), not the key's
signing purpose or on-disk byte-for-byte JSON equality.

This is purely an on-disk storage optimization, invisible above the
parse/serialize boundary: on load, every entry carrying `keyRef` is
rehydrated back to a full inline `pubKey` before anything else (merge,
verification, TOFU trust, display) ever sees it, so the rest of the app
works with exactly the shape described above, regardless of which way a
given file happened to store it. **Fully backward compatible**: a file
with no `keys` map at all and `pubKey` inlined directly on every entry
(anything written before this shipped) parses completely unchanged — no
migration step, no `formatVersion` bump, since no code needs to branch on
a version number, only on whether a given entry structurally carries a
`keyRef`. A newly-written file always uses the registry form.

This registry is a distinct concept from the export envelope's own
`sig.pubKeyJwk` below — the envelope's key appears exactly once per
export regardless, so there's nothing to deduplicate there.

A `keyRef` never outlives the file it was read from: loading drops it
(a ref missing from the `keys` map loads as no key), and writing emits
one only for an entry that has its key. Before this was enforced (fixed
in e13b933), an entry whose key had gone missing kept its old ref, and
because refs are renumbered on every write it came to point at another
key or at none. Files in the wild still hold such entries; they are
never repaired, only shown as unsigned (below).

### Checking entry signatures

Each entry's signatures are checked against the key the entry points at,
and nothing else (`entrySignatureState` in `wigwag-core.js`):

| State | Meaning | Shown |
|---|---|---|
| `valid` | The full signature verifies (a redacted entry: its redacted one) | no mark |
| `changed` | The redacted signature verifies, the full one doesn't: the content was edited after signing | amber `!` "Changed after signing" |
| `unsigned` | No signature or key, or neither signature verifies | grey "unsigned" |

The redacted signature covers the id, author and time but not the
content, which is what separates an edited entry from a broken key
reference: a broken reference fails both. An edited id or author also
fails both, so it shows as unsigned, not as changed. This is not a
security boundary: anyone can re-sign an edit with their own key. The
state only changes how an entry is shown, never whether it counts.

### The export envelope: a second, complementary TOFU axis

Tracker #122 (a61676e0), part of the merge_provenance.zip handoff (#121):
a real "share this with someone else" export — "Save project file…",
"Export as JSONL (squashed)", and "Copy to clipboard" — prepends one more
line before the `fields` line:

```json
{"type":"wigwag.export","v":1,
 "exported_by":"dave@wigwag.dev","exported_at":"2026-09-09T16:12:04Z",
 "project":"wigwag/tracker","tracker":"Issues",
 "records":10,"content_sha256":"1f4c…8ab2",
 "sig":{"alg":"ECDSA-P256","pubKeyJwk":{...},"sig":"U1NIU0lH…"}}
```

This tracks a **different question** than per-entry signing above: not
"who authored this edit" but "who ran this export" — these differ
constantly (Dave can export a file full of Tony's edits) and the two are
never conflated. `exported_by`/`exported_at` name the export transaction
itself; `records` is the number of lines after this envelope (cheap
truncation check); `content_sha256` hashes the **on-disk bytes** of those
lines (each terminated by `\n`, in file order) — never a re-serialization,
so two byte-identical files always hash the same regardless of how either
was produced, and a JSON-key-order-shuffled-but-content-unchanged file
correctly hashes *differently*. `sig` is omitted entirely when the
exporting identity has no signing key — never generated silently, same
opt-in rule as every per-entry signature.

The handoff that specified this originally called for real SSH ed25519
signatures (`ssh-keygen -Y sign`/`-Y verify`, an `allowed_signers` file).
That's infeasible in a browser PWA with no filesystem or SSH-agent access,
so this reuses the *same* WebCrypto ECDSA P-256 identity keypair already
described above, signing the ASCII hex of `content_sha256` rather than the
raw records (cheap to verify, survives a re-hash if the envelope itself is
rewritten).

A **second TOFU store**, keyed by sender email (`exported_by`) and
completely independent of the per-entry-author trust store above, is
consulted on every ingest ("Apply update…", file or paste):

| State | Condition |
|---|---|
| `signed` | Signature verifies, fingerprint matches (or is new for) this sender |
| `unsigned` | No `sig` at all |
| `changed` | Signature verifies, but the fingerprint differs from what's on file for this sender |
| `damaged` | `content_sha256` doesn't match the actual bytes |

An outright cryptographically-invalid signature gets the same loud
treatment as `changed` (something here can't be trusted) but is labelled
distinctly. **None of this gates the merge.** A first-seen signed sender
is trusted automatically, with no prompt; a `changed` key is never
auto-accepted, but the merge still applies immediately either way — only
a future "Trust this key"/"Keep the old one" affordance (tracker #124,
not yet built) will let a `changed` fingerprint actually get updated. A
file with no envelope at all (`v0`, including every export this app wrote
before this feature) ingests exactly as it always has.

### Prose fields get a real three-way merge

Tracker #123 (d100c705), Part B of the same handoff. A scalar field
(select/multiselect/date/issue) needs no new logic on merge — "last edit
wins" is already an emergent property of history-union + latest-sortKey-
wins derivation (see "Merge algorithm" below). A prose field
(`type:'text'`) gets a real three-way (diff3) merge instead, against the
latest history entry both copies share as a common ancestor:

- Non-overlapping edits (different regions of the text) merge silently
  into one new entry, authored by the identity doing the merge, worded
  `"<field label> updated by merge"`.
- Overlapping edits (both sides changed the same region, differently)
  produce **one new entry whose value contains real conflict markers**,
  written directly into the field — there's no separate pending/staging
  state, the text itself just contains markers until someone edits them
  out:

  ```
  <<<<<<< local copy · tom@wigwag.dev
  A profiler trace points at layout thrash in the row virtualiser.
  =======
  Measured the sticky-header offset at 2.4px.
  >>>>>>> dave@wigwag.dev · export Sep 9, 4:12 PM · signed
  ```

  The inbound marker names who exported, when, and that export's own
  signature state (`signed` / `unsigned` / `signed, new key`, extended
  here with `signature invalid` and `damaged` for the two failure modes
  §1.4 above requires distinct labels for) — so the text explains itself
  months later to someone who never saw the merge happen. This entry's
  own `text` reads `"<field label> updated by merge — merge conflicts
  require human review."`. A half-deleted marker is detected by its
  literal `<<<<<<<` line prefix, not a full re-parse — a deliberate,
  cheaper choice over re-validating markers on every save.
- Diff3 itself uses the "common backbone" algorithm (the same one real
  `diff3`/`git merge-file` use): base lines left untouched by *both*
  sides become synchronization anchors, and the segments between anchors
  are resolved independently. Two adjacent lines each touched by a
  *different* side, with no untouched line between them, still produce
  one combined conflict — this is inherent to line-based three-way
  merging, not a bug (real diff3 tools do the same).
- This only runs through wigwag.html's own UI-driven merges (Apply
  update, file or paste) — `wigwag-cli.js`'s merge command reads only
  `mergedIssues` from `computeIssueMerge`'s return value, so a
  CLI-driven merge still gets the older scalar-only ("last write wins,
  no diff3") behavior for prose fields too.

### The local-only merge log

One record per merge, kept **local-only** — never exported, never
synced. Storage is a per-project `localStorage` key
(`git_native_tracker_merge_log_v1:<projectId>`), capped to the most
recent 200 entries. This is a locality guarantee by construction, not a
filter: `buildSourceText`'s own inputs never include this store at all,
so there is no code path by which a `wigwag.merge` record could leak
into an export, even one taken moments after a merge that created one.

Each record captures what the merge *did* (not what the issues now
contain — the issues themselves stay the source of truth for that): the
full envelope provenance of the inbound export (`source`), and per
issue, per touched field, whether it was a scalar `newest-edit-wins`
(naming the winning side) or a prose `merged`/`merged-with-markers`.
Tracker #124 (5c3051e9) additionally extends each field row with
`localEntryIds`/`incomingEntryIds` (every authored entry id each side
contributed), `preMergeLocalEntryId` (the local side's own latest entry
immediately before the merge), and `resultEntryId` (the entry that
became current as a direct result of this merge) — enough to
reconstruct a real two-lane timeline and to know whether "Back out this
update" can safely revert a field, all **without duplicating any actual
value/actor/time content** into the merge log itself (which would go
stale or leak past a later redaction): a renderer joins these ids live
against the issue's own real, redaction-respecting history. The Merge
History project-panel section (see below) is what actually renders this
log.

## Matrix room backing (`wigwag-matrix-host.html`)

Tracker #147 (320b4b08): a separate, non-bundled container bridges a
Matrix room's own timeline into wigwag.html. wigwag.html's Room Scoped
Widget Mode footprint is deliberately tiny and Matrix-agnostic — it knows
nothing about Matrix, only "a parent frame may answer a small handshake
and service some storage keys for me" (see "Room Scoped Widget Mode: a
storage substrate, not a storage location" below) — but it is not zero,
since an earlier version of this design was ("no changes to wigwag.html at
all," via shared same-origin localStorage). That changed for a real
reason: see below. Every wigwag history
entry — issue-level, project-level, or a comment-stream entry — becomes
one Matrix room (timeline) event of type `work.wigwag.entry`:

```json
{
  "v": 1,
  "scope": "issue",
  "issueId": "9c1e...-uuid",
  "stream": null,
  "projectId": "matrix-a1b2c3d4",
  "entry": { "id": "h_...", "time": "...", "actor": "...", "email": "...", "text": "...", "field": "...", "value": "...", "origin": "authored", "sortKey": 1738594440000, "sig": "...", "pubKey": {...} }
}
```

`scope` is `"issue"` or `"project"` (`issueId` present only for the
former); `stream` is a comment-stream field id, or `null` for an
ordinary field/history entry. `entry` is exactly the signed shape
documented above for any other history entry, with one deliberate
omission: never `keyRef` — the `keys`-registry dedup above is a
JSONL-*file*-size optimization that doesn't apply once every entry is
already its own independently-sized Matrix event; inline `pubKey` per
event is simplest and correct here.

**`projectId` (tracker #149, added after the initial shape shipped)**:
which local project this entry belongs to. A room is not required to
hold only one project — importing an existing project (from a Tauri
instance, say) into a room must keep that project's own identity rather
than getting mangled into "the" room's one project, so a room's timeline
can carry more than one project's entries interleaved. An entry with no
`projectId` at all is the *original* shape, from before this field
existed: `hydrateProjectFromMatrixTimeline` treats a missing `projectId`
as belonging to whichever project is being hydrated by default
(`includeUntaggedEntries: true`, the default), so an already-live room's
pre-existing history keeps resolving to the same project it always did.
A caller hydrating any project OTHER than that original default one must
pass `includeUntaggedEntries: false` explicitly, so a second project
never silently absorbs the first project's untagged history. Every entry
a client sends should carry its real `projectId` going forward — omitting
it is a legacy shape to keep *reading*, not one to keep *writing*.

**Project index (tracker `f6b39bf0`, live-reported rate-limit incident):
a Matrix STATE event, `work.wigwag.project`, one per project
(`state_key` is the project id itself, content carries no authoritative
data — a project's name/fields/issues are still derived purely from its
signed timeline entries, exactly as before).** Two independent reasons for
this, not one: a current-state fetch (`GET /state`) is always instantly
and completely readable, immune to how much unrelated room traffic sits
between "now" and when a project was created — unlike scanning a
timeline, which might have to page arbitrarily far back to find the one
event that matters. And Matrix's own power-level model gates STATE events
at `state_default` (typically 50) by default, unlike ordinary messages
(`events_default`, typically 0) — Tom's explicit call was to lean on
exactly this as a real *access-control* gate, not just a discoverability
optimization: **only room moderators can create a new project.** No
bootstrap override lowers that bar; a room that wants ordinary members to
create projects needs its own moderator to grant one explicitly (same
pattern any Matrix bot bootstrapping a low-privilege custom event type
uses), which this project does not do automatically.

This is a deliberate, permanent divergence from User Scoped Local Mode
(where "+ New project" is unconditional): Room Scoped Widget Mode has a
real **"no projects yet"** state. A brand-new, empty room shows exactly
that — never a silently-synthesized default project the moment it's
opened.

**Deleting a project (tracker `5adde8ac`).** The same state event,
rewritten with `{ v, deleted: true, deletedAt, deletedBy }` — so deleting
is moderator-gated exactly like creating. A deleted project is hidden for
everyone: discovery never lists it (even if timeline entries still
evidence it, overriding the grandfather clause below), its snapshot is
never downloaded, and its timeline entries are dropped as they're read.
Nothing is redacted: the entries stay in the room, so a delete can be
recovered by hand. Final in this version — any `deleted: true` event for
an id marks it deleted, whatever its order; there is no undelete.

**Backward compatibility.** Every room using wigwag before this event type
existed has projects with no `work.wigwag.project` state event at all —
requiring one retroactively would silently orphan them. `discoverProjects`
treats a project as existing if *either* a state event names it (the
going-forward path) *or* it's already evidenced by real timeline entries
(the grandfather clause — matches the exact discovery rule that existed
before this feature: an untagged entry, or any entry carrying a real
`projectId`, is taken as proof that project already exists). Only
genuinely *new* projects, created after this shipped, go through the
moderator gate. The one thing that *did* change for old rooms: connecting
to a room with truly nothing in it (no entries, no state event) now
reports zero projects — the old unconditional "always at least the legacy
default" fallback is gone.

Ongoing discovery rides two different mechanisms depending on when it's
needed. At `connect()` time, the reliable source is a real current-state
fetch (`getMatrixRoomState`/the widget's own best-effort `read_events`
equivalent), immune to room chattiness. During an already-connected
session, a state event is also an ordinary timeline event at the position
it was sent — so a project a moderator creates mid-session rides the
existing type-filtered timeline poll naturally (the same `pullMore`
mechanism every other event type already uses), with no separate polling
path required.

Each discovered project's label prefers its own real derived name
(`deriveProjectName`, see "A project's name is also derived from a log"
above) computed from that project's own project-scope entries in the
pulled timeline; a project with no rename entry of its own yet falls back
to a generic `Project <short-id>` label until it gets one. `createMatrixBridge`'s
public interface is split into `connect()` (probe the room, fetch the
project index, pull history, run discovery) and
`openAll(projects, defaultProjectId)` (bootstrap and bridge *every*
discovered project, then pin the local "active" one to whichever is meant
to be shown first — tolerating `projects: []` cleanly for the empty-room
case). There is deliberately no "which project would you like to open?"
prompt for an already-existing set: the room's own data already tells you
everything that exists, so every discovered project is bootstrapped and
immediately available through wigwag.html's own switcher (left fully live
-- see below) rather than gating access behind a one-time choice.
`defaultProjectId` prefers the room's own legacy/default project when it's
among the discovered set, falling back to the first discovered project
otherwise (a room holding only explicitly-tagged projects, no
legacy/untagged content at all, never produces a legacy default to
prefer) — a future refinement could remember per-viewer "last looked at"
instead, the same way wigwag.html's own `lastActiveProjectByIdentity`
already does across identity switches.

**Creating a project, and what happens on rejection.** `adoptLocalProjects`
(any not-yet-bridged project this browser holds locally — an import, "+
New project", or wigwag.html's own delete-fallback) now calls
`transport.createProject(projectId)` *before* bridging anything. Only on
success does the project get pushed/bootstrapped as before. On rejection
(a non-moderator, a real 403) the optimistically-created local project is
rolled back — removed from `PROJECTS_KEY`'s milestone list, which notifies
the iframe via the existing `wigwag:storage-changed` mechanism — and a
distinct `wigwag:room-write-rejected` message (`{projectId, reason}`)
tells wigwag.html to show a real, human-readable error. This is the second
half of the double-send incident's own lesson: a rejected or failed write
must never look like it succeeded. wigwag.html shows this both as a
dismissible banner (an existing project's own "+ New project" rejected)
and inline on the empty-room screen itself (the first project rejected).

**Widget mode has no local-only/private project concept.** Tauri/browser
wigwag.html is organized around *identity* as the container -- you can
hold several, and a project with no `identityId` ("Shared with you") is a
real, meaningful holding state waiting for you to attribute it to one.
Widget mode is organized around the *room* instead: there is exactly one
(auto-bootstrapped) identity, so that limbo state has no reason to exist.
Any project this browser comes to hold locally while connected --
imported, created via "+ New project", or produced by wigwag.html's own
delete-fallback (auto-creating a blank project when the last one is
deleted) -- is adopted unconditionally: `createMatrixBridge` tracks a
*set* of bridged project ids rather than one, and a `wigwag:local-write`
message for `PROJECTS_KEY` (see below) triggers `adoptLocalProjects()`,
which normalizes the new project's `identityId` (see identity, below) and
bulk-pushes its existing history to the room tagged with its own id,
preserving each entry's real original signature/authorship.

**Room Scoped Widget Mode: a storage substrate, not a storage location.**
This is a permanent architectural commitment, not a bug fix — see
tracker `f6b39bf0` ("Two permanent storage models: Room Scoped Widget Mode
vs User Scoped Local Mode") for the full framework, and Tom's own words on
the requirement (`f6b39bf0`/`#153`): *"the objective of room scoped widget
mode is that all the data lives securely managed under the same conditions
as in the room. Decrypting and storing in local browser storage managed by
the wigwag client is a fail."* An earlier version of this file relied on
wigwag.html and this page sharing the SAME real browser localStorage
(same-origin parent/iframe pairs share it natively) and closed a
subsequent cross-room leak by *namespacing* that shared storage
(`storageNamespacePrefix()`/`?storageNamespace=`) — both are gone now,
because namespacing only stops two rooms' plaintext colliding in the same
bucket, it doesn't stop decrypted room content being persisted, at all, in
a store wigwag itself controls.

The fix: wigwag.html's `docKey(projectId)`/`PROJECTS_KEY` content never
touches real browser storage in Room Mode at all. A top-level
`let localStorage = ...` inside wigwag.html's own script (a classic,
non-module script — this legally shadows the platform global for every
method in the file that closes over this scope) resolves to either the
real `window.localStorage` (Local Mode) or an in-memory, `Storage`-shaped
shim (`createRoomModeStorageShim`) for exactly `PROJECTS_KEY` and
`docKey(projectId)` — everything else (per-device UI prefs, `SECRETS_KEY`)
passes through to real `localStorage` unchanged in both modes. `IDENTITIES_KEY`
is also deliberately excluded from the shim — see "Identity in Room Scoped
Widget Mode" below.

Since tracker #187 (migrating the project doc + merge log off
localStorage onto IndexedDB, Local Mode's own copies having outgrown
Firefox's ~5MB per-origin quota), the above is mediated through one more
layer for `docKey(projectId)`/the merge log specifically: every read/write
site calls a small `docStore` abstraction, which branches *before*
touching any storage identifier at all. In Local Mode it reads/writes
real IndexedDB (`wigwag-docstore`), bypassing `localStorage` (real or
shimmed) entirely for the doc/merge-log. In Room Mode it calls the exact
same shimmed `localStorage.getItem`/`setItem` calls this section already
describes — Room Mode's own code path is deliberately untouched by #187,
right down to the literal call sites. `PROJECTS_KEY` itself is unaffected
by any of this in either mode — the project *index* (which ids exist,
which is active) was never part of #187's scope, only the per-project
document and its merge log were.

wigwag.html and this page talk over a small `postMessage` protocol instead
of shared storage:

- `wigwag:hello` (iframe → host, once at boot, only when
  `window.parent !== window` and the URL carries no legacy
  `?storageNamespace=` — see the migration note below): "is a Room Scoped
  Widget Mode host listening?"
- `wigwag:hello-ack` (host → iframe): `{ capabilities: { mode: 'room',
  multiIdentity: false, sharedProjectContext: true }, snapshot: {
  <PROJECTS_KEY/docKey(id) → JSON string>, ... }, matrixUserId,
  fallbackDisplayName }`. By the time a real connection's iframe sends
  `wigwag:hello`, this file's own `openAll()` has already fully populated
  its own in-memory `localStorage` shim (same shim mechanism, mirrored on
  this side — see `window.__wigwagHostStorage`, exposed read-only for test
  introspection only), so the ack answers immediately with the current,
  complete snapshot — no further round-trip needed for it.
  `wigwag.html`'s constructor defers its whole boot sequence
  (`runBootSequence()`) until this ack arrives (`roomModeBootstrapping`
  state, a small loading screen), rather than running it against an empty
  shim and bootstrapping a phantom blank project/identity (the
  "placeholder pollution" failure mode).
- `wigwag:local-write` (iframe → host): `{ key, newValue }` — a local edit
  to push to Matrix. This file's `onFrameMessage` applies it to its own
  shim and reacts exactly like the old `storage`-event listener did
  (`adoptLocalProjects()` for `PROJECTS_KEY`, `pushNewLocalEntries(id)` for
  a bridged project's `docKey`).
- `wigwag:storage-changed` (host → iframe): `{ key, newValue }` — a remote
  (or another locally-adopted project's) change to apply. The iframe's
  shim updates its own map and dispatches a **real `StorageEvent`** shaped
  exactly like the native cross-tab one — wigwag.html's existing
  `_onStorageEvent` needs zero changes to handle it.

Cross-room isolation now falls out structurally, not from namespacing:
each room's bridge instance (this file) and each widget's iframe
(wigwag.html) get their own private in-memory `Map`, existing only for
that one page/connection — there is no shared bucket for two rooms'
content to ever collide in, so the `MATRIX_BRIDGED_ROOMS_KEY` registry
this session's first fix introduced is gone too (it solved exactly the
problem namespacing solved, at a different layer — both superseded by
removing the shared bucket entirely).

**Identity in Room Scoped Widget Mode.** A signing keypair is a device
credential, not room content — the same category as any real Matrix
client's own E2EE device keys, which every client legitimately keeps
locally — so `IDENTITIES_KEY` is deliberately **not** part of the shim: it
stays in wigwag.html's real, unshimmed, unprefixed `localStorage`,
persisting across reloads/reconnects exactly like Local Mode's identities
always have, and shared (correctly) across every room this browser ever
bridges. `resolveRoomModeIdentity(matrixUserId, fallbackDisplayName)`
(wigwag.html) does the MXID-keyed find-or-create — label = the room
display name (cosmetic, local, unsigned, never used for attribution, since
a Matrix display name is user-settable and would make impersonation
trivial), `email` carries the Matrix user id itself (the one signed,
human-readable "who did this" slot wigwag's fixed entry shape has). This
runs once, right after the handshake ack and before `runBootSequence()`,
so `ensureDefaultIdentityIfNeeded`'s own "already exists, skip" check sees
the real, resolved identity rather than bootstrapping a fresh, wrong one.
`bootstrapLocalStorage` (this file) only resolves *which* MXID is
connecting (`transport.whoAmI()`) and hands it over in the ack — it has no
access to identities at all any more, and pushes a new project's milestone
with `identityId: null`; wigwag.html's own `persistProjectIndex()`
self-corrects any project it finds with a falsy `identityId` to the
now-resolved `activeIdentityId` (covers both the initial snapshot and any
later import/"+ New project", uniformly, once per occurrence).

**Historical note**: wigwag.html's constructor still checks for a
`?storageNamespace=` URL param and, if present, skips the handshake
attempt entirely (normal Local Mode-shaped boot). No real host sets this
param any more — the host that once did (real shared-storage poking, then
namespaced shared-storage poking) is fully gone, replaced by the handshake
protocol above. The check is kept purely as a low-cost defensive guard
(a stray/older embedder passing this param would otherwise stall the
handshake's multi-second timeout on every visit for no reason), not
because anything in this codebase still produces it. `storageNamespacePrefix()`/
`STORAGE_NS` themselves (the wigwag-core.js/wigwag.html mechanism that
namespacing depended on) have been removed entirely, not just superseded.

**Layout proposal (tracker `#169`/`4f07e72b`, design handoff
`table_layout.zip`): a second Matrix STATE event, `work.wigwag.layout-proposal`,
one per project — `state_key` is the target **project** id, the same
convention `work.wigwag.project` above already uses, deliberately *not* a
single room-wide key, since a room can hold more than one project and
their proposals must never collide.** A room moderator captures the
current column set/order/widths/freeze point and sends it as this state
event's content:

```json
{ "v": 1, "columnOrder": ["__title__", "priority", "__comments__"], "columnWidths": {"priority": 220}, "hiddenFieldIds": ["status"], "freezeColId": "priority", "proposedBy": "Alex", "proposedAt": 1738594440000 }
```

Moderator-gating rides the exact same mechanism as project creation:
Matrix's own power-level check on the state write (`state_default`,
typically 50) is the actual enforcement, client-side-mirrored (purely for
UI discoverability — the toolbar icon is hidden entirely for a
non-moderator, never merely disabled) by re-implementing that same rule
against a `m.room.power_levels` state read (`isModeratorForStateEvent` in
wigwag-core.js). "Only one proposal shown at a time, a newer one replaces
an unaccepted older one outright" is a property of the protocol itself,
not app logic: one state event holds exactly one value per `state_key`,
so a second send for the same project is a plain overwrite. Every
recipient (including the sender) sees a banner with a mini preview strip
and Accept/Dismiss; **accepting is purely a local cosmetic-preference
change** — it writes to the same per-device, per-room `COLUMN_WIDTHS_KEY`/
`COLUMN_ORDER_KEY`/`HIDDEN_FIELDS_KEY` entries (see "Cosmetic, per-browser
preferences" above) a manual drag-resize/reorder/hide/freeze already goes
through. It never appends a project-history entry and is never
exported/merged — a fresh export or a totally different viewer's own
local layout is completely unaffected by anyone else's proposal, accepted
or not.

**Room snapshot: connect stops meaning "replay the whole timeline."**
Tracker `f6b39bf0`/`#153`, `f1c7098f`/`#154`: without a snapshot, every
connect (by every viewer, forever) replays a project's entire append-only
history from scratch. That got genuinely painful two ways in the same
session — live-reported piecemeal/wrong-project loading from incomplete
pagination (fixed separately, see above), and the pre-existing structural
problem that a new member joining an E2EE room can't decrypt Megolm
sessions from before they joined, so old history is undecryptable to them
regardless of pagination. NeoBoard's answer — a periodic full snapshot, so
a client only ever needs the *latest* one — fixes both for the same
reason: neither problem matters if a fresh connect doesn't need old
history at all.

This is **not** a squash to current values — "history is the sole source
of truth" (above) still holds; every entry keeps its own real signature,
only *where it lives* changes. It's a repackaging of a project's full
history-so-far into fewer, more recent events. This is also what makes it
a real E2EE fix, not just a pagination one: a fresh snapshot is a *new*
event, encrypted under whatever Megolm session is current when it's sent —
a member who joined after the original entries but before the snapshot
still gets it, since they're a current member when the snapshot's own
session is shared, unlike the old individual entries.

**Update (tracker `f6b39bf0`, live-reported rate-limit incident): a
snapshot's payload is one client-side-encrypted media blob, not chunked
events.** The original event-chunking design above (kept in this
paragraph for history) turned out to BE the problem it was meant to
solve, not just an efficiency question: a 1500-entry project chunked at
25/event meant ~60 sequential room-event sends — exactly the kind of
burst a real homeserver's rate limiter targets — and a chunk send that
permanently failed partway through left a manifest promising N chunks
with fewer actually delivered, which (correctly, by the completeness
rule) gets discarded entirely on read, taking the *whole* project down
with it, not just some missing entries. Since bulk-adopt sends a project's
history *only* as a snapshot (no batch-entries fallback, see the
double-send fix above), that meant a large enough import under sustained
rate limiting could make the entire imported project silently vanish.

A single encrypted blob has no such partial state: either the
download+decrypt+hash-check succeeds, or the snapshot didn't happen and
it's a full tail replay — nothing in between. It also cuts the write side
from ~60 room-event sends to ~2 (one media upload, one small manifest
event), almost entirely avoiding the per-room event-send rate limiter this
incident actually hit.

- **`work.wigwag.snapshot`** (manifest, one event, unchanged type):
  `{ v, projectId, snapshotId, cutoffSortKey, mxc, size, encryption, format }`.
  `cutoffSortKey` is the highest `sortKey` among included entries, so a
  "tail" pull afterward knows to fetch only entries newer than this.
  `mxc` is the uploaded blob's own `mxc://` URI; `encryption` is
  `{ key, iv, hashes: { sha256 }, v: "v2" }` — the same shape Element
  already uses for encrypted images/files in E2EE rooms (AES-CTR, a JWK
  key, base64 iv/counter), not a bespoke format. `work.wigwag.snapshot.chunk`
  no longer exists.
- **The blob is the project's `.wigwag` file** (tracker `6d5ce852`,
  step 1 of one sync architecture across every surface): exactly the bytes
  "Save project file" writes — the export header line, then the records —
  AES-CTR encrypted. The manifest says so with `format: "wigwag"`. One way
  to write a project and one way to read it, whether it lives in a file, a
  GitHub repo or a room. Written by `buildWigwagSnapshotFile` from the
  room's own records (`wigwagFileBodyFromMatrixItems`, through the same
  `buildSourceText` every export uses), and read back with
  `matrixItemsFromWigwagFile`, which takes the records straight from the
  file's lines (not `parseJsonl`, which builds the app's working objects)
  with every entry's public key inline again. The header names the Matrix
  user; it isn't signed while the room bridge lives in the host page,
  which has no signing key — every entry inside carries its own signature.
- A manifest **without** `format` holds the original blob: a JSON array of
  `matrixEventContentFromEntry` outputs. It's still read, and a room whose
  latest snapshot is in that format gets a new `.wigwag` one at the first
  snapshot check after connecting. Once every room has been through that,
  the old reader goes. The media repo provides no confidentiality on
  its own — the manifest event carrying the key material is what's
  actually protected (an ordinary Megolm-encrypted room event like any
  other), so only a current room member who can decrypt the manifest ever
  gets the key needed to decrypt the blob.

`findLatestSnapshotManifests(rawEvents)` (wigwag-core.js) is pure and
synchronous — picks, per project, the manifest with the highest
`cutoffSortKey` out of whatever's already been pulled. Actually resolving
one is separate and async: `resolveSnapshotPayload(manifest, {downloadFn})`
downloads the blob, verifies its sha256 hash **before ever attempting to
decrypt** (a corrupted/tampered blob is caught cleanly this way), decrypts,
and JSON-parses. Any failure at any step — download, hash mismatch,
decrypt, malformed JSON — resolves to `null`, treated by the caller
exactly like "no snapshot exists": strictly additive, a room with no
snapshot (or an unresolvable one) behaves exactly as it always has.

`createMatrixBridge`'s `connect()` (wigwag-matrix-host.html) finds the
latest manifest per project, resolves each (now a real per-project
network round trip, unlike the old chunk-reassembly which came for free
from already-pulled events), and re-wraps resolved items as synthetic
`work.wigwag.entry`-shaped events, combined with the "tail" — plain entries
the pull also found, filtered to `sortKey > cutoffSortKey` for any project
with a resolved snapshot. `discoverProjects`/`hydrateProjectFromMatrixTimeline`
need **zero** changes for this — they can't tell a snapshot-sourced entry
from a directly-pulled one, by design.

Media repo access: the *direct* transport uploads via the plain,
still-current `POST /_matrix/media/v3/upload` and downloads via the newer
authenticated `GET /_matrix/client/v1/media/download/...` (MSC3916 moved
download/config under `/_matrix/client/v1/media/*` and deprecated the old
unauthenticated download endpoint, but explicitly left upload alone,
pending a future MSC). The *widget* transport reaches the media repo via
MSC4039 ("Access the Content repository with the Widget API") — the
`org.matrix.msc4039.upload_file`/`download_file` actions, still
unstable/unmerged as of this writing but confirmed implemented in
matrix-widget-api since v1.9.0 and in Element's react-sdk; `data.file`/
`response.file` are a raw `XMLHttpRequestBodyInit` (a Uint8Array,
structured-clonable through `postMessage` directly), never base64.

Writing a new snapshot (`pushSnapshotForProject`, wigwag-matrix-host.html)
happens three ways, checked in `pushSnapshotIfDue`: **always**,
immediately after a bulk-adopt — the exact scenario that produced the
original live bug, a bulk import's entries dominating the most recent page
of history and burying an older project further back than a single
connect's pull reached; **by entry count**, once a project accumulates
`SNAPSHOT_ENTRY_THRESHOLD` (200) entries since its last snapshot; and **by
age**, once `SNAPSHOT_MAX_AGE_MS` (24h) has passed since its last snapshot
— a floor, not a replacement, for a project whose edits trickle in too
slowly to ever cross the count threshold but still accumulate an
ever-larger never-snapshotted tail over months. A project's "last
snapshotted at" clock is seeded from a resolved snapshot's own `createdAt`
(wall-clock ms the manifest was written, tracked alongside `cutoffSortKey`
specifically because a quiet project's last real *edit* can be long before
today even on a fresh snapshot) if one already exists in the room at
connect time, or lazily to "now" the first time a not-yet-snapshotted
project is checked — never to "the epoch," which would make every
brand-new project look infinitely overdue and force an immediate, pointless
snapshot the moment it's first polled.

The count/age check itself runs on **every** successful poll tick for
every bridged project, not only ticks that found new remote events — the
age floor exists specifically to catch a project that has gone quiet, which
by definition has nothing new to reconcile; gating the check on "found new
events" would mean the one case the floor is meant to catch never gets
checked at all.

Multiple viewers independently crossing either threshold around the same
time is wasteful (redundant writes, and an orphaned unreferenced blob from
the losing writer) but harmless — resolution is idempotent, newest-
`cutoffSortKey` wins, and there's no cross-viewer coordination lock. The
upload itself shares the same retry-on-429 mechanics
(`fetchWithMatrixRetry429`) every other Matrix write in this file uses.

**Explicitly not attempted**: cleaning up/redacting superseded snapshots
or their now-orphaned media blobs (they sit forever under this design — a
real room/media-repo-size cost over a long enough time, but not a
correctness problem, and premature before the mechanism itself was
proven); multi-blob splitting for a snapshot whose encrypted payload
would exceed the homeserver's own upload size cap (skip writing a
snapshot for that project and fall back to full replay, rather than
attempting and failing confusingly — a genuine v1 gap if a single
project's history ever grows large enough to hit it); and, for the
*widget* transport specifically, skipping the fetch of old pages entirely
once a snapshot is found — MSC2876's `read_events` continuation token
isn't reliably guaranteed to terminate (confirmed live, see the
pagination fix above), so a multi-page skip-ahead loop there risks a
worse bug than the one being fixed. The *direct* transport's standard,
reliable Matrix `/messages` pagination could support that optimization
safely; not built yet, since snapshot-aware hydration alone already
delivers the real value (a correct result, and a much smaller amount of
data that actually needs to be *processed*) without it.

`num` is **derived**, never stored: sorted by each issue's own earliest
entry `sortKey` (id as tiebreak) on every load, since Matrix's timeline
has no serialization point equivalent to GitHub's sha-conditional PUT —
two clients creating an issue "simultaneously" is a real possibility, and
deriving `num` this way means it self-corrects on the next load rather
than two issues ever colliding on one number.

## Merge algorithm

Merging is always **pairwise**: your local working copy vs. one incoming
file ("Import & merge…"/"Apply update…"). There's no lamport clock or
vector clock — every history entry already has a stable `id` and a real
timestamp (`sortKey`), which is enough for id-diffing against shared
history without needing a logical clock at all. GitHub sync and the
Connect Remote first-pull apply **immediately** — nothing blocks on a
human decision there, since neither carries a real export
envelope/signature to gate on in the first place. Apply Update's own
file/paste path is different (tracker #124, 5c3051e9): it computes the
same merge but holds it as a **pending** decision, showing a real
provenance card before anything lands — see "The pre-merge gate" below.
Once a merge is actually applied (by either path), the computation
itself proceeds identically:

1. Match issues across the two files by `id`.
2. Issues present in only the incoming file are added directly, tagged
   with an **unsigned** system note ("Merged in from import") — nobody
   authored the union itself, so nothing to sign.
3. Issues present only locally are left untouched.
4. For issues in both files: `history` is unioned by entry `id` (a
   content-based fallback key covers pre-signing/seed entries that
   predate `id`) and re-sorted by `sortKey`; each `commentStreams[fieldId]`
   array unions the same way, independently per field. `values`/`fieldRefs`
   are re-derived fresh from the unioned
   history — whichever entry has the higher `sortKey` naturally wins,
   with no field-by-field staging step.
5. The schema merges the same way, one level up: `projectHistory` unions
   by entry id, `fieldDefs` re-derives from the result.
6. `applyLinkedRules` re-runs on every merged issue, so bound fields
   recompute fresh from the merged data rather than trusting either side's
   stale derived guess.
7. **Nothing is ever silently lost.** A losing edit (lower `sortKey`) is
   still sitting right there in that field's own history — recoverable
   the same way any other edit is, by opening the issue.

### The merge notice

Per field, per issue, the app still checks whether *both* sides had
`origin: "authored"` history entries the other hadn't seen (derived
entries don't count — see above) — the same condition that used to gate a
blocking conflict-resolution modal, and once drove a small dismissible
notice dot on the affected row's title cell (removed — unwanted UI, no
replacement needed). The detection itself is still real: for a scalar
field it's recorded as a `newest-edit-wins` entry in the local-only merge
log (see the export-envelope/merge-provenance section above); for a
prose (`type:'text'`) field, tracker #123 (d100c705) additionally runs a
real three-way merge instead of just picking a winner — see that
section's own description of conflict markers.

### The pre-merge gate

Tracker #124 (5c3051e9), Part C of the merge_provenance.zip handoff:
Apply Update's file/paste path (**not** GitHub sync or Connect Remote,
which stay instant — see "Merge algorithm" above) computes the merge via
`previewMerge` but doesn't apply it, stashing the result as
`pendingMerge` UI state. This renders a real `merge-card` overlay: the
export's provenance (`classifyExportProvenance`'s own signed/unsigned/
changed/damaged state, with a key-trust strip offering "Trust this key"/
"Keep the old one" when a sender's key changed), and a per-issue,
per-field breakdown of what the merge would do. Per Tom's own explicit
call — *"nobody picks or chooses about individual state changes — the
merge applies en masse or not at all"* — nothing here is ever a
per-field decision: "Merge update" (`confirmPendingMerge`) applies the
whole computed result exactly as previewed; "Not now"
(`cancelPendingMerge`) discards it entirely, with zero side effects
either way until a decision is made. A damaged/unsigned/changed
signature is surfaced for a human to weigh, never a hard block — per the
handoff's own rule that signature state never silently refuses a merge.

### Merge History and "Back out this update"

A new Project Panel section (alongside Notes/Sync & Export/Danger Zone)
lists every past merge from the local-only merge log, most recent first,
each expandable into the same real per-issue/per-field detail the gate
itself showed, plus (this being a look at the past rather than a
decision about to be made) a per-field **Level 3 timeline**: both sides'
real history entries for that field, joined live via
`buildMergeFieldTimeline` against the issue's own current history — so a
later redaction is reflected automatically rather than ever duplicating
content into the log. The nav item badges only when
`mergeRecordNeedsAttention` finds something genuinely unresolved (an
un-decided key change, a damaged signature, or a prose field that still
literally carries unresolved conflict markers in its *current* value) —
never just because a merge happened.

"Back out this update" reverts every **issue** field from one merge
that's still safe to revert, as **one whole-transaction action** — same
"all or nothing" rule as the gate itself, never a per-field pick. The
project's own Notes field is not part of this: its merge-reconciliation
entry (see above) is appended straight to `projectHistory` via
`appendProjectHistory`, the same path a live edit uses, not through
`mergeIssueSummaries`/the local merge log at all — a merge that changed
only Notes leaves nothing for "Back out this update" to show or revert.
Reverting a Notes merge today means editing the Notes text by hand, the
same as undoing any other live edit. Because
wigwag's history is append-only, backing out can't delete or mutate the
merge's own entries; instead `computeMergeRollbackEntries` writes a
**new** signed entry per field, restoring its pre-merge local value
(`preMergeLocalEntryId`). A field is refused — skipped, with a reason,
never silently clobbered — when its current latest entry no longer
matches what the merge itself produced (`fieldStillSafeToRevert`),
meaning something has genuinely edited it again since; when its
pre-merge entry has since been redacted; or when the field itself has
been deleted from the schema.

## Export modes

- **Full**: `history` (and `projectHistory`) as-is, every entry retained
  (`Export as JSONL (full history)`).
- **Squashed**: per field, only the latest `field`-tagged entry survives
  (regardless of `origin`) in both `history` and `projectHistory`;
  narrative entries (creation, merge notes) and every `commentStreams`
  entry are always kept in full, since they're content you'd lose, not
  just a recomputable audit trail (`Export as JSONL (squashed)`).

## Explicitly out of scope

- Jira/Salesforce live-pull requires auth the app doesn't implement; only
  anonymous public GitHub reads are live-fetched. Jira and Salesforce
  fields each work through their own user-supplied proxy URL instead.
- Automatic conflict-*prevention* policies beyond latest-sortKey-wins —
  there's no locking or optimistic-concurrency check before a merge
  applies; the lightweight notice is purely informational, after the fact.
- Field/column deletion is a direct, unlogged mutation — not tombstoned or
  recoverable from history, same as issue deletion.
- Any cryptographic guarantee stronger than TOFU — see "Identity and
  signing" above. This was a deliberate design choice, not a gap to close
  later.
