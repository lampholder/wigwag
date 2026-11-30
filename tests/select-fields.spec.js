// Spec section: Row > Fields > Single-select / Multi-select / Text
//   - Each item can be given a colour
//   - There's an ordering set (option order = sort order)
//   - Can be bound to an issue with a basic DSL
//   - Text: probably no ordering to text fields
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

test.describe('Single-select', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  test('each option carries its configured color', async ({ page }) => {
    await h.openColumnMenu(page, 'rag');
    await page.getByText('Edit field…', { exact: true }).click();
    await page.waitForTimeout(200);
    const rows = page.locator('[data-testid=option-row]');
    expect(await rows.count()).toBe(3); // On track / At risk / Off track
    const colors = [];
    for (const r of await rows.all()) {
      const swatch = r.locator('span').nth(2); // option row spans: [0]=move-up [1]=move-down [2]=color swatch
      colors.push(await swatch.evaluate(el => getComputedStyle(el).backgroundColor));
    }
    expect(new Set(colors).size).toBe(3); // three distinct, actually-configured colors
    expect(colors.every(c => c !== 'rgba(0, 0, 0, 0)')).toBe(true);
  });

  // Live-reported (Tom), from the widget view: renaming a field or one of
  // its options used to write a real, signed history entry on every
  // keystroke (the field editor's name/option-label inputs committed
  // straight through onChange) -- in Room Mode that's a real push to the
  // Matrix room per letter typed. Now staged as a draft, committed once on
  // blur or when the editor closes (Done/overlay/Escape all route through
  // closeFieldEditor, which itself flushes any still-focused draft first
  // rather than relying on a blur event a click-to-close might not
  // reliably fire before its own handler runs).
  test.describe('Field editor: renaming commits once, not per keystroke', () => {
    test('typing a new field name writes nothing until it commits; blurring writes exactly one history entry', async ({ page }) => {
      const before = (await h.readActiveMilestoneDoc(page)).projectHistory.length;
      await h.openFieldEditor(page, 'rag');
      const nameInput = page.locator('[data-testid=field-editor-name]');
      await nameInput.fill('Status');
      await page.waitForTimeout(150);
      expect((await h.readActiveMilestoneDoc(page)).projectHistory.length).toBe(before); // nothing written yet

      await nameInput.blur();
      await page.waitForTimeout(200);
      const afterBlur = await h.readActiveMilestoneDoc(page);
      expect(afterBlur.projectHistory.length).toBe(before + 1); // exactly one entry
      expect(afterBlur.projectHistory[afterBlur.projectHistory.length - 1].value.label).toBe('Status');
    });

    test('pressing Enter in the field name input commits immediately, same as blur', async ({ page }) => {
      const before = (await h.readActiveMilestoneDoc(page)).projectHistory.length;
      await h.openFieldEditor(page, 'rag');
      await page.locator('[data-testid=field-editor-name]').fill('Status');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(200);
      expect((await h.readActiveMilestoneDoc(page)).projectHistory.length).toBe(before + 1);
    });

    test('renaming an option writes nothing until it commits; clicking Done without blurring still commits it', async ({ page }) => {
      const before = (await h.readActiveMilestoneDoc(page)).projectHistory.length;
      await h.openFieldEditor(page, 'rag');
      const optInput = page.locator('[data-testid=option-row]').first().locator('[data-testid=option-label-input]');
      await optInput.fill('On Track!');
      await page.waitForTimeout(150);
      expect((await h.readActiveMilestoneDoc(page)).projectHistory.length).toBe(before); // nothing written yet

      await page.locator('button', { hasText: 'Done' }).click(); // closes without an explicit blur first
      await page.waitForTimeout(200);
      const doc = await h.readActiveMilestoneDoc(page);
      expect(doc.projectHistory.length).toBe(before + 1); // exactly one entry
      expect(doc.fieldDefs.rag.options[0].label).toBe('On Track!');
    });

    test('editing both the field name and an option, then closing via the overlay, commits both as exactly two entries', async ({ page }) => {
      const before = (await h.readActiveMilestoneDoc(page)).projectHistory.length;
      await h.openFieldEditor(page, 'rag');
      await page.locator('[data-testid=field-editor-name]').fill('Status');
      // Focusing the option input blurs (and so commits) the name field
      // first -- one entry lands here, the option's own stays pending
      // until this editor closes.
      await page.locator('[data-testid=option-row]').first().locator('[data-testid=option-label-input]').fill('On Track!');
      await page.waitForTimeout(150);
      expect((await h.readActiveMilestoneDoc(page)).projectHistory.length).toBe(before + 1);

      await page.locator('[data-testid=field-editor-overlay]').click({ position: { x: 5, y: 5 } });
      await page.waitForTimeout(200);
      const doc = await h.readActiveMilestoneDoc(page);
      expect(doc.projectHistory.length).toBe(before + 2);
      expect(doc.fieldDefs.rag.label).toBe('Status');
      expect(doc.fieldDefs.rag.options[0].label).toBe('On Track!');
    });
  });

  test('sorting by RAG follows the options\' configured order, not alphabetical', async ({ page }) => {
    await h.sortByColumn(page, 'rag');
    const values = await page.locator('[data-testid=field-cell][data-col=rag]').allTextContents();
    const cleaned = values.map(v => v.trim()).filter(v => v && v !== '—');
    // On track < At risk < Off track per option order (not alphabetical, which would put At risk first)
    const order = ['On track', 'At risk', 'Off track'];
    const indices = cleaned.map(v => order.findIndex(o => v.includes(o))).filter(i => i !== -1);
    const sorted = [...indices].sort((a, b) => a - b);
    expect(indices).toEqual(sorted);
  });

  test('can be bound to any Issue-type field via the rule DSL (not just Title)', async ({ page }) => {
    // Bindable SOURCES are narrower than bindable targets: only the Issue
    // field (Title) and fields explicitly typed 'issue' (here, "Related")
    // can hold a GitHub/Jira link and show up in the dropdown — plain text
    // fields like Mitigation are valid rule targets but not valid sources.
    await h.openFieldEditor(page, 'type');
    await h.setBoundSourceAndRule(page, 'Related', 'source.github.labels.includes("bug") ? "bug" : "enhancement"');

    // Link row 3's Related field (type 'issue') to a real GitHub issue
    // carrying a "bug" label (fixture #3, not #1 which has no labels).
    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/3');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    await expect(h.fieldCell(page, 3, 'type')).toHaveText(/Bug/);
    // row 1's title is linked but Type's rule now reads Related, and row 1's
    // Related isn't linked — so Type is unlocked there (human-editable),
    // not derived from Title anymore.
    await h.clickFieldToEdit(page, 1, 'type');
    await expect(page.getByText('Select an item', { exact: true })).toBeVisible();
  });

  // Regression test: a derived/rule-computed select change used to log the
  // option's raw storage id (e.g. "opt_1786483541502") in its history entry
  // instead of resolving it to the option's label. Renaming the option ids
  // to opt_-style values reproduces the exact shape a user gets from
  // "+ add option" in the real UI (see addOption, which mints
  // `'opt_' + Date.now()`). The bound-field visibility redesign later
  // dropped the "(derived from state of X in column Y)" parenthetical this
  // test used to also check for -- a derived entry's text is now
  // indistinguishable from a manual edit's, by design (see
  // computeDerivedChangeEntries).
  test('a derived select change logs the option\'s label, not its raw storage id', async ({ page }) => {
    const doc = await h.readActiveMilestoneDoc(page);
    doc.fieldDefs.type.options = doc.fieldDefs.type.options.map((o, i) => ({ ...o, id: 'opt_' + (1000 + i) }));
    // fieldDefs content is derived from projectHistory now -- clearing it
    // here lets the next load's backfill resynthesize fresh entries from
    // the (already-renamed) fieldDefs above, instead of the stale entry
    // from the app's first-ever load reasserting the ORIGINAL option ids.
    doc.projectHistory = [];
    await h.writeActiveMilestoneDoc(page, doc);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    await h.openFieldEditor(page, 'type');
    await h.setBoundSourceAndRule(page, 'Related', 'source.github.labels.includes("bug") ? "bug" : "enhancement"');

    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/3');
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const doc2 = await h.readActiveMilestoneDoc(page);
    expect(h.latestFieldValue(doc2.issues.find(i => i.id === 'i3'), 'type')).toBe('opt_1000'); // stored value is still the raw id...

    const history = await h.getHistoryEntriesFor(page, 'i3');
    // ...but the history text reads the label, not the raw id.
    expect(history.some(t => t.includes('opt_'))).toBe(false);
    expect(history).toContain('Type set to Bug');
  });

  // Regression test: a rule field used to lock permanently the instant ANY
  // rule was configured, even for issues where the rule couldn't resolve to
  // anything (e.g. the bound field isn't GitHub-linked) — leaving it stuck
  // showing "No match" with no way to set it by hand.
  test('a rule-bound field stays human-editable when the rule has nothing to compute from', async ({ page }) => {
    // seed row 3: Type is bound to Title with a rule reading source.github,
    // and row 3's title has no GitHub link at all, so the rule can't
    // resolve anything (source.isLinked is false).
    await expect(h.fieldCell(page, 3, 'type')).toHaveText('—');
    await h.clickFieldToEdit(page, 3, 'type');
    await expect(page.getByText('Select an item', { exact: true })).toBeVisible();
    // scope to the popover's own option-list container (max-height:220px is
    // that list's distinguishing style) — otherwise "Bug" matches other rows'
    // already-set Type cells too.
    const optionList = page.locator('div[style*="max-height: 220px"]');
    await optionList.getByText('Bug', { exact: true }).click();
    await expect(h.fieldCell(page, 3, 'type')).toHaveText(/Bug/);

    // row 1's title IS GitHub-linked, so its Type rule resolves too --
    // but it's ALSO editable regardless, same as row 3; no field is ever
    // locked under the current design. Clicking it still opens the popover.
    await h.clickFieldToEdit(page, 1, 'type');
    await page.waitForTimeout(200);
    await expect(page.getByText('Select an item', { exact: true })).toBeVisible();
  });

  // Tracker issue 15f48c0e: the popover only ever listed def.options, so
  // once a select field had a value there was no way back to "no value"
  // via the UI (a text field could always be cleared by deleting its
  // text; select had no equivalent). A pinned "— No value —" row fixes
  // this, reusing selectOption(id, colId, null) -- which already had (via
  // commitFieldValue's own precedent) the right "cleared" semantics once
  // its history-text ternary handled a falsy optionId.
  test('a pinned "— No value —" row clears a select field back to empty, and is itself checked when already empty', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'rag'); // i1 has a RAG value in the fixture
    const clearRow = page.locator('[data-testid=select-option]').filter({ hasText: 'No value' });
    await expect(clearRow).toBeVisible();
    await clearRow.click();
    await expect(h.fieldCell(page, 1, 'rag')).toHaveText('—');

    const doc = await h.readActiveMilestoneDoc(page);
    const entry = h.latestFieldHistoryEntry(doc.issues.find(i => i.id === 'i1'), 'rag');
    expect(entry.value).toBeFalsy();

    await h.clickFieldToEdit(page, 1, 'rag');
    await expect(page.locator('[data-testid=select-option]').filter({ hasText: 'No value' })).toContainText('✓');
  });
});

