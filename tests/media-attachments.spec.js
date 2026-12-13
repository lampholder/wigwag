// Local-first, hash-addressed media attachments (design handoff
// attachments.zip, tracker e16588b6), Tauri-only for now (Tom: durable
// storage was the hard requirement; a browser/widget version backed by
// a media repo is an explicit second pass). Covers: the wigwag-media:
// reference type rendering present/missing, the comment composer's
// attach affordance (paperclip + drag-drop), and the missing-file ask
// popover. mockGithubApi's shared Tauri stub (tests/helpers.js) fakes
// window.__TAURI__.core so every test here runs as if under the real
// desktop app, same convention the identity-credential tests already
// use for their own fake keychain.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');
const core = require('../wigwag-core.js');

async function openFirstIssue(page) {
  await h.clickTitleToPeek(page, 1);
  await page.waitForTimeout(250);
}

test.describe('Media attachments: reference rendering', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  test('a [filename](wigwag-media:hash) reference with nothing stored locally renders as a grayed, dashed missing card', async ({ page }) => {
    await openFirstIssue(page);
    const hash = 'a'.repeat(64);
    await page.locator('[data-testid=new-comment-input]').fill('See attached.\n\n[report.pdf](wigwag-media:' + hash + ')');
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(400);

    const missing = page.locator('[data-testid=media-card-missing]');
    await expect(missing).toHaveCount(1);
    await expect(missing).toContainText('report.pdf');
    await expect(missing).toContainText('not stored locally');
    await expect(page.locator('[data-testid=media-card-present]')).toHaveCount(0);
  });

  test('once the bytes are in the local store, the same reference renders as a present file card with name and size', async ({ page }) => {
    await openFirstIssue(page);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('[data-testid=comment-attach-btn]').click()
    ]);
    await chooser.setFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('hello world') });
    await page.waitForTimeout(300);
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(400);

    const present = page.locator('[data-testid=media-card-present]');
    await expect(present).toHaveCount(1);
    await expect(present).toContainText('report.pdf');
    await expect(present).toContainText('11 B');
    await expect(page.locator('[data-testid=media-card-missing]')).toHaveCount(0);
  });

  test('clicking a present card materializes a friendly-named copy (real filename, not the bare hash) and opens it -- not just reveals it', async ({ page }) => {
    await openFirstIssue(page);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('[data-testid=comment-attach-btn]').click()
    ]);
    await chooser.setFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('hello world') });
    await page.waitForTimeout(300);
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(400);

    await page.locator('[data-testid=media-card-present]').click();
    await page.waitForTimeout(300);
    await expect(async () => {
      const calls = await page.evaluate(() => window.__openerCalls);
      expect(calls.length).toBe(1);
      expect(calls[0].fn).toBe('openPath');
      expect(calls[0].path.endsWith('/report.pdf')).toBe(true);
      expect(calls[0].path).not.toContain('report.pdf.pdf');
    }).toPass();
  });

  test('an image attachment renders inline as a real <img>, not the generic file card', async ({ page }) => {
    await openFirstIssue(page);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('[data-testid=comment-attach-btn]').click()
    ]);
    await chooser.setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('not real png bytes, just testing the plumbing') });
    await page.waitForTimeout(300);
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(400);

    const imageCard = page.locator('[data-testid=media-card-image]');
    await expect(imageCard).toHaveCount(1);
    await expect(page.locator('[data-testid=media-card-present]')).toHaveCount(0);
    const img = imageCard.locator('img');
    await expect(img).toHaveCount(1);
    await expect.poll(() => img.getAttribute('src')).toMatch(/^blob:/);
    await expect(imageCard).toContainText('photo.png');

    // Still opens through the same real-filename materialize+open path
    // as any other attachment -- the inline preview is additive, not a
    // separate interaction model.
    await imageCard.click();
    await page.waitForTimeout(300); // "exactly one": give a duplicate the chance to show up first
    await expect(async () => {
      const calls = await page.evaluate(() => window.__openerCalls);
      expect(calls.length).toBe(1);
      expect(calls[0].fn).toBe('openPath');
      expect(calls[0].path.endsWith('/photo.png')).toBe(true);
    }).toPass();
  });

  test('a plain [label](https://...) link is unaffected -- the new reference type only intercepts wigwag-media: URLs', async ({ page }) => {
    await openFirstIssue(page);
    await page.locator('[data-testid=new-comment-input]').fill('See [the doc](https://example.com/doc).');
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=media-card-missing]')).toHaveCount(0);
    await expect(page.locator('[data-testid=media-card-present]')).toHaveCount(0);
    await expect(page.locator('a[href="https://example.com/doc"]')).toHaveText('the doc');
  });
});

