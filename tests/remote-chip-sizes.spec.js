// Remote chip update (tracker 78366637, design_handoff_chip_update.zip):
// real service marks, the remote's mark kept in every state, three chip
// sizes chosen from the band's own space, and the order things give way.
const { test, expect } = require('@playwright/test');
const h = require('./helpers');

const REPO = 'lampholder/project-state';
const chip = page => page.locator('[data-testid=remote-chip]');

async function lostAccessProject(page) {
  await h.stubDesktopRuntime(page);
  await h.mockGithubApi(page);
  await page.route(/^https:\/\/api\.github\.com\/repos\/lampholder\/project-state(\/.*)?$/, r => r.fulfill({ status: 403, contentType: 'application/json', body: '{}' }));
  await page.setViewportSize({ width: 1400, height: 600 });
  await h.gotoTracker(page);
  await h.setGithubRepoSync(page, { repo: REPO, token: 'ghp_x' });
  await expect(chip(page)).toHaveAttribute('data-state', 'no-access');
}

// Where the band has got to, read from what's on screen.
async function bandState(page) {
  return page.evaluate(() => {
    const vis = sel => { const el = document.querySelector('[data-testid=project-bar] ' + sel); return !!el && el.getBoundingClientRect().width > 0; };
    const name = document.querySelector('[data-testid=project-bar] [data-testid=tracker-name-title]');
    return {
      size: document.querySelector('[data-testid=remote-chip]').getAttribute('data-size'),
      project: vis('[data-testid=btn-notes]'),
      send: vis('[data-testid=btn-export]'),
      receive: vis('[data-testid=btn-import-merge]'),
      more: vis('[data-testid=btn-band-more]'),
      identity: vis('[data-testid=identity-title-prefix]'),
      nameTruncated: name.scrollWidth > name.clientWidth + 1
    };
  });
}
function levelOf(b) {
  if (!b.identity) return 5;
  if (!b.send) return 4;
  if (!b.project) return 3;
  return b.size === 'icon' ? 2 : b.size === 'compact' ? 1 : 0;
}

