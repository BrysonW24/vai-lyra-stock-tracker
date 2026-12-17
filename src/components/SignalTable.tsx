'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowUpRight, Info, ListFilter, Pin, Rows3, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SignalRow } from '@/types/scanner';
import { formatCurrency, formatNumber, formatPercent, formatSignedNumber, formatSignedPercent, toneClass, trendArrow } from '@/lib/format';
import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { StatusBadge } from '@/components/StatusBadge';
import { TickerLogo } from '@/components/TickerLogo';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { isStoredRead } from '@/lib/bar-basis';
import { HourlyBarsMark } from '@/components/HourlyBarsMark';
import { PILOT_OPENING } from '@/lib/pilot';
import { SignalDrawer } from '@/components/SignalDrawer';
import { TrackRecordLink } from '@/components/track-record/TrackRecordLink';
import { HelpDrawer, type HelpTerm } from '@/components/education/HelpDrawer';
import {
  loadLocalHoldings,
  PORTFOLIO_CHANGED_EVENT,
} from '@/lib/local-portfolio';
import {
  loadLocalWatchlist,
  WATCHLIST_CHANGED_EVENT,
} from '@/lib/local-watchlist';
import { stateLabel } from '@/lib/portfolio-actions';
import { actionStateFacts } from '@/lib/action-state-facts';
import { useDirectCalls } from '@/components/DirectCalls';
import { AllColumnsButton, FIT_BOX, LIST_UNTIL, TABLE_FROM, hiddenColumns, showFrom, useAllColumns, useBoxRem, type ShowFrom } from '@/components/tables/fit';
import { isDailyRead } from '@/components/tickers/ScanDeltaPanel';
import { bySizeChoice, TIER_LABEL } from '@/lib/company-size';
import { useCompanyTiers } from '@/lib/use-company-tiers';
import { isPennyPrice } from '@/lib/preferences/penny';
import { RsiFigureSource } from '@/components/RsiFigureSource';
import { loadDeviceProfile } from '@/lib/preferences/device';
import type { CapTier } from '@/lib/preferences/profile';
import { byChangeDesc, byScoreDesc, changeText, isKnown, scoreText } from '@/lib/score-words';

// Per-column plain-English help + the academy module it deep-links to. Native title=
// tooltips read this on hover; the header "?" drawer renders the same set so the two
// can never drift. Definitions stay short - the module is the full explanation.
//
// The three Delta columns compare two reads, and which two depends on where the scores came
// from: the previous trading day and the latest (scores recomputed on daily prices - Solo
// always, an account normally), or the previous hourly scan and the latest (a row that kept
// the worker's stored scan). The words follow the rows on screen, the same rule the ticker
// page's panel uses (isDailyRead).
export type ReadKind = 'daily' | 'scan' | 'mixed';

const SINCE: Record<ReadKind, { since: string; previous: string; over: string }> = {
  daily: { since: 'since the previous trading day', previous: 'the previous trading day', over: 'from one trading day to the next' },
  scan: { since: 'since the last scan', previous: 'the previous scan', over: 'from one scan to the next' },
  mixed: {
    since: 'since the previous read - the previous trading day, or the last hourly scan for a name whose daily read failed',
    previous: 'the previous read',
    over: 'from one read to the next',
  },
};

/** Which two reads the Delta columns compare for the rows shown. Sample rows were not read at all, so they do not vote. */
export function readKindOf(signals: SignalRow[], solo: boolean): ReadKind {
  const read = signals.filter((s) => !s.sample);
  if (read.length === 0) return solo ? 'daily' : 'mixed';
  const daily = read.filter((s) => isDailyRead(s, solo)).length;
  if (daily === read.length) return 'daily';
  return daily === 0 ? 'scan' : 'mixed';
}

