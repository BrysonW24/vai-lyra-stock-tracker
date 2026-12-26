import type { Page } from '@playwright/test';
import { STAND_IN } from '../../playwright.signed-in.config';
import { expect, expectNoCrash, test } from '../e2e/support';
import { IDEA, pictures, signIn, startAgain, started } from './loop-page';

/**
 * The goal's second line, walked in a browser: set a goal, see an idea with its evidence and its risk, try it with
 * pretend money in two taps, then see a result in Track Record. The trade made here cannot have a result on the day
 * it is made, so the reader also has one finished trade, made up in loop-rows.json with its result already in it, and
 * that is what the last step reads. nightly-result.loop.ts is where Lyra works out a result itself.
 */
/** Every pretend trade the stand-in holds, whoever made it. */
async function tradesKept(): Promise<string[]> {
  const rows = (await (await fetch(`${STAND_IN}/rest/v1/paper_trade_ideas?select=*`)).json()) as Array<{ symbol: string }>;
  return rows.map((row) => row.symbol);
}

/** Home lists the idea, and a tap opens the stock, which gives the reasons for it. */
async function openTheIdea(page: Page) {
  const row = page.locator(`a[href="/tickers/${IDEA}"]:visible`).first();
  await expect(row).toBeVisible();
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/tickers/${IDEA}$`));
  await expect(page.getByRole('list', { name: 'Reasons' }).first().getByRole('listitem').first()).toBeVisible();
}

const goalBox = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const tryIt = (page: Page) => page.getByRole('button', { name: 'Try it with pretend money' }).first();
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Try it with pretend money' });

test.beforeEach(startAgain);

test('signed in: a goal, an idea, two taps and a result', async ({ page }, info) => {
  await signIn(page);

  await test.step('set a goal, and it is still there on the next visit', async () => {
    await page.goto('/?goal=1');
    const goal = page.locator('#goal');
    await goal.getByRole('link', { name: 'Set a goal' }).click();
    await expect(page).toHaveURL(/\/goal\/set$/);
    // What they have now is filled in from their own cash.
    await expect(goalBox(page, 'Have now')).toHaveValue('A$10,000');
    await goalBox(page, 'Target').fill('50000');
    await goalBox(page, 'By').fill('Jun 2032');
    await goalBox(page, 'Add each month').fill('500');
    // The growth it needs, before it is saved: A$43,000 put in by then leaves A$7,000 to grow.
    await expect(page.getByRole('region', { name: 'What it needs' }).getByText('4.5% a year', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Save goal' }).click();
    await expect(goal.getByText(/^Towards .*50,000$/)).toBeVisible();
    // A reader who has set a goal and never chose has this card on Home already, so there is nothing to press.
    await expect(goal.getByRole('button', { name: 'Show it on Home' })).toHaveCount(0);
    await page.goto('/');
    await expect(page.locator('[data-home-widgets] [data-widget="goal-cockpit"]').getByText(/^Towards .*50,000$/)).toBeVisible();
  });

  await test.step('see an idea with its evidence', () => openTheIdea(page));

  await test.step('two taps, with the risk in sight before the second', async () => {
    await tryIt(page).scrollIntoViewIfNeeded();
    await pictures(page, info, 'stock-page');
    await tryIt(page).click();
    await expect(sheet(page).getByText('What could go wrong')).toBeVisible();
    await expect(sheet(page).getByText(/^Its biggest fall in the past year was \d+(\.\d)?%, November to December\.$/)).toBeVisible();
    await pictures(page, info, 'stock-page-sheet');
    // A$1,000 is picked already. At US$84.10 and 1.5385 it buys 7, costs included.
    await sheet(page).getByRole('button', { name: 'Buy 7 with pretend money' }).click();
    await expect(sheet(page).getByText(`7 ${IDEA} bought with pretend money`)).toBeVisible();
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

/** Every pretend trade the stand-in holds, with where each was started. */
async function tradesWithPlace(): Promise<Array<{ paper_trade_id: string; symbol: string; came_from: string | null }>> {
  return (await (await fetch(`${STAND_IN}/rest/v1/paper_trade_ideas?select=*`)).json()) as Array<{ paper_trade_id: string; symbol: string; came_from: string | null }>;
}

/**
 * The founder's goal 2, word for word: from Home's goal card, the idea is tried with pretend money in two taps, and
 * "Did it pay?" says it was tried from the goal card. The walk above reaches the same sheet from the stock page; this
 * one presses the goal card's own button, which nothing else walks.
 */
test('signed in: the goal card\'s own idea, bought in two taps, and Did it pay names the goal card', async ({ page }, info) => {
  await signIn(page);

  await test.step('a saved goal puts one idea at the end of Home\'s goal card', async () => {
    await page.goto('/goal/set');
    await started(goalBox(page, 'Target'));
    await goalBox(page, 'Target').fill('50000');
    await goalBox(page, 'By').fill('Jun 2032');
    await goalBox(page, 'Add each month').fill('500');
    await page.getByRole('button', { name: 'Save goal' }).click();
    await expect(page.locator('#goal').getByText(/^Towards .*50,000$/)).toBeVisible();
    await page.goto('/');
  });

  const next = page.locator('[data-home-widgets] [data-widget="goal-cockpit"]').getByRole('region', { name: 'Next for your goal' });
  const press = next.getByRole('button', { name: 'Try it with pretend money' });

  await test.step('first tap, on the goal card: the sheet opens with the risk in sight', async () => {
    await expect(next).toContainText(IDEA);
    // The rule Test an idea uses chose it, and its risk is on the card before the button: US$97.60 on 23 Nov, US$84.10 now.
    await expect(next.locator('[data-goal-next-risk]')).toContainText('Down 14% in 30 days');
    // The card offers the trade itself, not a way to the stock page.
    await expect(next.getByRole('link', { name: /to try it with pretend money$/ })).toHaveCount(0);
    await press.scrollIntoViewIfNeeded();
    await pictures(page, info, 'goal-card-idea', { keepsLayout: true });
    await started(press);
    await press.click();
    await expect(page).toHaveURL(/\/$/);
    await expect(sheet(page).getByText('What could go wrong')).toBeVisible();
    await pictures(page, info, 'goal-card-sheet', { keepsLayout: true });
  });

  await test.step('second tap: bought with pretend money, and kept as started from the goal card', async () => {
    // A$1,000 is picked already. At US$84.10 and 1.5385 it buys 7, costs included.
    await sheet(page).getByRole('button', { name: 'Buy 7 with pretend money' }).click();
    await expect(sheet(page).getByText(`7 ${IDEA} bought with pretend money`)).toBeVisible();
    const kept = await tradesWithPlace();
    expect(kept.map((row) => row.symbol)).toEqual(['NVDA', IDEA]);
    expect(kept.find((row) => row.symbol === IDEA)?.came_from).toBe('goal_card');
  });

  await test.step('Did it pay names the goal card', async () => {
    const bought = (await tradesWithPlace()).find((row) => row.symbol === IDEA)!;
    await page.goto(`/track-record/trade/${bought.paper_trade_id}`);
    await expect(page.getByRole('heading', { name: 'Did it pay?' })).toBeVisible();
    await expect(page.getByText(/Tried from your goal card$/)).toBeVisible();
    await expectNoCrash(page);
  });
});

/** A slow phone: the page is there to type in while the app's own scripts are still on their way. */
async function typeEarly(page: Page, amount: string) {
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => { arrive = resolve; });
  await page.route('**/_next/static/**/*.js*', async (route) => {
    await arrived;
    await route.fallback();
  });
  await page.goto('/goal/set', { waitUntil: 'commit' });
  await goalBox(page, 'Target').fill(amount);
  await goalBox(page, 'By').fill('Jun 2032');
  arrive();
  await started(goalBox(page, 'Target'));
  // Both boxes keep what was typed: one must not put the other back.
  await expect(goalBox(page, 'Target')).toHaveValue(amount);
  await expect(goalBox(page, 'By')).toHaveValue('Jun 2032');
  await page.getByRole('button', { name: 'Save goal' }).click();
}

test('signed in: an amount typed before the app has started is kept, and saves', async ({ page }) => {
  await signIn(page);
  await typeEarly(page, '50000');
  await expect(page.locator('#goal').getByText(/^Towards .*50,000$/)).toBeVisible();
  // With a goal already saved, Save once put the old amount back without a word.
  await typeEarly(page, '60000');
  await expect(page.locator('#goal').getByText(/^Towards .*60,000$/)).toBeVisible();
});

test('Look around: the same idea and its evidence, and a plain ask to sign in before anything is kept', async ({ page }) => {
  await page.context().addCookies([{ name: 'lyra_demo', value: '1', domain: 'localhost', path: '/' }]);

  await page.goto('/?goal=1');
  await expect(page.locator('#goal').getByText('Sign in to set a goal').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show it on Home' })).toHaveCount(0);

  await openTheIdea(page);
  await tryIt(page).click();
  await expect(page.getByText('Sign in to keep a pretend trade.')).toBeVisible();
  expect(await tradesKept(), 'a visitor bought something').toEqual(['NVDA']);

  await page.goto('/track-record#pretend-trades');
  await expect(page.getByRole('heading', { name: 'How past signals did' }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('Your pretend trades')).toHaveCount(0);
  await expectNoCrash(page);
});
