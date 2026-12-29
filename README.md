# wigwag

A GitHub-Projects-style issue tracker that isn't siloed: the data is a
single plain-text `.wigwag` file (JSON Lines) you can put in git, email, or drop in a
shared folder, and the viewer is a static HTML/JS app with no server and
no build step. History is signed and append-only, so two people editing
offline merge back together automatically — the same trust model git
itself uses, applied to a spreadsheet-shaped tracker instead of code.

## Quick start

Open `wigwag.html` directly in a browser (`file://` works fine — there's
no server dependency for local use) or serve it:

```
npm install
npm run serve   # http://localhost:8933/
```

The very first open starts genuinely blank; use "+ New project" or paste
in a `.wigwag` export to load a real dataset. The desktop app opens
`.wigwag` files directly (double-click, or drop one on the window).

## In a Matrix room

A project can live in a Matrix room, where the room's members see and
edit it. In Element, type this in the room (Element adds the widget id
itself):

```
/addwidget https://wigwag.work/widget?matrix_room_id=$matrix_room_id&matrix_user_id=$matrix_user_id&matrix_display_name=$matrix_display_name
```

That page is `wigwag.html` itself, keeping the room's content in memory
only. The desktop app reaches the same rooms in its own window, signed in
through its built-in Matrix client (identity settings, "Add a room…"),
and only connects to encrypted rooms.

## Browser versus desktop

The browser builds (the web app and the Element widget) hold no
credentials and reach exactly one outside service: public GitHub issues,
fetched anonymously. GitHub sync, notifications and context connectors
(custom connectors, GitLab, Jira, Salesforce) are desktop-only (`src-tauri/`).
The web pages carry a Content-Security-Policy that enforces this
(`web-csp.js`, written by `npm run build`).

Nothing a project's data says is run as code. Field rules use wigwag's
own expression language (see `docs/FORMAT.md`), and a custom connector's
macro (desktop-only, written by the user) runs in a sandboxed frame with
no access to wigwag's page, storage or native commands
(`src/macro-sandbox-runner.js`).

## The portable object

**`wigwag.html`, and only `wigwag.html`, is the app.** It's one
self-contained, offline-capable file — markup, styles, and logic all
bundled together, nothing else required at runtime. That's the whole
point: copy this one file anywhere and it works. See `docs/EDITING.md`
before touching it directly, since its own source is bundled in a way
that isn't safe to hand-edit without following that workflow.

Everything else in this repo is infrastructure *around* that one file —
shared logic it's built from, ways to drive it without a browser, and
optional bridges to other systems. None of it is required to just use
wigwag.

## Shared logic

- **`wigwag-core.js`** — the pure, environment-agnostic data/state logic
  (history-to-value derivation, merge, signing, the rule engine, GitHub/
  Jira/Salesforce field pickers, markdown rendering, `.xlsx` export) that
  `wigwag.html` and the CLI tools both need to produce identical results
  from. `wigwag.html` carries its own inline copy, kept in sync by
  `npm run build` (`sync-wigwag-core.js` + `build-wigwag-html.js` — see
  `docs/EDITING.md`). The *shipped* `wigwag.html` still needs nothing at
  runtime — this is a dev-time step for whoever's editing the sources
  under `src/`, not something an end user ever runs.

## CLI tools

Two CLIs:

- **`wigwag-cli.js`** — file-based, no browser, sub-second for most
  commands. Operates on any local directory's `tracker.jsonl`, with
  pull/push to GitHub.
- **`wigwag-agent.js`** — a thin wrapper around `wigwag-cli.js` for this
  project's own live backlog tracker (see `CLAUDE.md`): a fresh temporary
  checkout per call, pulled, edited and pushed in Node.

**`wigwag-cfd.js`** is a separate, standalone cumulative flow diagram
generator for a `.jsonl` export's full history — deliberately kept out of
the app itself (a once-in-a-while retrospective view, not a live-editor
feature).

**`wigwag-validate.js`** is a separate, standalone local schema/sanity
checker for a `.jsonl` export — run it before importing a file you're
unsure of (`node wigwag-validate.js <path>`). It runs the same parse/
derive pipeline wigwag.html itself uses (built on `wigwag-core.js`), so a
clean result means the file is actually safe to import, not just
well-formed JSON. There's no schema validation on import itself today, so
this exists as the local, pre-flight alternative.

## `bridges/` — optional connections to other systems

Everything in `bridges/` is an optional way to connect wigwag to
something external; wigwag.html works completely fine with none of them
running.

- **`*-proxy.js` / `push-relay.js`** — small local relay servers backing
  GitHub/Jira/Salesforce/Google Drive integrations, OAuth, and web push.
  Each has a matching `npm run` script (see `package.json`'s `scripts`).
  `proxy-shared.js` is common plumbing the `*-proxy.js` files share, not
  runnable on its own.

## Everything else

- **`serve.js`** — a zero-dependency static server for viewing
  `wigwag.html` over `http://localhost` instead of a raw `file://` path
  (needed for browser APIs like `Notification` that `file://` can't use).
- **`src-tauri/`** — the optional Tauri desktop-app wrapper around
  `wigwag.html`.
- **`docs/FORMAT.md`** — the `.jsonl` wire format, read/write semantics,
  and merge rules. Load-bearing reading before touching the format.
- **`docs/EDITING.md`** — the required workflow for safely modifying
  `wigwag.html`'s own bundled source. Load-bearing reading before
  touching that file.
- **`tests/`** — the Playwright end-to-end suite (`npm test`).
  `wigwag-core.test.js` and `wigwag-cli.test.js` are plain Node unit
  tests for their respective modules, run directly (`node
  wigwag-core.test.js`).

## Testing

```
npm test                    # full Playwright suite
node wigwag-core.test.js    # core logic unit tests
node wigwag-cli.test.js     # file-based CLI unit tests
```
