/** @vitest-environment jsdom */
/** "Did it pay?", one pretend trade as its own page: the answer first, a loss drawn as a win is, and no rate or average. */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pretendTrade, type IdeaRow } from '@/lib/trading/pretend-trades';
import type { PriceLine } from '@/lib/trading/did-it-pay-prices';
import { DidItPay, DidItPayView, type DidItPayState, type PricesState } from '../DidItPay';
import { didItPayHref } from '../PretendTrades';

// Thursday 24 December 2026, 9am in Sydney: still Wednesday 23 December in New York.
const NOW = new Date('2026-12-23T22:00:00Z');

const row = (symbol: string, bought_at: string, entry_price: number, over: Partial<IdeaRow> = {}): IdeaRow => ({
  paper_trade_id: `id-${symbol}`, symbol, bought_at, reason: null, currency: 'USD', entry_price,
  stop_price: null, target_price: null, index_symbol: 'QQQ', index_entry_price: 600, index_exit_price: null,
  stop_reached_on: null, target_reached_on: null, levels_checked_to: null,
  return_5d: null, return_20d: null, return_60d: null, index_return_5d: null, index_return_20d: null, index_return_60d: null,
  paper_trades: { entry_price, exit_time: null, exit_price: null },
  ...over,
});

/** The drawing's trades, as the database would hold them. */
const TXN = row('TXN', '2026-09-28T15:00:00Z', 170, { return_60d: 9.6, index_return_60d: 6.3 });
const MSFT = row('MSFT', '2026-11-02T15:00:00Z', 400, { return_5d: 0.5, index_return_5d: 1.6, return_20d: -0.8, index_return_20d: 2.6 });
const NVDA = row('NVDA', '2026-11-23T15:00:00Z', 182, {
  return_5d: 1.1, index_return_5d: 0.4, return_20d: 4.2, index_return_20d: 3.1, index_exit_price: 609,
  paper_trades: { entry_price: 182, exit_time: '2026-12-11T18:00:00Z', exit_price: 185.64 },
  target_price: 196, stop_price: 168, target_reached_on: '2026-12-18', levels_checked_to: '2026-12-23',
});
const AAPL = row('AAPL', '2026-12-21T15:00:00Z', 250);
const NO_INDEX = row('BHP', '2026-11-23T15:00:00Z', 52, { index_entry_price: null, return_20d: 1.9 });

const line = (symbol: string, days: string[], pcts: number[], lastDayFinished = true): PriceLine => ({
  state: 'ready', symbol, source: 'Yahoo Finance', from: { on: days[0], price: 100 }, points: days.map((on, at) => ({ on, price: 100 + pcts[at], pct: pcts[at] })), to: days[days.length - 1], lastDayFinished,
});
const NO_LINE: PriceLine = { state: 'no_price', symbol: 'QQQ', why: 'not_read' };
const FAILED: PricesState = { state: 'failed' };
const DAYS = ['2026-11-23', '2026-12-01', '2026-12-11', '2026-12-22'];
const PRICES: PricesState = { state: 'ready', share: line('NVDA', DAYS, [0, 1.1, 2, 4.2]), index: line('QQQ', DAYS, [0, 0.4, 1.5, 3.1]) };
const ready = (idea: IdeaRow, over: Partial<Extract<DidItPayState, { state: 'ready' }>> = {}): DidItPayState => ({
  state: 'ready', trade: pretendTrade(idea, NOW), shares: 10, cameFrom: 'stock_page', fundPaid: 600, ...over,
});
const show = (read: DidItPayState, prices: PricesState = FAILED, onRetry = () => {}) => render(<DidItPayView read={read} prices={prices} onRetry={onRetry} now={NOW} />);
const plain = (element: Element | null) => element?.textContent?.replace(/\u00a0/g, ' ') ?? '';
const answer = () => plain(screen.getByRole('region', { name: 'Did it pay?' }));
const page = () => plain(document.body);

afterEach(cleanup);

