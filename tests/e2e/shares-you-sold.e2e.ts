import { chromium, webkit, type Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/** The sales a broker import saved, on a phone. This build has no account, so the list is answered here; every figure is made up. */
const JUST = '2026-12-25T03:14:00.654321+00:00';
const sale = (id: string, symbol: string, shares: number, price: number, over = {}) => ({
  id, symbol, currency: 'AUD', shares, price, brokerage: 10, soldOn: '2026-05-04', savedAt: JUST, broker: 'CommSec', ...over,
});
const SALES = [
  sale('a', 'CBA.AX', 4, 155), sale('b', 'CSL.AX', 10, 250),
  sale('c', 'BRK-B', 1234567.123456, 1234.5678, { currency: 'USD', brokerage: 12345.67, savedAt: '2026-12-18T08:30:00+00:00', broker: 'Interactive Brokers' }),
];

/** What a person could not read or press: sideways scroll, a figure on two lines, and any press area under 44. */
const faults = (page: Page) => page.evaluate(() => {
  const lines = (box: Element) => {
    const words = document.createRange();
    words.selectNodeContents(box);
    return new Set([...words.getClientRects()].map((line) => Math.round(line.bottom))).size;
  };
  const area = (button: Element, side: 'width' | 'height') => Math.max(button.getBoundingClientRect()[side], parseFloat(getComputedStyle(button, '::after')[side]) || 0);
  const screen = document.querySelector('main [data-sold-shares]')!;
  return {
    sideways: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    broken: [...screen.querySelectorAll('.whitespace-nowrap')].filter((figure) => lines(figure) > 1).map((figure) => figure.textContent),
    small: [...screen.querySelectorAll('button:not([tabindex="-1"]), a')].filter((button) => Math.min(area(button, 'width'), area(button, 'height')) < 43.5).map((button) => button.textContent),
  };
});
const NONE = { sideways: 0, broken: [], small: [] };

for (const engine of [chromium, webkit]) {
  test(`saved sales read whole and can be removed on a phone, in ${engine.name()}`, async ({ baseURL }) => {
    const browser = await engine.launch();
    const page = await browser.newPage({ baseURL, viewport: { width: 320, height: 800 }, hasTouch: true });
    await asReturningVisitor(page);
    let sales = SALES;
    const asked: unknown[] = [];
    await page.route('**/api/portfolio/sales', async (route) => {
      if (route.request().method() === 'DELETE') {
        const { ids } = route.request().postDataJSON() as { ids: string[] };
        asked.push(ids);
        sales = SALES.filter(({ id }) => !ids.includes(id));
        return route.fulfill({ json: { ok: true, removedAt: '2026-12-25T04:00:00.000Z' } });
      }
      if (route.request().method() === 'POST') {
        sales = SALES;
        return route.fulfill({ json: { ok: true } });
      }
      return route.fulfill({ json: { ok: true, sales } });
    });
    await page.goto('/portfolio/sold');
    const rows = page.locator('[data-sale]');
    const shot = (name: string) => page.screenshot({ path: `import-shots/sold-${name}-${engine.name()}-${page.viewportSize()!.width}.png` });
    for (const width of [320, 375, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(rows).toHaveCount(3);
      expect(await faults(page), `the list at ${width}`).toEqual(NONE);
      await shot('list');
      // The foot of the page can be brought clear of the bottom bar.
      const foot = page.getByText('While you hold shares, your return on Portfolio counts these sales and names any it leaves out.');
      await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
      expect(await foot.evaluate((line) => {
        const at = line.getBoundingClientRect();
        return line.contains(document.elementFromPoint(at.left + 20, at.top + at.height / 2));
      }), `the last line is not under the bar at ${width}`).toBe(true);

      await page.getByRole('button', { name: 'Remove 10 CSL.AX sold 4 May 2026' }).click();
      await expect(page.getByRole('dialog', { name: 'Remove this sale?' })).toContainText('Your return on Portfolio stops counting it.');
      expect(await faults(page), `the sheet at ${width}`).toEqual(NONE);
      await shot('sheet');
      await page.getByRole('button', { name: 'Remove sale' }).click();
      await expect(page.getByText('Removed 10 CSL.AX')).toBeVisible();
      await expect(rows).toHaveCount(2);
      await shot('undo');
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect(rows).toHaveCount(3);
    }
    expect(asked).toEqual([['b'], ['b'], ['b']]);
    await browser.close();
  });
}
