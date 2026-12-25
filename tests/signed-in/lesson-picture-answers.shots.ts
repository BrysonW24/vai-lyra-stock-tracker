import { expect, expectNoCrash, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * Check yourself answered with pictures, at the two phone widths, light and dark: three price lines to tap, a wrong
 * tap with its reply and redrawn picture, and points to tap on one picture, before and after a tap. Every option is
 * checked for 44px. Pictures land in signed-in-pictures/lesson-picture-answers.
 */
for (const width of [320, 375]) {
  for (const theme of ['light', 'dark']) {
    test(`lesson picture answers at ${width} in ${theme}`, async ({ page }, { project }) => {
      const shot = async (name: string) => {
        await expectNoCrash(page);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} scrolls sideways`).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `signed-in-pictures/lesson-picture-answers/${name}-${project.name}-${width}-${theme}.png`, fullPage: true });
      };
      const toQuestion = async (path: string) => {
        await page.goto(path);
        // Drawn before it works, so Next is pressed until the question answers.
        await expect(async () => {
          await page.getByRole('button', { name: 'Next', exact: true }).click({ timeout: 2_000 });
          await expect(page.getByText('Check yourself')).toBeVisible({ timeout: 1_000 });
        }).toPass();
        const options = page.locator('[data-picture-answers]').getByRole('button');
        await expect(options.first()).toBeVisible();
        for (const option of await options.all()) {
          const box = (await option.boundingBox())!;
          expect(Math.min(box.width, box.height), 'an option under 44px').toBeGreaterThanOrEqual(44);
          expect(box.x, 'an option off the left edge').toBeGreaterThanOrEqual(0);
          expect(box.x + box.width, 'an option off the right edge').toBeLessThanOrEqual(width);
        }
      };
      await page.setViewportSize({ width, height: 812 });
      await page.addInitScript((chosen) => {
        window.localStorage.setItem('lyra-theme', chosen);
        window.localStorage.setItem('lyra.tourSeen', 'true');
      }, theme);
      await signIn(page, reader('charts-reader@example.test'));

      await toQuestion('/education/lesson/lyra-itself/price-and-momentum');
      await shot('pictures');
      await page.getByRole('button', { name: 'Rose, then turned down' }).click();
      await expect(page.locator('[data-answer-reply]').getByText('Not quite')).toBeVisible();
      await shot('pictures-wrong');

      await toQuestion('/education/lesson/how-markets-fit-together/speed-and-change-of-speed');
      await shot('points');
      await page.getByRole('button', { name: 'The first week' }).click();
      await expect(page.locator('[data-answer-reply]').getByText('Not quite')).toBeVisible();
      await shot('points-wrong');
    });
  }
}
