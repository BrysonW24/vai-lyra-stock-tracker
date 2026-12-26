/** Portfolio's first card: what it says and draws for "You" and "By holding", over a period and since bought. */
import { describe, expect, it } from 'vitest';
import { SAMPLE_LABELS, canDrawYou, expectedHoldingsCard, firstSpan, firstView, footDays, holdingsCard, youCard, type CardMarket } from '@/lib/portfolio-first-card';
import type { IndexSeries } from '@/lib/portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'NVDA', quantity: 10, averagePrice: 100, marketValue: 1500, currency: 'USD', purchaseDate: '2026-01-05', ...patch }) as PortfolioHolding;
const series = (rows: Array<[string, number]>): IndexSeries => ({ dates: rows.map(([day]) => day), closes: rows.map(([, close]) => close) });
const round = (values: Array<number | null>) => values.map((value) => (value === null ? null : Number(value.toFixed(3))));

const SINCE = ['2026-01-02', '2026-01-05', '2026-06-01', '2026-12-04'];
const on = (closes: number[], days = SINCE) => series(closes.map((close, place) => [days[place]!, close] as [string, number]));
const market = (usd: IndexSeries | null, audPerUsd: number | null = 1.5): CardMarket => ({ audPerUsd, indices: { USD: usd, AUD: null } });

describe('whether one figure can be given against the S&P 500', () => {
  it('can for a book wholly in US dollars, and not once a holding is in another currency', () => {
    expect(canDrawYou([held({}), held({ symbol: 'AMD' })])).toBe(true);
    expect(canDrawYou([held({}), held({ symbol: 'CBA.AX', currency: 'AUD' })])).toBe(false);
    expect(canDrawYou([held({ symbol: 'CBA.AX', currency: 'AUD' })])).toBe(false);
    expect(canDrawYou([])).toBe(false);
  });
});

describe('the view the card opens on', () => {
  it('is your one line when it can be drawn, and each holding when it cannot', () => {
    expect(firstView([held({}), held({ symbol: 'AMD', purchaseDate: undefined })])).toBe('you');
    // One line needs a purchase day, and one currency.
    expect(firstView([held({ purchaseDate: undefined })])).toBe('holdings');
    // US and Australian shares have one line too, restated in Australian dollars; Australian shares alone do not.
    expect(firstView([held({}), held({ symbol: 'CBA.AX', currency: 'AUD' })])).toBe('you');
    expect(firstView([held({ symbol: 'CBA.AX', currency: 'AUD' })])).toBe('holdings');
  });
});

describe('the room the lines need before the prices are read', () => {
  const book = [
    held({ symbol: 'CBA.AX', currency: 'AUD', quantity: 100, marketValue: 15000, averagePrice: 100, currentPrice: 150, purchaseDate: '2024-03-01', priceBarDay: '2026-12-24' }),
    held({ symbol: 'NVDA', marketValue: 1800, averagePrice: 100, currentPrice: 180, purchaseDate: '2024-11-04', priceBarDay: '2026-12-23' }),
  ];
  const days = ['2024-03-01', '2024-11-04', '2025-12-19', '2026-11-20', '2026-12-16', '2026-12-23', '2026-12-24'];
  const cba = on([100, 110, 120, 130, 140, 149, 150], days);
  const nvda = on([90, 100, 120, 140, 160, 180], days.slice(0, 6));
  const read = (span: 'Bought' | '1Y' | '1M' | '1W') => holdingsCard(book, market(on([100, 110, 115, 120, 125, 131], days.slice(0, 6))), { 'CBA.AX': cba, NVDA: nvda }, span, SAMPLE_LABELS);

  it('is worked out from the holdings alone, in the words the card will have', () => {
    const due = expectedHoldingsCard(book, 'Bought', SAMPLE_LABELS)!;
    expect(due.notes).toEqual(['Since each was bought, to Thu 24 Dec.', 'Each line starts on the day it was bought.', 'The S&P 500 is measured from 1 Mar 2024, the first day drawn.']);
    expect(due.facts).toEqual([expect.stringMatching(/^S&P 500: .*Wed 23 Dec\.$/), expect.stringMatching(/^NVDA: .*Wed 23 Dec\.$/)]);
    expect(due.keys).toEqual([{ name: 'CBA.AX', value: '+50.0%' }, { name: 'NVDA', value: '+80.0%' }]);
    expect(due.notes).toEqual(read('Bought').notes);
    expect(due.facts).toEqual(read('Bought').facts);
    expect(due.keys).toEqual(read('Bought').keys);
  });

  it('has the same lines as the read card over every period', () => {
    for (const span of ['1Y', '1M', '1W'] as const) {
      const [due, card] = [expectedHoldingsCard(book, span, SAMPLE_LABELS)!, read(span)];
      expect([due.notes, due.facts, due.open], span).toEqual([card.notes, card.facts, card.open]);
      expect(due.keys.map((key) => key.name), span).toEqual(card.keys.map((key) => key.name));
      expect(due.chart !== null && due.indexKey !== null, span).toBe(true);
    }
  });

  it('is not guessed when no holding has a dated price', () => {
    expect(expectedHoldingsCard([held({ currentPrice: 150 })], 'Bought')).toBeNull();
  });
});

