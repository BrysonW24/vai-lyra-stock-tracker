import { asReturningVisitor, expect, expectNoCrash, readLocal, stubTickerLookup, test } from './support';

type Holding = { symbol: string; quantity: number; averageBuyPrice: number };
type Watch = { symbol: string; targetBuyPrice?: number };

test('a newcomer can finish onboarding and the book is saved', async ({ page, problems }) => {
  test.setTimeout(180_000);
  await stubTickerLookup(page);

  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome/);
  await page.getByRole('link', { name: 'Set up Lyra' }).first().click();
  await expect(page).toHaveURL(/\/onboarding/);

  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).first();
  const heading = (name: RegExp) => expect(page.getByRole('heading', { name }).first()).toBeVisible();

  // Between steps SceneSlider also holds a copy of the step just left, and a re-render mid-slide can
  // leave that copy in the page for good (7 Dec 2026 walk, src/components/activation/SceneSlider.tsx).
  // The new step always comes first in the page, so take the first match and never wait for the copy.

  // Rows 514, 523, 451: setup opens on the first question. No splash, tour or path picker.
  await button('Yes, I have traded before').click();
  // Nothing is pre-selected, so the step stays locked until each question is answered.
  for (const answer of ['Intermediate', 'Long-term investor', 'Grow my portfolio', 'Weekly', 'Balanced']) {
    await button(answer).click();
  }
  await button('Continue').click();
  await heading(/market universe/);
  await button('Continue').click();

  const search = page.getByPlaceholder(/Search or type a ticker/).first();
  await heading(/Add your watchlist/);
  await search.fill('AMD');
  await button('Add').click();
  await expect(page.getByRole('button', { name: /AMD/ }).first()).toBeVisible();
  await button('Continue').click();

  await heading(/Add your holdings/);
  await search.fill('NVDA');
  await button('Add').click();
  await page.getByPlaceholder('Qty').fill('10');
  await page.getByPlaceholder('Avg buy price').fill('100');
  await button('Continue').click();

  await heading(/Choose your trading strategy/);
  await button('Continue').click();
  await heading(/Your money \(optional\)/);
  await expect(page.getByText('Setup · 6/6').first()).toBeVisible();
  await button('Continue').click();
  // Capital is Solo's last question: there is no unavailable Alerts step.
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(page.getByRole('heading', { name: /Review your notification options/ })).toHaveCount(0);
  expect(await readLocal<Holding[]>(page, 'lyra.portfolio.holdings')).toEqual([
    expect.objectContaining({ symbol: 'NVDA', quantity: 10, averageBuyPrice: 100 }),
  ]);
  expect(await readLocal<Watch[]>(page, 'lyra.watchlist.items')).toEqual([
    expect.objectContaining({ symbol: 'AMD' }),
  ]);
  await expectNoCrash(page);
  expect(problems).toEqual([]);
});

