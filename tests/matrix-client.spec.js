// Desktop Matrix client: sign-in, verification, keys and the identity
// settings section (tracker 97107a86; fe12afec, a169b5b3, 4c273844,
// 16f2f221, 3df2d29b; frames 22a-22k). The Rust side (matrix-rust-sdk)
// is stubbed: these tests drive the page's half of the protocol, the
// commands it calls and the matrix://event events it reacts to.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

// Wraps the desktop stub's invoke with a fake Matrix backend. `opts`
// picks what the fake server supports.
async function stubMatrix(page, opts = {}) {
  await page.addInitScript(opts => {
    window.__matrix = { calls: [], signedIn: false, verified: false };
    const emit = payload => ((window.__mcpEventListeners || {})['matrix://event'] || []).forEach(cb => cb({ payload }));
    window.__matrixEmit = emit;
    const install = () => {
      const core = window.__TAURI__ && window.__TAURI__.core;
      if (!core || core.__matrixWrapped) return false;
      const base = core.invoke;
      core.invoke = (cmd, args) => {
        if (!cmd.startsWith('matrix_') && cmd !== 'open_room_window') return base(cmd, args);
        window.__matrix.calls.push({ cmd, args });
        const m = window.__matrix;
        const status = () => m.signedIn
          ? { signedIn: true, userId: '@tom:example.org', deviceId: 'WIGDEV', deviceName: 'Wigwag on rogue', verified: m.verified, recovery: m.verified ? 'enabled' : 'incomplete', backupEnabled: m.verified, backupExists: true }
          : { signedIn: false };
        switch (cmd) {
          case 'matrix_status': return Promise.resolve(status());
          case 'matrix_discover': return Promise.resolve({ server: args.server, homeserver: 'https://matrix.' + args.server + '/', browser: !opts.passwordOnly, oauth: !opts.passwordOnly, password: true, deviceName: 'Wigwag on rogue' });
          case 'matrix_sign_in_password':
            if (args.password !== 'right') return Promise.reject('Invalid username or password');
            m.signedIn = true; return Promise.resolve(status());
          case 'matrix_sign_in_browser':
            emit({ identityId: args.identityId, type: 'sign-in', state: 'waiting-for-browser' });
            return new Promise(resolve => { m.finishBrowser = () => { m.signedIn = true; resolve(status()); }; });
          case 'matrix_verify_start':
            setTimeout(() => emit({ identityId: args.identityId, type: 'verification', state: 'emoji', otherDevice: 'Element on phone',
              emoji: [['🐶', 'Dog'], ['🔑', 'Key'], ['🌵', 'Cactus'], ['🎸', 'Guitar'], ['⚓', 'Anchor'], ['🍄', 'Mushroom'], ['🚀', 'Rocket']].map(([symbol, name]) => ({ symbol, name })) }), 50);
            return Promise.resolve(null);
          case 'matrix_verify_confirm':
            if (args.matches) { m.verified = true; setTimeout(() => emit({ identityId: args.identityId, type: 'verification', state: 'done' }), 50); }
            return Promise.resolve(null);
          case 'matrix_verify_cancel': return Promise.resolve(null);
          case 'matrix_recover':
            if (args.key.replace(/\s/g, '') !== 'EsTcABCD') return Promise.reject('That key didn’t work: bad key');
            m.verified = true; return Promise.resolve(status());
          case 'matrix_restore_keys':
            setTimeout(() => emit({ identityId: args.identityId, type: 'keys', state: 'restoring', done: 1, total: 3 }), 30);
            m.finishKeys = () => emit({ identityId: args.identityId, type: 'keys', state: 'done', done: 3, total: 3, failed: 0 });
            return Promise.resolve(null);
          case 'matrix_sign_out': m.signedIn = false; m.verified = false; return Promise.resolve(null);
          case 'matrix_sign_in_cancel': return Promise.resolve(null);
          case 'matrix_rooms': return Promise.resolve([
            { roomId: '!rollout:example.org', name: 'Megacorp rollout', alias: '#megacorp-rollout:example.org', encrypted: true, memberCount: 14 },
            { roomId: '!general:example.org', name: 'General', alias: '#general:example.org', encrypted: false, memberCount: 300 }
          ]);
          case 'matrix_room_info': return Promise.resolve(args.roomId === '!general:example.org'
            ? { roomId: args.roomId, name: 'General', alias: '#general:example.org', encrypted: false, members: ['@a:example.org'], servers: ['example.org'] }
            : { roomId: args.roomId, name: 'Megacorp rollout', alias: '#megacorp-rollout:example.org', encrypted: true, members: ['@tom:example.org', '@ann:megacorp.com', '@bob:matrix.org'], servers: ['example.org', 'matrix.org', 'megacorp.com'] });
          case 'open_room_window': m.opened = (m.opened || []).concat([args]); return Promise.resolve(null);
          default: return Promise.reject('unexpected ' + cmd);
        }
      };
      core.__matrixWrapped = true;
      return true;
    };
    if (!install()) {
      const timer = setInterval(() => { if (install()) clearInterval(timer); }, 0);
    }
  }, opts);
}

