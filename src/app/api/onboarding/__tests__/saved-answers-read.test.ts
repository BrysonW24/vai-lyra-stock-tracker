/**
 * GET /api/onboarding hands back the saved Money and Alerts answers, so those questions re-open on
 * what the reader chose (PR #351 hold: they opened on blank defaults and Continue overwrote them).
 * `null` means "never answered"; a key left out means "could not be read".
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown> | null;
let rows: Record<string, { data: Row; error: { message: string } | null }> = {};

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (table: string) => ({
      select: (columns: string) => ({
        eq: () => ({
          maybeSingle: async () => {
            // operator_profiles is read twice: once for the profile answers, once for the money ones.
            const key = table !== 'operator_profiles' ? table : columns.includes('cash_available') ? 'money' : columns.includes('strategy_id') ? 'strategy' : table;
            return rows[key] ?? { data: null, error: null };
          },
        }),
      }),
    }),
  })),
}));

import { GET } from '../route';

const read = async () => (await GET()).json() as Promise<Record<string, unknown>>;

beforeEach(() => {
  rows = {};
});

describe('GET /api/onboarding: the saved money answer', () => {
  it('is null when nothing was answered, even though the row and its column defaults exist', async () => {
    rows.money = { data: { cash_available: null, monthly_contribution: null, max_position_size_pct: null, default_trade_amount: null, primary_outcome: null, simulation_enabled: false }, error: null };
    rows.profiles = { data: { base_currency: 'USD' }, error: null };
    const body = await read();
    expect(body.capital).toBeNull();
    // The currency is saved all the same, and is handed back on its own.
    expect(body.baseCurrency).toBe('USD');
  });

  it('hands back null for an account with no currency, and leaves the key out when it cannot be read', async () => {
    rows.profiles = { data: { base_currency: null }, error: null };
    expect((await read()).baseCurrency).toBeNull();

    rows.profiles = { data: null, error: { message: 'down' } };
    rows.money = { data: { cash_available: '80000', monthly_contribution: null, max_position_size_pct: null, default_trade_amount: null, primary_outcome: null, simulation_enabled: false }, error: null };
    const body = await read();
    expect('baseCurrency' in body).toBe(false);
    expect(body.capital).toEqual({ cashAvailable: 80000, simulationEnabled: false });
  });

  it('returns the saved figures with the saved currency', async () => {
    rows.money = { data: { cash_available: '80000', monthly_contribution: null, max_position_size_pct: 10, default_trade_amount: null, primary_outcome: 'dividend_income', simulation_enabled: false }, error: null };
    rows.profiles = { data: { base_currency: 'NZD' }, error: null };
    expect((await read()).capital).toEqual({ cashAvailable: 80000, maxPositionSizePct: 10, primaryOutcome: 'dividend_income', simulationEnabled: false, baseCurrency: 'NZD' });
  });

  it('leaves the key out when the read fails, and still returns the profile', async () => {
    rows.operator_profiles = { data: { risk_comfort: 'balanced' }, error: null };
    rows.money = { data: null, error: { message: 'column does not exist' } };
    const body = await read();
    expect(body.ok).toBe(true);
    expect(body.profile).toEqual({ riskComfort: 'balanced' });
    expect('capital' in body).toBe(false);
  });
});

describe('GET /api/onboarding: the saved strategy', () => {
  it('says when it could not be read, and says nothing when none was chosen', async () => {
    expect(await read()).not.toHaveProperty('strategyUnread');
    rows.strategy = { data: null, error: { message: 'down' } };
    const body = await read();
    expect(body.strategyUnread).toBe(true);
    expect(body).not.toHaveProperty('strategy');
  });
});

describe('GET /api/onboarding: the saved alert choices', () => {
  it('is null when no choices were ever saved', async () => {
    expect((await read()).alerts).toBeNull();
  });

  it('returns each saved choice, with the digest read back the way it is written', async () => {
    rows.user_alert_preferences = {
      data: { strong_setup_enabled: false, portfolio_risk_enabled: true, watchlist_trigger_enabled: false, push_enabled: false, macro_alerts: true, digest_enabled: true, hourly_digest_enabled: true, min_signal_score: 82, digest_time: '07:30:00' },
      error: null,
    };
    const alerts = (await read()).alerts as Record<string, unknown>;
    expect(alerts).toMatchObject({ strongSetupAlerts: false, portfolioRiskAlerts: true, watchlistTriggerAlerts: false, pushEnabled: false, macroAlerts: true, dailyDigest: true, minSignalScore: 82, digestTime: '07:30' });
    expect(alerts).not.toHaveProperty('hourlyDigest'); // nothing sends one, so the switch is gone
  });

  it('leaves the key out when the read fails', async () => {
    rows.user_alert_preferences = { data: null, error: { message: 'down' } };
    expect('alerts' in (await read())).toBe(false);
  });
});
