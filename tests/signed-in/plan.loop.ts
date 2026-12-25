import type { PlaywrightTestOptions } from '@playwright/test';
import { expect, expectNoCrash, test } from '../e2e/support';
import { PLANNER, signIn, startAgain, started } from './loop-page';

/**
 * The other way to an idea: Plan's list. With more than one company priced, /plan opens on its list and the pretend
 * trade is not on the page until a company is chosen, so this chooses one as a person does (goal.loop.ts starts from
 * Home). It is walked at three phone widths and on a laptop, in Safari's engine and in Chromium, and no address asked
 * for on the way may name the company.
 *
 * What the address check doesn't show: Lyra keeps no logo file for KO, so none is asked for. NVDA's is /logos/NVDA.png,
 * so this proves that choosing and buying put no name in an address, and not that a logo's own file doesn't.
 */
const phone = (width: number) => ({ viewport: { width, height: 812 }, hasTouch: true, isMobile: true });
/** The browser's own name for itself. A plain `undefined` here would put the project's iPhone name back. */
const ownName = async ({}: object, give: (name: PlaywrightTestOptions['userAgent']) => Promise<void>) => give(undefined);
const SIZES = {
  320: phone(320),
  375: phone(375),
  430: phone(430),
  laptop: { viewport: { width: 1280, height: 900 }, hasTouch: false, isMobile: false, deviceScaleFactor: 1 },
};

/** The company named in an address, as a word of its own. What the app is built from and Next's own page marks are random letters. */
function namesKo(address: string) {
  const url = new URL(address);
  url.searchParams.delete('_rsc');
  return !url.pathname.startsWith('/_next/static/') && /(^|[^a-z0-9])(ko|coca-?cola)([^a-z0-9]|$)/i.test(decodeURIComponent(`${url.host}${url.pathname}${url.search}${url.hash}`));
}

test.beforeEach(startAgain);

for (const [size, shape] of Object.entries(SIZES)) {
  test.describe(size, () => {
    test.use(shape);
    if (size === 'laptop') test.use({ userAgent: [ownName, { scope: 'test' }] });

    test(`signed in at ${size}: KO chosen from Plan's list, tried with pretend money and found on Track Record`, async ({ page }, info) => {
      const picture = (name: string) => page.screenshot({ path: `signed-in-pictures/loop-pages/${info.project.name}/${name}-${size}.png`, animations: 'disabled' });
      const addresses: string[] = [];
      page.on('request', (request) => addresses.push(request.url()));
      page.on('framenavigated', (frame) => addresses.push(frame.url()));
      await signIn(page, PLANNER);
      await page.goto('/plan');
      if (size === 'laptop') expect(await page.evaluate(() => navigator.userAgent), 'the laptop calls itself a phone').not.toMatch(/iPhone|Mobile/);
      const ko = page.getByRole('button', { name: /^KO\b/ });
      const tryIt = page.getByRole('button', { name: 'Try it with pretend money' });

      await test.step('the list comes first, with both companies on it', async () => {
        await expect(ko).toBeVisible();
        await expect(page.getByRole('button', { name: /^NVDA\b/ })).toBeVisible();
        await expect(tryIt).toHaveCount(0);
        await picture('plan-list');
      });

      await test.step('choose KO, then two taps', async () => {
        await started(ko);
        await ko.click();
        await tryIt.scrollIntoViewIfNeeded();
        await picture('plan-ko');
        await tryIt.click();
        const sheet = page.getByRole('dialog', { name: 'Try it with pretend money' });
        const buy = sheet.getByRole('button', { name: /^Buy \d+ with pretend money$/ });
        await expect(buy).toBeEnabled();
        await expect(sheet.getByText('What could go wrong')).toBeVisible();
        const shares = /\d+/.exec((await buy.textContent()) ?? '')![0];
        await buy.click();
        await expect(sheet.getByText(`${shares} KO bought with pretend money`)).toBeVisible();
        await sheet.getByRole('link', { name: 'See it in Track Record' }).click();
      });

      await test.step('find it under Your pretend trades', async () => {
        await expect(page).toHaveURL(/\/track-record#pretend-trades$/);
        const mine = page.locator('#pretend-trades');
        await expect(mine.getByText('1 idea kept')).toBeVisible();
        await expect(mine.getByRole('list', { name: 'Your pretend trades, newest first' }).locator(':scope > li')).toContainText(['KO']);
        await picture('plan-found');
        await expectNoCrash(page);
      });

      expect(addresses.filter(namesKo), 'an address named the company').toEqual([]);
    });
  });
}
