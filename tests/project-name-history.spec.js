// A project's name lives in its history (a __project_name__ entry); the
// project list on this computer only copies it (tracker 848e1fcc).
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

const NAME_FIELD = '__project_name__';
const nameEntries = doc => (doc.projectHistory || []).filter(e => e.field === NAME_FIELD);
const listName = (page, id) => page.evaluate(id => (JSON.parse(localStorage.getItem('git_native_tracker_milestones_v1')).milestones.find(m => m.id === id) || {}).name, id);

async function seedProject(page, { id, listName, history }) {
  await page.addInitScript(({ id, listName, history }) => {
    localStorage.setItem('git_native_tracker_identities_v1', JSON.stringify({ activeIdentityId: 'idn', identities: [{ id: 'idn', label: 'Personal', email: 'tom@example.com', githubToken: '', signingPublicKeyJwk: null }] }));
    localStorage.setItem('git_native_tracker_milestones_v1', JSON.stringify({ activeMilestoneId: id, milestones: [{ id, name: listName, identityId: 'idn' }] }));
    localStorage.setItem('git_native_tracker_v1:' + id, JSON.stringify({ fieldDefs: { title: { label: 'Issue', type: 'text' } }, issues: [], projectHistory: history, projectNotes: '', projectComments: [] }));
  }, { id, listName, history });
  await page.goto(h.TRACKER_PATH, { waitUntil: 'networkidle' });
  await h.waitForBootSplashGone(page);
}

test.describe('A project’s name lives in its history', () => {
  test('an older project named only in the list gets a name entry when it’s opened', async ({ page }) => {
    await h.gotoTracker(page); // the demo project has no name entry
    await expect.poll(async () => nameEntries(await h.readActiveMilestoneDoc(page)).map(e => e.value)).toEqual(['Delivery tracker']);
    // Generated from the list, not something anyone did: not in the History tab.
    expect(nameEntries(await h.readActiveMilestoneDoc(page))[0].origin).toBe('legacy-backfill');
    await page.locator('[data-testid=btn-notes]').click();
    await expect(page.locator('[data-testid=project-activity-entry]').filter({ hasText: 'Delivery tracker' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    // Once: reopening doesn't add another.
    await page.reload({ waitUntil: 'networkidle' });
    await h.waitForBootSplashGone(page);
    await page.waitForTimeout(500);
    expect(nameEntries(await h.readActiveMilestoneDoc(page))).toHaveLength(1);
  });

  test('when history and the list disagree, the list takes history’s name', async ({ page }) => {
    await seedProject(page, { id: 'proj-hist', listName: 'Name in the list', history: [{ id: 'n1', field: NAME_FIELD, value: 'Name in history', sortKey: 5, actor: 'x', origin: 'authored' }] });
    await expect(page.locator('[data-testid=tracker-name-title]').first()).toHaveText('Name in history');
    await expect.poll(() => listName(page, 'proj-hist')).toBe('Name in history');
    expect(nameEntries(await h.readActiveMilestoneDoc(page))).toHaveLength(1); // nothing written from the list
  });

  test('a rename is a history entry, and the list follows it', async ({ page }) => {
    await h.gotoTracker(page);
    await page.locator('[data-testid=btn-notes]').click();
    await h.selectProjectPanelSection(page, 'general');
    const input = page.locator('[data-testid=project-name-input]');
    await input.fill('Renamed project');
    await input.press('Enter');
    await expect(page.locator('[data-testid=tracker-name-title]').first()).toContainText('Renamed project');
    await expect.poll(async () => { const e = nameEntries(await h.readActiveMilestoneDoc(page)); return e.length ? e[e.length - 1].value : null; }).toBe('Renamed project');
    await expect.poll(() => listName(page, 'demo-milestone')).toBe('Renamed project');
  });

  test('a room’s placeholder label is never written into history as a name', async ({ page }) => {
    const id = '11111111-2222-3333-4444-5555deadbeef';
    await seedProject(page, { id, listName: 'Project deadbeef', history: [] });
    await page.waitForTimeout(800);
    expect(nameEntries(await h.readActiveMilestoneDoc(page))).toHaveLength(0);
  });
});
