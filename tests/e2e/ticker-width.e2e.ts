/**
 * A long one-line news summary used to widen the ticker page: at 1280 the setup read ran off screen. News now sits
 * in the left column with What moves the score (mockups/ticker.html), so a long line in either left-column cell
 * (the price card, or the block that holds What moves the score and News) must not widen the page. The block is
 * checked even where nothing in it is drawn (Solo has no live news): the line is added to it all the same.
 *
 * At 1280 the two columns also stack on their own, as the render draws them: the score card and the source line
 * under it sit 12px apart however tall the price card is, and What moves the score starts 12px under whichever of
 * the price card and the source line ends lower. Measured on the page, not read from class names.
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

test('at 1280 each column stacks its cards 12px apart, whatever the other column holds', async ({ page }) => {
  await page.context().addCookies(['lyra_explore', 'lyra_onboarded'].map((name) => ({ name, value: '1', url: test.info().project.use.baseURL! })));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/tickers/NVDA');
  const ids = ['ticker-quote', 'ticker-score', 'ticker-source', 'ticker-moves-news'] as const;
  for (const id of ids) await page.getByTestId(id).waitFor({ state: 'visible' });
  const [price, score, source, movesNews] = await Promise.all(ids.map(async (id) => (await page.getByTestId(id).boundingBox())!));
  const bottom = (box: { y: number; height: number }) => box.y + box.height;
  // Two columns: the price card on the left, the score on the right, level at the top.
  expect(price.x + price.width).toBeLessThan(score.x);
  expect(Math.abs(price.y - score.y)).toBeLessThanOrEqual(1);
  // A fresh browser holds no book for the name, so the source line sits right under the score.
  expect(Math.abs(source.y - bottom(score) - 12), 'score to source line').toBeLessThanOrEqual(1);
  expect(Math.abs(movesNews.y - Math.max(bottom(price), bottom(source)) - 12), 'price card to What moves the score').toBeLessThanOrEqual(1);
});
