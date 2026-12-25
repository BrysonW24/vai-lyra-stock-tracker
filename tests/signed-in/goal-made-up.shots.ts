import { expect, expectNoCrash, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * The Made-up view of a goal, for a person to set beside goal-range-of-outcomes-v3.html, in Chromium and Safari's engine:
 *   signed-in-pictures/goal-made-up/<engine>/<screen>-<width>-<theme>.png
 * The market history is read from its own library, so with that out of reach the picture is of the page saying so.
 */
const WIDTHS = [320, 375, 430, 1280];

for (const width of WIDTHS) {
  for (const theme of ['light', 'dark'] as const) {
    test(`made-up markets at ${width} in ${theme}`, async ({ page, browserName }) => {
      const shot = (screen: string) => page.screenshot({ path: `signed-in-pictures/goal-made-up/${browserName}/${screen}-${width}-${theme}.png`, fullPage: true });
      const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await page.setViewportSize({ width, height: width < 700 ? 812 : 900 });
      await page.addInitScript((chosen) => {
        window.localStorage.setItem('lyra.tourSeen', 'true');
        window.localStorage.setItem('lyra-theme', chosen);
      }, theme);
      await signIn(page, reader('goal-behind-reader@example.test'));
      await page.goto('/goal?view=made-up');
      const drawn = page.locator('[data-made-up-fan]');
      await expect(drawn.or(page.locator('[data-road-failed]'))).toBeVisible();
      await shot('range');
      expect(await sideways()).toBeLessThanOrEqual(0);
      if (await drawn.isVisible()) {
        await page.getByRole('button', { name: 'Add your fee' }).click();
        await expect(page.getByRole('dialog', { name: 'Your yearly fee' })).toBeVisible();
        await page.screenshot({ path: `signed-in-pictures/goal-made-up/${browserName}/fee-sheet-${width}-${theme}.png` });
        await page.getByLabel('Yearly fee, if any').fill('1');
        await page.getByRole('button', { name: 'Show this range' }).click();
        await expect(page.getByText('Your 1% yearly fee is taken off.')).toBeVisible();
        await shot('with-fee');
        expect(await sideways()).toBeLessThanOrEqual(0);
      }
      await expectNoCrash(page);
    });
  }
}
