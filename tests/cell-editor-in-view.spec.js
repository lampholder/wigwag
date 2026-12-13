// Live-reported (Tom): editing a multi-line field on the last rows of the
// table, each keystroke jumped the table up, so you were typing below the
// visible area. The editor must stay fully in view as it grows.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

test('a growing multi-line editor on the last row stays fully visible while typing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await h.gotoTracker(page);
  const n = await page.locator('[data-testid=row]').count();
  await page.locator('[data-testid=table-scroll-wrap]').evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(200);
  await h.clickFieldToEdit(page, n, 'mitigation');
  const ta = h.fieldCell(page, n, 'mitigation').locator('[data-testid=text-field-edit-textarea]');
  await expect(ta).toBeFocused();
  await ta.press('ControlOrMeta+End');

  const inView = () => ta.evaluate(el => {
    const wrap = el.closest('[data-testid=table-scroll-wrap]');
    const r = el.getBoundingClientRect(), w = wrap.getBoundingClientRect();
    const header = wrap.querySelector('[data-testid=col-header]').getBoundingClientRect();
    return { bottomOk: r.bottom <= w.bottom - 22 + 1, topOk: r.top >= header.bottom - 1, bottom: r.bottom, limit: w.bottom - 22 };
  });
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Enter');
    await page.keyboard.type('line ' + i);
    await page.waitForTimeout(60);
    const v = await inView();
    expect(v, 'after line ' + i).toMatchObject({ bottomOk: true, topOk: true });
  }
});