describe('the answer', () => {
  it('leads with yes, what the pretend money became, and the same money in the fund', () => {
    show(ready(TXN));
    expect(answer()).toContain('Yes.');
    expect(answer()).toContain('US$1,700 becameUS$1,863');
    expect(answer()).toContain('+9.6% in 60 trading days');
    expect(answer()).toContain('In the Nasdaq-100 fund: US$1,807');
    expect(plain(screen.getByRole('region', { name: 'Points against the fund' }))).toContain('Day 60+3.3');
    expect(screen.getByRole('heading', { name: 'Did it pay?' })).toBeTruthy();
    expect(page()).toContain('TXN · pretend money');
  });

  it('makes the amount the big figure, with the yes or no in the line above it', () => {
    show(ready(TXN));
    const card = screen.getByRole('region', { name: 'Did it pay?' });
    const amount = within(card).getByText((_, element) => element?.tagName === 'SPAN' && element.children.length === 0 && plain(element) === 'US$1,863');
    expect(amount.className).toContain('text-figure');
    expect(within(card).getByText(/^Yes\./).className).not.toContain('text-figure');
    // The three small figures are boxes of their own, outside the answer's card.
    expect(card.contains(screen.getByRole('region', { name: 'Points against the fund' }))).toBe(false);
    cleanup();
    // With the number of shares not known there is no amount, so the yes stands in its place.
    show(ready(TXN, { shares: null }));
    expect(screen.getByText('Yes.').className).toContain('text-figure');
    expect(answer()).not.toContain('became');
  });

  it('counts a split since the buy: ten shares at US$100 sold as a hundred at US$12 is a gain', () => {
    const split = row('NVDA', '2026-11-23T15:00:00Z', 100, { stop_price: 90, target_price: 130, paper_trades: { entry_price: 100, exit_time: '2026-12-11T18:00:00Z', exit_price: 12 } });
    show(ready(split, { trade: pretendTrade(split, NOW, () => [{ date: '2026-12-07', factor: 10, label: '10-for-1' }]) }));
    expect(answer()).toContain('Yes.');
    expect(answer()).toContain('US$1,000 becameUS$1,200');
    expect(document.querySelector('[aria-label*="after a share split"]')?.getAttribute('aria-label')).toContain('sold at US$12.00 after a share split, drawn as US$120.00');
    cleanup();
    show(ready(split, { trade: pretendTrade(split, NOW, () => null) }));
    expect(page()).toContain("Lyra could not read this share's splits, so it cannot say what it paid");
    expect(page()).not.toContain('became');
    expect(page()).not.toContain('88');
  });

  it('draws a loss the same way, with no softer words', () => {
    show(ready(MSFT, { shares: 5 }));
    expect(answer()).toContain('No.');
    expect(answer()).toContain('US$2,000 becameUS$1,984');
    expect(answer()).toContain('-0.8% in 20 trading days');
    expect(answer()).toContain('In the Nasdaq-100 fund: US$2,052');
    const points = plain(screen.getByRole('region', { name: 'Points against the fund' }));
    expect(points).toContain('Day 5-1.1');
    expect(points).toContain('Day 20-3.4');
    expect(points).toMatch(/Day 60Due\d+ Jan$/);
  });

  it("leads with the reader's own result once sold, and says what came after apart from it", () => {
    show(ready(NVDA), PRICES);
    expect(answer()).toContain('US$1,820 becameUS$1,856');
    expect(answer()).toContain('+2.0% when you sold');
    expect(answer()).not.toContain('+4.2% when');
    expect(answer()).toContain("After you sold, the share went on to +4.2% by Lyra's latest check.");
    const points = plain(screen.getByRole('region', { name: 'Points against the fund' }));
    expect(points).toBe('Points against the fundDay 5+0.7Sold+0.5If held+1.1');
    // The stop and target are the drawn bar, marked where they sold: 182 and +2.0% is US$185.64.
    expect(screen.getByRole('img', { name: 'Bought at US$182.00, stop US$168.00, target US$196.00, sold at US$185.64' })).toBeTruthy();
    expect(plain(document.querySelector('[data-trade-bar]'))).toBe('Stop US$168.00Target US$196.00SoldTarget reached 18 Dec, after you soldStop not reached by 23 Dec');
    expect(document.querySelector<HTMLElement>('[data-trade-mark]')?.style.left).toBe('60.4%');
    // The picture's words and its key give the sale's figures, never the +4.2% the line runs on to.
    expect(screen.getByRole('img', { name: 'NVDA from 23 Nov to 22 Dec: +2.0% when you sold, Nasdaq-100 fund +1.5%, Sold Fri 11 Dec' })).toBeTruthy();
    expect(plain(screen.getByRole('list', { name: 'Lines in the chart' }))).toBe('NVDA+2.0%Nasdaq-100 fund+1.5%');
  });

  it('never says "after you sold" of a check from before the sale', () => {
    const soldAfterLastCheck = row('NVDA', '2026-11-23T15:00:00Z', 182, {
      return_5d: 1.1, index_return_5d: 0.4, index_exit_price: 609, paper_trades: { entry_price: 182, exit_time: '2026-12-11T18:00:00Z', exit_price: 185.64 },
    });
    show(ready(soldAfterLastCheck));
    expect(answer()).toContain('+2.0% when you sold');
    expect(answer()).not.toContain('After you sold');
    expect(plain(screen.getByRole('region', { name: 'Points against the fund' }))).toBe('Points against the fundDay 5+0.7Sold+0.5');
  });

  it('says the price of a sale is missing, never "no result yet", and calls nothing due', () => {
    const noSalePrice = row('NVDA', '2026-11-23T15:00:00Z', 182, {
      return_5d: 1.1, index_return_5d: 0.4, paper_trades: { entry_price: 182, exit_time: '2026-12-11T18:00:00Z', exit_price: null },
    });
    show(ready(noSalePrice));
    expect(answer()).toContain('Not known');
    expect(answer()).toContain('Sold Fri 11 Dec');
    expect(answer()).toContain('The price of the sale is missing, so Lyra cannot say what it paid');
    expect(page()).not.toMatch(/No result yet|Due/);
    expect(plain(screen.getByRole('region', { name: 'Points against the fund' }))).toBe('Points against the fundDay 5+0.7');
  });

  it('leads with "due since" once the first result\'s day has passed with nothing saved, never a day still to come', () => {
    // Bought Mon 14 Dec: its 5-day result was due Mon 21 Dec, two days before now, and the nightly read has not saved it.
    show(ready(row('AAPL', '2026-12-14T15:00:00Z', 250)));
    expect(answer()).toContain('First result due since');
    expect(answer()).toContain('Mon 21 Dec');
    expect(answer()).toContain('Day 7 of 60');
    expect(plain(screen.getByRole('region', { name: 'When Lyra checks it' }))).toContain('Day 5Duesince 21 Dec');
  });

  it('leads with the day of the first result before any is in: when each check is due, and no percentage', () => {
    show(ready(AAPL, { shares: 8 }));
    // Bought Mon 21 Dec, two trading days ago; Christmas Day is shut, so the fifth trading day is Tue 29 Dec.
    expect(answer()).toContain('First result');
    expect(answer()).toContain('Tue 29 Dec');
    expect(answer()).toContain('Day 2 of 60');
    expect(answer()).not.toMatch(/No result yet|due since/);
    // The drawn meter: filled to day 2 of 60, with a tick at day 5 and at day 20.
    const meter = screen.getByRole('img', { name: 'Day 2 of 60' });
    expect(meter.querySelector<HTMLElement>('[data-progress-fill]')?.style.width).toBe('3.3%');
    expect([...meter.querySelectorAll<HTMLElement>('[data-progress-tick]')].map((tick) => tick.style.left)).toEqual(['8.3%', '33.3%']);
    expect(page()).not.toMatch(/Yes\.|No\.|%/);
    expect(plain(screen.getByRole('region', { name: 'When Lyra checks it' }))).toMatch(/^When Lyra checks itDay 5Due29 DecDay 20Due\d+ JanDay 60Due\d+ Mar$/);
    expect(page()).toContain('8 shares at US$250.00');
    expect(page()).not.toContain('One trade cannot show');
  });

  it('takes no side with no index price, and draws no points against a fund it cannot read', () => {
    show(ready(NO_INDEX, { shares: 20 }));
    expect(answer()).toContain('Yes.');
    expect(answer()).toContain('No index price, so ahead or behind is not known');
    expect(screen.queryByRole('region', { name: 'Points against the fund' })).toBeNull();
  });

  it('never gives an average, a win rate or a verdict on the reason, and says one trade proves nothing', () => {
    for (const idea of [TXN, MSFT, NVDA, NO_INDEX]) {
      show(ready(idea));
      expect(page()).toContain('One trade cannot show that a reason works.');
      expect(page()).not.toMatch(/average|win rate|on average|works well|worked/i);
      cleanup();
    }
  });
});

