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
const { toDesktopCsp, withCsp, desktopRoomPolicy } = require('../web-csp.js');
fs.writeFileSync(path.join(destDir, 'index.html'), toDesktopCsp(fs.readFileSync(src, 'utf8')));
console.log('copied "wigwag.html" -> src-tauri/dist/index.html');

// Desktop room windows (tracker 97107a86): the widget host page runs as
// room.html, next to index.html, with wigwag-core.js beside it. Its
// Matrix transport there is the Rust client (desktopIdentity in the URL),
// so its policy allows Tauri's IPC and no network origin at all. The
// hashes are recomputed because the frame path changes.
const hostSrc = fs.readFileSync(path.join(__dirname, '..', 'bridges', 'wigwag-matrix-host.html'), 'utf8');
const roomHtml = hostSrc
  .replace('<script src="../wigwag-core.js"></script>', '<script src="wigwag-core.js"></script>')
  .replace("frame.src = '../wigwag.html';", "frame.src = 'index.html';");
if (roomHtml === hostSrc || !roomHtml.includes("frame.src = 'index.html';")) throw new Error('copy-dist: room.html paths not rewritten');
fs.writeFileSync(path.join(destDir, 'room.html'), withCsp(roomHtml, desktopRoomPolicy));
fs.copyFileSync(path.join(__dirname, '..', 'wigwag-core.js'), path.join(destDir, 'wigwag-core.js'));
console.log('staged room.html and wigwag-core.js for desktop room windows');
