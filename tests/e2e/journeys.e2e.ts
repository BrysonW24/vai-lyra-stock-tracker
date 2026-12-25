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

  const main = page.getByRole('main');
  const button = (name: string) => main.getByRole('button', { name, exact: true });
  const heading = (name: RegExp) => expect(main.getByRole('heading', { level: 1, name })).toBeFocused();
  const progress = main.getByRole('progressbar', { name: 'Question' });
  const search = main.getByRole('textbox', { name: 'Ticker or company name' });

  // A keyboard user can explore the choices without committing one or advancing.
  await heading(/How experienced are you/);
  await expect(progress).toHaveAttribute('aria-valuemax', '8');
  const experience = main.getByRole('radiogroup', { name: /How experienced are you/ });
  await expect(experience.getByRole('radio', { checked: true })).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(experience.getByRole('radio', { name: /^New to this/ })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(experience.getByRole('radio', { name: 'Intermediate' })).toBeFocused();
  await expect(experience.getByRole('radio', { checked: true })).toHaveCount(0);
  await page.keyboard.press('Enter');
  await heading(/What is your style/);
  await button('Back').click();
  await expect(experience.getByRole('radio', { name: 'Intermediate' })).toBeChecked();
  await experience.getByRole('radio', { name: 'Intermediate' }).click();
  for (const answer of [/^Long-term investor/, /^Grow my portfolio/, /^Weekly$/, /^Balanced/]) {
    await expect(main.getByRole('radio', { checked: true })).toHaveCount(0);
    await main.getByRole('radio', { name: answer }).click();
  }
  await heading(/Which company sizes/);
  const mega = main.getByRole('checkbox', { name: /^Mega/ });
  const small = main.getByRole('checkbox', { name: /^Small/ });
  await mega.click();
  await small.click();
  await expect(mega).toBeChecked();
  await expect(small).toBeChecked();
  await button('Continue').click();

  await heading(/What will you watch/);
  await search.fill('AMD');
  await button('Add').click();
  await expect(button('Remove AMD')).toBeVisible();
  await button('Continue').click();

  await heading(/What do you own/);
  await expect(progress).toHaveAttribute('aria-valuenow', '8');
  await search.fill('NVDA');
  await button('Add').click();
  const quantity = main.getByRole('textbox', { name: 'Shares of NVDA' });
  const price = main.getByRole('textbox', { name: 'Average price paid for NVDA' });
  await quantity.fill('0');
  await button('Finish').click();
  await expect(main.getByRole('alert')).toContainText('Enter how many shares you hold');
  await expect(quantity).toHaveValue('0');
  await quantity.fill('10');
  await price.fill('-100');
  await button('Finish').click();
  await expect(main.getByRole('alert')).toContainText('needs a positive price or a blank box');
  await expect(price).toHaveValue('-100');
  expect(await readLocal<Holding[]>(page, 'lyra.portfolio.holdings') ?? []).toEqual([]);
  await price.fill('100');
  await button('Finish').click();

  // Solo explains the account-only channels without asking the reader to subscribe.
  await heading(/Solo cannot message you/);
  await expect(button('Skip')).toHaveCount(0);
  await expect(main.getByRole('switch')).toHaveCount(0);
  await button('Finish').click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(page.getByRole('heading', { name: /Review your notification options/ })).toHaveCount(0);
  const summary = await readLocal<{ skipped: string[] }>(page, 'lyra.onboarding.summary');
  expect(summary).toMatchObject({ onboarded: true, experienceLevel: 'intermediate', riskComfort: 'balanced' });
  expect(summary?.skipped).toEqual(expect.arrayContaining(['strategy', 'capital']));
  expect(summary).not.toHaveProperty('capital');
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
    // The compact gap bar formats a whole-dollar level without the cents.
    const row = page.locator('[data-watch-list] > li', { hasText: 'AMD' });
    const level = /your US\$460 level/;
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
    const openHolding = () => page.getByRole('button', { name: 'AMD details', exact: true }).click();
    await openHolding();
    await expect(remove).toBeVisible();
    await page.reload();
    await openHolding();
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
    // The indicator detail is one tap down, on More about (the who row opens it): shut there until its row is tapped.
    await expect(page.getByText(/current metrics/i)).toHaveCount(0);
    await page.getByTestId('ticker-who').click();
    await expect(page).toHaveURL(/\/tickers\/NVDA\/more/);
    await expect(page.getByText(/current metrics/i)).toHaveCount(0);
    await page.getByTestId('more-row-metrics').getByRole('link').first().click();
    await expect(page.getByText(/current metrics/i)).toBeVisible();
    await page.goto('/tickers/ZZZZQQ');
    // Which of the two the page says depends on the price source answering this runner, so the check holds for
    // both: it has nothing under the symbol, or it did not answer and the page claims no more than no score. The
    // split itself is proven where the source is stood in for (quote.test.ts, the page test, ticker-not-scored).
    await expect(page.getByRole('heading', { name: 'ZZZZQQ', exact: true })).toBeVisible();
    await expect(page.getByText(/No market listing found for ZZZZQQ|Lyra has no score, RSI or chart for ZZZZQQ\./)).toBeVisible();
    await expectNoCrash(page);
  });

  test('saves a ticker to the research queue', async ({ page }) => {
    await page.goto('/tickers/AMD');
    // Save lives on More about: the who row opens it, so Save is two taps from the name's page.
    await page.getByTestId('ticker-who').click();
    await expect(page).toHaveURL(/\/tickers\/AMD\/more$/);
    const save = page.getByRole('button', { name: 'Save for research' });
    await save.click();
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    await page.goto('/saved');
    await page.getByRole('button', { name: 'AMD details' }).click();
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
    await expect(page.getByText('Could not load the track record.')).toBeVisible();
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
    // Each figure has a box to type in, named by its label.
    await page.getByLabel('Risk % a trade', { exact: true }).fill('2');
    // $50,000 account, 2% risk: $1,000. Buy at $100, stop at $95. 174 shares lose $870, $34.80 of brokerage and
    // $90.48 of slip: $995.28. 175 would lose $1,001. (The old inputs would still say 87.)
    await expect(page.getByRole('region', { name: 'Answer', exact: true }).getByText('174', { exact: true })).toBeVisible();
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
