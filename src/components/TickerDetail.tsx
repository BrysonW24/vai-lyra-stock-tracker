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
import { WhyOneToWatch } from '@/components/tickers/WhyOneToWatch';
import { HeadlineFigure, ICON, Notice } from '@/components/ScreenKit';
import { dayChangeLine, priceNote, priceText, readNotice } from '@/lib/ticker-screen';

/**
 * The ticker page: who, the price, the two buttons, why it is one to watch with
 * Lyra's score (its row opens to the band, the read and what moves it), the reader's book, how it is doing, news and one source line. What the page leaves off is one tap deeper, on More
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
  /** The tags of "Why it is one to watch" with a contract and an insider's purchase put first; without it the scan's own show. */
  watchTags?: ReactNode;
}

export function TickerDetail({ signal, intel, book, watching = false, now, series, accountLevel, doing, whatIsNew, watchTags }: TickerDetailProps) {
  const mode = intel.pageMode;
  const solo = mode === 'solo';
  const change = dayChangeLine(signal, mode);
  const notice = readNotice(signal, mode, now);
  return (
    <section className="grid gap-[12px]">
      {/* The render's part, ending at the source line, in its phone order: who, the price and its chart, the two
          buttons, score, your book, how it is doing, news, the source line. That is the DOM order, so the
          keyboard and a screen reader meet it as a phone shows it. On a laptop each piece takes its place in the
          render's columns: who, the price, how it is doing and news on the left; the buttons, score, your book
          and the source line on the right. The right column sets the rows: the buttons, score, your book, then the
          source line in a row that stretches. The price card spans score, book and that stretching row, so a tall
          price card grows the last row, not the score's, and the right column's cards stay 12px apart; the source
          line moves up under the score when there is no book to draw. How it is doing and news start in the row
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
        <div data-testid="ticker-score" className="min-w-0 lg:col-start-2 lg:row-start-2">
          <WhyOneToWatch signal={signal} mode={mode} tags={watchTags} />
        </div>
        <div data-book className="min-w-0 empty:hidden lg:col-start-2 lg:row-start-3">{book}</div>
        <div className="grid min-w-0 gap-[12px] empty:hidden lg:col-start-1 lg:row-start-5" data-testid="ticker-moves-news">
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