describe('the period the card opens on', () => {
  it('is since bought when a holding has a purchase day, and the year when none has', () => {
    expect(firstSpan([held({}), held({ symbol: 'AMD', purchaseDate: undefined })])).toBe('Bought');
    // A broker's holdings file brings no dates: every holding still has a line over the year.
    expect(firstSpan([held({ purchaseDate: undefined }), held({ symbol: 'AMD', purchaseDate: undefined })])).toBe('1Y');
  });
});

describe('the dates along the foot of a chart', () => {
  it('names days of the week for a week', () => {
    expect(footDays(['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23'])).toEqual(['Wed', 'Fri', 'Mon', 'Wed']);
  });

  it('gives dates for a month and months for longer, with the year where it changes', () => {
    expect(footDays(['2026-11-23', '2026-12-01', '2026-12-08', '2026-12-23'])).toEqual(['23 Nov', '1 Dec', '8 Dec', '23 Dec']);
    expect(footDays(['2024-03-04', '2025-02-03', '2026-01-05', '2026-12-04'])).toEqual(['Mar 2024', 'Feb 2025', 'Jan 2026', 'Dec']);
  });

  it('always has the first and the last day, and nothing for a single day', () => {
    const days = Array.from({ length: 200 }, (_, place) => new Date(Date.UTC(2026, 0, 1 + place)).toISOString().slice(0, 10));
    const foot = footDays(days);
    expect(foot).toHaveLength(4);
    expect(foot[0]).toBe('Jan 2026');
    expect(foot[3]).toBe('Jul');
    expect(footDays(['2026-12-22', '2026-12-23'])).toEqual(['Tue', 'Wed']);
    expect(footDays(['2026-12-23'])).toEqual([]);
  });
});

