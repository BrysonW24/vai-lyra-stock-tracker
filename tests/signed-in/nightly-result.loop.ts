import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Page } from '@playwright/test';
import { LATER } from '../../playwright.loop.config';
import { STAND_IN } from '../../playwright.signed-in.config';
import { expect, expectNoCrash, test } from '../e2e/support';
import { FOLLOWER, pictures, signIn, startAgain, started } from './loop-page';

/**
 * Lyra works out a pretend trade's result itself. Five pretend buys are made in the browser on Wed 23 Dec, each at
 * US$50.05 with a target of US$55 and a stop of US$45. The nightly job then runs for real on Wed 6 Jan, on made-up
 * daily prices (nightly-job.py, nightly-prices.json), and Track Record is opened that evening. One trade reaches its
 * target, one its stop and one neither. Two have a day with no price. Where that is a day before the fifth, the fifth
 * day's own close still gives the real result; where it is the fifth day itself, the result is not read yet. A stop or
 * target needs every day, so for both Lyra speaks only for the days before the missing one.
 * No result here is in a sample row: every one was worked out by the job.
 */
const TRADES = ['TGTQ', 'STPQ', 'NTHQ', 'GAPQ', 'DUEQ'];

async function buy(page: Page, symbol: string) {
  await page.goto(`/tickers/${symbol}`);
  const tryIt = page.getByRole('button', { name: 'Try it with pretend money' }).first();
  await started(tryIt);
  await tryIt.click();
  const sheet = page.getByRole('dialog', { name: 'Try it with pretend money' });
  await sheet.getByRole('textbox', { name: 'Stop (US$)' }).fill('45');
  await sheet.getByRole('textbox', { name: 'Target (US$)' }).fill('55');
  await sheet.getByRole('button', { name: /^Buy \d+ with pretend money$/ }).click();
  await expect(sheet.getByText(new RegExp(`^\\d+ ${symbol} bought with pretend money$`))).toBeVisible();
}

type Kept = Record<string, unknown> & { symbol: string };
async function kept(): Promise<Kept[]> {
  return (await fetch(`${STAND_IN}/rest/v1/paper_trade_ideas?select=*&user_id=eq.${FOLLOWER.id}&order=bought_at.asc`)).json();
}

/** The job as the nightly workflow starts it, with this machine's stand-in for its database and no other setting. */
async function runTheNightlyJob() {
  const { PATH, HOME, LD_LIBRARY_PATH } = process.env;
  await promisify(execFile)('python3', [join(__dirname, 'nightly-job.py')], {
    env: { NODE_ENV: 'test', PATH, HOME, LD_LIBRARY_PATH, SUPABASE_URL: STAND_IN, SUPABASE_SERVICE_ROLE_KEY: 'sample.service.key' },
    timeout: 60_000,
  });
}

const row = (page: Page, symbol: string) =>
  page.locator('#pretend-trades').getByRole('list', { name: 'Your pretend trades, newest first' }).locator(':scope > li').filter({ hasText: symbol });

/** Opens one trade and gives the line that starts with `name`, such as its target. */
async function open(page: Page, symbol: string) {
  await row(page, symbol).getByRole('button', { name: `${symbol} details` }).click();
  const lines = row(page, symbol).getByRole('list', { name: `${symbol} pretend trade` }).getByRole('listitem');
  await expect(lines.first()).toBeVisible();
  return (name: string) => lines.filter({ hasText: new RegExp(`^${name}`) });
}

test.beforeEach(startAgain);

