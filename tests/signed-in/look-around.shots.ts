import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, expectNoCrash, test } from '../e2e/support';

/**
 * Home and Portfolio for someone looking around with no account: the sample first, then their own two holdings by the
 * switch, one in each currency, and Home's first card for them on its own. Chromium and WebKit. Pictures land in signed-in-pictures/look-around.
 */
const HELD = [
  { symbol: 'NVDA', quantity: 10, averageBuyPrice: 100, purchaseDate: '2026-06-10' },
  { symbol: 'BHP.AX', quantity: 60, averageBuyPrice: 40.5, purchaseDate: '2026-06-10' },
];
const SCREENS = [
  { name: 'home', path: '/', sampleSays: 'To make this yours' },
  { name: 'portfolio', path: '/portfolio', sampleSays: 'Load your CommSec file' },
];

for (const width of [320, 375, 430, 1280]) {
  for (const theme of ['light', 'dark']) {
    for (const screen of SCREENS) {
      test(`look around: ${screen.name}, the sample then their own, at ${width} in ${theme}`, async ({ page }, { project }) => {
        const height = width < 700 ? 812 : 900;
        await page.setViewportSize({ width, height });
        await asReturningVisitor(page);
        await page.context().addCookies([{ name: 'lyra_demo', value: '1', domain: 'localhost', path: '/' }]);
        await page.addInitScript(([chosen, held]) => {
          window.localStorage.setItem('lyra-theme', chosen);
          window.localStorage.setItem('lyra.tourSeen', 'true');
          window.localStorage.setItem('lyra.portfolio.holdings', held);
          // Only on the first page of the visit: after that the choice is the visitor's own.
          if (!window.localStorage.getItem('lyra.tour.book')) window.localStorage.setItem('lyra.tour.book', 'sample');
        }, [theme, JSON.stringify(HELD)] as const);

        const choice = (name: string) => page.getByRole('radiogroup', { name: 'Holdings shown' }).getByRole('radio', { name });
        const shot = async (name: string) => {
          await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined);
          await expectNoCrash(page);
          const file = `signed-in-pictures/look-around/${screen.name}-${name}-${project.name}-${width}-${theme}`;
          await page.screenshot({ path: `${file}.png` });
          await page.setViewportSize({ width, height: Math.max(height, await tall(page)) });
          await page.screenshot({ path: `${file}-full.png`, fullPage: true });
          await page.setViewportSize({ width, height });
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} scrolls sideways`).toBeLessThanOrEqual(0);
        };

        await page.goto(screen.path);
        await expect(choice('Sample')).toHaveAttribute('aria-checked', 'true');
        await expect(page.getByText(screen.sampleSays).filter({ visible: true }).first()).toBeVisible();
        await shot('sample');

        // Drawn before it works, so it is pressed until it answers.
        await expect(async () => {
          await choice('Mine').click({ timeout: 2_000 });
          await expect(choice('Mine')).toHaveAttribute('aria-checked', 'true', { timeout: 2_000 });
        }).toPass();
        await expect(page.getByText(screen.sampleSays)).toHaveCount(0);
        // Portfolio lists every holding. Home's card gives the total, and names one only when it has something to say.
        if (screen.name === 'portfolio') await expect(page.locator('main').getByText('BHP').filter({ visible: true }).first()).toBeVisible();
        await shot('mine');

        // Home's first card for US and Australian shares: one line in Australian dollars against the S&P 500. A picture
        // to look at, of the card alone and opened so the rates' source shows. It waits for the line and is taken
        // either way, since the prices and the rates here are the real ones and may not answer.
        if (screen.name === 'home') {
          const card = page.locator('[data-home-portfolio]').filter({ visible: true });
          await card.getByRole('list', { name: 'Lines in the chart' }).getByRole('listitem').first().waitFor({ timeout: 20_000 }).catch(() => undefined);
          await card.locator('summary').click({ timeout: 5_000 }).catch(() => undefined);
          await card.screenshot({ path: `signed-in-pictures/look-around/home-card-both-currencies-${project.name}-${width}-${theme}.png` });
        }
      });
    }
  }
}

const tall = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight);
