import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null }));

const { alertNameCount, getHomeAccount } = await import('@/lib/home-account');

const row = (symbol: string, over: Partial<{ target_price: number | null; movement_alert_pcts: number[] | null; alert_enabled: boolean | null }> = {}) => ({
  symbol,
  target_price: null,
  movement_alert_pcts: null,
  alert_enabled: true,
  ...over,
});

describe('Your alerts: names with an alert on', () => {
  it('counts each name once, by a level or a move step, and not one switched off', () => {
    const rows = [
      row('TXN', { target_price: 170 }),
      row('NVDA', { movement_alert_pcts: [-5, 5] }),
      row('NVDA', { target_price: 100 }),
      row('OFF', { target_price: 10, alert_enabled: false }),
      row('NONE', { movement_alert_pcts: [] }),
    ];
    expect(alertNameCount(rows, null)).toBe(2);
  });

  it('follows the reader switching level or move alerts off', () => {
    const rows = [row('TXN', { target_price: 170 }), row('NVDA', { movement_alert_pcts: [5] })];
    expect(alertNameCount(rows, { level_alerts: false })).toBe(1);
    expect(alertNameCount(rows, { level_alerts: false, watchlist_movement_alerts: false })).toBe(0);
  });

  it('claims no count without an account to read', async () => {
    expect(await getHomeAccount()).toEqual({ telegramConnected: false, alertNames: null });
  });
});