export function columnHelp(kind: ReadKind): Array<HelpTerm & { tip: string }> {
  const { since, previous, over } = SINCE[kind];
  return [
    { term: 'Score', tip: '0-100 oversold-recovery score. Higher = a more beaten-down name showing an early turn.', what: '0-100 oversold-recovery score built from RSI, MACD, price location, trend and volume. Higher = a more beaten-down name showing an early turn - a dip catch, not buying strength.', moduleId: 'momentum-recovery' },
    { term: 'Delta', tip: `Change in score ${since}. Positive = the setup is firming up.`, what: `How much the score moved since ${previous}. A rising delta means the composite picture is improving ${over}.`, moduleId: 'momentum-recovery' },
    { term: 'Signal Status', tip: 'Lifecycle tag the engine assigns: strong / watchlist / weakening / overextended.', what: 'The setup tag the deterministic engine assigns - strong, watchlist, weakening, invalidated or overextended - based on where structure and momentum stand right now.', moduleId: 'momentum-recovery' },
    { term: 'Action', tip: 'Suggested review state, e.g. weakening. Research only - never advice.', what: 'The review state the engine flags for a holding, e.g. weakening when a score has fallen. It is a prompt to look, never a buy or sell instruction.', moduleId: 'overextension' },
    { term: 'RSI', tip: 'Relative Strength Index (0-100). Low and turning up can mean recovery; very high can mean overbought.', what: 'How hard the stock has been bought or sold lately, 0-100. Low and turning up can mean it is recovering; very high can mean it has run hot.', moduleId: 'rsi' },
    { term: 'RSI Delta', tip: `Change in RSI ${since}. Up = momentum accelerating.`, what: `The change in RSI ${over}. A rising RSI off a low reading is an early sign momentum is turning back up.`, moduleId: 'rsi' },
    { term: 'MACD Hist', tip: 'MACD histogram: recent momentum vs the longer trend. Negative-but-rising is an early turn.', what: 'The gap between the MACD line and its signal line. Shrinking toward zero or turning up means selling pressure is easing - an early turn signal.', moduleId: 'macd-histogram' },
    { term: 'Hist Delta', tip: `Change in the MACD histogram (the gap between the MACD line and its signal line) ${since}. Up arrow = momentum recovering.`, what: `The slope of the MACD histogram ${over}. A negative-but-rising histogram is a core trigger for a momentum-recovery setup.`, moduleId: 'macd-histogram' },
    { term: 'MACD State', tip: 'Trend regime: bullish/bearish, above/below the signal line.', what: 'Which of four states the MACD is in: bullish and above its signal line, bullish and below it, bearish and above it, or bearish and below it. It sums up the trend direction and where momentum sits against its signal line.', moduleId: 'macd' },
    { term: 'Vol Ratio', tip: 'Volume vs its own average. Above 1x = heavier-than-usual participation confirming the move.', what: 'Recent volume against its own average. Above 1x means heavier-than-usual participation; above ~1.2x suggests real conviction behind the move.', moduleId: 'volume-confirmation' },
    { term: 'vs 20MA', tip: `Price distance from the 20-${kind === 'daily' ? 'day' : 'bar'} moving average. Near it in an uptrend often marks support.`, what: 'How far price sits from its 20-bar simple moving average. Pulling back near it in an uptrend often finds support.', moduleId: 'moving-averages' },
    { term: 'vs 50MA', tip: `Price distance from the 50-${kind === 'daily' ? 'day' : 'bar'} moving average - the medium-term trend filter.`, what: 'How far price sits from its 50-bar simple moving average, a medium-term trend reference.', moduleId: 'moving-averages' },
    { term: 'vs 200MA', tip: `Price distance from the 200-${kind === 'daily' ? 'day' : 'bar'} moving average. Above it = longer-term uptrend.`, what: 'How far price sits from its 200-bar simple moving average. The bars are daily for recomputed rows and hourly for saved scans.', moduleId: 'moving-averages' },
    { term: '60-bar Low', tip: 'How far price has risen above its 60-bar low. Near the low = early in a recovery.', what: 'How far the current price has risen from its recent low, as a percentage. The bars are daily for recomputed rows and hourly for saved scans.', moduleId: 'distance-from-low' },
    { term: 'Lifecycle', tip: 'Where the signal sits in its life: new, confirmed, maturing, fading.', what: 'Where the signal sits across its life - the engine tracks whether a setup is freshly fired, confirmed, maturing or fading.', moduleId: 'momentum-recovery' },
  ];
}

// Each column: its fixed width, and the box width (rem) from which it has room to show (0 = always).
// The columns showing at any box width add up to no more than that width, so the table never runs
// past its box: 40rem always, 58 from 58, 63 from 64, 75 from 76, 81 from 84, 91 from 96, 109 from 110
// and all 136 from 136. "Show all columns" shows every one and scrolls sideways.
const COLUMNS = {
  ticker: ['w-28', 0],
  company: ['w-48', 76],
  price: ['w-24', 0],
  day: ['w-20', 0],
  score: ['w-16', 0],
  delta: ['w-16', 0],
  status: ['w-36', 0],
  explain: ['w-20', 0],
  action: ['w-32', 58],
  rsi: ['w-16', 58],
  rsiDelta: ['w-20', 96],
  hist: ['w-24', 58],
  histDelta: ['w-20', 96],
  macdState: ['w-48', 136],
  vol: ['w-24', 84],
  ma20: ['w-24', 110],
  ma50: ['w-24', 110],
  ma200: ['w-24', 110],
  low: ['w-20', 64],
  lifecycle: ['w-28', 136],
  lastAlert: ['w-32', 136],
} as const satisfies Record<string, readonly [string, ShowFrom]>;
type ColumnName = keyof typeof COLUMNS;

