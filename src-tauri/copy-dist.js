// Tauri's frontendDist must be a directory -- the real app lives in a
// single bundled file at the repo root (never hand-edited, see
// docs/EDITING.md). This just stages a copy as dist/index.html before
// each dev/build run, so src-tauri never becomes a second source of truth.
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'wigwag.html');
const destDir = path.join(__dirname, 'dist');
fs.mkdirSync(destDir, { recursive: true });
// The page's Content-Security-Policy <meta> (web-csp.js) becomes the
// desktop variant: the same scripts, with connect-src allowing Tauri's IPC
// and the GitHub API instead of the web build's api.github.com alone.
const { toDesktopCsp } = require('../web-csp.js');
fs.writeFileSync(path.join(destDir, 'index.html'), toDesktopCsp(fs.readFileSync(src, 'utf8')));
console.log('copied "wigwag.html" -> src-tauri/dist/index.html');

