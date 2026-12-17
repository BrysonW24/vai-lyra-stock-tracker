'use client';

import { NO_COST, currencyOf, hasCost, gainTone, splitCaveat } from '@/lib/portfolio-totals';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import type { PortfolioHolding, SignalRow, TickerSetting } from '@/types/scanner';
import { TickerLogo } from '@/components/TickerLogo';
import { TradingViewChart, DEFAULT_CHART_INDICATORS, type ChartIndicators } from '@/components/TradingViewChart';
import { PanelCarousel } from '@/components/PanelCarousel';
import { HoldingSetupSlide } from '@/components/HoldingSetupSlide';
import { HoldingIntelSlide, type HoldingIntel } from '@/components/HoldingIntelSlide';
import { formatCompactCurrency, formatCurrency, formatSignedPercent, toneClass } from '@/lib/format';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import { SAMPLE_READ_NOTE, sinceRead } from '@/components/tickers/ScanDeltaPanel';
import { byScoreDesc, changeText, isKnown } from '@/lib/score-words';

interface HoldingsMomentumBoardProps {
  holdings: PortfolioHolding[];
  signals: SignalRow[];
  tickers: TickerSetting[];
  /** Resolved news dataset + provenance for the intel slide; null = no feed resolved. */
  intel?: HoldingIntel | null;
  /** The page's data mode - the intel slide may only show sample rows on the demo tour. */
  pageMode?: 'demo' | 'solo' | 'supabase';
}

const SLOT_COUNT = 4;
const STORAGE_KEY = 'lyra.momentumSlots';

function amountSpent(holding: PortfolioHolding): number {
  return holding.quantity * holding.averagePrice;
}

/**
 * One line on how the score moved. `since` names the two reads being compared (sinceRead): the
 * previous trading day for a daily read, the last scan only for a stored hourly scan. An empty
 * `since` is a sample row, which compares nothing: the line says that and describes no change.
 */
export function readLine(scoreDelta: number | null, histDelta: number, since: string): string {
  if (!since) return SAMPLE_READ_NOTE;
  // A first scan has nothing to compare with, so it is never "holding steady".
  if (scoreDelta === null) return 'First scan - no earlier score to compare with yet.';
  const pressureFading = histDelta > 0;
  if (scoreDelta >= 3 && pressureFading) return `Strengthening - score rising and downward pressure easing ${since}.`;
  if (scoreDelta >= 3) return `Setup score grinding higher ${since}.`;
  if (scoreDelta <= -3) return `Cooling off - score has slipped ${since}.`;
  return `Holding steady - little change ${since}.`;
}

/**
 * The board's subtitle. A holding Lyra does not score has no panel, so the subtitle names it rather
 * than promise "your holdings" over four panels that hold none of them (row 454, V4-133).
 */
export function boardSubtitle(heldSymbols: string[], scored: { has(symbol: string): boolean }): string {
  const charted = heldSymbols.filter((symbol) => scored.has(symbol));
  const unscored = heldSymbols.filter((symbol) => !scored.has(symbol));
  const missing =
    unscored.length === 0
      ? ''
      : ` ${unscored.length === 1 ? `${unscored[0]} is` : `${unscored.slice(0, -1).join(', ')} and ${unscored[unscored.length - 1]} are`} not scored by Lyra, so ${unscored.length === 1 ? 'it has' : 'they have'} no panel here.`;
  if (heldSymbols.length === 0) return 'No holdings yet - showing the strongest setups on the radar. Swap any panel to a ticker you care about.';
  if (charted.length === 0) return `Showing the strongest setups on the radar.${missing}`;
  const lead =
    charted.length >= SLOT_COUNT
      ? 'Your top holdings by amount invested · swap any panel to any ticker'
      : `Your ${charted.length} holding${charted.length > 1 ? 's' : ''} + top radar setups · swap any panel to any ticker`;
  return unscored.length > 0 ? `${lead}.${missing}` : lead;
}

