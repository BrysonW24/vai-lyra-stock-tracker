/**
 * A made-up world (world.json, kept outside the repository) as the app's own rows, for one of its readers.
 * Whatever the world does not give is left unknown the way the app leaves it, never filled from the samples.
 */
import type { ContextCard } from '@/lib/ai/context-card';
import type { AskStored } from '@/lib/ai/eval/ask-cases';
import type { CalendarDataset } from '@/lib/calendar-live';
import { usdShort, whatIsNew, type NewItem } from '@/components/tickers/what-is-new';
import type { InsiderFilingsRead } from '@/lib/emerging-winner/insider-filings';
import type { FundamentalsRead } from '@/lib/fundamentals-live';
import { NEW_CONTRACT_KIND } from '@/lib/ingestion/new-contracts';
import { INSIDER_WINDOW_DAYS, readSourcedReasons, usSymbols } from '@/lib/ingestion/sourced-reasons';
import { formatUsd } from '@/lib/ingestion/usaspending';
import type { IntelligenceDataset } from '@/lib/intelligence-live';
import type { MarketContextSnapshot } from '@/lib/market-context';
import type { MarketQuote } from '@/lib/market/quote';
import type { CompanyReading, FundamentalsRow } from '@/lib/sec/read';
import type { DashboardData, PortfolioHolding, SignalExplanation, SignalRow, SignalStatus, WatchlistRow } from '@/types/scanner';

export const ZONE = 'Australia/Sydney';
const UNKNOWN = Number.NaN;
const DAY_MS = 86_400_000;
/** As the app has them: rows of a kind on a stock's page (read-new.ts), how long results are news (results-item.ts), and the insider filings it reads (insider-filings.ts). */
const PAGE_ROWS = 5;
const RESULTS_DAYS = 140;
const INSIDER_READ_DAYS = 90;
const UNEXPLAINED: SignalExplanation = { triggeredBecause: [], missingConfirmation: [], riskNotes: [], action: 'watch' };

interface ScanRow { symbol: string; companyName: string; industry: string; score: number; scoreDelta: number; status: SignalStatus; rsi: number; macdState: string; volumeRatio: number; close: number; currency: string }
interface BookRow { symbol: string; companyName: string; quantity: number; averagePrice: number; currentPrice: number; marketValue: number; unrealisedPnl: number; unrealisedPnlPercent: number; portfolioWeight: number; currency: string }
export interface World {
  now: { utc: string };
  lastScan: { finishedAt: string };
  scan: ScanRow[];
  books: Record<string, { holdings: BookRow[]; watchlist: string[] }>;
  stored: AskStored;
  calendar: CalendarDataset;
  market: Partial<MarketContextSnapshot> & Pick<MarketContextSnapshot, 'capturedAt' | 'regime' | 'source'>;
}

export function bookOf(world: World, book: string): World['books'][string] {
  const found = world.books[book];
  if (!found) throw new Error('a question names a reader the world does not have');
  return found;
}

const signalRow = (world: World) => (row: ScanRow): SignalRow => ({
  symbol: row.symbol, companyName: row.companyName, score: row.score, scoreDelta: row.scoreDelta, status: row.status,
  actionState: 'watch', lifecycleState: 'unchanged', signalType: '',
  scoreBreakdown: { rsiScore: null, macdScore: null, priceLocationScore: null, trendScore: null, volumeScore: null },
  close: row.close, priceChange1h: UNKNOWN, priceChange1d: UNKNOWN, rsi: row.rsi, previousRsi: UNKNOWN, rsiDelta: UNKNOWN,
  macdHistogram: UNKNOWN, previousMacdHistogram: UNKNOWN, histDelta: UNKNOWN, macdState: row.macdState, histogramSlope: UNKNOWN,
  volumeRatio: row.volumeRatio, distanceFromLow: UNKNOWN, priceVsSma20: UNKNOWN, priceVsSma50: UNKNOWN, priceVsSma200: UNKNOWN,
  lastAlert: null, lastUpdated: world.lastScan.finishedAt, sample: false, explanation: UNEXPLAINED,
  summary: { rsi: '', macd: '', volume: '', trend: '', price: '' },
});

