import { describe, expect, it } from 'vitest';
import { capMovers, namesCompany, shortName } from '@/lib/market/cap-movers';
import { getSmallCapCompanies } from '@/lib/world-radar';

const now = Date.parse('2026-12-18T23:00:00Z');
const thu = Date.parse('2026-12-17T21:00:00Z') / 1000;
const fri = Date.parse('2026-12-18T21:00:00Z') / 1000;
const bars = (from: number, to: number, days = [thu, fri]) => ({ closes: [from, to], times: days, timezone: 'America/New_York', period: null });

/** A database holding the given reference list and headlines; `newsError` fails the headline read. */
function db(large: { symbol: string; name: string; market_cap_m: number }[], headlines: unknown[], newsError = false) {
  return {
    from(table: string) {
      const answer = table === 'reference_stocks' ? { data: large, error: null } : newsError ? { data: null, error: { message: 'x' } } : { data: headlines, error: null };
      const chain: Record<string, unknown> = {};
      for (const name of ['select', 'eq', 'not', 'order', 'gte', 'lte']) chain[name] = () => chain;
      chain.limit = async () => answer;
      return chain;
    },
  };
}

const LARGE = [
  { symbol: 'AAPL', name: 'Apple Inc', market_cap_m: 3 },
  { symbol: 'GOOGL', name: 'Alphabet Inc Class A', market_cap_m: 2 },
  { symbol: 'GOOG', name: 'Alphabet Inc Class C', market_cap_m: 2 },
  { symbol: 'NVDA', name: 'NVIDIA Corp', market_cap_m: 1 },
  { symbol: 'META', name: 'Meta Platforms Inc', market_cap_m: 1 },
];
const quotes: Record<string, ReturnType<typeof bars>> = { AAPL: bars(100, 101), GOOGL: bars(100, 92), GOOG: bars(100, 50), NVDA: bars(100, 105), META: bars(100, 130, [thu - 86_400, thu]) };
const stored = [{ headline: 'Apple and Nvidia supplier warns', source: 'Wire', url: 'https://x.test/a', published_at: '2026-12-18T20:00:00Z' }];

describe('capMovers', () => {
  const run = (database = db(LARGE, stored), news: () => Promise<unknown> = async () => []) =>
    capMovers(database, { now, bars: async (symbol) => quotes[symbol] ?? null, news: news as never });

  it('ranks the latest session by size of move, one share class, and leaves a stale name out', async () => {
    const { large, small } = await run();
    expect(large.status === 'ok' && large.movers.map((m) => [m.symbol, m.dayPct])).toEqual([['GOOGL', -8], ['NVDA', 5], ['AAPL', 1]]);
    expect(large.status === 'ok' && [large.session, large.read, large.of]).toEqual(['2026-12-18', 4, 4]);
    expect(getSmallCapCompanies().length).toBeGreaterThan(0);
    expect(small).toEqual({ status: 'unavailable' }); // no quote for any of them
  });

  it('attaches only a headline that names the company, and says none otherwise', async () => {
    const { large } = await run();
    const by = Object.fromEntries(large.status === 'ok' ? large.movers.map((m) => [m.symbol, m]) : []);
    expect(by.NVDA!.headline?.url).toBe('https://x.test/a');
    expect(by.GOOGL).toMatchObject({ headline: null, newsRead: true });
  });

  it('tells a failed news read apart from a quiet one', async () => {
    const { large } = await run(db(LARGE, [], true), async () => null);
    expect(large.status === 'ok' && large.movers.map((m) => m.newsRead)).toEqual([false, false, false]);
  });
});

describe('names', () => {
  it('shortens registered names the way a headline writes them', () => {
    expect(shortName('Meta Platforms Inc')).toBe('Meta');
    expect(shortName('Eli Lilly and Co')).toBe('Eli Lilly');
    expect(shortName('Amazon.com Inc')).toBe('Amazon');
  });
  it('does not take an everyday word for a ticker', () => {
    const on = { symbol: 'ON', name: 'ON Semiconductor Corp' };
    expect(namesCompany('Shares rise ON the news', on)).toBe(false);
    expect(namesCompany('Chipmaker ($ON) lifts guidance', on)).toBe(true);
    expect(namesCompany('Pineapple prices fall', { symbol: 'AAPL', name: 'Apple Inc' })).toBe(false);
  });
});
