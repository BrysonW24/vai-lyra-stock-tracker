import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, expectNoCrash, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * Someone looking around the main site with no account goes through setup on a phone, in Chromium and in WebKit.
 * Pictures land in signed-in-pictures/visitor. This is the one browser build that knows about accounts, so it is
 * the only one where a visitor's screens can be opened.
 */
test.use({ viewport: { width: 375, height: 800 }, hasTouch: true });

/** What a person could not read or press: sideways scroll, and any press area under 44. */
const faults = (page: Page) => page.evaluate(() => {
  const area = (thing: Element, side: 'width' | 'height') => Math.max(thing.getBoundingClientRect()[side], parseFloat(getComputedStyle(thing, '::after')[side]) || 0);
  return {
    sideways: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    small: [...document.querySelectorAll('main button, main a')].filter((thing) => area(thing, 'height') < 43.5).map((thing) => thing.textContent),
  };
});
const NONE = { sideways: 0, small: [] };

for (const width of [320, 375, 430]) {
  test(`a visitor's setup tells the truth at ${width}`, async ({ page }, { project }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.context().addCookies([{ name: 'lyra_demo', value: '1', domain: 'localhost', path: '/' }]);
    const main = page.locator('main').first();
    const shot = async (name: string) => {
      expect(await faults(page), `${name} at ${width}`).toEqual(NONE);
      await page.screenshot({ path: `signed-in-pictures/visitor/${name}-${project.name}-${width}.png` });
    };

    // The first run, for someone new to this: one count, the same total throughout, and it ends once.
    await page.goto('/onboarding');
    const says = page.getByRole('progressbar', { name: 'Question' });
    await expect(says).toHaveAttribute('aria-valuetext', 'Question 1');
    await shot('setup-first');
    await main.getByRole('radio', { name: /^New to this/ }).click();
    for (let at = 2; at <= 7; at += 1) {
      await expect(says).toHaveAttribute('aria-valuetext', `Question ${at} of 7`);
      if (at === 2 || at === 7) await shot(`setup-${at}`);
      await main.getByRole('button', { name: 'Skip' }).click();
    }
    await expect(says).toHaveAttribute('aria-valuetext', 'Last step');
    await expect(page.getByRole('heading', { name: 'Alerts need an account' })).toBeVisible();
    await expect(main).not.toContainText('Solo');
    await shot('setup-last');

    // Home's own "Set your experience and risk": someone new is asked about risk, and Home counts it, also after a reload.
    await asReturningVisitor(page);
    await page.goto('/onboarding?beat=profile&only=1');
    for (const name of ["No, I'm new to this", 'Build long-term wealth', 'Starting from scratch', 'Check in now and then', 'Explain things in plain English', 'Not sure yet']) {
      await page.getByRole('button', { name, exact: true }).click();
    }
    await expect(page.getByRole('button', { name: 'Answer 1 more to continue' })).toBeDisabled();
    await page.getByRole('button', { name: 'Conservative', exact: true }).click();
    await expect(page.getByText(/^Conservative: Lyra flags a holding/)).toBeVisible();
    await page.getByRole('button', { name: 'Save answers' }).scrollIntoViewIfNeeded();
    await shot('goal-and-risk');
    await page.getByRole('button', { name: 'Save answers' }).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/);
    // A first visit opens the quick tour over Home, with the setup row already in place under it.
    await page.getByRole('button', { name: 'Skip tour' }).click();
    for (const visit of ['saved', 'reloaded']) {
      if (visit === 'reloaded') await page.reload();
      await expectNoCrash(page);
      await expect(page.getByText('1 of 3 done').first()).toBeVisible();
      await page.screenshot({ path: `signed-in-pictures/visitor/home-${visit}-${project.name}-${width}.png` });
    }
  });
}

/** The number on the main button, and what the rows under "Still to ask" add up to. */
async function counted(page: Page) {
  const button = page.getByRole('button', { name: /^Answer / });
  const rows = await page.getByRole('region', { name: 'Still to ask' }).locator('li').allTextContents();
  return {
    button: Number((await button.textContent())?.match(/\d+/)?.[0]),
    rows: rows.reduce((sum, row) => sum + Number(row.match(/(\d+) questions?/)?.[1] ?? 0), 0),
  };
}

for (const width of [320, 375]) {
  test(`a new account after a look around counts what it will be asked at ${width}`, async ({ page }, { project }) => {
    await page.setViewportSize({ width, height: 800 });
    const shot = async (name: string) => {
      expect(await faults(page), `${name} at ${width}`).toEqual(NONE);
      await page.screenshot({ path: `signed-in-pictures/visitor/${name}-${project.name}-${width}.png`, fullPage: true });
    };
    const bar = page.getByRole('progressbar', { name: 'Question' });
    const asAccount = async () => {
      await page.context().clearCookies();
      await signIn(page, reader('starting-reader@example.test'));
      await page.goto('/onboarding');
      await expect(page.getByRole('heading', { name: 'Set up Lyra' })).toBeVisible();
    };

    // Half a setup in Look around, then Back once: company sizes are asked again, so they are not something Lyra has.
    await page.context().addCookies([{ name: 'lyra_demo', value: '1', domain: 'localhost', path: '/' }]);
    await page.goto('/onboarding');
    for (const [at, choice] of [/^Advanced/, /^Swing trader/, /^Manage risk/, /^Weekly/, /^Balanced/].entries()) {
      await page.getByRole('radio', { name: choice }).click();
      await expect(bar).toHaveAttribute('aria-valuetext', `Question ${at + 2} of 8`);
    }
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(bar).toHaveAttribute('aria-valuetext', 'Question 7 of 8');
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(bar).toHaveAttribute('aria-valuetext', 'Question 6 of 8');
    await asAccount();
    expect(await counted(page)).toEqual({ button: 4, rows: 4 });
    await shot('setup-brought-after-back');

    // Holdings and names kept on this device, and no setup begun: the drawing's own case.
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('lyra.portfolio.holdings', JSON.stringify(['BHP.AX', 'CBA.AX', 'NVDA', 'MSFT'].map((symbol) => ({ symbol, quantity: 10, averageBuyPrice: 40, purchaseDate: '2026-11-03' }))));
      localStorage.setItem('lyra.watchlist.items', JSON.stringify([{ symbol: 'WES.AX' }, { symbol: 'AAPL' }]));
    });
    await asAccount();
    expect(await counted(page)).toEqual({ button: 6, rows: 6 });
    await expect(page.getByRole('progressbar', { name: 'Setup' })).toHaveAttribute('aria-valuetext', 'Step 3 of 7');
    await shot('setup-brought');
    await page.getByRole('button', { name: 'Answer 6 questions' }).click();
    await expect(bar).toHaveAttribute('aria-valuetext', 'Question 1 of 6');
    await shot('setup-brought-first-question');
  });
}
