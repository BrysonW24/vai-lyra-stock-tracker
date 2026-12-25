import { describe, expect, it } from 'vitest';
import { marketInputs } from '@/lib/circle/read-sources';
import { capMovers, LARGE_COMPANIES } from '@/lib/market/cap-movers';
import { MESSAGE_NEWS_NAMES, storedForMessages } from '@/lib/news/message-news';
import { fakeSupabase } from '@/lib/notifications/__tests__/fake-supabase';

const ms = Date.parse('2026-12-21T01:00:00Z');
const at = (minutesAgo: number) => new Date(ms - minutesAgo * 60_000).toISOString();
const story = (headline: string, minutesAgo: number, source = 'Wire') =>
  ({ id: headline + source, title: headline, headline, source, url: 'https://x.test/' + minutesAgo, published_at: at(minutesAgo), created_at: at(minutesAgo) });
const tag = (ticker: string, headline: string, minutesAgo: number, source = 'Wire') => ({ id: ticker + headline + source, ticker, headline, source, published_at: at(minutesAgo) });

const tables = () => ({
  news_items: [story('Micron lifts its outlook', 5), story('Nvidia and Micron rally', 10), story('Untagged story', 15), story('Micron lifts its outlook', 20, 'Other'), story('Nvidia yesterday', 60 * 40)],
  ticker_news_map: [
    tag('MU', 'Micron lifts its outlook', 5), tag('MU', 'Nvidia and Micron rally', 10), tag('NVDA', 'Nvidia and Micron rally', 10),
    // The same headline from another outlet, whose summary names Apple: it is judged by its own tags.
    tag('AAPL', 'Micron lifts its outlook', 20, 'Other'),
  ],
});
const wanted = ['Nvidia and Micron rally', 'Micron lifts its outlook'];

/** The database, with one table that cannot be read. */
const without = (table: string) => {
  const db = fakeSupabase(tables());
  const down = { select: () => down, gte: () => down, lte: () => down, order: () => down, limit: () => down, range: async () => ({ data: null, error: { message: 'down' } }) } as never;
  return { from: (name: string) => (name === table ? down : db.from(name)) };
};

describe('the stored news the messages choose from', () => {
  it('names the same 15 companies as before every scanned company was tagged', () => {
    expect([...MESSAGE_NEWS_NAMES].sort()).toEqual(['AAPL', 'ADBE', 'AMD', 'AMZN', 'AVGO', 'CRM', 'CRWD', 'DDOG', 'GOOGL', 'META', 'MSFT', 'NOW', 'NVDA', 'PANW', 'SNOW']);
  });

  it('leaves out a story tagged only to other companies, and one whose tags are not saved yet', async () => {
    const found = await storedForMessages<{ headline: string }>(fakeSupabase(tables()), '*', at(60 * 24));
    expect(found?.map((row) => row.headline)).toEqual(wanted);
  });

  it('is not read at all when the tags or the stories are not', async () => {
    expect(await storedForMessages(without('ticker_news_map') as never, '*', at(60 * 24))).toBeNull();
    expect(await storedForMessages(without('news_items') as never, '*', at(60 * 24))).toBeNull();
  });

  it('finds one of the 15 behind more than a page of other companies\' stories', async () => {
    const others = Array.from({ length: 1200 }, (_, i) => `Micron item ${i}`);
    const db = fakeSupabase({
      news_items: [...others.map((headline) => story(headline, 5)), story('Apple news', 30)],
      ticker_news_map: [...others.map((headline) => tag('MU', headline, 5)), tag('AAPL', 'Apple news', 30)],
    });
    expect((await storedForMessages<{ headline: string }>(db, '*', at(60 * 24)))?.map((row) => row.headline)).toEqual(['Apple news']);
  });

  it('feeds the scheduled reads those stories and no others', async () => {
    const io = { client: fakeSupabase(tables()) as never, headlines: async () => [], world: async () => { throw new Error('not read'); }, filings: async () => [] };
    const told = JSON.stringify(await marketInputs(io, ms));
    expect(told).toContain('Nvidia and Micron rally');
    expect(told).toContain('"source":"Other"');
    expect(told).not.toContain('Untagged story');
    expect(told.match(/Micron lifts its outlook/g)).toHaveLength(1);
  });

  it('takes only the stories naming the 15 from the published snapshot too', async () => {
    const published = (headline: string, tickers?: string[]) => ({ headline, source: 'Wire', url: `https://x.test/${headline.length}`, published_at: at(5), tickers });
    const io = { client: fakeSupabase({ news_items: [], ticker_news_map: [], news_tag_snapshot: [{ articles: [published('Okta rises', ['OKTA']), published('Nvidia and Okta rise', ['OKTA', 'NVDA']), published('Nobody named')] }] }) as never, headlines: async () => [], world: async () => { throw new Error('not read'); }, filings: async () => [] };
    expect((await marketInputs(io, ms)).headlines?.map((story) => story.headline)).toEqual(['Nvidia and Okta rise']);
  });

  it('gives a company outside the 15 no stored headline in the biggest moves', async () => {
    const day = Date.parse('2026-12-18T14:30:00Z') / 1000;
    const bars = (to: number) => ({ closes: [100, to], times: [day - 86_400, day], timezone: 'America/New_York', period: null });
    const outside = LARGE_COMPANIES.find((company) => !MESSAGE_NEWS_NAMES.has(company.symbol) && company.symbol === 'TSLA')!;
    const moved: Record<string, number> = { [outside.quote ?? outside.symbol]: 109, NVDA: 108 };
    const db = fakeSupabase({
      news_items: [story('Tesla recalls cars', 5), story('Nvidia rallies', 6)],
      ticker_news_map: [tag('TSLA', 'Tesla recalls cars', 5), tag('NVDA', 'Nvidia rallies', 6)],
    });
    const asked: string[] = [];
    const { large } = await capMovers(db as never, { now: new Date(ms), bars: (async (symbol: string) => bars(moved[symbol] ?? 100.1)) as never, news: (async (symbol: string) => { asked.push(symbol); return []; }) as never });
    const by = Object.fromEntries(large.status === 'ok' ? large.movers.map((mover) => [mover.symbol, mover.headline?.headline ?? null]) : []);
    expect(by.TSLA).toBeNull();
    expect(by.NVDA).toBe('Nvidia rallies');
    // As before, Tesla's own news is asked for live.
    expect(asked).toContain('TSLA');
  });
});
