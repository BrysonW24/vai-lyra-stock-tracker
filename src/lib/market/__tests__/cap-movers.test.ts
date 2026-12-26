import { describe, expect, it } from 'vitest';
import { capMovers, LARGE_COMPANIES, namesCompany, shortName } from '@/lib/market/cap-movers';
import { fakeSupabase } from '@/lib/notifications/__tests__/fake-supabase';
import { getSmallCapCompanies } from '@/lib/world-radar';

const now = Date.parse('2026-12-18T23:00:00Z');
const thu = Date.parse('2026-12-17T21:00:00Z') / 1000;
const fri = Date.parse('2026-12-18T21:00:00Z') / 1000;
const bars = (from: number, to: number, days = [thu, fri]) => ({ closes: [from, to], times: days, timezone: 'America/New_York', period: null });

/** A database holding the given headlines, each tagged to one of the messages' companies; `newsError` fails the headline read. */
function db(headlines: unknown[], newsError = false) {
  return {
    from() {
      const chain: Record<string, unknown> = {};
      for (const name of ['select', 'order', 'gte', 'lte']) chain[name] = () => chain;
      chain.range = async () => (newsError ? { data: null, error: { message: 'x' } } : { data: headlines.map((row) => ({ ticker: 'NVDA', ...(row as object) })), error: null });
      return chain;
    },
  };
}

const moved: Record<string, ReturnType<typeof bars>> = { AAPL: bars(100, 101), GOOGL: bars(100, 92), 'BRK-B': bars(100, 100.5), NVDA: bars(100, 105), META: bars(100, 130, [thu - 86_400, thu]) };
// Every other large company answers with a small move, so the group is well covered.
const quotes: Record<string, ReturnType<typeof bars>> = { ...Object.fromEntries(LARGE_COMPANIES.map((c) => [c.quote ?? c.symbol, bars(100, 100.1)])), ...moved };
const stored = [{ headline: 'Apple and Nvidia supplier warns', source: 'Wire', url: 'https://x.test/a', published_at: '2026-12-18T20:00:00Z' }];

