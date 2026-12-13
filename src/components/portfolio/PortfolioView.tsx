'use client';

import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { localDayIso } from '@/lib/local-day';
import { deviceTimezone } from '@/lib/timezone';
import { costBasisText } from '@/lib/cost-basis';
import { DividendsPanel } from '@/components/portfolio/DividendsPanel';
import { bookOf, bookTotals, isPriced, totalsByCurrency, unpricedNote, weightText, NO_COST, hasCost, gainTone, splitCaveat, noGainWords, gainNotes, type CurrencyTotal } from '@/lib/portfolio-totals';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowUpRight, Briefcase, Plus, Trash2 } from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { AddHoldingForm } from '@/components/portfolio/AddHoldingForm';
import { ImportHoldings } from '@/components/portfolio/ImportHoldings';
import { HoldingPlans } from '@/components/portfolio/HoldingPlans';
import { planStatus, type PlanRead } from '@/lib/holding-plans';
import { PortfolioFrame } from '@/components/portfolio/PortfolioFrame';
import { TickerLogo } from '@/components/TickerLogo';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { formatCurrency, formatNumber, formatPercent, formatSignedNumber, formatShares, toneClass, scanTimeframe } from '@/lib/format';
import { cgtBadgeClass, cgtStatusFor } from '@/lib/cgt';
import { loadLocalHoldings, removeLocalHolding, PORTFOLIO_CHANGED_EVENT, type LocalHolding } from '@/lib/local-portfolio';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { useDeviceCurrency } from '@/lib/use-device-currency';
import { useSoloPricesReading } from '@/lib/solo-prices-reading';
import { EmptyState } from '@/components/phone/EmptyState';
import { SKELETON } from '@/components/phone/Figure';
import { useSplitHistory } from '@/lib/use-split-history';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { AllColumnsButton, FIT_BOX, LIST_UNTIL, TABLE_FROM, hiddenColumns, showFrom, useAllColumns, useBoxRem, FIXED_KEY_HEAD, FIXED_KEY_CELL, FIXED_ACTION_HEAD, FIXED_ACTION_CELL, type ShowFrom } from '@/components/tables/fit';
import { TableHeading, sortedTableRows, useTableSort } from '@/components/tables/heading';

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
 * The capital gains tax date in words a reader sees without hovering (row 419): the discount date
 * passed, or how many days until it. Date maths from the reader's own purchase date, not tax advice.
 */
