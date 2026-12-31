// Desktop: projects in Matrix rooms, in the same window (tracker
// 6d5ce852, step 3c). The Rust Matrix client is stood in for: its
// commands answer from a fake identity, and matrix_cs_request forwards
// each request (a path only -- never a token) to the same mocked
// homeserver the room tests use, so the whole room connection runs for
// real: connect, the project going in as a snapshot, later edits as
// events, someone else's edits arriving.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');
const core = require('../wigwag-core.js');

// The fake homeserver sits under the test server's own address: in tests
// the stand-in Rust client fetches from inside the page, where the app's
// security policy only allows its own origin (the real Rust client isn't
// subject to it).
const hsFor = h.sameOriginHomeserver;
const ROOM_ID = '!desktoproom:example.org';

const stubRustMatrix = (page, homeserver) => h.stubRustMatrixClient(page, { homeserver, roomId: ROOM_ID, roomName: 'Desktop Room' });

async function connectToRoom(page) {
  await h.openProjectPanel(page);
  await h.selectProjectPanelSection(page, 'where');
  await page.locator('[data-testid=where-connect-room-btn]').click();
  await page.locator('[data-testid=room-connect-room]').first().click();
  await expect(page.locator('[data-testid=room-connect-visible-to]')).toContainText('2 members');
  await page.locator('[data-testid=room-connect-btn]').click();
  await expect(page.locator('[data-testid=room-connect-modal]')).toHaveCount(0);
}

