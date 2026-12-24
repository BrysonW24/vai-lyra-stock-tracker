import type { ReactNode } from 'react';
import { missingLine } from '@/lib/reading-words';
import Link from 'next/link';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { SignalRow, SignalStatus } from '@/types/scanner';
import type { TickerIntelProps } from '@/components/tickers/TickerInsightsPanel';
import { TickerNews } from '@/components/tickers/TickerNews';
import { TickerPriceChart } from '@/components/tickers/TickerPriceChart';
import type { DailyPriceSeries } from '@/lib/live-signals';
import { SetupScorecard } from '@/components/tickers/SetupScorecard';
import { ScanDeltaPanel } from '@/components/tickers/ScanDeltaPanel';
import { MetricHelp } from '@/components/education/MetricHelp';
import { SessionOpenNote } from '@/components/tickers/SessionOpenNote';
import { TickerActions } from '@/components/tickers/TickerActions';
import { PriceSourceLine } from '@/components/tickers/PriceSourceLine';
import { TickerLogo } from '@/components/TickerLogo';
import { Sentences } from '@/components/Sentences';
import { HeadlineFigure, ICON, ListCard, Notice, PlainRow, Tag, kitLabelClass } from '@/components/ScreenKit';
import { FigureSource } from '@/components/FigureSource';
import { SourceLink } from '@/components/SourceLink';
import { yahooQuoteUrl } from '@/lib/source-urls';
import { SignalFigureSource } from '@/components/SignalFigureSource';
import { STORED_HOURLY_RSI_SOURCE } from '@/lib/figures/sources';
import { MacdFigureSource } from '@/components/MacdFigureSource';
import { formatNumber, formatPercent, formatSignedNumber, formatSignedPercent, toneClass, trendArrow } from '@/lib/format';
import { isStoredRead, STORED_BARS_LINE } from '@/lib/bar-basis';
import { SCORE_TAG, STRONG_LINE, dayChangeLine, figuresShown, macdWord, priceNote, priceText, readNotice, scoreDrivers, scoreRead, scoreText } from '@/lib/ticker-screen';
import { changeText, isKnown } from '@/lib/score-words';

/**
 * The ticker page, drawn to its render (mockups/ticker.html, approved 13 Dec 2026): who, the price, the two
 * buttons, the score with the line it is judged against, the reader's book and one source line. What the
 * render leaves off is one tap deeper, in More detail: the score in words with its band and signal state, and
 * the old header tiles' figures with their source controls.
 */
