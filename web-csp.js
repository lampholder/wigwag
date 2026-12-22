// Content-Security-Policy for the web and widget builds (wigwag.work).
//
// GitHub Pages can't set response headers, so the policy is a <meta> tag,
// written by build-wigwag-html.js into wigwag.html and into the widget
// host page (bridges/wigwag-matrix-host.html). Inline scripts are allowed
// by hash, never by 'unsafe-inline', so HTML injected into either page
// can't run script. The desktop app strips this tag (src-tauri/copy-dist.js):
// it needs its own policy, set in tauri.conf.json.
//
// What this does NOT stop: a page can still leak data by navigating
// somewhere, opening a window, or posting a message to its parent
// (widget mode), none of which CSP can restrict. It narrows the ways
// out and the ways in; it isn't a sandbox.
const crypto = require('crypto');

const META_RE = /<meta http-equiv="Content-Security-Policy" content="[^"]*">\n?/g;

function scriptHash(text) {
  return "'sha256-" + crypto.createHash('sha256').update(text, 'utf8').digest('base64') + "'";
}
// sha256 of every inline <script> the browser would execute (no src, and
// no type or a JavaScript type). Data blocks (application/json, the
// bundler's __bundler/* and text/x-dc) never execute, so need no hash.
function inlineScriptHashes(html) {
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/g;
  const out = [];
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1] || '';
    if (/\ssrc=/.test(attrs)) continue;
    const type = (attrs.match(/\stype="([^"]*)"/) || [])[1];
    if (type && !/^(text|application)\/(javascript|ecmascript)$|^module$/i.test(type)) continue;
    out.push(scriptHash(m[2]));
  }
  return [...new Set(out)];
}

const COMMON = ["default-src 'none'", "style-src 'unsafe-inline'", "img-src 'self' data: blob:", "media-src 'self' data: blob:",
  "font-src 'self' data:", "base-uri 'none'", "form-action 'none'", "object-src 'none'"];

// The app itself. blob: carries the bundler's own unpacked scripts (React
// and its runtime, decoded from the page at load). 'unsafe-eval' is for
// field rules and connector macros a user writes on this device, which
// compile with new Function. connect-src: this site, plus the GitHub
// API: public GitHub issues are the only outside data a browser build
// fetches (no credentials, no sync, no other connectors).
function appPolicy(hashes) {
  return COMMON.concat([
    "script-src " + hashes.join(' ') + " blob: 'unsafe-eval'",
    "connect-src 'self' https://api.github.com",
    "frame-src 'self' blob:", "worker-src 'self'", "manifest-src 'self'"
  ]).join('; ');
}

// The widget host page. connect-src allows any https origin because the
// standalone (direct-homeserver) transport talks to whatever homeserver
// the user enters; in widget mode it only talks to Element by postMessage.
function hostPolicy(hashes) {
  return COMMON.concat([
    "script-src 'self' " + hashes.join(' '),
    "connect-src 'self' https:",
    "frame-src 'self'"
  ]).join('; ');
}

function stripCsp(html) { return html.replace(META_RE, ''); }

// Replaces any existing policy tag with a fresh one right after <head>,
// ahead of every script it governs.
function withCsp(html, policyFor) {
  const bare = stripCsp(html);
  const policy = policyFor(inlineScriptHashes(bare));
  const i = bare.indexOf('<head>');
  if (i === -1) throw new Error('web-csp: no <head> to put the policy in');
  let at = i + '<head>'.length;
  // Keep a leading <meta charset> first, where the browser looks for it.
  const charset = /^\s*<meta charset="[^"]*">/.exec(bare.slice(at));
  if (charset) at += charset[0].length;
  return bare.slice(0, at) + '\n<meta http-equiv="Content-Security-Policy" content="' + policy + '">' + bare.slice(at);
}

module.exports = { scriptHash, inlineScriptHashes, appPolicy, hostPolicy, withCsp, stripCsp };
