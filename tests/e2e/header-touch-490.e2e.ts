import { asReturningVisitor, expect, test } from './support';

test('phone and tablet top bar keep their search and 44px touch controls', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/');
  for (const [width, hint, minSearchWidth] of [
    [320, 'Search', 44],
    [375, 'Search ticker', 90],
    [768, 'Search a ticker - e.g. NVDA', 180],
  ] as const) {
    await page.setViewportSize({ width, height: 812 });
    await expect(page.getByRole('textbox', { name: 'Search a ticker' })).toHaveAttribute('placeholder', hint);
    const result = await page.locator('header').evaluate((header) => {
      const search = header.querySelector<HTMLInputElement>('input[aria-label="Search a ticker"]');
      const controls = [...header.querySelectorAll<HTMLElement>('a, button, input')]
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return box.width > 0 && box.height > 0;
        })
        .map((element) => {
          const box = element.getBoundingClientRect();
          return { name: element.getAttribute('aria-label') ?? element.getAttribute('title') ?? element.textContent?.trim(), width: box.width, height: box.height };
        });
      return { hint: search?.placeholder, searchWidth: search?.getBoundingClientRect().width ?? 0, controls };
    });
    expect(result.hint).toBe(hint);
    expect(result.searchWidth).toBeGreaterThanOrEqual(minSearchWidth);
    expect(result.controls.filter(({ width, height }) => width < 44 || height < 44), `${width}px`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px overflow`).toBeLessThanOrEqual(0);
  }
});

test('Full desktop keeps compact controls and the full search hint', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 }, hasTouch: false });
  try {
    await context.addCookies([
      { name: 'lyra_onboarded', value: '1', domain: 'localhost', path: '/' },
      { name: 'lyra_view', value: 'full', domain: 'localhost', path: '/' },
    ]);
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByRole('textbox', { name: 'Search a ticker' })).toHaveAttribute('placeholder', 'Search a ticker - e.g. NVDA');
    expect(await page.evaluate(() => matchMedia('(pointer: fine)').matches)).toBe(true);
    const wire = await page.getByRole('link', { name: 'Latest news' }).boundingBox();
    expect(wire?.height).toBeLessThan(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  } finally {
    await context.close();
  }
});

test('Simple desktop keeps the six daily destinations, search and account controls in one bar', async ({ page }) => {
  await asReturningVisitor(page);
  await page.addInitScript(() => localStorage.setItem('lyra.tourSeen', 'true'));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const header = page.locator('header').first();
  const search = header.getByRole('textbox', { name: 'Search a ticker' });
  await expect(search).toHaveAttribute('placeholder', 'Search ticker');
  const sections = header.getByRole('navigation', { name: 'Sections' });
  const tabs = sections.locator('a, button');
  await expect(tabs).toHaveText(['Home', 'Watchlist', 'Portfolio', 'Updates', 'Ask', 'Explore']);
  const boxes = await tabs.evaluateAll((items) => items.map((item) => {
    const { top, width, height } = item.getBoundingClientRect();
    return { top, width, height };
  }));
  expect(boxes.every(({ top, width, height }) => top === boxes[0].top && width >= 44 && height >= 44)).toBe(true);
  await header.getByRole('button', { name: 'Account menu' }).click({ timeout: 8000 });
  await expect(page.getByRole('menuitem', { name: 'Latest news' })).toHaveAttribute('href', '/wire');
  await expect(page.getByRole('button', { name: 'Full', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('a mouse press on the edge of the search box lands in the field', async ({ page }) => {
  await asReturningVisitor(page);
  await page.addInitScript(() => localStorage.setItem('lyra.tourSeen', 'true'));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const header = page.locator('header').first();
  const field = header.getByRole('textbox', { name: 'Search a ticker' });
  await expect(field).toBeVisible();
  // The inner locator starts from the label, so it must not reach for the header from in there.
  const box = await header.locator('label').filter({ has: page.getByRole('textbox', { name: 'Search a ticker' }) }).boundingBox();
  if (!box) throw new Error('The search box is not on the page.');

  // Four pixels in from the left edge: the padding beside the magnifier, not the line of text.
  await page.mouse.click(box.x + 4, box.y + box.height / 2);
  await expect(field).toBeFocused();

  // A second press, with the field already in use, leaves the person in it.
  await page.keyboard.type('nv');
  await page.mouse.click(box.x + 4, box.y + box.height / 2);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('NV');
});
