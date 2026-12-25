import { asReturningVisitor, expect, test } from './support';

/**
 * Watchlist opens on its names (v3 review, money screens, 4): the first name is on the first view of a phone, the
 * add form is under the list, and Add in the head takes the reader to the form's Ticker box.
 */
for (const width of [320, 375, 430]) {
  test(`Watchlist opens on its names at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await asReturningVisitor(page);
    await page.addInitScript(() => {
      localStorage.setItem('lyra.watchlist.items', JSON.stringify([{ symbol: 'AMD', targetBuyPrice: 460 }, { symbol: 'NVDA' }, { symbol: 'MSFT' }]));
    });
    await page.goto('/watchlist');
    const counts = page.locator('[data-watch-counts] summary');
    await expect(counts).toHaveText(/^3 names\b/);

    const firstName = page.locator('[data-watch-list] > li').first();
    await expect(firstName).toBeVisible();
    const form = page.locator('#watch-rule');
    const nameBox = (await firstName.boundingBox())!;
    const formBox = (await form.boundingBox())!;
    // The first name starts in the top half of the phone (it used to start halfway down), and the form is under the list.
    expect(nameBox.y, 'where the first name starts').toBeLessThan(800 / 2);
    expect(formBox.y, 'the add form is under the first name').toBeGreaterThan(nameBox.y + nameBox.height);

    const add = page.getByRole('link', { name: 'Add a name' });
    const addBox = (await add.boundingBox())!;
    expect(addBox.height).toBeGreaterThanOrEqual(44);
    expect(addBox.width).toBeGreaterThanOrEqual(44);
    expect(addBox.x + addBox.width, 'Add is inside the screen').toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'no sideways scroll').toBeLessThanOrEqual(width);

    await add.click();
    await expect(form.getByLabel('Ticker', { exact: true })).toBeFocused();
    await expect(form.getByLabel('Ticker', { exact: true })).toBeInViewport();
  });
}

/**
 * Edit, from a name far up a long list: the form is under the list, so the page goes down to it. The price box
 * and More both end above the bottom bar, where a finger can reach them.
 */
for (const width of [320, 375, 430]) {
  test(`Edit brings the add form clear of the bottom bar at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await asReturningVisitor(page);
    await page.addInitScript(() => {
      const names = ['AMD', 'NVDA', 'MSFT', 'AAPL', 'GOOGL', 'AMZN', 'META', 'ADBE', 'CRM', 'ORCL'];
      localStorage.setItem('lyra.watchlist.items', JSON.stringify(names.map((symbol, place) => ({ symbol, targetBuyPrice: 100 + place, targetSignalScore: 70 }))));
    });
    await page.goto('/watchlist');
    const row = page.locator('[data-watch-list] > li', { hasText: 'AMD' }).first();
    await row.getByRole('button', { name: 'AMD details', exact: true }).click();
    // Edit level sits one tap down, in the opened name's More row.
    await row.locator('[data-row-more] summary').click();
    await row.getByRole('button', { name: 'Edit watch rule for AMD' }).click();

    const form = page.locator('#watch-rule');
    const level = form.locator('input[name="targetPrice"]');
    await expect(level).toHaveValue('100');
    await expect(level).toBeFocused();
    const bar = page.locator('nav[aria-label="Primary"]').filter({ visible: true }).last();
    const more = form.locator('[aria-controls="watch-rule-more"]');
    await expect(async () => {
      const top = (await bar.boundingBox())!.y;
      const box = (await level.boundingBox())!;
      const moreBox = (await more.boundingBox())!;
      expect(box.y + box.height, 'the price box ends above the bottom bar').toBeLessThanOrEqual(top);
      expect(moreBox.y + moreBox.height, 'More ends above the bottom bar').toBeLessThanOrEqual(top);
      expect(box.y, 'the price box is on the screen').toBeGreaterThanOrEqual(0);
    }).toPass({ timeout: 4_000 });
  });
}
