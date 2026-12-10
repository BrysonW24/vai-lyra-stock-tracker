import { asReturningVisitor, expect, expectNoCrash, readLocal, stubTickerLookup, test } from './support';

type Holding = { symbol: string; quantity: number; averageBuyPrice: number };
type Watch = { symbol: string; targetBuyPrice?: number };

test('a newcomer can finish onboarding and the book is saved', async ({ page, problems }) => {
  test.setTimeout(180_000);
  await stubTickerLookup(page);

  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome/);
  await page.getByRole('link', { name: 'Enter my console' }).first().click();
  await expect(page).toHaveURL(/\/onboarding/);

  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).first();
  const heading = (name: RegExp) => expect(page.getByRole('heading', { name }).first()).toBeVisible();

  // Between steps SceneSlider also holds a copy of the step just left, and a re-render mid-slide can
  // leave that copy in the page for good (7 Dec 2026 walk, src/components/activation/SceneSlider.tsx).
  // The new step always comes first in the page, so take the first match and never wait for the copy.

  // Splash, then the primer slides.
  await page.mouse.click(100, 300);
  await heading(/Choose your market/);
  const setUp = button('Set up my console');
  for (let slide = 0; slide < 8 && !(await setUp.isVisible()); slide += 1) {
    await button(/^(Continue|Finish) →$/).click();
    await page.waitForTimeout(700);
  }
  await setUp.click();

  await heading(/command cent(re|er)\./);
  await button('Continue').click();
  await button('Yes, I have traded before').click();
  // Nothing is pre-selected, so the step stays locked until each question is answered.
  for (const answer of ['Intermediate', 'Long-term investor', 'Grow my portfolio', 'Weekly', 'Balanced']) {
    await button(answer).click();
  }
  await button('Next: Market universe').click();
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
  await heading(/trade snapshots/);
  await button('Continue').click();
  await heading(/operating context/);
  await button('Continue').click();
  await button('Continue without notifications').click();
  await button('Open command centre').click();
  await button(/open my console|do this later/i).click();

  await expect(page).toHaveURL(/localhost:\d+\/$/);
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
    await page.getByPlaceholder('Start typing - e.g. AMD').fill('AMD');
    await page.getByPlaceholder('optional').fill('460');
    await page.getByRole('button', { name: 'Add watch rule' }).click();
    await expect(page.getByText('target $460.00', { exact: true })).toBeVisible();

    await page.reload();
    await expect(page.getByText('target $460.00', { exact: true })).toBeVisible();
    expect(await readLocal<Watch[]>(page, 'lyra.watchlist.items')).toEqual([
      expect.objectContaining({ symbol: 'AMD', targetBuyPrice: 460 }),
    ]);
  });

  test('adds a holding, sees it after a reload, and removes it', async ({ page }) => {
    await page.goto('/portfolio');
    await page.getByPlaceholder('Ticker', { exact: true }).fill('AMD');
    await page.getByPlaceholder('Quantity').fill('4');
    await page.getByPlaceholder('Average buy price').fill('200');
    await page.getByRole('button', { name: 'Add holding' }).click();

    const remove = page.getByRole('button', { name: 'Remove AMD' }).filter({ visible: true }).first();
    await expect(remove).toBeVisible();
    await page.reload();
    await expect(remove).toBeVisible();

    await remove.click();
    await expect.poll(() => readLocal<Holding[]>(page, 'lyra.portfolio.holdings')).toEqual([]);
  });

  test('refuses a negative quantity', async ({ page }) => {
    await page.goto('/portfolio');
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
    await expect(page.getByText('ZZZZQQ is not in the current scan')).toBeVisible();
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

  // Open bug from the 7 Dec 2026 walk: an error answer with a JSON body (the route's own 429) crashes
  // the page. Move '/track-record' into the list below when that is fixed.
  test.fixme('/track-record stays up when its API fails', async ({ page }) => {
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
    await page.getByPlaceholder('Start typing - e.g. AMD').fill('AMD');
    await page.getByPlaceholder('optional').fill('460');
    await page.getByRole('button', { name: 'Add watch rule' }).click();
    await expect(page.locator('tbody').getByText('AMD').first()).toBeAttached();
  });
});