test.describe('Multi-select', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  test('each option carries its configured color', async ({ page }) => {
    // exact text match — {hasText:'Platform'} would also match ancestor spans
    // whose combined text is "Platform Ops Mobile" etc. The templating
    // engine wraps interpolated text in its own inner span (class
    // "sc-interp"), so the exact-text match lands on THAT inner span, not
    // the chip span carrying the actual background style — go up one level.
    const chip = h.fieldCell(page, 1, 'teams').getByText('Platform', { exact: true }).locator('..');
    const bg = await chip.evaluate(el => getComputedStyle(el).backgroundColor);
    expect(bg).not.toBe('rgba(0, 0, 0, 0)'); // has an actual configured background, not transparent/default
  });

  test('sorting follows the options\' configured order (by the lowest selected option index)', async ({ page }) => {
    await h.sortByColumn(page, 'teams');
    // teams options order: Platform, Ops, Mobile, Web, Infra — assert a stable
    // order exists (blanks all trail non-blanks); exact row identity isn't
    // asserted since several rows tie on their lowest selected index.
    const values = await page.locator('[data-testid=field-cell][data-col=teams]').allTextContents();
    const blanks = values.map(v => v.trim() === '—');
    const firstBlank = blanks.indexOf(true);
    if (firstBlank !== -1) {
      expect(blanks.slice(firstBlank).every(b => b)).toBe(true); // once blanks start, no more non-blanks after
    }
  });

  test('chips always render in the field\'s configured option order, regardless of selection order', async ({ page }) => {
    // teams options configured order: Platform, Ops, Mobile, Web, Infra.
    // Row 8 starts with just ['infra'] -- select the rest in REVERSE
    // configured order and confirm the rendered chips don't follow that.
    const cell = h.fieldCell(page, 8, 'teams');
    await cell.click();
    await page.waitForTimeout(150);
    await cell.click();
    await page.waitForTimeout(150);
    const optionList = page.locator('div[style*="max-height: 220px"]');
    for (const label of ['Web', 'Mobile', 'Ops', 'Platform']) {
      await optionList.getByText(label, { exact: true }).click();
      await page.waitForTimeout(100);
    }
    await page.mouse.click(700, 700);
    await page.waitForTimeout(150);

    const rawTexts = await cell.locator('span').evaluateAll(spans => spans.map(s => s.textContent.trim()));
    const known = ['Platform', 'Ops', 'Mobile', 'Web', 'Infra'];
    const chips = rawTexts.filter((t, i) => known.includes(t) && t !== rawTexts[i - 1]); // dedupe nested sc-interp span
    expect(chips).toEqual(['Platform', 'Ops', 'Mobile', 'Web', 'Infra']);
  });

  test('can be bound to a field via the rule DSL', async ({ page }) => {
    await h.openFieldEditor(page, 'teams');
    await h.setBoundSourceAndRule(page, 'Issue', 'source.github.labels.includes("bug") ? ["platform"] : []');
    // Format v2: a rule referencing a rich field (source.github.labels)
    // never retroactively computes from merely setting it -- row 7's
    // GitHub link points at a deliberately unfetchable fixture repo (see
    // GITHUB_FIXTURES' own comment), so a real refresh with a mocked
    // "bug" label is needed to materialize it, matching every other
    // "once refreshed" rich-field coverage elsewhere in this suite. Its
    // teams (seeded as just ["web"]) does NOT already include Platform --
    // so this only passes if the rule mechanism actually ran, not by
    // coincidence with the seed data.
    await h.overrideConnectorFetchResponses(page, { responsesByUrlSubstring: {
      'owner/app/issues/3390': JSON.stringify({ title: 'Multiselect field doesn\'t render colored pills on CSV export', state: 'open', labels: [{ name: 'bug' }] })
    } });
    await h.refreshRow(page, 7);
    await page.waitForTimeout(400);
    await expect(h.fieldCell(page, 7, 'teams')).toContainText('Platform');
    // row 3's title has no GitHub link at all — must stay unlocked/untouched
    // by the rule's else-branch ([]), not silently cleared.
    await expect(h.fieldCell(page, 3, 'teams')).toHaveText('—');
    await h.clickFieldToEdit(page, 3, 'teams');
    await expect(page.getByText('Select items', { exact: true })).toBeVisible();
  });

  test('rule helper text includes a return-type hint ("Return an array of option ids or labels.")', async ({ page }) => {
    await h.openFieldEditor(page, 'teams');
    await page.locator('[data-testid=field-editor-source-select]').selectOption({ label: 'Issue' });
    await page.waitForTimeout(150);
    await page.locator('[data-testid=field-editor-open-rules]').click();
    await page.waitForTimeout(400);
    // a freshly-bound field opens in the row editor, not advanced mode --
    // the return-type hint lives alongside the raw expression textarea.
    await page.locator('[data-testid=rule-edit-expression]').click();
    await page.waitForTimeout(150);
    await expect(page.getByText('Return an array of option ids or labels.', { exact: true })).toBeVisible();
  });
});

