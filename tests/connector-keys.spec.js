// Tracker e53f2db4: a connector's rule key (source.<key>) is a user-set
// property of the connector itself. No fixed source.github/jira/salesforce
// slot filled for every link of a kind, no auto-numbered salesforce2 for
// the first connector. Salesforce also fetches the Full page layout (not
// just the Compact summary card), so Stage comes through, and every record
// field is readable directly (source.salesforce?.StageName).
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

const SF_ID = '006Nz00000jD3mCIAS';
const SF_URL = 'https://acme.lightning.force.com/lightning/r/' + SF_ID + '/view';
const SF_INSTANCE_URL = 'https://acme.my.salesforce.com';
const SF_SOAP_RESPONSE = '<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body><loginResponse><result><sessionId>00Dxx!SESSIONID</sessionId><serverUrl>' + SF_INSTANCE_URL + '/services/Soap/u/59.0</serverUrl></result></loginResponse></soapenv:Body></soapenv:Envelope>';
const SF_RECORD = JSON.stringify({
  apiName: 'Opportunity',
  fields: {
    Name: { value: 'Big Deal' },
    StageName: { value: 'Negotiation/Review', displayValue: null },
    // A relationship field: nested record, no displayValue.
    Owner: { value: { apiName: 'User', fields: { Name: { value: 'Jane Rep' } } }, displayValue: null }
  },
  lastModifiedDate: '2026-01-01T00:00:00.000Z'
});

async function seedConnector(page, rec) {
  await page.addInitScript(rec => {
    const k = 'git_native_tracker_connected_sources_v1';
    const raw = localStorage.getItem(k);
    const parsed = raw ? JSON.parse(raw) : { connectors: [] };
    if (!parsed.connectors.some(c => c.id === rec.id)) parsed.connectors.push(rec);
    localStorage.setItem(k, JSON.stringify(parsed));
  }, rec);
}
const readConnectors = page => page.evaluate(() => JSON.parse(localStorage.getItem('git_native_tracker_connected_sources_v1')).connectors);

test.describe('Connector rule keys', () => {
  test('an auto-numbered salesforce2 becomes source.salesforce (old key still works); Stage, status and Owner come through', async ({ page }) => {
    await seedConnector(page, { id: 'conn_sf1', key: 'salesforce2', kind: 'salesforce', name: 'Salesforce', builtin: true, rootUrl: 'https://login.salesforce.com', username: 'tom@acme.com', credentialConfigured: true, enabled: true });
    await h.stubTauriConnectorRuntime(page, { responsesByUrlSubstring: { '/services/Soap/': SF_SOAP_RESPONSE, ['/ui-api/records/' + SF_ID]: SF_RECORD }, credential: 'pw' });
    await h.gotoTracker(page);

    const conns = await readConnectors(page);
    expect(conns.find(c => c.id === 'conn_sf1')).toMatchObject({ key: 'salesforce', keyAliases: ['salesforce2'] });

    await h.clickFieldToEdit(page, 3, 'linked');
    await h.pasteText(page, SF_URL);
    await page.keyboard.press('Tab');
    await h.waitForFieldResolved(page, 3, 'linked');

    const recordFetch = (await page.evaluate(() => window.__invokeCalls)).find(c => c.cmd === 'connected_source_fetch' && c.args.url.includes('/ui-api/records/'));
    expect(recordFetch.args.url).toContain('layoutTypes=Full,Compact');

    await h.openFieldEditor(page, 'type');
    await h.setBoundSourceAndRule(page, 'Related',
      'source.salesforce?.StageName === "Negotiation/Review" && source.salesforce?.status === "Negotiation/Review" && source.salesforce2?.status === "Negotiation/Review" && source.salesforce?.owner === "Jane Rep" ? "bug" : "chore"');
    await h.refreshRow(page, 3);
    await page.waitForTimeout(300);
    await expect(h.fieldCell(page, 3, 'type')).toHaveText(/Bug/);

    await h.openSettingsSection(page, 'connectedDataSources');
    await expect(page.locator('[data-testid=connected-source-row][data-connector-id=conn_sf1] [data-testid=connected-source-key]')).toHaveText('source.salesforce');
  });

  test('the key is set on the connector form: follows the name until typed, validated, and a changed key keeps the old one as an alias', async ({ page }) => {
    await h.stubTauriConnectorRuntime(page);
    await h.gotoTracker(page);
    await h.openSettingsSection(page, 'connectedDataSources');

    await page.locator('[data-testid=btn-add-connected-source]').click();
    await page.locator('[data-testid=source-type-option][data-kind=salesforce]').click();
    const keyInput = page.locator('[data-testid=builtin-key-input]');
    await expect(keyInput).toHaveValue('salesforce');
    await page.locator('[data-testid=builtin-name-input]').fill('Element CRM');
    await page.locator('[data-testid=builtin-name-input]').press('Tab');
    await expect(keyInput).toHaveValue('elementcrm');
    await keyInput.fill('crm');
    await keyInput.press('Tab');
    await expect(page.locator('[data-testid=builtin-key-preview]')).toHaveText('source.crm');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    const row = page.locator('[data-testid=connected-source-row]', { hasText: 'Element CRM' });
    await expect(row.locator('[data-testid=connected-source-key]')).toHaveText('source.crm');

    // A second connector can't take a key that's already in use.
    await page.locator('[data-testid=btn-add-connected-source]').click();
    await page.locator('[data-testid=source-type-option][data-kind=salesforce]').click();
    await keyInput.fill('crm');
    await keyInput.press('Tab');
    await expect(page.locator('[data-testid=builtin-key-error]')).toContainText('already uses');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(keyInput).toBeVisible();
    expect((await readConnectors(page)).filter(c => c.kind === 'salesforce')).toHaveLength(1);
    await keyInput.fill('2bad');
    await keyInput.press('Tab');
    await expect(page.locator('[data-testid=builtin-key-error]')).toContainText('Letters');
    await page.keyboard.press('Escape');

    // Changing an existing connector's key keeps the old one working.
    await row.locator('[data-testid=btn-edit-connected-source]').click();
    await expect(keyInput).toHaveValue('crm');
    await keyInput.fill('deals');
    await keyInput.press('Tab');
    await page.locator('[data-testid=btn-save-builtin-source]').click();
    await expect(row.locator('[data-testid=connected-source-key]')).toHaveText('source.deals');
    const saved = (await readConnectors(page)).find(c => c.name === 'Element CRM');
    expect(saved).toMatchObject({ key: 'deals', keyAliases: ['crm'] });
  });
});