test('signed in: the nightly job works out five pretend trades, and Track Record says what it found', async ({ page }, info) => {
  await signIn(page, FOLLOWER);

  await test.step('five pretend buys, none with a result', async () => {
    for (const symbol of TRADES) await buy(page, symbol);
    const rows = await kept();
    expect(rows.map(({ symbol }) => symbol)).toEqual(TRADES);
    for (const each of rows) {
      expect(each).toMatchObject({ entry_price: 50.05, stop_price: 45, target_price: 55, index_symbol: 'QQQ', index_entry_price: 620 });
      expect(each).toMatchObject({ return_5d: null, index_return_5d: null, stop_reached_on: null, target_reached_on: null, levels_checked_to: null });
    }
  });

  await test.step('the nightly job runs, and Track Record is opened that evening', async () => {
    await runTheNightlyJob();
    await page.clock.setFixedTime(new Date(LATER.at));
    await page.goto(`${LATER.url}/track-record#pretend-trades`);
    await expect(page.locator('#pretend-trades').getByText('5 ideas kept')).toBeVisible();
    await started(row(page, 'TGTQ').getByRole('button', { name: 'TGTQ details' }));
    await pictures(page, info, 'nightly-result');
  });

  await test.step('one reached its target, on the first day it did', async () => {
    await expect(row(page, 'TGTQ')).toContainText('5 days from 23 Dec');
    await expect(row(page, 'TGTQ')).toContainText('+8.4%');
    await expect(row(page, 'TGTQ')).toContainText('Index +1.0%');
    const line = await open(page, 'TGTQ');
    await expect(line('Target')).toContainText('Target US$55.00Reached 29 Dec');
    await expect(line('Stop')).toContainText('Stop US$45.00Not reached by 5 Jan');
  });

  await test.step('one reached its stop, though it closed above it', async () => {
    await expect(row(page, 'STPQ')).toContainText('-7.3%');
    await expect(row(page, 'STPQ')).toContainText('Index +1.0%');
    const line = await open(page, 'STPQ');
    await expect(line('Target')).toContainText('Target US$55.00Not reached by 5 Jan');
    await expect(line('Stop')).toContainText('Stop US$45.00Reached 30 Dec');
  });

  await test.step('one reached neither, and the day still trading is not counted', async () => {
    await expect(row(page, 'NTHQ')).toContainText('+2.4%');
    await expect(row(page, 'NTHQ')).toContainText('Index +1.0%');
    const line = await open(page, 'NTHQ');
    await expect(line('Target')).toContainText('Target US$55.00Not reached by 5 Jan');
    await expect(line('Stop')).toContainText('Stop US$45.00Not reached by 5 Jan');
  });

  await test.step('one has a day before the fifth with no price: the fifth day still gives its real result', async () => {
    // 29 Dec is missing. The fifth trading day is 31 Dec, at 55.50. Counting only the days read would use 4 Jan, and say +11.5%.
    await expect(row(page, 'GAPQ')).toContainText('5 days from 23 Dec');
    await expect(row(page, 'GAPQ'), 'the result is not from the fifth trading day').toContainText('+10.9%');
    await expect(row(page, 'GAPQ')).toContainText('Index +1.0%');
    // Its target was touched on 30 Dec, after the day that could not be read, so Lyra can only speak for 28 Dec.
    const line = await open(page, 'GAPQ');
    await expect(line('Target')).toContainText('Target US$55.00Not reached by 28 Dec');
    await expect(line('Stop')).toContainText('Stop US$45.00Not reached by 28 Dec');
  });

  await test.step('one has no price on the fifth day itself: it says so, and no later day stands in for it', async () => {
    await expect(row(page, 'DUEQ'), 'a result was given with the fifth day missing').toContainText('5-day result not read yet');
    await expect(row(page, 'DUEQ')).not.toContainText('%');
    const line = await open(page, 'DUEQ');
    await expect(line('After 5 days')).toContainText('Not read yet');
    // Its target was touched on 4 Jan, after the missing day.
    await expect(line('Target')).toContainText('Target US$55.00Not reached by 30 Dec');
    await expect(line('Stop')).toContainText('Stop US$45.00Not reached by 30 Dec');
    await pictures(page, info, 'nightly-result-missing-days');
  });

  await test.step('the counts add up, with the unread one in neither side', async () => {
    const mine = page.locator('#pretend-trades');
    await expect(mine.getByText('3 ahead, 1 behind')).toBeVisible();
    await expect(mine.getByText('Of 5 ideas you have kept. One has no result yet.')).toBeVisible();
    await expectNoCrash(page);
  });
});