describe('capMovers', () => {
  const run = (database = db(stored), news: () => Promise<unknown> = async () => [], deadlineMs?: number, answered = quotes) =>
    capMovers(database, { now, deadlineMs, bars: async (symbol) => answered[symbol] ?? null, news: news as never });

  it('ranks the latest session by size of move and counts only the names compared', async () => {
    const { large, small } = await run();
    expect(large.status === 'ok' && large.movers.map((m) => [m.symbol, m.dayPct])).toEqual([['GOOGL', -8], ['NVDA', 5], ['AAPL', 1]]);
    expect(large.status === 'ok' && [large.session, large.read, large.of, large.checkedOn]).toEqual(['2026-12-18', 39, 40, '2026-12-21']); // Meta is still on the session before
    expect(getSmallCapCompanies().length).toBeGreaterThan(0);
    expect(small).toEqual({ status: 'unavailable' }); // no quote for any of them
  });

  it('gives no group when fewer than half its names were compared', async () => {
    // Four of 40 answered: the biggest of those four is not the biggest move among large companies.
    expect((await run(db(stored), async () => [], undefined, moved)).large).toEqual({ status: 'unavailable' });
    const first = (count: number) => Object.fromEntries(LARGE_COMPANIES.slice(0, count).map((c) => [c.quote ?? c.symbol, bars(100, 100.1)]));
    expect((await run(db(stored), async () => [], undefined, first(20))).large).toMatchObject({ status: 'ok', read: 20, of: 40 });
    expect((await run(db(stored), async () => [], undefined, first(19))).large).toEqual({ status: 'unavailable' });
    // Most names answered but are still on the session before: the few on the new one are not the group.
    const behind = { ...Object.fromEntries(LARGE_COMPANIES.map((c) => [c.quote ?? c.symbol, bars(100, 100.1, [thu - 86_400, thu])])), GOOGL: bars(100, 92), NVDA: bars(100, 105) };
    expect((await run(db(stored), async () => [], undefined, behind)).large).toEqual({ status: 'unavailable' });
  });

  it('attaches only a headline that names the company, and says none otherwise', async () => {
    const { large } = await run();
    const by = Object.fromEntries(large.status === 'ok' ? large.movers.map((m) => [m.symbol, m]) : []);
    expect(by.NVDA!.headline?.url).toBe('https://x.test/a');
    expect(by.GOOGL).toMatchObject({ headline: null, newsRead: true });
  });

  it('says news could not be read when the company source fails, even with the stored news readable', async () => {
    const { large } = await run(db(stored), async () => null);
    expect(large.status === 'ok' && large.movers.map((m) => [m.symbol, m.newsRead])).toEqual([['GOOGL', false], ['NVDA', true], ['AAPL', true]]);
  });

  it('finds the story behind a move among a day of news on 650 companies, however early it was', async () => {
    // Two stories a company: 1,300 rows, more than one answer holds. The one that matters is the oldest.
    const busy = Array.from({ length: 1300 }, (_, i) => ({ id: `n${i}`, headline: `Company N${i % 650} opens an office`, source: 'Wire', url: `https://x.test/${i}`, published_at: new Date(now - (i + 1) * 60_000).toISOString() }));
    const { large } = await run(fakeSupabase({ news_items: [...busy, { id: 'old', ...stored[0]!, published_at: '2026-12-18T00:30:00Z' }] }) as never);
    expect(large.status === 'ok' && large.movers.find((m) => m.symbol === 'NVDA')!.headline?.url).toBe('https://x.test/a');
  });

  it('gives up on a slow group at the deadline', async () => {
    const { large } = await run(db([]), () => new Promise(() => {}), 50);
    expect(large).toEqual({ status: 'unavailable' });
  });

  it('keeps a list of 40 large companies, the ones headlines name most among them', () => {
    expect(new Set(LARGE_COMPANIES.map((c) => c.symbol)).size).toBe(40);
    for (const symbol of ['V', 'MA', 'LLY', 'WMT', 'JPM', 'XOM', 'JNJ']) expect(LARGE_COMPANIES.map((c) => c.symbol)).toContain(symbol);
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
  const large = (symbol: string) => LARGE_COMPANIES.find((c) => c.symbol === symbol)!;
  it.each([
    ['V', 'US tightens visa rules for students'],
    ['V', 'US Tightens Visa Rules for Students'],
    ['V', 'Washington overhauls H-1B visa lottery'],
    ['META', 'A meta-analysis finds little benefit'],
    ['AAPL', 'Washington apple growers face a poor harvest'],
    ['AMZN', 'Amazon rainforest loss slows'],
  ])('does not give %s a story that uses its name as a word: %s', (symbol, headline) => {
    expect(namesCompany(headline, large(symbol))).toBe(false);
  });
  it('does not take a price target for Target, or a plain phrase for Quantum Computing Inc', () => {
    expect(namesCompany('Analysts raise price target on Orrin Devices', { symbol: 'TGT', name: 'Target Corp' })).toBe(false);
    expect(namesCompany('Quantum computing stocks jump', { symbol: 'QUBT', name: 'Quantum Computing Inc', words: ['Quantum Computing Inc', 'QUBT'] })).toBe(false);
  });
  it.each([
    ['V', 'Visa agrees to buy a payments firm'],
    ['AMD', 'AMD unveils a new accelerator'],
    ['JPM', 'JPMorgan lifts its forecast'],
    ['COST', 'Costco sales beat estimates'],
    ['IBM', 'IBM wins a cloud contract'],
    ['GOOGL', 'Google faces a new ruling'],
  ])('still finds %s in: %s', (symbol, headline) => {
    expect(namesCompany(headline, large(symbol))).toBe(true);
  });
  it('takes a small name as written: enCore with its small e, never "Energy fuels" the phrase', () => {
    const small = (symbol: string, name: string, words?: string[]) => ({ symbol, name, words });
    expect(namesCompany('enCore Energy reports record uranium extraction', small('EU', 'enCore Energy'))).toBe(true);
    expect(namesCompany('Energy fuels growth across Asia', small('UUUU', 'Energy Fuels', ['Energy Fuels', 'UUUU']))).toBe(false);
  });
});
