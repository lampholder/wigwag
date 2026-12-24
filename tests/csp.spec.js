// The web build's Content-Security-Policy (web-csp.js): the app and the
// widget host page load with no violations, injected HTML can't run
// script, and the page can't fetch from arbitrary origins.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const h = require('./helpers');
const csp = require('../web-csp.js');

async function recordViolations(page) {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', e => window.__cspViolations.push(e.violatedDirective + ' ' + e.blockedURI));
  });
}

test.describe('Content-Security-Policy (web build)', () => {
  test('the app boots and renders with no policy violations', async ({ page }) => {
    await recordViolations(page);
    await h.gotoTracker(page);
    await expect(h.titleCell(page, 1)).toBeVisible();
    await h.openSlideover(page, 1);
    expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);
  });

  test('HTML injected into the page cannot run script', async ({ page }) => {
    await recordViolations(page);
    await h.gotoTracker(page);
    await page.evaluate(() => {
      window.__pwned = false;
      const d = document.createElement('div');
      d.innerHTML = '<img src="data:," onerror="window.__pwned = true"><a id="js-link" href="javascript:window.__pwned=true">x</a>';
      document.body.appendChild(d);
      const s = document.createElement('script');
      s.textContent = 'window.__pwned = true';
      document.body.appendChild(s);
    });
    await page.locator('#js-link').click();
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => window.__pwned)).toBe(false);
    expect((await page.evaluate(() => window.__cspViolations)).some(v => v.startsWith('script-src'))).toBe(true);
  });

  test('the page can reach its own site and the GitHub API, but not other origins', async ({ page }) => {
    await page.route('https://api.github.com/**', r => r.fulfill({ status: 200, body: '{}' }));
    await page.route('https://evil.example/**', r => r.fulfill({ status: 200, body: 'leaked' }));
    await h.gotoTracker(page);
    const result = await page.evaluate(async () => {
      const tryFetch = async url => { try { await fetch(url); return 'ok'; } catch (e) { return 'blocked'; } };
      return { self: await tryFetch(location.href), github: await tryFetch('https://api.github.com/zen'), evil: await tryFetch('https://evil.example/?d=secret') };
    });
    expect(result).toEqual({ self: 'ok', github: 'ok', evil: 'blocked' });
  });

  test('the built pages carry the policy, and the desktop bundle carries its own variant', async () => {
    const root = path.join(__dirname, '..');
    const app = fs.readFileSync(path.join(root, 'wigwag.html'), 'utf8');
    const host = fs.readFileSync(path.join(root, 'bridges/wigwag-matrix-host.html'), 'utf8');
    const policyOf = html => (html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/) || [])[1] || '';
    const scriptSrc = policy => (policy.split(';').map(d => d.trim()).find(d => d.startsWith('script-src')) || '');
    // The host page isn't generated, so its policy must be exactly what a rebuild writes.
    expect(csp.withCsp(host, csp.hostPolicy)).toBe(host);
    // The app's policy also covers scripts that live inside the bundled
    // template (the app factory) and the macro sandbox's runner.
    const runnerHash = csp.scriptHash(fs.readFileSync(path.join(root, 'src/macro-sandbox-runner.js'), 'utf8'));
    for (const [html, extra] of [[app, [runnerHash]], [host, []]]) {
      const src = scriptSrc(policyOf(html));
      expect(policyOf(html).startsWith("default-src 'none';")).toBe(true);
      for (const hash of csp.inlineScriptHashes(html).concat(extra)) expect(src).toContain(hash);
      expect(src).not.toContain("'unsafe-inline'");
      expect(src).not.toContain("'unsafe-eval'");
    }
    // Desktop: the same script allowances; connect-src for Tauri's IPC and the GitHub API.
    const desktop = csp.toDesktopCsp(app);
    expect(scriptSrc(policyOf(desktop))).toBe(scriptSrc(policyOf(app)));
    expect(policyOf(desktop)).toContain("connect-src 'self' ipc: http://ipc.localhost https://api.github.com");
    expect(fs.readFileSync(path.join(root, 'src-tauri/copy-dist.js'), 'utf8')).toContain('toDesktopCsp');
  });

  test('nothing in the page can compile code from text', async ({ page }) => {
    await h.gotoTracker(page);
    // page.evaluate runs through DevTools, which skips the page's policy, so
    // the attempt runs as a real page script (a blob: script, which the
    // policy allows) and reports back.
    const results = await page.evaluate(() => new Promise(resolve => {
      const code = "var attempt = function (f) { try { f(); return 'ran'; } catch (e) { return 'blocked'; } };" +
        "window.__evalResults = { eval: attempt(function () { return eval('1'); }), fn: attempt(function () { return new Function('return 1')(); }) };" +
        "setTimeout('window.__timerRan = 1', 0);";
      const s = document.createElement('script');
      s.src = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      s.onload = () => setTimeout(() => resolve({ ...window.__evalResults, timerRan: !!window.__timerRan }), 100);
      document.head.appendChild(s);
    }));
    expect(results).toEqual({ eval: 'blocked', fn: 'blocked', timerRan: false });
  });
});
