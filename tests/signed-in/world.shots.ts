import type { Page } from '@playwright/test';
import { expect, expectNoCrash, test } from '../e2e/support';
import { CHARTS } from '../../src/lib/world-today/registry';
import { reader, signIn } from './session';

/**
 * The world today on made-up rows (world-rows.mjs), a busy day, in Chromium and WebKit. Its pictures go in
 * signed-in-pictures/world-today/<engine>/. A test here fails when a name is cut or a tile is too small to press.
 */
const nameOf = (id: string) => CHARTS.find((chart) => chart.id === id)!.name;
const LATE = CHARTS.find(({ kind, source }) => source === 'rba' && kind === 'yield')!.id;
const TURNED = CHARTS.find(({ alone }) => alone === 'Singapore shares')!.id;
const SCREENS: { name: string; path: string; ready: (page: Page) => Promise<void> }[] = [
  { name: 'wall', path: '/world', ready: async (page) => void (await expect(page.getByRole('radio', { name: 'Week' }).locator('visible=true').first()).toBeVisible()) },
  {
    name: 'wall-shares-open', path: '/world',
    ready: async (page) => {
      const shares = page.getByRole('button', { name: /^Shares/ });
      // A laptop shows every tile already. The button is drawn before it works, so it is pressed until it opens.
      if (await shares.isVisible())
        await expect(async () => {
          if ((await shares.getAttribute('aria-expanded')) !== 'true') await shares.click();
          await expect(shares).toHaveAttribute('aria-expanded', 'true', { timeout: 1_000 });
        }).toPass();
      await expect(page.locator('main [data-mark]').locator('visible=true').first()).toBeVisible();
    },
  },
  { name: 'what-changed', path: '/world/changed', ready: async (page) => void (await expect(page.getByText('Singapore shares').locator('visible=true').first()).toBeVisible()) },
  { name: 'one-chart', path: `/world/${TURNED}`, ready: async (page) => void (await expect(page.getByRole('heading', { name: nameOf(TURNED) }).first()).toBeVisible()) },
  { name: 'late-chart', path: `/world/${LATE}`, ready: async (page) => void (await expect(page.getByText('Waiting on the RBA')).toBeVisible()) },
];

/** Every name that does not fit where it is drawn, and every tile a finger could miss. */
const faults = (page: Page, touch: boolean) =>
  page.evaluate((finger) => {
    const seen = [...document.querySelectorAll<HTMLElement>('main *')].filter((el) => el.clientWidth > 1 && el.getClientRects().length > 0);
    const cut = seen.filter((el) => (getComputedStyle(el).textOverflow === 'ellipsis' || el.matches('[data-mark]')) && el.scrollWidth > el.clientWidth);
    const small = finger ? seen.filter((el) => el.matches('[data-mark]') && el.getBoundingClientRect().height < 44) : [];
    const wide = document.documentElement.scrollWidth > window.innerWidth ? ['the page scrolls sideways'] : [];
    return [...cut.map((el) => `cut: ${el.textContent}`), ...small.map((el) => `under 44px: ${el.textContent}`), ...wide];
  }, touch);

for (const [width, theme] of [[320, 'light'], [375, 'light'], [375, 'dark'], [430, 'light'], [1280, 'light'], [1280, 'dark']] as const) {
  test(`The world today at ${width} in ${theme}: no name is cut`, async ({ page }, info) => {
    const height = width < 700 ? 812 : 900;
    await page.addInitScript((chosen) => {
      window.localStorage.setItem('lyra-theme', chosen);
      window.localStorage.setItem('lyra.tourSeen', 'true');
    }, theme);
    await signIn(page, reader('alerts-reader@example.test'));
    for (const { name, path, ready } of SCREENS) {
      await page.setViewportSize({ width, height });
      expect((await page.goto(path))?.status(), `${path} answered with an error`).toBeLessThan(400);
      await expectNoCrash(page);
      await ready(page);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      expect.soft(await faults(page, width < 700), `${name} at ${width}`).toEqual([]);
      // The window is made as tall as the page, so the bar fixed to the bottom is not drawn across the middle.
      const length = await page.evaluate(() => document.documentElement.scrollHeight);
      if (length > height) await page.setViewportSize({ width, height: length });
      await page.screenshot({ path: `signed-in-pictures/world-today/${info.project.name}/${name}-${width}-${theme}.png`, fullPage: true });
    }
  });
}
