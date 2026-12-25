import { FEW, serveFlags } from '../signed-in/flags-sample';
import type { Locator, Page } from '@playwright/test';
import { measureMobile, CONTROL_FLOOR_PX, TAP_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';
import { testScore, type ScoreTestRow } from '../../src/lib/score-test';
import { asReturningVisitor, expect, expectNoCrash, started, stubTickerLookup, test } from './support';

/**
 * The screens added from the rival comparison, each in a real browser with made-up data: the comparison with an
 * index fund, the check before a trade, the score against the market, a company's health and a typed price alert.
 * Each leaves a picture in import-shots, which CI keeps whether or not the run passes.
 */
const shot = (page: Page, name: string) => page.screenshot({ path: `import-shots/new-${name}.png`, fullPage: true });

/** The words as a reader sees them, in the run's own log, so the copy can be read without the picture. */
const read = async (name: string, box: Locator) => console.log(`[${name}]\n${await box.innerText()}`);

async function fits(page: Page) {
  const found = await page.evaluate(measureMobile, { textFloor: 11, tapFloor: TAP_FLOOR_PX, controlFloor: CONTROL_FLOOR_PX, bodyFloor: 14 });
  expect.soft(found.overflow, `sideways scroll: ${found.wide.join(' | ')}`).toBeLessThanOrEqual(0);
}

const DAY = 86_400_000;
const iso = (at: number) => new Date(at).toISOString().slice(0, 10);

async function openPortfolio(page: Page) {
  await asReturningVisitor(page);
  await stubTickerLookup(page);
  const bought = iso(Date.now() - 200 * DAY);
  await page.addInitScript((day) => {
    localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 80, purchaseDate: day }]));
  }, bought);
  const series = (last: number) => ({ dates: [iso(Date.now() - 260 * DAY), iso(Date.now() - 200 * DAY), iso(Date.now() - DAY)], closes: [98, 100, last] });
  await page.route('**/api/portfolio/frame', (route) => route.fulfill({ json: { audPerUsd: 1.5, rateSession: iso(Date.now() - DAY), indices: { USD: series(108), AUD: series(104) }, funds: { USD: series(110), AUD: series(106) } } }));
  await page.route('**/api/holdings/actions', (route) =>
    route.fulfill({ json: { actions: { NVDA: { currency: 'USD', dividends: [{ exDate: iso(Date.now() - 60 * DAY), amount: 0.5 }], splits: [], readAt: new Date().toISOString(), closes: {} } } } }));
  await page.goto('/portfolio');
}

