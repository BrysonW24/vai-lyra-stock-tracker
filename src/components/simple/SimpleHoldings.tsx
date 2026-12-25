'use client';

import { dayOfMove, moveWithDay } from '@/lib/home-words';
import { dayMove } from '@/lib/day-move';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { PieChart } from 'lucide-react';
import type { PortfolioHolding, SignalRow, TickerSetting } from '@/types/scanner';
import { hourlyMark } from '@/components/HourlyBarsMark';
import { KeyValueLine, TickerRow } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { DataMark } from '@/components/phone/DataLabel';
import { PanelCarousel } from '@/components/PanelCarousel';
import { TradingViewChart, DEFAULT_CHART_INDICATORS, type ChartIndicators } from '@/components/TradingViewChart';
import { HoldingSetupSlide } from '@/components/HoldingSetupSlide';
import { HoldingIntelSlide, type HoldingIntel } from '@/components/HoldingIntelSlide';
import { readLine } from '@/components/HoldingsMomentumBoard';
import { sinceRead } from '@/components/tickers/ScanDeltaPanel';
import { formatSharePrice, formatSignedPercent } from '@/lib/format';
import { NO_COST, currencyOf, hasCost, onePerName, rowWeightText, splitCaveat } from '@/lib/portfolio-totals';
import { changeText, isKnown, NO_SCORE_YET, scoreText } from '@/lib/score-words';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

/** Rows on Home: three at most (home-widgets-money.html). The rest are a tap away on Portfolio. */
export const HOLDINGS_ON_HOME = 3;

/** The chart studies the old board kept, under the same key, so a reader's choice carries over. */
const INDICATORS_KEY = 'lyra.chartIndicators.v2';
const INDICATOR_BUTTONS: [keyof ChartIndicators, string][] = [
  ['bb', 'BB'],
  ['rsi', 'RSI'],
  ['macd', 'MACD'],
];

/** A holding's share of what it is measured against: the book, or its own currency in a two-currency book. */
function shareOf(holding: PortfolioHolding): number {
  const own = holding.currencyWeight;
  return own !== undefined && Number.isFinite(own) ? own : Number.isFinite(holding.portfolioWeight) ? holding.portfolioWeight : 0;
}

/**
 * Largest share first, within each currency: in a book held in two currencies each share is of its own
 * currency's total, so a share is never ranked against another currency's. The book total's currency
 * comes first, then the others by code.
 */
export function holdingsByShare(holdings: PortfolioHolding[], bookCurrency?: string | null): PortfolioHolding[] {
  const group = (holding: PortfolioHolding) => (currencyOf(holding) === bookCurrency ? 0 : 1);
  return [...holdings].sort(
    (a, b) => group(a) - group(b) || currencyOf(a).localeCompare(currencyOf(b)) || shareOf(b) - shareOf(a),
  );
}

/**
 * Mounts its children the first time the row is opened: the opened box is drawn but hidden until a
 * tap, and the live chart is a third-party embed that should load only for a row the reader opens.
 */
function WhenOpened({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    const holder = ref.current?.closest('[hidden]');
    if (!holder) {
      setOpened(true);
      return;
    }
    const observer = new MutationObserver(() => {
      if (!holder.hasAttribute('hidden')) setOpened(true);
    });
    observer.observe(holder, { attributes: true, attributeFilter: ['hidden'] });
    return () => observer.disconnect();
  }, []);
  return <div ref={ref}>{opened ? children : null}</div>;
}