async function openSignInFromSettings(page) {
  await h.openSettingsSection(page, 'identity');
  await page.locator('[data-testid=settings-matrix-sign-in]').click();
  await expect(page.locator('[data-testid=matrix-dialog]')).toBeVisible();
}

test.describe('Matrix client (desktop)', () => {
  test.beforeEach(async ({ page }) => { await h.stubDesktopRuntime(page); await stubMatrix(page); });

  test('the browser build has no Matrix section', async ({ browser }) => {
    const page = await browser.newPage();
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'identity');
    await expect(page.locator('[data-testid=settings-matrix]')).toHaveCount(0);
    await page.close();
  });

  test('browser sign-in, then emoji verification, then keys, then ready', async ({ page }) => {
    await h.gotoTracker(page);
    await openSignInFromSettings(page);
    await expect(page.locator('[data-testid=matrix-for-identity]')).toContainText('For your Personal identity');
    // Homeserver from the identity's email domain (tom@example.com).
    await expect(page.locator('[data-testid=matrix-server-input]')).toHaveValue('example.com');
    await expect(page.locator('[data-testid=matrix-browser-label]')).toHaveText('Through example.com’s account page, in your browser');
    await page.locator('[data-testid=matrix-continue-browser-btn]').click();
    await expect(page.locator('[data-testid=matrix-browser-waiting]')).toBeVisible();
    await page.evaluate(() => window.__matrix.finishBrowser());

    await expect(page.locator('[data-testid=matrix-dialog]')).toHaveAttribute('data-step', 'verify');
    await expect(page.locator('[data-testid=matrix-dialog]')).toContainText('Signed in as @tom:example.org');
    await page.locator('[data-testid=matrix-use-device]').click();
    await expect(page.locator('[data-testid=matrix-emoji-item]')).toHaveCount(7);
    await expect(page.locator('[data-testid=matrix-emoji-item]').first()).toContainText('Dog');
    await page.locator('[data-testid=matrix-emoji-match-btn]').click();

    await expect(page.locator('[data-testid=matrix-dialog]')).toHaveAttribute('data-step', 'keys');
    await expect(page.locator('[data-testid=matrix-keys-label]')).toHaveText('1 of 3 encrypted rooms');
    await page.evaluate(() => window.__matrix.finishKeys());
    await expect(page.locator('[data-testid=matrix-ready]')).toContainText('has the keys for 3 of your 3 encrypted rooms');
    await page.locator('[data-testid=matrix-done-btn]').click();
    await expect(page.locator('[data-testid=matrix-dialog]')).toHaveCount(0);

    await h.openSettingsSection(page, 'identity');
    await expect(page.locator('[data-testid=settings-matrix-account]')).toHaveText('@tom:example.org');
    await expect(page.locator('[data-testid=settings-matrix-session]')).toHaveText('Wigwag on rogue');
    await expect(page.locator('[data-testid=settings-matrix-status]')).toContainText('Verified');
    await expect(page.locator('[data-testid=settings-matrix-backup]')).toHaveText('On, up to date');
  });

  test('emoji that don’t match leave the device unverified', async ({ page }) => {
    await h.gotoTracker(page);
    await openSignInFromSettings(page);
    await page.locator('[data-testid=matrix-continue-browser-btn]').click();
    await page.evaluate(() => window.__matrix.finishBrowser());
    await page.locator('[data-testid=matrix-use-device]').click();
    await page.locator('[data-testid=matrix-emoji-mismatch-btn]').click();
    await expect(page.locator('[data-testid=matrix-dialog]')).toHaveAttribute('data-step', 'verify');
    await expect(page.locator('[data-testid=matrix-error]')).toContainText('didn’t match');
    const confirm = await page.evaluate(() => window.__matrix.calls.filter(c => c.cmd === 'matrix_verify_confirm').map(c => c.args.matches));
    expect(confirm).toEqual([false]);
  });

  test('password sign-in where the server has no browser sign-in, and a recovery key', async ({ page }) => {
    await h.gotoTracker(page);
    // This server has no browser sign-in: discovery says password only.
    await page.evaluate(() => {
      const core = window.__TAURI__.core; const inner = core.invoke;
      core.invoke = (cmd, args) => cmd === 'matrix_discover'
        ? Promise.resolve({ server: args.server, homeserver: 'https://' + args.server + '/', browser: false, oauth: false, password: true, deviceName: 'Wigwag on rogue' })
        : inner(cmd, args);
    });
    await openSignInFromSettings(page);
    await expect(page.locator('[data-testid=matrix-server-hint]')).toHaveText('This server doesn’t support browser sign-in, so Wigwag asks for your password directly.');
    await page.locator('[data-testid=matrix-username-input]').fill('@tom:example.org');
    await page.locator('[data-testid=matrix-password-input]').fill('wrong');
    await page.locator('[data-testid=matrix-sign-in-btn]').click();
    await expect(page.locator('[data-testid=matrix-error]')).toHaveText('Invalid username or password');
    await page.locator('[data-testid=matrix-password-input]').fill('right');
    await page.locator('[data-testid=matrix-sign-in-btn]').click();
    await expect(page.locator('[data-testid=matrix-dialog]')).toHaveAttribute('data-step', 'verify');
    // The password is never kept in the page once it's been used.
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('right');

    await page.locator('[data-testid=matrix-use-recovery]').click();
    await page.locator('[data-testid=matrix-recovery-input]').fill('EsTc\nABCD');
    await page.locator('[data-testid=matrix-recovery-submit-btn]').click();
    await expect(page.locator('[data-testid=matrix-dialog]')).toHaveAttribute('data-step', 'keys');
  });

  test('can’t verify explains, offers no reset, and can sign out', async ({ page }) => {
    await h.gotoTracker(page);
    await openSignInFromSettings(page);
    await page.locator('[data-testid=matrix-continue-browser-btn]').click();
    await page.evaluate(() => window.__matrix.finishBrowser());
    await page.locator('[data-testid=matrix-cant-verify]').click();
    await expect(page.locator('[data-testid=matrix-dialog-title]')).toHaveText('Can’t verify right now');
    await expect(page.locator('[data-testid=matrix-reset-note]')).toContainText('do that in Element');
    await expect(page.locator('[data-testid=matrix-dialog]')).not.toContainText('Reset encryption');
    await page.locator('[data-testid=matrix-sign-out-btn]').click();
    await expect(page.locator('[data-testid=matrix-dialog]')).toHaveCount(0);
    expect(await page.evaluate(() => window.__matrix.calls.some(c => c.cmd === 'matrix_sign_out'))).toBe(true);
  });

  test('settings: an unverified session offers Verify..., and Sign out asks first', async ({ page }) => {
    await page.addInitScript(() => { const t = setInterval(() => { if (window.__matrix) { window.__matrix.signedIn = true; clearInterval(t); } }, 0); });
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'identity');
    await expect(page.locator('[data-testid=settings-matrix-status]')).toContainText('Not verified');
    await page.locator('[data-testid=settings-matrix-sign-out]').click();
    await expect(page.locator('[data-testid=settings-matrix-sign-out-confirm]')).toContainText('Your other devices stay signed in');
    await page.locator('[data-testid=settings-matrix-sign-out-confirm-btn]').click();
    await expect(page.locator('[data-testid=settings-matrix-sign-in]')).toBeVisible();
  });

  test.describe('connecting a project to a room (21l, 21m)', () => {
    test('not signed in: Connect starts Matrix sign-in', async ({ page }) => {
      await h.gotoTracker(page);
      await h.openProjectPanel(page);
      await h.selectProjectPanelSection(page, 'where');
      await page.locator('[data-testid=where-connect-room-btn]').click();
      await expect(page.locator('[data-testid=matrix-dialog]')).toHaveAttribute('data-step', 'signin');
    });

    test('an unencrypted room is refused; an encrypted one connects and the project moves there', async ({ page }) => {
      await page.addInitScript(() => { const t = setInterval(() => { if (window.__matrix) { window.__matrix.signedIn = true; window.__matrix.verified = true; clearInterval(t); } }, 0); });
      await h.gotoTracker(page);
      await h.openProjectPanel(page);
      await h.selectProjectPanelSection(page, 'where');
      await page.locator('[data-testid=where-connect-room-btn]').click();
      await expect(page.locator('[data-testid=room-connect-identity]')).toContainText('Writes as @tom:example.org');
      await expect(page.locator('[data-testid=room-connect-room]')).toHaveCount(2);

      await page.locator('[data-testid=room-connect-room][data-room-id="!general:example.org"]').click();
      await expect(page.locator('[data-testid=room-connect-refused]')).toContainText('#general:example.org');
      await expect(page.locator('[data-testid=room-connect-refused]')).toContainText('won’t connect projects to unencrypted rooms');
      await page.locator('[data-testid=room-connect-choose-another-btn]').click();

      await page.locator('[data-testid=room-connect-query]').fill('rollout');
      await expect(page.locator('[data-testid=room-connect-room]')).toHaveCount(1);
      await page.locator('[data-testid=room-connect-room]').click();
      await expect(page.locator('[data-testid=room-connect-visible-to]')).toHaveText('3 members on 3 servers: example.org, matrix.org, megacorp.com');
      await page.locator('[data-testid=room-connect-btn]').click();
      await expect(page.locator('[data-testid=room-connect-modal]')).toHaveCount(0);

      const opened = await page.evaluate(() => window.__matrix.opened);
      expect(opened).toHaveLength(1);
      expect(opened[0].roomId).toBe('!rollout:example.org');
      expect(opened[0].projectFile).toContain('"type":"fields"');

      await h.closeProjectPanel(page);
      await expect(page.locator('[data-testid=moved-room-panel]')).toContainText('This project now lives in #megacorp-rollout:example.org');
      await expect(page.locator('[data-testid=remote-chip]')).toHaveAttribute('data-kind', 'room');
      await expect(page.locator('[data-testid=remote-chip-label]')).toContainText('#megacorp-rollout');
      await expect(page.locator('[data-testid=remote-chip] svg[data-mark=matrix]')).toHaveCount(1);
      // Survives a reload: the pointer is part of the project.
      await page.reload({ waitUntil: 'networkidle' });
      await expect(page.locator('[data-testid=moved-room-panel]')).toBeVisible();
      await page.locator('[data-testid=moved-room-open-btn]').click();
      // (The reload reset this fake's call log.) Reopening sends no project.
      await expect.poll(() => page.evaluate(() => (window.__matrix.opened || []).length)).toBe(1);
      expect(await page.evaluate(() => window.__matrix.opened[0].projectFile)).toBe(null);
      await page.locator('[data-testid=moved-room-keep-local-btn]').click();
      await expect(page.locator('[data-testid=moved-room-panel]')).toHaveCount(0);
      await expect(page.locator('[data-testid=remote-chip]')).toHaveAttribute('data-kind', 'local');
    });
  });
});
