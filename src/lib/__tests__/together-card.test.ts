/** What "How your holdings move together" says: its words, its order, its scales and one day's hours. Made-up holdings; the days are fixed. */
import { describe, expect, it } from 'vitest';
import { DAYS, FOUR, made, NEW_SHARE, QUIET, STATES } from '@/app/visual-library/moves-together/sample';
import { changeWords, coverWords, daySessions, daySource, fallDates, fallsScale, fellWords, isReady, lastCloses, mostOfFall, moveWords, outLines, sharedCard, sizeWords, togetherCard, type PastFall } from '@/lib/together-card';

const card = (names: Parameters<typeof made>[0], index?: Parameters<typeof made>[1]) => {
  const { holdings, read } = made(names, index);
  return togetherCard(holdings, read.closes, read.market.audPerUsd, { USD: read.market.indices.USD!, AUD: read.market.indices.AUD })!;
};
const state = (name: string) => {
  const { names, index } = STATES.find((one) => one.name === name)!;
  return card(names, index);
};

describe('the words', () => {
  it('never reads a small fall as none', () => {
    expect([moveWords(-3.32), moveWords(-0.02), moveWords(0), moveWords(1.26)]).toEqual(['-3.3%', '-0.02%', '0.0%', '+1.3%']);
    expect([sizeWords(-5), sizeWords(-0.001)]).toEqual(['5.0%', '0.00%']);
    expect([changeWords(-18309.4), changeWords(410), changeWords(0.2)]).toEqual(['-A$18,309', '+A$410', 'A$0']);
  });

  it('never rounds the money counted up to all of it, or up to the half it needs', () => {
    expect([coverWords(49.9), coverWords(50), coverWords(94.6), coverWords(99.7), coverWords(100)]).toEqual(['49%', '50%', '95%', 'over 99%', '100%']);
  });

  it('says how many fell', () => {
    expect([fellWords(2, 2), fellWords(4, 4), fellWords(3, 4), fellWords(12, 12)]).toEqual(['Both fell', 'All four fell', '3 of 4 fell', 'All 12 fell']);
  });
});

