import { describe, expect, it } from 'vitest';
import { newsOfDay } from '@/lib/market-story/day-news';
import { fakeSupabase, type Row } from '@/lib/notifications/__tests__/fake-supabase';
import type { SupabaseLike } from '@/lib/subscribe-store';

const FROM = '2026-12-24T00:00:00.000Z';
const TO = '2026-12-25T00:00:00.000Z';
const at = (minute: number) => new Date(Date.parse(FROM) + minute * 60_000).toISOString();
const story = (headline: string, minute: number): Row => ({ id: headline, headline, title: headline, source: 'Example Wire', url: `https://news.example/${minute}`, published_at: at(minute) });
const tag = (ticker: string, of: Row): Row => ({ id: `${ticker} ${String(of.headline)}`, ticker, headline: of.headline, source: of.source, published_at: of.published_at });
const read = async (tables: Record<string, Row[]>, limit: number) =>
  (await newsOfDay(fakeSupabase(tables) as unknown as SupabaseLike, FROM, TO, limit)).map((row) => row.title);

describe('a day of headlines for the market story', () => {
  const early = [story('Nvidia early', 1), story('Nvidia later', 2)];
  const others = Array.from({ length: 300 }, (_, i) => story(`Cloudflare ${i}`, 10 + i));
  const tables = { news_items: [...early, ...others], ticker_news_map: [...early.map((each) => tag('NVDA', each)), ...others.map((each) => tag('NET', each))] };

  it('keeps every story of a message company when 300 newer ones about others fill the limit', async () => {
    const found = await read(tables, 200);
    expect(found).toHaveLength(202);
    expect(found[0]).toBe('Cloudflare 299');
    expect(found.slice(-2)).toEqual(['Nvidia later', 'Nvidia early']);
  });

  it('lists a story once, takes in every scanned company, and leaves the next day out', async () => {
    const midnight = story('Nvidia at midnight', 24 * 60);
    const small = { news_items: [early[0]!, others[0]!, midnight], ticker_news_map: [tag('NVDA', early[0]!), tag('NET', others[0]!), tag('NVDA', midnight)] };
    expect(await read(small, 200)).toEqual(['Cloudflare 0', 'Nvidia early']);
  });

  it('says the day was not read when either part failed', async () => {
    const working = fakeSupabase(tables) as unknown as SupabaseLike;
    const broken = (failed: string) => {
      const chain: Record<string, unknown> = {};
      for (const step of ['select', 'gte', 'lt', 'lte', 'in', 'order']) chain[step] = () => chain;
      chain.limit = chain.range = async () => ({ data: null, error: { message: 'down' } });
      return { from: (table: string) => (table === failed ? chain : working.from(table)) } as unknown as SupabaseLike;
    };
    for (const table of ['news_items', 'ticker_news_map']) await expect(newsOfDay(broken(table), FROM, TO, 200)).rejects.toThrow('stored news read failed');
  });
});
