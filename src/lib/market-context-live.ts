/**
 * Server-side market/macro context reads - the first READER of market_context_snapshots.
 *
 * The worker has computed a full macro snapshot every hour (indices, VIX, yields, gold,
 * oil, BTC, AUD/USD, fear/greed, regime) since sql/002 - and nothing ever read it. Worse,
 * a NOT NULL captured_at the insert never supplied meant nothing was ever WRITTEN either
 * (fixed in v0.46.0). This module closes the read side: the latest snapshot, with the same
 * contract as calendar-live.ts - the demo snapshot only when there is no database; an empty
 * table or any error is 'unavailable' with no figures. Never a throw to the page.
 */
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fxFromAudUsd, type FxRates } from '@/lib/portfolio-totals';
import {
  demoMarketContext,
  type MarketContextSnapshot,
  type MarketRegime,
} from '@/lib/market-context';
import { getMacroContext, type MacroIndicator, type MacroSnapshot, type MacroStance } from '@/lib/macro-context';
import { getEconomySnapshot } from '@/lib/economy/snapshot';
import { periodLabel } from '@/lib/economy/period';
import { secondaryFigure } from '@/components/economy/economy-format';
import type { EconomyIndicator } from '@/lib/economy/types';

interface SnapshotRow {
  captured_at?: string | null;
  regime?: string | null;
  payload?: Record<string, unknown> | null;
}

