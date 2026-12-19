// Signing keys are non-extractable WebCrypto keys kept in IndexedDB, on
// every runtime (see newDeviceSigningKey in src/wigwag-app.js). Script on
// the page can ask the key to sign, but the private key material is never
// readable -- not in localStorage, not in IndexedDB, not via exportKey.
// Entry signatures verifying end to end is covered by data-structures.spec.js.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

const IDENTITIES = 'git_native_tracker_identities_v1';

async function signingKeyRecord(page, identityId) {
  return page.evaluate((identityId) => new Promise((resolve, reject) => {
    const req = indexedDB.open('wigwag-docstore');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('signingKeys')) { resolve(null); return; }
      const get = db.transaction('signingKeys', 'readonly').objectStore('signingKeys').get(identityId);
      get.onsuccess = async () => {
        const rec = get.result;
        if (!rec) { resolve(null); return; }
        let exportable = true;
        try { await crypto.subtle.exportKey('jwk', rec.privateKey); } catch (e) { exportable = false; }
        resolve({ extractable: rec.privateKey.extractable, exportable, type: rec.privateKey.type, publicKeyJwk: rec.publicKeyJwk });
      };
      get.onerror = () => reject(get.error);
    };
  }), identityId);
}

async function storedText(page) {
  return page.evaluate(() => Object.keys(localStorage).map(k => k + '=' + localStorage.getItem(k)).join('\n'));
}

test.describe('Signing keys: non-extractable, never stored readable', () => {
  test('the active identity\'s private key lives only in IndexedDB, as a non-extractable key matching its public key', async ({ page }) => {
    await h.gotoTracker(page);
    // Any write makes sure the key exists.
    await h.clickFieldToEdit(page, 1, 'mitigation');
    await h.typeAndCommit(page, 'signed note');
    let ids, rec;
    await expect(async () => {
      ids = JSON.parse(await page.evaluate(k => localStorage.getItem(k), IDENTITIES));
      rec = await signingKeyRecord(page, ids.activeIdentityId);
      expect(rec).toBeTruthy();
    }).toPass();
    expect(rec.type).toBe('private');
    expect(rec.extractable).toBe(false);
    expect(rec.exportable).toBe(false);
    const active = ids.identities.find(i => i.id === ids.activeIdentityId);
    expect(active.signingPrivateKeyJwk).toBeUndefined();
    expect(rec.publicKeyJwk.x).toBe(active.signingPublicKeyJwk.x);
    // No private EC key component ("d") anywhere in localStorage.
    expect(await storedText(page)).not.toMatch(/"d":"/);
  });

  test('a private key an older build stored on the identity is dropped on load, and the identity gets a fresh device key', async ({ page }) => {
    await h.gotoTracker(page);
    const old = await page.evaluate(async () => {
      const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      return { pub: await crypto.subtle.exportKey('jwk', kp.publicKey), priv: await crypto.subtle.exportKey('jwk', kp.privateKey) };
    });
    await page.evaluate(({ k, old }) => {
      const ids = JSON.parse(localStorage.getItem(k));
      ids.identities = ids.identities.map(i => i.id === ids.activeIdentityId ? { ...i, signingPublicKeyJwk: old.pub, signingPrivateKeyJwk: old.priv } : i);
      localStorage.setItem(k, JSON.stringify(ids));
    }, { k: IDENTITIES, old });
    await page.reload({ waitUntil: 'networkidle' });
    await h.waitForBootSplashGone(page);
    await h.clickFieldToEdit(page, 1, 'mitigation');
    await h.typeAndCommit(page, 'after the old key was dropped');

    await expect(async () => {
      const ids = JSON.parse(await page.evaluate(k => localStorage.getItem(k), IDENTITIES));
      const active = ids.identities.find(i => i.id === ids.activeIdentityId);
      expect(active.signingPrivateKeyJwk).toBeUndefined();
      expect(active.signingPublicKeyJwk.x).not.toBe(old.pub.x); // replaced, since this device never had the private half in IndexedDB
      const rec = await signingKeyRecord(page, ids.activeIdentityId);
      expect(rec && rec.extractable).toBe(false);
      expect(rec.publicKeyJwk.x).toBe(active.signingPublicKeyJwk.x);
    }).toPass();
    expect(await storedText(page)).not.toContain(old.priv.d);
  });
});
