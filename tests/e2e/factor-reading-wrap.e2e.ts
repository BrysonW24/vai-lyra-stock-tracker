import { asReturningVisitor, expect, test } from './support';

/**
 * Asked by Lyra-screens for an opened small company (21 Dec): a reading can be a step's name, up to 43
 * letters, and at 320 it ran past the card. Only a browser can say where it lands.
 */
test.use({ viewport: { width: 320, height: 740 } });

test('a long reading wraps inside its card, and a short one stays on one line', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/visual-library');

  const readings = page.getByRole('region', { name: 'Example: why it scored' }).getByRole('listitem');
  const drawn = (words: string) =>
    readings.filter({ hasText: words }).evaluate((item) => {
      const [name, reading] = [...item.firstElementChild!.children].map((part) => part.getBoundingClientRect());
      return {
        height: reading!.height,
        apart: reading!.left - name!.right,
        pastTheEdge: reading!.right - item.getBoundingClientRect().right,
      };
    });

  const oneLine = (await drawn('Low')).height;
  // Beside a longer name: the name wraps, never the reading.
  expect((await drawn('RSI 44')).height).toBe(oneLine);

  const long = await drawn('Avionics and radiation-hardened electronics');
  expect(long.height).toBeGreaterThan(oneLine * 1.5);
  expect(long.apart).toBeGreaterThanOrEqual(11.5);
  expect(long.pastTheEdge).toBeLessThanOrEqual(0.5);
});
