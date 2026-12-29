// wigwag: links opened from outside the app (tracker 1abe9334). Rust
// (tauri-plugin-deep-link) queues each link the OS hands over; the page
// takes the queue at start and on wigwag://open-links. Stubbed here as
// window.__pendingLinks.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

const PROJECT = 'demo-milestone';
const link = (issue) => 'wigwag:/project/' + PROJECT + (issue ? '/issue/' + issue : '');

async function stubLinks(page, pending = []) {
  await h.stubDesktopRuntime(page);
  await page.addInitScript(pending => {
    if (window !== window.top) return;
    window.__pendingLinks = pending.slice();
    const invoke = window.__TAURI__.core.invoke;
    window.__TAURI__.core.invoke = (cmd, args) => {
      if (cmd === 'take_pending_open_links') return Promise.resolve(window.__pendingLinks.splice(0));
      return invoke(cmd, args);
    };
  }, pending);
}
const signalLinks = (page, links) => page.evaluate(links => {
  window.__pendingLinks.push(...links);
  (window.__mcpEventListeners['wigwag://open-links'] || []).forEach(cb => cb({ payload: null }));
}, links);

test.describe('wigwag: links opened from outside the app', () => {
  test('a link that launched the app opens its issue', async ({ page }) => {
    await stubLinks(page, [link('i3')]);
    await h.gotoTracker(page);
    await expect(page.locator('[data-testid=slideover]')).toBeVisible();
    await expect(page.locator('[data-testid=slideover]')).toContainText('Presence');
    await expect(page).toHaveURL(/#\/project\/demo-milestone\/issue\/i3$/);
  });

  test('a link clicked while the app runs opens its issue', async ({ page }) => {
    await stubLinks(page);
    await h.gotoTracker(page);
    await expect(page.locator('[data-testid=slideover]')).toHaveCount(0);
    await signalLinks(page, [link('i3')]);
    await expect(page.locator('[data-testid=slideover]')).toContainText('Presence');
  });

  test('a link to a project this app doesn’t have says so', async ({ page }) => {
    await stubLinks(page);
    await h.gotoTracker(page);
    await signalLinks(page, ['wigwag:/project/not-here-0000/issue/x1']);
    await expect(page.locator('[data-testid=unknown-project-notice]')).toBeVisible();
  });

  test('a link to an issue that isn’t in the project says so', async ({ page }) => {
    await stubLinks(page);
    await h.gotoTracker(page);
    await signalLinks(page, [link('nope')]);
    await expect(page.locator('[data-testid=deep-link-notice]')).toContainText('couldn’t be found');
  });

  test('the browser build never asks for links', async ({ page }) => {
    await h.gotoTracker(page);
    // No Tauri: nothing to take, and no error.
    await expect(page.locator('[data-testid=deep-link-notice]')).toHaveCount(0);
  });
});