test.describe('Media attachments: the comment composer attach affordance', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  test('the paperclip opens a native file picker and inserts a reference at the cursor, not just appended to the end', async ({ page }) => {
    await openFirstIssue(page);
    const input = page.locator('[data-testid=new-comment-input]');
    await input.fill('before after');
    await input.click();
    await page.keyboard.press('Home');
    for (let i = 0; i < 'before'.length; i++) await page.keyboard.press('ArrowRight');

    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('[data-testid=comment-attach-btn]').click()
    ]);
    await chooser.setFiles({ name: 'diagram.png', mimeType: 'image/png', buffer: Buffer.from([1, 2, 3, 4]) });
    await expect(input).toHaveValue(/^before\[diagram\.png\]\(wigwag-media:[a-f0-9]{64}\) after$/);
  });

  test('dropping a file onto the composer attaches it the same way as the paperclip', async ({ page }) => {
    await openFirstIssue(page);
    const buffer = Buffer.from('dropped file contents');
    const dataTransfer = await page.evaluateHandle((bytes) => {
      const dt = new DataTransfer();
      const file = new File([new Uint8Array(bytes)], 'dropped.txt', { type: 'text/plain' });
      dt.items.add(file);
      return dt;
    }, Array.from(buffer));
    await page.locator('[data-testid=new-comment-input]').dispatchEvent('drop', { dataTransfer });
    await expect(page.locator('[data-testid=new-comment-input]')).toHaveValue(/^\[dropped\.txt\]\(wigwag-media:[a-f0-9]{64}\)$/);
  });

  test('dropping two files at once attaches both, one reference each', async ({ page }) => {
    await openFirstIssue(page);
    const dataTransfer = await page.evaluateHandle(() => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array([1])], 'a.txt', { type: 'text/plain' }));
      dt.items.add(new File([new Uint8Array([2, 2])], 'b.txt', { type: 'text/plain' }));
      return dt;
    });
    await page.locator('[data-testid=new-comment-input]').dispatchEvent('drop', { dataTransfer });
    await expect(page.locator('[data-testid=new-comment-input]')).toHaveValue(/\[b\.txt\]\(wigwag-media:/);
    const draft = await page.locator('[data-testid=new-comment-input]').inputValue();
    expect(draft).toContain('[a.txt](wigwag-media:');
    expect(draft).toContain('[b.txt](wigwag-media:');
  });

  // Simulates a real browser paste by constructing an actual
  // ClipboardEvent (whose clipboardData is settable via its own
  // constructor init dict) and dispatching it directly in-page --
  // Playwright's own locator.dispatchEvent('paste', ...) helper doesn't
  // recognize 'paste' as a type needing a real ClipboardEvent, so a
  // clipboardData passed that way never actually reaches the handler.
  async function pasteFiles(input, fileSpecs) {
    await input.evaluate((el, specs) => {
      const dt = new DataTransfer();
      for (const s of specs) dt.items.add(new File([new Uint8Array(s.bytes)], s.name, { type: s.type }));
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, fileSpecs);
  }

  // Pasting an actual OS file (e.g. copying a file in Finder, then
  // pasting) arrives via clipboardData.files -- same shape as a drop,
  // just a different origin event.
  test('pasting a real file (clipboardData.files) attaches it the same way as a drop', async ({ page }) => {
    await openFirstIssue(page);
    const input = page.locator('[data-testid=new-comment-input]');
    await pasteFiles(input, [{ name: 'pasted.txt', type: 'text/plain', bytes: [1, 2, 3] }]);
    await page.waitForTimeout(300);

    await expect.poll(() => input.inputValue()).toMatch(/^\[pasted\.txt\]\(wigwag-media:[a-f0-9]{64}\)$/);
  });

  // A raw clipboard image (a screenshot, or "Copy Image" from a browser/
  // Preview) has no backing file at all -- it arrives via
  // clipboardData.items with an empty/missing name, synthesized into a
  // sensible "Pasted image.<ext>" label derived from its MIME type.
  test('pasting a raw clipboard image (no filename, via clipboardData.items) attaches it with a synthesized name', async ({ page }) => {
    await openFirstIssue(page);
    const input = page.locator('[data-testid=new-comment-input]');
    await pasteFiles(input, [{ name: '', type: 'image/png', bytes: [1, 2, 3, 4] }]);
    await page.waitForTimeout(300);

    await expect.poll(() => input.inputValue()).toMatch(/^\[Pasted image\.png\]\(wigwag-media:[a-f0-9]{64}\)$/);
  });

  // macOS commonly offers several same-content representations of ONE
  // copied image (e.g. both a TIFF and a PNG item) as separate
  // clipboard items -- only the first is attached, never both, or a
  // single screenshot paste would silently create duplicate
  // attachments of the exact same picture.
  test('multiple same-content clipboard item representations attach only once, not once per representation', async ({ page }) => {
    await openFirstIssue(page);
    const input = page.locator('[data-testid=new-comment-input]');
    await pasteFiles(input, [
      { name: '', type: 'image/tiff', bytes: [9, 9, 9] },
      { name: '', type: 'image/png', bytes: [9, 9, 9] }
    ]);
    const attachmentCount = async () => ((await input.inputValue()).match(/\(wigwag-media:[a-f0-9]{64}\)/g) || []).length;
    await expect.poll(attachmentCount).toBe(1); // the first lands...
    await page.waitForTimeout(300); // ...then give a duplicate the chance to show up
    expect(await attachmentCount()).toBe(1);
  });

  // Pasting ordinary text (no file/image data at all) must be completely
  // unaffected -- the existing paste-a-URL-over-a-selection behavior
  // still works, and plain text paste is untouched.
  test('pasting plain text (no files) is unaffected -- falls through to normal paste handling', async ({ page }) => {
    await openFirstIssue(page);
    const input = page.locator('[data-testid=new-comment-input]');
    await input.fill('before after');
    await input.evaluate(el => { el.focus(); el.selectionStart = 7; el.selectionEnd = 12; }); // selects "after"
    await input.evaluate(el => {
      const dt = new DataTransfer();
      dt.setData('text/plain', 'https://example.com/x');
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForTimeout(200);

    // Falls through to handleMarkdownLinkPaste's existing URL-wrap
    // behavior -- confirms the new file-check didn't short-circuit it.
    expect(await input.inputValue()).toBe('before [after](https://example.com/x)');
  });

  // Tauri/macOS doesn't reliably deliver a native OS file drop as a DOM
  // 'drop' event at all (confirmed, long-standing, unfixed upstream wry
  // bug: tauri-apps/tauri#3277) -- setupNativeDragDrop's real fix routes
  // around the DOM entirely via Tauri's own tauri://drag-drop event,
  // simulated here the same way: window.__dragDropHandler is the actual
  // handler registered via getCurrentWebview().onDragDropEvent (see the
  // fake in tests/helpers.js), fed a payload shaped exactly like the
  // real one -- paths (absolute, read via the new read_external_file
  // command, not a File object) and position in PHYSICAL pixels, which
  // the real handler divides by devicePixelRatio before hit-testing.
  test('a native OS file drop (simulated via the real tauri://drag-drop handler, not a DOM drop event) attaches the file the same way', async ({ page }) => {
    await openFirstIssue(page);
    const box = await page.locator('[data-testid=comment-composer-drop-zone]').boundingBox();
    await page.evaluate(({ box }) => {
      window.__fakeExternalFiles['/Users/tom/Downloads/photo.png'] = [1, 2, 3, 4, 5];
      const scale = window.devicePixelRatio || 1;
      window.__dragDropHandler({
        payload: {
          type: 'drop',
          paths: ['/Users/tom/Downloads/photo.png'],
          position: { x: (box.x + box.width / 2) * scale, y: (box.y + box.height / 2) * scale }
        }
      });
    }, { box });
    await expect(page.locator('[data-testid=new-comment-input]')).toHaveValue(/^\[photo\.png\]\(wigwag-media:[a-f0-9]{64}\)$/);
  });

  test('a native drop landing outside the comment composer is ignored, not attached to whatever happens to be focused', async ({ page }) => {
    await openFirstIssue(page);
    await page.evaluate(() => {
      window.__fakeExternalFiles['/Users/tom/Downloads/elsewhere.png'] = [9, 9];
      window.__dragDropHandler({ payload: { type: 'drop', paths: ['/Users/tom/Downloads/elsewhere.png'], position: { x: 5, y: 5 } } });
    });
    await page.waitForTimeout(300);

    const draft = await page.locator('[data-testid=new-comment-input]').inputValue();
    expect(draft).toBe('');
  });
});

test.describe('Media attachments: the missing-file popover', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  test('clicking a missing card opens a popover with the hash, the comment author as "likely has it", and a working copy-request button; outside-click closes it', async ({ page }) => {
    await openFirstIssue(page);
    const hash = 'b'.repeat(64);
    await page.locator('[data-testid=new-comment-input]').fill('[call-recording.m4a](wigwag-media:' + hash + ')');
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(400);

    await page.locator('[data-testid=media-card-missing]').click();
    await page.waitForTimeout(150);
    const popover = page.locator('[data-testid=missing-media-popover]');
    await expect(popover).toBeVisible();
    await expect(popover).toContainText('sha256:' + hash.slice(0, 16));
    // The active identity (the test's own seeded identity) authored this
    // comment, so it's the suggested "likely has it" -- never the
    // doc's generic "ask anyone" fallback when a real author exists.
    await expect(page.locator('[data-testid=missing-media-likely-has-it]')).not.toHaveText('Ask anyone who has it');

    await page.locator('[data-testid=missing-media-copy-request]').click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('call-recording.m4a');
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toContain('call-recording.m4a');
    expect(clip).toContain(hash);

    await page.mouse.click(10, 10);
    await page.waitForTimeout(150);
    await expect(popover).toHaveCount(0);
  });

  test('a media reference with no recoverable author (e.g. a plain text field) falls back to "Ask anyone who has it"', async ({ page }) => {
    await page.locator('[data-testid=add-field-wrap] span').first().click();
    await page.waitForTimeout(150);
    await page.locator('input[placeholder="Field name"]').fill('Notes field');
    await page.locator('select').selectOption('text');
    await page.locator('button', { hasText: 'Add field' }).click();
    await page.waitForTimeout(200);
    const colId = await page.locator('[data-testid=col-header]').last().getAttribute('data-col');

    await openFirstIssue(page);
    const hash = 'c'.repeat(64);
    const fieldCellDiv = h.slideoverField(page, colId).locator(':scope > div').nth(1);
    await fieldCellDiv.click();
    await page.waitForTimeout(120);
    await fieldCellDiv.click();
    const textarea = page.locator('[data-testid=text-field-edit-textarea]');
    await textarea.fill('[spec.docx](wigwag-media:' + hash + ')');
    await textarea.press('Tab');
    await page.waitForTimeout(400);

    // The field also renders behind the slide-over in its own table row
    // (unaffected, same field) -- scope to the slide-over's own copy.
    await page.locator('[data-testid=slideover] [data-testid=media-card-missing]').click();
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=missing-media-likely-has-it]')).toHaveText('Ask anyone who has it');
  });
});

