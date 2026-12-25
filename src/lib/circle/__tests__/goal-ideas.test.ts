import { describe, expect, it } from 'vitest';
import type { Scan } from '@/lib/circle/briefing-edition';
import { goalIdeas, ownCompanies, strongRecord, type GoalIdeaRows } from '@/lib/circle/goal-ideas';
import { composeGoalNote } from '@/lib/circle/goal-note';
import { isTradingDayOn } from '@/lib/market-calendar';
import type { ScoreTestRow } from '@/lib/score-test';
import { paperBotHref, readPaperBotStart } from '@/lib/trading/paper-bot-link';

const practice = (symbol: string) => (readPaperBotStart({ symbol }) ? paperBotHref(symbol) : null);
// Every company and figure here is made up. The rows have the shape the database returns: numbers may be text.
const LAST = '2026-12-23T20:30:00+00:00';
const BEFORE = '2026-12-22T20:30:00+00:00';
const MONTH = '2026-11-23T20:30:00+00:00';

const bar = (symbol: string, candle_time: string, close: number, status = 'neutral', score = 40): Scan => ({ symbol, candle_time, signal_status: status, signal_score: score, raw_payload: { close } });
const buy = (over: Record<string, unknown> = {}) => ({
  symbol: 'HLSX', owner_cik: 1001, role: 'director', traded_on: '2026-12-18', filed_on: '2026-12-21', shares: '1000', value_usd: '1300000', planned: false,
  source_url: 'https://www.sec.gov/Archives/hlsx-1', read_at: '2026-12-22T01:00:00Z', ...over,
});
const outcome = (symbol: string, at: string, return_20d: number | null, signal_status = 'strong_setup'): ScoreTestRow => ({ symbol, signal_status, signal_candle_time: at, return_1d: null, return_5d: null, return_20d, return_60d: null, scan_return_20d: null, index_return_20d: null });

const rows = {
  date: '2026-12-24',
  scans: [bar('HLSX', LAST, 118.4, 'strong_setup', 74), bar('QLGT', LAST, 50), bar('BNTX', LAST, 20, 'strong_setup', 81), bar('DULL', LAST, 10, 'watchlist_setup', 60)],
  prior: [bar('HLSX', BEFORE, 116.31), bar('BNTX', BEFORE, 20)],
  month: [bar('HLSX', MONTH, 106.67), bar('BNTX', MONTH, 25)],
  priceSource: 'yfinance',
  companies: [
    { symbol: 'HLSX', company_name: 'Harbourline Security', industry: 'Cybersecurity' },
    { symbol: 'QLGT', company_name: 'Quillgate', industry: 'Cybersecurity' },
    { symbol: 'BNTX', company_name: 'Bentley Works', industry: 'Software' },
    { symbol: 'DULL', company_name: 'Dullstone', industry: 'Software' },
  ],
  insiders: [buy(), buy({ owner_cik: 1002, filed_on: '2026-12-16', traded_on: '2026-12-14', source_url: 'https://www.sec.gov/Archives/hlsx-2' })],
  sales: [
    { symbol: 'HLSX', growth: 14.2, quarterTo: '2026-10-31', source: 'SEC 10-Q', filed: '2026-12-04' },
    { symbol: 'HLSX', growth: 99, quarterTo: '2026-07-31', source: 'SEC 10-Q', filed: '2026-09-03' },
    { symbol: 'DULL', growth: 55, quarterTo: '2026-10-31', source: 'SEC 10-Q', filed: '2026-12-04' },
  ],
  earnings: [
    { symbol: 'HLSX', date: '2027-04-28', source: 'Company notice', readAt: '2026-12-23T01:00:00Z' },
    { symbol: 'HLSX', date: '2027-01-06', source: 'Company notice', readAt: '2026-12-23T01:00:00Z' },
  ],
  outcomes: [outcome('AAAX', '2026-10-01T15:30:00Z', 4), outcome('BBBX', '2026-10-01T15:30:00Z', -9), outcome('CCCX', '2026-10-02T15:30:00Z', 0.2)],
  labelledOn: '2026-12-23',
} satisfies GoalIdeaRows;
const ideas = (over: Partial<GoalIdeaRows> = {}) => goalIdeas({ ...rows, ...over })!;
const one = (over: Partial<GoalIdeaRows> = {}, symbol = 'HLSX') => ideas(over).find((i) => i.symbol === symbol);
const reason = (kind: string, over: Partial<GoalIdeaRows> = {}) => one(over)?.reasons.find((r) => r.kind === kind);
const risk = (kind: string, over: Partial<GoalIdeaRows> = {}, symbol = 'HLSX') => one(over, symbol)?.risks.find((r) => r.kind === kind);