describe('you against the S&P 500 since you bought', () => {
  const index = on([98, 100, 110, 120]);
  const nvda = on([95, 100, 130, 150]);

  it('leads with the gap in points, gives both percents, and draws the two lines to those figures', () => {
    const card = youCard([held({})], market(index), { NVDA: nvda }, null, 'Bought');
    expect(card.head).toEqual({ label: 'You against the S&P 500', value: '+30.0 points', tone: 'up', change: '+50.0% against +20.0%', notes: ['Since you bought, to Fri 4 Dec.', 'Price only on both sides: no dividends in either.'] });
    expect(round(card.chart!.own)).toEqual([0, 30, 50]);
    expect(round(card.chart!.index!)).toEqual([0, 10, 20]);
    expect(card.indexKey).toEqual({ name: 'S&P 500, same money', value: '+20.0%' });
    expect(card.facts).toEqual([]);
    expect(card.open).toEqual([]);
  });

  it('says dividends are on both sides when they are, and that the index side is a fund', () => {
    const fund = on([98, 100, 112, 125]);
    const actions = { NVDA: { currency: 'USD', dividends: [{ exDate: '2026-03-01', amount: 1 }], splits: [], readAt: '', closes: {} } };
    const card = youCard([held({})], { ...market(index), funds: { USD: fund, AUD: null } }, { NVDA: nvda }, actions, 'Bought');
    expect(card.head.notes).toEqual(['Since you bought, to Fri 4 Dec.', 'Dividends counted on both sides.']);
    expect(card.head.change).toBe('+51.0% against +25.0%');
    expect(card.facts).toEqual(['The S&P 500 side is an index fund (SPY) with its dividends put back in.']);
  });

  it('works the gap from the two percents as printed, so the three figures agree', () => {
    // 18.46% and 16.34% are 2.12 points apart, and print as 18.5% and 16.3%: the gap printed is 2.2.
    const card = youCard([held({ marketValue: 1184.6 })], market(on([98, 100, 110, 116.34])), { NVDA: nvda }, null, 'Bought');
    expect(card.head.change).toBe('+18.5% against +16.3%');
    expect(card.head.value).toBe('+2.2 points');
  });

  it('gives each side its own day when the shares are priced to a later day than the index', () => {
    const later = held({ currentPrice: 150, priceBarDay: '2026-12-07', priceFinal: true });
    const card = youCard([later], market(index), { NVDA: nvda }, null, 'Bought');
    expect(card.head.notes?.[0]).toBe('Since you bought, with the S&P 500 to Fri 4 Dec.');
    expect(card.head.notes?.[1]).toMatch(/^Share prices: Yahoo Finance, (Monday|Mon 7 Dec)'s close\.$/);
    // The same day on both sides is one sentence, as before.
    expect(youCard([{ ...later, priceBarDay: '2026-12-04' }], market(index), { NVDA: nvda }, null, 'Bought').head.notes?.[0]).toBe('Since you bought, to Fri 4 Dec.');
  });

  it('is red and signed when the index is ahead', () => {
    const card = youCard([held({ marketValue: 1100 })], market(index), { NVDA: nvda }, null, 'Bought');
    expect(card.head).toMatchObject({ value: '-10.0 points', tone: 'down', change: '+10.0% against +20.0%' });
  });

  it('never reads as the whole when a holding was left out, and names it to open', () => {
    const book = [held({}), held({ symbol: 'AMD', purchaseDate: undefined, marketValue: 500 })];
    const card = youCard(book, market(index), { NVDA: nvda, AMD: nvda }, null, 'Bought');
    expect(card.head.label).toBe('Part of your holdings against the S&P 500');
    expect(card.head.notes).toEqual(['1 of your 2 holdings, 75% of their value.', 'Since you bought, to Fri 4 Dec.']);
    expect(card.facts).toEqual(['Price only on both sides: no dividends in either.', 'Left out: AMD (no purchase date).']);
    expect(card.open).toEqual(['AMD']);
  });

  it('draws no line for a purchase on the last day read, and says why', () => {
    const card = youCard([held({ purchaseDate: '2026-12-04' })], market(index), { NVDA: nvda }, null, 'Bought');
    expect(card.head.value).toBe('+50.0 points');
    expect(card.chart).toBeNull();
    expect(card.facts).toEqual(['No line is drawn yet: there is only one day since you bought.']);
  });

  it('gives no figure when no purchase can be counted, and says why', () => {
    const card = youCard([held({ purchaseDate: undefined })], market(index), { NVDA: nvda }, null, 'Bought');
    expect(card.head).toEqual({ label: 'You against the S&P 500', notes: ['Since you bought.'] });
    expect(card.chart).toBeNull();
    expect(card.indexKey).toBeNull();
    expect(card.facts).toEqual(['No return against the S&P 500 for your USD holdings: none could be counted.', 'Left out: NVDA (no purchase date).']);
    expect(card.open).toEqual(['NVDA']);
  });

  it('keeps the figure and says there is no line when the daily prices were not read', () => {
    const card = youCard([held({})], market(index), null, null, 'Bought');
    expect(card.head.value).toBe('+30.0 points');
    expect(card.chart).toBeNull();
    expect(card.facts).toEqual(['No line is drawn: the daily prices of every holding counted could not be read.']);
  });
});

describe('your holdings against the S&P 500 over a period', () => {
  const WEEK = ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23'];
  const index = on([100, 101, 102, 101, 102, 103], WEEK);
  const nvda = on([100, 102, 101, 103, 104, 105], WEEK);
  const before = { purchaseDate: '2026-01-05' };

  it('is named as a period line, with the days it covers, and says how it is measured', () => {
    const card = youCard([held(before)], market(index), { NVDA: nvda }, null, '1W');
    expect(card.head).toEqual({
      label: 'Your holdings against the S&P 500',
      value: '+2.0 points',
      tone: 'up',
      change: '+5.0% against +3.0%',
      notes: ['The week to Wed 23 Dec.'],
    });
    expect(card.facts).toEqual(['Each day, the price move of what you held.']);
    expect(round(card.chart!.own)).toEqual([0, 2, 1, 3, 4, 5]);
    expect(round(card.chart!.index!)).toEqual([0, 1, 2, 1, 2, 3]);
    expect(card.chart!.days).toEqual(['Wed', 'Fri', 'Mon', 'Wed']);
    expect(card.indexKey).toEqual({ name: 'S&P 500', value: '+3.0%' });
  });

  it('starts where you first held, and says so, when that is inside the period', () => {
    const card = youCard([held({ purchaseDate: '2026-12-18' })], market(index), { NVDA: nvda }, null, '1W');
    expect(card.head.notes).toEqual(['From Fri 18 Dec, the first day you held, to Wed 23 Dec.']);
    // The week stays on the axis and both lines start part way along it, at nought: a short line is never stretched.
    expect(round(card.chart!.own)).toEqual([null, null, 0, 1.98, 2.97, 3.96]);
    expect(round(card.chart!.index!).slice(0, 3)).toEqual([null, null, 0]);
    expect(card.chart!.days).toEqual(['Wed', 'Fri', 'Mon', 'Wed']);
  });

  it('ends both on the last day both have when the index is a day behind, and never gives its missing day as your lead', () => {
    const card = youCard([held(before)], market(on([100, 102, 101, 103, 104], WEEK.slice(0, 5))), { NVDA: { ...nvda, lastDayFinished: false } as IndexSeries }, null, '1W');
    expect(card.head).toMatchObject({ value: '0.0 points', change: '+4.0% against +4.0%', notes: ['The week to Tue 22 Dec.'] });
    // The day still trading is not drawn, so nothing is said of it.
    expect(card.facts).toEqual(['Each day, the price move of what you held.']);
  });

  it('takes an index more than a long weekend behind as not read', () => {
    const old = on([98, 99, 100], ['2026-12-01', '2026-12-02', '2026-12-03']);
    const card = youCard([held(before)], market(old), { NVDA: nvda }, null, '1W');
    expect(card.head).toMatchObject({ label: 'Your holdings', value: '+5.0%', notes: ['The week to Wed 23 Dec.'] });
    expect(card.facts).toContain('The S&P 500 could not be read, so your line is drawn alone.');
  });

  it('is part of your holdings when one has no purchase date, and names it to open', () => {
    const card = youCard([held(before), held({ symbol: 'AMD', purchaseDate: undefined })], market(index), { NVDA: nvda, AMD: nvda }, null, '1W');
    expect(card.head.label).toBe('Part of your holdings against the S&P 500');
    expect(card.facts).toEqual(['Each day, the price move of what you held.', 'Left out: AMD (no purchase date).']);
    expect(card.open).toEqual(['AMD']);
  });

  it('gives each holding left out its own reason, in words, and says when it is only part of a share', () => {
    const book = [
      held(before),
      held({ purchaseDate: undefined }),
      held({ symbol: 'AMD', purchaseDate: '2026-12-24' }),
      held({ ...before, symbol: 'MU', splitCheck: 'failed' }),
      held({ ...before, symbol: 'TSLA', splitCheck: 'pending' }),
    ];
    const card = youCard(book, market(index), Object.fromEntries(['NVDA', 'AMD', 'MU', 'TSLA'].map((symbol) => [symbol, nvda])), null, '1W');
    expect(card.facts[1]).toBe('Left out: part of NVDA (no purchase date); MU (split not checked); TSLA (checking for a split); AMD (bought too recently for a line).');
  });

  it('says when the last day is still trading', () => {
    const card = youCard([held(before)], market(index), { NVDA: { ...nvda, lastDayFinished: false } as IndexSeries }, null, '1W');
    expect(card.facts).toEqual(['Each day, the price move of what you held.', 'The last day is still trading, so its point is the day so far.']);
  });

  it('takes the name of the holdings it is given', () => {
    const labels = { since: 'A sample against the S&P 500', period: 'Sample holdings against the S&P 500', part: 'Part of the sample against the S&P 500', one: 'Together', bought: 'Since each was bought', held: 'the sample holdings', buyDay: 'the day it was bought' };
    expect(youCard([held(before)], market(index), { NVDA: nvda }, null, '1W', labels).head.label).toBe('Sample holdings against the S&P 500');
    expect(youCard([held(before)], market(null), { NVDA: nvda }, null, '1W', labels).head.label).toBe('Sample holdings');
    expect(youCard([held(before)], market(on([98, 100, 110, 120])), { NVDA: on([95, 100, 130, 150]) }, null, 'Bought', labels).head.label).toBe('A sample against the S&P 500');
  });

  it('draws your line alone, under its own name, when the index was not read', () => {
    const card = youCard([held(before)], market(null), { NVDA: nvda }, null, '1W');
    expect(card.head).toMatchObject({ label: 'Your holdings', value: '+5.0%', tone: 'up' });
    expect(card.head.change).toBeUndefined();
    expect(card.chart!.index).toBeNull();
    expect(card.indexKey).toBeNull();
    expect(card.facts).toEqual(['Each day, the price move of what you held.', 'The S&P 500 could not be read, so your line is drawn alone.']);
  });

  it('says a holding bought on the last day, or after it, is too recent for a line, with no figure', () => {
    for (const purchaseDate of ['2026-12-23', '2026-12-24']) {
      const card = youCard([held({ purchaseDate })], market(index), { NVDA: nvda }, null, '1W');
      expect(card.head).toEqual({ label: 'Your holdings against the S&P 500', notes: ['The week to Wed 23 Dec.'] });
      expect(card.chart).toBeNull();
      expect(card.facts).toEqual(['No line is drawn.', 'Left out: NVDA (bought too recently for a line).']);
    }
  });

  it('says so when the daily prices were not read', () => {
    const card = youCard([held(before)], market(index), null, null, '1Y');
    expect(card.head.value).toBeUndefined();
    expect(card.facts).toEqual(['No line is drawn: the daily prices of your holdings could not be read.']);
  });
});

describe('a line for each holding', () => {
  const index = on([98, 100, 110, 120]);
  const nvda = on([95, 100, 130, 150]);
  const cba = on([95, 100, 104, 108]);

  it('draws a book in two currencies, each share on its own price, the largest first', () => {
    const book = [held({}), held({ symbol: 'CBA.AX', currency: 'AUD', marketValue: 5000 })];
    const card = holdingsCard(book, market(index), { NVDA: nvda, 'CBA.AX': cba }, 'Bought');
    expect(card.notes).toEqual(['Since you bought, to Fri 4 Dec.', 'Each line starts on the day you bought.']);
    expect(card.keys).toEqual([{ name: 'CBA.AX', value: '+8.0%' }, { name: 'NVDA', value: '+50.0%' }]);
    expect(card.indexKey).toEqual({ name: 'S&P 500', value: '+20.0%' });
    expect(card.chart!.lines.map((line) => line.name)).toEqual(['CBA.AX', 'NVDA']);
    expect(card.chart!.days).toHaveLength(3);
    expect(card.facts).toEqual([]);
  });

  it('never says "you" of Look around\'s sample, over any span or when nothing was read', () => {
    const book = [held({}), held({ symbol: 'CBA.AX', currency: 'AUD', marketValue: 5000 })];
    const cards = (['Bought', '1M'] as const).flatMap((span) => [holdingsCard(book, market(index), { NVDA: nvda, 'CBA.AX': cba }, span, SAMPLE_LABELS), holdingsCard(book, market(index), null, span, SAMPLE_LABELS)]);
    expect(cards[0]!.notes).toEqual(['Since each was bought, to Fri 4 Dec.', 'Each line starts on the day it was bought.']);
    expect(JSON.stringify([cards, SAMPLE_LABELS])).not.toMatch(/\byour?\b/i);
  });

  it('says where the index is measured from when the holdings were bought on different days', () => {
    const book = [held({}), held({ symbol: 'AMD', purchaseDate: '2026-06-01', averagePrice: 130 })];
    const card = holdingsCard(book, market(index), { NVDA: nvda, AMD: nvda }, 'Bought');
    expect(card.notes).toEqual(['Since you bought, to Fri 4 Dec.', 'Each line starts on the day you bought.', 'The S&P 500 is measured from 5 Jan 2026, the first day drawn.']);
  });

  it('gives each holding with no line its own reason, and names the ones a date would fix', () => {
    const book = [held({}), held({ symbol: 'AMD', purchaseDate: undefined }), held({ symbol: 'TSLA', marketValue: Number.NaN })];
    const card = holdingsCard(book, market(index), { NVDA: nvda, AMD: nvda, TSLA: nvda }, 'Bought');
    expect(card.keys.map((key) => key.name)).toEqual(['NVDA']);
    expect(card.facts).toEqual(['No line for TSLA (no price); AMD (no purchase date).']);
    expect(card.open).toEqual(['AMD']);
  });

  it('gives an unclear share count the reason the rest of the page gives', () => {
    const book = [held({}), held({ symbol: 'AMD', marketValue: Number.NaN, purchaseDate: undefined, splitUnclear: true })];
    expect(holdingsCard(book, market(index), { NVDA: nvda, AMD: nvda }, 'Bought').facts).toEqual(['No line for AMD (share count unclear after a split).']);
  });

  it('counts the names past the first three when many have no line for one reason', () => {
    const names = ['AMD', 'MSFT', 'TSLA', 'AAPL', 'META'];
    const book = [held({}), ...names.map((symbol) => held({ symbol, purchaseDate: undefined }))];
    const card = holdingsCard(book, market(index), Object.fromEntries(['NVDA', ...names].map((symbol) => [symbol, nvda])), 'Bought');
    // The largest first, then by name where they are worth the same.
    expect(card.facts).toEqual(['No line for AAPL, AMD, META and 2 more (no purchase date).']);
    expect(card.open).toEqual(['AAPL', 'AMD', 'META', 'MSFT', 'TSLA']);
  });

  it('draws the lines without the index when it was not read, and says so', () => {
    const card = holdingsCard([held({})], market(null), { NVDA: nvda }, 'Bought');
    expect(card.chart!.index).toBeNull();
    expect(card.indexKey).toBeNull();
    expect(card.facts).toEqual(['The S&P 500 could not be read, so it is not drawn.']);
  });

  it('gives a share the figure its row in the list gives, and the day of that price', () => {
    // 400 at 39.78 is 15,912, and 29.95 to buy them is 15,941.95. At 58.67 they are worth 23,468: up 7,526.05, or 47.2%.
    // On the price paid alone it read 47.5%, beside 47.2% in the list.
    const bhp = held({ symbol: 'BHP.AX', currency: 'AUD', quantity: 400, averagePrice: 39.78, brokerageFee: 29.95, marketValue: 23468, unrealisedPnl: 7526.05, unrealisedPnlPercent: (7526.05 / 15941.95) * 100, priceBarDay: '2026-12-03' });
    const card = holdingsCard([held({}), bhp], market(index), { NVDA: nvda, 'BHP.AX': on([40, 41, 50, 58.5]) }, 'Bought');
    expect(card.keys.find((key) => key.name === 'BHP.AX')!.value).toBe('+47.2%');
    expect(card.keys.find((key) => key.name === 'BHP.AX')!.value).toBe(`+${bhp.unrealisedPnlPercent.toFixed(1)}%`);
    expect(card.facts).toEqual(['BHP.AX: price from Thu 3 Dec.']);
  });

  it('over a period, says each line is the share\'s price', () => {
    const days = ['2026-11-20', '2026-11-23', '2026-12-08', '2026-12-23'];
    const card = holdingsCard([held({})], market(on([99, 100, 103, 105], days)), { NVDA: on([90, 100, 120, 138], days) }, '1M');
    expect(card.notes).toEqual(['The month to Wed 23 Dec.', 'Each line is that share\'s price over the month.']);
    expect(card.keys).toEqual([{ name: 'NVDA', value: '+38.0%' }]);
    expect(card.indexKey).toEqual({ name: 'S&P 500', value: '+5.0%' });
  });

  it('over a period, starts a share bought inside it on that day, and says so', () => {
    const days = ['2026-11-20', '2026-11-23', '2026-12-08', '2026-12-23'];
    const card = holdingsCard([held({ purchaseDate: '2026-12-08' })], market(on([99, 100, 103, 105], days)), { NVDA: on([90, 100, 120, 138], days) }, '1M');
    expect(card.notes).toEqual(['The month to Wed 23 Dec.', 'Each line is that share\'s price, from the day you bought it if later.', 'The S&P 500 is measured from 23 Nov 2026, the first day drawn.']);
    expect(round(card.chart!.lines[0]!.points)).toEqual([null, 0, 15]);
    expect(card.keys).toEqual([{ name: 'NVDA', value: '+15.0%' }]);
  });

  it('names a share with no price at the start of the period, and the day its line starts', () => {
    const days = ['2026-11-20', '2026-11-23', '2026-12-08', '2026-12-23'];
    const book = [held({}), held({ symbol: 'NEWCO', purchaseDate: undefined, marketValue: 100 })];
    const card = holdingsCard(book, market(on([99, 100, 103, 105], days)), { NVDA: on([90, 100, 120, 138], days), NEWCO: on([10, 12], ['2026-12-08', '2026-12-23']) }, '1M');
    expect(card.facts).toEqual(['NEWCO starts on 8 Dec 2026, the first day it has a price.']);
    expect(card.keys).toEqual([{ name: 'NVDA', value: '+38.0%' }, { name: 'NEWCO', value: '+20.0%' }]);
  });

  it('gives the last close of a share whose market ended a day before the others', () => {
    const us = on([90, 100, 120, 138], ['2026-11-20', '2026-11-23', '2026-12-08', '2026-12-23']);
    const asx = on([40, 41, 42], ['2026-11-23', '2026-12-23', '2026-12-24']);
    const book = [held({}), held({ symbol: 'AMD' }), held({ symbol: 'BHP.AX', currency: 'AUD', marketValue: 100 })];
    const card = holdingsCard(book, market(us), { NVDA: us, AMD: us, 'BHP.AX': asx }, '1M');
    expect(card.notes[0]).toBe('The month to Thu 24 Dec.');
    expect(card.facts).toEqual(['S&P 500: last close Wed 23 Dec.', 'AMD and NVDA: last close Wed 23 Dec.']);
  });

  it('says the US dollar shares have no line when two currencies are held and the rate was not read', () => {
    const book = [held({}), held({ symbol: 'CBA.AX', currency: 'AUD' })];
    const card = holdingsCard(book, market(index, null), { NVDA: nvda, 'CBA.AX': cba }, 'Bought');
    expect(card.keys.map((key) => key.name)).toEqual(['CBA.AX']);
    expect(card.facts).toEqual(['No line for NVDA (no exchange rate).']);
  });

  it('says so when nothing can be drawn', () => {
    const card = holdingsCard([held({})], market(index), null, 'Bought');
    expect(card.chart).toBeNull();
    expect(card.facts).toEqual(['No line is drawn: the daily prices of your holdings could not be read.']);
  });
});
