import { describe, expect, it, vi } from 'vitest';
import { getIntelligenceLive } from '@/lib/intelligence-live';

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ from }) }));

const news = [
  { id: '1', headline: 'Same headline', source: 'First', published_at: '2026-12-12T11:00:00Z' },
  { id: '2', headline: 'Same headline', source: 'Second', published_at: '2026-12-12T10:00:00Z' },
];
const firstPage = Array.from({ length: 1000 }, (_, i) => ({ ticker: `A${i}`, headline: 'Same headline', source: 'First' }));
const nextPage = [{ ticker: 'ZZZ', headline: 'Same headline', source: 'First' },
  { ticker: 'BHP.AX', headline: 'Same headline', source: 'Second' }];
const mapped = [
  { ...news[0], tickers: [...firstPage.map((row) => row.ticker), 'ZZZ'] },
  { ...news[1], tickers: ['BHP.AX'] },
];

function setup(snapshot: unknown, mapError = false, counts: unknown[] = []) {
  from.mockReset();
  const range = vi.fn(async (offset: number) => offset === 0
    ? { data: firstPage, error: null }
    : { data: nextPage, error: mapError ? { message: 'down' } : null });
  from.mockImplementation((table: string) => {
    const chain = {
      select: () => chain,
      in: () => chain,
      order: () => chain,
      range,
      limit: async () => ({ data: table === 'news_items' ? news : table === 'hype_scores' ? counts : [], error: null }),
      maybeSingle: async () => snapshot,
    };
    return chain;
  });
  return range;
}

describe('shared intelligence transition', () => {
  it.each([
    { data: null, error: null },
    { data: null, error: { code: 'PGRST205' } },
  ])('reads legacy exact article keys across pages until a snapshot exists', async (snapshot) => {
    const range = setup(snapshot);
    const result = await getIntelligenceLive();
    expect(range.mock.calls).toEqual([[0, 999], [1000, 1999]]);
    expect(result.feed.map(({ sourceName, tickers }) => [sourceName, tickers.length, tickers.at(-1)]))
      .toEqual([['First', 1001, 'ZZZ'], ['Second', 1, 'BHP.AX']]);
  });

  it('serves one published generation with the same ticker sets and skips legacy reads', async () => {
    setup({ data: { articles: mapped }, error: null });
    expect((await getIntelligenceLive()).feed.map(({ sourceName, tickers }) => [sourceName, tickers.length, tickers.at(-1)]))
      .toEqual([['First', 1001, 'ZZZ'], ['Second', 1, 'BHP.AX']]);
    expect(from.mock.calls.map(([name]) => name)).toEqual(['news_tag_snapshot', 'hype_scores']);
  });

  it('lists a story the read holds twice once, and keeps two stories that open alike apart', async () => {
    const opening = 'Chip maker beats on data centre demand as hyperscalers lift spending again, and the shares';
    const rise = { headline: `${opening} rise`, source: 'Yahoo', published_at: '2026-12-12T11:00:00Z', tickers: ['NVDA'] };
    const fall = { headline: `${opening} fall`, source: 'Yahoo', published_at: '2026-12-12T10:00:00Z', tickers: ['AMD'] };
    setup({ data: { articles: [rise, fall, { ...rise, published_at: '2026-12-12T09:00:00Z' }] }, error: null });
    const feed = (await getIntelligenceLive()).feed;
    expect(feed.map((item) => item.headline)).toEqual([rise.headline, fall.headline]);
    expect(new Set(feed.map((item) => item.id)).size).toBe(2);
  });

  it('dates the news by when it was read, never by a newer talk count', async () => {
    const read = (at?: string) => ({ data: { articles: mapped.map((row, i) => ({ ...row, ...(at && i === 0 ? { updated_at: at } : {}) })) }, error: null });
    const counts = [{ ticker: 'ZZZ', recent_count: 4, computed_at: '2026-12-14T20:00:00Z' }];
    setup(read('2026-12-12T12:00:00Z'), false, counts);
    const live = await getIntelligenceLive();
    expect(live.updatedAt).toBe('2026-12-12T12:00:00Z');
    expect(live.hypeMap.ZZZ?.computedAt).toBe('2026-12-14T20:00:00Z');
    // No read time stored with the news: none is given, and the count's is not lent to it.
    setup(read(), false, counts);
    expect((await getIntelligenceLive()).updatedAt).toBeNull();
  });

  it('reports a failed second legacy page as unavailable', async () => {
    setup({ data: null, error: null }, true);
    expect(await getIntelligenceLive()).toMatchObject({ source: 'unavailable', feed: [] });
  });
});
