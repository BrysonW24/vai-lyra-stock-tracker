import { asReturningVisitor, expect, test } from './support';

/**
 * The connections map in a real browser, because jsdom lays nothing out.
 *
 * At every width the map is laid out for its card: labels paint at 12px or more, no two cover each other, every
 * name is at least 44px to tap, and nothing scrolls sideways. A tap puts the name under the map, and its row
 * opens it on its own screen.
 */
const MAP = 'svg[aria-label="Map of how the names connect"]';

for (const viewport of [
  { name: 'phone', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'laptop', width: 1280, height: 800 },
]) {
  test.describe(`${viewport.name}, ${viewport.width}px wide`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test(`map on a ${viewport.name}: labels read at 12px, clear of each other, and nothing scrolls sideways`, async ({ page }) => {
      await asReturningVisitor(page);
      await page.goto('/graph');
      await expect(page.locator(`${MAP} text`).first()).toBeVisible();
      // The map is laid out again once its card is measured; wait for one unit to be one pixel.
      await expect
        .poll(() => page.locator(MAP).evaluate((svg) => Math.abs(((svg as SVGSVGElement).getScreenCTM()?.a ?? 0) - 1)))
        .toBeLessThan(0.01);

      const names = await page.locator(`${MAP} g[data-node]`).evaluateAll((groups) =>
        groups.map((group) => {
          const text = group.querySelector('text')!;
          const [label, tap] = [text.getBoundingClientRect(), group.querySelector('rect')!.getBoundingClientRect()];
          const box = ({ left, right, top, bottom }: DOMRect) => ({ left, right, top, bottom });
          return { name: text.textContent ?? '', size: parseFloat(getComputedStyle(text).fontSize), label: box(label), tap: { width: tap.width, height: tap.height } };
        }),
      );
      expect(names.length).toBeGreaterThan(1);
      for (const [index, one] of names.entries()) {
        expect(one.size, `"${one.name}" size`).toBeGreaterThanOrEqual(12);
        expect(one.tap.width, `"${one.name}" tap width`).toBeGreaterThanOrEqual(44);
        expect(one.tap.height, `"${one.name}" tap height`).toBeGreaterThanOrEqual(44);
        expect(one.label.left, `"${one.name}" left edge`).toBeGreaterThanOrEqual(0);
        expect(one.label.right, `"${one.name}" right edge`).toBeLessThanOrEqual(viewport.width);
        for (const other of names.slice(index + 1)) {
          const clear = one.label.right <= other.label.left || other.label.right <= one.label.left || one.label.bottom <= other.label.top || other.label.bottom <= one.label.top;
          expect(clear, `"${one.name}" is clear of "${other.name}"`).toBe(true);
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width + 1);
    });
  });
}

test.describe('phone, 375px wide', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('a tapped name shows under the map, and its row opens it with its links', async ({ page }) => {
    await asReturningVisitor(page);
    await page.goto('/graph');
    const name = page.locator(`${MAP} g[data-node="XVOX1"]`);
    await name.click();
    await expect(name).toHaveAttribute('aria-pressed', 'true');
    const row = page.getByRole('region', { name: 'Selected name' }).getByRole('button');
    await expect(row).toContainText('Example Voice Systems');
    await row.click();
    await expect(page).toHaveURL(/inv=company/);
    await expect(page.getByRole('heading', { level: 1, name: 'Example Voice Systems' })).toBeVisible();
    await expect(page.locator(MAP)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376);

    // The phone's own Back returns to the map, Forward opens the name again, and a reload keeps it.
    await page.goBack();
    await expect(page.locator(MAP)).toBeVisible();
    await expect(page).not.toHaveURL(/inv=/);
    await page.goForward();
    await expect(page.getByRole('heading', { level: 1, name: 'Example Voice Systems' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Example Voice Systems' })).toBeVisible();
    await expect(page).toHaveURL(/inv=company/);
  });
});