export function cgtWords(cgt: { state: 'eligible' | 'approaching' | 'building'; daysToAnniversary: number }): string | null {
  if (cgt.state === 'eligible') return 'Held over 12 months: past the date for the capital gains tax discount.';
  if (cgt.state === 'approaching') {
    return `Held 12 months in ${cgt.daysToAnniversary} day${cgt.daysToAnniversary === 1 ? '' : 's'}: the date for the capital gains tax discount.`;
  }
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
const sameHolding = (a: PortfolioHolding, b: PortfolioHolding) => (a.id && b.id ? a.id === b.id : a.symbol === b.symbol);

export function PortfolioView({ data, firstView: startShort = false, showDividends = false }: { data: DashboardData; firstView?: boolean; showDividends?: boolean }) {
  const router = useRouter();
  const demo = data.generatedFrom !== 'supabase';
  // Prefer the explicit mode (audit V2) over re-deriving Solo from isSupabaseConfigured(): 'solo'
  // and 'supabase' are authoritative. Only the demo fallback (a no-keys or configured-but-erroring
  // deploy) still consults isSupabaseConfigured(), preserving existing behavior for that case.
  const soloMode =
    data.mode === 'solo' ? true : data.mode === 'supabase' ? false : !isSupabaseConfigured();
  const [book, setHoldings] = useState<PortfolioHolding[]>(data.portfolio);
  // A tapped Remove hides the holding for UNDO_MS and only then deletes it (row 617): one tap cannot empty the book.
  const [pending, setPending] = useState<PortfolioHolding | null>(null);
  const pendingRef = useRef<{ holding: PortfolioHolding; timer: ReturnType<typeof setTimeout> } | null>(null);
  const holdings = useMemo(() => (pending ? book.filter((h) => !sameHolding(h, pending)) : book), [book, pending]);
  // Solo's book lives in this browser, so there is nothing to show until it has been read.
  const [savedHoldings, setSavedHoldings] = useState<LocalHolding[]>([]);
  const [bookRead, setBookRead] = useState(!soloMode);
  const [planRequest, setPlanRequest] = useState<{ symbol: string; n: number } | null>(null);
  const [lastTrade, setLastTrade] = useState('-');
  const [removing, setRemoving] = useState<string | null>(null);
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
  const head = (name: ColumnName) => `px-3 py-2 ${COLUMNS[name][0]} ${shown(name)}`;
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
  const statusFor = (h: PortfolioHolding) => planStatus(planRead, h.symbol, h.currentPrice, h.currency, todayIso, splitHistory(h.symbol));

  const quotes = useSoloQuotes(data.signals, soloMode);
  const deviceCurrency = useDeviceCurrency(soloMode);

  useEffect(() => {
    function sync() {
      const local = loadLocalHoldings();
      if (soloMode) setSavedHoldings(local);
      // Solo's local book is authoritative even when it is empty. Falling back to the sample
      // portfolio after a user removes/undoes their final holding makes fictitious positions
      // reappear and then leak into the AI's answer.
      const activeHoldings = soloMode
        ? buildLocalPortfolioHoldings(local, data.signals, quotes, { awaitSplits: soloMode })
        : demo && local.length > 0
          ? buildLocalPortfolioHoldings(local, data.signals, quotes, { awaitSplits: soloMode })
          : data.portfolio;
      setHoldings(activeHoldings);
      const dates = activeHoldings.map((h) => h.purchaseDate).filter((d): d is string => Boolean(d)).sort();
      setLastTrade(dates.length ? formatShortDate(dates[dates.length - 1]) : '-');
      setBookRead(true);
    }
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
  }, [demo, soloMode, data.portfolio, data.signals, quotes]);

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
        setHoldings((prev) => prev.filter((h) => h.symbol !== holding.symbol));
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
  const converted = totals.length > 1 && data.fx ? bookOf({ ...data, baseCurrency: data.baseCurrency ?? deviceCurrency }, holdings.filter((holding) => !holding.splitUnclear)) : null;
  const together = converted;
  const splitUnresolved = (holding: PortfolioHolding) => !isPriced(holding) && Boolean(holding.splitUnclear);
  const unresolvedNames = holdings.filter(splitUnresolved).map((holding) => holding.symbol);
  const money = (pick: (t: CurrencyTotal) => number) =>
    totals.length === 0 ? formatCurrency(unresolvedNames.length ? Number.NaN : 0) : totals.map((t) => formatCurrency(pick(t), t.currency)).join(' + ');
  // A holding has no price until Solo's first read ends: say so, never "$0.00" or "not priced".
  const reading = useSoloPricesReading();
  const waitingFor = (h: PortfolioHolding) => soloMode && reading && !isPriced(h) && !h.retired;
  const pricesPending = holdings.some(waitingFor);
  const pendingSymbols = new Set(holdings.filter(waitingFor).map((holding) => holding.symbol));
  const pendingCosts = savedHoldings.filter((holding) => pendingSymbols.has(holding.symbol));
  const notPriced = pricesPending ? null : unpricedNote(holdings.filter((holding) => !splitUnresolved(holding)));
  // Strong, Risky and the scan timeframe describe scanned names; a book of price-only names has none.
  const anyScanned = holdings.some((h) => h.scanned !== false && !h.retired);
  const noCost = gainNotes(holdings);
  const doubted = holdings.some((h) => h.splitCheck);
  const dailyRisk = holdings.filter((h) => ['elevated_risk', 'invalidated', 'overextended'].includes(h.riskState)).length;
  const strongInHoldings = holdings.filter((h) => h.signalStatus === 'strong_setup').length;

  // Headline: what it is worth, then the change since purchase. One line per currency, never added.
  const convertedTotal = converted && converted.note?.startsWith('Includes') ? converted : null;
  // With the day's rate the gain is one figure in the account's currency, like the total above it.
  const gainLines: Array<CurrencyTotal & { pct: number }> = convertedTotal
    ? [{ ...convertedTotal, pct: convertedTotal.pnlPct }]
    : totals.map((t) => ({ ...t, pct: bookTotals(holdings, t.currency).pnlPct }));
  const sinceBought = gainLines.map((t) => {
    const pct = t.pct;
    const sign = t.pnl > 0 ? '+' : '';
    const known = Number.isFinite(t.pnl);
    return {
      currency: t.currency,
      known,
      tone: known && !doubted ? toneClass(t.pnl) : 'text-ink-3',
      text: known ? `${sign}${formatCurrency(t.pnl, t.currency)}${Number.isFinite(pct) ? ` (${sign}${formatPercent(pct)})` : ''}` : noGainWords(holdings),
    };
  });
  const gridStats: Array<[string, string, string]> = [
    ['Holdings', formatNumber(holdings.length, 0), 'text-ink'],
    ['Strong', formatNumber(strongInHoldings, 0), 'text-positive'],
    ['Risky', formatNumber(dailyRisk, 0), dailyRisk > 0 ? 'text-negative' : 'text-ink-3'],
    ['Cost basis', gainLines.length > 0 && gainLines.every((t) => !Number.isFinite(t.pnl)) ? noGainWords(holdings) : costBasisText(convertedTotal ? [convertedTotal] : totals, formatCurrency), 'text-ink-2'],
    ['Last trade', lastTrade, 'text-ink-2'],
    // Labelled by what it IS: the scan timeframe constant. The old 'Last scan' label
    // read as permanent freshness even with a dead scanner (2026-08-14 audit).
    ['Scan timeframe', scanTimeframe(data), 'text-ink-2'],
  ];
  const stats = gridStats.filter(([label]) => anyScanned || !['Strong', 'Risky', 'Scan timeframe'].includes(label));
  const empty = bookRead && holdings.length === 0;
  const readingPrices = (
    <span aria-busy className="flex items-center gap-2 font-sans text-sm font-normal text-ink-3">
      <span data-skeleton className={`block h-5 w-20 ${SKELETON}`} />
      Reading prices
    </span>
  );

  return (
    <div className="space-y-3 pb-28 xl:pb-6">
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

      {!bookRead && (
        <section className="terminal-panel rounded-cell p-3" aria-busy aria-label="Portfolio total">
          <span data-skeleton className={`block h-4 w-24 ${SKELETON}`} />
          <span data-skeleton className={`mt-2 block h-7 w-40 ${SKELETON}`} />
          <span className="sr-only">Loading your holdings</span>
        </section>
      )}
      {empty && (
        <>
          <h1 className="sr-only">Portfolio holdings</h1>
          <EmptyState
            icon={Briefcase}
            message="No holdings yet. Add one and Lyra shows what it is worth and where it stands against your plan."
            action={{ label: 'Add your first holding', href: '#add-holding' }}
          />
        </>
      )}
      {bookRead && !empty && (
      <div className="space-y-2">
        <div className={startShort ? 'grid grid-cols-1 gap-2 sm:grid-cols-2' : ''}>
        <section className="terminal-panel rounded-cell p-3" aria-label="Portfolio total">
          <p className="text-[12px] uppercase tracking-[0.12em] text-ink-3">Total value</p>
          <div className="numeric mt-0.5 min-h-8 break-words font-mono text-2xl font-semibold text-ink">{pricesPending ? readingPrices : money((t) => t.value)}</div>
          {pendingCosts.length > 0 && (
            <div className="mt-2 space-y-1 text-xs text-ink-2">
              <p>Saved cost as entered. Current value and gain are unavailable while prices load.</p>
              <ul>
                {pendingCosts.map((holding) => {
                  const amount = holding.quantity * holding.averageBuyPrice + (holding.brokerageFee ?? 0);
                  const currency = quotes[holding.symbol]?.currency ?? (holding.symbol.endsWith('.AX') ? 'AUD' : null);
                  const cost = holding.averageBuyPrice <= 0 || !Number.isFinite(amount) ? NO_COST
                    : currency ? formatCurrency(amount, currency) : `${formatNumber(amount, 2)} (currency unconfirmed)`;
                  return <li key={holding.symbol}>{holding.symbol}: {cost}</li>;
                })}
              </ul>
            </div>
          )}
          {!pricesPending && together && Number.isFinite(together.value) && (
            <p className="mt-0.5 text-[13px] text-ink-2" data-testid="book-together">
              Together <span className="numeric font-mono font-semibold">{formatCurrency(together.value, together.currency)}</span>
              {together.note ? ` - ${together.note}` : ''}
            </p>
          )}
          {!startShort && !pricesPending && sinceBought.map((line) => (
            <p key={line.currency} className="mt-0.5 text-[13px] text-ink-3">
              <span className={`numeric font-mono font-semibold ${line.tone}`}>{line.text}</span>{line.known ? ' since you bought' : ''}
              {sinceBought.length > 1 ? ` (${line.currency})` : ''}
            </p>
          ))}
        </section>
        {startShort && (
        <section className="terminal-panel rounded-cell p-3" aria-label="Gain since you bought">
          <p className="text-[12px] uppercase tracking-[0.12em] text-ink-3">Gain since you bought</p>
          {pricesPending ? readingPrices : sinceBought.length > 0 ? sinceBought.map((line) => (
            <p key={line.currency} className={`numeric mt-0.5 break-words font-mono text-2xl font-semibold ${line.tone}`}>
              {line.text}{sinceBought.length > 1 ? ` (${line.currency})` : ''}
            </p>
          )) : <p className="mt-0.5 text-sm text-ink-2">{noGainWords(holdings)}</p>}
          {!pricesPending && sinceBought.some((line) => line.known) && (
            <p data-gain-gloss className="mt-1 text-xs text-ink-3">
              That is the gain or loss on the {costBasisText(totals.filter((t) => Number.isFinite(t.pnl)), formatCurrency)} you paid, if you
              sold today, before tax. Prices only, no dividends.
            </p>
          )}
        </section>
        )}
        </div>
        {!pricesPending && unresolvedNames.length > 0 && (
          <p className="px-1 text-xs text-accent">Share count unclear after a split for {unresolvedNames.join(', ')}. Left out of value, cost and gain.</p>
        )}
        {notPriced && <p className="px-1 font-mono text-[11px] max-md:text-xs text-accent">{notPriced} - left out of value, cost and P/L.</p>}
        {noCost && !pricesPending && <p className="px-1 font-mono text-[11px] max-md:text-xs text-accent">{noCost}</p>}
        {holdings.some((h) => h.splitNote) && !pricesPending && (
          <p className="px-1 text-[11px] max-md:text-xs text-ink-3" data-testid="split-footnote">
            {"Cost basis, Avg Price and gain use each holding's shares and price as the note on its row says: counted in today's shares, used as saved, or left out when Lyra cannot tell."}
          </p>
        )}
        {/* A phone gets one stat to a row (label left, figure right, never cut); from a tablet up, tiles. */}
        {(() => {
          const statGrid = (
        <dl className="grid grid-cols-1 gap-1.5 md:grid-cols-3">
          {stats.map(([label, value, tone]) => (
            <div className="terminal-panel flex items-baseline justify-between gap-3 rounded-cell px-3 py-2.5 md:block md:p-2" key={label}>
              <dt className="shrink-0 text-xs uppercase tracking-[0.12em] text-ink-3">{label}</dt>
              <dd className={`numeric min-w-0 text-right font-mono text-base font-semibold [overflow-wrap:anywhere] md:mt-0.5 md:text-left ${label === 'Cost basis' ? '' : 'md:truncate'} ${tone}`}>
                {label === 'Cost basis' && pricesPending ? readingPrices : value}
              </dd>
            </div>
          ))}
        </dl>
          );
          // On the first view the counts, cost and scan details sit behind one disclosure.
          return startShort ? (
            <details data-more="book" className="group rounded-cell">
              <summary className="flex min-h-11 cursor-pointer list-none items-center px-1 text-xs font-semibold text-accent underline underline-offset-2 [&::-webkit-details-marker]:hidden">
                More about your book: holdings, cost and setups
              </summary>
              <div className="mt-1.5">{statGrid}</div>
            </details>
          ) : (
            statGrid
          );
        })()}
      </div>
      )}

      {/* The whole-book view counts only priced holdings, so it waits for the prices too. */}
      {bookRead && holdings.length > 0 && !pricesPending && <PortfolioFrame holdings={holdings} />}

      {/* The holdings take the full width; the forms sit in a row underneath, reached by Add holding. */}
      <section className="grid gap-3">
        {bookRead && !empty && (
        <div className="terminal-panel overflow-hidden rounded-panel">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-3 py-3">
            <div className="min-w-0 flex-1 basis-64">
            <h1 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Portfolio holdings</h1>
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
                  className={`hidden h-8 shrink-0 items-center gap-2 rounded-cell border px-2 text-[11px] transition md:flex ${moreColumns ? 'border-accent bg-accent-tint/80 text-accent' : 'border-line-strong bg-panel text-ink-2 hover:text-ink'}`}
                >
                  {moreColumns ? 'Show fewer columns' : `Show ${shortHidden} more columns`}
                </button>
              )}
              {holdings.length > 0 && !startShort && <AllColumnsButton all={allColumns} onChange={setAllColumns} hidden={hiddenColumns(COLUMN_FROMS, tableBoxRem)} />}
              {/* From a tablet up the form is below the whole table; on a phone it already follows the list. */}
              <a
                href="#add-holding"
                className="hidden h-8 items-center gap-1.5 rounded-cell border border-line-strong bg-panel px-2 text-[11px] max-md:text-xs font-semibold text-ink-title transition hover:border-accent hover:text-accent md:flex"
              >
                <Plus size={14} aria-hidden="true" />
                Add holding
              </a>
            </div>
          </div>

          {removeError && (
            <p className="border-b border-negative/40 bg-negative/10 px-3 py-2 font-mono text-[11px] max-md:text-xs text-negative">
              {removeError}
            </p>
          )}

            <>
              {soloMode && holdings.some((holding) => holding.scanned === false) && (
                <p className="border-b border-line px-3 py-2 font-mono text-[11px] text-ink-3">
                  Names outside Lyra&apos;s scan are priced but not scored on Solo. With an account, Lyra scores names you add
                  after a successful scan, when it can read their price history. Scheduled scans are attempted twice an hour;
                  the score shown uses daily bars and alerts use the scan&apos;s stored bars.
                </p>
              )}
              {/* relative: keeps the header's screen-reader label inside this scroll box, not past the page edge */}
              <div ref={tableBox} className={FIT_BOX}>
              <div data-view="table" className={`relative ${TABLE_FROM} overflow-x-auto`}>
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
                      <tr className="font-mono text-ink-title hover:bg-line/30" key={holding.id ?? holding.symbol}>
                        <td className={`px-3 py-2 font-semibold text-ink ${FIXED_KEY_CELL}`}>
                          <Link prefetch={false} href={`/tickers/${holding.symbol}`} className="inline-flex items-center gap-1.5">
                            <TickerLogo symbol={holding.symbol} size={16} />
                            {holding.symbol} <ArrowUpRight size={11} />
                          </Link>
                          {holding.splitNote && <p className="mt-1 max-w-xs whitespace-normal font-sans text-[11px] font-normal leading-4 text-ink-3" data-testid="split-note">{holding.splitNote}</p>}
                        </td>
                        <td className="px-3 py-2 text-ink-2">
                          {statusFor(holding).due ? (
                            <button
                              type="button"
                              aria-label={`${statusFor(holding).text}. Open your plan for ${holding.symbol}`}
                              onClick={() => setPlanRequest((last) => ({ symbol: holding.symbol, n: (last?.n ?? 0) + 1 }))}
                              className="rounded-cell text-left font-semibold text-accent underline underline-offset-2 hover:brightness-110"
                            >
                              {statusFor(holding).text}
                            </button>
                          ) : (
                            statusFor(holding).text
                          )}
                        </td>
                        <td className={cell('weight')}>{weightText(holding)}</td>
                        <td className={cell('qty')}>{formatQuantity(holding.quantity)}</td>
                        <td className={cell('avg')}>{hasCost(holding) ? formatCurrency(holding.averagePrice, holding.currency) : '-'}</td>
                        <td className={cell('current')}>
                          {formatCurrency(holding.currentPrice, holding.currency)}
                          {Number.isFinite(holding.currentPrice) && <PriceAsOf stamp={holding.priceAsOf} symbol={holding.symbol} sessionDate={holding.priceSessionDate} priceDay={holding.priceBarDay} priceFinal={holding.priceFinal} source={holding.priceSource} className="block" />}
                        </td>
                        <td className="px-3 py-2">
                          {splitUnresolved(holding) ? 'Share count unclear' : formatCurrency(holding.marketValue, holding.currency)}
                          {/* Without the price column, the value carries the price's date. */}
                          {shown('current') === 'hidden' && Number.isFinite(holding.currentPrice) && <PriceAsOf stamp={holding.priceAsOf} symbol={holding.symbol} sessionDate={holding.priceSessionDate} priceDay={holding.priceBarDay} priceFinal={holding.priceFinal} source={holding.priceSource} className="block" />}
                        </td>
                        <td className={`px-3 py-2 ${gainTone(holding)}`}>
                          {hasCost(holding) ? `${formatCurrency(holding.unrealisedPnl, holding.currency)} / ${formatPercent(holding.unrealisedPnlPercent)}${splitCaveat(holding)}` : NO_COST}
                        </td>
                        <td className={cell('held')}>
                          {(() => {
                            const cgt = cgtStatusFor(holding.purchaseDate, todayIso);
                            if (!cgt) return <span className="text-ink-dim">-</span>;
                            const words = startShort ? cgtWords(cgt) : null;
                            return (
                              <>
                                <span
                                  className={`inline-block rounded border px-1.5 py-0.5 text-[10px] max-md:text-xs uppercase tracking-[0.08em] ${cgtBadgeClass(cgt.state)}`}
                                  title="Australian CGT applies a 50% discount to gains on assets held over 12 months. Date math from your records. General information, not tax advice."
                                >
                                  {cgt.label}
                                </span>
                                {words && <span data-cgt-words className="mt-1 block whitespace-normal font-sans text-[11px] leading-snug text-ink-3">{words}</span>}
                              </>
                            );
                          })()}
                        </td>
                        {/* Unscanned Solo holdings have no engine read - a placeholder 0
                            renders as a measured value (RSI 0.0 = extreme oversold), so
                            those rows say "not scanned" instead (2026-08-11 audit). */}
                        {holding.scanned === false ? (
                          <>
                            <td className={`${cell('signal')} text-ink-dim`}>- <span className="text-[10px] max-md:text-xs">{holding.retired ? 'no longer covered, not priced' : 'not scanned, price only'}</span></td>
                            <td className={`${cell('rsi')} text-ink-dim`}>-</td>
                          </>
                        ) : (
                          <>
                            <td className={cell('signal')}>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span>{holding.signalScore} <span className={toneClass(holding.scoreDelta)}>{formatSignedNumber(holding.scoreDelta, 0)}</span></span>
                                <StatusBadge status={holding.signalStatus} />
                              </div>
                            </td>
                            <td className={cell('rsi')}>{formatNumber(holding.rsi)}</td>
                          </>
                        )}
                        <td className={cell('macd')}>{holding.macdState}</td>
                        <td className={cell('risk')}>{holding.riskState.replaceAll('_', ' ')}</td>
                        <td className={`${cell('action')} text-accent`}>{holding.scanned === false ? '-' : holding.suggestedAction}</td>
                        <td className={`px-2 py-2 text-right ${FIXED_ACTION_CELL}`}>
                          <button
                            type="button"
                            onClick={() => handleRemove(holding)}
                            disabled={removing === holding.symbol}
                            title={`Remove ${holding.symbol} from your book`}
                            aria-label={`Remove ${holding.symbol}`}
                            className="inline-grid h-8 w-8 place-items-center rounded-cell text-ink-dim transition hover:bg-negative/10 hover:text-negative disabled:opacity-40"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div data-view="list" className={`divide-y divide-line ${LIST_UNTIL}`}>
                {holdings.map((holding) => (
                  <div className="relative" key={holding.id ?? holding.symbol}>
                    <Link prefetch={false} href={`/tickers/${holding.symbol}`} className="block px-3 py-2.5 pr-12">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2">
                          <TickerLogo symbol={holding.symbol} size={20} />
                          <p className="font-mono text-sm font-semibold">{holding.symbol}</p>
                        </div>
                        <p className="shrink-0 font-mono text-[11px] max-md:text-xs text-accent">{waitingFor(holding) ? '' : holding.retired ? 'not priced' : holding.scanned === false ? 'price only' : holding.suggestedAction}</p>
                      </div>
                      {holding.splitNote && <p className="mt-1 text-xs leading-5 text-ink-3" data-testid="split-note">{holding.splitNote}</p>}
                      {/* The reader's own plan first, then weight; gain against cost last. */}
                      <p className={`mt-1 break-words text-xs leading-5 ${statusFor(holding).due ? 'text-accent' : 'text-ink'}`}>{statusFor(holding).text}</p>
                      {waitingFor(holding) ? (
                        <p className="font-mono text-[11px] max-md:text-xs text-ink-3">Reading price</p>
                      ) : (
                        <>
                      <p className="font-mono text-[11px] max-md:text-xs text-ink-3">
                        Weight {weightText(holding)} | {splitUnresolved(holding) ? 'Share count unclear' : formatCurrency(holding.marketValue, holding.currency)}{holding.retired ? ' | no longer covered, not priced' : holding.scanned === false ? ' | not scanned, price only' : ''}
                      </p>
                      <div className="mt-0.5 flex items-center justify-between gap-3 font-mono text-[11px] max-md:text-xs">
                        <p className={gainTone(holding)}>{hasCost(holding) ? `${formatPercent(holding.unrealisedPnlPercent)} on cost${splitCaveat(holding)}` : NO_COST}</p>
                        {(() => {
                          const cgt = cgtStatusFor(holding.purchaseDate, todayIso);
                          // Mobile keeps only the states worth a glance - quiet while building.
                          if (!cgt || cgt.state === 'building') return null;
                          return (
                            <p className={`rounded border px-1 py-px text-[11px] max-md:text-xs uppercase tracking-[0.08em] ${cgtBadgeClass(cgt.state)}`}>
                              {cgt.label}
                            </p>
                          );
                        })()}
                      </div>
                      {(() => {
                        // The badge's meaning in visible words on a phone, where there is no hover (row 419).
                        const cgt = cgtStatusFor(holding.purchaseDate, todayIso);
                        const words = cgt ? cgtWords(cgt) : null;
                        return words ? <p data-cgt-words className="mt-0.5 text-xs leading-snug text-ink-3">{words}</p> : null;
                      })()}
                        </>
                      )}
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleRemove(holding)}
                      disabled={removing === holding.symbol}
                      aria-label={`Remove ${holding.symbol}`}
                      className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-cell text-ink-dim transition hover:bg-negative/10 hover:text-negative disabled:opacity-40"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
              </div>
            </>
        </div>
        )}

        {/*
          Under the table: the two forms side by side, and the two short per-holding cards (your plans,
          the signal overlay) together, so a short card never sits as a strip between two tall forms.
          Tablet: forms on the first row, the two cards on the second. Desktop: the forms in two
          columns and the two cards stacked in the third. A phone keeps the order they are written in.
        */}
        <aside className={`grid items-start gap-3 md:grid-cols-2 ${holdings.length > 0 ? 'xl:grid-cols-3 xl:grid-rows-[auto_1fr]' : ''} [&>*]:min-w-0`}>
          <section id="add-holding" className="terminal-panel scroll-mt-24 rounded-panel p-3 md:col-start-1 md:row-start-1 xl:row-span-2">
            <div className="flex items-center gap-2">
              <Plus className="text-accent" size={16} />
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Add holding</h2>
            </div>
            <div className="mt-3">
              <AddHoldingForm />
            </div>
          </section>

          {holdings.length > 0 && (
            <div data-card="plans" className="md:col-start-1 md:row-start-2 xl:col-start-3 xl:row-start-1">
              <HoldingPlans openRequest={planRequest} splitHistory={splitHistory} holdings={holdings} solo={soloMode} todayIso={todayIso} onRead={setPlanRead} />
            </div>
          )}

          <section data-card="import" className="terminal-panel rounded-panel p-3 md:col-start-2 md:row-start-1 xl:row-span-2">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Import from your broker</h2>
            <div className="mt-3">
              <ImportHoldings heldSymbols={holdings.map((holding) => holding.symbol)} />
            </div>
          </section>

          {holdings.length > 0 && (
            <section data-card="overlay" className="terminal-panel rounded-panel p-3 md:col-start-2 md:row-start-2 xl:col-start-3 xl:row-start-2">
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Portfolio signal overlay</h2>
              <div className="mt-3 space-y-3">
                {holdings.map((holding) => (
                  <div className="border-b border-line pb-3 last:border-b-0 last:pb-0" key={holding.id ?? holding.symbol}>
                    <div className="flex justify-between font-mono text-xs">
                      <span className="font-semibold text-ink">{holding.symbol}</span>
                      <span className="text-accent">{holding.suggestedAction}</span>
                    </div>
                    <p className="mt-1 text-xs leading-5 text-ink-2">{holding.explanation.riskNotes[0] ?? holding.riskState.replaceAll('_', ' ')}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </aside>
      </section>
      {showDividends && <DividendsPanel data={{ mode: data.mode, portfolio: holdings }} />}
    </div>
  );
}
