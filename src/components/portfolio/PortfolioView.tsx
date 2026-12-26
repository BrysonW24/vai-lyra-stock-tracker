'use client';

import { HandsOver } from '@/components/HandsOver';
import { endedListing, holdingAdvice } from '@/lib/ended-listings';
import { dayMove } from '@/lib/day-move';
import { DAY_NOT_KNOWN, dayOfMove, moveDayWords, moveSession, moveWithDay } from '@/lib/home-words';
import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { dayLabel, localDayIso } from '@/lib/local-day';
import { deviceTimezone } from '@/lib/timezone';
import { costBasisText } from '@/lib/cost-basis';
import { CompanyHealthCard } from '@/components/portfolio/CompanyHealthCard';
import { DividendsComingCard } from '@/components/portfolio/DividendsComingCard';
import { DividendsPanel } from '@/components/portfolio/DividendsPanel';
import { bookOf, convert, currencyOf, bookTotals, costOf, isPriced, totalsByCurrency, unpricedNote, rowWeightText, weightText, NO_COST, hasCost, gainTone, splitCaveat, noGainWords, gainNotes, type CurrencyTotal, ADD_PURCHASE_DATE_HREF, splitUnclearFix, splitUnresolved, uniqueNames } from '@/lib/portfolio-totals';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowUpRight, Coins, Layers, ListChecks, PieChart, Trash2 } from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { AddHoldingForm } from '@/components/portfolio/AddHoldingForm';
import { ImportHoldings } from '@/components/portfolio/ImportHoldings';
import { HoldingPlans } from '@/components/portfolio/HoldingPlans';
import { planRowWords, planStatus, planTag, type PlanRead } from '@/lib/holding-plans';
import { holdInView } from '@/components/hold-in-view';
import { HoldingPage, OpenHoldingButton, useOpenedHolding, usePhone, type HoldingFigure } from '@/components/portfolio/HoldingPage';
import { companyLine, groupsBySymbol } from '@/lib/group-names';
import { howItWorks } from '@/lib/how-it-works-links';
import { heldPriceWords, heldSession, heldSessions, scoreDayWords } from '@/lib/mark-price';
import { barPriceAsOf, closeDayOf, lastCloseWords, priceSources, priceStampOf, sharedCloseDay } from '@/lib/price-as-of';
import { PortfolioFrame } from '@/components/portfolio/PortfolioFrame';
import { AgainstIndexCard } from '@/components/portfolio/AgainstIndexCard';
import { TogetherCards } from '@/components/portfolio/TogetherCards';
import { FallCards, NameFallPage, fallKey, fallSymbol, type NameNow } from '@/components/portfolio/FallCards';
import { BookFigures } from '@/components/portfolio/BookFigures';
import { HoldingTilesCard } from '@/components/portfolio/HoldingTilesCard';
import { firstSpan } from '@/lib/portfolio-first-card';
import type { LineSpan } from '@/lib/portfolio-lines';
import { HoldingsMapCard, HoldingsMapPending } from '@/components/portfolio/HoldingsMapCard';
import { holdingsMap } from '@/lib/portfolio-map';
import { SoldEverything } from '@/components/portfolio/SoldEverything';
import { SoldSharesRow } from '@/components/portfolio/SoldSharesRow';
import { NeedsALookCard } from '@/components/portfolio/NeedsALookCard';
import type { AccountLimits } from '@/lib/next-reader';
import type { LookInput } from '@/lib/portfolio-look';
import { askYourDay } from '@/components/chat/card-questions';
import { DayStepsCard } from '@/components/portfolio/DayStepsCard';
import { dayParts } from '@/lib/portfolio-figures';
import { TradeCheckRow } from '@/components/portfolio/TradeCheckRow';
import { TickerLogo } from '@/components/TickerLogo';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { formatSharePrice, formatNumber, formatPercent, formatSignedPercent, formatShares, formatWholeMoney, toneClass, scanTimeframe } from '@/lib/format';
import { RISK_READ } from '@/lib/portfolio-actions';
import { CGT_SOURCE, cgtBadgeClass, cgtRuleLines, cgtStatusFor } from '@/lib/cgt';
import { loadLocalHoldings, removeLocalHolding, PORTFOLIO_CHANGED_EVENT, type LocalHolding } from '@/lib/local-portfolio';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { readPricesAgain, useSoloQuotes } from '@/lib/use-solo-quotes';
import { useDeviceCurrency } from '@/lib/use-device-currency';
import { useOneNameLimit } from '@/lib/use-one-name-limit';
import { useSoloPricesReading } from '@/lib/solo-prices-reading';
import { Action, EmptyState, HeadlineFigure, KeyValueLine, ListCard, Notice, PlainRow, RowActions, SourceLine, Tag, TextAction, TickerRow, kitLabelClass, type Fact, type FigureLine } from '@/components/ScreenKit';
import { SAMPLE_CURRENCY } from '@/lib/sample-book';
import { SAMPLE_LABELS } from '@/lib/portfolio-first-card';
import type { TourShown } from '@/lib/looking-around';
import { comeAlong, TourBookSwitch, useTourBook } from '@/components/portfolio/TourBookSwitch';
import { Sentences } from '@/components/Sentences';
import { useBookAlerts } from '@/components/watchlist/BookAlerts';
import { movesFrom } from '@/lib/alert-chart';
import { tradeCurrency } from '@/lib/symbols';
import { NewOrLasting } from '@/components/NewOrLasting';
import { OpeningRow, PageHeader, Sheet } from '@/components/ScreenKitForms';
import { SKELETON } from '@/components/phone/Figure';
import { useSplitHistory } from '@/lib/use-split-history';
import { HourlyBarsMark } from '@/components/HourlyBarsMark';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { AllColumnsButton, FIT_BOX, LIST_UNTIL, TABLE_FROM, hiddenColumns, showFrom, useAllColumns, useBoxRem, FIXED_KEY_HEAD, FIXED_KEY_CELL, FIXED_ACTION_HEAD, FIXED_ACTION_CELL, type ShowFrom } from '@/components/tables/fit';
import { TableHeading, sortedTableRows, useTableSort } from '@/components/tables/heading';
import { HoldingTrades } from '@/components/portfolio/HoldingTrades';
import { LogTradeForm } from '@/components/trades/LogTradeForm';
import { useTradeLogs } from '@/components/trades/useTradeLogs';
import { noScoreFrom } from '@/lib/no-score';
import { noTickerPageWords, tickerPageState } from '@/lib/scan-coverage';
import { changeText, isKnown, NO_SCORE_YET } from '@/lib/score-words';
import { currencyLabel } from '@/lib/money-named';
import { TAP_INLINE } from '@/lib/tap';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

// Each holdings column: its fixed width, and the box width (rem) from which it has room to show
// (0 = always). What a holder looks for first stays longest: the name, the plan, what it is worth
// and the gain or loss always show; then what they paid, how long they have held it, the signal and
// the action. Risk goes before those, and RSI and MACD go first of all. The columns showing at any
// box width add up to no more than that width (the table shows from a 40rem box): 39.5rem always, 46 from 46, 53 from 54, 64 from 64,
// 72 from 72, 77 from 77, 88.5 from 90, 95.5 from 96 and all 107.5 from 110.
const COLUMNS = {
  ticker: ['w-28', 0],
  plan: ['w-48', 0],
  weight: ['w-20', 77],
  qty: ['w-20', 90],
  avg: ['w-[6.5rem]', 46],
  current: ['w-[6.5rem]', 90],
  value: ['w-28', 0],
  pnl: ['w-40', 0],
  held: ['w-28', 54],
  signal: ['w-44', 64],
  rsi: ['w-16', 110],
  macd: ['w-32', 110],
  risk: ['w-28', 96],
  action: ['w-32', 72],
  remove: ['w-14', 0],
} as const satisfies Record<string, readonly [string, ShowFrom]>;
const COLUMN_FROMS = Object.values(COLUMNS).map(([, from]) => from);
type ColumnName = keyof typeof COLUMNS;
type PortfolioSortKey = 'ticker' | 'qty' | 'pnl' | 'held' | 'signal';

/**
 * The portfolio's first view (row 418): each holding by name, your plan, what it is worth, the gain
 * or loss, its share of the book, what was paid and how long it has been held. Quantity, current price, the
 * signal, RSI, MACD, risk and action wait behind More columns.
 */
export const FIRST_VIEW_HOLDING_COLUMNS: readonly ColumnName[] = ['ticker', 'plan', 'weight', 'avg', 'value', 'pnl', 'held', 'remove'];

/**
 * The 12-month date in words a reader sees without hovering (row 419): 12 months held, or how many days
 * until it. It states no tax rule: the rule, with the tax office page it was read from, is on the trade
 * check and the trade plan, and in this badge's hover title (src/lib/cgt.ts). A rule on a screen carries
 * its source or is left off it. Date maths from the reader's own purchase date, not tax advice.
 */