describe('the picture and its source', () => {
  it("ends at Lyra's latest check, names where the prices are from and the close they end on", () => {
    const days = ['2026-11-02', '2026-11-09', '2026-12-01', '2026-12-22'];
    show(ready(MSFT), { state: 'ready', share: line('MSFT', days, [0, 0.5, -0.8, 3]), index: line('QQQ', days, [0, 1.6, 2.6, 5]) });
    // The 20-day check fell on 1 December: the later closes are not the answer's and are not drawn.
    expect(screen.getByRole('img', { name: /MSFT from 2 Nov to 1 Dec: -0\.8%, Nasdaq-100 fund \+2\.6%/ })).toBeTruthy();
    expect(page()).toContain('Prices: Yahoo Finance, close of Tue 1 Dec · Before dividends and fees');
  });

  it('says the daily prices are missing and draws no line, and still gives the kept result', () => {
    show(ready(TXN));
    expect(screen.queryByRole('img')).toBeNull();
    expect(answer()).toContain('The daily prices could not be read, so no line is drawn.');
    expect(answer()).toContain('+9.6% in 60 trading days');
    // The kept figures still name their feed, and the day of the last check: 60 trading days after 28 September.
    expect(page()).toContain('Prices: Yahoo Finance, close of Tue 22 Dec · Before dividends and fees');
  });

  it('names the feed and the day of the check that came after a sale, when no line is drawn', () => {
    show(ready(NVDA));
    expect(answer()).toContain("After you sold, the share went on to +4.2% by Lyra's latest check.");
    expect(page()).toContain('Prices: Yahoo Finance, close of Tue 22 Dec · Before dividends and fees');
  });

  it('gives a sale no close it did not have: the feed is named, and the day sold stands in its own row', () => {
    show(ready(row('NVDA', '2026-11-23T15:00:00Z', 182, {
      return_5d: 1.1, index_return_5d: 0.4, index_exit_price: 609, paper_trades: { entry_price: 182, exit_time: '2026-12-11T18:00:00Z', exit_price: 185.64 },
    })));
    expect(page()).toContain('Prices: Yahoo Finance · Before dividends and fees');
    expect(page()).not.toContain('close of');
    expect(page()).toContain('SoldFri 11 Dec');
  });

  it('names the feed behind the price paid before any result, and when the price of a sale is missing', () => {
    show(ready(AAPL));
    expect(page()).toContain('Prices: Yahoo Finance · Pretend money: nothing was bought');
    cleanup();
    show(ready(row('NVDA', '2026-11-23T15:00:00Z', 182, { paper_trades: { entry_price: 182, exit_time: '2026-12-11T18:00:00Z', exit_price: null } })));
    expect(page()).toContain('Prices: Yahoo Finance · Pretend money: nothing was bought');
  });

  it("draws the share alone when the fund's result is missing, though its daily prices are there: no fund in the key, no fund line, no shading", () => {
    // The fund's price was kept at the buy, so its line can be drawn, but the nightly check could not read its 20-day result.
    const noFundResult = row('NVDA', '2026-11-23T15:00:00Z', 182, { return_20d: 4.2, index_return_20d: null });
    const { container } = show(ready(noFundResult), PRICES);
    expect(screen.getByRole('img', { name: 'NVDA from 23 Nov to 22 Dec: +4.2%' })).toBeTruthy();
    expect(plain(screen.getByRole('list', { name: 'Lines in the chart' }))).toBe('NVDA+4.2%');
    expect(container.querySelector('[data-line="index"]')).toBeNull();
    expect(container.querySelector('[data-wash]')).toBeNull();
    // Its prices were read, so nothing says they were not.
    expect(answer()).not.toContain('only the share is drawn');
    // With the result there, the same lines draw the fund: this test would see it.
    cleanup();
    const drawn = show(ready(row('NVDA', '2026-11-23T15:00:00Z', 182, { return_20d: 4.2, index_return_20d: 3.1 })), PRICES);
    expect(drawn.container.querySelector('[data-line="index"]')).not.toBeNull();
  });

  describe('the stop and target bar', () => {
    const bar = () => plain(document.querySelector('[data-trade-bar]'));
    const levels = { stop_price: 150, target_price: 200, levels_checked_to: '2026-12-22' };

    it("marks the close of Lyra's latest kept check, named with its day, and says neither was reached", () => {
      // Bought Mon 28 Sep at 170; the 60-day check, +9.6%, was read at the close of Tue 22 Dec: US$186.32.
      show(ready(row('TXN', '2026-09-28T15:00:00Z', 170, { return_60d: 9.6, index_return_60d: 6.3, ...levels })));
      expect(screen.getByRole('img', { name: 'Bought at US$170.00, stop US$150.00, target US$200.00, US$186.32 on 22 Dec' })).toBeTruthy();
      expect(bar()).toBe('Stop US$150.00Target US$200.00Price on 22 DecNeither reached by 22 Dec');
    });

    it('has no mark before any result, and stands with a target alone', () => {
      show(ready(row('AAPL', '2026-12-21T15:00:00Z', 250, { target_price: 270 })));
      expect(document.querySelector('[data-trade-mark]')).toBeNull();
      expect(document.querySelector('[data-trade-fill="stop"]')).toBeNull();
      expect(bar()).toBe('Target US$270.00Target not checked yet');
    });

    it('has no mark for a sale with no price', () => {
      show(ready(row('NVDA', '2026-11-23T15:00:00Z', 182, { ...levels, return_5d: 1.1, paper_trades: { entry_price: 182, exit_time: '2026-12-11T18:00:00Z', exit_price: null } })));
      expect(document.querySelector('[data-trade-mark]')).toBeNull();
      expect(bar()).toBe('Stop US$150.00Target US$200.00Neither reached by 22 Dec');
    });

    it('keeps them as words when no price paid was kept, since there is nowhere to place them', () => {
      show(ready({ ...row('NVDA', '2026-11-23T15:00:00Z', 182, levels), entry_price: null, paper_trades: null } as IdeaRow));
      expect(document.querySelector('[data-trade-bar]')).toBeNull();
      expect(page()).toContain('Target US$200.00Not reached by 22 Dec');
      expect(page()).toContain('Stop US$150.00Not reached by 22 Dec');
    });
  });

  it('says a share split is why no line is drawn, and still gives the kept result', () => {
    show(ready(TXN), { state: 'ready', share: { state: 'no_price', symbol: 'TXN', why: 'no_match' }, index: NO_LINE });
    expect(screen.queryByRole('img')).toBeNull();
    expect(answer()).toContain('Its daily prices no longer match the price you paid, as after a share split, so no line is drawn.');
    expect(answer()).toContain('+9.6% in 60 trading days');
  });

  it('gives the answer while the daily prices are still being read, and does not call them missing', () => {
    show(ready(TXN), { state: 'loading' });
    expect(answer()).toContain('+9.6% in 60 trading days');
    expect(screen.getByRole('status').textContent).toBe('Reading the daily prices');
    expect(page()).not.toContain('could not be read');
  });

  it('draws the share alone and says so when only the fund could not be read', () => {
    show(ready(NVDA), { state: 'ready', share: line('NVDA', DAYS, [0, 1.1, 2, 4.2]), index: NO_LINE });
    expect(screen.getByRole('img', { name: /NVDA from 23 Nov to 22 Dec: \+2\.0% when you sold, Sold Fri 11 Dec/ })).toBeTruthy();
    expect(answer()).toContain("The fund's daily prices could not be read, so only the share is drawn.");
  });

  it('says the fund was read and no longer matches, when that is why it is not drawn', () => {
    show(ready(NVDA), { state: 'ready', share: line('NVDA', DAYS, [0, 1.1, 2, 4.2]), index: { state: 'no_price', symbol: 'QQQ', why: 'no_match' } });
    expect(answer()).toContain("The fund's daily prices no longer match its price when you bought, so only the share is drawn.");
    expect(answer()).not.toContain('could not be read');
  });

  it('does not call a price from a session still open a close', () => {
    show(ready(NVDA), { state: 'ready', share: line('NVDA', DAYS, [0, 1.1, 2, 4.2], false), index: line('QQQ', DAYS, [0, 0.4, 1.5, 3.1], false) });
    expect(page()).toContain('Prices: Yahoo Finance, before the close on Tue 22 Dec · Before dividends and fees');
  });

  it('asks for the daily prices only once there is a result to draw', async () => {
    const asked: string[] = [];
    const reply = (idea: IdeaRow) =>
      vi.stubGlobal('fetch', async (url: string) => {
        asked.push(url);
        return { json: async () => (url.endsWith('/prices') ? PRICES : ready(idea)) };
      });
    reply(NVDA);
    render(<DidItPay id="a-trade" />);
    await waitFor(() => expect(screen.getByRole('img', { name: /NVDA from/ })).toBeTruthy());
    expect(asked).toEqual(['/api/trading/pretend-trades/a-trade', '/api/trading/pretend-trades/a-trade/prices']);
    cleanup();
    asked.length = 0;
    reply(AAPL);
    render(<DidItPay id="a-trade" />);
    await waitFor(() => expect(screen.getByRole('list', { name: 'When Lyra checks it' })).toBeTruthy());
    expect(asked).toEqual(['/api/trading/pretend-trades/a-trade']);
    vi.unstubAllGlobals();
  });
});

