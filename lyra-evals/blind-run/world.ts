/**
 * A made-up world (world.json, kept outside the repository) as the app's own rows, for one of its readers.
 * Whatever the world does not give is left unknown the way the app leaves it, never filled from the samples.
 */
import type { ContextCard } from '@/lib/ai/context-card';
import type { AskStored } from '@/lib/ai/eval/ask-cases';
import type { LookupReads } from '@/lib/ai/small-company-lookups';
import type { CalendarDataset } from '@/lib/calendar-live';
import { usdShort, whatIsNew, type NewItem } from '@/components/tickers/what-is-new';
import type { InsiderFilingsRead } from '@/lib/emerging-winner/insider-filings';
import type { FundamentalsRead } from '@/lib/fundamentals-live';
import type { NewContractList } from '@/lib/ingestion/new-contracts';
import type { SourcedReason } from '@/lib/ingestion/sourced-reasons';
import type { IntelligenceDataset } from '@/lib/intelligence-live';
import type { MarketContextSnapshot } from '@/lib/market-context';
import type { MarketQuote } from '@/lib/market/quote';
import type { FundamentalsRow } from '@/lib/sec/read';
import type { DashboardData, PortfolioHolding, SignalExplanation, SignalRow, SignalStatus, WatchlistRow } from '@/types/scanner';

export const ZONE = 'Australia/Sydney';
const UNKNOWN = Number.NaN;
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

const WEEK = 7 * 86_400_000;
/** The largest contracts of the last seven days, as the stored read gives them. */
export const contractsOf = (world: World): NewContractList => ({
  status: 'ok', coverage: '', coverageShort: '',
  contracts: (world.stored.awards ?? []).map((row, i) => ({
    id: `award-${i}`, agency: row.agency, recipient: world.scan.find((scanned) => scanned.symbol === row.tickers[0])?.companyName ?? '', amountUsd: row.amountUsd,
    awardedOn: row.awardedOn, description: '', sourceUrl: row.url, tickers: row.tickers, amountText: '', readAt: world.lastScan.finishedAt,
  })).filter((row) => row.awardedOn >= new Date(Date.parse(world.now.utc) - WEEK).toISOString().slice(0, 10)).sort((a, b) => b.amountUsd - a.amountUsd),
});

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
    filings: row.trades.map((trade) => ({
      filed: trade.date, url: '', read_at: row.readAt,
      transactions: [{ date: trade.date, side: trade.side, shares: trade.shares, price_usd: trade.priceUsd, value_usd: trade.shares * trade.priceUsd }],
    })),
  };
}

/**
 * Each name's stored contracts, newest first. Insider purchases are left out: a stored one says whether an officer, a
 * director or a large owner bought, which the world does not. Ask still gets them from the name's own filings.
 */
export function reasonsOf(world: World): Record<string, SourcedReason[]> {
  const found: Record<string, SourcedReason[]> = {};
  for (const row of [...(world.stored.awards ?? [])].sort((a, b) => b.awardedOn.localeCompare(a.awardedOn))) {
    for (const symbol of row.tickers) {
      (found[symbol] ??= []).push({ kind: 'gov_award', symbol, agency: row.agency, date: row.awardedOn, amountUsd: row.amountUsd, sourceUrl: row.url, readAt: world.lastScan.finishedAt });
    }
  }
  return found;
}

/** What is new on one name's page. Its results are the annual accounts the world holds, dated by the day they were filed. */
export function newRowsOf(world: World, symbol: string): readonly NewItem[] {
  const figures = accountsOf(world, symbol)?.figures;
  const source = 'https://www.sec.gov/edgar';
  const own: NewItem[] = [
    ...(figures ? [{ id: 'results', kind: 'results' as const, title: 'Annual results', meta: `Results to ${figures.periodEnd} · filed ${figures.filed}`, href: source, day: figures.filed, dated: null }] : []),
    ...(world.stored.insiders?.find((row) => row.symbol === symbol)?.trades ?? []).filter((trade) => trade.side === 'buy').map((trade, i) => ({
      id: `insider-${i}`, kind: 'insider' as const, title: 'An insider bought shares', meta: `Insider · ${trade.date}`, value: usdShort(trade.shares * trade.priceUsd) ?? undefined, href: source, day: trade.date, dated: null,
    })),
  ];
  return [...whatIsNew(reasonsOf(world)[symbol]), ...own].sort((a, b) => b.day.localeCompare(a.day));
}

export const lookupReadsOf = (world: World): LookupReads => ({
  reasons: reasonsOf(world), contracts: contractsOf(world), filings: null, news: newsOf(world),
  accounts: Object.fromEntries((world.stored.accounts ?? []).map((row) => [row.symbol, { readAt: world.lastScan.finishedAt, figures: row.figures }])),
  history: { strong_setup: { state: 'none' }, watchlist_setup: { state: 'none' } },
});

export function quoteOf(world: World, symbol: string): MarketQuote {
  const row = world.scan.find((scanned) => scanned.symbol === symbol.toUpperCase());
  return {
    valid: Boolean(row), symbol: symbol.toUpperCase(), name: row?.companyName ?? null, price: row?.close ?? null, currency: row?.currency ?? null,
    exchange: null, changePercent: null, asOf: row ? world.lastScan.finishedAt : null,
  };
}

/** An account whose other tables were read and hold nothing. */
export function emptyDatabase(): unknown {
  const query: unknown = new Proxy({}, {
    get: (_target, key) => {
      if (key === 'then') return (done: (value: unknown) => unknown, failed: (error: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0 }).then(done, failed);
      if (key === 'maybeSingle' || key === 'single') return async () => ({ data: null, error: null });
      return () => query;
    },
  });
  return { from: () => query, rpc: () => query, auth: { getUser: async () => ({ data: { user: { id: 'made-up-reader' } }, error: null }) } };
}
