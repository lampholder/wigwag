// Tracker #101 (0b2c30ea): "copy as Markdown" for a linked-issue reference
// in the slideover (issue detail panel) -- two spots only, per the issue:
// the title (when linked to a GitHub/Jira issue) and any other field's own
// linked-issue reference in the fields grid below it. Deliberately does
// NOT touch buildTextCell/buildCell (shared with the main grid) -- the
// copy info is computed at the slideover's own two view-model construction
// sites instead (markdownCopyInfoFor/withMarkdownCopy in wigwag.html).
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

const CHECK_PATH = 'svg path[d="M3 8l3.5 3.5L13 5"]';

test.describe('Copy as Markdown (slideover)', () => {
  test('title with a resolved GitHub ref: copies "[title](url)"', async ({ page }) => {
    await h.gotoTracker(page);
    await h.openSlideover(page, 1); // seed row 1: title already resolves to a github ref
    const btn = page.locator('[data-testid=slideover-title-wrap]').locator('[data-testid=copy-markdown-btn]');
    await expect(btn).toBeVisible();
    await btn.click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toMatch(/^\[.+\]\(https:\/\/github\.com\/.+\)$/);
  });

  test('a field rendered as a resolved pill (isRef): copies "[refLabel](url)"', async ({ page }) => {
    await h.gotoTracker(page);
    await h.openSlideover(page, 4); // seed row 4: "Related" field resolves to a github ref pill
    const fieldWrap = page.locator('[data-testid=slideover-field][data-col=linked]');
    const btn = fieldWrap.locator('[data-testid=copy-markdown-btn]');
    await expect(btn).toBeVisible();
    await btn.click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toBe('[acme/tracker#5](https://github.com/acme/tracker/issues/5)');
  });

  test('a Jira ref with no browse URL: copies plain text only, never markdown brackets', async ({ page }) => {
    await h.gotoTracker(page);
    await h.openSlideover(page, 9); // seed row 9: title has a bare "TRK-118" Jira ref, no browse URL
    const btn = page.locator('[data-testid=slideover-title-wrap]').locator('[data-testid=copy-markdown-btn]');
    await expect(btn).toBeVisible();
    await btn.click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).not.toContain('[');
    expect(clip).not.toContain('](');
  });

  test('a field with no ref at all shows no copy icon', async ({ page }) => {
    await h.gotoTracker(page);
    await h.openSlideover(page, 3);
    const priorityField = page.locator('[data-testid=slideover-field]').filter({ has: page.locator('text=Priority') });
    await expect(priorityField.locator('[data-testid=copy-markdown-btn]')).toHaveCount(0);
  });

  test('clicking the icon flashes a checkmark for a moment, then reverts to the copy icon', async ({ page }) => {
    await h.gotoTracker(page);
    await h.openSlideover(page, 1);
    const btn = page.locator('[data-testid=slideover-title-wrap]').locator('[data-testid=copy-markdown-btn]');
    await expect(btn.locator(CHECK_PATH)).toHaveCount(0);
    await btn.click();
    await expect(btn.locator(CHECK_PATH)).toBeVisible();
    await page.waitForTimeout(1600);
    await expect(btn.locator(CHECK_PATH)).toHaveCount(0);
  });

  test('the checkmark on one field does not appear on a different field\'s icon', async ({ page }) => {
    await h.mockGithubApi(page);
    await h.gotoTracker(page);
    // Give row 1 a second ref (on a field) alongside its existing title ref,
    // so one open slideover has two independent copy icons to compare.
    await h.clickFieldToEdit(page, 1, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/1');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 1, 'linked');

    await h.openSlideover(page, 1);
    const titleBtn = page.locator('[data-testid=slideover-title-wrap]').locator('[data-testid=copy-markdown-btn]');
    const fieldBtn = page.locator('[data-testid=slideover-field][data-col=linked]').locator('[data-testid=copy-markdown-btn]');
    await expect(titleBtn).toBeVisible();
    await expect(fieldBtn).toBeVisible();

    await fieldBtn.click();
    await expect(fieldBtn.locator(CHECK_PATH)).toBeVisible();
    await expect(titleBtn.locator(CHECK_PATH)).toHaveCount(0);
  });
});