describe('the idea', () => {
  it('shows the reason tags kept at the buy with their day, and where it was tried from', () => {
    const reasons = [{ short: 'Volume 2.1x usual', long: 'Volume 2.1 times its 20-day average' }, { short: 'Near its 60-day low', long: '3% above its 60-day low' }];
    show(ready({ ...TXN, paper_trades: { entry_price: 170, price_day: '2026-09-28', reasons, exit_time: null, exit_price: null } }));
    const idea = screen.getByRole('heading', { name: 'The idea you tried' }).closest('section') as HTMLElement;
    expect(within(idea).getByText('Volume 2.1x usual')).toBeTruthy();
    expect(within(idea).getByText('Near its 60-day low')).toBeTruthy();
    expect(plain(idea)).toContain("Lyra's scan showed, Mon 28 Sep · Tried from the stock page");
    expect(plain(idea)).toContain('10 shares at US$170.00Bought Mon 28 Sep');
  });

  it('says honestly that no reason was kept on an older trade, and still where it was tried from', () => {
    show(ready(TXN, { cameFrom: 'plan' }));
    expect(page()).toContain('No reason kept');
    expect(page()).toContain('Tried from your plan');
  });

  it.each([['message', 'Test an idea'], ['ask', 'Ask'], ['goal_card', 'your goal card']])('names the page a trade kept as %s was tried on', (cameFrom, place) => {
    show(ready(TXN, { cameFrom }));
    expect(page()).toContain(`Tried from ${place}`);
  });

  it('says only that no tags were shown when the kept list is empty, never that there was nothing to flag', () => {
    show(ready({ ...TXN, paper_trades: { entry_price: 170, price_day: '2026-09-28', reasons: [], exit_time: null, exit_price: null } }));
    expect(page()).toContain('No tags were shown');
    expect(page()).not.toContain("Lyra's scan showed");
    expect(page()).toContain('Tried from the stock page');
  });

  it("keeps the reader's own words apart from Lyra's tags", () => {
    show(ready({ ...TXN, reason: 'Data centre orders are growing' }));
    expect(page()).toContain('Your reason: Data centre orders are growing');
  });
});