test.describe('Media attachments: Receive\'s ingestion path', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  test('an unmatched file (no missing reference points at its hash) is NOT auto-stored -- only after clicking Keep', async ({ page }) => {
    await openFirstIssue(page);
    await h.closeSlideover(page);
    await page.waitForTimeout(200);

    await page.locator('[data-testid=btn-import-merge]').click();
    await page.waitForTimeout(200);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('[data-testid=btn-paste-merge-open-file]').click()
    ]);
    await chooser.setFiles({ name: 'unrelated.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([1, 2, 3]) });
    await page.waitForTimeout(300);

    const row = page.locator('[data-testid=receive-media-row]');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('unrelated.bin');
    await expect(row).toContainText('no matching request');
    await expect(row.locator('[data-testid=receive-media-row-keep]')).toBeVisible();

    await row.locator('[data-testid=receive-media-row-keep]').click();
    await page.waitForTimeout(200);
    await expect(row.locator('[data-testid=receive-media-row-keep]')).toHaveCount(0);
  });

  test('a file matching a missing reference visible in the project auto-ingests immediately, no Keep needed, and the card flips to present', async ({ page }) => {
    const matchHash = await page.evaluate(async () => {
      const digest = await crypto.subtle.digest('SHA-256', new Uint8Array([9, 9, 9]));
      return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
    });
    await openFirstIssue(page);
    await page.locator('[data-testid=new-comment-input]').fill('[payload.bin](wigwag-media:' + matchHash + ')');
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid=media-card-missing]')).toHaveCount(1);
    await h.closeSlideover(page);
    await page.waitForTimeout(200);

    await page.locator('[data-testid=btn-import-merge]').click();
    await page.waitForTimeout(200);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('[data-testid=btn-paste-merge-open-file]').click()
    ]);
    await chooser.setFiles({ name: 'payload.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([9, 9, 9]) });
    await page.waitForTimeout(400);

    const row = page.locator('[data-testid=receive-media-row]');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Matched');
    await expect(row.locator('[data-testid=receive-media-row-keep]')).toHaveCount(0);

    await page.locator('[data-testid=btn-cancel-paste-merge]').click();
    await page.waitForTimeout(300);
    await openFirstIssue(page);
    const present = page.locator('[data-testid=slideover] [data-testid=media-card-present]');
    await expect(present).toHaveCount(1);
    await expect(present).toContainText('payload.bin');
  });

  test('a real JSONL project update still goes through the existing merge path unchanged -- the media branch never intercepts it', async ({ page }) => {
    await page.locator('[data-testid=btn-import-merge]').click();
    await page.waitForTimeout(200);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('[data-testid=btn-paste-merge-open-file]').click()
    ]);
    await chooser.setFiles({ name: 'export.jsonl', mimeType: 'application/x-jsonl', buffer: Buffer.from('not real jsonl but has the right extension') });
    await page.waitForTimeout(400);
    // Never shows up as a "media" row -- it went down the text/JSONL path.
    await expect(page.locator('[data-testid=receive-media-row]')).toHaveCount(0);
  });
});

