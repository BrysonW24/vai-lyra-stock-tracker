/**
 * "Next for you" on Home: at most three facts, ranked, each with its words, its date, one thing to open and a key.
 * The names NWR, KSL and HGD.AX are made up. The clock is Thu 24 Dec 2026, 2pm in Sydney.
 */
import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from '@/lib/calendar';
import { nextRows, type NextInput } from '@/lib/next-rows';
import type { PortfolioHolding, WatchlistRow } from '@/types/scanner';

const NOW = new Date('2026-12-24T03:00:00Z');
/** Wed 23 Dec, after the close in Sydney. */
const CLOSE = '2026-12-23T05:10:00Z';

const holding = (symbol: string, weight: number, over: Partial<PortfolioHolding> = {}) =>
  ({
    symbol, quantity: 10, averagePrice: 100, currentPrice: 110, marketValue: 1100, unrealisedPnl: 100, unrealisedPnlPercent: 10,
    portfolioWeight: weight, currency: 'AUD', riskState: 'neutral', priceAsOf: CLOSE, purchaseDate: '2024-03-04', ...over,
  }) as PortfolioHolding;
const watch = (symbol: string, level: number | null, price: number, over: Partial<WatchlistRow> = {}) =>
  ({ symbol, targetBuyZone: level, currentPrice: price, priceAsOf: CLOSE, ...over }) as WatchlistRow;
const results = (ticker: string, date: string) => ({ id: `${ticker}-${date}`, date, type: 'earnings', ticker, title: `${ticker} results`, importance: 'medium' }) as CalendarEvent;
/** A date that is nobody's: the calendar was read and holds something. */
const OTHER = results('ZZZ', '2026-12-29');

const BOOK = [holding('BHP.AX', 18), holding('CSL.AX', 16), holding('WDS.AX', 17), holding('WES.AX', 16), holding('NAB.AX', 17), holding('TLS.AX', 16)];
const DONE: NextInput['account'] = { telegramConnected: true, setupDone: true, failedMessage: 'none' };

/** An account with everything read and nothing to say: six holdings under the limit, a level saved on the largest. */
function input(over: Partial<NextInput> = {}): NextInput {
  const watchlist = over.watchlist ?? [watch('BHP.AX', 90, 110)];
  return {
    place: 'account', mode: 'supabase', holdings: BOOK, watchlist, watchedSymbols: watchlist.map((w) => w.symbol), signals: [],
    events: [OTHER], calendarSource: 'live', maxPositionPct: 25, now: NOW, account: DONE, ...over,
  };
}
const said = (over: Partial<NextInput> = {}) => nextRows(input(over)).rows.map((row) => row.text);
const first = (over: Partial<NextInput> = {}) => nextRows(input(over)).rows[0];
const heavy = [holding('CBA.AX', 38), holding('BHP.AX', 22), holding('CSL.AX', 20), holding('WDS.AX', 20)];

describe('a quiet day', () => {
  it('is said only when every fact was read and none needs the reader', () => {
    expect(nextRows(input())).toEqual({
      rows: [], more: 0, putAway: 0, quiet: true, unread: [], keys: [],
      checked: ['your holdings', 'your watchlist', 'the calendar', 'your limits', 'your messages', 'your Telegram connection', 'your setup answers'],
    });
  });

  it.each([
    ['the holdings', { unavailable: true }, ['your holdings', 'your watchlist']],
    ['the calendar', { calendarUnavailable: true }, ['the calendar']],
    ['a calendar with no dates in it', { events: [] }, ['the calendar']],
    ['a calendar that fell back to sample dates', { calendarSource: 'sample' as const }, ['the calendar']],
    ['the limits', { limitsUnread: true }, ['your limits']],
    ['the messages', { account: { ...DONE, failedMessage: null } }, ['your messages']],
    ['Telegram', { account: { ...DONE, telegramConnected: null } }, ['your Telegram connection']],
    ['the setup', { account: { ...DONE, setupDone: null } }, ['your setup answers']],
    ['the account', { account: undefined }, ['your messages', 'your Telegram connection', 'your setup answers']],
  ])('is not said when %s could not be read, and no row is made up from it', (_, over, unread) => {
    const next = nextRows(input(over as Partial<NextInput>));
    expect(next).toMatchObject({ rows: [], quiet: false, unread });
  });

  it('is not said while a figure is left out: a split still being read, two currencies, a price with no date', () => {
    for (const holdings of [
      [...BOOK.slice(1), holding('BHP.AX', 18, { splitCheck: 'pending' })],
      [...BOOK.slice(1), holding('AMD', 18, { currency: 'USD' })],
      [...BOOK.slice(1), holding('BHP.AX', 18, { priceAsOf: null })],
    ]) {
      expect(nextRows(input({ holdings })).quiet).toBe(false);
    }
  });
});