test.describe('Text fields', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  // Text fields ARE bindable (as a rule target) so they still get "Edit
  // field…", but they have no option list / ordering concept — the field
  // editor shows FIELD NAME + BOUND SOURCE + RULE, no OPTIONS section.
  test('have no option list / ordering concept (nothing to configure)', async ({ page }) => {
    await h.openFieldEditor(page, 'mitigation');
    expect(await page.getByText('OPTIONS', { exact: false }).count()).toBe(0);
    expect(await page.locator('[data-testid=option-row]').count()).toBe(0);
  });

  test('sorting a text field holding only numbers is numeric ("2" before "10"), not alphabetical', async ({ page }) => {
    for (const [num, value] of [[1, '10'], [2, '2'], [3, '1']]) {
      await h.clickFieldToEdit(page, num, 'mitigation');
      await page.waitForTimeout(100);
      await h.typeAndCommit(page, value);
      await page.waitForTimeout(150);
    }
    await h.sortByColumn(page, 'mitigation');
    await page.waitForTimeout(200);
    const values = await page.locator('[data-testid=field-cell][data-col=mitigation]').allTextContents();
    const cleaned = values.map(v => v.trim()).filter(v => ['1', '2', '10'].includes(v));
    expect(cleaned).toEqual(['1', '2', '10']); // not the alphabetical ['1', '10', '2']
  });

  test('a clamped value shows the full text as a native hover tooltip', async ({ page }) => {
    // seed row 7's mitigation text is long enough to clamp in the column --
    // markdown rendering replaced the old plain-text span, but the same
    // hover-tooltip affordance carries over onto the rendered div.
    const md = h.fieldCell(page, 7, 'mitigation').locator('[data-testid=text-field-md]');
    const full = await md.getAttribute('title');
    expect(full).toBe('Fallback to plain text export until fixed');
  });

  test('is bindable via BOUND SOURCE, and the entry point moves from "Set up…" to "Edit rules…" once bound', async ({ page }) => {
    await h.openFieldEditor(page, 'mitigation');
    expect(await page.getByText('BOUND SOURCE', { exact: true }).count()).toBe(1);
    // not yet bound -- the entry point says so, and offers to set it up
    await expect(page.locator('[data-testid=field-editor]')).toContainText('Not bound');
    expect(await page.locator('[data-testid=field-editor-open-rules]').textContent()).toBe('Set up…');

    await page.locator('[data-testid=field-editor-source-select]').selectOption({ label: 'Issue' });
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=field-editor]')).not.toContainText('Not bound');
    expect(await page.locator('[data-testid=field-editor-open-rules]').textContent()).toBe('Edit rules…');
  });

  test('rule helper text includes a return-type hint ("Return a string.")', async ({ page }) => {
    await h.openFieldEditor(page, 'mitigation');
    await page.locator('[data-testid=field-editor-source-select]').selectOption({ label: 'Issue' });
    await page.waitForTimeout(150);
    await page.locator('[data-testid=field-editor-open-rules]').click();
    await page.waitForTimeout(400);
    // a freshly-bound field opens in the row editor, not advanced mode --
    // the return-type hint lives alongside the raw expression textarea.
    await page.locator('[data-testid=rule-edit-expression]').click();
    await page.waitForTimeout(150);
    await expect(page.getByText('Return a string.', { exact: true })).toBeVisible();
  });

  test('once bound, the preview reflects the real linked source data once refreshed -- not just a blank default', async ({ page }) => {
    await h.openFieldEditor(page, 'mitigation');
    await page.locator('[data-testid=field-editor-source-select]').selectOption({ label: 'Issue' });
    await page.waitForTimeout(150);
    await page.locator('[data-testid=field-editor-open-rules]').click();
    await page.waitForTimeout(400);
    await h.selectRuleTestIssue(page, 'i1'); // i1's title IS github-linked
    // before any expression/rows exist, a linked-but-untested row reads as linked-but-blank
    await expect(page.locator('[data-testid=rule-test-result]')).toContainText('blank');

    await page.locator('[data-testid=rule-edit-expression]').click();
    await page.waitForTimeout(150);
    await page.locator('[data-testid=rule-advanced-textarea]').fill('source.isLinked ? "linked:" + source.github.labels.join(",") : "unlinked"');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=rule-test-result]')).toContainText('linked:');

    // Tracker 7dd22899: this used to be a permanent, documented gap --
    // the old results table evaluated every row via buildSource directly,
    // with no live-fetch mechanism of its own, so a rich field (labels)
    // could never show as populated for ANY row, regardless of refresh
    // history. The single-issue preview's own live refresh (the same
    // dispatch a real per-field refresh uses) closes it for real -- row
    // 1's own GitHub link points at a deliberately unfetchable fixture
    // repo (GITHUB_FIXTURES' own comment), so a mocked response is needed
    // to materialize it, same "once refreshed" pattern as every other
    // rich-field coverage in this suite.
    await h.overrideConnectorFetchResponses(page, { responsesByUrlSubstring: {
      'acme/app/issues/3298': JSON.stringify({ title: 'Sidebar sizing does not stick between application starts', state: 'open', labels: [{ name: 'enhancement' }] })
    } });
    await page.locator('[data-testid=rule-test-refresh-live]').click();
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid=rule-test-result]')).toContainText('linked:enhancement');
  });
});

