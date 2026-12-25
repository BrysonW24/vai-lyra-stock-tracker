import { expect, expectNoCrash, test } from '../e2e/support';
import { PLANNER, pictures, signIn, startAgain, started } from './loop-page';

/**
 * The other way to an idea: Plan's list. With more than one company priced, /plan opens on its list and the pretend
 * trade is not on the page until a company is chosen, so this chooses one as a person does (goal.loop.ts starts from Home).
 */
test.beforeEach(startAgain);

test("signed in: KO chosen from Plan's list, tried with pretend money and found on Track Record", async ({ page }, info) => {
  await signIn(page, PLANNER);
  await page.goto('/plan');
  const ko = page.getByRole('button', { name: /^KO\b/ });
  const tryIt = page.getByRole('button', { name: 'Try it with pretend money' });

  await test.step('the list comes first, with both companies on it', async () => {
    await expect(ko).toBeVisible();
    await expect(page.getByRole('button', { name: /^NVDA\b/ })).toBeVisible();
    await expect(tryIt).toHaveCount(0);
    await pictures(page, info, 'plan-list');
  });

  await test.step('choose KO, then two taps', async () => {
    await started(ko);
    await ko.click();
    await tryIt.scrollIntoViewIfNeeded();
    await pictures(page, info, 'plan-ko');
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

  await test.step('see it in Track Record', async () => {
    await expect(page).toHaveURL(/\/track-record#pretend-trades$/);
    const mine = page.locator('#pretend-trades');
    await expect(mine.getByText('1 idea kept')).toBeVisible();
    await expect(mine.getByRole('list', { name: 'Your pretend trades, newest first' }).locator(':scope > li')).toContainText(['KO']);
    await expectNoCrash(page);
  });
});
