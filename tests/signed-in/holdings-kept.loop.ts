import type { Locator, Page } from '@playwright/test';
import { expect, expectNoCrash, test } from '../e2e/support';
import { DOLLARS, IDEA, signIn, startAgain, started } from './loop-page';

/**
 * A signed-in reader's holdings, kept: add one, change it, remove it and import one. After each step the page is opened
 * again from nothing, so what it shows is what was saved and not what the screen remembered.
 * The reader, the share and the database are all made up (loop-rows.json, the stand-in for Supabase).
 */
test.beforeEach(startAgain);

const holding = (page: Page) => page.getByRole('region', { name: 'Holdings' }).getByRole('listitem').filter({ hasText: IDEA });

/** Holdings on a fresh visit, once the saved book has been read. */
async function openAgain(page: Page) {
  await page.goto('/holdings');
  await expect(page.getByRole('heading', { name: 'Your holdings' })).toBeVisible();
  await expect(page.getByText('Reading your holdings…')).toHaveCount(0);
}

/**
 * Presses a button that saves, and waits for what the page asks for next: itself again, with the change in it. Leaving
 * before that answer is in makes Safari's engine call it failed, and Next.js then opens the page a second time by itself.
 */
async function pressAndSettle(page: Page, button: Locator, said: string) {
  const readAgain = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === '/holdings' && url.searchParams.has('_rsc') && !response.request().headers()['next-router-prefetch'];
  });
  await button.click();
  await expect(page.getByText(said)).toBeVisible();
  await (await readAgain).finished();
}

/** The one holding with its Edit and Remove showing. */
async function openTheHolding(page: Page, shares: string) {
  await expect(holding(page)).toHaveCount(1);
  await expect(holding(page)).toContainText(`${shares} shares`);
  const details = holding(page).getByRole('button', { name: `${IDEA} details` });
  await started(details);
  await details.click();
  await expect(holding(page).getByRole('button', { name: `Edit ${IDEA}` })).toBeVisible();
}

test('a holding added, changed and removed is still so after the page is opened again', async ({ page }) => {
  await signIn(page, DOLLARS);
  await openAgain(page);
  await expect(page.getByText('No holdings yet.')).toBeVisible();

  // Add.
  const add = page.getByRole('button', { name: 'Add holding' });
  await started(add);
  await add.click();
  await expect(page.getByRole('heading', { name: 'Add holding' })).toBeVisible();
  await page.locator('input[name="symbol"]').fill(IDEA);
  await page.locator('input[name="symbol"]').press('Escape');
  await page.locator('input[name="quantity"]').fill('5');
  await page.locator('input[name="averageBuyPrice"]').fill('80');
  await pressAndSettle(page, page.getByRole('button', { name: 'Add holding' }), `Saved ${IDEA}.`);
  await openAgain(page);
  await openTheHolding(page, '5');

  // Change.
  await holding(page).getByRole('button', { name: `Edit ${IDEA}` }).click();
  await expect(page.getByRole('heading', { name: `Edit ${IDEA}` })).toBeVisible();
  const quantity = page.locator('input[name="quantity"]');
  await expect(quantity).toHaveValue('5');
  await quantity.fill('7');
  await pressAndSettle(page, page.getByRole('button', { name: 'Save', exact: true }), `Saved ${IDEA}.`);
  await openAgain(page);
  await openTheHolding(page, '7');

  // Remove.
  await holding(page).getByRole('button', { name: `Remove ${IDEA}` }).click();
  await expect(page.getByRole('heading', { name: `Remove ${IDEA}?` })).toBeVisible();
  await pressAndSettle(page, page.getByRole('button', { name: `Remove ${IDEA}`, exact: true }), `Removed ${IDEA}.`);
  await openAgain(page);
  await expect(page.getByText('No holdings yet.')).toBeVisible();
  await expect(holding(page)).toHaveCount(0);
  await expectNoCrash(page);
});

/**
 * Reading a broker's file has its own browser test (tests/e2e/broker-import.e2e.ts). Here the signed-in page sends the
 * import address what that screen sends once a file is read, and the holding is looked for on a fresh visit.
 */
test('an imported holding is there after the page is opened again, and importing it twice leaves one', async ({ page }) => {
  await signIn(page, DOLLARS);
  await openAgain(page);
  await expect(page.getByText('No holdings yet.')).toBeVisible();

  const importIt = () =>
    page.evaluate(async (symbol) => {
      const response = await fetch('/api/portfolio/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ holdings: [{ symbol, quantity: 12, averageBuyPrice: 75, brokerageFee: 0, purchaseDate: '2026-11-03' }], ifHeld: 'skip', replace: [] }),
      });
      return { status: response.status, answer: (await response.json()) as { ok?: boolean; added?: number; held?: string[]; failed?: unknown[] } };
    }, IDEA);

  expect(await importIt()).toMatchObject({ status: 200, answer: { ok: true, added: 1, held: [], failed: [] } });
  await openAgain(page);
  await openTheHolding(page, '12');
  await expect(holding(page).getByText('Bought 3 Nov 2026')).toBeVisible();

  // The same file again: the name is already held, so it is left alone.
  expect(await importIt()).toMatchObject({ status: 200, answer: { ok: true, added: 0, held: [IDEA] } });
  await openAgain(page);
  await expect(holding(page)).toHaveCount(1);
  await expect(holding(page)).toContainText('12 shares');
  await expectNoCrash(page);
});