interface TickerDetailProps {
  signal: SignalRow;
  /** The reader's holding or watch rule, when there is one. */
  book?: ReactNode;
  /** Live-or-sample news + calendar context, resolved server-side by the page. */
  intel: Omit<TickerIntelProps, 'signal'>;
  /** Whether the name is on the account's watchlist (a list kept on the device is read in the browser). */
  watching?: boolean;
  /** The clock the notes are read against; a test passes a fixed one. */
  now?: Date;
  /** The live engine's year of daily closes for the price card's chart; absent when it was not read. */
  series?: DailyPriceSeries;
  /** The account's checked watch level for the chart's dashed line (Solo reads its own in the browser). */
  accountLevel?: number;
  /** The "How it is doing" card (ticker-v3.html), read by the page; absent for a sample row, which has no real closes. */
  doing?: ReactNode;
  /** The "What is new" card (ticker-v3.html), read by the page; it draws nothing when the name has no dated item. */
  whatIsNew?: ReactNode;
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

export function TickerDetail({ signal, intel, book, watching = false, now, series, accountLevel, doing, whatIsNew }: TickerDetailProps) {
  const mode = intel.pageMode;
  const solo = mode === 'solo';
  const hasHourlyMove = !solo && signal.scoredOn !== 'daily' && Number.isFinite(signal.priceChange1h);
  const change = dayChangeLine(signal, mode);
  const notice = readNotice(signal, mode, now);
  const shown = figuresShown(signal, mode);
  const score = scoreText(signal, mode);
  const tag = shown ? SCORE_TAG[signal.status] : undefined;
  const read = scoreRead(signal, solo);
  const drivers = shown ? (
    <div data-testid="ticker-drivers">
      <ListCard title="What moves the score">
        {scoreDrivers(signal, solo).map((row) => (
          <PlainRow key={row.name} name={row.name} value={row.value} tone={row.tone} />
        ))}
      </ListCard>
    </div>
  ) : null;
  return (
    <section className="grid gap-[12px]">
      {/* The render's part, ending at the source line, in its phone order: who, the price and its chart, the two
          buttons, score, your book, what moves the score, news, More detail, the source line. That is the DOM order, so the
          keyboard and a screen reader meet it as a phone shows it. On a laptop each piece takes its place in the
          render's columns: who, the price, what moves the score and news on the left; the buttons, score, your book
          and the source line on the right. The right column sets the rows: the buttons, score, your book, then the
          source line in a row that stretches. The price card spans score, book and that stretching row, so a tall
          price card grows the last row, not the score's, and the right column's cards stay 12px apart; the source
          line moves up under the score when there is no book to draw. What moves the score and news start in the row
          after, under the price card. */}
      <div
        className="grid gap-[12px] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:grid-rows-[auto_auto_auto_1fr_auto] lg:items-start lg:gap-x-[16px] lg:[&:has(>[data-book]:empty)>[data-source]]:row-start-3"
        data-testid="ticker-screen"
      >
        {/* The who row opens More about this name, with the kit's chevron; Back there returns here. */}
        <Link href={`/tickers/${encodeURIComponent(signal.symbol)}/more`} prefetch={false} className="flex min-h-11 items-center gap-[12px] lg:col-start-1 lg:row-start-1" data-testid="ticker-who">
          <TickerLogo symbol={signal.symbol} companyName={signal.companyName} size={44} />
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-[20px] font-bold leading-[1.15] tracking-[-0.01em] text-ink">{signal.symbol}</h1>
            <p className="break-words text-[14px] text-ink-3">{signal.companyName}</p>
          </div>
          <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
        </Link>
        <div className="grid min-w-0 gap-[12px] lg:col-start-1 lg:row-span-3 lg:row-start-2" data-testid="ticker-quote">
          {notice ? <Notice kind="trouble" headline={notice.headline} facts={notice.facts} /> : null}
          <section aria-label="Price" data-testid="ticker-price" className="terminal-panel rounded-panel p-[16px]">
            <HeadlineFigure label="Price" value={priceText(signal, mode)} change={change.text} tone={change.tone} note={priceNote(signal, mode, now) ?? undefined} />
            <SessionOpenNote open={signal.priceFinal === false} behind={signal.priceBehind === true} scoredThrough={signal.scoredThrough} />
            <TickerPriceChart symbol={signal.symbol} series={series} solo={solo} accountLevel={accountLevel} />
          </section>
        </div>
        <div className="min-w-0 lg:col-start-2 lg:row-start-1">
          <TickerActions symbol={signal.symbol} watching={watching} mode={mode} />
        </div>
        <section aria-label="Score" data-testid="ticker-score" className="terminal-panel rounded-panel p-[16px] lg:col-start-2 lg:row-start-2">
          <p className={kitLabelClass}>Score</p>
          <p className="mt-[2px] flex items-baseline gap-2">
            <span className="font-mono text-[34px] font-bold leading-none tracking-[-0.02em] tabular-nums text-ink">{score}</span>
            {tag ? (
              <span className="ml-auto">
                <Tag kind={tag.kind}>{tag.word}</Tag>
              </span>
            ) : null}
          </p>
          <p className="mt-[12px] text-xs leading-relaxed text-ink-3">{STRONG_LINE}</p>
          {/* The read, as ticker.html: the band, momentum and the low, in the engine's own states. */}
          {shown ? (
            <div className="mt-[12px] text-sub leading-relaxed text-ink-2" data-testid="ticker-score-read">
              <Sentences headline={read[0]} lines={read.slice(1)} headlineClassName="font-semibold text-ink" />
            </div>
          ) : null}
        </section>
        <div data-book className="min-w-0 empty:hidden lg:col-start-2 lg:row-start-3">{book}</div>
        <div className="grid min-w-0 gap-[12px] empty:hidden lg:col-start-1 lg:row-start-5" data-testid="ticker-moves-news">
          {drivers}
          {/* ticker-v3.html: How it is doing sits just before the news. */}
          {doing}
          <TickerNews signal={signal} {...intel} />
          {/* ticker-v3.html: What is new follows the news. */}
          {whatIsNew}
        </div>

        {/* Save and Share, the chart with indicators, the month of prices, earnings, past setups, company figures,
            insider trades and the research summary are one tap away on More about (the who row above). The setup read
            and the three lists are one tap deeper, in More detail (Lyra-comms ruling 10, 20 Dec 2026): the last row
            above the source line, which ends the page as the render draws it. On a laptop it takes the full width
            under both columns, so its tables keep their room. */}
      <details className="group/more terminal-panel min-w-0 rounded-panel p-3 lg:col-span-2 lg:row-start-6" data-testid="ticker-more">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 text-[12px] font-semibold text-ink-2 sm:min-h-[28px] [&::-webkit-details-marker]:hidden">
          <span>More detail: the setup read, what is missing, risks, RSI, MACD, moving averages and the change since yesterday</span>
          <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-ink-3 transition-transform group-open/more:rotate-180" />
        </summary>
        <div className="mt-3 space-y-3">
          {/* The score in words, moved here from under the symbol: the render's score card shows the number and its tag. */}
          <p className="max-w-xl text-[13px] leading-5 text-ink-2" data-testid="ticker-plain-read">
            {isKnown(signal.score) ? `Score ${signal.score} out of 100, ${SCORE_BAND_CLAUSE[signal.status]}.` : 'No score yet.'} {signal.lifecycleState !== 'unchanged' && `Signal state: ${signal.lifecycleState === 'new_signal' ? 'new signal' : signal.lifecycleState}. `}This is the oversold-recovery score: higher means a more beaten-down stock that has started to turn up. It is research, not a call to buy or sell.
          </p>
          {/* Row 525's link to the original quote page, moved here from the top of the page with the price tile. */}
          {signal.sample !== true && <SourceLink name="Yahoo Finance" href={yahooQuoteUrl(signal.symbol)} readAt={signal.lastUpdated} />}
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
        </div>
      </details>
        <div data-source data-testid="ticker-source" className="min-w-0 lg:col-start-2 lg:row-start-4">
          <PriceSourceLine readAt={signal.sample === true ? null : signal.lastUpdated} now={now} />
        </div>
      </div>
    </section>
  );
}