export function HoldingsMomentumBoard({ holdings, signals, tickers, intel = null, pageMode = 'demo' }: HoldingsMomentumBoardProps) {
  const signalBySymbol = useMemo(() => new Map(signals.map((s) => [s.symbol, s])), [signals]);
  const holdingBySymbol = useMemo(() => new Map(holdings.map((h) => [h.symbol, h])), [holdings]);
  // Symbol -> the exchange Lyra holds, as stored; the chart resolves its own TradingView symbol from it.
  const exchangeBySymbol = useMemo(() => new Map(tickers.map((t) => [t.symbol, t.exchange])), [tickers]);
  const tickerBySymbol = useMemo(() => new Map(tickers.map((t) => [t.symbol, t])), [tickers]);

  // Each study (Bollinger / RSI / MACD) toggles independently and persists.
  const [indicators, setIndicators] = useState<ChartIndicators>(DEFAULT_CHART_INDICATORS);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('lyra.chartIndicators.v2');
      if (saved) setIndicators({ ...DEFAULT_CHART_INDICATORS, ...(JSON.parse(saved) as Partial<ChartIndicators>) });
    } catch {
      /* ignore */
    }
  }, []);
  // Per-holding open state (keyed by symbol). Audit V5B-030: every panel starts closed - name,
  // score and one line - and the chart carousel opens on click, so four live charts no longer make
  // home seven screens deep. On a laptop the closed panels sit two by two.
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const collapsed = useMemo(() => ({ has: (symbol: string) => !opened.has(symbol) }), [opened]);
  const toggleCollapse = (symbol: string) =>
    setOpened((prev) => {
      const next = new Set(prev);
      if (next.has(symbol)) next.delete(symbol);
      else next.add(symbol);
      return next;
    });

  const toggleIndicator = (key: keyof ChartIndicators) =>
    setIndicators((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem('lyra.chartIndicators.v2', JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });

  // Selectable universe (alphabetical for easy scanning in the picker).
  const options = useMemo(
    () => [...signals].sort((a, b) => a.symbol.localeCompare(b.symbol)),
    [signals],
  );

  // Default slots: owned holdings first (by amount invested), then top radar setups.
  const defaultSlots = useMemo(() => {
    // Only names Lyra scores can have a panel; an unscored holding is named in the subtitle instead.
    const owned = [...holdings]
      .sort((a, b) => amountSpent(b) - amountSpent(a))
      .map((h) => h.symbol)
      .filter((symbol) => signalBySymbol.has(symbol));
    const ownedSet = new Set(owned);
    const radar = [...signals]
      .filter((s) => !ownedSet.has(s.symbol))
      .sort(byScoreDesc)
      .map((s) => s.symbol);
    const merged = [...owned, ...radar];
    // Pad defensively so we always have SLOT_COUNT entries.
    while (merged.length < SLOT_COUNT && merged.length > 0) merged.push(merged[merged.length - 1]);
    return merged.slice(0, SLOT_COUNT);
  }, [holdings, signals, signalBySymbol]);

  const [slots, setSlots] = useState<string[]>(defaultSlots);

  // Hydrate slots on the client: saved choices win; otherwise lead with the user's OWN
  // holdings (from onboarding / the local book) so your book is the default, padded with
  // top radar setups; else fall back to the demo-derived defaults.
  useEffect(() => {
    let saved: string[] = [];
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed)) saved = parsed.filter((s): s is string => typeof s === 'string' && signalBySymbol.has(s));
    } catch {
      /* ignore malformed storage */
    }

    if (saved.length > 0) {
      const next = [...saved];
      for (const fallback of defaultSlots) {
        if (next.length >= SLOT_COUNT) break;
        if (!next.includes(fallback)) next.push(fallback);
      }
      setSlots(next.slice(0, SLOT_COUNT));
      return;
    }

    // No saved choices: lead with the user's own holdings (largest first) we can chart.
    const owned = [...loadLocalHoldings()]
      .sort((a, b) => b.quantity * b.averageBuyPrice - a.quantity * a.averageBuyPrice)
      .map((h) => h.symbol)
      .filter((s) => signalBySymbol.has(s));
    if (owned.length === 0) return; // keep the demo-derived defaultSlots

    const ownedSet = new Set(owned);
    const radar = [...signals]
      .filter((s) => !ownedSet.has(s.symbol))
      .sort(byScoreDesc)
      .map((s) => s.symbol);
    setSlots([...owned, ...radar].slice(0, SLOT_COUNT));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function changeSlot(index: number, symbol: string) {
    setSlots((prev) => {
      const next = [...prev];
      next[index] = symbol;
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore storage failures */
      }
      return next;
    });
  }

  const allCollapsed = slots.length > 0 && slots.every((s) => collapsed.has(s));
  const toggleAll = () => setOpened(allCollapsed ? new Set(slots) : new Set());

  function resetSlots() {
    setSlots(defaultSlots);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }

  const subtitle = boardSubtitle(holdings.map((h) => h.symbol), signalBySymbol);

  return (
    <section className="terminal-panel overflow-hidden rounded-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-3">Holdings momentum</p>
          <p className="mt-1 text-xs text-ink-2">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1" role="group" aria-label="Chart indicators">
            {([
              ['bb', 'BB'],
              ['rsi', 'RSI'],
              ['macd', 'MACD'],
            ] as [keyof ChartIndicators, string][]).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => toggleIndicator(key)}
                aria-pressed={indicators[key]}
                title={`Toggle ${label} on the live charts`}
                className={[
                  'min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 rounded-cell border px-1.5 py-1 font-mono text-xs transition',
                  indicators[key]
                    ? 'border-accent bg-accent-tint/80 text-accent'
                    : 'border-line-strong bg-panel text-ink-3 hover:text-ink-title',
                ].join(' ')}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={toggleAll}
            title={allCollapsed ? 'Expand every holding' : 'Collapse every holding'}
            className="min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 rounded-cell border border-line-strong bg-panel px-2 py-1 font-mono text-xs text-ink-2 transition hover:text-ink"
          >
            {allCollapsed ? 'Expand all' : 'Collapse all'}
          </button>
          <button
            type="button"
            onClick={resetSlots}
            className="min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 rounded-cell border border-line-strong bg-panel px-2 py-1 font-mono text-xs text-ink-2 transition hover:text-ink"
          >
            Reset
          </button>
          <Link
            href="/portfolio"
            className="inline-flex min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 items-center gap-1 rounded-cell border border-line-strong bg-panel px-2 py-1 text-xs text-ink-2 transition hover:text-ink"
          >
            Portfolio <ArrowUpRight size={12} />
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-px bg-line lg:grid-cols-2">
        {slots.map((symbol, index) => {
          const signal = signalBySymbol.get(symbol);
          const holding = holdingBySymbol.get(symbol);
          if (!signal) return null;

          const owned = Boolean(holding);
          const isCollapsed = collapsed.has(symbol);

          return (
            <div className="bg-panel-deep p-3" key={`${index}-${symbol}`}>
              {/* Header: identity + slot picker + collapse */}
              <div className="flex items-start justify-between gap-2">
                <Link prefetch={false} href={`/tickers/${signal.symbol}`} className="flex min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 min-w-0 items-center gap-2">
                  <TickerLogo symbol={signal.symbol} companyName={signal.companyName} size={26} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 font-mono text-sm font-semibold text-ink">
                      {signal.symbol} <ArrowUpRight size={11} className="text-ink-3" />
                    </span>
                    <span className="block max-w-[120px] truncate text-xs text-ink-3 sm:max-w-[180px]">{signal.companyName}</span>
                  </span>
                </Link>
                <div className="flex shrink-0 items-center gap-1.5">
                  <label>
                    <span className="sr-only">Choose ticker for this panel</span>
                    <select
                      value={symbol}
                      onChange={(event) => changeSlot(index, event.target.value)}
                      className="min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 max-w-[92px] rounded-cell border border-line-strong bg-panel px-1.5 py-1 font-mono text-xs text-ink-2 outline-none transition focus:ring-1 focus:ring-accent/40"
                      aria-label="Choose ticker for this panel"
                    >
                      {options.map((option) => (
                        <option key={option.symbol} value={option.symbol} className="bg-panel text-ink-title">
                          {option.symbol}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() => toggleCollapse(symbol)}
                    aria-expanded={!isCollapsed}
                    aria-label={isCollapsed ? `Expand ${signal.symbol}` : `Collapse ${signal.symbol}`}
                    title={isCollapsed ? `Expand ${signal.symbol}` : `Collapse ${signal.symbol}`}
                    className="grid h-11 w-11 place-items-center md:h-7 md:w-7 md:[@media(pointer:coarse)]:h-11 md:[@media(pointer:coarse)]:w-11 rounded-cell border border-line-strong bg-panel text-ink-3 transition hover:text-ink"
                  >
                    <ChevronDown size={14} className={`transition-transform ${isCollapsed ? '' : 'rotate-180'}`} />
                  </button>
                </div>
              </div>

              {/* Money / radar context + setup chips - compact values to fit one line */}
              <div className="mt-2 flex flex-wrap items-center gap-1 font-mono text-xs">
                {owned && holding ? (
                  <>
                    <span className="rounded border border-line-strong bg-panel px-1.5 py-0.5 text-ink-title" title={formatCurrency(holding.marketValue, currencyOf(holding))}>
                      {formatCompactCurrency(holding.marketValue, currencyOf(holding))}
                    </span>
                    {hasCost(holding) ? (
                      <>
                        <span className="rounded border border-line-strong bg-panel px-1.5 py-0.5 text-ink-3" title={`Spent ${formatCurrency(amountSpent(holding), currencyOf(holding))}`}>
                          Spent {formatCompactCurrency(amountSpent(holding), currencyOf(holding))}
                        </span>
                        <span className={`rounded border border-line-strong bg-panel px-1.5 py-0.5 ${gainTone(holding)}`}>
                          {formatSignedPercent(holding.unrealisedPnlPercent)}{splitCaveat(holding)}
                        </span>
                      </>
                    ) : (
                      <span className="rounded border border-line-strong bg-panel px-1.5 py-0.5 text-ink-3">{NO_COST}</span>
                    )}
                  </>
                ) : (
                  <span className="rounded border border-line-strong bg-panel px-1.5 py-0.5 uppercase tracking-wide text-ink-3">
                    On radar · not held
                  </span>
                )}
                <span className="rounded border border-line-strong bg-panel px-1.5 py-0.5 text-accent">
                  {isKnown(signal.score) ? (
                    <>Setup {signal.score} <span className={toneClass(signal.scoreDelta)}>{changeText(signal.scoreDelta, signal.score)}</span></>
                  ) : (
                    'No score yet'
                  )}
                </span>
              </div>

              {/* Swipeable dossier: live chart -> setup -> intelligence, all keyed to the
                  selected ticker. Collapsed holdings hide this so the board stays scannable. */}
              {!isCollapsed && (
              <div className="mt-3">
                <PanelCarousel
                  slides={[
                    {
                      key: 'chart',
                      label: 'Chart',
                      color: 'blue',
                      node: (
                        <TradingViewChart
                          symbol={signal.symbol}
                          exchange={exchangeBySymbol.get(signal.symbol) ?? null}
                          active={tickerBySymbol.get(signal.symbol)?.isActive}
                          companyName={signal.companyName}
                          height={300}
                          compact
                          indicators={indicators}
                        />
                      ),
                    },
                    {
                      key: 'setup',
                      label: 'Setup',
                      color: 'amber',
                      node: (
                        <HoldingSetupSlide signal={signal} holding={holding} ticker={tickerBySymbol.get(signal.symbol)} />
                      ),
                    },
                    {
                      key: 'intel',
                      label: 'Intel',
                      color: 'green',
                      node: <HoldingIntelSlide symbol={signal.symbol} intel={intel} pageMode={pageMode} />,
                    },
                  ]}
                />
              </div>
              )}

              <p className="mt-1 text-xs leading-snug text-ink-2">{readLine(signal.scoreDelta, signal.histDelta, sinceRead(signal, pageMode === 'solo'))}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