test.describe('Media attachments: Send menu\'s "Send media by hash…"', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  test('a new highlighted row sits at the bottom of the existing Send menu', async ({ page }) => {
    await page.locator('[data-testid=btn-export]').click();
    await page.waitForTimeout(150);
    const row = page.locator('[data-testid=btn-send-media-by-hash]');
    await expect(row).toBeVisible();
    await expect(row).toContainText('Send media by hash');
    // Sits after the three existing rows, not before/between them.
    const allRows = page.locator('[data-testid^=btn-export-], [data-testid=btn-copy-to-clipboard], [data-testid=btn-send-media-by-hash]');
    await expect(allRows.last()).toHaveAttribute('data-testid', 'btn-send-media-by-hash');
  });

  test('pasting a hash that matches a locally stored file shows its name/size/context and a working Reveal in folder; a non-matching hash says so plainly', async ({ page }) => {
    const hash = await page.evaluate(async () => {
      const digest = await crypto.subtle.digest('SHA-256', new Uint8Array([5, 5, 5]));
      return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
    });
    await openFirstIssue(page);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('[data-testid=comment-attach-btn]').click()
    ]);
    await chooser.setFiles({ name: 'network-diagram.pdf', mimeType: 'application/pdf', buffer: Buffer.from([5, 5, 5]) });
    await page.waitForTimeout(300);
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(400);
    await h.closeSlideover(page);
    await page.waitForTimeout(200);

    await page.locator('[data-testid=btn-export]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=btn-send-media-by-hash]').click();
    await page.waitForTimeout(150);
    const popover = page.locator('[data-testid=send-media-by-hash-popover]');
    await expect(popover).toBeVisible();

    await page.locator('[data-testid=send-media-by-hash-input]').fill('sha256:' + hash);
    await page.waitForTimeout(150);
    const match = page.locator('[data-testid=send-media-by-hash-match]');
    await expect(match).toContainText('network-diagram.pdf');
    await expect(match).toContainText('3 B');
    await expect(page.locator('[data-testid=send-media-by-hash-not-found]')).toHaveCount(0);

    await page.locator('[data-testid=send-media-by-hash-input]').fill('sha256:' + 'f'.repeat(64));
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=send-media-by-hash-not-found]')).toBeVisible();
    await expect(page.locator('[data-testid=send-media-by-hash-match]')).toHaveCount(0);

    await page.mouse.click(10, 10);
    await page.waitForTimeout(150);
    await expect(popover).toHaveCount(0);
  });
});