describe('the companies the goal message may show', () => {
  it('reads as the whole message, from stored rows', () => {
    const note = composeGoalNote({
      date: rows.date, goal: { state: 'unread' }, invited: false, ideas: ideas(), past: [], shown: [],
      own: ownCompanies(['qlgt'], ['DULL'], rows.companies),
    }, 'https://lyra.test', practice)!;
    expect(note.text.replace(/<[^>]+>/g, '')).toBe(`🧭 Lyra goal · Thu 24 Dec
Your goal could not be read today.

💡 Worth a look
🔺 Harbourline Security (HLSX) US$118.40 (+1.8%)
Same industry as Quillgate, which you hold
• 2 insiders bought US$2.6M of shares, filed since 16 Dec (SEC Form 4, 21 Dec)
• Sales for the quarter to 31 Oct up 14% on a year before (SEC 10-Q, 4 Dec)
• 1 of 3 strong setups like this were up after costs 20 trading days later, not yet shown to beat simply holding (Track Record, 23 Dec)

⚖️ What could go wrong
• Results due 6 Jan can move it sharply either way (Company notice, 23 Dec)
• The worst of those 3 fell 9% (Track Record, 23 Dec)

Prices: Yahoo Finance, Wed 23 Dec close
Research, not financial advice · You decide`);
  });

  it('puts insiders buying before a higher score, and leaves out a company with nothing new', () => {
    expect(ideas().map((i) => i.symbol)).toEqual(['HLSX', 'BNTX']);
    expect(ideas({ insiders: [] }).map((i) => i.symbol)).toEqual(['BNTX', 'HLSX']);
    // Two buyers before one, however large the one.
    const lone = buy({ symbol: 'QLGT', value_usd: 90_000_000, source_url: 'https://www.sec.gov/Archives/qlgt-1' });
    expect(ideas({ insiders: [...rows.insiders, lone] }).map((i) => i.symbol)).toEqual(['HLSX', 'QLGT', 'BNTX']);
  });

  it('counts each insider once and adds up what they paid', () => {
    const again = buy({ value_usd: 400_000, traded_on: '2026-12-21', filed_on: '2026-12-22', source_url: 'https://www.sec.gov/Archives/hlsx-3' });
    expect(reason('insiders', { insiders: [...rows.insiders, again] })).toMatchObject({ people: 2, usd: 3_000_000, since: '2026-12-16', on: '2026-12-22', key: 'https://www.sec.gov/Archives/hlsx-3' });
    // A corrected filing is stored beside the first, at its own address: only the newest counts, in either order.
    const corrected = buy({ value_usd: 1_100_000, filed_on: '2026-12-22', source_url: 'https://www.sec.gov/Archives/hlsx-1a' });
    for (const insiders of [[buy(), corrected], [corrected, buy()]]) {
      expect(reason('insiders', { insiders })).toMatchObject({ people: 1, usd: 1_100_000, since: '2026-12-22', key: 'https://www.sec.gov/Archives/hlsx-1a' });
    }
    // The same filing read twice is one purchase.
    expect(reason('insiders', { insiders: [buy(), buy()] })).toMatchObject({ people: 1, usd: 1_300_000 });
  });

  it.each([
    ['was planned', { planned: true }],
    ['had no value', { value_usd: 0 }],
  ])('takes the first filing out when its correction says the purchase %s', (_what, change) => {
    const corrected = buy({ ...change, filed_on: '2026-12-22', source_url: 'https://www.sec.gov/Archives/hlsx-1a' });
    for (const insiders of [[buy(), corrected], [corrected, buy()]]) expect(reason('insiders', { insiders })).toBeUndefined();
    // Filed on the same day, the two cannot be put in order, so the one that claims less is kept.
    const sameDay = { ...corrected, filed_on: '2026-12-21' };
    for (const insiders of [[buy(), sameDay], [sameDay, buy()]]) expect(reason('insiders', { insiders })).toBeUndefined();
  });

  it('tells a purchase whose correction says it was not planned after all', () => {
    const first = buy({ planned: true });
    const corrected = buy({ filed_on: '2026-12-22', source_url: 'https://www.sec.gov/Archives/hlsx-1a' });
    for (const insiders of [[first, corrected], [corrected, first]]) expect(reason('insiders', { insiders })).toMatchObject({ people: 1, usd: 1_300_000, since: '2026-12-22' });
  });

  it.each([
    ['made under a plan set in advance', { planned: true }],
    ['with no value', { value_usd: 0 }],
    ['with no buyer on file', { owner_cik: null }],
    ['with no trading day', { traded_on: null }],
    ['with a trading day that does not exist', { traded_on: '2026-11-31' }],
    ['filed more than 30 days ago', { filed_on: '2026-11-20', traded_on: '2026-11-19' }],
    ['filed after today', { filed_on: '2026-12-25' }],
    ['dated after it was filed', { traded_on: '2026-12-22' }],
    ['linked to somewhere else', { source_url: 'https://example.test/hlsx' }],
    ['by someone who is not an insider', { role: 'other' }],
  ])('does not tell a purchase %s', (_, over) => {
    expect(reason('insiders', { insiders: [buy(over)] })).toBeUndefined();
  });

  it('does not offer a fund, or a name with no company on file', () => {
    expect(one({ companies: [{ symbol: 'HLSX', company_name: 'Harbourline Security', industry: null }] })).toBeUndefined();
    expect(one({ companies: [] })).toBeUndefined();
  });
});

