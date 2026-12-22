// Custom connector macros (desktop-only) run in a sandboxed frame (see
// runMacroInSandbox in src/wigwag-app.js): an opaque origin that can't
// reach wigwag's page, storage or native commands. It gets the record id
// and its own connector's credential, and its fetch() goes through the
// page's native connector fetch. These run the macro the real way, by
// pasting a link that matches the connector.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

function connector(macro) {
  return {
    id: 'conn_probe', key: 'probe', name: 'Probe', glyph: 'P', color: 'oklch(0.6 0.15 300)',
    patterns: [{ regex: 'https://probe\\.example/issue/(\\d+)', label: 'Issue URL' }],
    macro, credentialConfigured: true, rootUrl: 'https://probe.example'
  };
}

async function setUp(page, macro, fetchResponse) {
  await page.addInitScript((c) => {
    localStorage.setItem('git_native_tracker_connected_sources_v1', JSON.stringify({ connectors: [c] }));
  }, connector(macro));
  await page.addInitScript((fetchResponse) => {
    // Playwright runs init scripts in every frame; the desktop stub belongs
    // to the app's own top-level page only, never the macro's sandbox.
    if (window !== window.top) return;
    window.__invokeCalls = [];
    window.__TAURI__ = window.__TAURI__ || {};
    window.__TAURI__.core = {
      invoke: (cmd, args) => {
        window.__invokeCalls.push({ cmd, args });
        if (cmd === 'connected_source_get_credential') return Promise.resolve('tok_probe');
        if (cmd === 'connected_source_fetch') return Promise.resolve({ status: 200, headers: { 'x-probe': 'yes' }, body: JSON.stringify(fetchResponse || {}) });
        return Promise.resolve(null);
      }
    };
    window.__secretMarker = 'page-only';
    try { localStorage.setItem('probe-secret', 'should-not-leak'); } catch (e) {}
  }, fetchResponse);
  await h.gotoTracker(page);
  await h.clickFieldToEdit(page, 3, 'linked');
  await h.pasteText(page, 'https://probe.example/issue/7');
  await page.keyboard.press('Tab');
}

test.describe('Custom connector macros run sandboxed', () => {
  test('a macro cannot reach the page, its storage, IndexedDB or the native commands', async ({ page }) => {
    const probe = `async (id, credential) => {
      const tryIt = f => { try { const v = f(); return v === undefined ? 'undefined' : String(v); } catch (e) { return 'blocked'; } };
      const parts = [
        'parent=' + tryIt(() => parent.document.title),
        'parentMarker=' + tryIt(() => parent.__secretMarker),
        'ls=' + tryIt(() => localStorage.getItem('probe-secret')),
        'idb=' + tryIt(() => indexedDB.open('wigwag-docstore') && 'opened'),
        'tauri=' + typeof window.__TAURI__,
        'origin=' + location.origin
      ];
      return { title: parts.join(' '), url: 'https://probe.example/issue/' + id, state: '', extra: {} };
    }`;
    await setUp(page, probe);
    await h.waitForFieldResolved(page, 3, 'linked');
    const title = await h.fieldCell(page, 3, 'linked').innerText();
    expect(title).toContain('parent=blocked');
    expect(title).toContain('parentMarker=blocked');
    expect(title).toContain('ls=blocked');
    expect(title).toContain('tauri=undefined');
    expect(title).toContain('origin=null');
    expect(title).not.toContain('should-not-leak');
    // IndexedDB on an opaque origin either throws or can't reach wigwag's database.
    expect(title).toMatch(/idb=(blocked|opened)/);
    // The sandbox frame is removed after the run.
    await expect(page.locator('[data-testid=connector-macro-sandbox]')).toHaveCount(0);
  });

  test('a macro gets its id and its own credential, and its fetch goes through the native connector fetch', async ({ page }) => {
    const macro = `async (id, credential) => {
      const res = await fetch('https://probe.example/api/' + id, { headers: { Authorization: 'Bearer ' + credential } });
      const data = await res.json();
      return { title: data.title + ' / ' + res.status + ' / ' + res.headers.get('x-probe'), url: 'https://probe.example/issue/' + id, state: '', extra: {} };
    }`;
    await setUp(page, macro, { title: 'From the API' });
    await h.waitForFieldResolved(page, 3, 'linked');
    await expect(h.fieldCell(page, 3, 'linked')).toContainText('From the API / 200 / yes');
    const call = (await page.evaluate(() => window.__invokeCalls)).find(c => c.cmd === 'connected_source_fetch');
    expect(call.args.url).toBe('https://probe.example/api/7');
    expect(call.args.headers.Authorization).toBe('Bearer tok_probe');
  });
});
