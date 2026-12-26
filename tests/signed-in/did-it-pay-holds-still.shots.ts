import { expect, test } from '../e2e/support';
import { HELD_AND_SOLD, PATH, user } from './did-it-pay-states';
import { signIn } from './session';

/** "Did it pay?" shows its answer first and its picture once the daily prices come. Nothing under the picture may move when they do. */
for (const width of [320, 375, 1280]) {
  for (const { name, serve } of HELD_AND_SOLD) {
    test(`Did it pay? holds still as the prices come, for ${name} at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 812 });
      await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
      let letGo = () => {};
      const pricesWait = new Promise<void>((resolve) => {
        letGo = resolve;
      });
      await signIn(page, user);
      await serve(pricesWait)(page);
      await page.goto(PATH);

      const points = page.getByRole('region', { name: 'Points against the fund' });
      const place = () => points.evaluate((list) => Math.round(list.getBoundingClientRect().top + window.scrollY));
      await expect(page.getByText('Reading the daily prices')).toBeAttached({ timeout: 30_000 });
      await page.evaluate(() => document.fonts.ready);
      const before = await place();

      letGo();
      await expect(page.getByRole('list', { name: 'Lines in the chart' })).toBeVisible();
      await expect(page.getByText('Reading the daily prices')).toHaveCount(0);
      expect(await place()).toBe(before);
    });
  }
}
