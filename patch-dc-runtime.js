// Patches the vendored dc-runtime (the bundle loader stored, gzipped and
// base64-encoded, in src/wigwag-shell.html's __bundler/manifest) so it never
// compiles the app with new Function. Its evalDcLogic instead calls
// window.__wigwagDcFactory, which build-wigwag-html.js defines in a real
// <script> allowed by sha256 hash -- so the page's Content-Security-Policy
// needs no 'unsafe-eval' (see web-csp.js).
//
// Idempotent: run by `npm run build` before build-wigwag-html.js; a no-op
// once applied. If the vendored runtime is ever replaced, this re-applies
// the patch, or fails loudly if evalDcLogic has changed shape.
const fs = require('fs');
const zlib = require('zlib');

const SHELL = 'src/wigwag-shell.html';
const RUNTIME_ID = '8af17af3-9036-4a5f-89ce-46c0ebba85f9';
const MARKER = 'wigwag (patch-dc-runtime.js)';

const ORIGINAL = `  function evalDcLogic(src) {
    //! nosemgrep: eval-and-function-constructor
    const fn = new Function(
      "DCLogic",
      "StreamableLogic",
      "React",
      src + '\\n;return (typeof Component!=="undefined"&&Component)||undefined;'
    );
    return fn(StreamableLogic, StreamableLogic, getReact());
  }`;
const PATCHED = `  function evalDcLogic(src) {
    // ${MARKER}: the app's logic is defined by a real, hash-allowed
    // <script> as window.__wigwagDcFactory, so the page's
    // Content-Security-Policy needn't allow eval. src is never compiled.
    if (typeof window.__wigwagDcFactory !== "function") throw new Error("dc-runtime: window.__wigwagDcFactory is missing");
    return window.__wigwagDcFactory(StreamableLogic, StreamableLogic, getReact());
  }`;

const shell = fs.readFileSync(SHELL, 'utf8');
const OPEN = '<script type="__bundler/manifest">';
const start = shell.indexOf(OPEN);
if (start === -1) throw new Error('patch-dc-runtime: no __bundler/manifest in ' + SHELL);
const bodyStart = start + OPEN.length;
const bodyEnd = shell.indexOf('</script>', bodyStart);
const manifest = JSON.parse(shell.slice(bodyStart, bodyEnd));
const entry = manifest[RUNTIME_ID];
if (!entry) throw new Error('patch-dc-runtime: runtime asset ' + RUNTIME_ID + ' not in the manifest');

let bytes = Buffer.from(entry.data, 'base64');
if (entry.compressed) bytes = zlib.gunzipSync(bytes);
const src = bytes.toString('utf8');
if (src.includes(MARKER)) { console.log('patch-dc-runtime: already patched'); process.exit(0); }
if (src.split(ORIGINAL).length !== 2) throw new Error('patch-dc-runtime: evalDcLogic not found in the expected shape -- update this script');

const patched = src.replace(ORIGINAL, () => PATCHED);
const data = zlib.gzipSync(Buffer.from(patched, 'utf8'), { level: 9 }).toString('base64');
manifest[RUNTIME_ID] = { ...entry, compressed: true, data };
// The manifest is one JSON line in the shell; keep it that way.
const out = shell.slice(0, bodyStart) + '\n' + JSON.stringify(manifest) + '\n  ' + shell.slice(bodyEnd);
fs.writeFileSync(SHELL, out);
console.log('patch-dc-runtime: patched evalDcLogic in ' + SHELL);
