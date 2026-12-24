import { chromium, webkit } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * On a phone 320 wide the add form's price box had 62px of room for "Price level", which is 74 to 79 wide in the
 * iPhone's font, so it read "Price lev". The runner's font is wider than the phone's, so this holds the room, not the word.
 */
for (const engine of [chromium, webkit]) {
  test(`the add form's boxes have room for their words on a phone, in ${engine.name()}`, async ({ baseURL }) => {
    const browser = await engine.launch();
    const page = await browser.newPage({ baseURL, viewport: { width: 320, height: 800 }, hasTouch: true });
    await asReturningVisitor(page);
    await page.goto('/watchlist');
    const form = page.locator('#watch-rule');
    const room = (name: string) => form.locator(`input[name="${name}"]`).evaluate((box: HTMLInputElement) => {
      const style = getComputedStyle(box);
      return box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    });
    for (const width of [320, 375, 430]) {
      await page.setViewportSize({ width, height: 800 });
      // The figures behind the room, in the run's own log: a red here says which one was short.
      console.log(`[${engine.name()} ${width}]`, JSON.stringify(await form.locator('input[name="targetPrice"]').evaluate((box: HTMLInputElement) => {
        const { paddingLeft, paddingRight, fontSize, borderLeftWidth } = getComputedStyle(box);
        const grid = box.closest('form')!.querySelector('.grid')!;
        return { box: box.getBoundingClientRect().width, inside: box.clientWidth, paddingLeft, paddingRight, fontSize, borderLeftWidth, columns: getComputedStyle(grid).gridTemplateColumns, asked: grid.className, window: innerWidth, root: getComputedStyle(document.documentElement).fontSize };
      })));
      expect(await room('targetPrice'), `room for "Price level" at ${width}`).toBeGreaterThanOrEqual(80);
      expect(await room('symbol'), `room for a name such as CBA.AX at ${width}`).toBeGreaterThanOrEqual(61);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'the page does not scroll sideways').toBeLessThanOrEqual(0);
    }
    await browser.close();
  });
}