describe('the rows as drawn', () => {
  it('one name over the reader\'s own limit opens the trade check on it', () => {
    expect(first({ holdings: heavy })).toEqual({
      key: 'size:CBA.AX:25:35', kind: 'look', text: 'CBA.AX is 38% of your portfolio', detail: 'Above your limit of 25% in one name · Wed 23 Dec', date: '2026-12-23',
      action: { label: 'Open the trade check', href: '/portfolio#check-buy', handsOver: { to: 'trade-check', symbol: 'CBA.AX' } },
    });
    expect(first({ holdings: [holding('CBA.AX', 25.3), ...BOOK.slice(0, 4)] })?.text).toBe('CBA.AX is 25.3% of your portfolio');
  });

  it('results within the week, for a name held or watched', () => {
    const events = [results('KSL', '2026-12-30'), results('NWR', '2026-12-25'), results('BHP.AX', '2026-12-24'), results('CSL.AX', '2027-01-01'), results('QQQQ', '2026-12-28')];
    const next = nextRows(input({ events, watchlist: [watch('BHP.AX', 90, 110), watch('KSL', null, 12), watch('NWR', null, 5)] }));
    expect(next.rows.map((row) => [row.text, row.detail, row.date])).toEqual([
      ['BHP.AX reports today', 'Results on Thu 24 Dec · you hold it', '2026-12-24'],
      ['NWR reports tomorrow', 'Results on Fri 25 Dec · on your watchlist', '2026-12-25'],
      ['KSL reports in 6 days', 'Results on Wed 30 Dec · on your watchlist', '2026-12-30'],
    ]);
    // CSL.AX is eight days away and QQQQ is nobody's.
    expect(next.keys).toHaveLength(3);
  });

  it('the 12-month tax date opens the selling side, which shows the same date', () => {
    const holdings = [...BOOK.slice(0, 1), holding('CSL.AX', 16, { purchaseDate: '2026-01-02' }), ...BOOK.slice(2)];
    expect(first({ holdings })).toMatchObject({
      key: 'tax:CSL.AX:2027-01-02', text: 'CSL.AX: tax date in 9 days', detail: 'You reach 12 months after Sat 2 Jan', date: '2027-01-02',
      action: { label: 'Open the trade check', href: '/portfolio#check-sell', handsOver: { to: 'trade-check', symbol: 'CSL.AX' } },
    });
  });

  it('a tax date is for the first shares when they were bought on several days, and is not guessed when one day is missing', () => {
    const lots = (second: string | null) => [holding('CSL.AX', 8, { purchaseDate: '2026-01-02' }), holding('CSL.AX', 8, { purchaseDate: second }), ...BOOK.filter((h) => h.symbol !== 'CSL.AX')];
    expect(first({ holdings: lots('2026-05-01') })?.detail).toBe('You reach 12 months after Sat 2 Jan, for your first shares');
    expect(said({ holdings: lots(null) })).toEqual([]);
  });

  it('a level reached says the level, the price and its day', () => {
    expect(first({ watchlist: [watch('BHP.AX', 90, 110), watch('HGD.AX', 4.8, 4.75)] })).toEqual({
      key: 'level:HGD.AX:4.8', kind: 'look', text: 'HGD.AX is at or below your A$4.80 level', detail: 'A$4.75 on Wed 23 Dec', date: '2026-12-23',
      action: { label: 'Open HGD.AX', href: '/tickers/HGD.AX' },
    });
  });

  it('a loss past the line', () => {
    expect(first({ holdings: [...BOOK.slice(1), holding('BHP.AX', 18, { unrealisedPnlPercent: -22.4 })] })).toMatchObject({
      key: 'loss:BHP.AX:-8:20', text: 'BHP.AX is 22.4% below what you paid', detail: 'Past the 8% loss line · Wed 23 Dec', action: { href: '/tickers/BHP.AX' },
    });
  });

  it('a message that failed, by its own time in Sydney', () => {
    expect(first({ account: { ...DONE, failedMessage: { id: 'm1', at: '2026-12-23T09:01:00Z' } } })).toEqual({
      key: 'message:m1', kind: 'failed', text: 'A message to you failed', detail: 'Telegram, 8:01pm Wed 23 Dec', date: '2026-12-23', action: { label: 'Open messages', href: '/account/messages' },
    });
  });

  it('no alert on the largest holding, for an account and a name Lyra scans', () => {
    const watchlist = [watch('KSL', 5, 12)];
    expect(first({ watchlist })).toMatchObject({ key: 'no-level:BHP.AX', kind: 'setup', text: 'No price alert on BHP.AX', detail: 'Your largest holding has no level set', date: null });
    expect(said({ watchlist, holdings: [...BOOK.slice(1), holding('BHP.AX', 18, { scanned: false })] })).toEqual([]);
    // Nothing is sent without an account, so nothing is missing there.
    expect(said({ watchlist, place: 'solo', mode: 'solo' })).toEqual([]);
  });
});