/**
 * The first view of the radar (row 417): ticker, price, the day's move, score and status, with the
 * Explain button. Every other column waits behind "More columns", so a new reader meets five plain
 * figures, not a twenty-column grid. The company name still shows where the box has room for it.
 */
export const FIRST_VIEW_COLUMNS: readonly ColumnName[] = ['ticker', 'company', 'price', 'day', 'score', 'status', 'explain'];

type FilterMode =
  | 'all'
  | 'strong'
  | 'forming'
  | 'your_list'
  | 'portfolio'
  | 'weakening'
  | 'rsi_lt_50'
  | 'macd_rising'
  | 'near_low'
  | 'above_200'
  | 'delta_gt_8';

type SortMode = 'score' | 'delta' | 'ticker' | 'rsi' | 'low' | 'volume' | 'mine' | 'size';

interface SignalTableProps {
  signals: SignalRow[];
  compact?: boolean;
  portfolioSymbols?: string[];
  watchlistSymbols?: string[];
  title?: string;
  /** In Solo, layer device-local ownership markers over the shared market scan. */
  soloPersonalize?: boolean;
  /** Off where the page already says Lyra is in pilot beside its counts (the home tiles). */
  pilotLine?: boolean;
  /** Open on the short first view, the full grid behind More columns (the radar page, row 417). */
  firstView?: boolean;
}

const filterLabels: Array<{ value: FilterMode; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'strong', label: 'Strong' },
  { value: 'forming', label: 'Forming' },
  { value: 'your_list', label: 'Your list' },
  { value: 'portfolio', label: 'Portfolio' },
  { value: 'weakening', label: 'Weakening' },
  { value: 'rsi_lt_50', label: 'RSI < 50' },
  { value: 'macd_rising', label: 'Hist Rising' },
  { value: 'near_low', label: 'Near 60D Low' },
  { value: 'above_200', label: 'Above 200MA' },
  { value: 'delta_gt_8', label: 'Delta > 8' },
];

/** What each filter keeps, in one plain line. The rules are the ones in the filter below. */
const FILTER_GLOSS: Record<FilterMode, string> = {
  all: 'Every name Lyra scans.',
  strong: 'Names the engine tags Strong Setup.',
  forming: 'Names the engine tags Watchlist Setup. These are not names you saved.',
  your_list: 'Only the names you saved to your watchlist, whatever their setup status.',
  portfolio: 'Names you hold.',
  weakening: 'Names tagged Weakening, Invalidated or Overextended.',
  rsi_lt_50: 'Names with an RSI under 50. RSI runs from 0 to 100.',
  macd_rising: 'Names whose MACD histogram rose since the last scan.',
  near_low: 'Names priced within 10% of their 60-period low.',
  above_200: 'Names priced at or above their 200-day average.',
  delta_gt_8: 'Names whose score rose by more than 8 points since the last scan.',
};

// One shared empty list: a fresh [] default on every render re-ran the ownership effect, which set
// state, which rendered again, without end, the first time anything on the table changed.
const NO_SYMBOLS: string[] = [];

