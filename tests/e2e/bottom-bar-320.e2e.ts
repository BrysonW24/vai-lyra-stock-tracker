import { asReturningVisitor, expect, test } from './support';

/**
 * The phone's bottom bar at 320 (lyra-draw-7's look at batch 36, 25 Dec): on Portfolio, bold "Portfolio" touched
 * "Watchlist" with no gap, in both engines. Six items shared the bar evenly, 52px each, and the bold word is wider.
 * Below 375 each item now takes the room its own label needs. Only a browser measures a word, and the two engines
 * measure bold differently, so both read it.
 */
const read = (page: import('@playwright/test').Page) =>
  page.locator('nav[aria-label="Primary"]').evaluate((bar) => {
    const items = [...bar.querySelectorAll<HTMLElement>(':scope > div > a, :scope > div > button')];
    return {
      width: window.innerWidth,
      barRight: bar.getBoundingClientRect().right,
      items: items.map((item) => {
        const label = item.querySelector('span')!;
        // The words themselves, not the box kept for them.
        const words = document.createRange();
        words.selectNodeContents(label);
        const at = words.getBoundingClientRect();
        const box = item.getBoundingClientRect();
        return { name: label.textContent, left: at.left, right: at.right, x: box.x, wide: box.width, tall: box.height, boxRight: box.right };
      }),
    };
  });

for (const path of ['/portfolio', '/watchlist']) {
  test(`at 320 the bottom bar keeps its labels apart on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await asReturningVisitor(page);
    await page.goto(path);
    const bar = page.locator('nav[aria-label="Primary"]');
    await expect(bar).toBeVisible();
    await expect(bar.locator('[aria-current="page"]')).toHaveCount(1);

    const { width, items, barRight } = await read(page);
    expect(items.length).toBeGreaterThanOrEqual(5);
    for (const [at, item] of items.entries()) {
      expect(item.wide, `${item.name} press area`).toBeGreaterThanOrEqual(44);
      expect(item.tall, `${item.name} press area`).toBeGreaterThanOrEqual(44);
      expect(item.left, `${item.name} starts off the screen`).toBeGreaterThanOrEqual(0);
      expect(item.right, `${item.name} runs off the screen`).toBeLessThanOrEqual(width);
      const next = items[at + 1];
      // A clear gap between one word and the next: two pixels is a hair, and they touched at none.
      if (next) expect(next.left - item.right, `${item.name} touches ${next.name}`).toBeGreaterThanOrEqual(2);
    }
    expect(items.at(-1)!.boxRight).toBeLessThanOrEqual(barRight + 0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'the page scrolls sideways').toBeLessThanOrEqual(width);
  });
}

test('at 320 no item of the bottom bar moves when another page is chosen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await asReturningVisitor(page);
  await page.goto('/portfolio');
  const bar = page.locator('nav[aria-label="Primary"]');
  await expect(bar.locator('[aria-current="page"]')).toHaveCount(1);
  const before = await read(page);
  await page.goto('/watchlist');
  await expect(bar.locator('[aria-current="page"]')).toHaveCount(1);
  const after = await read(page);
  expect(after.items.map((item) => item.name)).toEqual(before.items.map((item) => item.name));
  // Each item keeps room for its label in bold, chosen or not.
  for (const [at, item] of after.items.entries()) expect(Math.abs(item.x - before.items[at]!.x), `${item.name} moved`).toBeLessThan(0.5);
});

test('at 375 the bottom bar still shares its width evenly', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await asReturningVisitor(page);
  await page.goto('/portfolio');
  await expect(page.locator('nav[aria-label="Primary"]')).toBeVisible();
  const { items } = await read(page);
  const widths = items.map((item) => item.wide);
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
});