describe('a price in doubt', () => {
  it('is said by its day once a session has passed without a newer one', () => {
    expect(first({ holdings: [...BOOK.slice(1), holding('BHP.AX', 18, { priceAsOf: '2026-12-21T05:10:00Z' })] })).toMatchObject({
      text: 'BHP.AX: the price is from Mon 21 Dec', detail: 'Lyra has no newer price', date: '2026-12-21', action: { label: 'Open BHP.AX' },
    });
  });

  it('is not said over a holiday: the ASX close of Thu 24 Dec is the last one until Tue 29 Dec', () => {
    const priceAsOf = '2026-12-24T03:10:00Z';
    const holdings = BOOK.map((h) => ({ ...h, priceAsOf }));
    const at = (now: string) => nextRows(input({ holdings, watchlist: [watch('BHP.AX', 90, 110, { priceAsOf })], events: [results('ZZZ', '2027-01-20')], now: new Date(now) })).rows;
    expect(at('2026-12-28T22:00:00Z')).toEqual([]);
    expect(at('2026-12-30T03:00:00Z').map((row) => row.text)).toEqual(['6 holdings have an old price']);
  });

  it('is one row however many holdings share it', () => {
    const next = nextRows(input({ holdings: BOOK.map((h) => ({ ...h, marketValue: Number.NaN })) }));
    expect(next.rows).toHaveLength(1);
    expect(next.rows[0]).toMatchObject({ text: '6 holdings have no price', detail: 'BHP.AX, CSL.AX, NAB.AX and 3 more', action: { href: '/portfolio' } });
  });

  it('a share count unclear after a split is said as that, and not as a missing price', () => {
    expect(said({ holdings: [...BOOK.slice(1), holding('BHP.AX', 18, { splitUnclear: true, marketValue: Number.NaN })] })).toEqual(['BHP.AX: the share count is unclear after a split']);
  });
});