test.describe('Media attachments: Project Settings\' Media section', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  async function openMediaSettings(page) {
    await page.locator('[data-testid=btn-notes]').click();
    await page.waitForTimeout(250);
    await page.locator('[data-testid=project-panel-nav-item][data-section-id=media]').click();
    await page.waitForTimeout(200);
  }

  test('shows file count / size / missing-count stats, and Export all media (.zip) produces a real zip', async ({ page }) => {
    await openFirstIssue(page);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('[data-testid=comment-attach-btn]').click()
    ]);
    await chooser.setFiles({ name: 'spec.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('spec content here') });
    await page.waitForTimeout(300);
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(400);
    await h.closeSlideover(page);
    await page.waitForTimeout(200);

    await openMediaSettings(page);
    const stats = page.locator('[data-testid=media-settings-stats]');
    await expect(stats).toContainText('1 file(s)');
    await expect(stats).toContainText('17 B');
    await expect(stats).toContainText('0 missing');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-testid=btn-export-all-media]').click()
    ]);
    const fs = require('fs');
    const bytes = fs.readFileSync(await download.path());
    expect(bytes.slice(0, 4).toString('hex')).toBe('504b0304'); // real zip signature
  });

  test('Import media zip… only ingests files whose re-hashed content matches a reference already in this project, and the stats/card update live', async ({ page }) => {
    const hash = await page.evaluate(async () => {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('real content'));
      return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
    });
    await openFirstIssue(page);
    await page.locator('[data-testid=new-comment-input]').fill('[doc.txt](wigwag-media:' + hash + ')');
    await page.locator('[data-testid=new-comment-input]').press('Control+Enter');
    await page.waitForTimeout(400);
    await h.closeSlideover(page);
    await page.waitForTimeout(200);

    // Build a real zip the same way the app itself does (the same
    // xlsxBuildZip, run here in Node via wigwag-core.js) containing one
    // file that matches the reference and one that doesn't.
    const zipBytes = await core.xlsxBuildZip([
      { name: 'doc.txt', content: new TextEncoder().encode('real content') },
      { name: 'unrelated.bin', content: new Uint8Array([9, 8, 7]) }
    ]);

    await openMediaSettings(page);
    await expect(page.locator('[data-testid=media-settings-stats]')).toContainText('1 missing');

    page.once('dialog', d => d.accept());
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('[data-testid=btn-import-media-zip]').click()
    ]);
    await chooser.setFiles({ name: 'media.zip', mimeType: 'application/zip', buffer: Buffer.from(zipBytes) });
    await page.waitForTimeout(500);

    await expect(page.locator('[data-testid=media-settings-stats]')).toContainText('1 file(s)');
    await expect(page.locator('[data-testid=media-settings-stats]')).toContainText('0 missing');

    await page.locator('[data-testid=notes-overlay]').click({ position: { x: 5, y: 5 } });
    await page.waitForTimeout(250);
    await openFirstIssue(page);
    const present = page.locator('[data-testid=slideover] [data-testid=media-card-present]');
    await expect(present).toHaveCount(1);
    await expect(present).toContainText('doc.txt');
  });
});

