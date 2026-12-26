import { missingLine } from '@/lib/reading-words';
import type { SignalRow, SignalStatus } from '@/types/scanner';
import type { TickerIntelProps } from '@/components/tickers/TickerInsightsPanel';
import { SetupScorecard } from '@/components/tickers/SetupScorecard';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';
import { ScanDeltaPanel } from '@/components/tickers/ScanDeltaPanel';
import { MetricHelp } from '@/components/education/MetricHelp';
import { FigureSource } from '@/components/FigureSource';
import { SourceLink } from '@/components/SourceLink';
import { yahooQuoteUrl } from '@/lib/source-urls';
import { SignalFigureSource } from '@/components/SignalFigureSource';
import { STORED_HOURLY_RSI_SOURCE } from '@/lib/figures/sources';
import { MacdFigureSource } from '@/components/MacdFigureSource';
import { formatNumber, formatPercent, formatSignedNumber, formatSignedPercent, toneClass, trendArrow } from '@/lib/format';
import { isStoredRead, STORED_BARS_LINE } from '@/lib/bar-basis';
import { figuresShown, macdWord, priceNote, priceText, scoreText, priceTime } from '@/lib/ticker-screen';
import { changeText, isKnown } from '@/lib/score-words';
import { Sentences } from '@/components/Sentences';

/**
 * The score's detail, one tap down from the stock page on More about (mockups/ticker-v3.html, approved
 * 24 Dec 2026: the full table of figures stays behind its own rows and "More about"). These two panels are the
 * stock page's old "More detail" block, whole: the setup read with what triggered it, what is missing and the
 * risks; and the figures behind the score with their source controls, the moving averages and the change since
 * the scan before. Nothing was dropped on the way.
 */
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
          <p className="text-sm text-ink-3">Nothing listed.</p>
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

/** The setup read: the score in words, the link to the quote page, the scorecard and the three lists. */
export function SetupReadPanel({ signal, solo }: { signal: SignalRow; solo: boolean }) {
  return (
    <div className="space-y-3" data-testid="more-setup-read">
      {/* The score in words, moved here from under the symbol: the render's score card shows the number and its tag. */}
      <div className="max-w-xl text-[13px] leading-5 text-ink-2" data-testid="ticker-plain-read">
        <Sentences
          plain
          headline={isKnown(signal.score) ? `${signal.sample === true ? 'Sample score' : 'Score'} ${signal.score} out of 100, ${SCORE_BAND_CLAUSE[signal.status]}.` : 'No score yet.'}
          lines={[
            signal.lifecycleState !== 'unchanged' && `Signal state: ${signal.lifecycleState === 'new_signal' ? 'new signal' : signal.lifecycleState}.`,
            'This is the oversold-recovery score: higher means a more beaten-down stock that has started to turn up.',
            'It is research, not a call to buy or sell.',
          ]}
        />
      </div>
      {/* The setup read and why it triggered, what is missing and the risks, moved here from the page body: the
          render (mockups/ticker.html) ends the page at the source line. */}
      <SetupScorecard signal={signal} solo={solo} />
      <section className="terminal-panel rounded-panel p-4" data-testid="ticker-explanation">
        <div className="grid gap-5 md:grid-cols-3">
          <ExplanationList title="Triggered because" items={signal.explanation.triggeredBecause} tone="text-positive" />
          <ExplanationList title="Missing confirmation" items={signal.explanation.missingConfirmation.map((line) => missingLine(line, signal))} tone="text-accent" />
          <ExplanationList title="Risk notes" items={signal.explanation.riskNotes} tone="text-negative" />
        </div>
      </section>
    </div>
  );
}