describe('the ranking', () => {
  it('a failed message, then a line reached, then dates by the sooner, then doubt, then setup; three show and the rest are counted', () => {
    const everything = input({
      account: { telegramConnected: false, setupDone: false, failedMessage: { id: 'm1', at: '2026-12-23T09:01:00Z' } },
      holdings: [holding('CBA.AX', 38), holding('CSL.AX', 22, { purchaseDate: '2025-12-28' }), holding('BHP.AX', 20, { priceAsOf: '2026-12-21T05:10:00Z' }), holding('WDS.AX', 20, { unrealisedPnlPercent: -15 })],
      watchlist: [watch('HGD.AX', 4.8, 4.75), watch('KSL', null, 12)],
      events: [results('KSL', '2026-12-30')],
    });
    const next = nextRows(everything);
    expect(next.rows.map((row) => row.key)).toEqual(['message:m1', 'level:HGD.AX:4.8', 'loss:WDS.AX:-8:15']);
    expect(next.keys).toEqual([
      'message:m1', 'level:HGD.AX:4.8', 'loss:WDS.AX:-8:15', 'size:CBA.AX:25:35', 'tax:CSL.AX:2026-12-28', 'results:KSL:2026-12-30',
      'old-price:BHP.AX@2026-12-21', 'setup', 'telegram', 'no-level:CBA.AX',
    ]);
    expect(next.more).toBe(7);
  });

  it('with no limit of their own it names the largest holding and where to set one, and shows no number as a limit', () => {
    const none = (holdings: PortfolioHolding[]) => nextRows(input({ holdings, maxPositionPct: null })).rows.filter((row) => row.key.startsWith('size:'));
    // BHP.AX, at 22%, is over Lyra's own line too, and is not the largest.
    expect(none(heavy)).toEqual([{
      key: 'size:CBA.AX:20:35', kind: 'look', text: 'Your largest holding is CBA.AX, 38% of your portfolio', detail: 'You have not set a limit for one name · Wed 23 Dec', date: '2026-12-23',
      action: { label: 'Set your own limit', href: '/onboarding?beat=capital&only=1' },
    }]);
    expect(none([holding('CBA.AX', 40), holding('BHP.AX', 40), holding('CSL.AX', 20)]).map((row) => row.text)).toEqual(['CBA.AX is one of your largest holdings, 40% of your portfolio']);
    // One holding is the whole portfolio, which says nothing.
    expect(none([holding('CBA.AX', 100)])).toEqual([]);
    // One with no price has no size to compare, wherever it sits in the list.
    const noPrice = holding('BHP.AX', Number.NaN, { marketValue: Number.NaN });
    const [a, b] = [holding('CBA.AX', 60), holding('CSL.AX', 40)];
    for (const list of [[a, noPrice, b], [noPrice, a, b]]) expect(none(list).map((row) => row.text)).toEqual(['Your largest holding is CBA.AX, 60% of your portfolio']);
    expect(none([holding('CBA.AX', 100), noPrice])).toEqual([]);
  });

  it('sizes a portfolio in two currencies at the day\'s rate, with the rate\'s day', () => {
    const held = [holding('CBA.AX', Number.NaN, { marketValue: 1000 }), holding('NVDA', Number.NaN, { marketValue: 1000, currency: 'USD' })];
    const sizes = (fx: NextInput['fx']) => nextRows(input({ holdings: held, fx })).rows.filter((row) => row.key.startsWith('size:')).map((row) => `${row.text} | ${row.detail}`);
    expect(sizes({ asOf: '24 Dec', usdPer: { AUD: 0.25 } })).toEqual([expect.stringMatching(/^NVDA is 80% of your portfolio \| .* · rate 24 Dec$/)]);
    expect(sizes(null)).toEqual([]);
  });

  it('never gives the score as a reason, and what it hides does not hide the size limit behind it', () => {
    const holdings = [holding('CBA.AX', 38, { riskState: 'elevated_risk' }), holding('BHP.AX', 22, { riskState: 'invalidated' }), holding('CSL.AX', 20), holding('WDS.AX', 20)];
    expect(said({ holdings, watchlist: [watch('CBA.AX', 90, 110)] })).toEqual(['CBA.AX is 38% of your portfolio']);
  });

  it('never tells the reader to buy or to sell', () => {
    const next = nextRows(input({ holdings: heavy, events: [results('CBA.AX', '2026-12-29')], account: { telegramConnected: false, setupDone: false, failedMessage: 'none' } }));
    expect(next.rows.map((row) => `${row.text} ${row.detail} ${row.action.label}`).join(' ')).not.toMatch(/\b(?:buy|sell|trim|add more|score)\b/i);
  });
});

