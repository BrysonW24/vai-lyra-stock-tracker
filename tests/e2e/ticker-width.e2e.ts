/**
 * A long one-line news summary used to widen the ticker page: at 1280 the setup read ran off screen. News sits in
 * the left column with the score and How it is doing (ticker-v3.html), so a long line in either left-column cell (the
 * price card, or the block under it) must not widen the page.
 *
 * At 1280 the two columns also stack on their own, as drawn: the score starts 12px under the price card, and on the
 * right the pretend trade sits 8px under the two buttons, then More about and the source line 12px apart, however tall
 * the price card is. Measured on the page, not read from class names.
 */
import { expect, test } from './support';

test('a long line in the left column does not widen the ticker page', async ({ page }) => {
  await page.context().addCookies(['lyra_explore', 'lyra_onboarded'].map((name) => ({ name, value: '1', url: test.info().project.use.baseURL! })));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/tickers/NVDA');
  for (const id of ['ticker-price', 'ticker-reading']) {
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

test('at 1280 each column stacks its cards 12px apart, whatever the other column holds', async ({ page }) => {
  await page.context().addCookies(['lyra_explore', 'lyra_onboarded'].map((name) => ({ name, value: '1', url: test.info().project.use.baseURL! })));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/tickers/NVDA');
  const ids = ['ticker-quote', 'ticker-buttons', 'ticker-actions', 'ticker-reading', 'ticker-yours', 'ticker-about-row', 'ticker-source'] as const;
  for (const id of ids) await page.getByTestId(id).waitFor({ state: 'visible' });
  const [price, buttons, actions, reading, yours, more, source] = await Promise.all(ids.map(async (id) => (await page.getByTestId(id).boundingBox())!));
  const bottom = (box: { y: number; height: number }) => box.y + box.height;
  // Two columns: the price card on the left, the two buttons on the right, level at the top.
  expect(price.x + price.width).toBeLessThan(actions.x);
  expect(Math.abs(price.y - actions.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(reading.y - bottom(price) - 12), 'price card to the score').toBeLessThanOrEqual(1);
  // The pretend trade is the last of the buttons, on its own row (mockups/pretend-trade).
  const tryIt = (await page.getByTestId('ticker-buttons').getByRole('button', { name: 'Try it with pretend money' }).boundingBox())!;
  expect(Math.abs(tryIt.y - bottom(actions) - 8), 'the two buttons to the pretend trade').toBeLessThanOrEqual(1);
  expect(Math.abs(bottom(buttons) - bottom(tryIt)), 'the pretend trade ends the buttons').toBeLessThanOrEqual(1);
  // A fresh browser holds no book for the name, so More about sits right under the buttons, then the source line.
  expect(Math.abs(yours.y - bottom(buttons) - 12), 'buttons to More about').toBeLessThanOrEqual(1);
  expect(Math.abs(source.y - bottom(more) - 12), 'More about to the source line').toBeLessThanOrEqual(1);
});
