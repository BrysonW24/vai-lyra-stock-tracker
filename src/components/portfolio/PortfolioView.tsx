'use client';

import { costBasisText } from '@/lib/cost-basis';
import { bookOf, bookTotals, totalsByCurrency, unpricedNote, weightText, NO_COST, hasCost, gainTone, splitCaveat, noGainWords, gainNotes, type CurrencyTotal } from '@/lib/portfolio-totals';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowUpRight, Plus, Trash2 } from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { AddHoldingForm } from '@/components/portfolio/AddHoldingForm';
import { ImportHoldings } from '@/components/portfolio/ImportHoldings';
import { HoldingPlans } from '@/components/portfolio/HoldingPlans';
import { planStatus, type PlanRead } from '@/lib/holding-plans';
import { PortfolioFrame } from '@/components/portfolio/PortfolioFrame';
import { TickerLogo } from '@/components/TickerLogo';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { formatCurrency, formatNumber, formatPercent, formatSignedNumber, toneClass, scanTimeframe } from '@/lib/format';
import { cgtBadgeClass, cgtStatusFor } from '@/lib/cgt';
import { loadLocalHoldings, removeLocalHolding, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { useSplitHistory } from '@/lib/use-split-history';
import { isSupabaseConfigured } from '@/lib/supabase/client';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Format an ISO YYYY-MM-DD purchase date as a short "5 Jun" label. */
function formatShortDate(iso: string): string {
  const [, m, d] = iso.split('-');
  if (!m || !d) return iso;
  return `${Number(d)} ${MONTHS[Number(m) - 1] ?? m}`;
}

/** Fractional shares are valid; never round a real position down to the visually-false "0". */
function formatQuantity(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 4 });
}

/**
 * Client portfolio view. In demo mode it overlays the user's locally-saved holdings
 * (from onboarding / Add-holding) on top of the static demo book so what they entered
 * actually shows up. In Supabase mode it just renders the server-provided holdings.
 */