describe('the first card', () => {
  it('draws the worst days in date order and names the deepest', () => {
    const drawn = state('drawn');
    expect(drawn).toMatchObject({ title: 'How your holdings move together', last: '2026-12-23', source: 'Prices: Yahoo Finance, Wed 23 Dec close' });
    if (drawn.first.kind !== 'ready') throw new Error(drawn.first.kind);
    const { worst, deepest, of, days, counts } = drawn.first;
    expect({ of, days, counts, drawn: worst.length }).toEqual({ of: 4, days: 261, counts: null, drawn: 10 });
    expect(worst.map(({ day }) => day)).toEqual([...worst.map(({ day }) => day)].sort());
    // New York's Monday 13 July is the ASX's Tuesday.
    expect(worst[deepest]).toMatchObject({ day: '2026-07-14', place: 'The worst of 261 days', fell: 4 });
    expect(worst.map(({ place }) => place)).toContain('Third worst of 261 days');
  });

  it('names who is left out and why, with the year when it is not this one', () => {
    const { first } = state('left out');
    expect(first).toMatchObject({
      kind: 'ready',
      counts: {
        line: "Counts 7 of your 9, 95% of today's money",
        out: [
          { symbols: ['VGQ.AX'], why: 'prices held since 3 Nov, 36 days' },
          { symbols: ['WBQ'], why: 'no price since 27 Aug 2025' },
        ],
      },
    });
  });

  it('says prices are late when several went quiet on one day, and never that a share stopped trading', () => {
    const { first } = state('late');
    expect(first).toMatchObject({ kind: 'ready', counts: { out: [{ symbols: ['KTE.AX', 'WMW.AX'], why: 'prices are late, last one 16 Dec' }] } });
    const { holdings, read } = made([FOUR[0]!, { ...FOUR[1]!, read: null }]);
    expect(holdings).toHaveLength(2);
    expect(outLines([], [{ symbol: 'NWRQ', reason: 'read' }], read.closes, '2026-12-23')).toEqual([{ symbols: ['NWRQ'], why: 'prices could not be read just now' }]);
  });

  it('gives a share in a third currency a reason that is true though the US dollar rate was read', () => {
    const { holdings, read } = made(FOUR);
    const london = { ...holdings[0]!, symbol: 'VOD.L', currency: 'GBP' };
    const drawn = togetherCard([...holdings, london], { ...read.closes, 'VOD.L': read.closes.NWRQ! }, read.market.audPerUsd, { USD: read.market.indices.USD!, AUD: read.market.indices.AUD })!;
    expect(read.market.audPerUsd).not.toBeNull();
    // It could be the biggest holding, so the other four are never called all of today's money.
    expect(drawn.first).toMatchObject({ kind: 'ready', counts: { line: 'Counts 4 of your 5, 100% of the money Lyra can value today', out: [{ symbols: ['VOD.L'], why: 'no rate for its currency today' }] } });
    expect(drawn.shared).toMatchObject({ value: '73%', note: '3 of 5 holdings, A$63,070. Not counted: VOD.L.' });
    expect(drawn.falls).toMatchObject({ kind: 'ready', counts: { line: 'Counts 4 of your 5, 100% of the money Lyra can value today' } });
  });

  it('never calls the ASX shares all of the money when the US dollar rate could not be read', () => {
    const { holdings, read } = made(FOUR);
    const drawn = togetherCard(holdings, read.closes, null, { USD: read.market.indices.USD!, AUD: read.market.indices.AUD })!;
    expect(drawn.first).toMatchObject({ kind: 'ready', counts: { line: 'Counts 3 of your 4, 100% of the money Lyra can value today', out: [{ symbols: ['NWRQ'], why: 'no rate for its currency today' }] } });
    expect(drawn.shared).toMatchObject({ value: '100%', what: 'Listed on the ASX', note: '3 of 4 holdings, A$63,070. Not counted: NWRQ.' });
  });

  it('says the same for a share with no price today, and keeps the usual words when every share has a worth', () => {
    const { holdings, read } = made([...FOUR, { ...QUIET, worth: null }]);
    const drawn = togetherCard(holdings, read.closes, read.market.audPerUsd, { USD: read.market.indices.USD!, AUD: read.market.indices.AUD })!;
    expect(drawn).toMatchObject({ ofWhat: 'the money Lyra can value today', allValued: false, shared: { note: '3 of 5 holdings, A$63,070. Not counted: WBQ.' } });
    expect(state('drawn')).toMatchObject({ ofWhat: "today's money", allValued: true });
  });

  it('has one card for one holding, and one for one left to count', () => {
    expect(state('one')).toMatchObject({ title: 'How your holding moves', first: { kind: 'one', held: 'one', counts: null } });
    expect(state('one left')).toMatchObject({ title: 'How your holdings move together', first: { kind: 'one', held: 'more', counts: { line: "Counts 1 of your 2, 89% of today's money" } } });
  });

  it('says when there are too few days, and when it is too little of the money', () => {
    expect(state('too few days').first).toMatchObject({ kind: 'days', count: 26, of: 2, since: ['3 Nov', '17 Nov'] });
    expect(state('too little money').first).toMatchObject({ kind: 'money', rows: [{ symbols: ['VGQ.AX'], why: 'prices held since 3 Nov, 36 days', aud: 41_760 }] });
  });

  it('draws nothing when nothing held has a worth', () => {
    const { holdings, read } = made(FOUR.map((name) => ({ ...name, worth: null })));
    expect(togetherCard(holdings, read.closes, 1.5, { USD: read.market.indices.USD!, AUD: read.market.indices.AUD })).toBeNull();
  });
});

describe('the biggest thing they share', () => {
  it('is where they are listed, never where a company is from', () => {
    expect(state('drawn').shared).toMatchObject({
      value: '73%', what: 'Listed on the ASX', note: '3 of 4 holdings, A$63,070', sector: null, credit: false,
      parts: [{ name: 'On the ASX', aud: 63_070 }, { name: 'In the US', aud: 23_330 }],
    });
  });

  it('is nothing for one holding', () => {
    expect(sharedCard(made(FOUR.slice(0, 1)).holdings, 1.5)).toBeNull();
  });
});

describe('past falls of the S&P 500', () => {
  it('shows the two deepest that are over, on today\'s holdings', () => {
    const { falls } = state('drawn');
    if (falls?.kind !== 'ready') throw new Error('no falls');
    expect(falls.falls.map(({ name }) => name)).toEqual(['2022', '2025']);
    expect(falls.what).toBe("Today's holdings in 2022");
    expect(fallDates(falls.first)).toBe('3 Jan to 12 Oct 2022');
    expect(falls.first.pct).toBeCloseTo(-25.42, 2);
    // The names' losses are the whole loss.
    expect(falls.first.on.names.reduce((sum, { money }) => sum + money, 0)).toBeCloseTo(falls.first.on.money, 6);
    // A$8,737 of A$15,410.
    expect(mostOfFall(falls.first)).toBe('NWRQ made 57% of the fall');
    const { marks, bottom } = fallsScale(falls.falls, 20);
    expect(bottom).toBeGreaterThan(25.4);
    expect(marks.every((mark) => mark < bottom)).toBe(true);
  });

  it('gives two falls that began in one year their months', () => {
    const index = { dates: DAYS, closes: DAYS.map((day, at) => (day >= '2025-02-03' && day < '2025-04-01' ? 80 : day >= '2025-08-01' && day < '2025-10-01' ? 85 : 100 + at / 1000)) };
    const { falls } = card(FOUR, index);
    if (falls?.kind !== 'ready') throw new Error('no falls');
    expect(falls.falls.map(({ name }) => name)).toEqual(['Jan 2025', 'Jul 2025']);
  });

  it('does not count a fall that is over only on a day still trading', () => {
    const index = { dates: DAYS, closes: DAYS.map((_, at) => (at > DAYS.length - 30 && at < DAYS.length - 1 ? 80 : 100 + at / 1000)) };
    expect(card(FOUR, index).falls).toEqual({ kind: 'none' });
  });

  it('says when there was none, and when too little of the money had prices then', () => {
    expect(state('no fall').falls).toEqual({ kind: 'none' });
    expect(state('too little money').falls).toEqual({ kind: 'money', says: ['VGQ.AX had no price then.', "The rest is 44% of today's money."] });
  });

  it('names one that made most of a fall only when that is true', () => {
    const { falls } = card(FOUR.map((name) => ({ ...name, aud: 10_000, beta: 0.5 })));
    if (falls?.kind !== 'ready') throw new Error('no falls');
    expect(falls.falls.filter(isReady).map(mostOfFall)).toEqual([null, null]);
    const rose = { ...falls.first, on: { ...falls.first.on, money: 100 } } as PastFall;
    expect(isReady(rose) && mostOfFall(rose)).toBeNull();
  });
});

