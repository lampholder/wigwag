// Project files are saved as .wigwag (still read as .jsonl/.txt), and the
// desktop app is registered to open .wigwag files (bundle.fileAssociations
// in src-tauri/tauri.conf.json; src-tauri/src/external_files.rs queues
// each opened file, and setupOpenedProjectFiles imports it).
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

const FOREIGN = [
  JSON.stringify({ type: 'fields', fields: { title: { label: 'Issue', type: 'text' } }, projectHistory: [], id: 'opened-project-id', name: 'Opened Project' }),
  JSON.stringify({ type: 'issue', id: 'o1', fields: { title: { history: [{ id: 'o1-t', actor: 'x@example.com', value: 'An issue from the opened file', sortKey: 1, sig: null, pubKey: null }] } } })
].join('\n');

// The desktop stub, plus the open-file command: window.__pendingOpen is
// what Rust would have queued; window.__openFilesListener is the page's
// wigwag://open-files handler.
async function stubDesktopWithOpenFiles(page, { pending = [], files = {} } = {}) {
  await h.stubDesktopRuntime(page);
  await page.addInitScript(({ pending, files }) => {
    if (window !== window.top) return;
    window.__pendingOpen = pending.slice();
    Object.assign(window.__fakeExternalFiles, Object.fromEntries(Object.entries(files).map(([p, text]) => [p, Array.from(new TextEncoder().encode(text))])));
    const invoke = window.__TAURI__.core.invoke;
    window.__TAURI__.core.invoke = (cmd, args) => {
      if (cmd === 'take_pending_open_files') { window.__invokeCalls.push({ cmd, args }); return Promise.resolve(window.__pendingOpen.splice(0)); }
      return invoke(cmd, args);
    };
  }, { pending, files });
}

test.describe('Project files: the .wigwag extension', () => {
  test('a .wigwag file is read by the file picker that receives project files', async ({ page }) => {
    await h.gotoTracker(page);
    await page.locator('[data-testid=btn-import-merge]').click();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('[data-testid=btn-paste-merge-open-file]').click(),
    ]);
    await chooser.setFiles({ name: 'shared.wigwag', mimeType: 'application/octet-stream', buffer: Buffer.from(FOREIGN) });
    // A different project: offered as a new one, never merged into the open project.
    await expect(page.locator('[data-testid=confirm-dialog-modal]')).toBeVisible();
    await page.locator('[data-testid=btn-confirm-dialog-confirm]').click();
    await expect(page.locator('[data-testid=tracker-name-title]')).toHaveText('Opened Project');
    await expect(page.locator('[data-testid=row]')).toContainText('An issue from the opened file');
  });

  test('the "Import project" picker offers .wigwag first, and still takes .jsonl and .txt', async ({ page }) => {
    await h.gotoTracker(page);
    await h.openTrackerSwitcher(page);
    await expect(page.locator('[data-testid=import-project-file-input]').first()).toHaveAttribute('accept', '.wigwag,.jsonl,.txt');
  });
});

test.describe('Desktop: opening .wigwag files with the app', () => {
  test('a file opened at launch is imported once the page starts', async ({ page }) => {
    await stubDesktopWithOpenFiles(page, { pending: ['/Users/me/Downloads/Opened Project.wigwag'], files: { '/Users/me/Downloads/Opened Project.wigwag': FOREIGN } });
    await h.gotoTracker(page);
    await expect(page.locator('[data-testid=tracker-name-title]')).toHaveText('Opened Project');
    await expect(page.locator('[data-testid=row]')).toContainText('An issue from the opened file');
    const reads = (await page.evaluate(() => window.__invokeCalls)).filter(c => c.cmd === 'read_external_file');
    expect(reads.map(c => c.args.path)).toEqual(['/Users/me/Downloads/Opened Project.wigwag']);
  });

  test('a file opened while the app runs is imported when Rust signals it', async ({ page }) => {
    await stubDesktopWithOpenFiles(page, { files: { 'C:\\Users\\me\\later.wigwag': FOREIGN } });
    await h.gotoTracker(page);
    await expect(page.locator('[data-testid=tracker-name-title]')).toHaveText('Delivery tracker');
    await page.evaluate(() => {
      window.__pendingOpen.push('C:\\Users\\me\\later.wigwag');
      (window.__mcpEventListeners['wigwag://open-files'] || []).forEach(cb => cb({ payload: null }));
    });
    await expect(page.locator('[data-testid=tracker-name-title]')).toHaveText('Opened Project');
  });

  test('a .wigwag file dropped on the window (not on an attach target) opens too', async ({ page }) => {
    await stubDesktopWithOpenFiles(page, { files: { '/tmp/dropped.wigwag': FOREIGN } });
    await h.gotoTracker(page);
    await page.evaluate(() => window.__dragDropHandler({ payload: { type: 'drop', paths: ['/tmp/dropped.wigwag'], position: { x: 5 * devicePixelRatio, y: 5 * devicePixelRatio } } }));
    await expect(page.locator('[data-testid=tracker-name-title]')).toHaveText('Opened Project');
  });
});