test.describe('new screens on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('the portfolio says how it did against an index fund', async ({ page, problems }) => {
    await openPortfolio(page);
    await page.locator('summary').filter({ hasText: 'How your book is split' }).click();
    await expect(page.getByText(/points ahead of the S&P 500 fund \(SPY\)/).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText(/of dividends since/).filter({ visible: true }).first()).toBeVisible();
    await fits(page);
    await shot(page, '1-against-a-fund');
    await read('against a fund', page.getByRole('region', { name: 'Your portfolio as a whole' }));
    await expectNoCrash(page);
    expect(problems).toEqual([]);
  });

  test('a trade is checked before it is made', async ({ page }) => {
    await openPortfolio(page);
    await page.locator('summary').filter({ hasText: 'Check a trade first' }).click();
    await page.getByRole('button', { name: 'Selling', exact: true }).click();
    await page.getByLabel('Ticker', { exact: true }).last().fill('NVDA');
    await page.getByLabel('Shares', { exact: true }).last().fill('4');
    await page.getByLabel('Price per share', { exact: true }).last().fill('100');
    const facts = page.getByRole('region', { name: 'What this trade would do' });
    await expect(facts).toContainText('Gain after costs, before tax');
    // 4 bought at US$80 and sold at US$100 gain US$80. The A$7.56 to sell is US$5.04 at 1.5, which leaves US$74.96.
    await expect(facts).toContainText('US$74.96');
    await expect(facts).toContainText('You reach 12 months after');
    await fits(page);
    await shot(page, '2-check-a-trade');
    await read('check a trade', facts);
  });

  test('the track record sets the score against the market', async ({ page, problems }) => {
    await asReturningVisitor(page);
    const start = Date.now() - 260 * DAY;
    const rows: ScoreTestRow[] = Array.from({ length: 96 }, (_, i) => {
      const spell = i % 8;
      return {
        symbol: `N${i}`, signal_status: 'strong_setup', signal_candle_time: new Date(start + (spell * 28 + (i % 20)) * DAY).toISOString(),
        return_1d: 0.1, return_5d: 0.2, return_20d: 1 + (i % 5) - 2 + spell * 0.1, return_60d: null, scan_return_20d: 1.2, index_return_20d: 1.6,
      };
    });
    const horizons = ['1d', '5d', '20d', '60d'].map((horizon) => ({ horizon, n: 96, winRatePct: 50, avgReturnPct: 0.3, medianReturnPct: 0.2, bestPct: 9, worstPct: -8 }));
    await page.route('**/api/track-record', (route) =>
      route.fulfill({
        json: {
          ok: true, provenance: 'measured', totalOutcomes: 96, signalTypes: ['oversold_recovery'], window: { from: iso(start), to: iso(Date.now() - DAY) },
          groups: [{ signalStatus: 'strong_setup', totalRows: 96, oldest: iso(start), newest: iso(Date.now() - DAY), horizons }], scoreTest: testScore(rows),
        },
      }));
    await page.goto('/track-record');
    // The verdict card: the answer first, then both yardsticks.
    const against = page.getByRole('region', { name: 'Does the score beat simply holding?' });
    await expect(against).toContainText(/Too early to say|Not passed|Passed so far/);
    await expect(against).toContainText('Average scanned stock');
    await expect(against).toContainText('96 setups');
    await fits(page);
    await shot(page, '3-score-against-the-market');
    await read('score against the market', against);
    expect(problems).toEqual([]);
  });

  test('the track record draws whether stronger flags paid, and opens a band', async ({ page, problems }) => {
    await asReturningVisitor(page);
    await serveFlags(page, FEW);
    await page.goto('/track-record');
    const chart = page.getByRole('region', { name: 'Did stronger flags pay?' });
    await expect(chart).toContainText('3 of the 7 times');
    await expect(chart).toContainText('Too few for a bar yet');
    await expect(chart.locator('[data-band-bar]')).toHaveCount(2);
    await fits(page);
    await shot(page, '4-stronger-flags');
    await chart.getByRole('button', { name: /^85 to 89/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Scored 85 to 89, after 20 days' });
    await expect(sheet).toContainText('11 beat it, 13 did not.');
    await sheet.getByRole('button', { name: '20 more' }).click();
    await expect(sheet.getByRole('list', { name: 'Flags scored 85 to 89' }).getByRole('listitem')).toHaveCount(24);
    await fits(page);
    expect(problems).toEqual([]);
  });

  test('a typed price alert waits for Confirm, and needs an account to be saved', async ({ page }) => {
    await asReturningVisitor(page);
    await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
    await page.route('**/api/ai/status', (route) => route.fulfill({ json: { hostedOpenAi: false, hostedOpenAiModel: '', sharedGoogle: false, freeAvailable: true } }));
    await page.route('**/api/ai/chat', (route) =>
      route.fulfill({
        json: {
          ok: true,
          text: 'I can set a price alert on NVDA at US$150.00.\nLyra checks each hourly close and tells you when one crosses it, up or down.\nIt was US$172.30 at the last check.\nIt replaces the US$140.00 level you set.\nConfirm below and it is done - you can undo it.',
          suggestions: [], link: { href: '/account/notifications', label: 'Open alert settings' },
          action: { type: 'set_level', symbol: 'NVDA', level: 150, watch: { id: 'w1', level: 140 }, company: 'Nvidia', score: 64 },
        },
      }));
    const saved: unknown[] = [];
    await page.route('**/api/watchlist', (route) => {
      if (route.request().method() !== 'GET') saved.push([route.request().method(), route.request().postDataJSON()]);
      return route.fulfill({ json: { ok: true, data: { id: 'w1' } } });
    });
    await page.goto('/');
    const ask = page.getByRole('button', { name: /^(Open )?Ask Lyra$/ }).filter({ visible: true }).first();
    await started(ask);
    await ask.click();
    await page.getByRole('textbox', { name: 'Message to Lyra' }).fill('Tell me if NVDA drops below $150');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    const log = page.getByRole('log', { name: 'Conversation with Lyra' });
    await expect(page.getByText('Set a price alert · US$150')).toBeVisible();
    await shot(page, '4-typed-alert');
    expect(saved).toEqual([]);
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    // This build has no account behind it, so nothing is sent and the card says why. The save itself and its
    // undo are in price-alert-card.test.tsx.
    await expect(log.getByText(/sign in to save NVDA to your real watchlist/)).toBeVisible();
    await shot(page, '5-typed-alert-needs-an-account');
    await read('typed alert', log);
    expect(saved).toEqual([]);
  });

  test('a company page draws its health, or says plainly that SEC did not answer', async ({ page }) => {
    await asReturningVisitor(page);
    // Read from SEC by the server, so this run may or may not reach it: either way the row says something true.
    await page.goto('/tickers/NVDA/more?open=figures');
    await expectNoCrash(page);
    await expect(page.getByText(/Passes \d of \d checks|SEC EDGAR did not answer just now|SEC has no recent US-dollar annual accounts/).first()).toBeVisible({ timeout: 25_000 });
    await fits(page);
    await shot(page, '6-company-health');
    await read('company health', page.locator('main').first());
  });
});
