import { asReturningVisitor, expect, test } from './support';

/**
 * Home's Ones to watch at phone widths. The small line beside the price once left a company under 50px, so its words
 * broke in the middle ("Enterpri/se software") and a name ran to five lines. Every name is made up and long.
 */
const ADDRESS = '/visual-library/ones-to-watch';

for (const width of [320, 375, 393, 430]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`a long company reads whole at ${width}px, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 852 });
      if (theme === 'dark') await page.addInitScript(() => localStorage.setItem('lyra-theme', 'dark'));
      await asReturningVisitor(page);
      await page.goto(ADDRESS);
      const rows = page.getByRole('main').getByRole('listitem').filter({ has: page.locator('[data-reasons]') });
      await expect(rows).toHaveCount(3);
      expect(await page.locator('html').getAttribute('data-theme'), 'the theme under test is not the one drawn').toBe(theme === 'dark' ? null : 'light');

      const found = await rows.evaluateAll((items) =>
        items.flatMap((item) => {
          const row = item.getBoundingClientRect();
          const wrong: string[] = [];
          const walk = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
          for (let node = walk.nextNode(); node; node = walk.nextNode()) {
            const holder = node.parentElement!;
            if (holder.closest('.sr-only')) continue;
            for (const word of (node.textContent ?? '').matchAll(/\S+/g)) {
              const range = document.createRange();
              range.setStart(node, word.index);
              range.setEnd(node, word.index + word[0].length);
              const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
              if (lines.size > 1) wrong.push(`"${word[0]}" is broken over ${lines.size} lines`);
              const box = range.getBoundingClientRect();
              if (box.right > row.right + 1 || box.left < row.left - 1) wrong.push(`"${word[0]}" runs out of the row`);
            }
            if (getComputedStyle(holder).overflowX !== 'visible' && holder.scrollWidth > holder.clientWidth + 1) wrong.push(`"${holder.textContent}" is cut`);
          }
          return wrong;
        }),
      );
      expect(found).toEqual([]);

      for (const row of await rows.all()) {
        const [all, company, symbol, price] = await Promise.all([
          row.boundingBox(),
          row.getByText(/·/).boundingBox(),
          row.getByText(/^(NWRX|HGDX\.AX|ADBX)$/).boundingBox(),
          row.getByText(/^(US|A)\$/).boundingBox(),
        ]);
        expect(company!.width, 'the company has the row, less the small line').toBeGreaterThan(all!.width * 0.7);
        expect(company!.height, 'a long company takes three lines at most').toBeLessThan(56);
        // The price is beside the symbol, not under it.
        expect(price!.y).toBeLessThan(symbol!.y + symbol!.height);
        expect(price!.x).toBeGreaterThan(symbol!.x + symbol!.width - 1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth), 'the page scrolls sideways').toBeLessThanOrEqual(width);
    });
  }
}

for (const width of [360, 375, 390, 430]) {
  test(`the row that names the lines is one line high, so the page holds still as they arrive, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 852 });
    await asReturningVisitor(page);
    await page.goto(ADDRESS);
    const row = page.locator('[data-lines-span]');
    await expect(row).toContainText('lines show 30 days');
    const heights = await row.evaluate((span) => {
      const card = span.closest('section')!;
      const tall = () => card.getBoundingClientRect().height;
      const read = tall();
      // Only the scale changes from day to day; the words before it are the card's own.
      span.querySelector('[data-lines-range]')!.textContent = ', -100% to +200%';
      const longest = tall();
      span.textContent = '\u00a0';
      return { read, longest, waiting: tall() };
    });
    expect(heights.read).toBeCloseTo(heights.waiting, 1);
    expect(heights.longest).toBeCloseTo(heights.waiting, 1);
  });
}

test('from 640px the row is as drawn: the company under the ticker, beside the logo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await asReturningVisitor(page);
  await page.goto(ADDRESS);
  const row = page.getByRole('main').getByRole('listitem').filter({ hasText: 'HGDX.AX' });
  const [company, symbol, price] = await Promise.all([
    row.getByText(/·/).boundingBox(),
    row.getByText('HGDX.AX', { exact: true }).boundingBox(),
    row.getByText(/^(US|A)\$/).boundingBox(),
  ]);
  expect(Math.abs(company!.x - symbol!.x)).toBeLessThanOrEqual(1);
  expect(company!.y).toBeGreaterThanOrEqual(symbol!.y + symbol!.height - 1);
  expect(company!.x + company!.width).toBeLessThan(price!.x);
});

for (const width of [320, 1280]) {
  test(`the foot line names SEC and USAspending only while the card is there, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 852 });
    await asReturningVisitor(page);
    await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));

    // What Customise does on Home: the card's own box leaves the page. The style reads that and nothing else.
    await page.goto('/');
    const card = page.locator('[data-widget="setups"]');
    await expect(card).toHaveCount(1);
    await page.getByRole('button', { name: 'Customise', exact: true }).click();
    await page.getByRole('dialog').locator('[data-customise="remove:setups"]').click();
    await expect(card).toHaveCount(0);

    // The day's names may have no contract and no purchase, so the line itself is read where the names are made up.
    await page.goto(ADDRESS);
    const line = page.getByRole('main').getByText(/Prices:.*Research,\snot\sadvice/).filter({ visible: true });
    await expect(line).toHaveCount(1);
    // Read as a person sees it: a part the style sheet hides is not on the line.
    await expect(line).toContainText(/Filings:\sSEC\s·\sContracts:\sUSAspending/, { useInnerText: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'the page scrolls sideways').toBeLessThanOrEqual(width);

    await card.evaluate((box) => box.remove());
    await expect(line).toHaveCount(1);
    await expect(line).not.toContainText(/SEC|USAspending/, { useInnerText: true });
  });
}