export function dashboardOf(world: World, book: string): DashboardData {
  const { holdings, watchlist } = bookOf(world, book);
  const scanned = new Map(world.scan.map((row) => [row.symbol, row]));
  const at = world.lastScan.finishedAt;
  return {
    generatedFrom: 'supabase', mode: 'supabase',
    latestRun: {
      jobName: 'stock_scanner', timeframe: '1H', status: 'success', startedAt: at, finishedAt: at, tickersScanned: world.scan.length, candlesSaved: 0,
      indicatorsSaved: 0, signalsCreated: 0, portfolioOverlaysCreated: 0, watchlistOverlaysCreated: 0, alertsSent: 0,
    },
    signals: world.scan.map(signalRow(world)),
    tickers: world.scan.map((row) => ({ symbol: row.symbol, companyName: row.companyName, sector: '', industry: row.industry, category: '', exchange: '', isActive: true })),
    portfolio: holdings.map((held): PortfolioHolding => {
      const row = scanned.get(held.symbol);
      return {
        symbol: held.symbol, quantity: held.quantity, averagePrice: held.averagePrice, currentPrice: held.currentPrice, marketValue: held.marketValue,
        unrealisedPnl: held.unrealisedPnl, unrealisedPnlPercent: held.unrealisedPnlPercent, portfolioWeight: held.portfolioWeight, currency: held.currency,
        signalScore: row?.score ?? null, scoreDelta: row?.scoreDelta ?? null, signalStatus: row?.status ?? 'no_signal', actionState: 'hold',
        rsi: row?.rsi ?? UNKNOWN, macdState: row?.macdState ?? '', scanned: Boolean(row), priceAsOf: at, dayChangePct: null, riskState: 'neutral',
        suggestedAction: '', explanation: UNEXPLAINED,
      };
    }),
    watchlist: watchlist.map((symbol): WatchlistRow => {
      const row = scanned.get(symbol);
      return {
        symbol, companyName: row?.companyName ?? symbol, category: '', targetBuyZone: null, currentPrice: row?.close ?? UNKNOWN, dayChangePct: null,
        distanceToTarget: UNKNOWN, signalScore: row?.score ?? null, scoreDelta: row?.scoreDelta ?? null, signalStatus: row?.status ?? 'no_signal',
        triggerState: 'not_ready', targetSignalScore: UNKNOWN, scanned: Boolean(row), priceAsOf: at, rsi: row?.rsi ?? UNKNOWN, macdHistogram: UNKNOWN,
        volumeRatio: row?.volumeRatio ?? UNKNOWN, alertStatus: '', notes: '', explanation: UNEXPLAINED,
      };
    }),
    alerts: [], signalChanges: [], scoreHistory: [], fx: null,
    thresholds: { alert: 75, watchlist: 60, signalChange: 8 },
  };
}

/** The card a signed-in reader's Ask is given. A book in two currencies has no values on it, as in the app without a rate. */
export function cardOf(world: World, book: string): ContextCard {
  const { holdings, watchlist } = bookOf(world, book);
  const currencies = [...new Set(holdings.map((held) => held.currency))];
  const one = currencies.length === 1;
  return {
    version: 1, builtAt: world.now.utc, currency: one ? currencies[0]! : '', timeZone: ZONE, slots: null,
    holdings: holdings.map((held) => ({
      symbol: held.symbol, quantity: held.quantity, value: one ? held.marketValue : null, weightPct: one ? held.portfolioWeight : null,
      price: held.currentPrice, priceCurrency: held.currency, priceAsOf: world.lastScan.finishedAt, plan: 'no_plan', stop: null, target: null,
    })),
    goal: null, follows: { watch: watchlist, subjects: [], capTiers: [] }, openRules: [], messages: [], ratings: [], unread: [],
  };
}