function num(payload: Record<string, unknown>, key: string): number | null {
  const value = payload[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

const REGIMES: ReadonlySet<string> = new Set(['risk_on', 'neutral', 'risk_off']);

const unavailableSnapshot = (): MarketContextSnapshot => ({
  capturedAt: '',
  sp500Price: null,
  sp500ChangePct: null,
  nasdaqPrice: null,
  nasdaqChangePct: null,
  ndxPrice: null,
  ndxChangePct: null,
  axjoPrice: null,
  axjoChangePct: null,
  dowPrice: null,
  dowChangePct: null,
  vixPrice: null,
  vixChangePct: null,
  yield10y: null,
  yield10yChangePct: null,
  goldPrice: null,
  goldChangePct: null,
  oilPrice: null,
  oilChangePct: null,
  btcPrice: null,
  btcChangePct: null,
  fearGreedIndex: null,
  fearGreedLabel: null,
  regime: 'neutral',
  source: 'unavailable',
});

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Each figure's own trading day. A snapshot stored before the days were kept has one, the S&P 500's, and that
 * day is given to no other figure.
 */
function daysOf(payload: Record<string, unknown>): NonNullable<MarketContextSnapshot['days']> {
  const stored = payload.session_dates;
  const all = stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {};
  const day = (value: unknown) => (typeof value === 'string' && DAY.test(value) ? value : undefined);
  return {
    sp500: day(all.sp500) ?? day(payload.us_session_date),
    nasdaq: day(all.nasdaq),
    ndx: day(all.ndx),
    dow: day(all.dow),
    axjo: day(all.axjo),
    gold: day(all.gold),
    audusd: day(all.audusd),
    vix: day(all.vix),
    yield_10y: day(all.yield_10y),
    oil: day(all.oil),
  };
}

/** When each unfinished figure last traded. Undefined on a snapshot from before the times were kept. */
function movingOf(payload: Record<string, unknown>): MarketContextSnapshot['movingAt'] {
  const stored = payload.moving_at;
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return undefined;
  const all = stored as Record<string, unknown>;
  const at = (value: unknown) => (typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : undefined);
  return { sp500: at(all.sp500), nasdaq: at(all.nasdaq), ndx: at(all.ndx), dow: at(all.dow), axjo: at(all.axjo), gold: at(all.gold) };
}

/** Latest hourly snapshot, mapped to the frontend shape. */
export async function getMarketContextLive(): Promise<MarketContextSnapshot> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ...demoMarketContext, source: 'sample' };

  try {
    const { data, error } = await supabase
      .from('market_context_snapshots')
      .select('captured_at, regime, payload')
      .order('captured_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return unavailableSnapshot();
    const row = data as SnapshotRow;
    const payload = row.payload;
    if (!payload || typeof payload !== 'object') return unavailableSnapshot();

    const regime = REGIMES.has(String(row.regime)) ? (row.regime as MarketRegime) : 'neutral';
    return {
      capturedAt: row.captured_at ?? String(payload.captured_at ?? ''),
      days: daysOf(payload),
      movingAt: movingOf(payload),
      sp500Price: num(payload, 'sp500_price'),
      sp500ChangePct: num(payload, 'sp500_change_pct'),
      nasdaqPrice: num(payload, 'nasdaq_price'),
      nasdaqChangePct: num(payload, 'nasdaq_change_pct'),
      ndxPrice: num(payload, 'ndx_price'),
      ndxChangePct: num(payload, 'ndx_change_pct'),
      axjoPrice: num(payload, 'axjo_price'),
      axjoChangePct: num(payload, 'axjo_change_pct'),
      dowPrice: num(payload, 'dow_price'),
      dowChangePct: num(payload, 'dow_change_pct'),
      vixPrice: num(payload, 'vix_price'),
      vixChangePct: num(payload, 'vix_change_pct'),
      yield10y: num(payload, 'yield_10y'),
      yield10yChangePct: num(payload, 'yield_10y_change_pct'),
      goldPrice: num(payload, 'gold_price'),
      goldChangePct: num(payload, 'gold_change_pct'),
      oilPrice: num(payload, 'oil_price'),
      oilChangePct: num(payload, 'oil_change_pct'),
      btcPrice: num(payload, 'btc_price'),
      btcChangePct: num(payload, 'btc_change_pct'),
      fearGreedIndex: num(payload, 'fear_greed_index'),
      fearGreedLabel: typeof payload.fear_greed_label === 'string' ? payload.fear_greed_label : null,
      regime,
      source: 'live',
    };
  } catch {
    return unavailableSnapshot();
  }
}

/**
 * How long the Command page waits for the economy figures before drawing the strip without
 * them. A cold ABS read is ~24 parallel requests; cached it is instant. A hung statistics API
 * must never hold up the dense desk, so past this budget the strip keeps its badged seed rows.
 */
const ECONOMY_OVERLAY_BUDGET_MS = 4000;

/** Signed and fixed, with the sign judged on the ROUNDED value - 0.001 is "0.00", not "+0.00". */
const signedFixed = (v: number, dp: number) => {
  const r = Number(v.toFixed(dp));
  return `${r > 0 ? '+' : r < 0 ? '-' : ''}${Math.abs(r).toFixed(dp)}`;
};
/** Every change figure names its unit and period: a bare "+0.23" is a finding in itself. */
const POINTS_SINCE = ' percentage points since the previous reading';
const PERCENT_SINCE_CLOSE = '% since the previous close';
/** The change text, or nothing when it rounds to zero - "4.7% - 0.0 -" reads like a range. */
const changeOrNone = (diff: number, dp: number): string | undefined => {
  if (!Number.isFinite(diff) || Number(diff.toFixed(dp)) === 0) return undefined;
  return `${signedFixed(diff, dp)}${POINTS_SINCE}`;
};
const liveValue = (i: EconomyIndicator | undefined): i is EconomyIndicator =>
  !!i && i.provenance === 'live' && Number.isFinite(i.value);

/**
 * The strip's structural rows, rebuilt from the live ABS/RBA read. Every note here is a FACT
 * derived from the same figures - the seeded notes ("gives room to keep easing") were authored
 * opinions that turned false the moment inflation went the other way, which is exactly what
 * happened: the seed said 2.8% CPI and "RBA easing" while the real figures were 4.3% and rising.
 */
export function macroRowsFromEconomy(indicators: EconomyIndicator[]): {
  rows: Record<string, Partial<MacroIndicator>>;
  stance?: { stance: MacroStance; label: string };
} {
  const by = (id: string) => indicators.find((i) => i.id === id);
  const rows: Record<string, Partial<MacroIndicator>> = {};
  let stance: { stance: MacroStance; label: string } | undefined;

  const cash = by('cashRate');
  if (liveValue(cash)) {
    const diff = Number.isFinite(cash.previous) ? cash.value - cash.previous : Number.NaN;
    rows['Cash rate'] = {
      value: `${cash.value.toFixed(2)}%`,
      change: changeOrNone(diff, 2),
      direction: cash.direction,
      source: 'RBA',
      sourceUrl: cash.sourceUrl,
      implication: `${periodLabel(cash.period)} average`,
      period: periodLabel(cash.period),
    };
    stance =
      cash.direction === 'up'
        ? { stance: 'tightening', label: 'Cash rate rising' }
        : cash.direction === 'down'
          ? { stance: 'easing', label: 'Cash rate falling' }
          : { stance: 'hold', label: 'Cash rate steady' };
  }

  const cpi = by('cpi');
  const trimmed = by('cpiTrimmed');
  if (liveValue(cpi)) {
    const band = liveValue(trimmed)
      ? trimmed.value > 3
        ? 'above'
        : trimmed.value < 2
          ? 'below'
          : 'inside'
      : null;
    rows['CPI (YoY)'] = {
      value: `${cpi.value.toFixed(1)}%`,
      change: changeOrNone(cpi.value - cpi.previous, 1),
      direction: cpi.direction,
      source: 'ABS',
      sourceUrl: cpi.sourceUrl,
      implication: band
        ? `underlying ${trimmed!.value.toFixed(1)}% - ${band} the RBA 2-3% band`
        : `${periodLabel(cpi.period)}`,
    };
  }

  const unemp = by('unemployment');
  const under = by('underemployment');
  if (liveValue(unemp)) {
    rows['Unemployment'] = {
      value: `${unemp.value.toFixed(1)}%`,
      change: changeOrNone(Number(unemp.value.toFixed(1)) - Number(unemp.previous.toFixed(1)), 1),
      direction: unemp.direction,
      source: 'ABS',
      sourceUrl: unemp.sourceUrl,
      implication: liveValue(under) ? `${under.value.toFixed(1)}% of workers want more hours` : periodLabel(unemp.period),
    };
  }

  const gdp = by('gdp');
  const pc = by('gdpPerCapita');
  if (liveValue(gdp) && Number.isFinite(gdp.annual)) {
    rows['GDP (YoY)'] = {
      value: `${gdp.annual.toFixed(1)}%`,
      // One wording for the quarter's own move, shared with the Economy tile (economy-format.ts).
      change: secondaryFigure(gdp),
      direction: gdp.direction,
      source: 'ABS',
      sourceUrl: gdp.sourceUrl,
      implication:
        liveValue(pc) && Number.isFinite(pc.annual)
          ? `${pc.annual.toFixed(1)}% per person over the same year`
          : `year to the ${periodLabel(gdp.period)}`,
    };
  }

  const wages = by('wages');
  const real = by('realWages');
  if (liveValue(wages)) {
    rows['Wages (WPI)'] = {
      value: `${wages.value.toFixed(1)}%`,
      change: changeOrNone(wages.value - wages.previous, 1),
      direction: wages.direction,
      source: 'ABS',
      sourceUrl: wages.sourceUrl,
      implication: liveValue(real)
        ? Math.abs(real.value) < 0.05
          ? 'keeping pace with prices'
          : `pay ${real.value < 0 ? 'behind' : 'ahead of'} prices by ${Math.abs(real.value).toFixed(1)}% over the year`
        : periodLabel(wages.period),
    };
  }

  return { rows, stance };
}

/** Resolve within `ms`, or null - the economy read never gets to stall the Command page. */
async function withinBudget<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([work.catch(() => null), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function readMarketSnapshotRow(): Promise<SnapshotRow | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('market_context_snapshots')
      .select('captured_at, payload')
      .order('captured_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as SnapshotRow;
    return row.payload && typeof row.payload === 'object' ? row : null;
  } catch {
    return null;
  }
}

/**
 * The day's exchange rate for the book's total (board row 297): AUD/USD from the latest hourly market
 * snapshot, dated by the rate's own day. A snapshot stored before that day was kept knows only when it was
 * taken, so the rate then says it was read that day. Null when there is no snapshot or no AUD/USD in it,
 * in which case the book keeps showing other currencies beside the total rather than guessing a rate.
 */
export async function getFxRatesLive(): Promise<FxRates | null> {
  const row = await readMarketSnapshotRow();
  if (!row?.payload) return null;
  const captured = row.captured_at ? new Date(row.captured_at) : null;
  if (!captured || Number.isNaN(captured.getTime())) return null;
  const words = (at: Date, timeZone: string) => at.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone });
  const own = daysOf(row.payload).audusd;
  const asOf = own ? words(new Date(`${own}T12:00:00Z`), 'UTC') : `read ${words(captured, 'Australia/Sydney')}`;
  return fxFromAudUsd(num(row.payload, 'audusd_price'), asOf);
}