export function SignalTable({
  signals,
  compact = false,
  portfolioSymbols = NO_SYMBOLS,
  watchlistSymbols = NO_SYMBOLS,
  title = 'Signal Radar',
  soloPersonalize = false,
  pilotLine = true,
  firstView: startShort = false,
}: SignalTableProps) {
  const direct = useDirectCalls();
  // Solo sends no alerts, and the seeded sample alerts are not ones Lyra sent: no column there.
  const showLastAlert = isSupabaseConfigured();
  const searchParams = useSearchParams();
  // Solo has no scanner, so its rows are daily reads whether or not the page passed the Solo flag.
  const help = useMemo(() => columnHelp(readKindOf(signals, soloPersonalize || !isSupabaseConfigured())), [signals, soloPersonalize]);
  const tip = (term: string): string => help.find((c) => c.term === term)?.tip ?? '';
  const [search, setSearch] = useState(searchParams.get('search') ?? '');
  const [filter, setFilter] = useState<FilterMode>(compact ? 'all' : 'all');
  const [sort, setSort] = useState<SortMode>('score');
  // The sizes this reader ticked at setup (kept on the device), and each name's band from the reference list.
  const [chosenSizes, setChosenSizes] = useState<CapTier[]>([]);
  const { tiers, usdPer } = useCompanyTiers(signals.map((signal) => signal.symbol));
  useEffect(() => {
    const chosen = loadDeviceProfile().capTiers;
    setChosenSizes(chosen);
    // Someone who ticked penny stocks sees the shares under US$5 first on the full radar.
    if (!compact && chosen.includes('penny')) setSort('mine');
  }, [compact]);
  const tiersKnown = tiers.size > 0;
  const [dense, setDense] = useState(true);
  const [allColumns, setAllColumns] = useAllColumns('radar');
  // The full grid is one choice away and remembered on this device; the radar page opens on the first view.
  const [moreColumns, setMoreColumns] = useAllColumns('radarMore');
  const firstView = startShort && !compact && !moreColumns;
  const [tableBox, tableBoxRem] = useBoxRem<HTMLDivElement>();
  // Solo has no Last Alert column, so it is not counted among the ones left out.
  const columnFroms = (Object.keys(COLUMNS) as ColumnName[]).filter((name) => showLastAlert || name !== 'lastAlert').map((name) => COLUMNS[name][1]);
  /** Header cell: width plus when it shows. Body cell: when it shows. */
  const shown = (name: ColumnName) => (firstView && !FIRST_VIEW_COLUMNS.includes(name) ? 'hidden' : showFrom(COLUMNS[name][1], allColumns && !firstView));
  const head = (name: ColumnName) => `${COLUMNS[name][0]} ${shown(name)}`;
  const cell = (name: ColumnName) => shown(name);
  const [selected, setSelected] = useState<SignalRow | null>(null);
  // Mobile card list is capped so 80 signals never become one endless thumb-scroll;
  // "Show more" extends in pages. Desktop table is unaffected.
  const [mobileVisible, setMobileVisible] = useState(12);
  const [activePortfolioSymbols, setActivePortfolioSymbols] =
    useState(portfolioSymbols);
  const [activeWatchlistSymbols, setActiveWatchlistSymbols] =
    useState(watchlistSymbols);

  useEffect(() => {
    if (!soloPersonalize) {
      setActivePortfolioSymbols(portfolioSymbols);
      setActiveWatchlistSymbols(watchlistSymbols);
      return;
    }
    const refreshPortfolio = () =>
      setActivePortfolioSymbols(loadLocalHoldings().map((item) => item.symbol));
    const refreshWatchlist = () =>
      setActiveWatchlistSymbols(loadLocalWatchlist().map((item) => item.symbol));
    refreshPortfolio();
    refreshWatchlist();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, refreshPortfolio);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, refreshWatchlist);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, refreshPortfolio);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, refreshWatchlist);
    };
  }, [portfolioSymbols, soloPersonalize, watchlistSymbols]);

  // The drawer is URL-routed (?signal=SYM) so an open explainer survives refresh and
  // can be shared/deep-linked ("look at NVDA's setup"). history.replaceState keeps it
  // out of the router (no re-render, no history spam); the mount effect below restores it.
  const restoredFromUrl = useRef(false);
  const writeSignalParam = (symbol: string | null) => {
    const url = new URL(window.location.href);
    if (symbol) url.searchParams.set('signal', symbol);
    else url.searchParams.delete('signal');
    window.history.replaceState(null, '', url);
  };
  const openSignal = useCallback((signal: SignalRow) => {
    setSelected(signal);
    writeSignalParam(signal.symbol);
  }, []);
  const closeSignal = useCallback(() => {
    setSelected(null);
    writeSignalParam(null);
  }, []);

  useEffect(() => {
    if (restoredFromUrl.current) return;
    restoredFromUrl.current = true;
    const fromUrl = searchParams.get('signal');
    if (!fromUrl) return;
    const match = signals.find((s) => s.symbol.toUpperCase() === fromUrl.toUpperCase());
    if (match) setSelected(match);
  }, [searchParams, signals]);

  const portfolioSet = useMemo(
    () => new Set(activePortfolioSymbols),
    [activePortfolioSymbols],
  );
  const watchlistSet = useMemo(
    () => new Set(activeWatchlistSymbols),
    [activeWatchlistSymbols],
  );

  const rows = useMemo(() => {
    const searchValue = search.trim().toLowerCase();

    const sorted = signals
      .filter((signal) => {
        const matchesSearch =
          !searchValue ||
          signal.symbol.toLowerCase().includes(searchValue) ||
          signal.companyName.toLowerCase().includes(searchValue);

        if (!matchesSearch) {
          return false;
        }

        if (filter === 'strong') return signal.status === 'strong_setup';
        if (filter === 'forming') return signal.status === 'watchlist_setup';
        if (filter === 'your_list') return watchlistSet.has(signal.symbol);
        if (filter === 'portfolio') return portfolioSet.has(signal.symbol);
        if (filter === 'weakening') return signal.status === 'weakening' || signal.status === 'invalidated' || signal.status === 'overextended';
        if (filter === 'rsi_lt_50') return signal.rsi < 50;
        if (filter === 'macd_rising') return signal.histDelta > 0;
        if (filter === 'near_low') return signal.distanceFromLow <= 10;
        if (filter === 'above_200') return signal.priceVsSma200 >= 0;
        if (filter === 'delta_gt_8') return isKnown(signal.scoreDelta) && signal.scoreDelta > 8;

        return true;
      })
      .sort((a, b) => {
        // Biggest rise first; a first scan has no change, so it goes last.
        if (sort === 'delta') return byChangeDesc(a, b);
        if (sort === 'ticker') return a.symbol.localeCompare(b.symbol);
        if (sort === 'rsi') return a.rsi - b.rsi;
        if (sort === 'low') return a.distanceFromLow - b.distanceFromLow;
        if (sort === 'volume') return b.volumeRatio - a.volumeRatio;
        if (sort === 'size') return (tiers.get(b.symbol)?.marketCapUsdM ?? -1) - (tiers.get(a.symbol)?.marketCapUsdM ?? -1) || byScoreDesc(a, b);
        return byScoreDesc(a, b);
      });
    return sort === 'mine' ? bySizeChoice(sorted, (row) => row.symbol, tiers, chosenSizes, (row) => isPennyPrice(row.symbol, row.close, usdPer)) : sorted;
  }, [chosenSizes, filter, portfolioSet, search, signals, sort, tiers, usdPer, watchlistSet]);

  const rowPadding = dense ? 'px-3 py-2' : 'px-3 py-3';

  return (
    <section className="terminal-panel overflow-hidden rounded-panel tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-3 py-3">
        <div>
          <div className="flex items-center gap-1.5">
            <p className="text-[11px] max-md:text-xs font-semibold uppercase tracking-[0.16em] text-ink-3">{title}</p>
            <HelpDrawer
              title="What do these columns mean?"
              subtitle="Every column on the radar, in plain English"
              ariaLabel="What do these columns mean?"
              intro="The radar lists the deterministic signal fields the engine scores. Tap any term for the definition and a link into the academy."
              terms={help}
            />
          </div>
          <p className="mt-1 font-mono text-xs text-ink-2">{pilotLine ? `${PILOT_OPENING} ` : ''}Showing {rows.length} of {signals.length} names</p>
          <TrackRecordLink />
        </div>
        {!compact && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex h-[44px] items-center gap-2 rounded-cell border border-line-strong bg-panel px-2 text-[11px] max-md:text-xs text-ink-3 sm:h-8">
              <Search size={14} />
              <input
                className="w-32 bg-transparent font-mono text-base text-ink-title outline-none placeholder:text-ink-dim sm:text-xs"
                aria-label="Search by ticker or company"
                placeholder="Ticker"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <label className="flex h-[44px] items-center gap-2 rounded-cell border border-line-strong bg-panel px-2 text-[11px] max-md:text-xs text-ink-3 sm:h-8">
              <ListFilter size={14} />
              <select aria-label="Sort signals by" className="bg-transparent font-mono text-base text-ink-title outline-none sm:text-xs" value={sort} onChange={(event) => setSort(event.target.value as SortMode)}>
                <option value="score">Score</option>
                <option value="delta">Score Delta</option>
                <option value="ticker">Ticker</option>
                <option value="rsi">RSI Low</option>
                <option value="low">Near Low</option>
                <option value="volume">Volume</option>
                {tiersKnown && <option value="size">Company size, largest first</option>}
                {(tiersKnown || chosenSizes.includes('penny')) && chosenSizes.length > 0 && <option value="mine">My company sizes first</option>}
              </select>
            </label>
            {startShort && <button
              type="button"
              aria-pressed={moreColumns}
              onClick={() => setMoreColumns(!moreColumns)}
              className={`hidden h-8 shrink-0 items-center gap-2 rounded-cell border px-2 text-[11px] transition md:flex ${moreColumns ? 'border-accent bg-accent-tint/80 text-accent' : 'border-line-strong bg-panel text-ink-2 hover:text-ink'}`}
            >
              {moreColumns ? 'Fewer columns' : 'More columns'}
            </button>}
            {!firstView && <AllColumnsButton all={allColumns} onChange={setAllColumns} hidden={hiddenColumns(columnFroms, tableBoxRem)} />}
            <button
              type="button"
              className="hidden h-8 items-center gap-2 rounded-cell border border-line-strong bg-panel px-2 text-[11px] max-md:text-xs text-ink-2 transition hover:text-ink md:flex"
              onClick={() => setDense((value) => !value)}
            >
              <Rows3 size={14} />
              {dense ? 'Compact' : 'Comfort'}
            </button>
          </div>
        )}
      </div>

      {!compact && (
        <div role="group" aria-label="Filter the radar" className="hidden gap-1 overflow-x-auto border-b border-line px-3 py-2 md:flex">
          {filterLabels.map((item) => (
            <button
              type="button"
              aria-pressed={filter === item.value}
              title={FILTER_GLOSS[item.value]}
              className={[
                'shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] max-md:text-xs transition max-md:min-h-11 max-md:min-w-11 max-md:px-3 max-md:text-xs md:max-xl:min-h-11 md:max-xl:min-w-11 md:max-xl:px-3',
                filter === item.value
                  ? 'border-accent bg-accent-tint/80 text-accent'
                  : 'border-line-strong bg-panel text-ink-3 hover:text-ink-title',
              ].join(' ')}
              onClick={() => setFilter(item.value)}
              key={item.value}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      {!compact && (
        <details className="border-b border-line md:hidden" data-mobile-filters>
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 font-mono text-xs text-ink-title">
            <ListFilter size={16} aria-hidden="true" /> Filter: {filterLabels.find((item) => item.value === filter)?.label}
          </summary>
          <div role="group" aria-label="Filter the radar on a phone" className="grid grid-cols-2 gap-2 px-3 pb-3">
            {filterLabels.map((item) => (
              <button
                type="button"
                aria-pressed={filter === item.value}
                className={`min-h-11 rounded border px-3 py-2 text-left font-mono text-xs ${filter === item.value ? 'border-accent bg-accent-tint/80 text-accent' : 'border-line-strong bg-panel text-ink-3'}`}
                onClick={() => setFilter(item.value)}
                key={item.value}
              >
                {item.label}
              </button>
            ))}
          </div>
        </details>
      )}
      {!compact && (
        <p data-testid="radar-not-advice" className="border-b border-line px-3 py-2 text-xs text-ink-3">
          Action words follow scanner states. Your direct-wording choice changes the words, not the scan. Use each reading with your own rules; this is research, not personal advice.
        </p>
      )}
      {!compact && (
        <p data-filter-gloss className="border-b border-line px-3 py-2 text-xs text-ink-2 md:hidden">
          <span className="font-semibold text-ink">{filterLabels.find((item) => item.value === filter)?.label}:</span> {FILTER_GLOSS[filter]}
        </p>
      )}

      {firstView && (
        <p data-first-view className={`hidden border-b border-line px-3 py-2 text-xs text-ink-2 md:block`}>
          <span className="font-semibold text-ink">Score</span> runs from 0 to 100: higher means a beaten-down name showing an early turn.{' '}
          <span className="font-semibold text-ink">Status</span> is the engine&apos;s tag for the setup. Explain gives the reasons and figure sources;
          More columns shows RSI, MACD, averages and the rest.
        </p>
      )}

      <div ref={tableBox} className={FIT_BOX}>
      <div data-view="table" className={`${TABLE_FROM} overflow-x-auto`}>
        <table className={`w-full table-fixed text-left text-xs ${allColumns && !firstView ? (showLastAlert ? 'min-w-[136rem]' : 'min-w-[128rem]') : ''}`}>
          <thead className="sticky top-0 z-10 bg-chrome font-mono uppercase text-ink-3">
            <tr>
              <th className={`${rowPadding} ${head('ticker')} sticky left-0 z-20 bg-chrome font-semibold`}>
                <span className="inline-flex items-center gap-1"><Pin size={12} /> Ticker</span>
              </th>
              <th className={`${rowPadding} ${head('company')} font-semibold`}>Company</th>
              <th className={`${rowPadding} ${head('price')} font-semibold`}>Price</th>
              <th className={`${rowPadding} ${head('day')} font-semibold`}>1D %</th>
              <th className={`${rowPadding} ${head('score')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('Score')}>Score</th>
              <th className={`${rowPadding} ${head('delta')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('Delta')}>Delta</th>
              <th className={`${rowPadding} ${head('status')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('Signal Status')}>Signal Status</th>
              {/* Explain is the one column in plain words, so it sits beside the status, never off the edge. */}
              <th className={`${rowPadding} ${head('explain')} font-semibold`}>Explain</th>
              <th className={`${rowPadding} ${head('action')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('Action')}>Action</th>
              <th className={`${rowPadding} ${head('rsi')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('RSI')}>RSI</th>
              <th className={`${rowPadding} ${head('rsiDelta')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('RSI Delta')}>RSI Delta</th>
              <th className={`${rowPadding} ${head('hist')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('MACD Hist')}>MACD Hist</th>
              <th className={`${rowPadding} ${head('histDelta')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('Hist Delta')}>Hist Delta</th>
              <th className={`${rowPadding} ${head('macdState')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('MACD State')}>MACD State</th>
              <th className={`${rowPadding} ${head('vol')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('Vol Ratio')}>Vol Ratio</th>
              <th className={`${rowPadding} ${head('ma20')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('vs 20MA')}>vs 20MA</th>
              <th className={`${rowPadding} ${head('ma50')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('vs 50MA')}>vs 50MA</th>
              <th className={`${rowPadding} ${head('ma200')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('vs 200MA')}>vs 200MA</th>
              <th className={`${rowPadding} ${head('low')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('60-bar Low')}>60-bar Low</th>
              <th className={`${rowPadding} ${head('lifecycle')} cursor-help font-semibold underline decoration-dotted decoration-line-hair underline-offset-2`} title={tip('Lifecycle')}>Lifecycle</th>
              {showLastAlert && <th className={`${rowPadding} ${head('lastAlert')} font-semibold`} title="The last alert Lyra sent you for this name">Last Alert</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 && (
              <tr>
                <td colSpan={21} className="px-3 py-8 text-center font-mono text-xs text-ink-3">
                  No signals match{search ? ` "${search}"` : ''} with the current filter.{' '}
                  <button
                    type="button"
                    className="text-accent underline decoration-dotted underline-offset-2 hover:text-ink"
                    onClick={() => {
                      setSearch('');
                      setFilter('all');
                    }}
                  >
                    Clear filters
                  </button>
                </td>
              </tr>
            )}
            {rows.map((signal) => (
              <tr className="font-mono text-ink-title transition hover:bg-line/30" key={signal.symbol}>
                <td className={`${rowPadding} sticky left-0 z-10 bg-panel-deep font-semibold text-ink`}>
                  <Link prefetch={false} href={`/tickers/${signal.symbol}`} className="group inline-flex items-center gap-1.5 max-lg:min-h-11">
                    <TickerLogo symbol={signal.symbol} companyName={signal.companyName} size={16} />
                    {signal.symbol}
                    <ArrowUpRight className="opacity-0 transition group-hover:opacity-100" size={12} />
                  </Link>
                </td>
                <td className={`${rowPadding} ${cell('company')} truncate text-ink-2`}>
                  {signal.companyName}
                  {tiers.get(signal.symbol) && <span className="ml-1.5 text-[9px] text-ink-dim">{TIER_LABEL[tiers.get(signal.symbol)!.tier]}</span>}
                  {chosenSizes.includes('penny') && isPennyPrice(signal.symbol, signal.close, usdPer) && <span className="ml-1.5 text-[9px] font-medium text-ink-2">Under US$5</span>}
                </td>
                <td className={rowPadding}>{formatCurrency(signal.close)}<PriceAsOf stamp={signal.lastUpdated} symbol={signal.symbol} priceDay={signal.priceDay} priceFinal={signal.priceFinal} className="block" /></td>
                <td className={`${rowPadding} ${toneClass(signal.priceChange1d)}`}>{formatSignedPercent(signal.priceChange1d)}</td>
                <td className={`${rowPadding} text-lg font-semibold text-ink`}>{scoreText(signal.score)}</td>
                <td className={`${rowPadding} ${cell('delta')} ${toneClass(signal.scoreDelta)}`}>{changeText(signal.scoreDelta, signal.score)}</td>
                <td className={rowPadding}><StatusBadge status={signal.status} signal={signal} /></td>
                <td className={rowPadding}>
                  <button
                    type="button"
                    onClick={() => openSignal(signal)}
                    aria-label={`Explain ${signal.symbol} signal`}
                    title="Explain this signal and its figure sources"
                    className="grid h-11 w-11 place-items-center rounded-cell border border-line-strong bg-panel text-ink-3 transition hover:border-line-hair hover:text-ink"
                  >
                    <Info size={13} />
                  </button>
                </td>
                <td className={`${rowPadding} ${cell('action')} text-accent`}>
                  <span>{stateLabel(signal.actionState, direct)}</span>
                  <span className="mt-1 block whitespace-normal text-[10px] leading-snug text-ink-3">
                    Scanner: {actionStateFacts(signal).status} · {actionStateFacts(signal).score} · {actionStateFacts(signal).change}
                  </span>
                </td>
                <td className={`${dense ? 'py-2' : 'py-3'} px-1 ${cell('rsi')}`}>
                  <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                    {formatNumber(signal.rsi)}
                    <RsiFigureSource signal={signal} solo={soloPersonalize || !isSupabaseConfigured()} />
                  </span>
                </td>
                <td className={`${rowPadding} ${cell('rsiDelta')} ${toneClass(signal.rsiDelta)}`}>{trendArrow(signal.rsiDelta)} {formatSignedNumber(signal.rsiDelta)}</td>
                <td className={`${rowPadding} ${cell('hist')}`}>{formatNumber(signal.macdHistogram, 2)}</td>
                <td className={`${rowPadding} ${cell('histDelta')} ${toneClass(signal.histDelta)}`}>{trendArrow(signal.histDelta)} {formatSignedNumber(signal.histDelta, 2)}</td>
                <td className={`${rowPadding} ${cell('macdState')}`}>{signal.macdState}</td>
                <td className={`${rowPadding} ${cell('vol')}`}>{formatNumber(signal.volumeRatio, 2)}x</td>
                <td className={`${rowPadding} ${cell('ma20')} ${toneClass(signal.priceVsSma20)}`}>{formatSignedPercent(signal.priceVsSma20)}</td>
                <td className={`${rowPadding} ${cell('ma50')} ${toneClass(signal.priceVsSma50)}`}>{formatSignedPercent(signal.priceVsSma50)}</td>
                <td className={`${rowPadding} ${cell('ma200')} ${toneClass(signal.priceVsSma200)}`}>{formatSignedPercent(signal.priceVsSma200)}</td>
                <td className={`${rowPadding} ${cell('low')}`}>{formatPercent(signal.distanceFromLow)}</td>
                <td className={`${rowPadding} ${cell('lifecycle')} text-ink-2`}>{signal.lifecycleState.replaceAll('_', ' ')}</td>
                {showLastAlert && <td className={`${rowPadding} ${cell('lastAlert')} text-ink-3`}>{signal.lastAlert ?? 'none'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div data-view="list" className={`divide-y divide-line ${LIST_UNTIL}`}>
        {rows.length === 0 && (
          <p className="px-3 py-6 text-center font-mono text-xs text-ink-3">
            No signals match{search ? ` "${search}"` : ''} with the current filter.
          </p>
        )}
        {rows.length > 0 && (
          <p className="px-3 py-2 text-xs text-ink-3">Score out of 100, with its change in points since the last scan. Tap a name for the rest.</p>
        )}
        {/* A phone row carries the status, the price, the score and its change. The rest is one tap away. */}
        {rows.slice(0, mobileVisible).map((signal) => (
          <button
            type="button"
            onClick={() => openSignal(signal)}
            className="flex min-h-11 w-full items-center gap-3 px-3 py-2.5 text-left transition hover:bg-line/30"
            key={signal.symbol}
          >
            <span className="shrink-0">
              <TickerLogo symbol={signal.symbol} companyName={signal.companyName} size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-mono text-base font-semibold text-ink">{signal.symbol}</span>
                <StatusBadge status={signal.status} signal={signal} />
                {isStoredRead(signal, soloPersonalize || !isSupabaseConfigured()) && <HourlyBarsMark />}
                {chosenSizes.includes('penny') && isPennyPrice(signal.symbol, signal.close, usdPer) && <span className="text-xs font-medium text-ink-2">Under US$5</span>}
              </span>
              {/* The price sits beside the name and is never cut; only the name gives way. */}
              <span className="flex min-w-0 items-baseline gap-2 text-xs">
                <span className="min-w-0 truncate text-ink-3">{signal.companyName}</span>
                <span data-price className="shrink-0 font-mono tabular-nums text-ink-2">
                  <span className="sr-only">Price </span>
                  {formatCurrency(signal.close)}
                  <PriceAsOf stamp={signal.lastUpdated} symbol={signal.symbol} priceDay={signal.priceDay} priceFinal={signal.priceFinal} className="block text-right" />
                </span>
              </span>
            </span>
            <span className="shrink-0 text-right font-mono tabular-nums">
              <span className="block text-base font-semibold text-ink">
                <span className="sr-only">Score </span>
                {scoreText(signal.score)}
              </span>
              <span className={`block text-xs ${toneClass(signal.scoreDelta)}`}>
                <span className="sr-only">Change </span>
                {isKnown(signal.score) && isKnown(signal.scoreDelta) && Math.round(signal.scoreDelta) !== 0 ? `${changeText(signal.scoreDelta, signal.score)} pts` : changeText(signal.scoreDelta, signal.score)}
              </span>
            </span>
          </button>
        ))}
        {rows.length > mobileVisible && (
          <button
            type="button"
            onClick={() => setMobileVisible((n) => n + 20)}
            className="block min-h-[44px] w-full px-3 py-3 text-center font-mono text-xs font-semibold uppercase tracking-[0.12em] text-pending transition hover:bg-line/30"
          >
            Show {Math.min(20, rows.length - mobileVisible)} more of {rows.length}
          </button>
        )}
      </div>
      </div>

      <SignalDrawer signal={selected} onClose={closeSignal} solo={soloPersonalize || !isSupabaseConfigured()} />
    </section>
  );
}
