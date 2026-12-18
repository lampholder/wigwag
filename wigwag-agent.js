#!/usr/bin/env node
// CLI for interacting with the live wigwag tracker (the project this repo
// itself is developed against) as the persistent "Claude" identity -- see
// `wigwag_tracker` at the repo root for the identity/credentials this
// reads, and CLAUDE.md for when to use this (backlog/TODO tracking for
// wigwag itself lives in that tracker, not in scratch markdown files).
//
// Usage:
//   node wigwag-agent.js list
//   node wigwag-agent.js next
//   node wigwag-agent.js show <id-prefix>
//   node wigwag-agent.js add-issue "Title text"
//   node wigwag-agent.js comment <id-prefix> "Comment text"
//   node wigwag-agent.js set-field <id-prefix> "<Field label>" <value>
//     (value is an option's exact label for a select field, or plain
//     text for a text field)
//
// `next` is the polling primitive for tracker issue #71 (cf3ea04c):
// driving a Claude Code loop directly off wigwag issues, scoped to
// whichever ones a human has explicitly promoted to Status = "Next".
//
// How it works: a thin wrapper around wigwag-cli.js, which reads and
// writes through wigwag-core.js directly in Node -- real signed history
// entries, the same merge and push logic the app uses. The GitHub token
// stays in this Node process; it is never handed to a browser page. (This
// used to drive a headless wigwag.html, but the web build no longer does
// GitHub sync or holds credentials at all -- that's desktop-only.)
//
// Each call works in a fresh, empty temporary checkout: pull (required --
// a failed pull aborts before anything is written), run the command, and
// for writes push straight back. No local copy survives between calls, so
// nothing stale can ever be pushed. The repo location comes from the
// `wigwag:` link in wigwag_tracker.
const fs = require('fs');
const os = require('os');
const path = require('path');
const core = require('./wigwag-core.js');
const { repoLocationFromTrackerLink, CONFIG_FILENAME } = require('./wigwag-file-store.js');
const cli = require('./wigwag-cli.js');

const IDENTITY_PATH = path.join(__dirname, 'wigwag_tracker');
const COMMANDS = ['list', 'next', 'show', 'add-issue', 'comment', 'set-field'];

// Incident, 2026-10-31 (tracker issue d5e8dbe6): a local build whose
// FORMAT_VERSION doesn't match the remote file has no backward-compat
// read path (by design, see docs/FORMAT_V2.md), so it reads every issue
// as empty and would push that blanked state back. Checked with a plain,
// unauthenticated raw-content fetch, independent of the code being
// guarded. Fails CLOSED: only a confirmed match, or a confirmed 404 (no
// file yet, nothing to blank), lets a call proceed -- "couldn't tell" is
// refused just like "confirmed wrong", since treating an inconclusive
// read as fine is exactly how that incident happened a second time.
async function fetchRemoteFormatVersion({ repoOwner, repoName, repoPath }) {
  const url = `https://raw.githubusercontent.com/${repoOwner}/${repoName}/HEAD/${repoPath}`;
  // Node's built-in fetch doesn't honor HTTP(S)_PROXY on its own; curl
  // does, so it's the fallback for a proxied sandbox. 64MB maxBuffer:
  // tracker.jsonl outgrew execFileSync's 1MB default once already
  // (2026-11-08), which silently refused every connection.
  const { text, status } = await (async () => {
    try {
      const res = await fetch(url);
      return { text: res.ok ? await res.text() : null, status: res.status };
    } catch (e) {
      try {
        const { execFileSync } = require('child_process');
        const out = execFileSync('curl', ['-s', '-w', '\n%{http_code}', url], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        const idx = out.lastIndexOf('\n');
        return { text: out.slice(0, idx), status: parseInt(out.slice(idx + 1), 10) };
      } catch (e2) { return { text: null, status: null }; }
    }
  })();
  if (status !== 200 || text == null) return status === 404 ? 'missing' : null;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let obj;
    try { obj = JSON.parse(line); } catch (e) { continue; }
    if (obj.type === 'fields') return obj.formatVersion || 1;
    if (obj.type === 'wigwag.export') continue;
  }
  return null;
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (!COMMANDS.includes(cmd)) {
    console.log('Usage: node wigwag-agent.js <list|next|show|add-issue|comment|set-field> [args]');
    console.log('  list');
    console.log('  next');
    console.log('  show <id-prefix>');
    console.log('  add-issue "<title>"');
    console.log('  comment <id-prefix> "<text>"');
    console.log('  set-field <id-prefix> "<field label>" <value>');
    process.exitCode = cmd ? 1 : 0;
    return;
  }
  const loc = repoLocationFromTrackerLink(IDENTITY_PATH);
  if (!loc) throw new Error('Could not find a wigwag: link (with a github.com from= param) in ' + IDENTITY_PATH);

  const remoteVersion = await fetchRemoteFormatVersion(loc);
  if (remoteVersion !== 'missing' && remoteVersion !== core.FORMAT_VERSION) {
    throw new Error(remoteVersion == null
      ? `Refusing to continue: couldn't confirm the remote tracker's format version (${loc.repoOwner}/${loc.repoName}/${loc.repoPath}).`
      : `Refusing to continue: the remote tracker is format v${remoteVersion} but this checkout's wigwag-core.js is v${core.FORMAT_VERSION}.`);
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wigwag-agent-'));
  try {
    fs.writeFileSync(path.join(dir, CONFIG_FILENAME), JSON.stringify({
      githubRepo: loc.repoOwner + '/' + loc.repoName, githubRepoPath: loc.repoPath, githubRepoBranch: ''
    }));
    const base = ['--dir', dir, '--identity', IDENTITY_PATH];
    // The CLI's own pre-pull is best-effort (warns and carries on); here a
    // failed pull must stop everything, since the checkout is empty.
    await cli.main(base.concat(['pull']));
    await cli.main(base.concat([cmd], args));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch(err => { console.error(err.message || err); process.exitCode = 1; });
