// Checklists in text fields (tracker f900d357, design handoff
// checklists.zip): GitHub task-list lines in a plain text field render as
// real checkboxes in table cells and the slide-over; ticking one is an
// ordinary one-character edit of the field. Plus the column menu's new
// "No truncation" option under Wrap text.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

const CHECKLIST = 'Intro line\n- [x] Read the spec\n- [ ] Build it\n- [ ] Ship it\nOutro line';

async function setMitigation(page, num, text) {
  await h.clickFieldToEdit(page, num, 'mitigation');
  const ta = h.fieldCell(page, num, 'mitigation').locator('[data-testid=text-field-edit-textarea]');
  await ta.fill(text);
  await page.keyboard.press('Tab');
  await expect(h.fieldCell(page, num, 'mitigation').locator('[data-testid=text-field-md]')).toHaveAttribute('data-raw-text', text);
}
async function mitigationOf(page, issueId) {
  const doc = await h.readActiveMilestoneDoc(page);
  const issue = doc.issues.find(i => i.id === issueId);
  const hist = issue.fields.mitigation.history;
  return hist.slice().sort((a, b) => a.sortKey - b.sortKey).slice(-1)[0].value;
}

test.describe('Checklists: rendering', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  test('with Wrap text off, a cell shows only its first line -- a list included', async ({ page }) => {
    await setMitigation(page, 1, CHECKLIST);
    const md = h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-md]');
    await expect(md).toHaveClass(/md-body-oneline/);
    const lineHeight = await md.evaluate(el => parseFloat(getComputedStyle(el).lineHeight) || 18);
    expect((await md.boundingBox()).height).toBeLessThan(lineHeight * 1.6);
  });

  test('task lines render as checkboxes, ticked ones checked; prose around them renders as before', async ({ page }) => {
    await setMitigation(page, 1, CHECKLIST);
    const md = h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-md]');
    const boxes = md.locator('input.md-task-box');
    await expect(boxes).toHaveCount(3);
    await expect(boxes.nth(0)).toBeChecked();
    await expect(boxes.nth(1)).not.toBeChecked();
    await expect(boxes.nth(1)).toHaveAttribute('aria-label', 'Build it');
    await expect(md).toContainText('Intro line');
    await expect(md.locator('li.md-task-done .md-task-text')).toHaveCSS('text-decoration-line', 'line-through');
  });

  test('every accepted form renders a box; the near-misses stay text', async ({ page }) => {
    await setMitigation(page, 1, '- [ ] dash\n- [X] capital\n* [ ] star\n  - [ ] nested\n\n1. [ ] numbered\n\n[ ] no marker\n\n- [x]nospace\n- [ ]\n+ [ ] plus');
    const md = h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-md]');
    await expect(md.locator('input.md-task-box')).toHaveCount(5);
    await expect(md.locator('li li.md-task')).toHaveCount(1); // the nested one really nests
    await expect(md).toContainText('[ ] no marker');
    await expect(md).toContainText('[x]nospace');
    await expect(md).toContainText('+ [ ] plus');
  });

  test('inline markdown still renders inside a task item', async ({ page }) => {
    await setMitigation(page, 1, '- [ ] see `code` and **bold** and https://example.com/x');
    const text = h.fieldCell(page, 1, 'mitigation').locator('.md-task-text');
    await expect(text.locator('code')).toHaveText('code');
    await expect(text.locator('strong')).toHaveText('bold');
    await expect(text.locator('a')).toHaveAttribute('href', 'https://example.com/x');
  });

  test('comments and project notes render task lines exactly as before -- no boxes', async ({ page }) => {
    const slideover = await h.openSlideover(page, 2);
    await slideover.locator('[data-testid=new-comment-input]').fill('- [ ] a comment task');
    await page.keyboard.press('Control+Enter');
    await expect(page.locator('[data-testid=comment-md]').first()).toContainText('[ ] a comment task');
    await expect(page.locator('[data-testid=comment-md] input')).toHaveCount(0);
    await h.closeSlideover(page);

    await h.openProjectPanel(page);
    await page.locator('[data-testid=notes-body-wrap]').click({ position: { x: 4, y: 4 } });
    await page.locator('[data-testid=notes-textarea]').fill('- [ ] a notes task');
    await page.locator('[data-testid=notes-textarea]').press('ControlOrMeta+Enter');
    await expect(page.locator('[data-testid=notes-body]')).toContainText('[ ] a notes task');
    await expect(page.locator('[data-testid=notes-body] input')).toHaveCount(0);
  });

  test('the Title field never renders boxes', async ({ page }) => {
    await h.clickTitleToEdit(page, 1);
    await page.keyboard.press('Control+A');
    await page.keyboard.type('- [ ] not a box');
    await page.keyboard.press('Tab');
    await expect(h.titleCell(page, 1)).toContainText('- [ ] not a box');
    await expect(h.titleCell(page, 1).locator('input[type=checkbox]')).toHaveCount(0);
  });
});