describe('a part that could not be read', () => {
  it.each(['scans', 'prior', 'month', 'companies', 'insiders', 'sales', 'earnings', 'outcomes'] as const)('chooses nothing without %s, and does not call it an empty list', (part) => {
    expect(goalIdeas({ ...rows, [part]: null })).toBeNull();
    expect(goalIdeas({ ...rows, [part]: [] })).not.toBeNull();
  });

  it('chooses nothing without the yardsticks or the day the setups were labelled, either of which could hide a fail', () => {
    const bare = rows.outcomes.map(({ scan_return_20d: _scan, index_return_20d: _index, ...row }) => row);
    expect(goalIdeas({ ...rows, outcomes: bare })).toBeNull();
    expect(goalIdeas({ ...rows, labelledOn: null })).toBeNull();
  });
});

describe('its figures', () => {
  it('takes the sales of the newest quarter, as a reason when it grew and a risk when it fell', () => {
    expect(reason('revenue')).toMatchObject({ pct: 14.2, quarterTo: '2026-10-31', source: 'SEC 10-Q', on: '2026-12-04' });
    const fell = { sales: [{ ...rows.sales[0]!, growth: -4 }] };
    expect(reason('revenue', fell)).toBeUndefined();
    expect(risk('revenue', fell)).toMatchObject({ pct: -4 });
    const flat = { sales: [{ ...rows.sales[0]!, growth: null }] };
    expect(reason('revenue', flat) ?? risk('revenue', flat)).toBeUndefined();
    expect([one(), one(fell), one(flat), one({ sales: [] }), one({ sales: [{ ...rows.sales[0]!, growth: 0 }] })].map((idea) => idea!.salesUnknown ?? false)).toEqual([false, false, true, true, false]);
  });

  it('takes the next results date, and none that has passed or has no source', () => {
    expect(risk('results')).toMatchObject({ due: '2027-01-06', source: 'Company notice', on: '2026-12-23' });
    const [later] = rows.earnings;
    expect(risk('results', { earnings: [{ ...later!, date: '2026-12-23' }] })).toBeUndefined();
    expect(risk('results', { earnings: [{ ...later!, source: null }] })).toBeUndefined();
    expect(risk('results', { earnings: [{ ...later!, readAt: null }] })).toBeUndefined();
  });

  it('tells nothing that came from Finnhub, whose terms are not settled', () => {
    const finnhub = 'Finnhub earnings and economic calendar';
    const over = { earnings: rows.earnings.map((row) => ({ ...row, source: finnhub })), sales: rows.sales.map((row) => ({ ...row, source: finnhub })), priceSource: finnhub };
    expect(risk('results', over) ?? reason('revenue', over) ?? risk('run', over) ?? one(over)!.price).toBeNull();
  });

  it('gives the closing price, its day move and its 30-day run', () => {
    expect(one()!.price).toMatchObject({ value: 118.4, source: 'Yahoo Finance', on: '2026-12-23' });
    expect(one()!.price!.change).toBeCloseTo(1.8, 1);
    expect(risk('run')).toMatchObject({ days: 30, source: 'Yahoo Finance', on: '2026-12-23' });
    expect((risk('run', {}, 'BNTX') as { pct: number }).pct).toBeCloseTo(-20);
  });

  it('gives no price before the close, or with no source, and still offers the company', () => {
    const early = rows.scans.map((s) => ({ ...s, candle_time: '2026-12-23T18:30:00+00:00' }));
    for (const over of [{ scans: early }, { priceSource: null }]) {
      expect(one(over)!.price).toBeNull();
      expect(risk('run', over)).toBeUndefined();
    }
    // On a half day the 12:30pm bar in New York is the last one.
    const half = rows.scans.map((s) => ({ ...s, candle_time: '2026-12-24T17:30:00+00:00' }));
    expect(one({ date: '2026-12-25', scans: half })!.price).toMatchObject({ on: '2026-12-24' });
  });

  it('does not call a share split a move', () => {
    const split = { prior: [bar('HLSX', BEFORE, 473)], month: [bar('HLSX', MONTH, 470)] };
    expect(one(split)!.price).toMatchObject({ value: 118.4, change: null });
    expect(risk('run', split)).toBeUndefined();
  });

  it('offers no setup or price from a scan more than five days old', () => {
    expect(ideas({ date: '2026-12-29', insiders: [] })).toEqual([]);
    expect(ideas({ date: '2026-12-28', insiders: [] })).toHaveLength(2);
    expect(ideas({ scans: [], prior: [], month: [] }).map((i) => [i.symbol, i.price])).toEqual([['HLSX', null]]);
  });
});