test.describe('Remote chip: marks and sizes', () => {
  test('a local project shows the laptop', async ({ page }) => {
    await h.gotoTracker(page);
    await expect(chip(page).locator('svg[data-mark=laptop]')).toHaveCount(1);
  });

  test('a GitHub project shows the GitHub mark, and keeps it when access is lost', async ({ page }) => {
    await lostAccessProject(page);
    await expect(chip(page).locator('svg[data-mark]')).toHaveCount(1);
    await expect(chip(page).locator('svg[data-mark=github]')).toHaveCount(1);
    await expect(chip(page)).toHaveAttribute('data-size', 'full');
    await expect(page.locator('[data-testid=remote-chip-suffix]')).toHaveText('No access');
    // The switcher uses the same mark.
    await page.locator('[data-testid=btn-switcher]').first().click();
    const active = page.locator('[data-testid=switcher-menu]').first().locator('[data-testid=switcher-project-row]', { hasText: '✓' });
    await expect(active.locator('svg[data-mark=github]')).toHaveCount(1);
  });

  test('narrowing gives way in order: name, state word, Project, Send and Receive; widening brings them back', async ({ page }) => {
    test.setTimeout(120000);
    await lostAccessProject(page);
    let last = 0;
    const seen = new Set();
    for (let w = 1400; w >= 650; w -= 10) {
      await page.setViewportSize({ width: w, height: 600 });
      await page.waitForTimeout(40);
      const b = await bandState(page);
      const level = levelOf(b);
      // Each step implies all the earlier ones.
      if (!b.project) expect(b.size).toBe('icon');
      if (!b.send) { expect(b.project).toBe(false); expect(b.receive).toBe(false); }
      if (!b.identity) expect(b.send).toBe(false);
      expect(b.more).toBe(level >= 3);
      // The project name only truncates once everything else has gone.
      if (b.nameTruncated) expect(level).toBe(5);
      expect(level).toBeGreaterThanOrEqual(last);
      last = level;
      seen.add(level);
      // The chip's mark never goes.
      expect(await chip(page).locator('svg[data-mark=github]').count()).toBe(1);
    }
    for (const n of [0, 1, 2, 3, 4]) expect(seen.has(n)).toBe(true);
    await page.setViewportSize({ width: 1400, height: 600 });
    await expect.poll(async () => levelOf(await bandState(page))).toBe(0);
  });

  test('compact and icon-only sizes: short state word, then a red "!" badge; full text as tooltip at every size', async ({ page }) => {
    await lostAccessProject(page);
    for (let w = 1400; w >= 650; w -= 10) {
      await page.setViewportSize({ width: w, height: 600 });
      await page.waitForTimeout(40);
      if ((await chip(page).getAttribute('data-size')) === 'compact') break;
    }
    await expect(page.locator('[data-testid=remote-chip-compact]')).toHaveText('No access');
    await expect(page.locator('[data-testid=remote-chip-label]')).toHaveCount(0);
    await expect(chip(page)).toHaveAttribute('title', REPO + ' · No access');
    for (let w = 1000; w >= 650; w -= 10) {
      await page.setViewportSize({ width: w, height: 600 });
      await page.waitForTimeout(40);
      if ((await chip(page).getAttribute('data-size')) === 'icon') break;
    }
    await expect(page.locator('[data-testid=remote-chip-badge]')).toHaveAttribute('data-badge', 'alert');
    await expect(page.locator('[data-testid=remote-chip-badge]')).toHaveText('!');
    await expect(chip(page)).toHaveAttribute('aria-label', REPO + ' · No access');
    // Same details at every size.
    await chip(page).click();
    await expect(page.locator('[data-testid=remote-chip-popover-title]')).toHaveText('No access to ' + REPO);
  });

  test('the "more" menu holds what gave way: Project, Send and Receive still work from it', async ({ page }) => {
    await lostAccessProject(page);
    for (let w = 1400; w >= 650; w -= 10) {
      await page.setViewportSize({ width: w, height: 600 });
      await page.waitForTimeout(40);
      if (levelOf(await bandState(page)) >= 4) break;
    }
    await page.locator('[data-testid=btn-band-more]').click();
    await expect(page.locator('[data-testid=band-more-menu]')).toContainText('Project');
    await page.locator('[data-testid=band-more-send]').click();
    await expect(page.locator('[data-testid=btn-export-jsonl]')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.mouse.click(5, 300);
    await page.locator('[data-testid=btn-band-more]').click();
    await page.locator('[data-testid=band-more-project]').click();
    await expect(page.locator('[data-testid=project-panel-nav-item]').first()).toBeVisible();
  });

  test('a local project with unsent changes: "4 unsent" in compact, a count badge in icon-only', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 600 });
    await h.gotoTracker(page);
    await page.locator('[data-testid=btn-export]').click();
    await Promise.all([page.waitForEvent('download'), page.locator('[data-testid=btn-export-jsonl]').click()]);
    await h.clickFieldToEdit(page, 1, 'rag');
    await page.locator('div[style*="z-index: 75"]').getByText('At risk').click();
    await expect(page.locator('[data-testid=remote-chip-suffix]')).toHaveText('1 change since export');
    for (let w = 1400; w >= 650; w -= 10) {
      await page.setViewportSize({ width: w, height: 600 });
      await page.waitForTimeout(40);
      const size = await chip(page).getAttribute('data-size');
      if (size === 'compact') await expect(page.locator('[data-testid=remote-chip-compact]')).toHaveText('1 unsent');
      if (size === 'icon') break;
    }
    await expect(page.locator('[data-testid=remote-chip-badge]')).toHaveAttribute('data-badge', 'count');
    await expect(page.locator('[data-testid=remote-chip-badge]')).toHaveText('1');
    await expect(chip(page).locator('svg[data-mark=laptop]')).toHaveCount(1);
  });
});
