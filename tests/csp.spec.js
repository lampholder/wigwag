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

  test('the built pages carry the policy; the desktop bundle does not', async () => {
    const root = path.join(__dirname, '..');
    const app = fs.readFileSync(path.join(root, 'wigwag.html'), 'utf8');
    const host = fs.readFileSync(path.join(root, 'bridges/wigwag-matrix-host.html'), 'utf8');
    // The app's policy also allows the connector macro sandbox's runner script.
    const runnerHash = csp.scriptHash(fs.readFileSync(path.join(root, 'src/macro-sandbox-runner.js'), 'utf8'));
    const appPolicy = hashes => csp.appPolicy(hashes.concat([runnerHash]));
    for (const [html, policyFor] of [[app, appPolicy], [host, csp.hostPolicy]]) {
      // Up to date: rebuilding would produce exactly what's on disk.
      expect(csp.withCsp(html, policyFor)).toBe(html);
      expect(html).not.toContain("'unsafe-inline'; script-src");
      expect(html).toMatch(/<meta http-equiv="Content-Security-Policy" content="default-src 'none';/);
    }
    expect(csp.stripCsp(app)).not.toContain('<meta http-equiv="Content-Security-Policy"');
    expect(fs.readFileSync(path.join(root, 'src-tauri/copy-dist.js'), 'utf8')).toContain('stripCsp');
  });
});