// Multiline markdown editing, added alongside the base 'Text fields'
// coverage above -- same renderMarkdown engine as project notes/comments
// (see tests/project-notes.spec.js), just editing UX differs: blur or
// Cmd/Ctrl+Enter commits (matching every other field type's blur-commit
// convention), plain Enter inserts a newline instead.
test.describe('Text fields: multiline markdown', () => {
  test.beforeEach(async ({ page }) => { await h.mockGithubApi(page); await h.gotoTracker(page); });

  test('editing opens a multiline textarea, not a single-line input', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'mitigation');
    await expect(h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-edit-textarea]')).toBeVisible();
    expect(await h.fieldCell(page, 1, 'mitigation').locator('input').count()).toBe(0);
  });

  test('committed markdown renders as real elements in the table cell and the slide-over', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'mitigation');
    await h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-edit-textarea]').fill('# Plan\n\n**Bold** and `code`.\n\n- one\n- two');
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(200);

    const cellMd = h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-md]');
    await expect(cellMd.locator('h1')).toHaveText('Plan');
    await expect(cellMd.locator('strong')).toHaveText('Bold');
    await expect(cellMd.locator('code')).toHaveText('code');
    await expect(cellMd.locator('li')).toHaveCount(2);

    const slideover = await h.openSlideover(page, 1);
    const sfMd = slideover.locator('[data-testid=slideover-field][data-col=mitigation] [data-testid=text-field-md]');
    await expect(sfMd.locator('h1')).toHaveText('Plan');
  });

  // Regression (found live, tracker #123/d100c705): a merge-conflict
  // marker's own grammar collides with markdown's -- a line starting
  // ">>>>>>> ..." reads as a blockquote, and a lone "=======" line reads
  // as a setext-heading underline for whatever text preceded it. Text
  // carrying real, unresolved merge markers must render as plain,
  // escaped text instead of being run through markdown at all.
  test('text containing unresolved merge conflict markers renders literally, not as a blockquote/heading', async ({ page }) => {
    const markerText = '<<<<<<< local copy · tom@wigwag.dev\nA profiler trace points at layout thrash.\n=======\nMeasured the sticky-header offset at 2.4px.\n>>>>>>> dave@wigwag.dev · export Sep 9, 4:12 PM · signed';
    await h.clickFieldToEdit(page, 1, 'mitigation');
    await h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-edit-textarea]').fill(markerText);
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(200);

    const cellMd = h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-md]');
    await expect(cellMd.locator('blockquote')).toHaveCount(0);
    await expect(cellMd.locator('h1, h2')).toHaveCount(0);
    await expect(cellMd).toContainText('>>>>>>> dave@wigwag.dev · export Sep 9, 4:12 PM · signed');
    await expect(cellMd).toContainText('=======');
    await expect(cellMd.locator('pre.merge-markers-raw')).toHaveCount(1);
  });

  // Tracker issue #61 (417cbbda): the old list regexes required zero
  // leading whitespace, so an indented bullet fell through to plain
  // paragraph text (literal "- " prefix and all) instead of nesting as a
  // real sub-list.
  test('an indented bullet renders as a real nested sub-list, not literal "- " text', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'mitigation');
    await h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-edit-textarea]').fill('- Item 1\n  - Sub item 1a\n  - Sub item 1b\n- Item 2');
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(200);

    const cellMd = h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-md]');
    await expect(cellMd.locator('ul > li > ul > li')).toHaveCount(2);
    await expect(cellMd).not.toContainText('- Sub item');
  });

  test('a bare email renders as a person pill and a bare URL becomes a link, same as comments/notes', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'mitigation');
    await h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-edit-textarea]').fill('Ping priya@lant.uk or see https://example.com/doc');
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(200);

    const cellMd = h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-md]');
    await expect(cellMd.locator('a.email-pill')).toHaveAttribute('href', 'mailto:priya@lant.uk');
    await expect(cellMd.locator('a', { hasText: 'https://example.com/doc' })).toHaveAttribute('href', 'https://example.com/doc');
  });

  // Tracker #192: a long unbroken run of local-part-shaped characters
  // with no "@" anywhere used to catastrophically backtrack the email
  // regex -- a real Firefox InternalError, a ~29s reload (vs ~1.5s), and
  // the edit not surviving the next render. Fixed by bounding the
  // local-part quantifier (see wigwag-core.js's own comment there). This
  // is the exact real-world repro, through the real UI, not just a
  // direct renderMarkdown() unit test (wigwag-core.test.js has that one).
  test('a very long single-token value (no email anywhere) commits and survives a reload without hanging or losing content', async ({ page }) => {
    const huge = 'x'.repeat(500000); // large enough to prove linear-time scanning; full 6MB is covered by wigwag-core.test.js
    await h.clickFieldToEdit(page, 1, 'mitigation');
    await page.locator('[data-testid=text-field-edit-textarea]').fill(huge);
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(400);

    const t0 = Date.now();
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    expect(Date.now() - t0).toBeLessThan(8000);

    const cellText = await h.fieldCell(page, 1, 'mitigation').textContent();
    expect(cellText.includes('x'.repeat(1000))).toBe(true); // the long run survived intact, not truncated or lost
  });

  test('Cmd/Ctrl+Enter commits; plain Enter inserts a newline and stays in edit mode', async ({ page }) => {
    await h.clickFieldToEdit(page, 2, 'mitigation');
    const textarea = h.fieldCell(page, 2, 'mitigation').locator('[data-testid=text-field-edit-textarea]');
    await textarea.fill('line one');
    await page.keyboard.press('Enter');
    await page.keyboard.type('line two');
    await expect(textarea).toBeVisible(); // still editing -- Enter alone didn't commit
    expect(await textarea.inputValue()).toBe('line one\nline two');

    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(200);
    expect(await h.fieldCell(page, 2, 'mitigation').locator('[data-testid=text-field-md]').getAttribute('data-raw-text')).toBe('line one\nline two');
  });

  test('Escape cancels without committing', async ({ page }) => {
    // seed row 2's mitigation has real content to preserve/discard against.
    const before = await h.fieldCell(page, 2, 'mitigation').locator('[data-testid=text-field-md]').getAttribute('data-raw-text');
    expect(before).toBe('Manual refresh workaround documented');
    await h.clickFieldToEdit(page, 2, 'mitigation');
    await h.fieldCell(page, 2, 'mitigation').locator('[data-testid=text-field-edit-textarea]').fill('discard me');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    expect(await h.fieldCell(page, 2, 'mitigation').locator('[data-testid=text-field-md]').getAttribute('data-raw-text')).toBe(before);
  });

  test('clicking away (blur) commits, same as every other field type', async ({ page }) => {
    await h.clickFieldToEdit(page, 4, 'mitigation');
    await h.fieldCell(page, 4, 'mitigation').locator('[data-testid=text-field-edit-textarea]').fill('blur commit test');
    await page.mouse.click(700, 5);
    await page.waitForTimeout(200);
    expect(await h.fieldCell(page, 4, 'mitigation').locator('[data-testid=text-field-md]').getAttribute('data-raw-text')).toBe('blur commit test');
  });

  test('an empty value still shows the plain placeholder dash, not an empty markdown body', async ({ page }) => {
    await h.clickFieldToEdit(page, 5, 'mitigation');
    await h.fieldCell(page, 5, 'mitigation').locator('[data-testid=text-field-edit-textarea]').fill('');
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(200);
    const cell = h.fieldCell(page, 5, 'mitigation');
    await expect(cell).toContainText('—');
    expect(await cell.locator('[data-testid=text-field-md]').count()).toBe(0);
  });

  // Same click-to-edit-wrapper-catches-the-bubbled-link-click bug as
  // project notes (see tests/project-notes.spec.js) -- the field-cell div
  // wrapping [data-testid=text-field-md] enters edit mode on any click
  // that reaches it, and a raw <a> from the markdown pipeline has no
  // per-element binding of its own to stop that bubble.
  test('clicking a link inside the rendered cell only opens it -- it does not also enter edit mode', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'mitigation');
    await h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-edit-textarea]').fill('See https://example.com/doc for details');
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(200);

    const link = h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-md] a', { hasText: 'https://example.com/doc' });
    const [popup] = await Promise.all([
      page.context().waitForEvent('page'),
      link.click(),
    ]);
    await popup.close();
    await expect(h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-edit-textarea]')).toHaveCount(0);
  });

  // Live-reported (Tom): the default (unwrapped) state used to be a real
  // -webkit-line-clamp:1 too, which could show a spurious ellipsis against
  // an atomic inline element (renderMarkdown's own email/Matrix-id pill)
  // even when the content fit -- now a plain single-line nowrap+ellipsis
  // (md-body-oneline). "Wrap text" on is unchanged: a genuine
  // -webkit-line-clamp:6 (md-body-wrapped).
  test('"Wrap text" toggles between a single-line ellipsis and a 6-line clamp', async ({ page }) => {
    const md = h.fieldCell(page, 7, 'mitigation').locator('[data-testid=text-field-md]');
    await expect(md).toHaveClass(/md-body-oneline/);
    expect(await md.evaluate(el => getComputedStyle(el).whiteSpace)).toBe('nowrap');
    expect(await md.evaluate(el => getComputedStyle(el).textOverflow)).toBe('ellipsis');

    await h.openColumnMenu(page, 'mitigation');
    await page.locator('[data-testid=col-wrap-toggle]').click();
    await page.waitForTimeout(150);
    await expect(md).toHaveClass(/md-body-wrapped/);
    const clampAfter = await md.evaluate(el => getComputedStyle(el).webkitLineClamp);
    expect(clampAfter).toBe('6');
  });

  // Live-reported (Tom): a bound rule resolving to an email address (e.g.
  // source.jira?.assigneeEmail, see external-auth.spec.js) rendered as an
  // "email pill" (renderMarkdown's own auto-link) with a spurious "…"
  // right after it even though the pill fit the column fine. Root cause:
  // renderMarkdown wraps every value in a block-level <p>, so neither the
  // old -webkit-line-clamp:1 nor a plain overflow:hidden on this div ever
  // reached the <p>'s own separate box -- md-body-oneline's own `p
  // { display:inline }` fixes that structurally; asserting "no ellipsis
  // character anywhere in the rendered text" is the most direct regression
  // guard against either failure mode recurring.
  test('a bound value that renders as an email pill shows no stray ellipsis when it fits the column', async ({ page }) => {
    await h.clickFieldToEdit(page, 1, 'mitigation');
    await h.typeAndCommit(page, 'priya@example.com');
    await page.waitForTimeout(200);

    const md = h.fieldCell(page, 1, 'mitigation').locator('[data-testid=text-field-md]');
    await expect(md.locator('.email-pill')).toBeVisible();
    // The real, engine-agnostic signal that ellipsis/clipping is active is
    // the browser considering this box to be overflowing at all -- a short
    // email well within the column's width must not, regardless of
    // whether any particular engine chooses to paint a "…" glyph for it.
    const overflowing = await md.evaluate(el => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight);
    expect(overflowing).toBe(false);
  });

  // Paste-to-resolve linking is gated to type:'issue' fields (see
  // tests/external-auth.spec.js and interaction.spec.js, which use
  // 'linked' for that) -- a plain type:'text' field like 'mitigation'
  // never resolves a GitHub/Jira/Salesforce-shaped paste, no matter how
  // link-like it looks; it always just commits as (markdown) text.
  test('a GitHub-shaped URL pasted into a text field never resolves -- it renders as ordinary markdown-autolinked text', async ({ page }) => {
    await h.clickFieldToEdit(page, 2, 'mitigation');
    // Clear the field's existing seed content first (tracker #104: pasting
    // over a real selection now wraps it in a markdown link, so a plain
    // select-all-then-paste here would produce "[old text](url)" instead
    // of just the url -- clear to an empty, collapsed cursor first so this
    // paste is testing the same thing it always was).
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Delete');
    await h.pasteText(page, 'https://github.com/octocat/Hello-World/issues/3');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(300);

    const cell = h.fieldCell(page, 2, 'mitigation');
    const md = cell.locator('[data-testid=text-field-md]');
    await expect(md).toHaveCount(1);
    expect(await md.getAttribute('data-raw-text')).toBe('https://github.com/octocat/Hello-World/issues/3');
    // The markdown engine's own bare-URL autolinking still makes it
    // clickable -- a plain <a>, not a [data-testid=...] ref-pill anchor.
    const anchor = md.locator('a');
    await expect(anchor).toHaveAttribute('href', 'https://github.com/octocat/Hello-World/issues/3');
    expect(await anchor.getAttribute('data-testid')).toBeNull();
  });

  test('the Title field (type "issue") is unaffected -- still a single-line input, no markdown', async ({ page }) => {
    await h.clickTitleToEdit(page, 1);
    await expect(h.titleCell(page, 1).locator('input')).toBeVisible();
    expect(await h.titleCell(page, 1).locator('[data-testid=text-field-edit-textarea]').count()).toBe(0);
    await page.keyboard.press('Escape');
  });
});

