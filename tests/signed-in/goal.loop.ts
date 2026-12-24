import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { STAND_IN } from '../../playwright.signed-in.config';
import { expect, expectNoCrash, test } from '../e2e/support';
// @ts-expect-error a plain Node file, loaded as it is before the app's server starts
import day from './fixed-day.cjs';

/**
 * The goal's second line, walked in a browser: set a goal, see an idea with its evidence and its risk, try it with
 * pretend money in two taps, then see a result in Track Record. The trade made here cannot have a result on the day
 * it is made, so the reader also has one finished trade, and its result is what the last step reads.
 */
type SampleUser = { id: string; email: string };
const { users: [READER] } = JSON.parse(readFileSync(join(__dirname, 'loop-rows.json'), 'utf8')) as { users: SampleUser[] };
const IDEA: string = day.IDEA;

/** The made-up session the stand-in reads back, as pictures.shots.ts makes it. */
async function signIn(page: Page) {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const access_token = `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: READER.id, role: 'authenticated', aud: 'authenticated', exp: 4102444800 })}.sample`;
  const session = { access_token, token_type: 'bearer', expires_in: 31536000, expires_at: 4102444800, refresh_token: `refresh-${READER.id}`, user: READER };
  await page.context().addCookies([{ name: 'sb-127-auth-token', value: `base64-${part(session)}`, domain: 'localhost', path: '/' }]);
}

/** Every pretend trade the stand-in holds, whoever made it. */
async function tradesKept(): Promise<string[]> {
  const rows = (await (await fetch(`${STAND_IN}/rest/v1/paper_trade_ideas?select=*`)).json()) as Array<{ symbol: string }>;
  return rows.map((row) => row.symbol);
}

/** Home lists the idea with its reasons, and a tap opens the stock, which gives the same evidence. */
async function openTheIdea(page: Page) {
  const row = page.locator(`a[href="/tickers/${IDEA}"]:visible`).first();
  await expect(row).toBeVisible();
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/tickers/${IDEA}$`));
  await expect(page.getByRole('list', { name: 'Reasons' }).first().getByRole('listitem').first()).toBeVisible();
}

/**
 * Plan is where the button is today. When lyra-stock-page's button lands on the stock page the idea is tried from
 * there, as drawn, and this step goes. Plan opens on the one scanned stock and brings its own number of shares.
 */
async function planTheIdea(page: Page) {
  await page.goto('/plan');
  await expect(page.getByText(IDEA, { exact: true }).first()).toBeVisible();
}

const tryIt = (page: Page) => page.getByRole('button', { name: 'Try it with pretend money' }).first();
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Try it with pretend money' });

test.beforeEach(async ({ page }) => {
  expect((await fetch(`${STAND_IN}/start-again`, { method: 'POST' })).ok).toBe(true);
  await page.clock.setFixedTime(new Date(day.STARTS_AT));
  // The first-visit tour would cover Home. It has its own tests.
  await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
});

test('signed in: a goal, an idea, two taps and a result', async ({ page }) => {
  await signIn(page);

  await test.step('set a goal, and it is still there on the next visit', async () => {
    await page.goto('/?goal=1');
    const goal = page.locator('#goal');
    await goal.getByLabel('Your goal amount').fill('50000');
    await goal.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(goal.getByText(/^Towards .*50,000$/)).toBeVisible();
    await page.goto('/');
    await expect(page.locator('#goal').getByText(/^Towards .*50,000$/)).toBeVisible();
  });

  await test.step('see an idea with its evidence', () => openTheIdea(page));

  await test.step('two taps, with the risk in sight before the second', async () => {
    await planTheIdea(page);
    await tryIt(page).click();
    await expect(sheet(page).getByText('What could go wrong')).toBeVisible();
    await expect(sheet(page).getByText(/^Its biggest fall in the past year was \d+(\.\d)?%\.$/)).toBeVisible();
    const buy = sheet(page).getByRole('button', { name: /^Buy \d+ with pretend money$/ });
    await expect(buy).toBeEnabled();
    const shares = /\d+/.exec((await buy.textContent()) ?? '')![0];
    await buy.click();
    await expect(sheet(page).getByText(`${shares} ${IDEA} bought with pretend money`)).toBeVisible();
    expect(await tradesKept()).toEqual(['NVDA', IDEA]);
  });

  await test.step('see the result in Track Record', async () => {
    await sheet(page).getByRole('link', { name: 'See it in Track Record' }).click();
    await expect(page).toHaveURL(/\/track-record#pretend-trades$/);
    const mine = page.locator('#pretend-trades');
    await expect(mine.getByText('2 ideas kept')).toBeVisible();
    await expect(mine.getByText('1 ahead, 0 behind')).toBeVisible();
    await expect(mine.getByText('Of 2 ideas you have kept. One has no result yet.')).toBeVisible();

    const rows = mine.getByRole('list', { name: 'Your pretend trades, newest first' }).locator(':scope > li');
    await expect(rows).toHaveCount(2);
    // The one just bought: the price paid and when its first result is due, never a result.
    await expect(rows.nth(0)).toContainText(IDEA);
    await expect(rows.nth(0)).toContainText('First result due 31 Dec');
    await expect(rows.nth(0)).not.toContainText('%');
    // The finished one: what it did after 20 trading days, beside the index over the same days.
    await expect(rows.nth(1)).toContainText('NVDA');
    await expect(rows.nth(1)).toContainText('20 days from 23 Nov');
    await expect(rows.nth(1)).toContainText('+4.2%');
    await expect(rows.nth(1)).toContainText('Index +3.1%');
    await expectNoCrash(page);
  });
});

test('Look around: the same idea, evidence and risk rules, and a plain ask to sign in before anything is kept', async ({ page }) => {
  await page.context().addCookies([{ name: 'lyra_demo', value: '1', domain: 'localhost', path: '/' }]);

  await page.goto('/?goal=1');
  await expect(page.locator('#goal').getByText('Sign in to set a goal').first()).toBeVisible();

  await openTheIdea(page);
  await planTheIdea(page);
  await tryIt(page).click();
  await expect(page.getByText('Sign in to keep a pretend trade.')).toBeVisible();
  expect(await tradesKept(), 'a visitor bought something').toEqual(['NVDA']);

  await page.goto('/track-record#pretend-trades');
  await expect(page.getByRole('heading', { name: 'How past signals did' }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('Your pretend trades')).toHaveCount(0);
  await expectNoCrash(page);
});
