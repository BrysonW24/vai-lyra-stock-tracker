/**
 * With a database configured, a failed or empty read is reported as that - the bundled sample
 * news, market tape and macro figures never stand in for it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

let answer: { data: unknown; error: unknown };

function query(): unknown {
  const chain: Record<string, unknown> = {
    then: (resolve: (value: unknown) => void) => resolve(answer),
    maybeSingle: async () => answer,
  };
  for (const step of ['select', 'order', 'limit']) chain[step] = () => chain;
  return chain;
}

vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ from: () => query() }) }));
vi.mock('@/lib/economy/snapshot', () => ({ getEconomySnapshot: async () => ({ indicators: [], assembledAt: '2026-12-07T00:00:00Z' }) }));

import { buildDailyBrief } from '@/lib/daily-brief';
import { demoDashboardData } from '@/lib/demo-data';
import { getIntelligenceLive } from '@/lib/intelligence-live';
import { getMacroContextLive, getMarketContextLive } from '@/lib/market-context-live';

const failed = { data: null, error: { message: 'down' } };
const empty = { data: [], error: null };

beforeEach(() => {
  answer = failed;
});

describe('news', () => {
  it('a failed read is unavailable, with no sample headlines or buzz', async () => {
    expect(await getIntelligenceLive()).toEqual({ feed: [], hypeMap: {}, source: 'unavailable', updatedAt: null });
  });

  it('an empty table is a live feed with nothing in it', async () => {
    answer = empty;
    expect(await getIntelligenceLive()).toMatchObject({ feed: [], hypeMap: {}, source: 'live' });
  });
});

describe('market tape', () => {
  it.each([
    ['a failed read', failed],
    ['no snapshot', { data: null, error: null }],
  ])('%s carries no figures', async (_name, reply) => {
    answer = reply;
    const market = await getMarketContextLive();
    expect(market.source).toBe('unavailable');
    expect([market.sp500Price, market.nasdaqChangePct, market.vixPrice, market.fearGreedIndex]).toEqual([null, null, null, null]);
  });

  it('the daily brief claims no backdrop it could not read', async () => {
    const brief = buildDailyBrief(demoDashboardData, await getMarketContextLive());
    expect(brief.lines.find((line) => line.label === 'Market')?.text).toBe('Market data unavailable just now.');
    expect(brief.regimeLabel).toBe('Market unavailable');
  });
});

describe('macro strip', () => {
  it('drops the seeded figures and stance when nothing loaded', async () => {
    const macro = await getMacroContextLive();
    expect(macro.indicators).toEqual([]);
    expect(macro.stanceLabel).toBe('Data unavailable');
    expect(macro.isDemo).toBe(false);
  });
});
