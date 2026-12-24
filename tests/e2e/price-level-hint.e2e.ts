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
    await expect(form.locator('input[name="targetPrice"]')).toBeVisible();
    // The browser's own content width, which leaves out borders, padding and any scrollbar. Not clientWidth less the
    // padding: for the same 98px box Chromium 148 gives a clientWidth of 96 and Chromium 159 gives 81.
    const room = async (name: string) => {
      const at = await form.locator(`input[name="${name}"]`).evaluate((box: HTMLInputElement) => new Promise<{ content: number; client: number; box: number }>((done) => {
        new ResizeObserver(([seen], watch) => {
          watch.disconnect();
          done({ content: seen!.contentRect.width, client: box.clientWidth, box: box.getBoundingClientRect().width });
        }).observe(box);
      }));
      console.log(`[${engine.name()} ${page.viewportSize()!.width} ${name}]`, JSON.stringify(at));
      return at.content;
    };
    for (const width of [320, 375, 430]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await room('targetPrice'), `room for "Price level" at ${width}`).toBeGreaterThanOrEqual(80);
      expect(await room('symbol'), `room for a name such as CBA.AX at ${width}`).toBeGreaterThanOrEqual(61);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'the page does not scroll sideways').toBeLessThanOrEqual(0);
    }
    await browser.close();
  });
}
