import { expect, expectNoCrash, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * Your learning path (learn-path-v3.html) at the two phone widths, light and dark: Beginner with two lessons done on
 * this device, Intermediate, and an idea opened one tap down. Pictures land in signed-in-pictures/learning-path.
 */
for (const width of [320, 375]) {
  for (const theme of ['light', 'dark']) {
    test(`learning path at ${width} in ${theme}`, async ({ page }, { project }) => {
      const shot = async (name: string) => {
        await expectNoCrash(page);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} scrolls sideways`).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `signed-in-pictures/learning-path/${name}-${project.name}-${width}-${theme}.png`, fullPage: true });
      };
      await page.setViewportSize({ width, height: 812 });
      await page.addInitScript((chosen) => {
        window.localStorage.setItem('lyra-theme', chosen);
        window.localStorage.setItem('lyra.tourSeen', 'true');
        window.localStorage.setItem('lyra.learn.progress', JSON.stringify({ v: 1, done: { 'lyra-itself/1': '2026-12-23', 'lyra-itself/2': '2026-12-24' } }));
      }, theme);
      await signIn(page, reader('charts-reader@example.test'));
      await page.goto('/education/path');
      await expect(page.getByRole('heading', { level: 1, name: 'Your learning path' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Start lesson 3' })).toBeVisible();
      await expect(page.getByText('2 of 6 done')).toBeVisible();
      await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined);
      await shot('beginner');

      // Drawn before it works, so it is pressed until it answers.
      await expect(async () => {
        await page.getByRole('button', { name: 'Intermediate' }).click({ timeout: 2_000 });
        await expect(page.getByText('Idea 1 of 5')).toBeVisible({ timeout: 2_000 });
      }).toPass();
      await shot('intermediate');

      await page.getByRole('button', { name: 'Open idea 1' }).click();
      await expect(page.getByText('Intermediate · 1 of 5')).toBeVisible();
      await shot('idea');
    });
  }
}
