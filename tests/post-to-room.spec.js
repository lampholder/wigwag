// Tracker 3bd788a4 (design_handoff_post_to_room, scoped down by Tom to
// just this): in Room Mode, the selection bar's "Post to room as a table"
// button sends the selection to the room as one m.room.message -- the same
// CommonMark HTML table "Copy" produces, with the Markdown table as the
// plain-text body. Sending a room message is a widget capability, asked for
// on the first click (MSC2974), not at load.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

const CAP = 'org.matrix.msc2762.send.event:m.room.message#m.text';

// Format v2 issue-scope entry: the field is named on the event, not the entry.
function entryEvent(issueId, field, entry) {
  return { type: 'work.wigwag.entry', content: { v: 1, scope: 'issue', issueId, field, entry } };
}
function seedTwoIssues() {
  return [
    entryEvent('issue-a', 'title', { id: 'a1', value: 'Alpha <one>', sortKey: 1, actor: 'test', sig: null, pubKey: null }),
    entryEvent('issue-b', 'title', { id: 'b1', value: 'Beta | two', sortKey: 2, actor: 'test', sig: null, pubKey: null })
  ];
}
async function openWidget(page, opts = {}) {
  await h.gotoFakeWidgetHost(page, { roomId: '!widgetroom:example.org', roomName: 'Widget Room', initialEntries: seedTwoIssues(), ...opts });
  const frame = page.frameLocator('#widget');
  await expect(frame.locator('[data-testid=row]')).toHaveCount(2);
  await frame.locator('[data-testid=row]').nth(0).locator('[data-testid=row-select-checkbox]').click();
  await frame.locator('[data-testid=row]').nth(1).locator('[data-testid=row-select-checkbox]').click({ modifiers: ['ControlOrMeta'] });
  return frame;
}
const roomMessages = page => page.evaluate(() => window.__state.roomMessages || []);
const capabilityRequests = page => page.evaluate(() => window.__state.capabilityRequests || []);

test.describe('Post selected rows to the room', () => {
  test('asks for permission on the first click, then posts the CommonMark HTML table with the Markdown table as its body', async ({ page }) => {
    const frame = await openWidget(page);
    expect(await capabilityRequests(page)).toEqual([]); // not asked at load
    const btn = frame.locator('[data-testid=bulk-post-to-room-btn]');
    await expect(btn).toHaveAttribute('title', 'Post to room as a table');
    await btn.click();
    await expect.poll(() => roomMessages(page).then(m => m.length)).toBe(1);
    expect(await capabilityRequests(page)).toEqual([[CAP]]);
    const [msg] = await roomMessages(page);
    expect(msg.msgtype).toBe('m.text');
    expect(msg.format).toBe('org.matrix.custom.html');
    expect(msg.formatted_body).toMatch(/^<table>/);
    expect(msg.formatted_body).toContain('Alpha &lt;one&gt;');
    expect(msg.body).toMatch(/^\| /);
    expect(msg.body).toContain('Beta \\| two');
    await expect(btn).toHaveAttribute('data-posted', 'true'); // the same brief tick Copy uses

    // It's the very same text "Copy" produces.
    await frame.locator('[data-testid=bulk-copy-btn]').click();
    await frame.locator('[data-testid=bulk-copy-html]').click();
    const copied = await page.frameLocator('#widget').locator('body').evaluate(() => navigator.clipboard.readText().catch(() => null));
    if (copied !== null) expect(copied).toBe(msg.formatted_body);

    // A second post doesn't ask again.
    await expect(btn).toHaveAttribute('data-posted', 'false', { timeout: 3000 });
    await btn.click();
    await expect.poll(() => roomMessages(page).then(m => m.length)).toBe(2);
    expect(await capabilityRequests(page)).toHaveLength(1);
  });

  test('refused permission: nothing is posted, the button dims and says how to allow it', async ({ page }) => {
    const frame = await openWidget(page, { denyRoomMessage: true });
    const btn = frame.locator('[data-testid=bulk-post-to-room-btn]');
    await btn.click();
    await expect(btn).toHaveAttribute('title', 'Wigwag can’t post in this room. Allow it in the room’s widget settings.');
    await expect(btn).toHaveCSS('opacity', '0.4');
    expect(await roomMessages(page)).toEqual([]);
    // Re-checked on the next click rather than remembered as refused forever.
    await btn.click();
    await expect.poll(() => capabilityRequests(page).then(r => r.length)).toBe(2);
  });

  test('a failed send says so on the button, and clicking again retries', async ({ page }) => {
    const frame = await openWidget(page, { failRoomMessage: true });
    const btn = frame.locator('[data-testid=bulk-post-to-room-btn]');
    await btn.click();
    await expect(btn).toHaveAttribute('title', 'Couldn’t post to the room. Click to try again.');
    expect(await roomMessages(page)).toEqual([]);
    // Permission was granted on the first click, so a retry goes straight to sending.
    await expect.poll(() => page.evaluate(() => window.__state.roomMessageAttempts || 0)).toBe(1);
    await btn.click();
    await expect.poll(() => page.evaluate(() => window.__state.roomMessageAttempts || 0)).toBe(2);
    expect(await capabilityRequests(page)).toHaveLength(1);
  });

  test('desktop, in a room through the Matrix client: it posts with no permission step', async ({ page, baseURL }) => {
    const HOMESERVER = h.sameOriginHomeserver(baseURL);
    const ROOM_ID = '!room123:example.org';
    await h.stubDesktopRuntime(page);
    await h.stubRustMatrixClient(page, { homeserver: HOMESERVER, roomId: ROOM_ID, roomName: 'Direct Room' });
    h.mockMatrixClientApi(page, { homeserverUrl: HOMESERVER, roomId: ROOM_ID, roomName: 'Direct Room', initialEntries: seedTwoIssues() });
    const posted = [];
    await page.route(HOMESERVER + '/_matrix/client/v3/rooms/' + encodeURIComponent(ROOM_ID) + '/send/m.room.message/*', async route => {
      posted.push(JSON.parse(route.request().postData()));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ event_id: '$posted' }) });
    });
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'identity');
    await page.locator('[data-testid=settings-matrix-add-room]').click();
    await page.locator('[data-testid=room-connect-room]').first().click();
    await page.locator('[data-testid=room-connect-btn]').click();
    await expect(page.locator('[data-testid=row]')).toHaveCount(2, { timeout: 15000 });
    await page.locator('[data-testid=row]').nth(0).locator('[data-testid=row-select-checkbox]').click();
    await page.locator('[data-testid=bulk-post-to-room-btn]').click();
    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0].format).toBe('org.matrix.custom.html');
    expect(posted[0].formatted_body).toContain('Alpha &lt;one&gt;');
  });

  test('outside a room there is no post button', async ({ page }) => {
    await h.gotoTracker(page);
    await page.locator('[data-testid=row]').nth(0).locator('[data-testid=row-select-checkbox]').click();
    await expect(page.locator('[data-testid=bulk-copy-btn]')).toBeVisible();
    await expect(page.locator('[data-testid=bulk-post-to-room-btn]')).toHaveCount(0);
  });
});