describe('what strong setups did next', () => {
  it('counts a stock once in each four-week stretch, not once an hour', () => {
    const hourly = Array.from({ length: 30 }, (_, i) => outcome('AAAX', new Date(Date.parse('2026-10-01T15:30:00Z') + i * 3_600_000).toISOString(), 4));
    expect(strongRecord([...hourly, outcome('BBBX', '2026-10-01T15:30:00Z', -9)], '2026-12-24')).toMatchObject({ rose: 1, of: 2, worst: -9 });
  });

  it('counts a rise only when it covers the cost, and only setups whose 20 days are up', () => {
    expect(strongRecord(rows.outcomes, '2026-12-24')).toEqual({ rose: 1, of: 3, days: 20, worst: -9, mark: 'too_early', source: 'Track Record', on: '2026-12-24' });
    expect(strongRecord([outcome('AAAX', '2026-12-20T15:30:00Z', null), outcome('BBBX', '2026-10-01T15:30:00Z', 5, 'watchlist_setup')], '2026-12-24')).toBeNull();
  });

  it('carries the market test\'s own result, a fail included', () => {
    // Forty stocks in each of twelve spells, always well behind both yardsticks.
    const behind = Array.from({ length: 480 }, (_, i) => ({
      ...outcome(`S${i % 40}X`, new Date(Date.parse('2025-06-02T15:30:00Z') + Math.floor(i / 40) * 28 * 86_400_000).toISOString(), 1 + (i % 3) * 0.1),
      scan_return_20d: 9, index_return_20d: 9,
    }));
    expect(strongRecord(behind, '2026-12-24')).toMatchObject({ mark: 'not_passed', of: 480 });
    const note = (over: Partial<GoalIdeaRows>) => composeGoalNote({ date: rows.date, goal: { state: 'unread' }, invited: false, own: [], past: [], shown: [], ideas: ideas({ outcomes: behind, ...over }) }, 'https://lyra.test', practice)!;
    // HLSX has growing revenue and both are strong setups. With no insider buying, neither is shown.
    expect(note({ insiders: [] }).kind).toBe('quiet');
    const said = note({});
    expect(said.idea).toBe('HLSX');
    expect(said.text).toContain('but the score has not passed its market test');
  });
});

