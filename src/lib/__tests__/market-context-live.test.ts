/**
 * The first reader of market_context_snapshots. Pins the three honesty contracts:
 * live rows map field-for-field and are marked 'live'; the demo snapshot ('sample') is only
 * for no database, while an error or empty table is 'unavailable'; and the macro overlay only
 * claims 'live' for series the snapshot actually carries.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state: { row: unknown; error: unknown; client: boolean } = { row: null, error: null, client: true };

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () =>
    state.client
      ? {
          from: () => ({
            select: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: async () => ({ data: state.row, error: state.error }),
                }),
              }),
            }),
          }),
        }
      : null,
}));

// The economy overlay reads the live ABS/RBA snapshot. Mocked so the suite never touches the
// network: by default it returns nothing (every existing case is unaffected), and individual
// cases hand it the real June-quarter 2026 read, or a promise that never settles.
const econ: { indicators: EconomyIndicator[]; hang: boolean } = { indicators: [], hang: false };
vi.mock('@/lib/economy/snapshot', () => ({
  getEconomySnapshot: () =>
    econ.hang ? new Promise(() => {}) : Promise.resolve({ indicators: econ.indicators, assembledAt: '2026-11-18T00:00:00Z' }),
}));

import type { EconomyIndicator } from '@/lib/economy/types';
import { JUNE_2026 } from '@/lib/economy/__tests__/fixtures';
import { getFxRatesLive, getMarketContextLive, getMacroContextLive, macroRowsFromEconomy } from '../market-context-live';

function liveRow(payload: Record<string, unknown>) {
  return { captured_at: '2026-07-17T13:00:00Z', regime: 'risk_off', payload };
}

describe('getMarketContextLive', () => {
  beforeEach(() => {
    state.row = null;
    state.error = null;
    state.client = true;
  });

  it("reads each figure's own trading day", async () => {
    state.row = liveRow({ sp500_price: 6100, us_session_date: '2026-12-23', session_dates: { sp500: '2026-12-23', dow: '2026-12-23', axjo: '2026-12-24', gold: 'soon' } });
    const { days } = await getMarketContextLive();
    expect(days).toMatchObject({ sp500: '2026-12-23', dow: '2026-12-23', axjo: '2026-12-24' });
    // A day that is not a date is not a day, and one that was not stored stays unknown.
    expect(days?.gold).toBeUndefined();
    expect(days?.ndx).toBeUndefined();
  });

  it("gives an older snapshot's one day to the S&P 500 and to nothing else", async () => {
    state.row = liveRow({ sp500_price: 6100, axjo_price: 9027, gold_price: 3654, us_session_date: '2026-12-23' });
    const { days } = await getMarketContextLive();
    expect(Object.entries(days ?? {}).filter(([, day]) => day)).toEqual([['sp500', '2026-12-23']]);
  });

  it('reads when a moving figure last traded, and tells "none moving" from "not stored"', async () => {
    state.row = liveRow({ gold_price: 3654, moving_at: { gold: '2026-12-24T14:05:00+00:00', axjo: 'soon' } });
    const { movingAt } = await getMarketContextLive();
    expect(movingAt?.gold).toBe('2026-12-24T14:05:00+00:00');
    expect(movingAt?.axjo).toBeUndefined();
    state.row = liveRow({ gold_price: 3654, moving_at: {} });
    expect((await getMarketContextLive()).movingAt).toBeDefined();
    state.row = liveRow({ gold_price: 3654 });
    expect((await getMarketContextLive()).movingAt).toBeUndefined();
  });

  it('maps a live snapshot and marks it live', async () => {
    state.row = liveRow({
      sp500_price: 6100.5,
      sp500_change_pct: -1.2,
      vix_price: 26.4,
      fear_greed_index: 24,
      fear_greed_label: 'Extreme Fear',
      audusd_price: 0.6584,
    });
    const snapshot = await getMarketContextLive();
    expect(snapshot.source).toBe('live');
    expect(snapshot.sp500Price).toBe(6100.5);
    expect(snapshot.vixPrice).toBe(26.4);
    expect(snapshot.regime).toBe('risk_off');
    expect(snapshot.fearGreedLabel).toBe('Extreme Fear');
    // Absent fields become null, never invented.
    expect(snapshot.goldPrice).toBeNull();
  });

  it('never makes up a read time the row does not hold', async () => {
    state.row = { captured_at: null, regime: 'risk_off', payload: { sp500_price: 6100.5 } };
    expect((await getMarketContextLive()).capturedAt).toBe('');
  });

  it('shows the sample only with no database; an error or empty table is unavailable', async () => {
    state.client = false;
    expect((await getMarketContextLive()).source).toBe('sample');

    state.client = true;
    state.error = { message: 'boom' };
    expect((await getMarketContextLive()).source).toBe('unavailable');

    state.error = null;
    state.row = null;
    expect((await getMarketContextLive()).source).toBe('unavailable');
  });

  it('rejects an unknown regime string to neutral instead of trusting it', async () => {
    state.row = { captured_at: '2026-07-17T13:00:00Z', regime: 'moon', payload: { vix_price: 12 } };
    expect((await getMarketContextLive()).regime).toBe('neutral');
  });
});

describe('getMacroContextLive', () => {
  beforeEach(() => {
    state.row = null;
    state.error = null;
    state.client = true;
    econ.indicators = [];
    econ.hang = false;
  });

  it('overlays AUD/USD and ASX 200 from the snapshot and reports the overlay', async () => {
    state.row = liveRow({ audusd_price: 0.6584, audusd_change_pct: -0.42, axjo_price: 8231.4, axjo_change_pct: 0.3 });
    const macro = await getMacroContextLive();
    expect(macro.liveOverlay).toEqual(['AUD/USD', 'ASX 200']);
    const aud = macro.indicators.find((i) => i.label === 'AUD/USD');
    // The live figures are Yahoo's: each carries that name, its own link and the read time, not the seeded row's.
    const yahoo = { source: 'Yahoo Finance', readAt: '2026-07-17T13:00:00Z' };
    expect(aud).toMatchObject({ ...yahoo, sourceUrl: 'https://finance.yahoo.com/quote/AUDUSD%3DX/' });
    expect(macro.indicators.find((i) => i.label === 'ASX 200')).toMatchObject({ ...yahoo, sourceUrl: 'https://finance.yahoo.com/quote/%5EAXJO/' });
    expect(aud?.value).toBe('0.6584');
    expect(aud?.change).toBe('-0.42% since the previous close');
    expect(macro.asOf).toBe('2026-07-17');
  });

  it('gives the dollar its own day, and none when only another figure\'s day was kept', async () => {
    const dollar = async () => (await getMacroContextLive()).indicators.find((i) => i.label === 'AUD/USD');
    state.row = liveRow({ audusd_price: 0.6584, session_dates: { audusd: '2026-07-16', sp500: '2026-07-17' } });
    expect((await dollar())?.day).toBe('2026-07-16');
    state.row = liveRow({ audusd_price: 0.6584, us_session_date: '2026-07-17' });
    expect((await dollar())?.day).toBeUndefined();
  });

  it('claims nothing live when the snapshot lacks the series', async () => {
    state.row = liveRow({ sp500_price: 6100 });
    const macro = await getMacroContextLive();
    expect(macro.liveOverlay).toEqual([]);
    expect(macro.indicators).toEqual([]);
  });

  it('returns the seeded base untouched when there is no database', async () => {
    state.client = false;
    const macro = await getMacroContextLive();
    expect(macro.isDemo).toBe(true);
    expect(macro.liveOverlay).toBeUndefined();
  });
});

describe('getMacroContextLive - live ABS/RBA rows', () => {
  beforeEach(() => {
    state.row = null;
    state.error = null;
    state.client = true;
    econ.indicators = JUNE_2026;
    econ.hang = false;
  });

  it('replaces the seeded structural rows with the live figures - and their seeded opinions', async () => {
    const macro = await getMacroContextLive();
    const row = (label: string) => macro.indicators.find((i) => i.label === label);
    expect(row('Cash rate')?.value).toBe('4.60%');
    expect(row('Cash rate')?.change).toBe('+0.24 percentage points since the previous reading');
    expect(row('CPI (YoY)')?.value).toBe('4.3%');
    expect(row('CPI (YoY)')?.implication).toBe('underlying 3.6% - above the RBA 2-3% band');
    expect(row('GDP (YoY)')?.value).toBe('2.1%');
    expect(row('GDP (YoY)')?.implication).toBe('0.7% per person over the same year');
    expect(row('Wages (WPI)')?.implication).toBe('pay behind prices by 0.6% over the year');
    expect(row('Unemployment')?.implication).toBe('6.3% of workers want more hours');
    // The seed called this "a tailwind for risk assets" and "room to keep easing" - opinions
    // that were false against the real figures. None may survive the overlay.
    for (const i of macro.indicators.slice(0, 5)) expect(i.implication ?? '').not.toMatch(/easing|tailwind|dovish|room to/i);
  });

  it('shows no change text for a figure that did not move - never "- 0.0 -"', async () => {
    const macro = await getMacroContextLive();
    expect(macro.indicators.find((i) => i.label === 'Unemployment')?.change).toBeUndefined();
    expect(macro.indicators.find((i) => i.label === 'Wages (WPI)')?.change).toBeUndefined();
  });

  it('derives the stance from the live cash rate instead of the seeded "RBA easing"', async () => {
    const macro = await getMacroContextLive();
    expect(macro.stance).toBe('tightening');
    expect(macro.stanceLabel).toBe('Cash rate rising');
  });

  it('overlays the economy rows even with no Supabase - the ABS does not need it', async () => {
    state.client = false;
    const macro = await getMacroContextLive();
    expect(macro.liveOverlay).toEqual(['Cash rate', 'CPI (YoY)', 'Unemployment', 'GDP (YoY)', 'Wages (WPI)']);
    expect(macro.isDemo).toBe(true); // AUD/USD and the ASX 200 are still seeded
  });

  it('shows only the rows that loaded, with no seeded ones beside them', async () => {
    const macro = await getMacroContextLive();
    expect(macro.indicators.map((i) => i.label)).toEqual(macro.liveOverlay);
    expect(macro.isDemo).toBe(false);
  });

  it('carries no sample badge when every row is live', async () => {
    state.row = liveRow({ audusd_price: 0.6584, audusd_change_pct: -0.42, axjo_price: 8231.4, axjo_change_pct: 0.3 });
    const macro = await getMacroContextLive();
    expect(macro.liveOverlay).toHaveLength(macro.indicators.length);
    expect(macro.isDemo).toBe(false);
  });

  it('never lets a hung statistics API stall the page - it draws without those figures', async () => {
    econ.hang = true;
    const started = Date.now();
    const macro = await getMacroContextLive('AU', { economyBudgetMs: 30 });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(macro.indicators).toEqual([]);
    expect(macro.stanceLabel).toBe('Data unavailable');
  });

  it('builds no row for a figure that did not load', () => {
    const { rows, stance } = macroRowsFromEconomy(JUNE_2026.filter((i) => i.id !== 'cashRate'));
    expect(rows['Cash rate']).toBeUndefined();
    expect(stance).toBeUndefined();
    expect(rows['CPI (YoY)']).toBeDefined();
  });
});

describe('every change figure names its unit and period', () => {
  it('seeded rows carry no bare number', async () => {
    const { getMacroContext } = await import('../macro-context');
    const snapshot = await getMacroContext('AU');
    for (const i of snapshot.indicators) {
      if (i.change) expect(i.change, i.label).toMatch(/percentage points since|since the previous close|in the \w+ quarter \d{4}/);
    }
  });
});

describe('getFxRatesLive', () => {
  beforeEach(() => {
    state.error = null;
    state.client = true;
  });

  it("dates the rate by the rate's own day, not by when the snapshot was taken", async () => {
    state.row = { ...liveRow({ audusd_price: 0.65, session_dates: { audusd: '2026-12-24', sp500: '2026-12-23' } }), captured_at: '2026-12-25T13:00:00Z' };
    expect(await getFxRatesLive()).toEqual({ asOf: '24 Dec', usdPer: { AUD: 0.65 } });
  });

  it('says it was read that day when the snapshot did not keep the rate\'s day', async () => {
    // 1pm on the 25th in London is already the 26th in Sydney, where the reader is told of it.
    state.row = { ...liveRow({ audusd_price: 0.65, us_session_date: '2026-12-24' }), captured_at: '2026-12-25T13:00:00Z' };
    expect((await getFxRatesLive())?.asOf).toBe('read 26 Dec');
  });
});