/**
 * Macro snapshot with LIVE overlays wherever there is truth:
 * - the structural rows (cash rate, CPI, unemployment, GDP, wages) from the live ABS/RBA read
 *   (src/lib/economy) - they no longer need Supabase, so they overlay even without it;
 * - AUD/USD and the ASX 200 from the latest hourly market snapshot.
 * Overlaid labels are reported so the strip badges honestly: 'Sample' while nothing is live,
 * 'Partial' while some seeded rows remain, and no badge at all once every row is live.
 */
export async function getMacroContextLive(
  countryCode = 'AU',
  options: { economyBudgetMs?: number } = {},
): Promise<MacroSnapshot> {
  const base = await getMacroContext(countryCode);
  const [row, economy] = await Promise.all([
    readMarketSnapshotRow(),
    withinBudget(getEconomySnapshot(), options.economyBudgetMs ?? ECONOMY_OVERLAY_BUDGET_MS),
  ]);
  const payload = row?.payload ?? null;
  const fromEconomy = economy ? macroRowsFromEconomy(economy.indicators) : { rows: {} };

  const overlays: string[] = [];
  const indicators = base.indicators.map((indicator) => {
    const econRow = fromEconomy.rows[indicator.label];
    if (econRow) {
      overlays.push(indicator.label);
      return { ...indicator, ...econRow };
    }
    if (payload && indicator.label === 'AUD/USD') {
      const price = num(payload, 'audusd_price');
      const change = num(payload, 'audusd_change_pct');
      if (price !== null) {
        overlays.push(indicator.label);
        return {
          ...indicator,
          value: price.toFixed(4),
          change: change !== null ? `${change >= 0 ? '+' : ''}${change.toFixed(2)}${PERCENT_SINCE_CLOSE}` : undefined,
          changePct: change ?? undefined,
          direction: change === null ? undefined : change > 0 ? ('up' as const) : change < 0 ? ('down' as const) : ('flat' as const),
          // The live figure is Yahoo's, so it names and opens Yahoo, not the seeded row's source.
          source: 'Yahoo Finance',
          sourceUrl: 'https://finance.yahoo.com/quote/AUDUSD%3DX/',
          day: daysOf(payload).audusd,
          readAt: row?.captured_at ?? undefined,
        };
      }
    }
    if (payload && indicator.label === 'ASX 200') {
      const price = num(payload, 'axjo_price');
      const change = num(payload, 'axjo_change_pct');
      if (price !== null) {
        overlays.push(indicator.label);
        return {
          ...indicator,
          value: price.toLocaleString('en-AU', { maximumFractionDigits: 1 }),
          change: change !== null ? `${change >= 0 ? '+' : ''}${change.toFixed(2)}${PERCENT_SINCE_CLOSE}` : undefined,
          changePct: change ?? undefined,
          direction: change === null ? undefined : change > 0 ? ('up' as const) : change < 0 ? ('down' as const) : ('flat' as const),
          // The live figure is Yahoo's, so it names and opens Yahoo, not the seeded row's source.
          source: 'Yahoo Finance',
          sourceUrl: 'https://finance.yahoo.com/quote/%5EAXJO/',
          readAt: row?.captured_at ?? undefined,
        };
      }
    }
    return indicator;
  });

  // With a database configured only figures that loaded are shown: a seeded row or stance standing
  // in for a failed read states something nobody measured.
  if (await createSupabaseServerClient()) {
    const loaded = indicators.filter((indicator) => overlays.includes(indicator.label));
    return {
      ...base,
      stance: fromEconomy.stance?.stance ?? 'hold',
      stanceLabel: fromEconomy.stance?.label ?? (loaded.length ? 'Cash rate unavailable' : 'Data unavailable'),
      indicators: loaded,
      liveOverlay: overlays,
      isDemo: false,
      asOf: (row?.captured_at ?? economy?.assembledAt ?? '').slice(0, 10),
    };
  }

  if (overlays.length === 0) return base;
  const allLive = overlays.length === base.indicators.length;
  return {
    ...base,
    ...(fromEconomy.stance ? { stance: fromEconomy.stance.stance, stanceLabel: fromEconomy.stance.label } : {}),
    indicators,
    liveOverlay: overlays,
    isDemo: !allLive,
    asOf: (row?.captured_at ?? base.asOf).slice(0, 10),
  };
}