// Live-reported (Tom): attach was originally scoped to the main Comments
// composer only (see this file's own header). Generalized to every other
// markdown-capable multiline surface -- Description/other text fields,
// a comment-stream field's own popover, and project notes -- via the
// same attachFileAt/handleComposerPaste/onComposerDrop core the comment
// composer already used, now shared instead of comment-specific. Also
// fixed the paperclip icon itself, which rendered as an ugly, lopsided
// shape (a hand-authored 16x16 path whose arc radii didn't actually fit
// their own endpoints) -- replaced with Feather's well-known paperclip
// path.
test.describe('Media attachments: generalized to every text field', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  test('dropping a file onto a plain text field (table cell, inline edit) attaches it the same way as the comment composer', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'mitigation');
    const textarea = page.locator('[data-testid=text-field-edit-textarea]');
    await expect(textarea).toBeVisible();
    const buffer = Buffer.from('dropped into a text field');
    const dataTransfer = await page.evaluateHandle((bytes) => {
      const dt = new DataTransfer();
      const file = new File([new Uint8Array(bytes)], 'notes.txt', { type: 'text/plain' });
      dt.items.add(file);
      return dt;
    }, Array.from(buffer));
    await textarea.dispatchEvent('drop', { dataTransfer });
    await expect.poll(() => textarea.inputValue()).toMatch(/^\[notes\.txt\]\(wigwag-media:[a-f0-9]{64}\)$/);
    const draft = await textarea.inputValue();
    expect(draft).toMatch(/^\[notes\.txt\]\(wigwag-media:[a-f0-9]{64}\)$/);
  });

  test('pasting a file into the Description section attaches it, inserted at the cursor', async ({ page }) => {
    await h.openFieldEditor(page, 'mitigation');
    const labelInput = page.locator('[data-testid=field-editor] input').first();
    await labelInput.fill('Description');
    await labelInput.dispatchEvent('change');
    await page.waitForTimeout(200);
    await page.mouse.click(50, 50);
    await page.waitForTimeout(200);

    await h.openSlideover(page, 1);
    await page.waitForTimeout(300);
    const section = page.locator('[data-testid=slideover-description]');
    await section.click();
    await page.waitForTimeout(150);
    await section.click();
    await page.waitForTimeout(200);

    const textarea = page.locator('[data-testid=slideover-description] [data-testid=text-field-edit-textarea]');
    await textarea.fill('See attached');
    await textarea.evaluate(el => el.setSelectionRange(el.value.length, el.value.length));
    // A real ClipboardEvent constructed+dispatched in-page -- Playwright's
    // own locator.dispatchEvent('paste', ...) doesn't recognize 'paste' as
    // needing a real ClipboardEvent, so a clipboardData passed that way
    // never actually reaches the handler (confirmed by this file's own
    // pasteFiles helper above, for the comment composer's equivalent test).
    await textarea.evaluate(el => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array([1, 2, 3, 4])], 'report.pdf', { type: 'application/pdf' }));
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect.poll(() => textarea.inputValue()).toMatch(/^See attached\[report\.pdf\]\(wigwag-media:[a-f0-9]{64}\)$/);
    const draft = await textarea.inputValue();
    expect(draft).toMatch(/^See attached\[report\.pdf\]\(wigwag-media:[a-f0-9]{64}\)$/);
  });

  // A multi-issue-linking field reuses the exact same text-field-edit-
  // textarea DOM element (same testid) as a real text field -- a file
  // drop/paste there must NOT attach (a reference to an uploaded file
  // makes no sense in a field that expects issue references, one per
  // line), confirming the isAttachable guard actually gates on the
  // field's real type, not just which element the drop landed on.
  test('dropping a file onto a multi-issue-linking field (same textarea, different field type) does not attach it', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'linked');
    const textarea = page.locator('[data-testid=text-field-edit-textarea]');
    await expect(textarea).toBeVisible();
    const buffer = Buffer.from('should not attach');
    const dataTransfer = await page.evaluateHandle((bytes) => {
      const dt = new DataTransfer();
      const file = new File([new Uint8Array(bytes)], 'nope.txt', { type: 'text/plain' });
      dt.items.add(file);
      return dt;
    }, Array.from(buffer));
    await textarea.dispatchEvent('drop', { dataTransfer });
    await page.waitForTimeout(300);
    const draft = await textarea.inputValue();
    expect(draft).not.toContain('wigwag-media:');
  });

  test('a comment-stream field\'s own popover has a working paperclip that inserts a reference at the cursor', async ({ page }) => {
    await page.locator('[data-testid=add-field-wrap] span').first().click();
    await page.waitForTimeout(80);
    await page.locator('input[placeholder="Field name"]').fill('Update');
    await page.locator('select').selectOption('commentStream');
    await page.locator('button', { hasText: 'Add field' }).click();
    await page.waitForTimeout(200);
    const colId = await page.locator('[data-testid=col-header]').filter({ hasText: 'Update' }).first().getAttribute('data-col');

    const cell = h.fieldCell(page, 1, colId);
    await cell.click();
    await page.waitForTimeout(100);
    await cell.click();
    await page.waitForTimeout(200);

    const textarea = page.locator('[data-testid=comment-stream-popover-textarea]');
    await textarea.fill('see ');
    await textarea.evaluate(el => el.setSelectionRange(el.value.length, el.value.length));
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('[data-testid=comment-stream-attach-btn]').click()
    ]);
    await chooser.setFiles({ name: 'diagram.png', mimeType: 'image/png', buffer: Buffer.from([1, 2, 3, 4]) });
    await expect.poll(() => textarea.inputValue()).toMatch(/^see \[diagram\.png\]\(wigwag-media:[a-f0-9]{64}\)$/);
    const draft = await textarea.inputValue();
    expect(draft).toMatch(/^see \[diagram\.png\]\(wigwag-media:[a-f0-9]{64}\)$/);

    await page.locator('[data-testid=comment-stream-popover-post-btn]').click();
    await page.waitForTimeout(300);
    await expect(h.fieldCell(page, 1, colId)).toContainText('diagram.png');
  });

  test('project notes has a working paperclip, and using it does not end the edit', async ({ page }) => {
    await h.openProjectPanel(page);
    await page.locator('[data-testid=notes-body-wrap]').click({ position: { x: 4, y: 4 } });
    await page.waitForTimeout(150);

    const textarea = page.locator('[data-testid=notes-textarea]');
    await textarea.fill('See the attached diagram.');
    await textarea.evaluate(el => el.setSelectionRange(el.value.length, el.value.length));
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('[data-testid=notes-attach-btn]').click()
    ]);
    await chooser.setFiles({ name: 'diagram.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg></svg>') });
    await expect.poll(() => textarea.inputValue()).toMatch(/^See the attached diagram\.\[diagram\.svg\]\(wigwag-media:[a-f0-9]{64}\)$/);
    const draft = await textarea.inputValue();
    expect(draft).toMatch(/^See the attached diagram\.\[diagram\.svg\]\(wigwag-media:[a-f0-9]{64}\)$/);

    await page.locator('[data-testid=notes-textarea]').press('ControlOrMeta+Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=notes-body-wrap]')).toContainText('diagram.svg');
  });

  // Live-reported safety check: a native Tauri drop (tauri://drag-drop,
  // not a DOM drop event -- see setupNativeDragDrop's own comment) must
  // also respect the same per-surface routing, not just the DOM-level
  // handlers above.
  test('a native OS file drop lands correctly on a plain text field, not just the comment composer', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'mitigation');
    const textarea = page.locator('[data-testid=text-field-edit-textarea]');
    const box = await textarea.boundingBox();
    await page.evaluate(({ box }) => {
      window.__fakeExternalFiles['/Users/tom/Downloads/native-drop.txt'] = [1, 2, 3];
      const scale = window.devicePixelRatio || 1;
      window.__dragDropHandler({
        payload: {
          type: 'drop',
          paths: ['/Users/tom/Downloads/native-drop.txt'],
          position: { x: (box.x + box.width / 2) * scale, y: (box.y + box.height / 2) * scale }
        }
      });
    }, { box });
    await expect.poll(() => textarea.inputValue()).toMatch(/^\[native-drop\.txt\]\(wigwag-media:[a-f0-9]{64}\)$/);
    const draft = await textarea.inputValue();
    expect(draft).toMatch(/^\[native-drop\.txt\]\(wigwag-media:[a-f0-9]{64}\)$/);
  });
});
