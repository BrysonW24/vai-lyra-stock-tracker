import type { ReactNode } from 'react';
import { missingLine } from '@/lib/reading-words';
import { ChevronDown } from 'lucide-react';
import type { SignalRow, SignalStatus } from '@/types/scanner';
import { OutcomeHistoryPanel } from '@/components/tickers/OutcomeHistoryPanel';
import { TickerInsightsPanel, type TickerIntelProps } from '@/components/tickers/TickerInsightsPanel';
import { SetupScorecard } from '@/components/tickers/SetupScorecard';
import { ScanDeltaPanel, isDailyRead } from '@/components/tickers/ScanDeltaPanel';
import { SaveButton } from '@/components/research/SaveButton';
import { ShareButton } from '@/components/native/ShareButton';
import { MetricHelp } from '@/components/education/MetricHelp';
import { SessionOpenNote } from '@/components/tickers/SessionOpenNote';
import { PriceAsOfTile } from '@/components/PriceAsOfTile';
import { TickerPriceTile } from '@/components/tickers/TickerPriceTile';
import { FigureSource } from '@/components/FigureSource';
import { SourceLink } from '@/components/SourceLink';
import { yahooQuoteUrl } from '@/lib/source-urls';
import { SignalFigureSource } from '@/components/SignalFigureSource';
import { STORED_HOURLY_RSI_SOURCE } from '@/lib/figures/sources';
import { MacdFigureSource } from '@/components/MacdFigureSource';
import { formatNumber, formatPercent, formatSignedNumber, formatSignedPercent, toneClass, trendArrow } from '@/lib/format';
import { isStoredRead, STORED_BARS_LINE } from '@/lib/bar-basis';

interface TickerDetailProps {
  signal: SignalRow;
  /** The price chart. Rendered after the plain read, so price, score and meaning come first. */
  chart?: ReactNode;
  /** The reader's holding or watch rule, when there is one. */
  book?: ReactNode;
  /** Live-or-sample news + calendar context, resolved server-side by the page. */
  intel: Omit<TickerIntelProps, 'signal'>;
}

function MetricBar({ label, value }: { label: string; value: number }) {
  // Diverging bar from a visible centre line - the old left-anchored `50 + value` fill
  // made -2% draw LONGER than -45%, ranking the mild dip as worse (2026-08-14 audit).
  // Bar length is |value| from the centre, capped at the half-track.
  const halfWidth = Math.min(50, Math.abs(value));

  return (
    <div className="space-y-1">
      <div className="flex justify-between gap-3 font-mono text-xs">
        <span className="text-ink-3">{label}</span>
        <span className={toneClass(value)}>{formatSignedPercent(value)}</span>
      </div>
      <div className="relative h-1.5 overflow-hidden rounded-sm bg-line/70">
        <div className="absolute inset-y-0 left-1/2 w-px bg-ink-dim/50" />
        <div
          className={`absolute inset-y-0 ${value >= 0 ? 'bg-positive' : 'bg-negative'}`}
          style={value >= 0 ? { left: '50%', width: `${halfWidth}%` } : { right: '50%', width: `${halfWidth}%` }}
        />
      </div>
    </div>
  );
}