describe('the reader\'s own names', () => {
  it('lists each once with its company, held before watched', () => {
    expect(ownCompanies(['qlgt', 'QLGT', 'ZZZ.AX'], ['QLGT', 'DULL', ''], rows.companies)).toEqual([
      { symbol: 'QLGT', company: 'Quillgate', industry: 'Cybersecurity', held: true },
      { symbol: 'ZZZ.AX', company: null, industry: null, held: true },
      { symbol: 'DULL', company: 'Dullstone', industry: 'Software', held: false },
    ]);
  });
});

describe('the closes a run is drawn from', () => {
  // Every day New York traded from Mon 23 Nov to Wed 23 Dec 2026, from the app's own calendar.
  const DAYS: string[] = [];
  for (let day = '2026-11-23'; day <= '2026-12-23'; day = new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) {
    if (isTradingDayOn(day, 'US')) DAYS.push(day);
  }
  const price = (on: string) => (on === '2026-11-23' ? 106.67 : on === '2026-12-23' ? 118.4 : 110);
  // Stored in no order, and under a ticker in either case.
  const closes = [...DAYS].reverse().map((on, i) => ({ symbol: i % 2 ? 'hlsx' : 'HLSX', on, close: price(on) }));
  const others = [{ symbol: 'BNTX', on: '2026-12-08', close: 22 }];
  const drawn = (over: Partial<GoalIdeaRows>) => (risk('run', over) as { closes?: unknown } | undefined)?.closes;

  it('are one for every day the market traded, the oldest first, from the day the run is measured from to the day it is for', () => {
    expect(DAYS).toHaveLength(22);
    expect(DAYS).not.toContain('2026-11-26');
    expect(drawn({ closes: [...closes, ...others] })).toEqual(DAYS.map((on) => ({ on, close: price(on) })));
    expect(risk('run', { closes })).toMatchObject({ days: 30, source: 'Yahoo Finance', on: '2026-12-23' });
  });

  it('are left out when they are not the run the figure tells, and the figure is still told', () => {
    const last = closes[0]!;
    const first = closes[closes.length - 1]!;
    const middle = closes.slice(1, -1);
    const not = [
      undefined,
      null,
      [],
      // Two ends alone are no line.
      [last, first],
      // A day in the middle is missing, so the line would be drawn as if it had not been.
      closes.filter((row) => row.on !== '2026-12-08'),
      [last, first, middle[0]!],
      // It ends at another price, or starts on another day.
      [{ ...last, close: 120 }, first, ...middle],
      [last, { ...first, on: '2026-11-24' }, ...middle],
      // Two closes for one day, or a close on a day the market was shut.
      [...closes, { symbol: 'HLSX', on: '2026-12-08', close: 111 }],
      [...closes, { symbol: 'HLSX', on: '2026-11-26', close: 108 }],
      [last, first, ...middle.map((row, i) => (i === 3 ? { ...row, close: Number.NaN } : row))],
    ];
    for (const rows of not) {
      expect(drawn({ closes: rows })).toBeUndefined();
      expect(risk('run', { closes: rows })).toMatchObject({ days: 30 });
    }
  });
});
