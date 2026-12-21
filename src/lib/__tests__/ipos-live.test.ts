/** The events worker's demo IPOs were left in the live table and shown as "Live calendar". */
import { beforeEach, describe, expect, it, vi } from 'vitest';

let result: { data: unknown; error: unknown };
const createSupabaseServerClient = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: () => createSupabaseServerClient() }));

import { getIpoBySymbolLive, getIposLive } from '@/lib/ipos-live';

const now = new Date('2026-12-07T00:00:00Z');
const row = (symbol: string, ipoDate: string, category: string, synced: string) => ({
  symbol,
  company_name: `${symbol} Inc`,
  ipo_date: ipoDate,
  category,
  status: 'upcoming',
  created_at: synced,
  updated_at: synced,
});
const demoStripe = row('STRP', '2026-07-09', 'fintech_tech', '2026-07-16T00:00:00Z');

beforeEach(() => {
  result = { data: [], error: null };
  const query = {
    select: () => query,
    ilike: () => query,
    limit: async () => result,
  };
  createSupabaseServerClient.mockResolvedValue({ from: () => query });
});

describe('getIposLive', () => {
  it('drops the demo listings, whatever date the sample used for them', async () => {
    const { DEMO_IPO_KEYS } = await import('@/lib/ipos-demo-rows');
    const [symbol, date] = [...DEMO_IPO_KEYS].find((key) => key.startsWith('STRP|'))!.split('|');
    result.data = [row(symbol, date, 'fintech_tech', '2026-12-06T00:00:00Z'), row('REAL', '2026-12-20', 'pending', '2026-12-06T00:00:00Z')];
    const data = await getIposLive(now);
    expect(data.source).toBe('live');
    expect(data.ipos.map((ipo) => ipo.symbol)).toEqual(['REAL']);
  });

  it('does not call a calendar live when it has not synced for days', async () => {
    result.data = [row('REAL', '2026-08-01', 'pending', '2026-07-16T00:00:00Z')];
    const data = await getIposLive(now);
    expect(data.source).toBe('stale');
    expect(data.updatedAt).toBe('2026-07-16T00:00:00Z');
  });

  it('counts a re-sync, which the worker stamps on created_at only', async () => {
    result.data = [{ ...row('REAL', '2026-12-20', 'pending', '2026-07-16T00:00:00Z'), created_at: '2026-12-06T00:00:00Z' }];
    expect((await getIposLive(now)).source).toBe('live');
  });

  it('shows nothing, never the bundled sample, when the read fails or the table is empty', async () => {
    expect(await getIposLive(now)).toMatchObject({ ipos: [], source: 'stale', updatedAt: null });
    result = { data: null, error: { message: 'paused' } };
    expect(await getIposLive(now)).toMatchObject({ ipos: [], source: 'unavailable' });
  });

  it('still serves the labelled sample without Supabase', async () => {
    createSupabaseServerClient.mockResolvedValue(null);
    const data = await getIposLive(now);
    expect(data.source).toBe('sample');
    expect(data.ipos.length).toBeGreaterThan(0);
  });

  it('never presents a demo row as a live record on the detail page', async () => {
    const { DEMO_IPO_KEYS } = await import('@/lib/ipos-demo-rows');
    const [symbol, date] = [...DEMO_IPO_KEYS][0].split('|');
    result.data = [{ ...demoStripe, symbol, ipo_date: date }];
    const lookup = await getIpoBySymbolLive(symbol, now);
    expect(lookup?.source).not.toBe('live');
  });
});

describe('getIpoBySymbolLive - a read that failed is not a listing that does not exist', () => {
  it('answers unavailable when the read returns an error, and never the bundled sample in its place', async () => {
    const { getIpos } = await import('@/lib/ipos');
    const sample = getIpos()[0]!.symbol;
    result = { data: null, error: { message: 'paused' } };
    expect(await getIpoBySymbolLive(sample, now)).toEqual({ source: 'unavailable' });
    expect(await getIpoBySymbolLive('NOSUCH', now)).toEqual({ source: 'unavailable' });
  });

  it('answers unavailable when the read throws', async () => {
    const query = { select: () => query, ilike: () => query, limit: async () => { throw new Error('network'); } };
    createSupabaseServerClient.mockResolvedValue({ from: () => query });
    expect(await getIpoBySymbolLive('NOSUCH', now)).toEqual({ source: 'unavailable' });
  });

  it('answers nothing when the read worked and the calendar has no such listing', async () => {
    result = { data: [], error: null };
    expect(await getIpoBySymbolLive('NOSUCH', now)).toBeUndefined();
  });

  it('gives the live row when the read finds one', async () => {
    result = { data: [row('ZZZ', '2026-12-20', 'software', '2026-12-06T00:00:00Z')], error: null };
    const lookup = await getIpoBySymbolLive('ZZZ', now);
    expect(lookup).toMatchObject({ source: 'live', ipo: { symbol: 'ZZZ', companyName: 'ZZZ Inc' } });
  });
});

describe('the model scenario and an unmeasured profit', () => {
  it('gives unknown profit no adjustment and no sentence, unlike a measured loss', async () => {
    const { getIpos } = await import('@/lib/ipos');
    const { mapIpoRow } = await import('@/lib/ipos-live');
    const row = { symbol: 'ZZZ', company_name: 'Zed', ipo_date: '2026-06-01', status: 'recent', offer_price: 10, revenue_growth_pct: 0 } as Parameters<typeof mapIpoRow>[0];
    const unknown = mapIpoRow({ ...row, profitable: false, net_income_usd_m: null })?.modelEstimate;
    const loss = mapIpoRow({ ...row, profitable: false, net_income_usd_m: -5 })?.modelEstimate;
    const gain = mapIpoRow({ ...row, profitable: true })?.modelEstimate;
    expect(unknown && loss && gain).toBeTruthy();
    expect(unknown!.rationale.join(' ')).not.toMatch(/profitable/i);
    expect(unknown!.bearPrice).toBeGreaterThan(loss!.bearPrice);
    expect(unknown!.bearPrice).toBeLessThan(gain!.bearPrice);
    expect(loss!.rationale.join(' ')).toContain('Not yet profitable');
    expect(getIpos().length).toBeGreaterThan(0);
  });
});

describe('mapIpoRow - a status Lyra does not know', () => {
  it('leaves out a withdrawn or postponed row instead of calling it upcoming', async () => {
    const { mapIpoRow } = await import('@/lib/ipos-live');
    const base = { symbol: 'ZZZ', company_name: 'Zed', ipo_date: '2026-12-30' } as Parameters<typeof mapIpoRow>[0];
    expect(mapIpoRow({ ...base, status: 'withdrawn' })).toBeNull();
    expect(mapIpoRow({ ...base, status: 'postponed' })).toBeNull();
    expect(mapIpoRow({ ...base, status: 'upcoming' })?.status).toBe('upcoming');
  });
});
