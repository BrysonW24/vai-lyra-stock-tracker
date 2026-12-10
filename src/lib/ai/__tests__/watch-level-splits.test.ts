/** A watch price set before a share split reaches the model in the new shares, or as not checked. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildContextCard, type ContextCardDeps } from '../context-card';
import { renderContextCard } from '../card-grounding';
import { soloWatchForModel } from '../solo-book';
import { buildGrounding, buildSoloDeviceGrounding } from '../chat-context';
import { demoDashboardData } from '@/lib/demo-data';
import { readLevel } from '@/lib/level-splits';

const NOW = Date.parse('2026-12-07T00:00:00Z');
const split = { splits: [{ date: '2026-06-10', factor: 10, label: '10-for-1' }], closes: {} };

function database(watch: Record<string, unknown>): SupabaseClient {
  const tables: Record<string, Record<string, unknown>[]> = {
    watchlist_items: [{ user_id: 'me', is_active: true, alert_enabled: true, symbol: 'NVDA', target_price: 1000, ...watch }],
  };
  return {
    from(table: string) {
      const found = tables[table] ?? [];
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: () => query,
        then: (done: (reply: unknown) => unknown) => Promise.resolve({ data: found, error: null }).then(done),
      };
      return query;
    },
  } as unknown as SupabaseClient;
}

const rules = async (watch: Record<string, unknown>, history: unknown = split) => {
  const deps: ContextCardDeps = { now: () => NOW, rate: async () => 1, retired: async () => false, splits: async (): Promise<Record<string, never>> => (history ? { NVDA: history as never } : ({} as Record<string, never>)) };
  return renderContextCard((await buildContextCard(database(watch), 'me', deps))!);
};

afterEach(() => vi.unstubAllGlobals());

describe('account watch price on the context card', () => {
  it('is given in the new shares when set before the split', async () => {
    const card = await rules({ created_at: '2026-05-01T00:00:00Z' });
    expect(card).toContain('watching for $100.00');
    expect(card).not.toContain('watching for $1,000.00');
  });

  it('is given as typed when set after it', async () => {
    const card = await rules({ created_at: '2026-05-01T00:00:00Z', target_price_set_at: '2026-07-01T00:00:00Z' });
    expect(card).toContain('watching for $1,000.00 USD.');
  });

  it('is not checked without a date or a split history', async () => {
    for (const card of [await rules({}), await rules({ created_at: '2026-05-01T00:00:00Z' }, null)]) {
      expect(card).not.toContain('watching for');
      expect(card).toContain('Give no distance from it');
    }
  });
});

describe('Solo watch target sent with a question', () => {
  const answers = (actions: Record<string, unknown>) => vi.stubGlobal('fetch', vi.fn(async () => Response.json({ actions })));

  it('is converted from its set date, which is not sent', async () => {
    answers({ NVDA: split });
    expect(await soloWatchForModel([{ symbol: 'NVDA', targetBuyPrice: 1000, levelSetAt: '2026-05-01T00:00:00Z' }], NOW)).toEqual([
      { symbol: 'NVDA', targetBuyPrice: 100, level: 'adjusted' },
    ]);
  });

  it('is sent with no price when it cannot be read, and the model is told so', async () => {
    answers({ AMD: split });
    const sent = await soloWatchForModel([{ symbol: 'AMD', targetBuyPrice: 1000 }], NOW);
    expect(sent).toEqual([{ symbol: 'AMD', level: 'before_split' }]);
    const grounding = buildSoloDeviceGrounding({ holdings: [], watchlist: sent }, demoDashboardData);
    expect(grounding).toContain('set before a share split and is not checked');
    expect(grounding).not.toContain('1,000');
    // Another name: an answered request is remembered.
    answers({ INTC: null });
    expect((await soloWatchForModel([{ symbol: 'INTC', targetBuyPrice: 1000 }], NOW))[0].level).toBe('unavailable');
  });

  it('states no distance where there is none', () => {
    const [row] = demoDashboardData.watchlist;
    const text = buildGrounding({ ...demoDashboardData, watchlist: [{ ...row, distanceToTarget: Number.NaN }] }, new Date(NOW));
    expect(text).not.toContain('NaN% from target');
  });
});

describe('the set day, as the scanner reads it', () => {
  it('is the New York date of the stamp', () => {
    // 02:00 UTC on the split day is still the evening before in New York: the level is in old shares.
    expect(readLevel('NVDA', 1000, '2026-06-10T02:00:00Z', split, '2026-12-07').level).toBe(100);
    expect(readLevel('NVDA', 1000, '2026-06-10T14:00:00Z', split, '2026-12-07').level).toBe(1000);
  });

  it('leaves an undated level unchecked after any split in the past year, however small', () => {
    const small = { splits: [{ date: '2026-06-10', factor: 1.2, label: '6-for-5' }] };
    expect(readLevel('NVDA', 100, null, small, '2026-12-07').state).toBe('unchecked');
  });
});
