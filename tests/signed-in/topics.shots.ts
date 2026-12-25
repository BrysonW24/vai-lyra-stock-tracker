import { expect, expectNoCrash, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * Topics (learn-topic-v3.html): the list and one topic, RSI, at the two phone widths the drawing has, light and dark.
 * Pictures land in signed-in-pictures/topics.
 */
const SCREENS = [
  { name: 'list', path: '/education/topics', heading: 'All topics' },
  { name: 'rsi', path: '/education/topics/rsi', heading: 'RSI' },
];

for (const width of [320, 375]) {
  for (const theme of ['light', 'dark']) {
    for (const screen of SCREENS) {
      test(`topics: ${screen.name} at ${width} in ${theme}`, async ({ page }, { project }) => {
        await page.setViewportSize({ width, height: 812 });
        await page.addInitScript((chosen) => {
          window.localStorage.setItem('lyra-theme', chosen);
          window.localStorage.setItem('lyra.tourSeen', 'true');
        }, theme);
        await signIn(page, reader('charts-reader@example.test'));
        await page.goto(screen.path);
        await expect(page.getByRole('heading', { level: 1, name: screen.heading, exact: true })).toBeVisible();
        if (screen.name === 'list') {
          await expect(page.getByRole('link', { name: /^RSI/ })).toBeVisible();
        } else {
          await expect(page.getByRole('link', { name: 'Open the Radar' })).toBeVisible();
          // The reading is drawn whether a scanned name fits or the sample stands in.
          await expect(page.locator('[data-rsi-reading]')).toBeVisible();
        }
        await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined);
        await expectNoCrash(page);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'the page scrolls sideways').toBeLessThanOrEqual(0);
        await page.screenshot({ path: `signed-in-pictures/topics/${screen.name}-${project.name}-${width}-${theme}.png`, fullPage: true });
      });
    }
  }
}
