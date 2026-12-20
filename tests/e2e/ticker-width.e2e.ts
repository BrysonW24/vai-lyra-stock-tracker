/**
 * A long one-line news summary used to widen the ticker page: at 1280 the setup read ran off screen. News now sits
 * in the left column with What moves the score (mockups/ticker.html), so a long line in either left-column cell
 * (the price card, or the block that holds What moves the score and News) must not widen the page. The block is
 * checked even where nothing in it is drawn (Solo has no live news): the line is added to it all the same.
 */
import { expect, test } from './support';

test('a long line in the left column does not widen the ticker page', async ({ page }) => {
  await page.context().addCookies(['lyra_explore', 'lyra_onboarded'].map((name) => ({ name, value: '1', url: test.info().project.use.baseURL! })));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/tickers/NVDA');
  for (const id of ['ticker-price', 'ticker-moves-news']) {
    const cell = page.getByTestId(id);
    await cell.waitFor({ state: 'attached' });
    const over = await cell.evaluate((element) => {
      const line = document.createElement('p');
      line.className = 'truncate';
      line.textContent = 'Supplier says demand for the next accelerators runs ahead of what it can ship. '.repeat(6);
      element.appendChild(line);
      return document.documentElement.scrollWidth - window.innerWidth;
    });
    expect(over, id).toBeLessThanOrEqual(0);
  }
});
