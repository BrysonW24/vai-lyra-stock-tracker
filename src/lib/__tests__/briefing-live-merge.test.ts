/**
 * The /briefing page reads both briefings Lyra publishes: the paid one's rows from the database and
 * the free one from the updates store. One per date, newest first, the paid one kept where both
 * exist; either source failing leaves the other; and a demo deployment's sample book is never used
 * to order a briefing.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredBriefing } from '@/lib/updates/store';
import { bookFor } from '@/lib/updates/book';

const state = vi.hoisted(() => ({
  rows: null as null | Array<{ started_at: string; finished_at: string; payload: unknown }>,
  storeOn: true,
  storeFails: false,
  stored: [] as StoredBriefing[],
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => {
    if (state.rows === null) return null;
    const chain = { select: () => chain, eq: () => chain, order: () => chain, limit: async () => ({ data: state.rows, error: null }) };
    return { from: () => chain };
  },
}));

vi.mock('@/lib/updates/store', () => ({
  updatesAvailable: () => state.storeOn,
  loadRecentBriefings: async () => {
    if (state.storeFails) throw new Error('unreachable');
    return state.stored;
  },
}));

import { getBriefings } from '../briefing-live';

const ITEM = {
  headline: 'Constellation (Nasdaq: CEG)',
  theme: 'nuclear-uranium',
  desk: 'news',
  listed: true,
  ticker: 'CEG',
  what_happened: 'Google signed a 20-year agreement for 890 MW.',
  why_it_matters: 'A concrete AI-power development.',
  risks: 'Construction and approvals.',
  sources: [{ label: 'Constellation', url: 'https://www.constellationenergy.com/newsroom/x' }],
};

const paidRow = (date: string) => ({ started_at: `${date}T09:20:00Z`, finished_at: `${date}T09:24:00Z`, payload: { date, items: [ITEM], model: 'claude-opus-5-5', searches: 12, fetches: 6 } });
const freeEntry = (date: string): StoredBriefing => ({
  kind: 'briefing',
  date,
  publishedAt: `${date}T09:40:00.000Z`,
  payload: { date, items: [{ ...ITEM, headline: `Free ${date}` }], model: 'gemma-4-e4b-qat', provider: 'local', fetches: 9, fun_fact: { text: 'A fact.', source: 'Example', url: 'https://facts.example/1' } },
});

describe('getBriefings', () => {
  beforeEach(() => {
    state.rows = null;
    state.storeOn = true;
    state.storeFails = false;
    state.stored = [];
  });

  it('merges both, one per date, newest first, keeping the paid briefing where both exist', async () => {
    state.rows = [paidRow('2026-11-18'), paidRow('2026-11-17')];
    state.stored = [freeEntry('2026-11-19'), freeEntry('2026-11-18')];
    const { briefings, source } = await getBriefings(7);
    expect(source).toBe('live');
    expect(briefings.map((b) => `${b.date}:${b.provider || 'paid'}`)).toEqual(['2026-11-19:local', '2026-11-18:paid', '2026-11-17:paid']);
    expect(briefings[0]).toMatchObject({ model: 'gemma-4-e4b-qat', pagesOpened: 9, funFact: { text: 'A fact.' } });
    expect(briefings[1]).toMatchObject({ model: 'claude-opus-5-5', provider: '', funFact: null });
  });

  it('shows the free briefing alone when there is no database, and the paid one alone when the store fails', async () => {
    state.stored = [freeEntry('2026-11-19')];
    expect((await getBriefings()).briefings.map((b) => b.date)).toEqual(['2026-11-19']);
    expect(await getBriefings()).toMatchObject({ source: 'live', failed: false });
    state.rows = [paidRow('2026-11-18')];
    state.storeFails = true;
    // What the database holds still shows, and the store's silence is said: it can hold a newer one.
    expect(await getBriefings()).toMatchObject({ source: 'live', failed: true });
    expect((await getBriefings()).briefings.map((b) => b.date)).toEqual(['2026-11-18']);
  });

  it('says there is none when neither has one', async () => {
    state.storeOn = false;
    expect(await getBriefings()).toEqual({ briefings: [], source: 'none', failed: false });
  });

  it('says it could not look, never that there is none, when a source did not answer and nothing was found', async () => {
    state.storeFails = true;
    expect(await getBriefings()).toEqual({ briefings: [], source: 'none', failed: true });
  });

  it('caps the merged list', async () => {
    state.stored = ['2026-11-19', '2026-11-18', '2026-11-17'].map(freeEntry);
    expect((await getBriefings(2)).briefings).toHaveLength(2);
  });
});

describe('bookFor', () => {
  const holding = (symbol: string) => ({ symbol }) as never;
  it("orders by an account's own book, by the device's with no account, and never by a demo sample", () => {
    expect(bookFor({ mode: 'supabase', portfolio: [holding('nvda'), holding('AMD')], watchlist: [holding('NVDA'), holding('TSLA')] })).toEqual({ mode: 'account', symbols: ['NVDA', 'AMD', 'TSLA'] });
    expect(bookFor({ mode: 'solo', portfolio: [], watchlist: [] })).toEqual({ mode: 'device' });
    expect(bookFor({ mode: 'demo', portfolio: [holding('NVDA')], watchlist: [] })).toEqual({ mode: 'none' });
  });
});