test.describe('Checklists: ticking', () => {
  // Wrap text on, so a whole short checklist is visible in its cell --
  // with wrap off a cell shows only its first line, as the design says.
  test.beforeEach(async ({ page }) => {
    await h.gotoTracker(page);
    await h.openColumnMenu(page, 'mitigation');
    await page.locator('[data-testid=col-lines-six]').click();
    await page.keyboard.press('Escape');
    await page.mouse.click(5, 880);
  });

  test('in a table cell, the box ticks in place: one character changes, everything else byte-identical, and it lands in history', async ({ page }) => {
    await setMitigation(page, 1, CHECKLIST);
    const before = await mitigationOf(page, 'i1');
    const histBefore = (await h.readActiveMilestoneDoc(page)).issues.find(i => i.id === 'i1').fields.mitigation.history.length;
    const box = h.fieldCell(page, 1, 'mitigation').locator('input.md-task-box').nth(1);
    await box.click();
    await expect(h.fieldCell(page, 1, 'mitigation').locator('input.md-task-box').nth(1)).toBeChecked();
    await expect.poll(() => mitigationOf(page, 'i1')).toBe(before.replace('- [ ] Build it', '- [x] Build it'));
    const after = await mitigationOf(page, 'i1');
    expect(after.length).toBe(before.length);
    expect([...after].filter((c, i) => c !== before[i]).length).toBe(1);
    const histAfter = (await h.readActiveMilestoneDoc(page)).issues.find(i => i.id === 'i1').fields.mitigation.history.length;
    expect(histAfter).toBe(histBefore + 1);
    // ...and the cell never went into edit mode.
    await expect(h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-edit-textarea]')).toHaveCount(0);
  });

  test('in a table cell, clicking the item text does not tick -- it selects the cell as today', async ({ page }) => {
    await setMitigation(page, 1, CHECKLIST);
    const before = await mitigationOf(page, 'i1');
    await h.fieldCell(page, 1, 'mitigation').locator('.md-task-text').nth(1).click();
    await expect.poll(() => h.fieldCell(page, 1, 'mitigation').evaluate(el => getComputedStyle(el).outlineStyle)).toBe('solid');
    await page.waitForTimeout(300); // give a wrong tick the chance to land
    expect(await mitigationOf(page, 'i1')).toBe(before);
  });

  test('unticking a capital X writes a space', async ({ page }) => {
    await setMitigation(page, 1, '- [X] done already');
    await h.fieldCell(page, 1, 'mitigation').locator('input.md-task-box').click();
    await expect.poll(() => mitigationOf(page, 'i1')).toBe('- [ ] done already');
  });

  test('a keyboard Space on a focused box ticks it, and focus stays on the box', async ({ page }) => {
    await setMitigation(page, 1, CHECKLIST);
    await h.fieldCell(page, 1, 'mitigation').locator('input.md-task-box').nth(2).focus();
    await page.keyboard.press('Space');
    await expect.poll(() => mitigationOf(page, 'i1')).toContain('- [x] Ship it');
    await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-task-line'))).toBe('3');
  });

  // Tracker 2850af34: when a click anywhere on the line ticked it, a field
  // of nothing but checklist items had nowhere left to click to edit it.
  // Now only the box (and the gutter around it) ticks, as in the table.
  test('in the slide-over only the box ticks; clicking the item text edits, even in an all-checklist field', async ({ page }) => {
    await setMitigation(page, 2, '- [ ] first\n- [ ] see https://example.com/y');
    const slideover = await h.openSlideover(page, 2);
    const field = h.slideoverField(page, 'mitigation');
    await field.locator('input.md-task-box').first().click();
    await expect.poll(() => mitigationOf(page, 'i2')).toBe('- [x] first\n- [ ] see https://example.com/y');
    await expect(field.locator('[data-testid=text-field-edit-textarea]')).toHaveCount(0); // no editor opened
    await expect(field.locator('input.md-task-box').first()).toBeChecked();

    // The gutter left of the text, around the box, ticks too.
    const li = field.locator('li.md-task').nth(1);
    const box = await li.boundingBox();
    await page.mouse.click(box.x + 2, box.y + box.height / 2);
    await expect.poll(() => mitigationOf(page, 'i2')).toBe('- [x] first\n- [x] see https://example.com/y');

    // A link inside an item still just opens.
    const [popup] = await Promise.all([
      page.context().waitForEvent('page', { timeout: 5000 }),
      field.locator('.md-task-text a').click(),
    ]);
    expect(popup).toBeTruthy();
    await page.waitForTimeout(300);
    expect(await mitigationOf(page, 'i2')).toBe('- [x] first\n- [x] see https://example.com/y');
    await expect(slideover).toBeVisible();

    // The item's text is just text: select, then edit -- nothing ticks.
    await field.locator('.md-task-text').first().click();
    await field.locator('.md-task-text').first().click();
    await expect(field.locator('[data-testid=text-field-edit-textarea]')).toBeVisible();
    await expect(field.locator('[data-testid=text-field-edit-textarea]')).toHaveValue('- [x] first\n- [x] see https://example.com/y');
    await expect(field.locator('[data-testid=text-field-edit-hint]')).toContainText('to save · Esc to cancel');
  });

  test('in the slide-over, clicking outside the task lines still opens the editor', async ({ page }) => {
    await setMitigation(page, 2, 'Some prose first\n\n- [ ] a task');
    await h.openSlideover(page, 2);
    const field = h.slideoverField(page, 'mitigation');
    await field.locator('[data-testid=text-field-md] p').click(); // select...
    await field.locator('[data-testid=text-field-md] p').click(); // ...then edit, the usual two-click gate
    await expect(field.locator('[data-testid=text-field-edit-textarea]')).toBeVisible();
    await expect(field.locator('[data-testid=text-field-edit-textarea]')).toHaveValue('Some prose first\n\n- [ ] a task');
  });

  test('the slide-over shows a done/total count on the field label, and a tick when complete', async ({ page }) => {
    await setMitigation(page, 2, '- [x] one\n- [ ] two');
    await h.openSlideover(page, 2);
    const field = h.slideoverField(page, 'mitigation');
    await expect(field.locator('[data-testid=task-progress-label]')).toHaveText('1/2');
    await field.locator('input.md-task-box').nth(1).click();
    await expect(field.locator('[data-testid=task-progress-label]')).toHaveText('2/2');
    await expect(field.locator('[data-testid=task-progress] svg')).toHaveCount(1);
    // A field with no boxes shows no count.
    await expect(h.slideoverField(page, 'type').locator('[data-testid=task-progress]')).toHaveCount(0);
  });

  test('a field named Description gets the same boxes and count in the slide-over', async ({ page }) => {
    await setMitigation(page, 2, '- [ ] one\n- [ ] two');
    const doc = await h.readActiveMilestoneDoc(page);
    doc.fieldDefs.mitigation.label = 'Description';
    doc.projectHistory = [];
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await h.waitForBootSplashGone(page);
    const slideover = await h.openSlideover(page, 2);
    await expect(slideover.locator('[data-testid=task-progress-label]').first()).toHaveText('0/2');
    await slideover.locator('input.md-task-box').first().click();
    await expect(slideover.locator('[data-testid=task-progress-label]').first()).toHaveText('1/2');
  });

  test('while an issue\'s slide-over is open, its own table row shows the boxes disabled', async ({ page }) => {
    await setMitigation(page, 2, '- [ ] one');
    await h.openSlideover(page, 2);
    await expect(page.locator('[data-testid=row][data-row-num="2"] [data-testid=field-cell][data-col=mitigation] input.md-task-box')).toBeDisabled();
  });
});