test.describe('someone already set up', () => {
  test.beforeEach(async ({ page }) => {
    await asReturningVisitor(page);
    await stubTickerLookup(page);
  });

  test('adds a watch rule that survives a reload', async ({ page }) => {
    await page.goto('/watchlist');
    // The boxes show "Ticker" and "Price level"; their labels are kept for screen readers.
    await page.locator('#watch-rule').getByLabel('Ticker', { exact: true }).fill('AMD');
    await page.locator('#watch-rule').getByLabel(/^Price level/).fill('460');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    // The row names the level in its rule ("at or under your $460.00 level") and, once the price is read, in the bar.
    const row = page.locator('[data-watch-list] > li', { hasText: 'AMD' });
    const level = /(target|your) \$460\.00/;
    await expect(row).toContainText(level);

    await page.reload();
    await expect(row).toContainText(level);
    expect(await readLocal<Watch[]>(page, 'lyra.watchlist.items')).toEqual([
      expect.objectContaining({ symbol: 'AMD', targetBuyPrice: 460 }),
    ]);
  });

  test('adds a holding, sees it after a reload, and removes it', async ({ page }) => {
    await page.goto('/portfolio');
    await page.getByRole('button', { name: 'Add holding' }).click();
    await page.getByPlaceholder('Ticker', { exact: true }).fill('AMD');
    await page.getByPlaceholder('Quantity').fill('4');
    await page.getByPlaceholder('Average buy price').fill('200');
    await page.getByRole('button', { name: 'Add holding' }).click();

    const remove = page.getByRole('button', { name: 'Remove AMD' }).filter({ visible: true }).first();
    // On a phone, Remove sits behind the holding's More.
    const openMore = () => page.locator('[data-view="list"] > li').filter({ hasText: 'AMD' }).locator('summary').click();
    await openMore();
    await expect(remove).toBeVisible();
    await page.reload();
    await openMore();
    await expect(remove).toBeVisible();

    await remove.click();
    await expect.poll(() => readLocal<Holding[]>(page, 'lyra.portfolio.holdings')).toEqual([]);
  });

  test('refuses a negative quantity', async ({ page }) => {
    await page.goto('/portfolio');
    await page.getByRole('button', { name: 'Add holding' }).click();
    await page.getByPlaceholder('Ticker', { exact: true }).fill('AMD');
    await page.getByPlaceholder('Quantity').fill('-5');
    await page.getByPlaceholder('Average buy price').fill('200');
    await page.getByRole('button', { name: 'Add holding' }).click();
    await page.waitForTimeout(1000);
    expect((await readLocal<Holding[]>(page, 'lyra.portfolio.holdings')) ?? []).toEqual([]);
  });

  test('opens a ticker and says so honestly for one it does not scan', async ({ page }) => {
    await page.goto('/tickers/NVDA');
    // The indicator detail sits under "More detail": closed on arrival, one tap to open.
    await expect(page.getByText(/current metrics/i)).toBeHidden();
    await page.getByTestId('ticker-more').locator('summary').click();
    await expect(page.getByText(/current metrics/i)).toBeVisible();
    await page.goto('/tickers/ZZZZQQ');
    await expect(page.getByRole('heading', { name: "We don't cover ZZZZQQ yet" })).toBeVisible();
    await expectNoCrash(page);
  });

  test('saves a ticker to the research queue', async ({ page }) => {
    await page.goto('/tickers/AMD');
    await page.getByTitle('Save to your research queue').first().click();
    await page.goto('/saved');
    await expect(page.getByRole('button', { name: 'Remove AMD' })).toBeVisible();
  });

  test('opens the briefing and updates with nothing published', async ({ page, problems }) => {
    await page.goto('/briefing');
    await expect(page.getByText(/AI briefing/i).first()).toBeVisible();
    await page.goto('/updates');
    await expect(page.getByRole('heading', { name: /updates/i }).first()).toBeVisible();
    await expectNoCrash(page);
    expect(problems).toEqual([]);
  });

  test('/track-record stays up when its API fails', async ({ page }) => {
    await page.route('**/api/track-record*', (r) => r.fulfill({ status: 429, json: { ok: false } }));
    await page.goto('/track-record');
    await expect(page.getByText('Could not load the track record right now.')).toBeVisible();
    await expectNoCrash(page);
  });

  for (const [route, api] of [
    ['/trades', '**/api/trades*'],
    ['/paper-bot', '**/api/trading/**'],
  ] as const) {
    test(`${route} stays up when its API fails`, async ({ page }) => {
      await page.route(api, (r) => r.fulfill({ status: 500, json: { ok: false } }));
      await page.goto(route);
      await page.waitForTimeout(1500);
      await expectNoCrash(page);
      await expect(page.locator('main')).not.toBeEmpty();
    });
  }

  test('calculators answer for the inputs on screen, not the previous ones', async ({ page }) => {
    await page.goto('/calculators');
    await page.getByRole('button', { name: 'Position Size' }).click();
    // Each figure has a box to type in, named by its label; the slider beside it is "<label> slider".
    await page.getByLabel('Risk % per Trade', { exact: true }).fill('2');
    // $50,000 account, 2% risk, $5 stop distance = 200 shares (fixed in v0.146.0), shown as whole shares.
    await expect(page.getByText('Shares', { exact: true }).locator('xpath=following-sibling::p[1]')).toHaveText('200');
  });

  test('a Solo watch rule appears in the watchlist triggers table', async ({ page }) => {
    await page.goto('/watchlist');
    // The boxes show "Ticker" and "Price level"; their labels are kept for screen readers.
    await page.locator('#watch-rule').getByLabel('Ticker', { exact: true }).fill('AMD');
    await page.locator('#watch-rule').getByLabel(/^Price level/).fill('460');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.locator('tbody').getByText('AMD').first()).toBeAttached();
  });
});
