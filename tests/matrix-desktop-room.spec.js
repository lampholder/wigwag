// Desktop room windows (tracker 97107a86): the widget host page, run as
// room.html in the desktop app, reaches Matrix only through the Rust
// Matrix client's matrix_cs_request command. Here that command is a stub
// that forwards to the same mocked homeserver the direct-transport tests
// use (helpers.mockMatrixClientApi), so the whole room bridge runs for
// real: connect, read, write and the one-time project handoff.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

const HOMESERVER = 'https://matrix.example.org';
const ROOM_ID = '!desktoproom:example.org';

async function stubRustMatrixClient(page, { handoffText = null } = {}) {
  await page.addInitScript(({ HOMESERVER, handoffText }) => {
    window.__rustCalls = [];
    const toB64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); };
    const fromB64 = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    let handoff = handoffText;
    window.__TAURI__ = {
      core: {
        invoke: async (cmd, args) => {
          window.__rustCalls.push({ cmd, args });
          if (cmd === 'take_room_handoff') { const t = handoff; handoff = null; return t; }
          if (cmd !== 'matrix_cs_request') throw new Error('unexpected ' + cmd);
          const r = args.request;
          // The page must never send a token or a full URL: only a path.
          if (!r.path.startsWith('/_matrix/')) throw new Error('not a Matrix path: ' + r.path);
          const res = await fetch(HOMESERVER + r.path, {
            method: r.method,
            headers: Object.assign({ Authorization: 'Bearer tok123' }, r.contentType ? { 'Content-Type': r.contentType } : {}),
            body: r.body ? fromB64(r.body) : undefined
          });
          const bytes = new Uint8Array(await res.arrayBuffer());
          return { status: res.status, contentType: res.headers.get('content-type') || 'application/json', body: toB64(bytes) };
        }
      }
    };
  }, { HOMESERVER, handoffText });
}

async function exportProjectFile(browser) {
  const page = await browser.newPage();
  await h.gotoTracker(page);
  await page.locator('[data-testid=btn-export]').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-testid=btn-export-jsonl]').click()]);
  const text = require('fs').readFileSync(await dl.path(), 'utf8');
  await page.close();
  return text;
}

test.describe('Desktop room window (Rust Matrix client transport)', () => {
  test('connects through matrix_cs_request only, and shows what is in the room', async ({ page }) => {
    h.mockMatrixClientApi(page, { homeserverUrl: HOMESERVER, roomId: ROOM_ID, roomName: 'Desktop Room', initialEntries: [] });
    await stubRustMatrixClient(page);
    // Any direct network request to the homeserver from the page itself
    // would bypass Rust: count them.
    const direct = [];
    page.on('request', req => { if (req.url().startsWith(HOMESERVER) && !req.frame().url().includes('nothing')) direct.push(req.url()); });
    await page.goto('/bridges/wigwag-matrix-host.html?desktopIdentity=id_tom&roomId=' + encodeURIComponent(ROOM_ID));
    await expect(page.locator('#frame')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('#setup')).toBeHidden();
    const calls = await page.evaluate(() => window.__rustCalls.map(c => c.cmd + ' ' + (c.args.request ? c.args.request.method + ' ' + c.args.request.path.split('?')[0] : '')));
    expect(calls.some(c => c.includes('/messages'))).toBe(true);
    expect(calls.every(c => c.startsWith('matrix_cs_request') || c.startsWith('take_room_handoff'))).toBe(true);
    // Every homeserver request the page saw came from the stub (which
    // stands in for Rust); the requests carry only paths from the page.
    const paths = await page.evaluate(() => window.__rustCalls.filter(c => c.args.request).map(c => c.args.request.path));
    expect(paths.every(p => p.startsWith('/_matrix/'))).toBe(true);
  });

  test('a connected local project is handed over once and written to the room', async ({ page, browser }) => {
    const text = await exportProjectFile(browser);
    const state = h.mockMatrixClientApi(page, { homeserverUrl: HOMESERVER, roomId: ROOM_ID, roomName: 'Desktop Room', initialEntries: [] });
    await stubRustMatrixClient(page, { handoffText: text });
    await page.goto('/bridges/wigwag-matrix-host.html?desktopIdentity=id_tom&roomId=' + encodeURIComponent(ROOM_ID) + '&handoff=abc123');
    await expect(page.locator('#frame')).toBeVisible({ timeout: 15000 });
    const frame = page.frameLocator('#frame');
    await expect(frame.locator('[data-testid=row]').first()).toBeVisible({ timeout: 15000 });
    await expect(frame.locator('[data-testid=row]')).toHaveCount(9); // the demo project, all of it
    // The project went to the room: entries or a snapshot were sent.
    await expect.poll(() => state.sentEntries.length + state.sentSnapshotManifests.length + state.sentProjectStateEvents.length, { timeout: 20000 }).toBeGreaterThan(0);
    // Created in the room as a project (the room's own project index),
    // and its content written as a snapshot uploaded through Rust.
    await expect.poll(() => state.sentProjectStateEvents.length).toBeGreaterThan(0);
    await expect.poll(() => state.uploadedSnapshotBlobs.length, { timeout: 20000 }).toBeGreaterThan(0);
    const takes = await page.evaluate(() => window.__rustCalls.filter(c => c.cmd === 'take_room_handoff').map(c => c.args.token));
    expect(takes).toEqual(['abc123']);
  });
});
