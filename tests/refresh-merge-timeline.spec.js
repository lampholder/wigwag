// Tracker f51b6fcf: a refresh has no edits from either copy -- only the
// value it stages (in the merge gate) or the entry it wrote (in Merge
// History) -- so "Show the timeline -- 1 edit across both copies" used to
// open onto nothing. It now shows one inbound event, before -> after,
// named after its source.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

async function openMergeHistory(page) {
  await page.locator('[data-testid=btn-notes]').click();
  await page.waitForTimeout(200);
  await page.locator('[data-testid=project-panel-nav-item][data-section-id=merge-history]').click();
  await page.waitForTimeout(200);
}

async function seedLinkedTitle(page) {
  await h.gotoTracker(page);
  await h.stubTauriConnectorRuntime(page, { responsesByUrlSubstring: {
    'acme/demo/issues/1': JSON.stringify({ title: 'Fresh Title', labels: [], state: 'open', body: '' })
  } });
  const pid = await h.activeMilestoneId(page);
  const doc = await h.idbGetProjectDoc(page, pid);
  h.pushFieldEntry(doc.issues[0], 'title', 'Old Title', { id: 'test-title-link', href: h.githubHref('acme', 'demo', 1) });
  await h.idbSetProjectDoc(page, pid, doc);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  return doc.issues[0].id;
}

async function expectRefreshEvent(page) {
  const toggle = page.locator('[data-testid=btn-merge-timeline]').first();
  await expect(toggle).toContainText('1 edit across both copies');
  await toggle.click();
  const timeline = page.locator('[data-testid=merge-timeline]');
  await expect(timeline).toBeVisible();
  await expect(timeline).toContainText('refreshed from');
  await expect(timeline).not.toContainText('linked sources'); // the source is named
  const ev = timeline.locator('[data-testid=merge-event]');
  await expect(ev).toHaveCount(1);
  await expect(ev).toHaveAttribute('data-side', 'inbound');
  await expect(ev).toContainText('Old Title');   // what it replaces
  await expect(ev).toContainText('Fresh Title'); // what it becomes
  await expect(timeline).not.toContainText('both copies matched');
}

test.describe('Refresh timeline (tracker f51b6fcf)', () => {
  test('a staged multi-row refresh shows its change in the gate timeline, then in Merge History', async ({ page }) => {
    await seedLinkedTitle(page);
    await page.locator('[data-testid=row]').nth(0).locator('[data-testid=row-select-checkbox]').click();
    await page.locator('[data-testid=row]').nth(3).locator('[data-testid=row-select-checkbox]').click({ modifiers: ['ControlOrMeta'] });
    await page.locator('[data-testid=bulk-refresh-btn]').click();
    await expect(page.locator('[data-testid=merge-card]')).toBeVisible({ timeout: 15000 });
    await expectRefreshEvent(page);
    await expect(page.locator('[data-testid=merge-timeline]')).toContainText('just now');

    await page.locator('[data-testid=btn-merge-primary]').click();
    await page.waitForTimeout(400);
    await openMergeHistory(page);
    await page.locator('[data-testid=merge-history-item]').first().click();
    await page.waitForTimeout(200);
    await expectRefreshEvent(page);
  });

  test('a single-row refresh shows its change in Merge History', async ({ page }) => {
    await seedLinkedTitle(page);
    await page.locator('[data-testid=row]').nth(0).locator('[data-testid=row-select-checkbox]').click();
    await page.locator('[data-testid=bulk-refresh-btn]').click();
    await expect(page.locator('[data-testid=row]').nth(0)).toContainText('Fresh Title', { timeout: 15000 });
    await openMergeHistory(page);
    await page.locator('[data-testid=merge-history-item]').first().click();
    await page.waitForTimeout(200);
    await expectRefreshEvent(page);
  });
});
