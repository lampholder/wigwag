// Signature states (tracker c529c8b8, design_handoff_signature_states.zip,
// cut down): every history entry and comment is checked against the key
// it points at, and only two states are marked -- "Changed after signing"
// (amber, the content was edited after it was signed) and "unsigned"
// (grey, no signature, or one that can't be checked against its key).
// A valid entry carries no mark. Values are never affected.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

// Waits until the newest entry of row 1's mitigation history matching
// `value` has been signed (signing finishes after the edit commits).
async function signedEntry(page, issueIndex, colId, value) {
  let found;
  await expect(async () => {
    const doc = await h.readActiveMilestoneDoc(page);
    found = h.issueFieldHistory(doc.issues[issueIndex], colId).find(e => e.value === value || e.text === value);
    expect(found && found.sig && found.sig.full).toBeTruthy();
  }).toPass();
  return found;
}

async function editStored(page, mutate) {
  const doc = await h.readActiveMilestoneDoc(page);
  mutate(doc);
  await h.writeActiveMilestoneDoc(page, doc);
  await page.reload({ waitUntil: 'networkidle' });
  await h.waitForBootSplashGone(page);
}

test.describe('Signature states', () => {
  test('HISTORY marks a changed entry amber, a wrong-key entry as unsigned, and a valid entry not at all', async ({ page }) => {
    await h.gotoTracker(page);
    for (const v of ['alpha', 'beta', 'delta']) {
      await h.clickFieldToEdit(page, 1, 'mitigation');
      await h.typeAndCommit(page, v);
    }
    await signedEntry(page, 0, 'mitigation', 'delta');
    const otherKey = await page.evaluate(async () => {
      const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      return crypto.subtle.exportKey('jwk', kp.publicKey);
    });
    await editStored(page, doc => {
      for (const e of h.issueFieldHistory(doc.issues[0], 'mitigation')) {
        if (e.value === 'alpha') e.value = 'gamma';           // content edited after signing
        if (e.value === 'beta') e.pubKey = otherKey;          // a broken key reference
      }
    });

    const slideover = await h.openSlideover(page, 1);
    await slideover.locator('[data-testid=activity-tab-history]').click();
    const entry = text => slideover.locator('[data-testid=activity-entry]').filter({ hasText: text });
    await expect(entry('gamma').locator('[data-testid=activity-sig-changed]')).toHaveText('!Changed after signing');
    await expect(entry('gamma').locator('[data-testid=activity-sig-changed]')).toHaveAttribute('title', /no longer matches its signature/);
    await expect(entry('beta').locator('[data-testid=activity-sig-unsigned]')).toHaveText('unsigned');
    await expect(entry('beta').locator('[data-testid=activity-sig-changed]')).toHaveCount(0);
    await expect(entry('delta').locator('[data-testid=activity-sig-changed], [data-testid=activity-sig-unsigned]')).toHaveCount(0);
    await expect(slideover.locator('[data-testid=activity-sig-changed]')).toHaveCount(1);
    // The value itself is untouched: the cell shows the latest entry as usual.
    await expect(h.fieldCell(page, 1, 'mitigation')).toContainText('delta');
  });

  test('a comment edited after signing is marked in the Comments tab', async ({ page }) => {
    await h.gotoTracker(page);
    let slideover = await h.openSlideover(page, 2);
    await slideover.locator('[data-testid=new-comment-input]').fill('original words');
    await page.keyboard.press('Control+Enter');
    await signedEntry(page, 1, 'comments', 'original words');
    await editStored(page, doc => {
      for (const e of h.issueFieldHistory(doc.issues[1], 'comments')) if (e.text === 'original words') e.text = 'different words';
    });
    // The slide-over stays open across the reload.
    slideover = page.locator('[data-testid=slideover]');
    await slideover.waitFor();
    const entry = slideover.locator('[data-testid=activity-entry]').filter({ hasText: 'different words' });
    await expect(entry.locator('[data-testid=activity-sig-changed]')).toBeVisible();
  });

  test('Merge review notes entries the merge brings in that were changed after signing, collapsed by default', async ({ page }) => {
    await h.gotoTracker(page);
    const baseDoc = await h.readActiveMilestoneDoc(page);
    const pid = await h.activeMilestoneId(page);
    const incoming = await page.evaluate(async ({ baseDoc, pid }) => {
      const C = window.WigwagCore;
      const cloned = JSON.parse(JSON.stringify(baseDoc));
      const kp = await crypto.subtle.generateKey(C.SIGN_ALG, true, ['sign', 'verify']);
      const pub = await crypto.subtle.exportKey('jwk', kp.publicKey);
      const priv = await crypto.subtle.exportKey('jwk', kp.privateKey);
      const iss = cloned.issues[0];
      const sign = async (e) => ({ ...e, sig: { alg: 'ES256', full: await C.signEntryPayload(kp.privateKey, C.signableEntryPayload(iss.id, e)), redacted: await C.signEntryPayload(kp.privateKey, C.redactedEntryPayload(iss.id, e)) }, pubKey: pub });
      const hist = iss.fields.mitigation ? iss.fields.mitigation.history : (iss.fields.mitigation = { history: [] }).history;
      const ok = await sign({ id: 'bob-ok', actor: 'bob@example.com', value: 'fine', sortKey: Date.now() });
      const bad = await sign({ id: 'bob-bad', actor: 'bob@example.com', value: 'as signed', sortKey: Date.now() + 1 });
      hist.push(ok, { ...bad, value: 'edited later' });
      const recordsBody = C.buildSourceText('full', { projectId: pid, fieldDefs: cloned.fieldDefs, projectHistory: cloned.projectHistory, projectNotes: '', projectComments: [], issues: cloned.issues });
      const envelope = await C.buildExportEnvelope({ exportedBy: 'bob@example.com', exportedAt: new Date().toISOString(), project: 'Test', tracker: 'Issues', recordsBody, publicKeyJwk: pub, privateKeyJwk: priv });
      return JSON.stringify(envelope) + '\n' + recordsBody;
    }, { baseDoc, pid });

    await page.locator('[data-testid=btn-import-merge]').click();
    await page.locator('[data-testid=paste-merge-textarea]').fill(incoming);
    await page.locator('[data-testid=btn-submit-paste-merge]').click();
    const note = page.locator('[data-testid=merge-signature-note]');
    await expect(note.locator('[data-testid=merge-signature-note-title]')).toHaveText('1 entry was changed after signing.');
    await expect(note.locator('[data-testid=merge-signature-note-row]')).toHaveCount(0);
    await note.locator('[data-testid=merge-signature-note-toggle]').click();
    await expect(note.locator('[data-testid=merge-signature-note-row]')).toHaveCount(1);
    await expect(note.locator('[data-testid=merge-signature-note-row]')).toContainText('bob@example.com');
    await expect(note.locator('[data-testid=merge-signature-note-row]')).toContainText('edited later');
  });

  test('Merge review shows no signature note when nothing incoming was changed', async ({ page }) => {
    await h.gotoTracker(page);
    const baseDoc = await h.readActiveMilestoneDoc(page);
    const pid = await h.activeMilestoneId(page);
    const incoming = await page.evaluate(async ({ baseDoc, pid }) => {
      const C = window.WigwagCore;
      const cloned = JSON.parse(JSON.stringify(baseDoc));
      cloned.issues[0].fields.title.history.push({ id: 'plain', actor: 'bob@example.com', value: 'Renamed by Bob', sortKey: Date.now(), sig: null, pubKey: null });
      return C.buildSourceText('full', { projectId: pid, fieldDefs: cloned.fieldDefs, projectHistory: cloned.projectHistory, projectNotes: '', projectComments: [], issues: cloned.issues });
    }, { baseDoc, pid });
    await page.locator('[data-testid=btn-import-merge]').click();
    await page.locator('[data-testid=paste-merge-textarea]').fill(incoming);
    await page.locator('[data-testid=btn-submit-paste-merge]').click();
    await expect(page.locator('[data-testid=merge-issue]').first()).toBeVisible();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid=merge-signature-note]')).toHaveCount(0);
  });
});