test.describe('Checklists: Lines (1 line / 6 lines / All)', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });
  const LONG = Array.from({ length: 10 }, (_, i) => '- [ ] item ' + (i + 1)).join('\n');
  const checked = page => page.locator('[data-testid=col-lines] [aria-checked=true]');

  test('a markdown column offers one three-way Lines choice; each setting gives its own height', async ({ page }) => {
    await setMitigation(page, 1, LONG);
    const md = h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-md]');
    await h.openColumnMenu(page, 'mitigation');
    await expect(page.locator('[data-testid=col-wrap-toggle]')).toHaveCount(0);
    await expect(checked(page)).toHaveCount(1);
    await expect(checked(page)).toHaveAttribute('data-testid', 'col-lines-one');
    const oneHeight = (await md.boundingBox()).height;

    await page.locator('[data-testid=col-lines-six]').click();
    await expect(checked(page)).toHaveAttribute('data-testid', 'col-lines-six');
    await expect(md).toHaveClass(/md-body-wrapped/);
    await expect.poll(async () => (await md.boundingBox()).height).toBeGreaterThan(oneHeight + 30);
    const sixHeight = (await md.boundingBox()).height;

    await page.locator('[data-testid=col-lines-all]').click();
    await expect(checked(page)).toHaveAttribute('data-testid', 'col-lines-all');
    await expect(md).toHaveClass(/md-body-full/);
    await expect.poll(async () => (await md.boundingBox()).height).toBeGreaterThan(sixHeight + 30);
    await expect(md.locator('li.md-task').last()).toBeVisible();

    // Straight from All back to 1 line, no intermediate step needed.
    await page.locator('[data-testid=col-lines-one]').click();
    await expect(checked(page)).toHaveAttribute('data-testid', 'col-lines-one');
    await expect.poll(async () => (await md.boundingBox()).height).toBeLessThan(oneHeight + 2);
  });

  test('the choice persists across reload, and 6 lines after All really is 6 again', async ({ page }) => {
    await h.openColumnMenu(page, 'mitigation');
    await page.locator('[data-testid=col-lines-all]').click();
    await expect(checked(page)).toHaveAttribute('data-testid', 'col-lines-all');
    await page.reload({ waitUntil: 'networkidle' });
    await h.waitForBootSplashGone(page);
    await h.openColumnMenu(page, 'mitigation');
    await expect(checked(page)).toHaveAttribute('data-testid', 'col-lines-all');
    await page.locator('[data-testid=col-lines-six]').click();
    await page.reload({ waitUntil: 'networkidle' });
    await h.waitForBootSplashGone(page);
    await h.openColumnMenu(page, 'mitigation');
    await expect(checked(page)).toHaveAttribute('data-testid', 'col-lines-six');
  });

  test('an issue-type column keeps the plain Wrap text toggle and no Lines choice', async ({ page }) => {
    await h.openColumnMenu(page, 'linked'); // wraps with no line cap already
    await expect(page.locator('[data-testid=col-wrap-toggle]')).toHaveCount(1);
    await expect(page.locator('[data-testid=col-lines]')).toHaveCount(0);
  });
});

// Live-reported (Tom): the cell's 3px hover ring was cut off at the top and
// left -- the cell body clips for the line clamp, and the first box sat
// against its corner.
test.describe('Checklists: cell hover ring', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });
  for (const mode of ['one', 'six', 'all']) {
    test('the ring around the first box fits inside the cell body (' + mode + ')', async ({ page }) => {
      await setMitigation(page, 1, '- [ ] one\n- [x] two\n- [ ] three');
      await h.openColumnMenu(page, 'mitigation');
      await page.locator('[data-testid=col-lines-' + mode + ']').click();
      await page.keyboard.press('Escape');
      const md = h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-md]');
      const r = await md.evaluate(el => {
        const b = el.getBoundingClientRect(), x = el.querySelector('input.md-task-box').getBoundingClientRect();
        return { top: x.top - 3 - b.top, left: x.left - 3 - b.left, right: b.right - (x.right + 3) };
      });
      expect(r.top).toBeGreaterThanOrEqual(-0.5);
      expect(r.left).toBeGreaterThanOrEqual(-0.5);
      expect(r.right).toBeGreaterThanOrEqual(-0.5);
    });
  }
});