function ExplanationList({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  return (
    <div>
      <p className={`text-[11px] font-semibold uppercase tracking-[0.16em] ${tone}`}>{title}</p>
      <div className="mt-2 space-y-1.5">
        {items.length > 0 ? items.map((item) => (
          <p className="text-sm leading-5 text-ink-title" key={item}>{item}</p>
        )) : (
          <p className="text-sm text-ink-3">No backend entry.</p>
        )}
      </div>
    </div>
  );
}

/**
 * One clause that places the score on its scale, so 12 cannot be read like 82. It reads the
 * band the engine already decided (signal.status); no threshold is re-derived on the screen.
 */
const SCORE_BAND_CLAUSE: Record<SignalStatus, string> = {
  strong_setup: 'in the strong setup band, the top of the scale',
  watchlist_setup: 'in the watchlist band, the middle of the scale',
  no_signal: 'below the watchlist band, so Lyra reads no setup here',
  weakening: 'and falling, so the setup is weakening',
  invalidated: 'and out of the strong band, so the earlier setup no longer holds',
  overextended: 'but the price has already run, so Lyra reads it as overextended',
};

export function TickerDetail({ signal, intel, chart, book }: TickerDetailProps) {
  const solo = intel.pageMode === 'solo';
  const hasHourlyMove = !solo && signal.scoredOn !== 'daily' && Number.isFinite(signal.priceChange1h);
  return (
    <section className="space-y-3">
      <div className="terminal-panel rounded-panel px-3 py-3">
        <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-start">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-3xl font-semibold tracking-normal text-ink">{signal.symbol}</h1>
              <SaveButton symbol={signal.symbol} label={signal.companyName} score={signal.score} price={signal.close} />
              <ShareButton
                title={`${signal.symbol} on Lyra`}
                text={`${signal.symbol} (${signal.companyName}) - Lyra oversold-recovery signal, score ${signal.score}`}
                url={`/tickers/${encodeURIComponent(signal.symbol)}`}
              />
            </div>
            <p className="mt-1 text-sm text-ink-3">{signal.companyName}</p>
            <p className="mt-2 max-w-xl text-[13px] leading-5 text-ink-2" data-testid="ticker-plain-read">
              Score {signal.score} out of 100, {SCORE_BAND_CLAUSE[signal.status]}. {signal.lifecycleState !== 'unchanged' && `Signal state: ${signal.lifecycleState === 'new_signal' ? 'new signal' : signal.lifecycleState}. `}This is the oversold-recovery score: higher means a more beaten-down stock that has started to turn up. It is research, not a call to buy or sell.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-right font-mono sm:grid-cols-4 lg:min-w-[520px]">
            <TickerPriceTile symbol={signal.symbol} close={signal.close} stamp={signal.lastUpdated} priceDay={signal.priceDay ?? signal.scoredDay} daily={signal.scoredOn === 'daily'} final={signal.priceFinal !== false} sample={signal.sample === true} />
            <div className="rounded-cell border border-line-strong bg-panel p-2">
              <div className="flex items-center justify-end gap-1"><p className="truncate text-[9px] uppercase tracking-[0.12em] text-ink-3">{hasHourlyMove ? '1H / 1D' : '1D'}</p><FigureSource id="A03" label="the price movement" asOf={signal.lastUpdated} sample={signal.sample === true} /></div>
              <p className={`truncate text-sm font-semibold md:text-base ${toneClass(hasHourlyMove ? signal.priceChange1h : signal.priceChange1d)}`}>{hasHourlyMove ? `${formatSignedPercent(signal.priceChange1h)} / ` : ''}{formatSignedPercent(signal.priceChange1d)}</p>
            </div>
            <div className="rounded-cell border border-line-strong bg-panel p-2">
              <div className="flex items-center justify-end gap-1"><p className="truncate text-[9px] uppercase tracking-[0.12em] text-ink-3">Score</p><FigureSource id="A04" label="the score" asOf={signal.lastUpdated} sample={signal.sample === true} /></div>
              <div className="flex flex-wrap items-center justify-end gap-1 text-sm font-semibold md:text-base">
                <span>{signal.score}/100</span>
                <span className={toneClass(signal.scoreDelta)}>{formatSignedNumber(signal.scoreDelta, 0)}</span>
                <SignalFigureSource id="A25" signal={signal} solo={solo} />
              </div>
            </div>
            <PriceAsOfTile daily={isDailyRead(signal, solo)} sample={signal.sample === true} lastUpdated={signal.lastUpdated} final={signal.priceFinal === true} />
          </div>
          <SessionOpenNote open={signal.priceFinal === false} behind={signal.priceBehind === true} scoredThrough={signal.scoredThrough} />
          {/* Row 525: the price names its source as a link to the original quote page, with when Lyra read it. */}
          {signal.sample !== true && (
            <SourceLink name="Yahoo Finance" href={yahooQuoteUrl(signal.symbol)} readAt={signal.lastUpdated} className="justify-self-end lg:col-span-2" />
          )}
        </div>
      </div>

      {chart}
      {book}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
        <TickerInsightsPanel signal={signal} {...intel} />
        <SetupScorecard signal={signal} solo={solo} />
      </div>

      <section className="terminal-panel rounded-panel p-4">
        <div className="grid gap-5 md:grid-cols-3">
          <ExplanationList title="Triggered because" items={signal.explanation.triggeredBecause} tone="text-positive" />
          <ExplanationList title="Missing confirmation" items={signal.explanation.missingConfirmation.map((line) => missingLine(line, signal))} tone="text-accent" />
          <ExplanationList title="Risk notes" items={signal.explanation.riskNotes} tone="text-negative" />
        </div>
      </section>

      <OutcomeHistoryPanel signalType={signal.signalType} signalStatus={signal.status} />

      <details className="group/more terminal-panel rounded-panel p-3" data-testid="ticker-more">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 text-[12px] font-semibold text-ink-2 sm:min-h-0 [&::-webkit-details-marker]:hidden">
          <span>More detail: RSI, MACD, moving averages and the change since yesterday</span>
          <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-ink-3 transition-transform group-open/more:rotate-180" />
        </summary>
        <div className="mt-3 space-y-3">
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
            <ScanDeltaPanel signal={signal} solo={solo} />
    
            <section className="terminal-panel rounded-panel p-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">Current metrics</p>
                  <p className="mt-1 text-[10px] leading-snug text-ink-dim">Select the ? on any metric for what it means and a link into the academy.</p>
                  <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 font-mono text-xs">
                    <span className="inline-flex items-center gap-1 text-ink-3">RSI <MetricHelp moduleId="rsi" /></span>
                    <span className="inline-flex items-center justify-end gap-1 text-right text-ink-title">
                      {formatNumber(signal.rsi)} {trendArrow(signal.rsiDelta)} {formatSignedNumber(signal.rsiDelta)}
                      <FigureSource
                        id="A08"
                        label="RSI"
                        asOf={signal.scoredOn === 'daily' && signal.sample !== true ? signal.lastUpdated : null}
                        sample={signal.sample === true}
                        sourceText={isStoredRead(signal, solo) ? STORED_HOURLY_RSI_SOURCE : undefined}
                      />
                    </span>
                    <span className="inline-flex items-center gap-1 text-ink-3">MACD Histogram <MetricHelp moduleId="macd-histogram" /></span>
                    <span className="inline-flex flex-wrap items-center justify-end gap-1 text-right text-ink-title">
                      {formatNumber(signal.macdHistogram, 2)} {trendArrow(signal.histDelta)} {formatSignedNumber(signal.histDelta, 2)}
                      <MacdFigureSource signal={signal} solo={solo} />
                    </span>
                    <span className="inline-flex items-center gap-1 text-ink-3">Volume ratio <MetricHelp moduleId="volume-confirmation" /></span>
                    <span className="inline-flex items-center justify-end gap-1 text-right text-ink-title">{formatNumber(signal.volumeRatio, 2)}x <SignalFigureSource id="A10" signal={signal} solo={solo} /></span>
                    <span className="inline-flex items-center gap-1 text-ink-3">{isStoredRead(signal, solo) ? '60-bar low distance' : '60D low distance'} <MetricHelp moduleId="distance-from-low" /></span>
                    <span className="inline-flex items-center justify-end gap-1 text-right text-ink-title">{formatPercent(signal.distanceFromLow)} <SignalFigureSource id="A11" signal={signal} solo={solo} /></span>
                    <span className="inline-flex items-center gap-1 text-ink-3">MACD state <MetricHelp moduleId="macd" /></span>
                    <span className="text-right text-ink-title">{signal.macdState}</span>
                  </div>
                </div>
                <div>
                  <p className="inline-flex flex-wrap items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">Price vs moving averages <MetricHelp moduleId="moving-averages" /> <SignalFigureSource id="A12" signal={signal} solo={solo} /></p>
                  <div className="mt-3 space-y-3">
                    <MetricBar label="20MA" value={signal.priceVsSma20} />
                    <MetricBar label="50MA" value={signal.priceVsSma50} />
                    <MetricBar label="200MA" value={signal.priceVsSma200} />
                  </div>
                  {isStoredRead(signal) && <p className="mt-2 text-xs leading-snug text-ink-2">{STORED_BARS_LINE}</p>}
                </div>
              </div>
            </section>
          </div>
        </div>
      </details>
    </section>
  );
}
