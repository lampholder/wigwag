// Inline markdown in the Issue column (and other issue-type fields):
// **bold**, _italic_, `code` and ~~strike~~ render as formatting, with the
// markers hidden, while editing still shows the raw text.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

async function setTitle(page, num, text) {
  await h.clickTitleToEdit(page, num);
  await expect.poll(() => page.evaluate(() => document.activeElement.tagName)).toBe('INPUT');
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
}

// The text's own wrapping span (the one carrying the markdown style),
// i.e. the parent of the template's text-interpolation node.
function styledSpan(root, text) {
  return root.locator('span.sc-interp', { hasText: new RegExp('^\\s*' + text + '\\s*$') }).first().locator('xpath=..');
}

test.describe('Inline markdown in issue titles', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('bold, italic, code and strike render styled, with the markers hidden', async ({ page }) => {
    await setTitle(page, 8, 'Fix **login** for _new_ users in `auth.js` ~~soon~~');
    const cell = h.titleCell(page, 8);
    await expect(cell).toContainText('Fix login for new users in auth.js soon');
    await expect(cell).not.toContainText('**');
    await expect(cell).not.toContainText('`');
    const bold = await styledSpan(cell, 'login').evaluate(el => Number(getComputedStyle(el).fontWeight));
    const plain = await styledSpan(cell, 'Fix').evaluate(el => Number(getComputedStyle(el).fontWeight));
    expect(bold).toBeGreaterThan(plain);
    await expect(styledSpan(cell, 'new')).toHaveCSS('font-style', 'italic');
    expect(await styledSpan(cell, 'auth.js').evaluate(el => getComputedStyle(el).fontFamily)).toMatch(/monospace/);
    expect(await styledSpan(cell, 'soon').evaluate(el => getComputedStyle(el).textDecorationLine)).toBe('line-through');
  });

  test('editing shows the raw markdown again', async ({ page }) => {
    await setTitle(page, 8, 'Ship **it**');
    await h.clickTitleToEdit(page, 8);
    await expect(h.titleCell(page, 8).locator('input')).toHaveValue('Ship **it**');
  });

  test('snake_case and lone asterisks are left alone', async ({ page }) => {
    await setTitle(page, 8, 'rename some_var_name to 2 * 3');
    await expect(h.titleCell(page, 8)).toContainText('rename some_var_name to 2 * 3');
  });

  test('the filter highlight still works across formatting', async ({ page }) => {
    await setTitle(page, 8, 'Zebra **crossing** ahead');
    await page.locator('[data-testid=filter-input]').fill('crossing');
    const match = page.locator('[data-testid=title-cell]', { hasText: 'Zebra' }).locator('[data-testid=filter-match]');
    await expect(match).toHaveText('crossing');
    const weight = await styledSpan(match, 'crossing').evaluate(el => Number(getComputedStyle(el).fontWeight));
    expect(weight).toBeGreaterThan(600);
  });

  test('the slide-over title renders the same formatting', async ({ page }) => {
    await setTitle(page, 8, 'Tidy `config.yml` _today_');
    const so = await h.openSlideover(page, 8);
    const wrap = so.locator('[data-testid=slideover-title-wrap]');
    await expect(wrap).toContainText('Tidy config.yml today');
    expect(await styledSpan(wrap, 'config.yml').evaluate(el => getComputedStyle(el).fontFamily)).toMatch(/monospace/);
    await expect(styledSpan(wrap, 'today')).toHaveCSS('font-style', 'italic');
  });
});