function Indicators({ value, onToggle }: { value: ChartIndicators; onToggle: (key: keyof ChartIndicators) => void }) {
  return (
    <div role="group" aria-label="Chart studies" className="flex flex-wrap items-center gap-2">
      {INDICATOR_BUTTONS.map(([key, label]) => (
        <button
          key={key}
          type="button"
          onClick={() => onToggle(key)}
          aria-pressed={value[key]}
          title={`Show ${label} on the chart`}
          // 44px on a phone; a mouse on a wide screen keeps the compact 28px.
          className={`grid min-h-11 min-w-11 place-items-center rounded-control border px-2 text-xs font-semibold transition sm:min-h-7 sm:min-w-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus ${
            value[key] ? 'border-transparent bg-blue-tint text-blue-info' : 'border-line-strong text-ink-2 hover:bg-well'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Opened({
  holding,
  signal,
  ticker,
  intel,
  pageMode,
  indicators,
  onToggle,
}: {
  holding: PortfolioHolding;
  signal: SignalRow | undefined;
  ticker: TickerSetting | undefined;
  intel: HoldingIntel | null;
  pageMode: 'demo' | 'solo' | 'supabase';
  indicators: ChartIndicators;
  onToggle: (key: keyof ChartIndicators) => void;
}) {
  const currency = currencyOf(holding);
  return (
    <>
      <KeyValueLine label="Value" value={formatSharePrice(holding.marketValue, currency)} />
      {hasCost(holding) ? (
        <>
          <KeyValueLine label="Spent" value={formatSharePrice(holding.quantity * holding.averagePrice, currency)} />
          <KeyValueLine label="Gain or loss" value={`${formatSignedPercent(holding.unrealisedPnlPercent)}${splitCaveat(holding)}`} />
        </>
      ) : (
        <KeyValueLine label="Gain or loss" value={NO_COST} />
      )}
      <KeyValueLine
        label="Setup score"
        value={signal && isKnown(signal.score) ? `${scoreText(signal.score)} ${changeText(signal.scoreDelta, signal.score)}`.trim() : NO_SCORE_YET}
      />
      {hourlyMark(signal)}
      {signal && isKnown(signal.score) ? <ScoreLabel /> : null}
      <KeyValueLine label="Risk" value={holding.riskState.replaceAll('_', ' ')} />
      <KeyValueLine label="Read" value={holding.suggestedAction} />
      {signal ? (
        <>
          <p className="text-ink-2">{readLine(signal.scoreDelta, signal.histDelta, sinceRead(signal, pageMode === 'solo'))}</p>
          <WhenOpened>
            <div className="mt-1 space-y-2">
              <Indicators value={indicators} onToggle={onToggle} />
              <PanelCarousel
                slides={[
                  {
                    key: 'chart',
                    label: 'Chart',
                    color: 'blue',
                    node: (
                      <TradingViewChart
                        symbol={signal.symbol}
                        exchange={ticker?.exchange ?? null}
                        active={ticker?.isActive}
                        companyName={signal.companyName}
                        height={300}
                        compact
                        indicators={indicators}
                      />
                    ),
                  },
                  { key: 'setup', label: 'Setup', color: 'amber', node: <HoldingSetupSlide signal={signal} holding={holding} ticker={ticker} scoreLabel={false} /> },
                  { key: 'intel', label: 'News', color: 'green', node: <HoldingIntelSlide symbol={signal.symbol} intel={intel} pageMode={pageMode} /> },
                ]}
              />
            </div>
          </WhenOpened>
        </>
      ) : (
        <p className="text-ink-2">Lyra does not score {holding.symbol}, so there is no chart or setup for it here.</p>
      )}
    </>
  );
}

/**
 * "Your holdings in depth": one card for the three boards it replaced (in depth, by size, at a glance).
 * Each row is a holding's share of the book and its move today; a tap opens the money, the setup score,
 * the risk read, and the chart, setup and news tabs in place. Every figure is in the holding's own
 * currency, never converted.
 */
export function SimpleHoldings({
  holdings,
  signals,
  tickers,
  intel = null,
  pageMode = 'demo',
  sample = false,
  bookCurrency = null,
}: {
  holdings: PortfolioHolding[];
  signals: SignalRow[];
  tickers: TickerSetting[];
  intel?: HoldingIntel | null;
  pageMode?: 'demo' | 'solo' | 'supabase';
  sample?: boolean;
  /** The currency of the book's total on Home: its holdings are listed first. */
  bookCurrency?: string | null;
}) {
  const [indicators, setIndicators] = useState<ChartIndicators>(DEFAULT_CHART_INDICATORS);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(INDICATORS_KEY);
      if (saved) setIndicators({ ...DEFAULT_CHART_INDICATORS, ...(JSON.parse(saved) as Partial<ChartIndicators>) });
    } catch {
      /* a broken saved choice keeps the defaults */
    }
  }, []);
  const toggle = (key: keyof ChartIndicators) =>
    setIndicators((was) => {
      const next = { ...was, [key]: !was[key] };
      try {
        window.localStorage.setItem(INDICATORS_KEY, JSON.stringify(next));
      } catch {
        /* the choice holds for this visit */
      }
      return next;
    });

  if (holdings.length === 0) {
    return <SimpleSection title="Your holdings in depth" icon={PieChart} sub="Add what you own" href="/portfolio" linkLabel="Open portfolio" />;
  }

  const signalBySymbol = new Map(signals.map((signal) => [signal.symbol, signal]));
  const tickerBySymbol = new Map(tickers.map((ticker) => [ticker.symbol, ticker]));
  const ordered = holdingsByShare(onePerName(holdings), bookCurrency);
  const shown = ordered.slice(0, HOLDINGS_ON_HOME);
  const more = ordered.length - shown.length;

  return (
    <SimpleSection
      title="Your holdings in depth"
      icon={PieChart}
      sub="Share of your book, and today"
      label={sample ? <DataMark kind="sample" /> : undefined}
      rows
    >
      <ul>
        {shown.map((holding) => {
          const signal = signalBySymbol.get(holding.symbol);
          // On the sample book the sample's own move is shown, under the card's sample mark.
          const move = dayMove(holding.symbol, { signal: signal && sample ? { ...signal, sample: false } : signal, holding });
          // A move with no day is not printed, and its line is not coloured.
          const placed = move ? moveWithDay(formatSignedPercent(move.pct), dayOfMove(move.day)) : null;
          return (
            <TickerRow
              key={holding.symbol}
              symbol={holding.symbol}
              company={signal?.companyName || undefined}
              value={rowWeightText(holding)}
              sub={placed ? placed.text : 'Move not read'}
              subTone={move && placed?.known ? (move.pct > 0 ? 'up' : move.pct < 0 ? 'down' : 'flat') : 'flat'}
              href={`/tickers/${holding.symbol}`}
              prefetch={false}
              openLabel={`${holding.symbol} details`}
              opened={
                <Opened
                  holding={holding}
                  signal={signal}
                  ticker={tickerBySymbol.get(holding.symbol)}
                  intel={intel}
                  pageMode={pageMode}
                  indicators={indicators}
                  onToggle={toggle}
                />
              }
            />
          );
        })}
      </ul>
      {more > 0 ? (
        <Link prefetch={false} href="/portfolio" className="flex min-h-11 items-center border-t border-line/70 text-sub font-medium text-blue-info">
          {more === 1 ? 'One more holding on Portfolio' : `${more} more holdings on Portfolio`}
        </Link>
      ) : null}
    </SimpleSection>
  );
}
