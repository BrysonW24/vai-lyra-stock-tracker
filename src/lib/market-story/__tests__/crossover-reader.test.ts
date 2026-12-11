import { beforeEach, describe, expect, it, vi } from 'vitest';
import { composeStory } from '../compose';
import { crossoverForStory, readCrossovers } from '../crossovers';
import { payloadForStory } from '../load';
import type { StoryInputs } from '../build-facts';

const db = vi.hoisted(() => ({ client: vi.fn(), from: vi.fn(), select: vi.fn(), order: vi.fn(), limit: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: db.client }));

const ROW = {
  id: 'symbol:NVDA', kind: 'symbol', subject: 'NVDA', window_end: '2026-12-10', k: 2, intensity: 4.2,
  description: 'Two families unusually active', names: [], read_at: '2026-12-11T00:00:00Z',
  families: [
    { family: 'filings', z: 2.1, text: '2 in the last 14 days', sources: [{ name: 'SEC EDGAR', url: 'https://www.sec.gov/Archives/x', read_at: '2026-12-10T23:00:00Z' }] },
    { family: 'awards', z: 2.1, text: '1 in the last 14 days', sources: [{ name: 'USAspending', url: 'https://www.usaspending.gov/award/x', read_at: '2026-12-10T23:30:00Z' }] },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  db.client.mockResolvedValue(db);
  db.from.mockReturnValue(db);
  db.select.mockReturnValue(db);
  db.order.mockReturnValue(db);
  db.limit.mockResolvedValue({ data: [ROW], error: null });
});

describe('stored crossover to market story', () => {
  it('maps the worker row and keeps both original source links and read times', async () => {
    const read = await readCrossovers();
    expect(db.from).toHaveBeenCalledWith('crossover_signals');
    expect(db.limit).toHaveBeenCalledWith(100);
    expect(read.status).toBe('available');
    if (read.status !== 'available') return;
    const payload = payloadForStory({
      now: new Date('2026-12-11T01:00:00Z'),
      data: { mode: 'supabase', unavailable: false, signals: [], portfolio: [{ symbol: 'NVDA' }], watchlist: [] } as never,
      snapshot: null, calendar: null, news: [], crossoverRead: read,
    });
    const story = composeStory({ ...payload, now: new Date(payload.now), timeZone: 'Australia/Sydney', signals: [{
      symbol: 'NVDA', companyName: 'Nvidia', score: 62, scoreDelta: 0, status: 'watchlist_setup',
      priceChange1d: 0, lastUpdated: '2026-12-10T07:00:00Z', dataSource: 'live',
    }] });
    const fact = story.beats.find((beat) => beat.beat === 'agree')?.facts[0];
    expect(fact?.text).toContain('2 sources active on NVDA in the 14 calendar days');
    expect([fact?.source.url, ...(fact?.moreSources ?? []).map((source) => source.url)])
      .toEqual(['https://www.sec.gov/Archives/x', 'https://www.usaspending.gov/award/x']);
    expect(fact?.observedAt).toBe('2026-12-10T23:30:00Z');
  });

  it('separates a successful zero from a database error and missing configuration', async () => {
    db.limit.mockResolvedValueOnce({ data: [], error: null });
    expect(await readCrossovers()).toEqual({ status: 'available', crossovers: [] });
    db.limit.mockResolvedValueOnce({ data: null, error: { code: 'PGRST205' } });
    expect(await readCrossovers()).toEqual({ status: 'unavailable', crossovers: [] });
    db.client.mockResolvedValueOnce(null);
    expect(await readCrossovers()).toEqual({ status: 'unconfigured', crossovers: [] });
    const base: StoryInputs = { now: new Date('2026-12-11T01:00:00Z'), timeZone: 'Australia/Sydney', snapshot: null,
      signals: [], held: [], watched: [], catalysts: [], headlines: [], official: [], crossovers: [], previousCloseAt: null };
    expect(composeStory({ ...base, crossoverStatus: 'available' }).beats[2].emptyNote).toMatch(/No names or themes/);
    expect(composeStory({ ...base, crossoverStatus: 'unavailable' }).beats[2].emptyNote).toMatch(/could not be read/);
    expect(composeStory({ ...base, crossoverStatus: 'unconfigured' }).beats[2].emptyNote).toMatch(/unavailable in this mode/);
  });

  it('rejects malformed stored families rather than reporting a quiet day', async () => {
    expect(crossoverForStory({ ...ROW, families: [{ ...ROW.families[0], family: 'other' }] })).toBeNull();
    expect(crossoverForStory({ ...ROW, families: [{ ...ROW.families[0], sources: [{ name: 'Lyra tape', url: '/tickers/NVDA', read_at: '2026-12-10T23:00:00Z' }] }, ROW.families[1]] })).toBeNull();
    db.limit.mockResolvedValueOnce({ data: [{ ...ROW, k: 1 }], error: null });
    expect(await readCrossovers()).toEqual({ status: 'incomplete', crossovers: [] });
    expect(composeStory({ now: new Date('2026-12-11T01:00:00Z'), timeZone: 'Australia/Sydney', snapshot: null,
      signals: [], held: [], watched: [], catalysts: [], headlines: [], official: [], crossovers: [],
      crossoverStatus: 'incomplete', previousCloseAt: null }).beats[2].emptyNote).toMatch(/lack complete source links/);
  });
});
