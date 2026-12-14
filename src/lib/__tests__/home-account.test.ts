import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null }));

const { alertsNow, getHomeAccount } = await import('@/lib/home-account');
const { alertsLine } = await import('@/components/simple/SimpleAlerts');

const row = (symbol: string, over: Partial<{ target_price: number | null; movement_alert_pcts: number[] | null; move_steps_already_past: number[] | null }> = {}) => ({
  symbol,
  target_price: null,
  movement_alert_pcts: [],
  ...over,
});
const now = new Date('2026-12-15T00:00:00Z');

describe('Your alerts: the names an alert would go out for now', () => {
  it('counts each name once, by a level or a move step, with no saved steps meaning the default ones', () => {
    const rows = [
      row('TXN', { target_price: 170 }),
      row('NVDA', { movement_alert_pcts: [-5, 5] }),
      row('NVDA', { target_price: 100 }),
      row('DEFAULT', { movement_alert_pcts: null }),
      row('NONE'),
      row('PAST', { movement_alert_pcts: [5], move_steps_already_past: [5] }),
    ];
    expect(alertsNow(rows, null, [], now)).toEqual({ state: 'on', names: 3 });
  });

  it('follows the reader switching a kind off, and a name muted until later', () => {
    const rows = [row('TXN', { target_price: 170 }), row('NVDA', { movement_alert_pcts: [5] })];
    expect(alertsNow(rows, { level_alerts: false }, [], now)).toEqual({ state: 'on', names: 1 });
    expect(alertsNow(rows, { level_alerts: false, watchlist_movement_alerts: false }, [], now)).toEqual({ state: 'on', names: 0 });
    const mutes = [
      { symbol: 'TXN', is_muted: true, muted_until: '2026-12-20T00:00:00Z' },
      { symbol: 'NVDA', is_muted: true, muted_until: '2026-12-01T00:00:00Z' },
    ];
    expect(alertsNow(rows, null, mutes, now)).toEqual({ state: 'on', names: 1 });
  });

  it('says off or muted for the whole account, never a count that is not sent', () => {
    const rows = [row('TXN', { target_price: 170 })];
    expect(alertsLine(alertsNow(rows, { alerts_enabled: false }, [], now))).toBe('Off for every name');
    expect(alertsLine(alertsNow(rows, { mute_all: true }, [], now))).toBe('Muted for every name');
    expect(alertsLine(alertsNow(rows, { alert_mode: 'muted' }, [], now))).toBe('Muted for every name');
    expect(alertsLine(alertsNow(rows, null, [], now))).toBe('On for 1 name');
    expect(alertsLine(alertsNow([], null, [], now))).toBe('No alerts on yet');
  });

  it('claims nothing without an account to read', async () => {
    expect(await getHomeAccount()).toEqual({ telegramConnected: false, alerts: null });
  });
});