export function cgtWords(cgt: { state: 'eligible' | 'approaching' | 'building'; daysToAnniversary: number }): string | null {
  if (cgt.state === 'eligible') return 'Held over 12 months.';
  if (cgt.state === 'approaching') return `Held 12 months in ${cgt.daysToAnniversary} day${cgt.daysToAnniversary === 1 ? '' : 's'}.`;
  return null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Format an ISO YYYY-MM-DD purchase date as a short "5 Jun" label. */
function formatShortDate(iso: string): string {
  const [, m, d] = iso.split('-');
  if (!m || !d) return iso;
  return `${Number(d)} ${MONTHS[Number(m) - 1] ?? m}`;
}

/** Fractional shares are valid; never round a real position down to the visually-false "0". */
const formatQuantity = formatShares;

/**
 * Client portfolio view. In demo mode it overlays the user's locally-saved holdings
 * (from onboarding / Add-holding) on top of the static demo book so what they entered
 * actually shows up. In Supabase mode it just renders the server-provided holdings.
 */
/** How long a removal can be undone. */
export const UNDO_MS = 8000;
const keyOf = (holding: PortfolioHolding) => holding.id ?? holding.symbol;
const sameHolding = (a: PortfolioHolding, b: PortfolioHolding) => (a.id && b.id ? a.id === b.id : a.symbol === b.symbol);

/**
 * `simple` (Simple view) keeps the one list at every width, the way Watchlist does; Full view swaps it
 * for the wide table once the box is wide enough. Both stay in the page, so nothing a reader can do
 * is lost: the table is one view switch away.
 */

export function PortfolioView({ data, firstView: startShort = false, showDividends = false, simple = false, calendar, limits, sample = null, start = 'sample' }: {
  data: DashboardData;
  firstView?: boolean;
  showDividends?: boolean;
  simple?: boolean;
  /** The sample portfolio (getSampleBook): given for a visitor on Look around, and for nobody else. */
  sample?: PortfolioHolding[] | null;
  /** What this visitor's browser last showed, so the page the server sends is already the right one. */
  start?: TourShown;
  /** The results dates, for Needs a look. */
  calendar?: LookInput['calendar'];
  /** An account's own limits; null when they could not be read, which is not the same as none saved. */
  limits?: AccountLimits | null;
}) {
  const router = useRouter();
  // Nobody's account: sample figures, or a visitor on Look around, whose market figures are real. What such a
  // reader holds is kept on this device.
  const demo = data.generatedFrom !== 'supabase' || data.lookAround === true;
  // Prefer the explicit mode (audit V2) over re-deriving Solo from isSupabaseConfigured(): 'solo'
  // and 'supabase' are authoritative. Only the demo fallback (a no-keys or configured-but-erroring
  // deploy) still consults isSupabaseConfigured(), preserving existing behavior for that case.
  const soloMode =
    data.mode === 'solo' ? true : data.mode === 'supabase' ? false : !isSupabaseConfigured();
  /** Sales from a broker file are saved only in an account. */
  const salesKept = data.mode === 'supabase' && !demo;
  // look-around-v3.html: a visitor on Look around has the sample and one switch to their own holdings.
  const onTour = data.lookAround === true && !soloMode && sample !== null;
  const tourBook = useTourBook(start);
  // A first visit is sent the sample. Mine is on this device, so it is read here before anything is drawn.
  const opensOnSample = onTour && start === 'sample';
  const [book, setHoldings] = useState<PortfolioHolding[]>(opensOnSample && sample ? sample : data.portfolio);
  // A tapped Remove hides the holding for UNDO_MS and only then deletes it (row 617): one tap cannot empty the book.
  const [pending, setPending] = useState<PortfolioHolding | null>(null);
  const pendingRef = useRef<{ holding: PortfolioHolding; timer: ReturnType<typeof setTimeout> } | null>(null);
  // Solo's book lives in this browser, and so does a visitor's on Look around: nothing to show until it has been read.
  const [savedHoldings, setSavedHoldings] = useState<LocalHolding[]>([]);
  const [bookRead, setBookRead] = useState(!soloMode && (!data.lookAround || opensOnSample));
  // The sample is drawn, not the visitor's own: on Look around while its switch says Sample.
  const [sampleBook, setSampleBook] = useState(opensOnSample);
  // Nobody holds the sample: a row of it opens to be read, with nothing to change, remove, plan or be alerted on.
  const readOnly = onTour && sampleBook;
  // A removal still waiting hides its own row. It never hides a sample row of the same share: sameHolding
  // falls back to the ticker, and the sample is nobody's to remove.
  const holdings = useMemo(() => (pending && !readOnly ? book.filter((h) => !sameHolding(h, pending)) : book), [book, pending, readOnly]);
  const [planRequest, setPlanRequest] = useState<{ symbol: string; n: number } | null>(null);
  // A plan opens from its holding's row (or the table's plan cell), each time, for that holding only:
  // there is no separate plans section. Done closes it and hands the keyboard back to the row.
  const planFor = planRequest?.symbol ?? null;
  const planOpener = useRef<HTMLElement | null>(null);
  function openPlan(symbol: string) {
    planOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPlanRequest((last) => ({ symbol, n: (last?.n ?? 0) + 1 }));
  }
  function closePlan() {
    setPlanRequest(null);
    const opener = planOpener.current;
    planOpener.current = null;
    if (opener?.isConnected) window.requestAnimationFrame(() => opener.focus());
  }
  // How many times the holdings list was asked for: each one brings it to the top, where it stays while the cards above fill in.
  const [listAsked, setListAsked] = useState(0);
  useEffect(() => {
    const list = document.querySelector<HTMLElement>('[data-holdings-list]');
    if (listAsked === 0 || !list) return;
    list.focus({ preventScroll: true });
    return holdInView(list);
  }, [listAsked]);
  // The empty book's "Import from a broker" opens the add form with the import row open.
  const [importOpen, setImportOpen] = useState(false);
  const [importSaving, setImportSaving] = useState(false);
  const [added, setAdded] = useState('');
  function closeAdd(message = '') {
    if (importSaving) return;
    setAdding(false);
    setImportOpen(false);
    setAdded(message);
    if (['#add-holding', '#import'].includes(window.location.hash)) {
      // null, not the entry's own state: Next skips an entry that already carries its state, so it would
      // go on believing the address ends in #add-holding and the next refresh would put it back.
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    window.requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-portfolio-start]')?.focus());
  }
  useEffect(() => {
    if (!added) return;
    // Longer for words that say how a share split was counted.
    const timeout = window.setTimeout(() => setAdded(''), added.length > 60 ? 10_000 : 3000);
    return () => window.clearTimeout(timeout);
  }, [added]);
  function openImport() {
    setAdding(true);
    setImportOpen(true);
    window.requestAnimationFrame(() => document.getElementById('add-holding')?.scrollIntoView?.({ block: 'nearest' }));
  }
  // On a phone a tapped holding opens as a page of its own; on a wider screen it opens under its row.
  const phone = usePhone();
  const { openedKey, openHolding, closeHolding } = useOpenedHolding();
  // The charts' one period. Null until the reader picks one: the holdings can arrive after the page does.
  const [period, setPeriod] = useState<LineSpan | null>(null);
  const [lastTrade, setLastTrade] = useState('-');
  const [removing, setRemoving] = useState<string | null>(null);
  // The add form waits behind the one Add holding button; a link to #add-holding opens it, and #import opens it at the broker file.
  const [adding, setAdding] = useState(false);
  // Only when the form opens: opening or closing the import link later leaves the focus where it is.
  const focusedForm = useRef(false);
  useEffect(() => {
    const opened = adding && !focusedForm.current;
    focusedForm.current = adding;
    if (!opened) return;
    const selector = importOpen ? '#add-holding [aria-controls="portfolio-import"]' : '#add-holding input[name="symbol"]';
    document.querySelector<HTMLElement>(selector)?.focus();
  }, [adding, importOpen]);
  useEffect(() => {
    const open = () => {
      const { hash } = window.location;
      if (hash === '#add-holding' || hash === '#import') setAdding(true);
      if (hash === '#import') setImportOpen(true);
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [allColumns, setAllColumns] = useAllColumns('holdings');
  // The detail is one choice away and remembered on this device; the portfolio page opens on the first view.
  const [moreColumns, setMoreColumns] = useAllColumns('holdingsMore');
  const firstView = startShort && !moreColumns;
  const showAll = startShort ? moreColumns : allColumns;
  const [tableBox, tableBoxRem] = useBoxRem<HTMLDivElement>();
  const { sort: tableSort, toggle: toggleTableSort } = useTableSort<PortfolioSortKey>();
  const firstViewColumns = FIRST_VIEW_HOLDING_COLUMNS.map((name) => COLUMNS[name][1]);
  const shortHidden = COLUMN_FROMS.length - firstViewColumns.length + (hiddenColumns(firstViewColumns, tableBoxRem) ?? 0);
  const shown = (name: ColumnName) =>
    firstView && !FIRST_VIEW_HOLDING_COLUMNS.includes(name) ? 'hidden' : showFrom(COLUMNS[name][1], showAll);
  /** Header cell: width plus when it shows. Body cell: when it shows. */
  // A sort button in a heading is a 44px tap at every width, as in Strategy Lab's matches table.
  const head = (name: ColumnName) => `px-3 py-2 [&_button]:!min-h-11 ${COLUMNS[name][0]} ${shown(name)}`;
  const cell = (name: ColumnName) => `px-3 py-2 ${shown(name)}`;
  // Client-side clock for CGT badges; set after mount to keep SSR/CSR markup identical.
  const [todayIso, setTodayIso] = useState('');
  useEffect(() => {
    setTodayIso(localDayIso(new Date(), deviceTimezone()));
  }, []);
  const tableHoldings = sortedTableRows(holdings, tableSort, (holding, key) => {
    switch (key) {
      case 'ticker': return holding.symbol;
      case 'qty': return holding.quantity;
      case 'pnl': return hasCost(holding) && !holding.splitCheck ? holding.unrealisedPnlPercent : null;
      case 'held': return cgtStatusFor(holding.purchaseDate, todayIso)?.heldDays ?? null;
      case 'signal': return holding.scanned === false ? null : holding.signalScore;
    }
  });

  const [planRead, setPlanRead] = useState<PlanRead>({ state: 'loading', plans: new Map() });
  const splitHistory = useSplitHistory([...planRead.plans.values()].filter((plan) => plan.level !== null).map((plan) => plan.symbol));
  const splitSince = readOnly ? 'Split after it was bought' : 'Split after you bought';
  const statusFor = (h: PortfolioHolding) => planStatus(planRead, h.symbol, h.currentPrice, currencyOf(h), todayIso, splitHistory(h.symbol));

  // A book kept on this device is priced by the public lookup. Solo's always is; on a tour it is the
  // visitor's own holdings, which no scan carries and no account holds.
  const ownPrices = soloMode || demo;
  const quotes = useSoloQuotes(data.signals, ownPrices);
  const deviceCurrency = useDeviceCurrency(soloMode || onTour);
  // An account's own currency, else the one chosen on this device. The sample has its own: nobody chose one for it.
  const baseCurrency = readOnly ? SAMPLE_CURRENCY : data.baseCurrency ?? deviceCurrency;
  /** Kept in this browser, holdings and setup answers alike. */
  const onDevice = soloMode || data.lookAround === true;
  const sizeLimit = useOneNameLimit(data.maxPositionPct, onDevice);
  // The trade log, read once for every opened holding's Trades row. A visitor on Look around has no account log to
  // ask for: theirs, like their holdings, is the one on this device.
  const tradeRead = useTradeLogs(soloMode || data.lookAround === true, bookRead && holdings.length > 0);
  // Log a trade from an opened holding: the ticker it was opened for. Device only, as on /trades.
  const [logFor, setLogFor] = useState<string | null>(null);
  const [logSaving, setLogSaving] = useState(false);
  const [loggedIn, setLoggedIn] = useState<string | null>(null);
  // Each row's second line: the company, then its industry group where the worker has one; never a guess.
  const { nameLines, companies, groups } = useMemo(() => {
    const groups = groupsBySymbol(data.tickers ?? []);
    const companies = new Map<string, string>();
    for (const row of [...(data.signals ?? []), ...(data.tickers ?? [])]) {
      if (row.companyName && row.companyName !== row.symbol && !companies.has(row.symbol)) companies.set(row.symbol, row.companyName);
    }
    return { companies, groups, nameLines: (symbol: string) => companyLine(companies.get(symbol), groups[symbol]) };
  }, [data.signals, data.tickers]);
  const watched = new Map((data.watchlist ?? []).map((row) => [row.symbol, row]));
  const alerts = useBookAlerts({
    kind: 'portfolio',
    solo: soloMode || demo,
    names: holdings.map(({ symbol }) => {
      const rule = watched.get(symbol);
      return { symbol, companyName: companies.get(symbol), targetBuyZone: rule?.targetBuyZone, levelUnchecked: rule?.levelUnchecked, startPrice: movesFrom(holdings, symbol, tradeCurrency(symbol)) };
    }),
  });
  // Leaving an opened holding, by the row, the tab or the phone's own Back, closes the sheet it had open:
  // the plan's editor came back as a panel under the list. Turning the phone is not leaving, so a plan
  // half typed stays. Before the paint, so the panel is never seen.
  const { closeSheet } = alerts;
  const wasOpened = useRef(openedKey);
  useLayoutEffect(() => {
    const left = wasOpened.current !== null && wasOpened.current !== openedKey;
    wasOpened.current = openedKey;
    if (!left) return;
    setPlanRequest(null);
    setLogFor(null);
    closeSheet();
  }, [openedKey, closeSheet]);

  useEffect(() => {
    function sync() {
      const local = loadLocalHoldings();
      if (ownPrices) setSavedHoldings(local);
      // Solo's local book is authoritative even when it is empty. Falling back to the sample
      // portfolio after a user removes/undoes their final holding makes fictitious positions
      // reappear and then leak into the AI's answer.
      // Look around shows what its switch says, an empty Mine included. Any other page that is nobody's account
      // shows the holdings kept on this device once there are some.
      const own = onTour ? tourBook === 'mine' : demo && local.length > 0;
      const activeHoldings = soloMode
        ? buildLocalPortfolioHoldings(local, data.signals, quotes, { awaitSplits: soloMode })
        : own
          ? buildLocalPortfolioHoldings(local, data.signals, quotes, { awaitSplits: true })
          : onTour && sample
            ? sample
            : data.portfolio;
      setHoldings(activeHoldings);
      setSampleBook(!soloMode && demo && !own);
      const dates = activeHoldings.map((h) => h.purchaseDate).filter((d): d is string => Boolean(d)).sort();
      setLastTrade(dates.length ? formatShortDate(dates[dates.length - 1]) : '-');
      setBookRead(true);
    }
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
  }, [demo, soloMode, ownPrices, onTour, tourBook, sample, data.portfolio, data.signals, quotes]);

  // Per-row remove (audit V4 fix - the page used to have no remove/edit affordance, so a Supabase
  // user who fat-fingered a holding could not correct it here). A row with a DB id is an
  // account-backed holding -> DELETE /api/portfolio by id; otherwise it is a browser-local Solo/demo
  // row -> removeLocalHolding(symbol), which fires PORTFOLIO_CHANGED_EVENT and the sync effect re-reads.
  async function deleteHolding(holding: PortfolioHolding) {
    setRemoveError(null);
    setRemoving(holding.symbol);
    try {
      if (holding.id) {
        const res = await fetch('/api/portfolio', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: holding.id }),
        });
        const result = (await res.json()) as { ok: boolean; error?: string };
        if (!result.ok) {
          setRemoveError(result.error || `Could not remove ${holding.symbol}. Try again.`);
          return;
        }
        setHoldings((prev) => prev.filter((h) => h.id !== holding.id));
        router.refresh();
      } else {
        const ok = removeLocalHolding(holding.symbol);
        if (!ok) {
          setRemoveError(`Could not remove ${holding.symbol} on this device.`);
          return;
        }
        // The change event triggers sync(); reflect it immediately too so the row disappears at once.
        // Not while the sample is drawn: a removal started on Mine may end here, and the sample keeps its row.
        if (!readOnly) setHoldings((prev) => prev.filter((h) => h.symbol !== holding.symbol));
      }
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : `Could not remove ${holding.symbol}.`);
    } finally {
      setRemoving(null);
    }
  }

  const deleteRef = useRef(deleteHolding);
  deleteRef.current = deleteHolding;

  async function commitRemove(holding: PortfolioHolding) {
    if (pendingRef.current && sameHolding(pendingRef.current.holding, holding)) pendingRef.current = null;
    await deleteRef.current(holding);
    setPending((p) => (p && sameHolding(p, holding) ? null : p));
  }

  function handleRemove(holding: PortfolioHolding) {
    // A sample row has no id, so removing it would remove the visitor's own holding of the same share. The
    // guard is here, where the tap happens: a removal already started on Mine still finishes after a switch.
    if (readOnly) return;
    const earlier = pendingRef.current;
    if (earlier) {
      clearTimeout(earlier.timer);
      void commitRemove(earlier.holding); // a second Remove settles the first one now
    }
    setRemoveError(null);
    pendingRef.current = { holding, timer: setTimeout(() => void commitRemove(holding), UNDO_MS) };
    setPending(holding);
  }

  function undoRemove() {
    if (pendingRef.current) clearTimeout(pendingRef.current.timer);
    pendingRef.current = null;
    setPending(null);
  }

  // Leaving the page settles a removal that is still waiting, so it is not lost.
  useEffect(
    () => () => {
      const waiting = pendingRef.current;
      if (!waiting) return;
      clearTimeout(waiting.timer);
      void deleteRef.current(waiting.holding);
    },
    [],
  );

  // Unpriced rows are left out of the totals, and currencies are shown side by side.
  const totals = totalsByCurrency(holdings);
  // More than one currency and the day's rate: one combined figure in the account's currency, said with the rate and its day.
  const converted = totals.length > 1 && data.fx ? bookOf({ ...data, baseCurrency }, holdings.filter((holding) => !holding.splitUnclear)) : null;
  const unresolvedNames = uniqueNames(holdings.filter(splitUnresolved));
  const unclearFix = splitUnclearFix(holdings.filter(splitUnresolved), holdings);
  // A holding kept on this device has no price until its first read ends: say so, never "$0.00" or "not priced".
  const reading = useSoloPricesReading();
  const waitingFor = (h: PortfolioHolding) => ownPrices && reading && !isPriced(h) && !h.retired;
  const pricesPending = holdings.some(waitingFor);
  const pendingSymbols = new Set(holdings.filter(waitingFor).map((holding) => holding.symbol));
  const pendingCosts = savedHoldings.filter((holding) => pendingSymbols.has(holding.symbol));
  const notPriced = pricesPending ? null : unpricedNote(holdings.filter((holding) => !splitUnresolved(holding)));
  // look-around-v3.html, frames 5 and 6: the visitor's own holdings while their prices are read, and when a read
  // gave no answer. Either way no total, chart or gain is drawn. A name with no listing is not a failed read.
  const mine = onTour && !sampleBook && bookRead && holdings.length > 0;
  const mineReading = mine && pricesPending;
  const mineUnread = mine && !pricesPending && holdings.some((holding) => !isPriced(holding) && quotes[holding.symbol]?.unread === true);
  const mineWaits = mineReading || mineUnread;
  // Strong, Risky and the scan timeframe describe scanned names; a book of price-only names has none.
  const anyScanned = holdings.some((h) => h.scanned !== false && !h.retired);
  const noCost = gainNotes(holdings);
  const doubted = holdings.some((h) => h.splitCheck);
  const dailyRisk = uniqueNames(holdings.filter((h) => ['elevated_risk', 'invalidated', 'overextended'].includes(h.riskState))).length;
  const strongInHoldings = uniqueNames(holdings.filter((h) => h.signalStatus === 'strong_setup')).length;

  // What it is worth: one figure at the day's rate, else one for each currency, never added.
  const convertedTotal = converted && converted.note?.startsWith('Includes') ? converted : null;
  const worth = (convertedTotal ? [convertedTotal] : totals).map(({ currency, value }) => ({ currency, value }));
  // With the day's rate the gain is one figure in the account's currency, like the total.
  const gainLines: Array<CurrencyTotal & { pct: number }> = convertedTotal
    ? [{ ...convertedTotal, pct: convertedTotal.pnlPct }]
    : totals.map((t) => ({ ...t, pct: bookTotals(holdings, t.currency).pnlPct }));
  const moves = new Map((data.signals ?? []).filter((signal) => !signal.sample).map((signal) => [signal.symbol, signal]));
  // The one rule for a day's move (lib/day-move): a figure with its day, or not known. Never a placeholder zero.
  const moveOf = (holding: PortfolioHolding) => dayMove(holding.symbol, { signal: moves.get(holding.symbol), quote: ownPrices ? quotes[holding.symbol] : undefined, holding });
  function moveSource(holding: PortfolioHolding) {
    return moveOf(holding)?.day ?? { symbol: holding.symbol };
  }
  function sessionMove(holding: PortfolioHolding) {
    if (holding.retired || holding.splitCheck || holding.splitUnclear || !isPriced(holding)) return null;
    return moveOf(holding)?.pct ?? null;
  }
  const mood = (amount: number) => amount > 0 ? 'up' : amount < 0 ? 'down' : 'flat';
  const signedMoney = (holding: PortfolioHolding, money: number) => `${money < 0 ? '-' : '+'}${formatWholeMoney(Math.abs(money), currencyOf(holding))}`;
  /** Today's move in money, from the value now and the day's percent. */
  const dayMoney = (holding: PortfolioHolding, dayMove: number) => holding.marketValue - holding.marketValue / (1 + dayMove / 100);
  /**
   * The opened holding's figures the row head does not carry, in the render's order: today's and the
   * since-bought move in money only (the head already shows both percents), then the shares, the
   * average price and what was paid. A figure that cannot be worked out says so in words, never $0.
   */
  function openedWorth(holding: PortfolioHolding, dayMove: number | null): [string, string][] {
    const unclear = Boolean(holding.splitCheck || holding.splitUnclear);
    const signed = (money: number) => signedMoney(holding, money);
    const today = unclear ? 'Share count unclear'
      : dayMove === null || !Number.isFinite(holding.marketValue) ? 'Not priced yet'
      : signed(dayMoney(holding, dayMove));
    const since = !hasCost(holding) ? NO_COST
      : unclear ? 'Share count unclear'
      : Number.isFinite(holding.unrealisedPnl) ? signed(holding.unrealisedPnl) : 'Not worked out yet';
    const paid = hasCost(holding) && !holding.splitUnclear ? costOf(holding) : Number.NaN;
    return [
      ['Today', today],
      [readOnly ? 'Since it was bought' : 'Since you bought', since],
      [readOnly ? 'Shares' : 'You hold', `${formatQuantity(holding.quantity)} shares`],
      ['Average price', hasCost(holding) ? formatSharePrice(holding.averagePrice, currencyOf(holding)) : NO_COST],
      ['Paid', Number.isFinite(paid) ? formatWholeMoney(paid, currencyOf(holding)) : NO_COST],
    ];
  }
  /**
   * What the average price covers when a name has more than one lot. An account keeps each lot as its
   * own row, so its average is that lot's; on this device a second buy joins the holding, so the
   * average covers every share held.
   */
  function lotWords(holding: PortfolioHolding): string | null {
    if (!hasCost(holding)) return null;
    if (!soloMode) {
      const lots = holdings.filter((other) => other.symbol === holding.symbol).length;
      return lots > 1 ? `This lot only, one of ${lots} lots of ${holding.symbol}.` : null;
    }
    if (tradeRead.state !== 'ready') return null;
    const buys = tradeRead.logs.filter((log) => log.symbol === holding.symbol && log.status === 'applied' && log.quantity_delta > 0).length;
    // The count of buys is not the count behind the average: a holding sold out and bought again, or
    // shares typed in or imported, change it. So the line names no number.
    return buys > 1 ? 'The average covers every share you hold.' : null;
  }
  /** The opened page's two lines under Worth: today's move, left out when it was not read, then the move since buying. */
  function worthMoves(holding: PortfolioHolding, dayMove: number | null): FigureLine[] {
    const lines: FigureLine[] = [];
    const when = dayOfMove(moveSource(holding));
    if (dayMove !== null && when) lines.push({ figure: `${signedMoney(holding, dayMoney(holding, dayMove))} (${formatSignedPercent(dayMove)})`, tone: mood(dayMove), words: when });
    // A move nobody can place on a day is not printed.
    else if (dayMove !== null) lines.push({ figure: DAY_NOT_KNOWN });
    if (!hasCost(holding)) lines.push({ figure: NO_COST });
    else if (holding.splitCheck) lines.push({ figure: holding.splitCheck === 'pending' ? 'Checking splits' : 'Share count unclear' });
    else if (!holding.splitUnclear && Number.isFinite(holding.unrealisedPnl)) {
      lines.push({ figure: `${signedMoney(holding, holding.unrealisedPnl)} (${formatSignedPercent(holding.unrealisedPnlPercent)})`, tone: mood(holding.unrealisedPnl), words: readOnly ? 'since it was bought' : 'since you bought' });
    }
    return lines;
  }
  const isFlagged = (holding: PortfolioHolding) => holding.scanned !== false && !holding.retired && ['elevated_risk', 'invalidated', 'overextended'].includes(holding.riskState);
  // A button must lead somewhere. The ticker page scores only a name the scan carries (scan-coverage.ts), so
  // Open is drawn only for one. A retired name already says it is no longer covered, so it gets no second line.
  const openState = (holding: PortfolioHolding) => (holding.retired ? ('retired' as const)
    : tickerPageState(holding.symbol, { signals: data.signals ?? [], retiredSymbols: data.retiredSymbols, unavailable: data.unavailable }));
  const noOpenWords = (holding: PortfolioHolding) => {
    const state = openState(holding);
    return state === 'scanned' || state === 'retired' ? null : noTickerPageWords(holding.symbol, state, noScoreFrom(data.latestRun, holding.symbol));
  };
  // The day's move of what the total counts, in the total's currency. A part of it is said as a part.
  const audPerUsd = data.fx?.usdPer.AUD ? 1 / data.fx.usdPer.AUD : null;
  const days = worth.map(({ currency }) => {
    const rows = worth.length === 1 ? holdings : holdings.filter((holding) => currencyOf(holding) === currency);
    return dayParts(rows, sessionMove, currency, audPerUsd, (counted) => moveDayWords(counted.map(moveSource)));
  });
  // The heat map: each name by what it is worth, in the currency the total is printed in.
  const inTotal = {
    currencies: worth.map(({ currency }) => currency),
    into: (amount: number, from: string, to: string) => convert(amount, from, to, worth.length === 1 ? data.fx ?? null : null),
  };
  const heldMap = holdingsMap({
    sample: readOnly,
    holdings,
    ...inTotal,
    moveOf: sessionMove,
  });
  // Its moves are dated by the rule Step by step reads: one day only when every move is from it, else "last session".
  const mapMoves = heldMap.maps.flatMap((map) => map.names).filter((name) => name.move !== null).map((name) => moveSource(name.holding));
  const mapWhen = moveDayWords(mapMoves);
  const mapSession = mapWhen === 'last session' ? null : moveSession(mapMoves[0]!);
  const mapDay = mapSession ? `${dayLabel(mapSession.day)}${mapSession.open ? ', so far' : ''}` : mapMoves.length ? mapWhen : null;
  /** A holding's stock page, for the cards that open one. */
  const stockPage = (symbol: string) => `/tickers/${symbol}`;
  const showList = () => setListAsked((count) => count + 1);
  // The gain since you bought, one line for each figure of worth. It sits one tap in, beside what was paid.
  const gainStats = gainLines.map((t): [string, string, string] => {
    const sign = t.pnl > 0 ? '+' : '';
    const known = Number.isFinite(t.pnl);
    return [
      gainLines.length > 1 && currencyLabel(t.currency) ? `Since you bought (${t.currency})` : 'Since you bought',
      known ? `${sign}${formatWholeMoney(t.pnl, t.currency)}${Number.isFinite(t.pct) ? ` (${sign}${formatPercent(t.pct)})` : ''}` : noGainWords(holdings),
      known && !doubted && t.pnl !== 0 ? (t.pnl > 0 ? 'text-positive' : 'text-negative') : 'text-ink-2',
    ];
  });
  const gridStats: Array<[string, string, string]> = [
    ['Holdings', formatNumber(uniqueNames(holdings).length, 0), 'text-ink'],
    ['Strong', formatNumber(strongInHoldings, 0), 'text-positive'],
    ['Risky', formatNumber(dailyRisk, 0), dailyRisk > 0 ? 'text-negative' : 'text-ink-3'],
    ...gainStats,
    // Converted at today's rate, so it is not the sum that was paid and does not read as it.
    [convertedTotal?.rateNote ? "Cost at today's rate" : 'Cost basis', gainLines.length > 0 && gainLines.every((t) => !Number.isFinite(t.pnl)) ? noGainWords(holdings) : costBasisText(convertedTotal ? [convertedTotal] : totals, formatSharePrice), 'text-ink-2'],
    ['Last trade', lastTrade, 'text-ink-2'],
    // Labelled by what it IS: the scan timeframe constant. The old 'Last scan' label
    // read as permanent freshness even with a dead scanner (2026-08-14 audit).
    ['Scan timeframe', scanTimeframe(data), 'text-ink-2'],
  ];
  const stats = gridStats.filter(([label]) => anyScanned || !['Strong', 'Risky', 'Scan timeframe'].includes(label));
  const empty = bookRead && holdings.length === 0;
  // The line under the list: the close every price is from when they share one, then that gain is
  // before tax. An empty book says nothing is saved until a holding is added.
  const priced = pricesPending ? [] : holdings.filter((holding) => Number.isFinite(holding.currentPrice));
  const closeDay = sharedCloseDay(priced.map(priceStampOf));
  const from = priceSources(priced);
  /** Each exchange's own day, for prices that do not share one close. Null when no price here came with a day. */
  const eachDay = heldSessions(priced).some((session) => session.day) ? heldPriceWords(priced, undefined, 'Prices') : null;
  /** The close the table's scores, RSI and MACD count to, which can be the day before the prices'. */
  const scoredTo = scoreDayWords(data.signals.filter((signal) => holdings.some((holding) => holding.symbol === signal.symbol)));
  const priceWords = empty ? 'Nothing is saved until you add it' : closeDay ? `${lastCloseWords(closeDay, from)}. Gain is before tax` : priced.length > 0 ? eachDay ? `${eachDay}. Gain is before tax` : `Gain is before tax, on prices from ${from}` : 'Gain is before tax';
  // Mine on Look around says where the holdings are kept, on a line of its own above the source line.
  // While its prices are read, or could not be, that is all the source line says: there is no price to date.
  // When only some of Mine's prices could be read, the ones shown still say where they are from, and their day.
  const someRead = mineUnread && priced.length > 0;
  const keptHere = onTour && !sampleBook && !empty && (!mineWaits || someRead);
  const sourceWords = someRead ? (closeDay ? lastCloseWords(closeDay, from) : eachDay ?? `Prices from ${from}`) : mineWaits ? 'Kept on this device, not in an account' : priceWords;
  const readingPrices = (
    <span aria-busy className="flex items-center gap-2 font-sans text-sm font-normal text-ink-3">
      <span data-skeleton className={`block h-5 w-20 ${SKELETON}`} />
      Reading prices
    </span>
  );

  const opened = phone && !adding && openedKey ? holdings.find((holding) => keyOf(holding) === openedKey) : undefined;
  // One name's fall opens over the page at any width, as a history entry of its own beside the holdings' keys.
  const fallOf = adding ? null : fallSymbol(openedKey);
  const fallHeld = fallOf ? holdings.find((holding) => holding.symbol === fallOf) : undefined;
  /** One holding's move with its day, coloured only when the move is printed. */
  function placed(holding: PortfolioHolding, move: number): { text: string; tone: 'up' | 'down' | 'flat' } {
    const { text, known } = moveWithDay(formatSignedPercent(move), dayOfMove(moveSource(holding)));
    return { text, tone: known ? mood(move) : 'flat' };
  }
  /** A name's price and today's move, as its row on this page says them. */
  function nowOf(symbol: string): NameNow {
    const holding = holdings.find((row) => row.symbol === symbol);
    const move = holding ? sessionMove(holding) : null;
    return {
      company: companies.get(symbol),
      price: holding && !holding.retired && isPriced(holding) ? formatSharePrice(holding.currentPrice, currencyOf(holding)) : null,
      move: holding && move !== null ? placed(holding, move) : null,
    };
  }
  /** What the opened page says about one holding, worked out here from the same figures as its row. */
  function openedPage(holding: PortfolioHolding) {
    const { symbol } = holding;
    const dayMove = sessionMove(holding);
    const saved = planRead.state === 'ready' ? planRead.plans.get(symbol) : undefined;
    const status = statusFor(holding);
    const cgt = cgtStatusFor(holding.purchaseDate, todayIso);
    const [, , ...held] = openedWorth(holding, dayMove);
    const figures: HoldingFigure[] = held.map(([label, value]) => ({ label, value, second: label === 'Average price' ? lotWords(holding) : null }));
    if (holding.splitCheck || Number.isFinite(holding.currencyWeight ?? Number.NaN) || Number.isFinite(holding.portfolioWeight)) {
      figures.push({ label: readOnly ? 'Share of the sample' : 'Share of your book', value: rowWeightText(holding).replace(/ of book$/, '') });
    }
    const note = holding.explanation.riskNotes[0];
    const ended = holding.retired ? endedListing(holding.symbol) : null;
    return (
      <HoldingPage
        key={keyOf(holding)}
        holding={holding}
        company={companies.get(symbol)}
        group={groups[symbol]}
        bell={readOnly ? undefined : alerts.bell(symbol)}
        worth={{
          value: splitUnresolved(holding) ? '-' : formatWholeMoney(holding.marketValue, currencyOf(holding)),
          sub: holding.retired ? `${ended?.short ?? 'No longer covered'}, not priced` : splitUnresolved(holding) ? 'Share count unclear' : isPriced(holding) ? undefined : 'Not priced yet',
          lines: worthMoves(holding, dayMove),
          reading: waitingFor(holding) ? <div><p className={kitLabelClass}>Worth</p><div className="mt-1 min-h-10">{readingPrices}</div></div> : undefined,
        }}
        // What a split did to the figures comes before the scan's state, which the list still tags.
        notice={
          holding.splitNote ? { headline: holding.splitUnclear ? 'Share count unclear' : splitSince, lines: [holding.splitNote], split: true }
            : ended ? { headline: ended.short, lines: [ended.sentence, ...holdingAdvice(ended)], source: ended.source }
            : isFlagged(holding) ? { headline: RISK_READ[holding.riskState], lines: note ? [note] : [] }
            : null
        }
        figures={figures}
        plan={{
          label: saved ? 'Edit plan' : 'Add plan',
          second: saved ? planRowWords(saved, status) : planRead.state === 'ready' ? null : status.text,
          due: Boolean(saved) && status.due,
          onOpen: planRead.state === 'ready' && !readOnly ? () => openPlan(symbol) : undefined,
        }}
        trades={tradeRead}
        tradesNote={cgt ? cgtWords(cgt) : null}
        account={data.mode === 'supabase'}
        quiet={planFor !== null || logFor !== null || alerts.sheetOpen}
        canOpen={openState(holding) === 'scanned'}
        noOpen={noOpenWords(holding)}
        onBack={closeHolding}
        onLog={soloMode ? () => setLogFor(symbol) : undefined}
        logHref={!soloMode && !readOnly ? '/trades' : undefined}
        onRemove={readOnly ? undefined : () => {
          closeHolding();
          handleRemove(holding);
        }}
        removing={removing === symbol}
        sample={readOnly}
      />
    );
  }
  /** The opened page's last line: when its price is from, then what the gain leaves out. */
  function openedSource(holding: PortfolioHolding): string {
    const day = closeDayOf(priceStampOf(holding));
    const read = Number.isFinite(holding.currentPrice) ? barPriceAsOf(priceStampOf(holding)) : null;
    const feed = `, ${priceSources([holding])}`;
    const price = !Number.isFinite(holding.currentPrice) ? null
      : day ? `Price at the last close, ${day}${feed}.`
      : read ? `Price as of ${read.label}${feed}${read.stale ? ' - stale' : ''}.` : null;
    const unscored = !holding.retired && holding.scanned === false ? 'Priced, not scored.' : null;
    return [price, unscored, 'Gain is before tax.'].filter(Boolean).join(' ');
  }

  return (
    <>
    {fallHeld && (
      <NameFallPage
        key={fallHeld.symbol}
        symbol={fallHeld.symbol}
        now={nowOf(fallHeld.symbol)}
        currency={currencyOf(fallHeld)}
        account={salesKept}
        reason={planRead.state === 'ready' ? planRead.plans.get(fallHeld.symbol)?.reason : undefined}
        onBack={closeHolding}
      />
    )}
    {/* Kept in place under an opened fall, so Back finds the list as it was left. */}
    <div hidden={Boolean(fallHeld)} className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:max-w-none xl:pb-6">
    {pending && (
      <div
        role="status"
        className="fixed inset-x-3 bottom-20 z-50 flex items-center justify-between gap-3 rounded-cell border border-line-strong bg-panel px-3 py-1 text-sm text-ink-title shadow-lg md:inset-x-auto md:bottom-4 md:right-4 md:min-w-72"
      >
        <span>Removed {pending.symbol}.</span>
        <button
          type="button"
          onClick={undoRemove}
          className="min-h-11 min-w-11 rounded-cell px-3 text-sm font-semibold text-accent hover:bg-blue-tint"
        >
          Undo
        </button>
      </div>
    )}

      {opened ? openedPage(opened) : (
        <div tabIndex={-1} data-portfolio-start>
          <PageHeader title={adding ? 'Add holding' : 'Portfolio'} onBack={adding ? () => closeAdd() : undefined} sample={readOnly && !adding} />
        </div>
      )}
      {/* look-around-v3.html: one switch under the title, the sample or your own. */}
      {onTour && !adding && !opened && <TourBookSwitch book={tourBook} />}
      {added && <p role="status" className="text-sub text-positive">{added}</p>}
      {!adding && !bookRead && (
        <section className="terminal-panel rounded-cell p-3" aria-busy aria-label="Portfolio total">
          <span data-skeleton className={`block h-4 w-24 ${SKELETON}`} />
          <span data-skeleton className={`mt-2 block h-7 w-40 ${SKELETON}`} />
          <span className="sr-only">Loading your holdings</span>
        </section>
      )}
      {empty && !adding && onTour && (
        <>
          <div className="terminal-panel rounded-card">
            <EmptyState
              line="Nothing of yours here yet"
              action={
                <div className="grid w-full gap-2">
                  <Action wide onClick={openImport}>Load your CommSec file</Action>
                  <Action wide quiet onClick={() => setAdding(true)}>Add holding</Action>
                  <p className="text-xs text-ink-3"><Sentences plain headline="Kept on this device." lines={['No account needed.']} /></p>
                </div>
              }
            />
          </div>
          <ListCard label="How to load your file">
            <PlainRow number={1} name="Export from CommSec" second="Trade, Manage Orders, Confirmations" />
            <PlainRow number={2} name="Load the file here" second="Lyra reads it on this device" />
            <PlainRow number={3} name="See your return" second="Against the index, dividends counted" />
          </ListCard>
          <p className="px-1 text-xs text-ink-3">Stake and Interactive Brokers files load too.</p>
        </>
      )}
      {empty && !adding && !onTour && (
        <div className="terminal-panel rounded-card">
          <EmptyState
            line="No holdings yet."
            second="Add one to see what it is worth."
            action={
              <div className="w-full">
                <Action wide onClick={() => setAdding(true)}>Add holding</Action>
                <TextAction label="Import from a broker" onClick={openImport} />
              </div>
            }
          />
        </div>
      )}
      {mineReading && !adding && !opened && (
        <div aria-busy data-state="reading-prices" className="grid gap-[12px]">
          <span className="sr-only">Reading prices for your holdings</span>
          <div className="terminal-panel grid gap-[8px] rounded-card p-4">
            {['h-[12px] w-1/2', 'h-[34px] w-3/5', 'h-[44px] w-full', 'h-[176px] w-full', 'h-[20px] w-4/5'].map((shape) => <span key={shape} data-skeleton className={`block ${shape} ${SKELETON}`} />)}
          </div>
          <div className="grid grid-cols-2 gap-[8px]">
            {[0, 1, 2, 3].map((stat) => <span key={stat} data-skeleton className={`block h-[20px] w-4/5 ${SKELETON}`} />)}
          </div>
          <div className="terminal-panel rounded-card p-4">
            <span data-skeleton className={`block h-[16px] w-2/5 ${SKELETON}`} />
            <div className="mt-[12px] grid grid-cols-2 gap-[12px]">
              {[0, 1, 2, 3].map((tile) => (
                <div key={tile} className="grid gap-[6px]">
                  {['h-[36px] w-[70%]', 'h-[36px] w-full', 'h-[12px] w-[90%]', 'h-[12px] w-3/5'].map((shape) => <span key={shape} data-skeleton className={`block ${shape} ${SKELETON}`} />)}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {mineUnread && !adding && !opened && (
        <>
          <div className="terminal-panel grid gap-[12px] rounded-card p-4">
            <HeadlineFigure label="Your holdings" value={holdings.length === 1 ? '1 holding' : `${formatNumber(holdings.length, 0)} holdings`} note="No total until every price is read" />
            <Notice kind="caution" headline="Prices could not be read just now" lines={['So no chart or total is drawn.', 'Your holdings are still on this device.']} />
            <Action wide quiet onClick={readPricesAgain}>Try again</Action>
          </div>
          {removeError && <p role="alert" className="px-1 text-sm text-negative-soft">{removeError}</p>}
          <ListCard title="Your holdings">
            {holdings.map((holding) => (
              <TickerRow
                key={keyOf(holding)}
                symbol={holding.symbol}
                note={
                  <>
                    <span className="block text-xs text-ink-3">{formatShares(holding.quantity)} {holding.quantity === 1 ? 'share' : 'shares'}</span>
                    {/* With no one close to name under the list, each price read says its own day. */}
                    {!closeDay && Number.isFinite(holding.currentPrice) && (
                      <PriceAsOf stamp={holding.priceAsOf} symbol={holding.symbol} sessionDate={holding.priceSessionDate} priceDay={holding.priceBarDay} priceFinal={holding.priceFinal} source={holding.priceSource} className="block" />
                    )}
                  </>
                }
                value={Number.isFinite(holding.currentPrice) ? formatSharePrice(holding.currentPrice, currencyOf(holding)) : undefined}
                sub={Number.isFinite(holding.currentPrice) ? undefined : 'No price right now'}
                // A holding can be changed or taken off with no price, so one name never leaves the reader stuck here.
                opened={
                  <RowActions>
                    <HandsOver to="edit-holding" symbol={holding.symbol} className="inline-flex">
                      <TextAction href="/holdings" label="Edit" ariaLabel={`Edit ${holding.symbol}`} />
                    </HandsOver>
                    <TextAction label="Remove" ariaLabel={`Remove ${holding.symbol}`} danger disabled={removing === holding.symbol} onClick={() => handleRemove(holding)} />
                  </RowActions>
                }
              />
            ))}
          </ListCard>
        </>
      )}
      {/* A person who has sold everything still has their return, and can see and remove their saved sales. */}
      {empty && !adding && !readOnly && <SoldEverything account={data.mode === 'supabase'} salesKept={salesKept} base={baseCurrency ?? null} />}
      {/* What it is worth and the day's move lead the page; the gap to the index comes second, over its chart
          (review fix list, row 19). The order changed and nothing was added. */}
      {bookRead && !empty && !adding && !opened && !mineWaits && (
      <section aria-label="Portfolio total">
        {pricesPending ? (
          <div className="px-1">
            <p className={kitLabelClass}>Worth now</p>
            <div className="mt-1 min-h-10">{readingPrices}</div>
          </div>
        ) : (
          <BookFigures holdings={holdings} worth={worth} days={days.map(({ figure }) => figure)} fx={data.fx ?? null} account={data.mode === 'supabase'} dividends={showDividends} sample={readOnly} />
        )}
        {pendingCosts.length > 0 && (
          <div className="mt-2 space-y-1 px-1 text-xs text-ink-2">
            <p>Saved cost as entered. Current value and gain are unavailable while prices load.</p>
            <ul>
              {pendingCosts.map((holding) => {
                const amount = holding.quantity * holding.averageBuyPrice + (holding.brokerageFee ?? 0);
                const currency = quotes[holding.symbol]?.currency ?? (holding.symbol.endsWith('.AX') ? 'AUD' : null);
                const cost = holding.averageBuyPrice <= 0 || !Number.isFinite(amount) ? NO_COST
                  : currency ? formatSharePrice(amount, currency) : `${formatNumber(amount, 2)} (currency unconfirmed)`;
                return <li key={holding.symbol}>{holding.symbol}: {cost}</li>;
              })}
            </ul>
          </div>
        )}
        {/* What the one figure puts together, at which rate and from which day. */}
        {!pricesPending && convertedTotal?.note && <p className="mt-2 px-1 text-small text-ink-2" data-testid="book-together">{convertedTotal.note}</p>}
      </section>
      )}
      {/* The first chart of portfolio-v3.html: the holdings against the S&P 500 as a picture. A sample book's says it is one. */}
      {bookRead && !empty && !adding && !opened && readOnly && <AgainstIndexCard holdings={holdings} account={data.mode === 'supabase'} labels={SAMPLE_LABELS} />}
      {bookRead && !empty && !adding && !opened && !sampleBook && !pricesPending && !mineWaits && (
        <>
          <AgainstIndexCard
            holdings={holdings}
            account={data.mode === 'supabase'}
            salesKept={salesKept}
            period={period ?? firstSpan(holdings)}
            onPeriod={setPeriod}
            onOpen={phone ? (symbol) => openHolding(keyOf(holdings.find((holding) => holding.symbol === symbol)!)) : undefined}
            hrefOf={(symbol) => (holdings.some((holding) => holding.symbol === symbol && openState(holding) === 'scanned') ? `/tickers/${symbol}` : undefined)}
          />
          <FallCards
            holdings={holdings}
            // A visitor's limit stays on this device, as their holdings do.
            account={salesKept}
            // A book in one currency is given in it, as its worth is.
            currency={worth.length === 1 ? worth[0]!.currency : baseCurrency === 'USD' ? 'USD' : 'AUD'}
            nowOf={nowOf}
            onOpen={(symbol) => openHolding(fallKey(symbol))}
          />
          <TogetherCards holdings={holdings} account={data.mode === 'supabase'} />
        </>
      )}
      {bookRead && !empty && !adding && !opened && !mineWaits && (
      <div className="space-y-2">
        {/* On the sample the page's one main button loads your own file. On Mine, one quiet row keeps it in an account. */}
        {readOnly && <Action wide onClick={openImport}>Load your CommSec file</Action>}
        {onTour && !sampleBook && (
          <ListCard label="Keep these holdings">
            <PlainRow name="Create an account" second={comeAlong(savedHoldings.length)} href="/auth/signup" chevron />
          </ListCard>
        )}
        {alerts.line}
        {!pricesPending && unresolvedNames.length > 0 && (
          <div className="px-1 text-xs text-accent" data-testid="split-unclear">
            <p>Share count unclear after a split for {unresolvedNames.join(', ')}. Left out of value, cost and gain.</p>
            {unclearFix.lines.map((line) => <p key={line}>{line}</p>)}
            {unclearFix.needDate.map((symbol) => (
              <HandsOver key={symbol} to="purchase-date" symbol={symbol}>
                <TextAction href={ADD_PURCHASE_DATE_HREF} label={unclearFix.needDate.length > 1 ? `Add purchase date for ${symbol}` : 'Add purchase date'} ariaLabel={`Add purchase date for ${symbol}`} />
              </HandsOver>
            ))}
          </div>
        )}
        {notPriced && <p className="px-1 text-xs text-accent">{notPriced} - left out of value, cost and P/L.</p>}
        {noCost && !pricesPending && <p className="px-1 text-xs text-accent">{noCost}</p>}
      </div>
      )}

      {/* A small chart for each holding (portfolio-v3.html, 1c), on the first card's period. Kept in place under an opened
          holding, so Back finds the chart it came from. */}
      {bookRead && !empty && !adding && !sampleBook && !pricesPending && !mineWaits && (
        <div hidden={Boolean(opened)}>
          <HoldingTilesCard
            holdings={holdings}
            span={period ?? firstSpan(holdings)}
            moveOf={sessionMove}
            whenOf={(holding) => dayOfMove(moveSource(holding))}
            pricedOn={(holding) => heldSession(holding)}
            companyOf={(symbol) => companies.get(symbol)}
            hrefOf={(holding) => (openState(holding) === 'scanned' ? `/tickers/${holding.symbol}` : undefined)}
            onOpen={phone ? (holding) => openHolding(keyOf(holding)) : undefined}
            keyOf={keyOf}
          />
        </div>
      )}

      {/* What moved the day, over the holdings it moved (chart-waterfall-v3.html). Real figures only, so never a sample book. */}
      {bookRead && !empty && !adding && !opened && !sampleBook && !pricesPending && !mineWaits && <DayStepsCard days={days} ask={(card, pushes) => askYourDay(data, card, pushes, (symbol) => (moves.has(symbol) ? moveDayWords([moves.get(symbol)!]) : null))} />}

      {/* Then the same holdings by size (chart-heat-map-v3.html). Look around's sample is priced on the day's real prices, so it is drawn too, in its own words. */}
      {bookRead && !empty && !adding && !opened && (!sampleBook || readOnly) && !mineWaits && (pricesPending ? <HoldingsMapPending names={uniqueNames(holdings).length} /> : (
        <HoldingsMapCard
          sample={readOnly}
          holdings={holdings}
          read={heldMap}
          day={mapDay}
          whenOf={(holding) => dayOfMove(moveSource(holding))}
          hrefOf={(holding) => (openState(holding) === 'retired' ? undefined : stockPage(holding.symbol))}
          onOpen={phone ? (holding) => openHolding(keyOf(holding)) : undefined}
          onRest={showList}
          source={eachDay ?? `Prices: ${from}`}
        />
      ))}

      {/* Facts about your own holdings (portfolio-v3.html, frame 1d). A sample is nobody's, so nothing in it needs a look. */}
      {bookRead && !empty && !adding && !opened && !sampleBook && !mineWaits && !pricesPending && (
        <NeedsALookCard
          holdings={holdings}
          calendar={calendar}
          reader={{ place: soloMode ? 'solo' : onDevice ? 'visitor' : 'account', mode: data.mode, signals: data.signals, maxPositionPct: limits ? limits.maxPositionPct : sizeLimit.own ? sizeLimit.pct : null, riskComfort: limits?.riskComfort, limitsUnread: data.mode === 'supabase' && !onDevice && limits === null, unavailable: data.unavailable, fx: data.fx, baseCurrency }}
          onDevice={onDevice}
          hrefOf={(holding) => (openState(holding) === 'retired' ? undefined : `/tickers/${holding.symbol}`)}
          onOpen={phone ? (holding) => openHolding(keyOf(holding)) : undefined}
          onRest={showList}
        />
      )}

      {/* What the holdings paid last year, a year on (portfolio-v3.html, frame 1e). */}
      {showDividends && bookRead && !empty && !adding && !opened && !sampleBook && !mineWaits && !pricesPending && (
        <DividendsComingCard holdings={holdings} account={data.mode === 'supabase'} {...inTotal} />
      )}

      {/* The holdings take the full width; the forms sit in a row underneath, reached by Add holding. */}
      <section className={opened ? 'hidden' : 'grid gap-[12px]'}>
        {bookRead && !empty && !adding && !opened && !mineWaits && (
        <div tabIndex={-1} data-holdings-list className="overflow-hidden rounded-panel border border-line bg-panel focus:outline-none">
          <div className={`flex flex-wrap items-start justify-between gap-3 border-b border-line px-3 py-3 ${simple ? 'hidden' : 'max-md:hidden'}`}>
            <div className="min-w-0 flex-1 basis-64">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">{readOnly ? 'Sample holdings' : 'Portfolio holdings'}</h2>
            {/* Provenance copy matches the mode - Solo rows are computed on-device, not
                middleware overlay outputs (2026-08-14 audit). */}
            <p className="mt-1 font-mono text-xs text-ink-3">
              {data.mode === 'supabase'
                ? 'Values, risk and next step are worked out by the Lyra engine, not on this screen.'
                : 'Values, risk states, and action states are computed on this device from the latest market snapshot, using the same engine rules.'}
            </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {startShort && holdings.length > 0 && (
                <button
                  type="button"
                  aria-pressed={moreColumns}
                  onClick={() => setMoreColumns(!moreColumns)}
                  className={`hidden min-h-11 shrink-0 items-center gap-2 rounded-cell border px-3 text-small transition md:flex ${moreColumns ? 'border-accent bg-accent-tint/80 text-accent' : 'border-line-strong bg-panel text-ink-2 hover:text-ink'}`}
                >
                  {moreColumns ? 'Show fewer columns' : `Show ${shortHidden} more columns`}
                </button>
              )}
              {holdings.length > 0 && !startShort && <AllColumnsButton all={allColumns} onChange={setAllColumns} hidden={hiddenColumns(COLUMN_FROMS, tableBoxRem)} />}
            </div>
          </div>

          {removeError && (
            <p className="border-b border-negative/40 bg-negative/10 px-3 py-2 font-mono text-xs text-negative">
              {removeError}
            </p>
          )}

            <>
              {/* relative: keeps the header's screen-reader label inside this scroll box, not past the page edge */}
              <div ref={tableBox} className={FIT_BOX}>
              <div data-view="table" className={`relative ${simple ? 'hidden' : TABLE_FROM} overflow-x-auto`}>
                <table className={`w-full table-fixed text-left text-xs ${showAll ? 'min-w-[108rem]' : ''}`}>
                  <thead className="bg-chrome font-mono uppercase text-ink-3">
                    <tr>
                      <TableHeading label="Ticker" help="Holding symbol. Opens the name page." className={`${head('ticker')} ${FIXED_KEY_HEAD}`} sortKey="ticker" sort={tableSort} onSort={toggleTableSort} />
                      <TableHeading label="Your plan" help="Your saved price or setup plan for this holding." className={head('plan')} />
                      <TableHeading label="Weight" help="Share of this book; when currencies cannot be combined, the currency group is named in the row." className={head('weight')} />
                      <TableHeading label="Qty" help="Shares held, including fractional shares." className={head('qty')} sortKey="qty" sort={tableSort} onSort={toggleTableSort} />
                      <TableHeading label="Avg Price" help="Saved average cost per share in the holding's currency; a dash means no cost was saved." className={head('avg')} />
                      <TableHeading label="Current" help="Latest usable price in the holding's currency, with its source date below." className={head('current')} />
                      <TableHeading label="Market Value" help="Shares times current price, in the holding's currency." className={head('value')} />
                      {/* The gain or loss is the figure people look for first, so it sits beside the value. */}
                      <TableHeading label="Unrealised P/L" help="Gain or loss against saved cost before tax. Sorts by the raw percentage, not formatted money; missing or split-unchecked gain stays last." className={head('pnl')} sortKey="pnl" sort={tableSort} onSort={toggleTableSort} />
                      <TableHeading label="Held" help="Time since your saved purchase date; unknown dates sort last. The tax date is general information, not advice." className={head('held')} sortKey="held" sort={tableSort} onSort={toggleTableSort} />
                      <TableHeading label="Signal" help="Latest setup score and status for scanned names; unscanned names sort last." className={head('signal')} sortKey="signal" sort={tableSort} onSort={toggleTableSort} />
                      <TableHeading label="RSI" help="Relative strength index from the latest scan; 0 to 100." className={head('rsi')} />
                      <TableHeading label="MACD" help="Latest MACD trend state from the scan." className={head('macd')} />
                      <TableHeading label="Risk" help="Latest risk state from the scan." className={head('risk')} />
                      <TableHeading label="Action" help="Lyra's suggested scan action, separate from your own plan." className={head('action')} />
                      <th scope="col" aria-description="Remove this holding from your book; the action can be undone." title="Remove a holding" className={`${head('remove')} text-right ${FIXED_ACTION_HEAD}`}><span className="sr-only">Remove</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {tableHoldings.map((holding) => (
                      <tr className="font-mono text-ink-title hover:bg-line/30" key={keyOf(holding)}>
                        <td className={`px-3 py-2 font-semibold text-ink ${FIXED_KEY_CELL}`}>
                          <Link prefetch={false} href={`/tickers/${holding.symbol}`} className="inline-flex min-h-7 items-center gap-1.5 [@media(pointer:coarse)]:min-h-11">
                            <TickerLogo symbol={holding.symbol} size={16} />
                            {holding.symbol} <ArrowUpRight size={11} />
                          </Link>
                          {!readOnly && alerts.bell(holding.symbol)}
                          {holding.splitNote && <p className="mt-1 max-w-xs whitespace-normal font-sans text-xs font-normal leading-4 text-ink-3" data-testid="split-note">{holding.splitNote}</p>}
                        </td>
                        <td className="px-3 py-2 text-ink-2">
                          {/* The plan cell opens the holding's plan: with no plans section, this is where a wide screen writes one. */}
                          {readOnly ? '-' : planRead.state === 'loading' ? (
                            statusFor(holding).text
                          ) : (
                            <button
                              type="button"
                              aria-label={`${statusFor(holding).text}. Open your plan for ${holding.symbol}`}
                              onClick={() => openPlan(holding.symbol)}
                              className={`inline-flex min-h-7 items-center rounded-cell text-left underline-offset-2 hover:underline [@media(pointer:coarse)]:min-h-11 ${statusFor(holding).due ? 'font-semibold text-accent underline hover:brightness-110' : ''}`}
                            >
                              {statusFor(holding).text}
                            </button>
                          )}
                        </td>
                        <td className={cell('weight')}>{weightText(holding)}</td>
                        <td className={cell('qty')}>{formatQuantity(holding.quantity)}</td>
                        <td className={cell('avg')}>{hasCost(holding) ? formatSharePrice(holding.averagePrice, currencyOf(holding)) : '-'}</td>
                        <td className={cell('current')}>
                          {formatSharePrice(holding.currentPrice, currencyOf(holding))}
                          {Number.isFinite(holding.currentPrice) && <PriceAsOf stamp={holding.priceAsOf} symbol={holding.symbol} sessionDate={holding.priceSessionDate} priceDay={holding.priceBarDay} priceFinal={holding.priceFinal} source={holding.priceSource} className="block" />}
                        </td>
                        <td className="px-3 py-2">
                          {splitUnresolved(holding) ? 'Share count unclear' : formatSharePrice(holding.marketValue, currencyOf(holding))}
                          {/* Without the price column, the value carries the price's date. */}
                          {shown('current') === 'hidden' && Number.isFinite(holding.currentPrice) && <PriceAsOf stamp={holding.priceAsOf} symbol={holding.symbol} sessionDate={holding.priceSessionDate} priceDay={holding.priceBarDay} priceFinal={holding.priceFinal} source={holding.priceSource} className="block" />}
                        </td>
                        <td className={`px-3 py-2 ${gainTone(holding)}`}>
                          {hasCost(holding) ? `${formatSharePrice(holding.unrealisedPnl, currencyOf(holding))} / ${formatPercent(holding.unrealisedPnlPercent)}${splitCaveat(holding)}` : NO_COST}
                        </td>
                        <td className={cell('held')}>
                          {(() => {
                            const cgt = readOnly ? null : cgtStatusFor(holding.purchaseDate, todayIso);
                            if (!cgt) return <span className="text-ink-dim">-</span>;
                            const words = startShort ? cgtWords(cgt) : null;
                            return (
                              <>
                                <span
                                  className={`inline-block rounded border px-1.5 py-0.5 text-xs uppercase tracking-[0.08em] ${cgtBadgeClass(cgt.state)}`}
                                  title={`${cgtRuleLines(holding.purchaseDate ?? todayIso).join(' ')} Date maths from your records. General information, not tax advice. ${CGT_SOURCE}`}
                                >
                                  {cgt.label}
                                </span>
                                {words && <span data-cgt-words className="mt-1 block whitespace-normal font-sans text-xs leading-snug text-ink-3">{words}</span>}
                              </>
                            );
                          })()}
                        </td>
                        {/* Unscanned Solo holdings have no engine read - a placeholder 0
                            renders as a measured value (RSI 0.0 = extreme oversold), so
                            those rows say "not scanned" instead (2026-08-11 audit). */}
                        {holding.scanned === false ? (
                          <>
                            <td className={`${cell('signal')} text-ink-dim`}>- <span className="text-xs">{holding.retired ? `${endedListing(holding.symbol)?.short ?? 'no longer covered'}, not priced` : 'not scanned, price only'}</span></td>
                            <td className={`${cell('rsi')} text-ink-dim`}>-</td>
                          </>
                        ) : (
                          <>
                            <td className={cell('signal')}>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span>{isKnown(holding.signalScore) ? <>{holding.signalScore}{holding.changeLeftOut ? null : <> <span className={toneClass(holding.scoreDelta)}>{changeText(holding.scoreDelta, holding.signalScore)}</span></>}</> : NO_SCORE_YET}</span>
                                <StatusBadge status={holding.signalStatus} />
                                {holding.hourlyScore && isKnown(holding.signalScore) ? <HourlyBarsMark /> : null}
                              </div>
                            </td>
                            <td className={cell('rsi')}>{formatNumber(holding.rsi)}</td>
                          </>
                        )}
                        <td className={cell('macd')}>{holding.macdState}</td>
                        <td className={cell('risk')}>{holding.riskState.replaceAll('_', ' ')}</td>
                        <td className={`${cell('action')} text-accent`}>{holding.scanned === false ? '-' : holding.suggestedAction}</td>
                        <td className={`px-2 py-2 text-right ${FIXED_ACTION_CELL}`}>
                          {!readOnly && <button
                            type="button"
                            onClick={() => handleRemove(holding)}
                            disabled={removing === holding.symbol}
                            title={`Remove ${holding.symbol} from your book`}
                            aria-label={`Remove ${holding.symbol}`}
                            className="inline-grid h-11 w-11 place-items-center rounded-cell text-ink-dim transition hover:bg-negative/10 hover:text-negative disabled:opacity-40"
                          >
                            <Trash2 size={14} />
                          </button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {/* The Signal column is the score. The short view has no such column, so no line. */}
                {!firstView && holdings.some((holding) => holding.scanned !== false) && <ScoreLabel className="px-3" />}
                {!firstView && scoredTo && <p className="px-3 pt-1 text-xs text-ink-3" data-score-day>{scoredTo}.</p>}
              </div>

              <ul data-view="list" className={`px-[16px] ${simple ? '' : LIST_UNTIL}`}>
                {holdings.map((holding) => {
                  const plan = statusFor(holding);
                  // Plans, tax dates and trades are the reader's own, so none is drawn on the sample.
                  const tag = readOnly ? null : planTag(planRead, holding.symbol, currencyOf(holding), todayIso, splitHistory(holding.symbol));
                  const hasPlan = !readOnly && planRead.state === 'ready' && planRead.plans.has(holding.symbol);
                  const flagged = isFlagged(holding);
                  const cgt = cgtStatusFor(holding.purchaseDate, todayIso);
                  const words = cgt && !readOnly ? cgtWords(cgt) : null;
                  const priced = !waitingFor(holding) && !splitUnresolved(holding);
                  const weight = rowWeightText(holding);
                  const planLabel = hasPlan ? 'Edit plan' : planRead.state === 'ready' ? 'Add plan' : 'Your plan';
                  const dayMove = sessionMove(holding);
                  const worthLines = openedWorth(holding, dayMove);
                  const facts: Fact[] = [];
                  if (waitingFor(holding)) facts.push({ text: 'Reading price', tone: 'muted' });
                  else {
                    if (splitUnresolved(holding)) facts.push({ text: 'Share count unclear', tone: 'muted' });
                    // A weight with no figure behind it (a share count still unclear) is left out, not drawn as "-".
                    if (holding.splitCheck || Number.isFinite(holding.currencyWeight ?? Number.NaN) || Number.isFinite(holding.portfolioWeight)) facts.push({ text: weight, tone: 'muted' });
                    if (!hasCost(holding)) facts.push({ text: NO_COST, tone: 'muted' });
                    else if (!Number.isFinite(holding.unrealisedPnlPercent)) facts.push({ text: 'gain not read yet', tone: 'muted' });
                    else {
                      // Grey like its share of the book, as the render draws the line: the sign says which way.
                      const move = holding.splitCheck ? 0 : holding.unrealisedPnl;
                      facts.push({ text: `${move > 0 ? '+' : ''}${formatPercent(holding.unrealisedPnlPercent)} since bought${splitCaveat(holding)}`, tone: 'muted' });
                    }
                    if (holding.retired) facts.push({ text: `${endedListing(holding.symbol)?.short ?? 'no longer covered'}, not priced`, tone: 'muted' });
                  }
                  return (
                    <TickerRow
                      key={keyOf(holding)}
                      symbol={holding.symbol}
                      company={nameLines(holding.symbol)}
                      href={phone ? undefined : `/tickers/${holding.symbol}`}
                      prefetch={false}
                      value={priced ? formatWholeMoney(holding.marketValue, currencyOf(holding)) : undefined}
                      sub={dayMove === null ? undefined : placed(holding, dayMove).text}
                      subTone={dayMove === null ? undefined : placed(holding, dayMove).tone}
                      // null, not left out: the row then keeps one layout with a bell and without.
                      bell={readOnly ? null : alerts.bell(holding.symbol) ?? null}
                      facts={facts}
                      below={
                        <>
                          {phone && <OpenHoldingButton symbol={holding.symbol} holdingKey={keyOf(holding)} onOpen={openHolding} />}
                          {/* When the prices do not share one close there is no single day under the list, so each row says its own,
                              on a laptop as on a phone (trace-back row 47). */}
                          {!closeDay && priced && Number.isFinite(holding.currentPrice) && (
                            <PriceAsOf stamp={holding.priceAsOf} symbol={holding.symbol} sessionDate={holding.priceSessionDate} priceDay={holding.priceBarDay} priceFinal={holding.priceFinal} source={holding.priceSource} className="mt-1 block" />
                          )}
                          {(tag || flagged) && (
                            <div className="mt-[6px] flex flex-wrap items-center gap-2">
                              {tag && <Tag kind={tag.kind}>{tag.text}</Tag>}
                              {flagged && <Tag kind="caution">{RISK_READ[holding.riskState]}</Tag>}
                            </div>
                          )}
                          {holding.splitNote && !holding.splitUnclear && <p className="mt-1 text-sm leading-5 text-ink-3" data-split-short>{splitSince}</p>}
                        </>
                      }
                      opened={phone ? undefined : (
                        <>
                          {worthLines.map(([label, value]) => <KeyValueLine key={label} label={label} value={value} />)}
                          {lotWords(holding) && <p className="text-ink-3" data-lot-words>{lotWords(holding)}</p>}
                          {Number.isFinite(holding.currentPrice) && (
                            <PriceAsOf stamp={holding.priceAsOf} symbol={holding.symbol} sessionDate={holding.priceSessionDate} priceDay={holding.priceBarDay} priceFinal={holding.priceFinal} source={holding.priceSource} className="block" />
                          )}
                          {flagged && holding.explanation.riskNotes[0] && <p>{holding.explanation.riskNotes[0]}</p>}
                          {(hasPlan || (!readOnly && planRead.state === 'unreadable')) && <p className={plan.due ? 'text-accent' : undefined}>{plan.text}</p>}
                          {holding.splitNote && <p className="text-ink-3" data-testid="split-note">{holding.splitNote}</p>}
                          {words && <p data-cgt-words className="text-ink-3">{words}</p>}
                          {!holding.retired && holding.scanned === false && <p className="text-ink-3">priced, not scored</p>}
                          {!readOnly && <HoldingTrades symbol={holding.symbol} read={tradeRead} />}
                          {/* Quiet: Add holding is the page's one primary. Capped so it does not stretch across a 1280 card. */}
                          {openState(holding) === 'scanned'
                            ? <Action quiet wide className="md:max-w-[320px]" href={`/tickers/${holding.symbol}`}>Open {holding.symbol}</Action>
                            : noOpenWords(holding) && <p className="text-ink-3">{noOpenWords(holding)}</p>}
                          {!readOnly && <RowActions>
                            <TextAction ariaLabel={`${planLabel} for ${holding.symbol}`} label={planLabel} onClick={() => openPlan(holding.symbol)} />
                            {soloMode ? <TextAction ariaLabel={`Log a trade in ${holding.symbol}`} label="Log a trade" onClick={() => setLogFor(holding.symbol)} /> : (
                              // An account's trades are logged on the trade log page, which opens its form on this name.
                              <HandsOver to="trade" symbol={holding.symbol} className="inline-flex">
                                <TextAction href="/trades" label="Log a trade" ariaLabel={`Log a trade in ${holding.symbol}`} />
                              </HandsOver>
                            )}
                            <HandsOver to="edit-holding" symbol={holding.symbol} className="inline-flex">
                              <TextAction href="/holdings" label="Edit" />
                            </HandsOver>
                            <TextAction label="Remove" ariaLabel={`Remove ${holding.symbol}`} danger disabled={removing === holding.symbol} onClick={() => handleRemove(holding)} />
                          </RowActions>}
                        </>
                      )}
                    />
                  );
                })}
              </ul>
              </div>
            </>
        </div>
        )}

        {bookRead && !empty && !adding && !opened && !mineReading && <Action wide quiet={alerts.sheetOpen || logFor !== null || readOnly} onClick={() => setAdding(true)}>Add holding</Action>}
        <section id="add-holding" className={`scroll-mt-24 ${adding ? '' : 'hidden'}`}>
          <fieldset disabled={importSaving} className="min-w-0">
            <AddHoldingForm onAdded={closeAdd} quiet={importOpen} />
          </fieldset>
          {adding && (
            <>
              <button
                type="button"
                aria-expanded={importOpen}
                aria-controls="portfolio-import"
                disabled={importSaving}
                onClick={() => setImportOpen((open) => !open)}
                className="mx-auto mt-[12px] flex min-h-11 items-center text-sub font-medium text-blue-info hover:underline"
              >
                Import from a broker
              </button>
              <div id="portfolio-import" data-card="import" hidden={!importOpen} className="mt-[12px]">
                {/* A file is checked against what the visitor holds: never against the sample book. */}
                <ImportHoldings held={sampleBook ? savedHoldings : holdings} onSaving={setImportSaving} onView={() => closeAdd()} />
              </div>
            </>
          )}
        </section>
      </section>
      {soloMode && (
        <Sheet open={logFor !== null} title="Log a trade" onClose={() => { if (!logSaving) setLogFor(null); }}>
          {logFor && (
            <LogTradeForm
              key={logFor}
              symbol={logFor}
              names={{ [logFor]: nameLines(logFor) ?? '' }}
              onBusy={setLogSaving}
              onLogged={() => {
                setLoggedIn(logFor);
                setLogFor(null);
              }}
            />
          )}
        </Sheet>
      )}
      {loggedIn && (
        <p role="status" className="px-1 text-sm text-ink-2">
          Trade logged in {loggedIn}, in your <Link href="/trades" className={`text-blue-info underline underline-offset-2 ${TAP_INLINE}`}>trade log</Link>
        </p>
      )}
      {/* The plans are read here for every row's tag, and shown only for the holding a row asks about. */}
      {bookRead && holdings.length > 0 && (
        <div data-card="plans" hidden={!opened && (!planFor || adding)} className="space-y-2 empty:hidden">
          <HoldingPlans
            only={planFor}
            sheet={opened ? { symbol: opened.symbol, title: `Your plan for ${companies.get(opened.symbol) ?? opened.symbol}`, onClose: closePlan } : null}
            openRequest={planRequest}
            splitHistory={splitHistory}
            holdings={holdings}
            solo={soloMode}
            todayIso={todayIso}
            onRead={setPlanRead}
          />
          {!opened && <Action quiet onClick={closePlan}>Done</Action>}
        </div>
      )}
      {bookRead && !empty && !adding && !opened && !sampleBook && !mineWaits && <CompanyHealthCard holdings={holdings} hrefOf={stockPage} />}
      {bookRead && holdings.length > 0 && !adding && !opened && !mineWaits && (
        <ListCard title="Look closer">
          <PlainRow name="Every holding as a list" second="Shares, cost and gain" icon={ListChecks} chevron onClick={showList} />
          <NewOrLasting symbols={uniqueNames(holdings)} />
          {/* The whole-book view counts only priced holdings, so it waits for the prices too. The book's
              counts, cost and scan timeframe are one tap deeper here (they were a row of their own). */}
          {/* This and the trade check are about the reader's own holdings: look-around-v3.html has neither on the sample. */}
          {!pricesPending && !readOnly && (
            <OpeningRow name="How your book is split" icon={PieChart} chevron="right">
              <PortfolioFrame holdings={holdings} account={data.mode === 'supabase'} salesKept={salesKept} base={baseCurrency} />
              {/* A phone gets one stat to a row (label left, figure right, never cut); from a tablet up, tiles. */}
              <dl data-book-stats className="mt-3 grid grid-cols-1 gap-1 md:grid-cols-3">
                {stats.map(([label, value, tone]) => (
                  <div className="flex items-baseline justify-between gap-3 md:block" key={label}>
                    <dt className="shrink-0 text-sm text-ink-3">{label}</dt>
                    <dd className={`numeric min-w-0 text-right font-mono text-base font-semibold [overflow-wrap:anywhere] md:text-left ${tone}`}>{value}</dd>
                  </div>
                ))}
              </dl>
              {convertedTotal?.rateNote && <p data-gain-rate className="mt-2 text-xs leading-5 text-ink-2">{convertedTotal.rateNote}</p>}
            </OpeningRow>
          )}
          {!readOnly && <PlainRow name="Index fund or stocks" second="The same money in a fund" icon={Layers} chevron href="/portfolio/index-or-stocks" />}
          {!pricesPending && !readOnly && <TradeCheckRow holdings={holdings} base={baseCurrency === 'USD' ? 'USD' : 'AUD'} limit={sizeLimit} />}
          {showDividends && (
            <OpeningRow name="Dividends" icon={Coins} group="discover" chevron="right">
              <DividendsPanel data={{ mode: data.mode, portfolio: holdings }} />
            </OpeningRow>
          )}
          {salesKept && !readOnly && <SoldSharesRow />}
        </ListCard>
      )}
      <div className="px-1" data-portfolio-source>
        {keptHere && !adding && !opened && <p className="text-xs leading-relaxed text-ink-3">Kept on this device, not in an account.</p>}
        <SourceLine words={adding ? 'Fees, date and a note are behind More.' : opened ? openedSource(opened) : `${sourceWords}.`} href={howItWorks('watchlistPortfolio')} />
      </div>
      {alerts.sheet}
    </div>
    </>
  );
}