export function PortfolioView({ data }: { data: DashboardData }) {
  const router = useRouter();
  const demo = data.generatedFrom !== 'supabase';
  // Prefer the explicit mode (audit V2) over re-deriving Solo from isSupabaseConfigured(): 'solo'
  // and 'supabase' are authoritative. Only the demo fallback (a no-keys or configured-but-erroring
  // deploy) still consults isSupabaseConfigured(), preserving existing behavior for that case.
  const soloMode =
    data.mode === 'solo' ? true : data.mode === 'supabase' ? false : !isSupabaseConfigured();
  const [holdings, setHoldings] = useState<PortfolioHolding[]>(data.portfolio);
  const [lastTrade, setLastTrade] = useState('-');
  const [removing, setRemoving] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  // Client-side clock for CGT badges; set after mount to keep SSR/CSR markup identical.
  const [todayIso, setTodayIso] = useState('');
  useEffect(() => {
    setTodayIso(new Date().toISOString().slice(0, 10));
  }, []);

  const [planRead, setPlanRead] = useState<PlanRead>({ state: 'loading', plans: new Map() });
  const splitHistory = useSplitHistory([...planRead.plans.values()].filter((plan) => plan.level !== null).map((plan) => plan.symbol));
  const statusFor = (h: PortfolioHolding) => planStatus(planRead, h.symbol, h.currentPrice, h.currency, todayIso, splitHistory(h.symbol));

  const quotes = useSoloQuotes(data.signals, soloMode);

  useEffect(() => {
    function sync() {
      const local = loadLocalHoldings();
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
    }
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
  }, [demo, soloMode, data.portfolio, data.signals, quotes]);

  // Per-row remove (audit V4 fix - the page used to have no remove/edit affordance, so a Supabase
  // user who fat-fingered a holding could not correct it here). A row with a DB id is an
  // account-backed holding -> DELETE /api/portfolio by id; otherwise it is a browser-local Solo/demo
  // row -> removeLocalHolding(symbol), which fires PORTFOLIO_CHANGED_EVENT and the sync effect re-reads.
  async function handleRemove(holding: PortfolioHolding) {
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

  // Unpriced rows are left out of the totals, and currencies are shown side by side.
  const totals = totalsByCurrency(holdings);
  // With the day's rate the book is one total in the account's currency, like every other screen.
  const converted = totals.length > 1 && data.fx ? bookOf(data, holdings) : null;
  const money = (pick: (t: CurrencyTotal) => number) =>
    totals.length === 0 ? formatCurrency(0) : totals.map((t) => formatCurrency(pick(t), t.currency)).join(' + ');
  const notPriced = unpricedNote(holdings);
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
    ['Cost basis', gainLines.length > 0 && gainLines.every((t) => !Number.isFinite(t.pnl)) ? noGainWords(holdings) : costBasisText(convertedTotal ? [convertedTotal] : totals, formatCurrency) || formatCurrency(0), 'text-ink-2'],
    ['Last trade', lastTrade, 'text-ink-2'],
    // Labelled by what it IS: the scan timeframe constant. The old 'Last scan' label
    // read as permanent freshness even with a dead scanner (2026-08-14 audit).
    ['Scan timeframe', scanTimeframe(data), 'text-ink-2'],
  ];

  return (
    <div className="space-y-3 pb-28 xl:pb-6">
      <div className="space-y-2">
        <section className="terminal-panel rounded-cell p-3" aria-label="Portfolio total">
          <p className="text-[12px] uppercase tracking-[0.12em] text-ink-3">Total value</p>
          <p className="numeric mt-0.5 break-words font-mono text-2xl font-semibold text-ink">{converted && converted.note?.startsWith('Includes') ? formatCurrency(converted.value, converted.currency) : money((t) => t.value)}</p>
          {converted?.note?.startsWith('Includes') && <p className="text-[11px] text-ink-3">{converted.note}</p>}
          {convertedTotal && <p className="text-[11px] text-ink-3">Cost and gain use today's rate, so a gain or loss from the exchange rate since you bought is not separated out.</p>}
          {sinceBought.map((line) => (
            <p key={line.currency} className="mt-0.5 text-[13px] text-ink-3">
              <span className={`numeric font-mono font-semibold ${line.tone}`}>{line.text}</span>{line.known ? ' since you bought' : ''}
              {sinceBought.length > 1 ? ` (${line.currency})` : ''}
            </p>
          ))}
        </section>
        {notPriced && <p className="px-1 font-mono text-[11px] text-accent">{notPriced} - left out of value, cost and P/L.</p>}
        {noCost && <p className="px-1 font-mono text-[11px] text-accent">{noCost}</p>}
        <section className="grid grid-cols-3 gap-1.5">
          {gridStats.map(([label, value, tone]) => (
            // Cost basis can hold one amount per currency: a full row on a phone, and it wraps, never cuts.
            <div className={`terminal-panel rounded-cell p-2 ${label === 'Cost basis' ? 'col-span-3 md:col-span-1' : label === 'Scan timeframe' ? 'col-span-2 md:col-span-1' : ''}`} key={label}>
              <p className="text-xs uppercase tracking-[0.12em] text-ink-3">{label}</p>
              <p className={`numeric mt-0.5 font-mono text-sm font-semibold md:text-base ${label === 'Cost basis' ? 'break-words' : 'truncate'} ${tone}`}>{value}</p>
            </div>
          ))}
        </section>
      </div>

      {holdings.length > 0 && <PortfolioFrame holdings={holdings} />}

      <section className="grid gap-3 xl:grid-cols-[1fr_340px]">
        <div className="terminal-panel overflow-hidden rounded-panel">
          <div className="border-b border-line px-3 py-3">
            <h1 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Portfolio holdings</h1>
            {/* Provenance copy matches the mode - Solo rows are computed on-device, not
                middleware overlay outputs (2026-08-14 audit). */}
            <p className="mt-1 font-mono text-xs text-ink-3">
              {data.mode === 'supabase'
                ? 'Values, risk and next step are worked out by the Lyra engine, not on this screen.'
                : 'Values, risk states, and action states are computed on this device from the latest market snapshot, using the same engine rules.'}
            </p>
          </div>

          {removeError && (
            <p className="border-b border-negative/40 bg-negative/10 px-3 py-2 font-mono text-[11px] text-negative">
              {removeError}
            </p>
          )}

          {holdings.length === 0 ? (
            <p className="px-3 py-6 text-center font-mono text-xs text-ink-3">
              No holdings yet. Use Add holding to start your book.
            </p>
          ) : (
            <>
              {/* relative: keeps the header's screen-reader label inside this scroll box, not past the page edge */}
              <div className="relative hidden overflow-x-auto md:block">
                <table className="min-w-[1180px] text-left text-xs">
                  <thead className="bg-chrome font-mono uppercase text-ink-3">
                    <tr>
                      <th className="px-3 py-2">Ticker</th>
                      <th className="px-3 py-2">Your plan</th>
                      <th className="px-3 py-2">Weight</th>
                      <th className="px-3 py-2">Qty</th>
                      <th className="px-3 py-2">Avg Price</th>
                      <th className="px-3 py-2">Current</th>
                      <th className="px-3 py-2">Market Value</th>
                      <th className="px-3 py-2">Held</th>
                      <th className="px-3 py-2">Signal</th>
                      <th className="px-3 py-2">RSI</th>
                      <th className="px-3 py-2">MACD</th>
                      <th className="px-3 py-2">Risk</th>
                      <th className="px-3 py-2">Action</th>
                      <th className="px-3 py-2">Unrealised P/L</th>
                      <th className="px-3 py-2 text-right"><span className="sr-only">Remove</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {holdings.map((holding) => (
                      <tr className="font-mono text-ink-title hover:bg-line/30" key={holding.id ?? holding.symbol}>
                        <td className="px-3 py-2 font-semibold text-ink">
                          <Link prefetch={false} href={`/tickers/${holding.symbol}`} className="inline-flex items-center gap-1.5">
                            <TickerLogo symbol={holding.symbol} size={16} />
                            {holding.symbol} <ArrowUpRight size={11} />
                          </Link>
                        </td>
                        <td className={`min-w-[12rem] px-3 py-2 ${statusFor(holding).due ? 'text-accent' : 'text-ink-2'}`}>{statusFor(holding).text}</td>
                        <td className="px-3 py-2">{weightText(holding)}</td>
                        <td className="px-3 py-2">{formatQuantity(holding.quantity)}</td>
                        <td className="px-3 py-2">{hasCost(holding) ? formatCurrency(holding.averagePrice, holding.currency) : '-'}</td>
                        <td className="px-3 py-2">{formatCurrency(holding.currentPrice, holding.currency)}</td>
                        <td className="px-3 py-2">{formatCurrency(holding.marketValue, holding.currency)}</td>
                        <td className="px-3 py-2">
                          {(() => {
                            const cgt = cgtStatusFor(holding.purchaseDate, todayIso);
                            if (!cgt) return <span className="text-ink-dim">-</span>;
                            return (
                              <span
                                className={`inline-block rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] ${cgtBadgeClass(cgt.state)}`}
                                title="Australian CGT applies a 50% discount to gains on assets held over 12 months. Date math from your records. General information, not tax advice."
                              >
                                {cgt.label}
                              </span>
                            );
                          })()}
                        </td>
                        {/* Unscanned Solo holdings have no engine read - a placeholder 0
                            renders as a measured value (RSI 0.0 = extreme oversold), so
                            those rows say "not scanned" instead (2026-08-11 audit). */}
                        {holding.scanned === false ? (
                          <>
                            <td className="px-3 py-2 text-ink-dim">- <span className="text-[10px]">{holding.retired ? 'no longer covered, not priced' : 'not scanned, price only'}</span></td>
                            <td className="px-3 py-2 text-ink-dim">-</td>
                          </>
                        ) : (
                          <>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-2">
                                <span>{holding.signalScore} <span className={toneClass(holding.scoreDelta)}>{formatSignedNumber(holding.scoreDelta, 0)}</span></span>
                                <StatusBadge status={holding.signalStatus} />
                              </div>
                            </td>
                            <td className="px-3 py-2">{formatNumber(holding.rsi)}</td>
                          </>
                        )}
                        <td className="px-3 py-2">{holding.macdState}</td>
                        <td className="px-3 py-2">{holding.riskState.replaceAll('_', ' ')}</td>
                        <td className="px-3 py-2 text-accent">{holding.scanned === false ? '-' : holding.suggestedAction}</td>
                        <td className={`px-3 py-2 ${gainTone(holding)}`}>
                          {hasCost(holding) ? `${formatCurrency(holding.unrealisedPnl, holding.currency)} / ${formatPercent(holding.unrealisedPnlPercent)}${splitCaveat(holding)}` : NO_COST}
                        </td>
                        <td className="px-2 py-2 text-right">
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

              <div className="divide-y divide-line md:hidden">
                {holdings.map((holding) => (
                  <div className="relative" key={holding.id ?? holding.symbol}>
                    <Link prefetch={false} href={`/tickers/${holding.symbol}`} className="block px-3 py-2.5 pr-12">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2">
                          <TickerLogo symbol={holding.symbol} size={20} />
                          <p className="font-mono text-sm font-semibold">{holding.symbol}</p>
                        </div>
                        <p className="shrink-0 font-mono text-[11px] text-accent">{holding.retired ? 'not priced' : holding.scanned === false ? 'price only' : holding.suggestedAction}</p>
                      </div>
                      {/* The reader's own plan first, then weight; gain against cost last. */}
                      <p className={`mt-1 break-words text-xs leading-5 ${statusFor(holding).due ? 'text-accent' : 'text-ink'}`}>{statusFor(holding).text}</p>
                      <p className="font-mono text-[11px] text-ink-3">
                        Weight {weightText(holding)} | {formatCurrency(holding.marketValue, holding.currency)}{holding.retired ? ' | no longer covered, not priced' : holding.scanned === false ? ' | not scanned, price only' : ''}
                      </p>
                      <div className="mt-0.5 flex items-center justify-between gap-3 font-mono text-[11px]">
                        <p className={gainTone(holding)}>{hasCost(holding) ? `${formatPercent(holding.unrealisedPnlPercent)} on cost${splitCaveat(holding)}` : NO_COST}</p>
                        {(() => {
                          const cgt = cgtStatusFor(holding.purchaseDate, todayIso);
                          // Mobile keeps only the states worth a glance - quiet while building.
                          if (!cgt || cgt.state === 'building') return null;
                          return (
                            <p className={`rounded border px-1 py-px text-[11px] uppercase tracking-[0.08em] ${cgtBadgeClass(cgt.state)}`}>
                              {cgt.label}
                            </p>
                          );
                        })()}
                      </div>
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
            </>
          )}
        </div>

        <aside className="space-y-3">
          <section className="terminal-panel rounded-panel p-3">
            <div className="flex items-center gap-2">
              <Plus className="text-accent" size={16} />
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Add holding</h2>
            </div>
            <div className="mt-3">
              <AddHoldingForm />
            </div>
          </section>

          {holdings.length > 0 && <HoldingPlans splitHistory={splitHistory} holdings={holdings} solo={soloMode} todayIso={todayIso} onRead={setPlanRead} />}

          <section className="terminal-panel rounded-panel p-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-title">Import from your broker</h2>
            <div className="mt-3">
              <ImportHoldings heldSymbols={holdings.map((holding) => holding.symbol)} />
            </div>
          </section>

          {holdings.length > 0 && (
            <section className="terminal-panel rounded-panel p-3">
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
    </div>
  );
}
