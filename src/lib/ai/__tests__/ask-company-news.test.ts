/** Ask finds a quieter company's own news behind the newest stories of busier ones. Every story here is made up. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addStoredResearch } from '@/lib/ai/company-research-live';
import { fakeSupabase, type Row } from '@/lib/notifications/__tests__/fake-supabase';

const held = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>> }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => fakeSupabase(held.tables) }));
vi.mock('@/lib/fundamentals-live', () => ({ getTickerFundamentals: async () => undefined }));
vi.mock('@/lib/sec/read', () => ({ readSecCompany: async () => null }));
vi.mock('@/lib/price-context-live', () => ({ getPriceContext: async () => null }));
vi.mock('@/lib/emerging-winner/insider-filings', () => ({ getInsiderFilingsKept: async () => undefined }));

const at = (minute: number) => new Date(Date.parse('2026-12-24T00:00:00Z') + minute * 60_000).toISOString();
const story = (headline: string, minute: number): Row => ({ id: headline, headline, source: 'Example Wire', url: 'https://news.example/a', published_at: at(minute) });
const tag = (ticker: string, of: Row): Row => ({ id: `${ticker} ${String(of.headline)}`, ticker, headline: of.headline, source: of.source, published_at: of.published_at });

describe('the news behind an answer', () => {
  beforeEach(() => {
    const quiet = story('Cloudflare opens a second office', 1);
    const busy = Array.from({ length: 400 }, (_, i) => story(`Nvidia item ${i}`, 10 + i));
    held.tables = { news_tag_snapshot: [], hype_scores: [], news_items: [quiet, ...busy], ticker_news_map: [tag('NET', quiet), ...busy.map((each) => tag('NVDA', each))] };
  });

  it('is each asked company\'s own, and nothing for one with no story', async () => {
    const found = await addStoredResearch(['NET', 'NVDA', 'OKTA'].map((symbol) => ({ symbol, lines: [] })), new Date('2026-12-25T00:00:00Z'));
    const news = Object.fromEntries(found.map(({ symbol, lines }) => [symbol, lines.filter((line) => line.title.startsWith('Example Wire')).map((line) => line.detail)]));
    expect(news).toEqual({ NET: ['Cloudflare opens a second office'], NVDA: ['Nvidia item 399'], OKTA: [] });
  });
});
