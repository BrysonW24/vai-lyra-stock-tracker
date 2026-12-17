// @vitest-environment jsdom
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearLocalRecent, loadLocalRecent, recentTickers, saveLocalRecent, setLocalRecentOn } from '@/lib/recent-tickers';
import { captureInteraction } from '@/lib/twin/capture';

const account = (on: boolean, rows: unknown[], error: unknown = null) => {
  const events = {
    select: () => events, eq: () => events, in: () => events, gt: () => events, order: () => events,
    limit: async () => ({ data: error ? null : rows, error }),
  };
  const settings = { select: () => settings, eq: () => settings, maybeSingle: async () => ({ data: { twin_capture_enabled: on }, error: null }) };
  return { from: (table: string) => (table === 'user_settings' ? settings : events) } as unknown as SupabaseClient;
};
const row = (symbol: string, type: string, at: string) => ({ entity_id: symbol, event_type: type, created_at: at });

beforeEach(() => window.localStorage.clear());

describe('recently opened and searched tickers', () => {
  it('lists each ticker once, newest first, saying how it was last met', async () => {
    const client = account(true, [row('NVDA', 'ticker_search', '2026-12-13T03:00:00Z'), row('TXN', 'ticker_open', '2026-12-13T02:00:00Z'), row('NVDA', 'ticker_open', '2026-12-13T01:00:00Z'), row('not a ticker', 'ticker_open', '2026-12-13T00:00:00Z')]);
    expect(await recentTickers(client, 'me', 10, Date.parse('2026-12-14T00:00:00Z'))).toEqual([
      { symbol: 'NVDA', how: 'searched', at: '2026-12-13T03:00:00Z' },
      { symbol: 'TXN', how: 'viewed', at: '2026-12-13T02:00:00Z' },
    ]);
  });

  it('returns nothing while the switch is off, and says so differently from a failed read', async () => {
    expect(await recentTickers(account(false, [row('NVDA', 'ticker_open', '2026-12-13T01:00:00Z')]), 'me')).toEqual([]);
    expect(await recentTickers(account(true, [], { message: 'down' }), 'me')).toBeNull();
  });

  it('keeps Solo views and searches in this browser, capped at 30 and 90 days', () => {
    const now = Date.parse('2026-12-13T00:00:00Z');
    saveLocalRecent('OLD', 'viewed', now - 91 * 86_400_000);
    for (let i = 0; i < 35; i += 1) saveLocalRecent(`T${i}`, 'viewed', now - (40 - i) * 1000);
    saveLocalRecent('two words', 'searched', now);
    const held = loadLocalRecent(100, now);
    expect(held).toHaveLength(30);
    expect(held[0].symbol).toBe('T34');
    expect(held.map((entry) => entry.symbol)).not.toContain('OLD');
  });

  it('records a Solo search from the capture call, with no account', () => {
    captureInteraction({ eventType: 'ticker_search', entityType: 'ticker', entityId: 'AMD' });
    expect(loadLocalRecent().map(({ symbol, how }) => [symbol, how])).toEqual([['AMD', 'searched']]);
  });

  it('stops keeping in Solo the moment it is switched off, and keeps what was there until deleted', () => {
    saveLocalRecent('AMD', 'viewed');
    setLocalRecentOn(false);
    saveLocalRecent('TXN', 'viewed');
    expect(loadLocalRecent().map((entry) => entry.symbol)).toEqual(['AMD']);
    clearLocalRecent();
    expect(loadLocalRecent()).toEqual([]);
  });
});
