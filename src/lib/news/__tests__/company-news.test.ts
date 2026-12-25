import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getIntelligenceLive } from '@/lib/intelligence-live';
import { readCompanyNews, withCompanyNews } from '@/lib/news/company-news';
import { fakeSupabase } from '@/lib/notifications/__tests__/fake-supabase';

const held = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => held.client }));

const hour = (n: number) => new Date(Date.parse('2026-12-21T00:00:00Z') - n * 3_600_000).toISOString();
const story = (headline: string, n: number, source = 'Wire') => ({ id: headline + source, headline, source, url: 'https://x.test/a', published_at: hour(n) });
const tag = (ticker: string, headline: string, n: number, source = 'Wire') => ({ id: ticker + headline + source, ticker, headline, source, published_at: hour(n) });
const read = (ticker: string, recent_count: number) => ({ ticker, recent_count, computed_at: hour(1) });

beforeEach(() => { held.client = null; });

describe("a company's own stored stories", () => {
  it('finds a quiet company behind the newest stories of louder ones', async () => {
    const loud = Array.from({ length: 300 }, (_, i) => `Micron item ${i}`);
    held.client = fakeSupabase({
      news_tag_snapshot: [],
      news_items: [...loud.map((headline) => story(headline, 1)), story('Okta beats estimates', 90), story('Okta beats estimates', 91, 'Untagged outlet')],
      ticker_news_map: [...loud.map((headline) => tag('MU', headline, 1)), tag('OKTA', 'Okta beats estimates', 90)],
      hype_scores: [read('MU', 300), read('OKTA', 1)],
    });
    const feed = await getIntelligenceLive();
    expect(feed.feed.some((item) => item.tickers.includes('OKTA'))).toBe(false);
    const own = await readCompanyNews('OKTA');
    const { news, newsSource, newsReadAt } = withCompanyNews('OKTA', feed, own);
    expect(news.filter((item) => item.tickers.includes('OKTA')).map((item) => [item.headline, item.sourceName])).toEqual([['Okta beats estimates', 'Wire']]);
    expect([newsSource, newsReadAt]).toEqual(['live', hour(1)]);
  });

  it('asks for stories by time, never by headline, so a quote and a comma in one cannot break the read', async () => {
    const headline = 'Okta "beats", shares rise (again)';
    const db = fakeSupabase({ news_tag_snapshot: [], news_items: [story(headline, 2)], ticker_news_map: [tag('OKTA', headline, 2)], hype_scores: [read('OKTA', 1)] });
    const asked: string[] = [];
    held.client = { from: (table: string) => {
      const query = db.from(table);
      const plain = query.in.bind(query);
      query.in = (column: string, values: unknown[]) => { asked.push(column); return plain(column, values); };
      return query;
    } };
    expect((await getIntelligenceLive()).feed.map((item) => item.headline)).toEqual([headline]);
    expect(await readCompanyNews('OKTA')).toMatchObject({ stories: [{ headline }] });
    expect([...new Set(asked)]).toEqual(['published_at']);
  });

  it('lists a story that is in both reads once', async () => {
    held.client = fakeSupabase({ news_tag_snapshot: [], news_items: [story('Micron and Okta rise', 2)], ticker_news_map: [tag('MU', 'Micron and Okta rise', 2), tag('OKTA', 'Micron and Okta rise', 2)], hype_scores: [read('OKTA', 1)] });
    expect(withCompanyNews('OKTA', await getIntelligenceLive(), await readCompanyNews('OKTA')).news).toHaveLength(1);
  });

  it('keeps a count for every scanned company, past the fifty most talked about', async () => {
    const names = Array.from({ length: 99 }, (_, i) => `N${i}`);
    held.client = fakeSupabase({ news_tag_snapshot: [], news_items: [story('One story', 1)], ticker_news_map: [tag('N0', 'One story', 1)], hype_scores: [...names.map((name, i) => read(name, 99 - i)), read('NONE', 0)] });
    expect(Object.keys((await getIntelligenceLive()).hypeMap)).toHaveLength(99);
  });

  it('gives when the news was read for a company with no story, and nothing for one never read', async () => {
    held.client = fakeSupabase({ news_items: [], ticker_news_map: [], hype_scores: [read('OKTA', 0)] });
    expect(await readCompanyNews('OKTA')).toEqual({ status: 'read', stories: [], readAt: hour(1) });
    expect(await readCompanyNews('VRNS')).toEqual({ status: 'read', stories: [], readAt: null });
  });

  it('says a failed read failed, unless the shared feed already has a story for the name', async () => {
    held.client = { from: () => { throw new Error('down'); } };
    const failed = await readCompanyNews('OKTA');
    expect(failed).toEqual({ status: 'unavailable' });
    const item = { id: 'a', tickers: ['OKTA'] } as never;
    expect(withCompanyNews('OKTA', { feed: [item], source: 'live' }, failed)).toEqual({ news: [item], newsSource: 'live' });
    expect(withCompanyNews('MU', { feed: [item], source: 'live' }, failed)).toEqual({ news: [], newsSource: 'unavailable' });
  });

  it('takes the shared feed alone where there is no database', async () => {
    expect(await readCompanyNews('OKTA')).toBeNull();
    expect(withCompanyNews('OKTA', { feed: [], source: 'sample' }, null)).toEqual({ news: [], newsSource: 'sample' });
    expect(withCompanyNews('OKTA', null, null)).toEqual({ news: [], newsSource: 'unavailable' });
  });
});
