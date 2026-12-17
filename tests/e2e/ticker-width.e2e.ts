/** A long one-line news summary used to widen the ticker page: at 1280 the setup read ran off screen. */
import { expect, test } from './support';

test('a long news summary does not widen the ticker page', async ({ page }) => {
  await page.context().addCookies(['lyra_explore', 'lyra_onboarded'].map((name) => ({ name, value: '1', url: test.info().project.use.baseURL! })));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/tickers/NVDA');
  const news = page.getByText(/News & intelligence/i).first();
  await news.waitFor();
  const over = await news.evaluate((heading) => {
    const line = document.createElement('p');
    line.className = 'truncate';
    line.textContent = 'Supplier says demand for the next accelerators runs ahead of what it can ship. '.repeat(6);
    heading.parentElement!.appendChild(line);
    return document.documentElement.scrollWidth - window.innerWidth;
  });
  expect(over).toBeLessThanOrEqual(0);
});
