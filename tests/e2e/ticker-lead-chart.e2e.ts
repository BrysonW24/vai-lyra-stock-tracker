import { asReturningVisitor, expect, test } from './support';

/**
 * The stock page leads with a dated chart (v3 review, money screens, 2): on a phone the chart, its prices and its
 * three days are inside the price card and the screen, and a range chip is 44 high and redraws it.
 */
for (const width of [320, 375, 430]) {
  test(`the stock page leads with a dated chart at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await asReturningVisitor(page);
    await page.goto('/tickers/NVDA');
    const lead = page.getByTestId('ticker-lead-chart');
    test.skip((await lead.count()) === 0, 'this copy has no daily closes for the name');
    const chart = lead.locator('[data-price-chart]');
    await expect(chart).toBeVisible();
    const card = (await page.getByTestId('ticker-price').boundingBox())!;
    const box = (await chart.boundingBox())!;
    expect(box.y, 'the chart starts on the first view').toBeLessThan(800 / 2);
    expect(await lead.locator('[data-foot-day]').count()).toBe(3);
    // The prices sit in the margin beside the chart: none runs out of the card.
    const edges = await lead.locator('[data-price-chart] > span').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().right));
    for (const edge of edges) expect(edge, 'a label inside the price card').toBeLessThanOrEqual(card.x + card.width + 0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'no sideways scroll').toBeLessThanOrEqual(width);

    const year = lead.getByRole('radio', { name: '1Y' });
    expect((await year.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const before = await lead.getByRole('img').getAttribute('aria-label');
    await year.click();
    await expect(year).toHaveAttribute('aria-checked', 'true');
    await expect(lead.getByRole('img')).not.toHaveAttribute('aria-label', before!);
  });
}