describe('the other states', () => {
  it('says a read that failed lost nothing, with a way to try again and a way back', () => {
    const retry = vi.fn();
    show({ state: 'failed' }, FAILED, retry);
    expect(page()).toContain('This trade could not be read.');
    expect(page()).toContain('Nothing is lost.');
    screen.getByRole('button', { name: 'Try again' }).click();
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Back to your pretend trades' }).getAttribute('href')).toBe('/track-record#pretend-trades');
  });

  it('holds its place while it reads, and says so to a screen reader', () => {
    show({ state: 'loading' });
    expect(screen.getByRole('status').textContent).toBe('Reading your pretend trade');
    expect(page()).not.toMatch(/Yes\.|No\.|%/);
  });

  it("says there is no such trade of theirs, the same for another person's as for one that never was", () => {
    show({ state: 'not_found' });
    expect(page()).toContain('Lyra has no pretend trade of yours here.');
  });

  it('sends Back to the pretend trades card, and a visitor, who has no such card, to the top of Track Record', () => {
    const back = () => screen.getByRole('link', { name: 'Back' }).getAttribute('href');
    show({ state: 'not_found' });
    expect(back()).toBe('/track-record#pretend-trades');
    cleanup();
    show({ state: 'signed_out' });
    expect(back()).toBe('/track-record');
  });

  it('asks a visitor to sign in, and offers no sign-in on a site with no accounts', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://accounts.example');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    show({ state: 'signed_out' });
    expect(page()).toContain('A pretend trade is kept on an account.');
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
    cleanup();
    vi.unstubAllEnvs();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    show({ state: 'signed_out' });
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to Track Record' }).getAttribute('href')).toBe('/track-record');
    vi.unstubAllEnvs();
  });
});

describe('its address', () => {
  it("holds the trade's id and no stock or person", () => {
    expect(didItPayHref('3f6f2a51-6a0e-4a4f-9f6d-0d1c6c1f0a01')).toBe('/track-record/trade/3f6f2a51-6a0e-4a4f-9f6d-0d1c6c1f0a01');
  });
});
