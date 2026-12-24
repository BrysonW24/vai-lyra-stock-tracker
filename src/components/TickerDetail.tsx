import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { SignalRow } from '@/types/scanner';
import type { TickerIntelProps } from '@/components/tickers/TickerInsightsPanel';
import { TickerNews } from '@/components/tickers/TickerNews';
import { TickerPriceChart } from '@/components/tickers/TickerPriceChart';
import type { DailyPriceSeries } from '@/lib/live-signals';
import { SessionOpenNote } from '@/components/tickers/SessionOpenNote';
import { TickerActions } from '@/components/tickers/TickerActions';
import { PriceSourceLine } from '@/components/tickers/PriceSourceLine';
import { TickerLogo } from '@/components/TickerLogo';
import { Sentences } from '@/components/Sentences';
import { HeadlineFigure, ICON, ListCard, Notice, PlainRow, Tag, kitLabelClass } from '@/components/ScreenKit';
import { SCORE_TAG, STRONG_LINE, dayChangeLine, figuresShown, priceNote, priceText, readNotice, scoreDrivers, scoreRead, scoreText } from '@/lib/ticker-screen';

/**
 * The ticker page: who, the price, the two buttons, the score with the line it is judged against, the reader's
 * book, what moves the score, how it is doing, news and one source line. What the page leaves off is one tap deeper, on More
 * about (the who row opens it): the setup read with what triggered it, what is missing and the risks, and the
 * figures behind the score with their source controls (mockups/ticker-v3.html, approved 24 Dec 2026; they are
 * `SetupReadPanel` and `ScoreFiguresPanel` in tickers/ScoreDetail.tsx).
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

export function TickerDetail({ signal, intel, book, watching = false, now, series, accountLevel, doing, whatIsNew }: TickerDetailProps) {
  const mode = intel.pageMode;
  const solo = mode === 'solo';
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
          buttons, score, your book, what moves the score, news, the source line. That is the DOM order, so the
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

        <div data-source data-testid="ticker-source" className="min-w-0 lg:col-start-2 lg:row-start-4">
          <PriceSourceLine readAt={signal.sample === true ? null : signal.lastUpdated} now={now} />
        </div>
      </div>
    </section>
  );
}
