import { asReturningVisitor, expect, test } from './support';

/**
 * Today's scan at 320px, measured in a browser: the status chips and the Filter and sort sheet fit
 * the page with 44px targets, the page never slides sideways, and each row shows its ticker and score
 * whole. Rows carry no price since the render (mockups/explore-radar.html): a row opens why it scored as
 * its own view, and Open there goes to the ticker page, where the price is.
 */
test('/radar phone chips and the filter sheet fit without making the page slide at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await asReturningVisitor(page);
  await page.goto('/radar');

  const measure = (controls: import('@playwright/test').Locator) =>
    controls.evaluateAll((els) => els.map((el) => {
      const box = el.getBoundingClientRect();
      const pageWidth = document.documentElement.clientWidth;
      return { label: el.textContent, left: box.left, right: box.right, width: box.width, height: box.height, pageWidth };
    }));
  const fitsAndTaps = (fits: Awaited<ReturnType<typeof measure>>) => {
    for (const control of fits) {
      expect(control.left, `${control.label} starts outside the page`).toBeGreaterThanOrEqual(0);
      expect(control.right, `${control.label} ends outside the page`).toBeLessThanOrEqual(control.pageWidth);
      expect(control.width, `${control.label} is too narrow to tap`).toBeGreaterThanOrEqual(44);
      expect(control.height, `${control.label} is too short to tap`).toBeGreaterThanOrEqual(44);
    }
  };

  // The render's five chips: Forming is the engine's setup status; Your list is the reader's saved names. Prime setups
  // (the prime and closing-in names Home counts) is its own switch in the sheet, beside Show only.
  const chips = page.getByRole('group', { name: 'Which names' }).getByRole('button');
  await expect(chips).toHaveText(['All', 'Strong', 'Forming', 'Your list', 'Portfolio']);
  fitsAndTaps(await measure(chips));
  await chips.filter({ hasText: 'Forming' }).click();
  await expect(chips.filter({ hasText: 'Forming' })).toHaveAttribute('aria-pressed', 'true');
  await chips.filter({ hasText: 'All' }).click();

  await page.getByRole('button', { name: 'Filter and sort' }).click();
  const sheet = page.getByRole('dialog', { name: 'Filter and sort' });
  const only = sheet.getByRole('group', { name: 'Show only' }).getByRole('button');
  await expect(only).toHaveText([
    'Any', 'Selling has eased', 'Momentum turning up', 'Near its 60-day low', 'Above its 200-day average', 'Score up 8 or more', 'Weakening',
  ]);
  // Prime setups is its own switch in the sheet, so it stays reachable on a phone.
  await expect(sheet.getByRole('switch', { name: 'Prime setups' })).toBeVisible();
  fitsAndTaps(await measure(only));
  // Sort by is the render's check lines: a radio each, tapped on its whole line (the label).
  const sortBy = sheet.getByRole('group', { name: 'Sort by' }).locator('label');
  await expect(sortBy).toHaveCount(6);
  fitsAndTaps(await measure(sortBy));
  await only.filter({ hasText: 'Weakening' }).click();
  await expect(only.filter({ hasText: 'Weakening' })).toHaveAttribute('aria-pressed', 'true');

  const after = await page.evaluate(() => ({ x: window.scrollX, scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(after.x, 'the page slid sideways').toBe(0);
  expect(after.scroll, `page is ${after.scroll}px wide in a ${after.client}px window`).toBeLessThanOrEqual(after.client);
});

test('/radar phone rows show the ticker and score whole at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await asReturningVisitor(page);
  await page.goto('/radar');
  // Each row is one button: the logo, the ticker over its company, and the score chip at the end.
  const rows = page.locator('main li:has(> button)');
  await expect(rows.first()).toBeVisible();
  const fits = await rows.evaluateAll((els) =>
    els.slice(0, 10).map((el) => {
      const row = el.getBoundingClientRect();
      const ticker = el.querySelector(':scope > button span.truncate') as HTMLElement;
      const score = el.querySelector(':scope > button > span:last-child') as HTMLElement;
      const scoreBox = score.getBoundingClientRect();
      return {
        text: ticker.textContent,
        tickerWhole: ticker.scrollWidth <= ticker.clientWidth + 0.5,
        scoreInside: scoreBox.left >= row.left - 0.5 && scoreBox.right <= row.right + 0.5,
        height: row.height,
      };
    }),
  );
  for (const row of fits) {
    expect(row.tickerWhole, `${row.text}: the ticker is cut`).toBe(true);
    expect(row.scoreInside, `${row.text}: the score is cut`).toBe(true);
    expect(row.height).toBeGreaterThanOrEqual(44);
  }
});

test('/radar a name opens as its own view that fits 320px, and Back returns to the row it came from', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await asReturningVisitor(page);
  await page.goto('/radar');
  const main = page.getByRole('main');
  const row = main.locator('li > button').nth(3);
  await row.scrollIntoViewIfNeeded();
  const symbol = (await row.locator('span.truncate').textContent())!;
  await row.click();

  await expect(main.getByRole('heading', { level: 1, name: symbol, exact: true })).toBeVisible();
  await expect(main.getByRole('link', { name: `Open ${symbol}` })).toBeVisible();
  const wide = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(wide.scroll, `page is ${wide.scroll}px wide in a ${wide.client}px window`).toBeLessThanOrEqual(wide.client);

  await page.goBack();
  await expect(main.getByRole('heading', { level: 1, name: "Today's scan" })).toBeVisible();
  await expect(main.locator('li > button').nth(3)).toBeFocused();
});

test("/radar with a name open, the menu's Today's scan leads back to the list", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await asReturningVisitor(page);
  await page.goto('/radar');
  const main = page.getByRole('main');
  const row = main.locator('li > button').first();
  const symbol = (await row.locator('span.truncate').textContent())!;
  await row.click();
  await expect(main.getByRole('heading', { level: 1, name: symbol, exact: true })).toBeVisible();
  // The opened name is in the address, so a link to this page is a move and not a tap that does nothing.
  await expect.poll(() => new URL(page.url()).searchParams.get('name')).toBe(symbol);

  await page.locator('button[aria-haspopup="dialog"][aria-expanded]:visible').first().click();
  const menu = page.getByRole('dialog', { name: /Explore|Research/ });
  await menu.getByPlaceholder('Search pages').fill("Today's scan");
  await menu.getByRole('link', { name: /Today's scan/ }).first().click();

  // The address loses the name first, then the list is drawn: a failure says which of the two did not happen.
  await expect.poll(() => new URL(page.url()).searchParams.get('name')).toBeNull();
  await expect(main.getByRole('heading', { level: 1, name: "Today's scan" })).toBeVisible();
});