describe('by whose names they are', () => {
  it('the sample portfolio: only that it is one, and how to change that', () => {
    const next = nextRows(input({ place: 'sample', mode: 'demo', holdings: heavy, account: undefined }));
    expect(next.rows.map((row) => row.text)).toEqual(['This is a sample portfolio', 'No account yet']);
    expect(next.quiet).toBe(false);
  });

  it('a visitor with their own names: they are on this device only', () => {
    const next = nextRows(input({ place: 'visitor', mode: 'demo', holdings: BOOK.slice(0, 4).map((h) => ({ ...h, portfolioWeight: 25 })), watchlist: [], account: undefined }));
    expect(next.rows.map((row) => row.text)).toEqual(['Your 4 holdings are on this device only', 'You are not watching any names yet']);
  });

  it('a new account: setup, Telegram, then what they own', () => {
    expect(said({ holdings: [], watchlist: [], account: { telegramConnected: false, setupDone: false, failedMessage: 'none' } })).toEqual([
      'Your setup questions are unanswered', 'Telegram is not connected', 'Nothing you own is added yet',
    ]);
  });

  it('an install with no accounts is asked for nothing it cannot have, and names no calendar it does not keep', () => {
    const next = nextRows(input({ place: 'solo', mode: 'solo', account: undefined, events: [], calendarSource: 'sample' }));
    expect(next).toMatchObject({ rows: [], quiet: true, checked: ['your holdings', 'your watchlist'], unread: [] });
  });

  it('an install whose calendar was asked for and did not answer names it, and is not told all is quiet', () => {
    const next = nextRows(input({ place: 'solo', mode: 'solo', account: undefined, events: [], calendarSource: 'sample', calendarUnavailable: true }));
    expect(next).toMatchObject({ rows: [], quiet: false, checked: ['your holdings', 'your watchlist'], unread: ['the calendar'] });
  });

  it('limits that could not be read are not replaced by Lyra\'s own: no size row and no loss row, where none saved has both', () => {
    const holdings = heavy.map((holding, at) => (at === 0 ? { ...holding, unrealisedPnlPercent: -60 } : holding));
    const kinds = (over: Partial<NextInput>) => new Set(nextRows(input({ holdings, maxPositionPct: null, ...over })).keys.map((key) => key.split(':')[0]));
    expect([...kinds({})]).toEqual(expect.arrayContaining(['loss', 'size']));
    const unread = kinds({ limitsUnread: true });
    expect(unread.has('loss') || unread.has('size')).toBe(false);
  });

  it('an account whose holdings could not be read is never told that nothing is added', () => {
    expect(said({ unavailable: true, holdings: [], watchlist: [] })).toEqual([]);
  });
});

describe('Not now', () => {
  const holdings = heavy;
  it('takes the row away, lets the next one in, and never leaves the card saying all is quiet', () => {
    const events = [results('BHP.AX', '2026-12-29')];
    expect(said({ holdings, events })[0]).toBe('CBA.AX is 38% of your portfolio');
    const next = nextRows(input({ holdings, events, putAway: new Set(['size:CBA.AX:25:35']) }));
    expect(next.rows[0]?.text).toBe('BHP.AX reports in 5 days');
    expect(next.putAway).toBe(1);
    const only = nextRows(input({ holdings, watchlist: [watch('CBA.AX', 90, 110)], putAway: new Set(['size:CBA.AX:25:35']) }));
    expect(only).toMatchObject({ rows: [], putAway: 1, quiet: false });
  });

  it('holds while the share drifts, and ends when the fact changes: five points more, another limit, another date', () => {
    const putAway = new Set(['size:CBA.AX:25:35', 'results:KSL:2026-12-30']);
    const at = (weight: number, limit = 25, date = '2026-12-30') =>
      nextRows(input({ holdings: [holding('CBA.AX', weight), ...heavy.slice(1)], maxPositionPct: limit, events: [results('KSL', date)], watchlist: [watch('CBA.AX', 90, 110), watch('KSL', null, 12)], putAway })).rows.map((row) => row.key);
    expect(at(38)).toEqual([]);
    expect(at(39.4)).toEqual([]);
    expect(at(41)).toEqual(['size:CBA.AX:25:40']);
    expect(at(38, 30)).toEqual(['size:CBA.AX:30:35']);
    expect(at(38, 25, '2026-12-31')).toEqual(['results:KSL:2026-12-31']);
  });
});
