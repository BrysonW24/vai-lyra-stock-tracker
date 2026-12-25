import type { Page } from '@playwright/test';
import { expect, expectNoCrash, test } from '../e2e/support';

/**
 * Your feedback (feedback-v3.html) on made-up posts, in Chromium and WebKit. Its pictures go in
 * signed-in-pictures/feedback/<engine>/. The page needs no account, so a visitor opens it, and the list it asks
 * for is answered here: the stand-in has no GitHub to read. A test fails when the page scrolls sideways, a row is
 * too small to press, or a post does not open in Lyra.
 */
const at = (day: number) => `${new Date().getFullYear()}-01-${String(day).padStart(2, '0')}T02:00:00Z`;
const post = (number: number, title: string, day: number, kind: 'idea' | 'bug' | 'other' = 'idea') => ({ number, title, kind, url: `https://github.com/example/lyra/issues/${number}`, at: at(day) });
const POSTS = [
  post(1512, 'Show the price before the market opens', 21),
  post(1498, 'The Themes chart is cut off on my phone', 18, 'bug'),
  post(1470, 'Add a dark mode for the charts', 16),
  post(1455, 'The search box covers the menu', 14, 'bug'),
];
const READ = { 1512: { state: 'open', at: at(21) }, 1498: { state: 'open', at: at(18) }, 1470: { state: 'not_planned', at: at(16) }, 1455: { state: 'missing', at: null } };
const ANSWERS = {
  list: { ok: true, raised: POSTS, states: READ, readAt: at(22) },
  'github-not-read': { ok: true, raised: POSTS, states: {}, readAt: null },
  empty: { ok: true, raised: [], states: {}, readAt: at(22) },
} as const;

const faults = (page: Page, touch: boolean) =>
  page.evaluate((finger) => {
    const rows = [...document.querySelectorAll<HTMLElement>('main li button, [role="dialog"] a, [role="dialog"] button')].filter((el) => el.getClientRects().length > 0 && Boolean(el.textContent?.trim()));
    const small = finger ? rows.filter((el) => el.getBoundingClientRect().height < 44) : [];
    const wide = document.documentElement.scrollWidth > window.innerWidth ? ['the page scrolls sideways'] : [];
    return [...small.map((el) => `under 44px: ${el.textContent}`), ...wide];
  }, touch);

for (const [width, theme] of [[320, 'light'], [375, 'light'], [375, 'dark'], [1280, 'light'], [1280, 'dark']] as const) {
  test(`Your feedback at ${width} in ${theme}: the count, a post opened, and the question before removing`, async ({ page }, info) => {
    const height = width < 700 ? 812 : 900;
    const shot = async (name: string) => {
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      expect.soft(await faults(page, width < 700), `${name} at ${width}`).toEqual([]);
      await page.screenshot({ path: `signed-in-pictures/feedback/${info.project.name}/${name}-${width}-${theme}.png`, fullPage: true });
    };
    await page.addInitScript((chosen) => {
      window.localStorage.setItem('lyra-theme', chosen);
      window.localStorage.setItem('lyra.tourSeen', 'true');
    }, theme);
    await page.setViewportSize({ width, height });
    for (const [name, answer] of Object.entries(ANSWERS)) {
      await page.unroute('**/api/feedback/mine**');
      await page.route('**/api/feedback/mine**', (route) => route.fulfill({ json: answer }));
      expect((await page.goto('/feedback'))?.status(), '/feedback answered with an error').toBeLessThan(400);
      await expectNoCrash(page);
      if (name === 'empty') await expect(page.getByText('What should Lyra do next?')).toBeVisible();
      else await expect(page.getByRole('button', { name: /^Show the price before the market opens/ })).toBeVisible();
      if (name === 'list') await expect(page.getByRole('region', { name: 'What you have sent' })).toBeVisible();
      if (name === 'github-not-read') await expect(page.getByRole('region', { name: 'What you have sent' })).toHaveCount(0);
      await shot(name);
    }

    // One tap down: the post opens in Lyra, with the way to GitHub first and removing second.
    await page.unroute('**/api/feedback/mine**');
    await page.route('**/api/feedback/mine**', (route) => route.fulfill({ json: ANSWERS.list }));
    await page.goto('/feedback');
    await page.getByRole('button', { name: /^Show the price before the market opens/ }).click();
    const opened = page.getByRole('dialog', { name: '#1512' });
    await expect(opened.getByRole('link', { name: 'Open on GitHub' })).toBeVisible();
    await expect(opened.getByText('Open now')).toBeVisible();
    await shot('post-opened');
    await opened.getByRole('button', { name: 'Remove from this list' }).click();
    await expect(page.getByRole('dialog', { name: 'Remove from this list?' }).getByRole('button', { name: 'Keep it' })).toBeVisible();
    await shot('asked-before-removing');
  });
}