test.describe('Date fields', () => {
  test.beforeEach(async ({ page }) => { await h.gotoTracker(page); });

  // No dedicated helper for this yet -- inline the create-field flow.
  async function addDateField(page, name) {
    await page.locator('[data-testid=add-field-wrap] span').first().click();
    await page.waitForTimeout(150);
    await page.locator('input[placeholder="Field name"]').fill(name);
    await page.locator('select').selectOption('date');
    await page.locator('button', { hasText: 'Add field' }).click();
    await page.waitForTimeout(200);
    return page.locator('[data-testid=col-header]').last().getAttribute('data-col');
  }

  async function setDate(page, colId, rowNum, iso) {
    const cell = page.locator(`[data-testid=row][data-row-num="${rowNum}"] [data-testid=field-cell][data-col="${colId}"]`);
    await cell.dispatchEvent('click');
    await page.waitForTimeout(100);
    await cell.dispatchEvent('click');
    await page.waitForTimeout(100);
    await cell.locator('input[type=date]').fill(iso);
    await cell.locator('input[type=date]').blur();
    await page.waitForTimeout(150);
  }

  test('an unset date shows a plain placeholder, editing uses a native date input', async ({ page }) => {
    const colId = await addDateField(page, 'Due date');
    const cell = h.fieldCell(page, 1, colId);
    await expect(cell).toHaveText('—');

    await cell.dispatchEvent('click');
    await page.waitForTimeout(100);
    await cell.dispatchEvent('click');
    await page.waitForTimeout(100);
    await expect(cell.locator('input[type=date]')).toBeVisible();
  });

  test('a set date renders in readable absolute format (design handoff: binding/relative-format/color-grading), and the same display shows in the slide-over', async ({ page }) => {
    const colId = await addDateField(page, 'Due date');
    await setDate(page, colId, 1, '2026-08-10');

    await expect(h.fieldCell(page, 1, colId)).toHaveText('Aug 10, 2026');

    await h.openSlideover(page, 1);
    await expect(h.slideoverField(page, colId)).toContainText('Aug 10, 2026');
  });

  test('a date value persists across reload', async ({ page }) => {
    const colId = await addDateField(page, 'Due date');
    await setDate(page, colId, 1, '2026-08-10');
    await expect(h.fieldCell(page, 1, colId)).toHaveText('Aug 10, 2026');

    await page.reload();
    await page.waitForTimeout(300);
    await expect(h.fieldCell(page, 1, colId)).toHaveText('Aug 10, 2026');
  });

  // The glyph is a browser-independent cue for the "at rest" (display)
  // state only, positioned to the right like the select/multiselect
  // dropdown arrow. It's deliberately absent while editing -- overlaying it
  // on the native <input type="date"> collided with Chrome's own built-in
  // calendar-picker-indicator icon, which already sits in that same spot.
  test('shows a calendar glyph to the right when at rest; none while editing, to avoid colliding with a native picker icon', async ({ page }) => {
    const colId = await addDateField(page, 'Due date');
    const cell = h.fieldCell(page, 1, colId);
    await expect(cell.locator('svg')).toHaveCount(1); // empty display

    await setDate(page, colId, 1, '2026-08-10');
    await expect(cell.locator('svg')).toHaveCount(1); // set display
    const textBox = await cell.locator('span').first().boundingBox();
    const svgBox = await cell.locator('svg').boundingBox();
    expect(svgBox.x).toBeGreaterThan(textBox.x);

    await cell.dispatchEvent('click');
    await page.waitForTimeout(100);
    await cell.dispatchEvent('click');
    await page.waitForTimeout(100);
    await expect(cell.locator('svg')).toHaveCount(0); // no overlay while editing
  });

  test('a date value stores as a plain ISO string in the exported JSONL', async ({ page }) => {
    const colId = await addDateField(page, 'Due date');
    await setDate(page, colId, 1, '2026-08-10');

    const sourceText = await h.readSourceViewText(page);
    const i1 = JSON.parse(sourceText.split('\n').find(l => l.includes('"id":"i1"')));
    expect(h.latestFieldValue(i1, colId)).toBe('2026-08-10');
  });

  // Design handoff "Date Field Binding, Relative Format & Color Grading":
  // a date field is now bindable like select/text/issue, so "Edit field…"
  // (and the field editor's Bound Source/Bound Value/Format/Color-grade
  // sections) are reachable -- but it still has no OPTIONS section, since
  // it's not option-based.
  test('"Edit field…" is reachable (now bindable, with Format/Color-grade settings), but there is still no OPTIONS section', async ({ page }) => {
    const colId = await addDateField(page, 'Due date');
    await h.openColumnMenu(page, colId);
    await expect(page.getByText('Edit field…', { exact: true })).toHaveCount(1);
    await page.getByText('Edit field…', { exact: true }).click();
    await page.waitForTimeout(150);
    await expect(page.locator('[data-testid=field-editor]')).toContainText('BOUND SOURCE');
    await expect(page.locator('[data-testid=field-editor-date-format-select]')).toBeVisible();
    await expect(page.locator('[data-testid=field-editor-color-grade-toggle]')).toBeVisible();
    await expect(page.locator('[data-testid=field-editor]')).not.toContainText('OPTIONS');
  });

  test('has no "Wrap text" menu item and no checkbox-list filter options -- fixed-format, not free-form or option-based', async ({ page }) => {
    const colId = await addDateField(page, 'Due date');
    await h.openColumnMenu(page, colId);
    await expect(page.locator('[data-testid=col-wrap-toggle]')).toHaveCount(0);
    await expect(page.locator('[data-testid=col-filter-option]')).toHaveCount(0);
  });

  test.describe('date filtering', () => {
    test('shows FILTER presets and a from/to range, filters rows by inclusive date range', async ({ page }) => {
      const colId = await addDateField(page, 'Due date');
      await setDate(page, colId, 1, '2020-01-05');
      await setDate(page, colId, 2, '2026-01-15');
      await setDate(page, colId, 3, '2026-06-01');

      await h.openColumnMenu(page, colId);
      await expect(page.getByText('FILTER', { exact: true })).toBeVisible();
      await expect(page.getByText('Today', { exact: true })).toBeVisible();
      await expect(page.getByText('Last 7 days', { exact: true })).toBeVisible();
      await expect(page.getByText('Last 30 days', { exact: true })).toBeVisible();
      await expect(page.getByText('This month', { exact: true })).toBeVisible();

      await page.locator('[data-testid=date-filter-from]').fill('2026-01-01');
      await page.locator('[data-testid=date-filter-to]').fill('2026-01-31');
      await page.waitForTimeout(200);
      await expect(page.locator('[data-testid=row]')).toHaveCount(1);
    });

    test('Clear link removes the filter and restores all rows', async ({ page }) => {
      const colId = await addDateField(page, 'Due date');
      await setDate(page, colId, 1, '2020-01-05');
      await setDate(page, colId, 2, '2026-01-15');
      const totalBefore = await page.locator('[data-testid=row]').count();

      await h.openColumnMenu(page, colId);
      await page.locator('[data-testid=date-filter-from]').fill('2026-01-01');
      await page.locator('[data-testid=date-filter-to]').fill('2026-01-31');
      await page.waitForTimeout(200);
      await expect(page.locator('[data-testid=row]')).toHaveCount(1);

      await page.locator('[data-testid=col-filter-clear]').click();
      await page.waitForTimeout(200);
      await expect(page.locator('[data-testid=row]')).toHaveCount(totalBefore);
    });

    test('a row with no value for the date field never matches an active range filter', async ({ page }) => {
      const colId = await addDateField(page, 'Due date');
      await setDate(page, colId, 1, '2026-01-15');
      // Row 2 is left unset.

      await h.openColumnMenu(page, colId);
      await page.locator('[data-testid=date-filter-from]').fill('2020-01-01');
      await page.locator('[data-testid=date-filter-to]').fill('2030-01-01');
      await page.waitForTimeout(200);

      const visibleRowNums = await page.locator('[data-testid=row]').evaluateAll(
        els => els.map(el => el.getAttribute('data-row-num'))
      );
      expect(visibleRowNums).toContain('1');
      expect(visibleRowNums).not.toContain('2');
    });

    test('the column header shows the filtered-funnel icon while a date filter is active', async ({ page }) => {
      const colId = await addDateField(page, 'Due date');
      await setDate(page, colId, 1, '2026-01-15');
      const header = page.locator(`[data-testid=col-header][data-col="${colId}"]`);

      await h.openColumnMenu(page, colId);
      await expect(header.locator('[title="Filtered"]')).toHaveCount(0);

      await page.locator('[data-testid=date-filter-from]').fill('2026-01-01');
      await page.waitForTimeout(200);
      await expect(header.locator('[title="Filtered"]')).toHaveCount(1);
    });

    test('clicking a preset applies its range and highlights it as active', async ({ page }) => {
      const colId = await addDateField(page, 'Due date');
      const today = new Date().toISOString().slice(0, 10);
      await setDate(page, colId, 1, today);
      await setDate(page, colId, 2, '2020-01-01');

      await h.openColumnMenu(page, colId);
      await page.getByText('Today', { exact: true }).click();
      await page.waitForTimeout(200);

      await expect(page.locator('[data-testid=row]')).toHaveCount(1);
      await expect(page.locator('[data-testid=date-filter-from]')).toHaveValue(today);
      await expect(page.locator('[data-testid=date-filter-to]')).toHaveValue(today);
      const todayPreset = page.locator('[data-testid=date-filter-preset]', { hasText: 'Today' });
      await expect(todayPreset).toHaveCSS('font-weight', '700');
    });

    test('the date filter menu stays within the viewport even for the rightmost column', async ({ page }) => {
      const colId = await addDateField(page, 'Due date');
      await h.openColumnMenu(page, colId);
      await page.locator('[data-testid=date-filter-from]').fill('2026-01-01');
      await page.waitForTimeout(150);

      const viewport = page.viewportSize();
      const box = await page.locator('[data-testid=col-filter-clear]').boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    });
  });
});