export const marketOf = (world: World): MarketContextSnapshot => ({
  sp500Price: null, sp500ChangePct: null, nasdaqPrice: null, nasdaqChangePct: null, dowPrice: null, dowChangePct: null, vixPrice: null, vixChangePct: null,
  yield10y: null, yield10yChangePct: null, goldPrice: null, goldChangePct: null, oilPrice: null, oilChangePct: null, btcPrice: null, btcChangePct: null,
  fearGreedIndex: null, fearGreedLabel: null, ...world.market,
});

export const newsOf = (world: World): IntelligenceDataset => ({
  source: 'live', updatedAt: world.lastScan.finishedAt, hypeMap: {},
  feed: (world.stored.news ?? []).map((row, i) => ({
    id: `news-${i}`, tickers: row.tickers, sourceType: 'news', sourceName: row.outlet, sourceDomain: '', sourceUrl: row.url, category: 'Product launch',
    headline: row.headline, summary: '', publishedAt: row.published, sentiment: 'neutral', relevance: 'medium', hypeImpact: 'steady',
  })),
});

/** The last `days` days, as the stored days are written. */
const within = (days: number, now: string) => (day: string): boolean => day >= new Date(Date.parse(now) - days * DAY_MS).toISOString().slice(0, 10) && day <= now.slice(0, 10);

export function snapshotOf(world: World, symbol: string): FundamentalsRead {
  const row = world.stored.snapshots?.find((snapshot) => snapshot.symbol === symbol);
  if (!row) return { status: 'none' };
  return {
    status: 'ok',
    fundamentals: {
      symbol, snapshotDate: row.day, marketCapBillions: null, revenueGrowthPct: row.revenueGrowthPct, grossMarginPct: null, operatingMarginPct: row.operatingMarginPct,
      epsGrowthPct: row.epsGrowthPct, pe: null, forwardPe: null, priceToSales: null, evToEbitda: null, source: null,
    },
  };
}

export function accountsOf(world: World, symbol: string): FundamentalsRow | null {
  const row = world.stored.accounts?.find((account) => account.symbol === symbol);
  return row ? { symbol, name: row.name, state: 'ok', readAt: world.lastScan.finishedAt, figures: row.figures } : null;
}

export function insidersOf(world: World, symbol: string): InsiderFilingsRead | null {
  const row = world.stored.insiders?.find((insider) => insider.symbol === symbol);
  if (!row) return null;
  return {
    status: 'available', predictedAt: row.readAt, origin: 'scan', notRead: 0,
    filings: row.trades.filter((trade) => within(INSIDER_READ_DAYS, row.readAt)(trade.date)).map((trade) => ({
      filed: trade.date, url: '', read_at: row.readAt,
      transactions: [{ date: trade.date, side: trade.side, shares: trade.shares, price_usd: trade.priceUsd, value_usd: trade.shares * trade.priceUsd }],
    })),
  };
}

/**
 * What is new on one name's page: its contracts through the app's own read, its insider purchases and its results. Its
 * results are the annual accounts the world holds, dated by the day they were filed.
 *
 * The purchases do not go through that read: a stored one says whether an officer, a director or a large owner bought,
 * which the world does not. The read's own limits are kept.
 */
export async function newRowsOf(world: World, symbol: string): Promise<readonly NewItem[]> {
  const now = world.now.utc;
  const reasons = await readSourcedReasons(databaseOf(world), [symbol], { now: new Date(now), perName: PAGE_ROWS, eachKind: true });
  const accounts = accountsOf(world, symbol);
  const figures = accounts?.state === 'ok' && within(RESULTS_DAYS, now)(accounts.figures.filed) ? accounts.figures : null;
  const source = 'https://www.sec.gov/edgar';
  const bought = usSymbols([symbol]).length ? (world.stored.insiders?.find((row) => row.symbol === symbol)?.trades ?? []) : [];
  const own: NewItem[] = [
    ...(figures ? [{ id: 'results', kind: 'results' as const, title: 'Annual results', meta: `Results to ${figures.periodEnd} · filed ${figures.filed}`, href: source, day: figures.filed, dated: null }] : []),
    ...bought.filter((trade) => trade.side === 'buy' && within(INSIDER_WINDOW_DAYS, now)(trade.date)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, PAGE_ROWS).map((trade, i) => ({
      id: `insider-${i}`, kind: 'insider' as const, title: 'An insider bought shares', meta: `Insider · ${trade.date}`, value: usdShort(trade.shares * trade.priceUsd) ?? undefined, href: source, day: trade.date, dated: null,
    })),
  ];
  return [...whatIsNew(reasons[symbol]), ...own].sort((a, b) => b.day.localeCompare(a.day));
}