describe('the day of the prices', () => {
  const end = (symbol: string, day: string) => ({ symbol, market: symbol.endsWith('.AX') ? 'ASX' as const : 'US' as const, day });
  it('is one day only when every share ends on it', () => {
    expect(lastCloses([end('HLA.AX', '2026-12-23'), end('NWRQ', '2026-12-23')])).toBe('Prices: Yahoo Finance, Wed 23 Dec close');
  });

  it('says so when they differ, by market or by name', () => {
    expect(lastCloses([end('NWRQ', '2026-12-23'), end('HLA.AX', '2026-12-24'), end('KTE.AX', '2026-12-24')])).toBe('Prices: Yahoo Finance, last closes differ: ASX Thu 24 Dec, US Wed 23 Dec');
    expect(lastCloses([end('HLA.AX', '2026-12-24'), end('WMW.AX', '2026-12-24'), end('KTE.AX', '2026-12-22'), end('NWRQ', '2026-12-23')]))
      .toBe('Prices: Yahoo Finance, last closes differ: HLA.AX and WMW.AX Thu 24 Dec, US Wed 23 Dec, KTE.AX Tue 22 Dec');
    expect(state('left out').source).toBe('Prices: Yahoo Finance, last closes differ: 8 shares Wed 23 Dec, WBQ 27 Aug 2025');
  });

  it('has New York on the day before in one past day', () => {
    const open = ['2026-07-10', '2026-07-13', '2026-07-14'];
    expect(daySource('2026-07-14', ['NWRQ', 'HLA.AX'], open)).toBe('Prices: Yahoo Finance, ASX Tue 14 Jul close, US Mon 13 Jul close');
    expect(daySource('2026-07-14', ['HLA.AX'], open)).toBe('Prices: Yahoo Finance, Tue 14 Jul close');
  });
});

describe('one day, in Sydney time', () => {
  const both = ['NWRQ', 'HLA.AX', 'KTE.AX', 'WMW.AX'];
  it('has New York close that morning, before the ASX opens', () => {
    // 4pm in New York on Monday 13 July 2026 is 6am on Tuesday in Sydney. The line runs from 10pm to 6pm, 20 hours.
    expect(daySessions('2026-07-14', both, ['2026-07-10', '2026-07-13', '2026-07-14'])).toEqual([
      { name: 'New York: NWRQ', closed: 'closed 6am', left: 7.5, width: 32.5 },
      { name: 'ASX: the other three', closed: 'closed 4pm', left: 60, width: 30 },
    ]);
  });

  it('says the day when New York closed before a weekend, in each city\'s own summer time', () => {
    // Friday 18 December 2026: 4pm in New York is 8am on Saturday in Sydney.
    expect(daySessions('2026-12-21', both, ['2026-12-18'])!.map(({ closed }) => closed)).toEqual(['closed Sat 8am', 'closed 4pm']);
    // The day after Thanksgiving is a short one: 1pm in New York is 5am on Saturday.
    expect(daySessions('2026-11-30', both, ['2026-11-27'])![0]!.closed).toBe('closed Sat 5am');
  });

  it('is left out when only one market is held', () => {
    expect(daySessions('2026-07-14', ['HLA.AX', 'KTE.AX'], ['2026-07-13'])).toBeNull();
    expect(daySessions('2026-07-14', ['NWRQ'], ['2026-07-13'])).toBeNull();
  });
});

it('keeps the made-up names it is tested with', () => {
  expect([NEW_SHARE.symbol, QUIET.symbol]).toEqual(['VGQ.AX', 'WBQ']);
});
