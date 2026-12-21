import { beforeEach, describe, expect, it, vi } from 'vitest';
import { insiderLine } from '@/lib/ticker-more';
import { getInsiderFilings, getInsiderFilingsKept } from '../insider-filings';

/** A scan reads at most six filings a name. What it left out rides along, so the row never reads as all of them. */
const mocks = vi.hoisted(() => ({ rows: vi.fn(), sec: vi.fn(), kept: vi.fn() }));
vi.mock('@/lib/supabase/server', () => {
  const query = { select: () => query, eq: () => query, order: () => query, limit: () => mocks.rows() };
  return { createSupabaseServerClient: async () => ({ from: () => query }) };
});
vi.mock('@/lib/sec/form4', () => ({ readForm4FromSec: mocks.sec, keptForm4Read: mocks.kept }));

const filing = { filed: '2026-12-05', url: 'https://www.sec.gov/a', read_at: null, transactions: [{ date: '2026-12-01', side: 'sell', shares: 100, price_usd: 120, value_usd: 12000 }] };
const stored = (payload: Record<string, unknown>) => mocks.rows.mockResolvedValue({ data: [{ predicted_at: '2026-12-12T02:00:00Z', payload: { insider_filings: [filing], ...payload } }], error: null });

beforeEach(() => vi.clearAllMocks());

describe('the scan\'s stored insider read', () => {
  it('cut short: the closed row and the open panel both get the count, without asking SEC', async () => {
    stored({ insider_filings_not_read: 2 });
    const kept = await getInsiderFilingsKept('NVDA');
    expect(kept).toMatchObject({ status: 'available', origin: 'scan', notRead: 2 });
    expect(await getInsiderFilings('NVDA')).toEqual(kept);
    expect(insiderLine(kept)).toBe('1 sale in the last 90 days, more not read');
    expect(mocks.sec).not.toHaveBeenCalled();
    expect(mocks.kept).not.toHaveBeenCalled();
  });

  it('read in full, or stored before the count was kept: the row says only what was read', async () => {
    stored({ insider_filings_not_read: 0 });
    expect(insiderLine(await getInsiderFilingsKept('NVDA'))).toBe('1 sale in the last 90 days');
    for (const older of [{}, { insider_filings_not_read: null }]) {
      stored(older);
      const read = await getInsiderFilingsKept('NVDA');
      expect(read).not.toHaveProperty('notRead');
      expect(insiderLine(read)).toBe('1 sale in the last 90 days');
    }
  });
});