/** The accounts kept for these names. A name with none is left undefined, which the app takes as not read yet. */
export const keptAccountsOf = (world: World, symbols: readonly string[]): Record<string, CompanyReading | undefined> =>
  Object.fromEntries(symbols.map((symbol) => {
    const row = world.stored.accounts?.find((account) => account.symbol === symbol);
    return [symbol, row && { readAt: world.lastScan.finishedAt, figures: row.figures }] as const;
  }));

export function quoteOf(world: World, symbol: string): MarketQuote {
  const row = world.scan.find((scanned) => scanned.symbol === symbol.toUpperCase());
  return {
    valid: Boolean(row), symbol: symbol.toUpperCase(), name: row?.companyName ?? null, price: row?.close ?? null, currency: row?.currency ?? null,
    exchange: null, changePercent: null, asOf: row ? world.lastScan.finishedAt : null,
  };
}

type Row = Record<string, unknown>;
const compare = (a: unknown, b: unknown) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b)));

/** One stored table, answering the few steps the app's reads of contracts use. Any other step changes nothing. */
function tableOf(rows: readonly Row[]): unknown {
  let kept = [...rows];
  const steps: Record<string, (first: unknown, second: unknown) => void> = {
    eq: (column, value) => { kept = kept.filter((row) => row[String(column)] === value); },
    gte: (column, value) => { kept = kept.filter((row) => compare(row[String(column)], value) >= 0); },
    overlaps: (column, values) => { kept = kept.filter((row) => (row[String(column)] as string[]).some((one) => (values as string[]).includes(one))); },
    order: (column, how) => { kept.sort((a, b) => compare(a[String(column)], b[String(column)]) * ((how as { ascending: boolean }).ascending ? 1 : -1)); },
    limit: (count) => { kept = kept.slice(0, Number(count)); },
  };
  const query: unknown = new Proxy({}, {
    get: (_target, key) => {
      if (key === 'then') return (done: (value: unknown) => unknown, failed: (error: unknown) => unknown) => Promise.resolve({ data: kept, error: null, count: kept.length }).then(done, failed);
      if (key === 'maybeSingle' || key === 'single') return async () => ({ data: kept[0] ?? null, error: null });
      return (first: unknown, second: unknown) => { steps[String(key)]?.(first, second); return query; };
    },
  });
  return query;
}

/** The world's contracts as the app stores them, so its own reads decide which of them Ask is given. */
const awardRows = (world: World): Row[] => (world.stored.awards ?? []).map((row, i) => ({
  id: `award-${i}`, kind: NEW_CONTRACT_KIND, agency: row.agency, recipient: world.scan.find((scanned) => scanned.symbol === row.tickers[0])?.companyName ?? '',
  tickers: row.tickers, amount_usd: row.amountUsd, amount_text: formatUsd(row.amountUsd), award_date: row.awardedOn, summary: '', source_url: row.url, read_at: world.lastScan.finishedAt,
}));

/** A signed-in account. Its contracts are the world's; every other table was read and holds nothing. */
export const databaseOf = (world: World) => ({
  from: (table: string): unknown => tableOf(table === 'gov_awards' ? awardRows(world) : []),
  rpc: (): unknown => tableOf([]),
  auth: { getUser: async () => ({ data: { user: { id: 'made-up-reader' } }, error: null }) },
});