// Bulk action bar "Copy as Markdown": the selected rows as a GFM table,
// limited to what's visible -- visible columns only, in on-screen order,
// and only selected rows still shown under the current filter.
test.describe('Copy as… (bulk action bar)', () => {
  test.beforeEach(async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await h.mockGithubApi(page);
    await h.gotoTracker(page);
  });
  const copyAs = async (page, format) => {
    await page.locator('[data-testid=bulk-copy-btn]').click();
    await page.locator(format === 'html' ? '[data-testid=bulk-copy-html]' : '[data-testid=bulk-copy-markdown]').click();
    await expect(page.locator('[data-testid=bulk-copy-btn]')).toHaveAttribute('data-copied', 'true');
    await expect(page.locator('[data-testid=bulk-copy-menu]')).toHaveCount(0);
    return page.evaluate(() => navigator.clipboard.readText());
  };
  const copyTable = async page => (await copyAs(page, 'markdown')).split('\n');
  const cellsOf = line => line.slice(2, -2).split(' | ').map(c => c.trim());

  test('copies visible columns of the selected rows, with refs as markdown links and option labels as text', async ({ page }) => {
    const boxes = page.locator('[data-testid=row-select-checkbox]');
    await boxes.nth(0).click();
    await boxes.nth(3).click({ modifiers: ['ControlOrMeta'] });
    const lines = await copyTable(page);
    expect(lines).toHaveLength(4);

    const headerLabels = await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.innerText.trim()));
    const header = cellsOf(lines[0]);
    expect(header.slice(1)).toEqual(headerLabels.map(l => l.split('\n')[0]));
    expect(lines[1]).toMatch(/^\| -{3,}( \| -{3,})+ \|$/);
    // Every line padded to the same width so the raw text reads as a table.
    expect(new Set(lines.map(l => Array.from(l).length)).size).toBeLessThanOrEqual(2);

    const row1 = cellsOf(lines[2]), row4 = cellsOf(lines[3]);
    expect(row1[0]).toMatch(/\(\[acme\/app#3298\]\(https:\/\/github\.com\/acme\/app\/issues\/3298\)\)$/);
    expect(row1).toContain('Enhancement');
    expect(row4[header.indexOf('Related')]).toBe('[acme/tracker#5](https://github.com/acme/tracker/issues/5)');
  });

  // Live-reported (Tom): a column moved left of Issue came out after it
  // in the copied table -- Issue was always forced first.
  test('both formats follow the table order, including a column moved before Issue', async ({ page }) => {
    const titleBox = await page.locator('[data-testid=title-col-header]').boundingBox();
    await h.colHeader(page, 'rag').dragTo(page.locator('[data-testid=title-col-header]'), { targetPosition: { x: 2, y: titleBox.height / 2 } });
    await page.waitForTimeout(150);
    await page.locator('[data-testid=row-select-checkbox]').nth(0).click();
    const header = cellsOf((await copyTable(page))[0]);
    expect(header[0]).toBe('RAG');
    expect(header[1]).toBe('Issue');
    const html = await copyAs(page, 'html');
    const ths = [...html.matchAll(/<th>([^<]*)<\/th>/g)].map(m => m[1]);
    expect(ths.slice(0, 2)).toEqual(['RAG', 'Issue']);
  });

  test('a hidden field is left out', async ({ page }) => {
    await h.openColumnMenu(page, 'mitigation');
    await page.getByText('Hide field', { exact: true }).click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=row-select-checkbox]').nth(1).click();
    const lines = await copyTable(page);
    expect(cellsOf(lines[0])).not.toContain('Mitigation');
    expect(lines[2]).not.toContain('Manual refresh workaround');
  });

  test('a selected row hidden by the filter is left out', async ({ page }) => {
    const boxes = page.locator('[data-testid=row-select-checkbox]');
    await boxes.nth(0).click();
    await boxes.nth(1).click({ modifiers: ['ControlOrMeta'] });
    await page.locator('[data-testid=filter-input]').fill('Sidebar sizing');
    await expect.poll(() => copyTable(page)).toHaveLength(3);
    const lines = await copyTable(page);
    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain('Sidebar sizing');
  });

  test('pipes and newlines in a value cannot break the table', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'mitigation');
    await page.keyboard.press('Control+A');
    await page.keyboard.type('a | b');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('c');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(200);
    await page.locator('[data-testid=row-select-checkbox]').nth(0).click();
    const lines = await copyTable(page);
    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain('a \\| b<br>c');
  });

  test('CommonMark HTML: a plain table in the exact thead/tbody shape, escaped, with refs as <a>', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'mitigation');
    await page.keyboard.press('Control+A');
    await page.keyboard.type('<b> & "x"');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('y');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(200);
    const boxes = page.locator('[data-testid=row-select-checkbox]');
    await boxes.nth(0).click();
    await boxes.nth(3).click({ modifiers: ['ControlOrMeta'] });
    const html = await copyAs(page, 'html');
    const lines = html.split('\n');

    const headerLabels = (await page.locator('[data-testid=col-header]').evaluateAll(els => els.map(e => e.innerText.trim().split('\n')[0])));
    const nCols = headerLabels.length + 1;
    // No Element-only "/html " prefix: plain HTML, pasteable anywhere.
    expect(lines.slice(0, 3)).toEqual(['<table>', '  <thead>', '    <tr>']);
    expect(lines.slice(3, 3 + nCols).every(l => /^      <th>.*<\/th>$/.test(l))).toBe(true);
    expect(lines.slice(3 + nCols, 6 + nCols)).toEqual(['    </tr>', '  </thead>', '  <tbody>']);
    const rowBlock = 2 + nCols;
    for (let r = 0; r < 2; r++) {
      const b = 6 + nCols + r * rowBlock;
      expect(lines[b]).toBe('    <tr>');
      expect(lines.slice(b + 1, b + 1 + nCols).every(l => /^      <td>.*<\/td>$/.test(l))).toBe(true);
      expect(lines[b + 1 + nCols]).toBe('    </tr>');
    }
    expect(lines.slice(-2)).toEqual(['  </tbody>', '</table>']);
    expect(lines).toHaveLength(6 + nCols + 2 * rowBlock + 2);

    expect(html).toContain('<td>&lt;b&gt; &amp; &quot;x&quot;<br>y</td>');
    expect(html).toContain('<td><a href="https://github.com/acme/tracker/issues/5">acme/tracker#5</a></td>');
    expect(html).toMatch(/<td>Sidebar sizing[^<]* \(<a href="https:\/\/github\.com\/acme\/app\/issues\/3298">acme\/app#3298<\/a>\)<\/td>/);
    // Select options come out as Matrix-coloured pills (data-mx-*, since
    // Matrix's HTML subset strips style=), padded with non-breaking spaces.
    expect(html).toMatch(/<td><span data-mx-bg-color="#[0-9a-f]{6}" data-mx-color="#[0-9a-f]{6}">&nbsp;Enhancement&nbsp;<\/span><\/td>/);
  });

  test('the Copy as… menu closes on an outside click without copying', async ({ page }) => {
    await page.locator('[data-testid=row-select-checkbox]').nth(0).click();
    await page.locator('[data-testid=bulk-copy-btn]').click();
    await expect(page.locator('[data-testid=bulk-copy-menu]')).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(page.locator('[data-testid=bulk-copy-menu]')).toHaveCount(0);
    await expect(page.locator('[data-testid=bulk-copy-btn]')).toHaveAttribute('data-copied', 'false');
  });

  // Tom: the "Copy as…" text button was distracting -- now an icon at the
  // bar's far right, its menu opening leftwards so it stays on screen.
  test('copy is an icon at the far right of the bar, and its menu stays on screen', async ({ page }) => {
    await page.locator('[data-testid=row-select-checkbox]').nth(0).click();
    const bar = page.locator('[data-testid=bulk-action-bar]');
    const btn = page.locator('[data-testid=bulk-copy-btn]');
    await expect(btn).toHaveText('');
    await expect(btn).toHaveAttribute('aria-label', 'Copy as…');
    const [barBox, btnBox, clearBox] = await Promise.all([bar.boundingBox(), btn.boundingBox(), page.locator('[data-testid=bulk-clear-btn]').boundingBox()]);
    expect(barBox.x + barBox.width - (btnBox.x + btnBox.width)).toBeLessThanOrEqual(16);
    expect(btnBox.x).toBeGreaterThan(clearBox.x);
    await btn.click();
    const menu = await page.locator('[data-testid=bulk-copy-menu]').boundingBox();
    expect(menu.x + menu.width).toBeLessThanOrEqual(page.viewportSize().width);
    expect(menu.x).toBeGreaterThanOrEqual(0);
  });
});