/** The figures behind the score, each with where it comes from, and what changed since the scan before. */
export function ScoreFiguresPanel({ signal, mode }: { signal: SignalRow; mode: TickerIntelProps['pageMode'] }) {
  const solo = mode === 'solo';
  const hasHourlyMove = !solo && signal.scoredOn !== 'daily' && Number.isFinite(signal.priceChange1h);
  const shown = figuresShown(signal, mode);
  const score = scoreText(signal, mode);
  const time = priceTime(signal, mode);
  // The line above dates the score. While a session is open the price is newer, so it says its own day.
  const priceDay = priceNote(signal, mode);
  return (
    <div className="space-y-3" data-testid="more-score-figures">
      {/* Row 525's link to the original quote page, beside the price it is the source of. */}
      {signal.sample !== true && <SourceLink name={time.at ? `Yahoo Finance, ${time.at}` : time.scored ? `Yahoo Finance, readings to ${time.scored}` : 'Yahoo Finance'} href={yahooQuoteUrl(signal.symbol)} readAt={time.readAt} />}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
            <ScanDeltaPanel signal={signal} solo={solo} />
    
            <section className="terminal-panel rounded-panel p-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">Current metrics</p>
                  <p className="mt-1 text-[10px] leading-snug text-ink-dim">Select the ? on any metric for what it means and a link into the academy.</p>
                  {/* Each row is 44px, so a figure's 44px source or help control stays inside its own row (the
                      walk on 17 Dec found them reaching 19px into the next row at 8px apart). A value is known by its
                      text-right, not by its position, so one extra child cannot push values to the wrong side. */}
                  <div className="mt-3 grid grid-cols-2 gap-x-4 font-mono text-xs [&>*]:flex [&>*]:min-h-[44px] [&>*]:items-center [&>.text-right]:justify-end">
                    {/* The price, move and score tiles left the top of the page for the render's cards. Their figures
                        and source controls stay here, one tap deeper; a stored hourly scan keeps its hourly move. */}
                    <span className="inline-flex items-center gap-1 text-ink-3">Price <FigureSource id="A01" label="the price" asOf={signal.lastUpdated} sample={signal.sample === true} /></span>
                    <span className="text-right text-ink-title">{priceText(signal, mode)}</span>
                    <span className="inline-flex items-center gap-1 text-ink-3">{hasHourlyMove ? '1H / 1D' : '1D'} <FigureSource id="A03" label="the price movement" asOf={signal.lastUpdated} sample={signal.sample === true} /></span>
                    <span className={`text-right ${shown ? toneClass(hasHourlyMove ? signal.priceChange1h : signal.priceChange1d) : 'text-ink-3'}`}>
                      {shown ? `${hasHourlyMove ? `${formatSignedPercent(signal.priceChange1h)} / ` : ''}${formatSignedPercent(signal.priceChange1d)}` : '-'}
                    </span>
                    {priceDay ? <span className="col-span-2 text-ink-3" data-metrics-price-day>Price and move: {priceDay.charAt(0).toLowerCase() + priceDay.slice(1)}</span> : null}
                    <span className="inline-flex items-center gap-1 text-ink-3">Score <FigureSource id="A04" label="the score" asOf={signal.lastUpdated} sample={signal.sample === true} /></span>
                    <span className="inline-flex items-center justify-end gap-1 text-right text-ink-title">
                      {score === '-' ? '-' : `${score}/100`}
                      {score === '-' ? null : <span className={toneClass(signal.scoreDelta)}>{changeText(signal.scoreDelta, signal.score)}</span>}
                      <SignalFigureSource id="A25" signal={signal} solo={solo} />
                    </span>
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
                    {/* The same word as the score card; "Tracked" or "Not scanned" (no state) shows as a dash. */}
                    <span className="text-right text-ink-title">{macdWord(signal.macdState)}</span>
                  </div>
                </div>
                <div>
                  <p className="inline-flex flex-wrap items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">Price vs moving averages{' '}
                    {/* Two 44px tap areas on 16px marks: 28px apart, so neither reaches into the other (walk, 17 Dec). */}
                    <span className="inline-flex items-center gap-[28px]"><MetricHelp moduleId="moving-averages" /><SignalFigureSource id="A12" signal={signal} solo={solo} /></span></p>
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
      {score === '-' ? null : <ScoreLabel />}
    </div>
  );
}