test.describe('Desktop: a project in a Matrix room, in this window', () => {
  test.beforeEach(async ({ page, baseURL }) => { await h.stubDesktopRuntime(page); await stubRustMatrix(page, hsFor(baseURL)); });

  test('connecting puts the project in the room as one snapshot, and it stays in this window', async ({ page, baseURL }) => {
    const state = h.mockMatrixClientApi(page, { homeserverUrl: hsFor(baseURL), roomId: ROOM_ID, roomName: 'Desktop Room', initialEntries: [] });
    await h.gotoTracker(page);
    const rows = await page.locator('[data-testid=row]').count();
    await connectToRoom(page);
    // Added to the room's project index, then written in as one snapshot.
    await expect.poll(() => state.sentProjectStateEvents.length, { timeout: 15000 }).toBeGreaterThan(0);
    await expect.poll(() => state.sentSnapshotManifests.length, { timeout: 15000 }).toBeGreaterThan(0);
    expect(state.sentSnapshotManifests[0].format).toBe('wigwag');
    // It goes in named: a project named only in this computer's list gets a
    // name entry first, so the room (and the widget) show its real name.
    const manifest = state.sentSnapshotManifests[0];
    const blob = state.uploadedSnapshotBlobs.find(b => b.mxc === manifest.mxc);
    const text = new TextDecoder().decode(await core.decryptSnapshotPayload({ ciphertext: new Uint8Array(blob.bytes), encryption: manifest.encryption }));
    const items = core.matrixItemsFromWigwagFile(text, manifest.projectId);
    expect(core.deriveProjectName(items.filter(i => i.scope === 'project').map(i => i.entry))).toBe('Delivery tracker');
    await h.closeProjectPanel(page);
    // Same window, same table, now with the room's chip.
    await expect(page.locator('[data-testid=row]')).toHaveCount(rows);
    await expect(page.locator('[data-testid=remote-chip]')).toHaveAttribute('data-kind', 'room');
    await expect(page.locator('[data-testid=remote-chip] svg[data-mark=matrix]')).toHaveCount(1);
    // Every request went through the Rust client, as paths.
    const paths = await page.evaluate(() => window.__rustPaths);
    expect(paths.length).toBeGreaterThan(0);
  });

  test('after connecting, an edit is written to the room after the write delay', async ({ page, baseURL }) => {
    const state = h.mockMatrixClientApi(page, { homeserverUrl: hsFor(baseURL), roomId: ROOM_ID, roomName: 'Desktop Room', initialEntries: [] });
    await h.gotoTracker(page);
    await connectToRoom(page);
    await expect.poll(() => state.sentSnapshotManifests.length, { timeout: 15000 }).toBeGreaterThan(0);
    await h.closeProjectPanel(page);
    const before = state.sentEntries.length;
    await h.clickFieldToEdit(page, 1, 'rag');
    await page.locator('div[style*="z-index: 75"]').getByText('Off track').click();
    await expect.poll(() => state.sentEntries.length, { timeout: 15000 }).toBeGreaterThan(before);
    const sent = state.sentEntries.slice(before).find(c => c.entry && c.field === 'rag');
    expect(sent).toBeTruthy();
  });

  test('the room stays connected across a reload, and someone else’s edit shows up', async ({ page, baseURL }) => {
    const state = h.mockMatrixClientApi(page, { homeserverUrl: hsFor(baseURL), roomId: ROOM_ID, roomName: 'Desktop Room', initialEntries: [] });
    await page.addInitScript(() => { window.__wigwagRoomPollMs = 300; });
    await h.gotoTracker(page);
    await connectToRoom(page);
    await expect.poll(() => state.sentSnapshotManifests.length, { timeout: 15000 }).toBeGreaterThan(0);
    await h.closeProjectPanel(page);
    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('[data-testid=remote-chip]')).toHaveAttribute('data-kind', 'room');
    const projectId = await page.evaluate(() => JSON.parse(localStorage.getItem('git_native_tracker_milestones_v1') || '{}').activeMilestoneId);
    // Ann renames issue i2 (a plain title; i1's is linked to GitHub) from
    // another device.
    state.pendingEntries.push({ type: 'work.wigwag.entry', content: { v: 1, scope: 'issue', issueId: 'i2', field: 'title', projectId, entry: { id: 'ann-1', value: 'Renamed by Ann', sortKey: Date.now(), actor: '@ann:example.org' } } });
    await expect(page.locator('[data-testid=row]', { hasText: 'Renamed by Ann' })).toHaveCount(1, { timeout: 15000 });
  });

  test('adding a room from identity settings brings in all its projects, and each opens in this window', async ({ page, baseURL }) => {
    const ev = (projectId, issueId, value, sortKey) => ({ type: 'work.wigwag.entry', content: { v: 1, scope: 'issue', issueId, field: 'title', projectId, entry: { id: projectId + issueId, value, sortKey, actor: '@ann:example.org' } } });
    h.mockMatrixClientApi(page, { homeserverUrl: hsFor(baseURL), roomId: ROOM_ID, roomName: 'Desktop Room', initialEntries: [ev('room-proj-one', 'x1', 'First project issue', 1), ev('room-proj-two', 'y1', 'Second project issue', 2)] });
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'identity');
    await page.locator('[data-testid=settings-matrix-add-room]').click();
    await page.locator('[data-testid=room-connect-room]').first().click();
    await expect(page.locator('[data-testid=room-connect-btn]')).toHaveText('Add room');
    await page.locator('[data-testid=room-connect-btn]').click();
    await expect(page.locator('[data-testid=room-connect-modal]')).toHaveCount(0);
    // One of the room's projects opens here, with its issues.
    await expect(page.locator('[data-testid=remote-chip]')).toHaveAttribute('data-kind', 'room', { timeout: 15000 });
    await expect(page.locator('[data-testid=row]')).toHaveCount(1);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('git_native_tracker_milestones_v1') || '{}'));
    const roomIds = (stored.milestones || stored.projects || []).filter(m => m.room && m.room.roomId).map(m => m.id).sort();
    expect(roomIds).toEqual(['room-proj-one', 'room-proj-two']);
  });

  test('a room this account can\u2019t read says so in the connect dialog, and nothing changes', async ({ page, baseURL }) => {
    h.mockMatrixClientApi(page, { homeserverUrl: hsFor(baseURL), roomId: ROOM_ID, accessDenied: true });
    await h.gotoTracker(page);
    await h.openProjectPanel(page);
    await h.selectProjectPanelSection(page, 'where');
    await page.locator('[data-testid=where-connect-room-btn]').click();
    await page.locator('[data-testid=room-connect-room]').first().click();
    await page.locator('[data-testid=room-connect-btn]').click();
    await expect(page.locator('[data-testid=room-connect-error]')).toContainText('Couldn\u2019t open the room', { timeout: 15000 });
    await expect(page.locator('[data-testid=room-connect-modal]')).toHaveCount(1);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('git_native_tracker_milestones_v1') || '{}'));
    expect((stored.milestones || []).some(m => m.room)).toBe(false);
  });

  test('a room edit waiting to be written shows the countdown and Undo on the chip, and Undo takes it back', async ({ page, baseURL }) => {
    const state = h.mockMatrixClientApi(page, { homeserverUrl: hsFor(baseURL), roomId: ROOM_ID, roomName: 'Desktop Room', initialEntries: [] });
    await h.gotoTracker(page);
    // A write delay long enough to click Undo in (read when the room's
    // sync starts, on connecting).
    await page.evaluate(() => { window.__wigwagPushDebounceMs = 4000; });
    await connectToRoom(page);
    await expect.poll(() => state.sentSnapshotManifests.length, { timeout: 15000 }).toBeGreaterThan(0);
    await h.closeProjectPanel(page);
    await page.waitForTimeout(6000); // anything left over from connecting goes out first
    const before = state.sentEntries.length;
    await h.clickFieldToEdit(page, 1, 'rag');
    await page.locator('div[style*="z-index: 75"]').getByText('Off track').click();
    const chip = page.locator('[data-testid=remote-chip]');
    await expect(chip).toHaveAttribute('data-state', 'pending');
    await page.locator('[data-testid=remote-chip-undo]').click();
    await expect(chip).toHaveAttribute('data-state', 'ok');
    await page.waitForTimeout(5000);
    expect(state.sentEntries.length).toBe(before); // nothing written
  });
});
