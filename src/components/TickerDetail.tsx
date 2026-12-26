import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight, FileCheck } from 'lucide-react';
import type { SignalRow } from '@/types/scanner';
import type { TickerIntelProps } from '@/components/tickers/TickerInsightsPanel';
import { TickerNews } from '@/components/tickers/TickerNews';
import { TickerLeadChart } from '@/components/tickers/TickerLeadChart';
import type { DailyPriceSeries } from '@/lib/live-signals';
import { SessionOpenNote } from '@/components/tickers/SessionOpenNote';
import { TickerActions } from '@/components/tickers/TickerActions';
import { RiskCard, type Risk } from '@/components/ScreenKitCards';
import { TryWithPretendMoney } from '@/components/practice/TryWithPretendMoney';
import { PriceSourceLine } from '@/components/tickers/PriceSourceLine';
import { TickerLogo } from '@/components/TickerLogo';
import { CannotTry } from '@/components/practice/CannotTry';
import { WhyOneToWatch } from '@/components/tickers/WhyOneToWatch';
import { HeadlineFigure, ICON, ListCard, Notice, PlainRow } from '@/components/ScreenKit';
import { dayChangeLine, priceNote, priceText, readNotice, unreadPrice, priceTime } from '@/lib/ticker-screen';
import { whyNotTry } from '@/lib/trading/can-try';

/**
 * The ticker page: who, the price, the two buttons with the pretend trade under them, why it is one to watch with
 * Lyra's score (its row opens to the band, the read and what moves it), how it is doing, news, what is new, the reader's book,
 * a row to More about and one source line. What the page leaves off is one tap deeper, on More
 * about (the who row and the last row open it): the setup read with what triggered it, what is missing and the risks, and the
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
  /** Whether to offer the trade check: the reader has a holding, so Portfolio has the check to open. */
  tradeCheck?: boolean;
  /** The clock the notes are read against; a test passes a fixed one. */
  now?: Date;
  /** The live engine's year of daily closes, for the price card's last month; absent when it was not read. */
  series?: DailyPriceSeries;
  /** "What could go wrong", under the price (v3 review, money screens, 1); absent for a sample row, which has no real closes. */
  risks?: Risk[];
  /** What the company does (ticker-v3.html), read by the page; absent for a sample row. */
  whatItDoes?: ReactNode;
  /** The "Who runs it" and "How it makes money" cards. On a phone they follow what the company does; on a laptop they are in the right column. */
  whoRunsIt?: ReactNode;
  /** "Where it sits", drawn between those two. */
  whereItSits?: ReactNode;
  money?: ReactNode;
  /** The "How it is doing" card (ticker-v3.html), read by the page; absent for a sample row, which has no real closes. */
  doing?: ReactNode;
  /** "News this week" (news-against-usual-v3.html): this week's stories against the name's usual week. It draws nothing for a name that is not counted. */
  newsUsual?: ReactNode;
  /** The "What is new" card (ticker-v3.html), read by the page; it draws nothing when the name has no dated item. */
  whatIsNew?: ReactNode;
  /** The tags of "Why it is one to watch" with a contract and an insider's purchase put first; without it the scan's own show. */
  watchTags?: ReactNode;
  /** "Ask about this", the last row of Why it is one to watch; left out, the card has none. */
  ask?: ReactNode;
  /** An account's own checked price level for this name, for the chart; on Solo the chart reads the device's. */
  chartLevel?: number;
  /** What the reader paid a share, when it can be said as one price (`pricePaid`). */
  paid?: number | null;
  /** The source line with the sources of What is new's rows added; without it the line names the prices only. */
  sourceLine?: ReactNode;
}

export function TickerDetail({ signal, intel, book, watching = false, tradeCheck = false, now, series, chartLevel, paid, risks = [], whatItDoes, whoRunsIt, whereItSits, money, doing, newsUsual, whatIsNew, watchTags, ask, sourceLine }: TickerDetailProps) {
  const mode = intel.pageMode;
  const unread = unreadPrice(signal, mode);
  const change = unread ? null : dayChangeLine(signal, mode);
  // An unread price is said inside the price card, under the last one; any other trouble stays above it.
  const notice = unread ? null : readNotice(signal, mode, now);
  // The practice account's own rule, so the button is never offered where it would be refused. The sample's days are
  // made up, so they are not held against it: its button opens on Sign in.
  const why = whyNotTry(signal, signal.symbol, now ?? new Date());
  const notTried = mode === 'demo' && (why?.kind === 'late' || why?.kind === 'no_day') ? null : why;
  return (
    <section className="grid gap-[12px]">
      {/* ticker-v3.html's order on a phone: who, the price with its dated chart (v3 review), what could go wrong, the two buttons, the pretend trade, why it is one to watch with the score,
          what the company does, who runs it, where it sits, how it makes money, how it is doing, news this week against usual, news, what is new, your position, More about, the source line. That is the DOM order, so
          the keyboard and a screen reader meet it as a phone shows it. On a laptop it is two columns under the
          name: the price and the reading on the left; the buttons, your position, who runs it, where it sits, how it makes money, More about and the source line on
          the right. The price card spans the buttons' row and the one under it, so a tall price card grows that
          row and never the buttons', and each column's cards stay 12px apart. */}
      <div
        className="grid gap-[12px] lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:grid-rows-[auto_auto_auto_1fr] lg:items-start lg:gap-x-[16px]"
        data-testid="ticker-screen"
      >
        {/* The who row opens More about this name, with the kit's chevron; Back there returns here. */}
        <Link href={`/tickers/${encodeURIComponent(signal.symbol)}/more`} prefetch={false} className="flex min-h-11 items-center gap-[12px] lg:col-span-2 lg:row-start-1" data-testid="ticker-who">
          <TickerLogo symbol={signal.symbol} companyName={signal.companyName} size={44} />
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-[20px] font-bold leading-[1.15] tracking-[-0.01em] text-ink">{signal.symbol}</h1>
            <p className="break-words text-[14px] text-ink-3">{signal.companyName}</p>
          </div>
          <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
        </Link>
        <div className="grid min-w-0 gap-[12px] lg:col-start-1 lg:row-span-2 lg:row-start-2" data-testid="ticker-quote">
          {notice ? <Notice kind="trouble" headline={notice.headline} facts={notice.facts} /> : null}
          <section aria-label="Price" data-testid="ticker-price" className="terminal-panel rounded-panel p-[16px]">
            <HeadlineFigure label="Price" value={priceText(signal, mode)} change={change?.text} tone={change?.tone} note={(unread ? unread.note : priceNote(signal, mode, now)) ?? undefined} />
            {/* The dated chart leads the page (v3 review, money screens, 2); an unread price draws no chart under it. */}
            {unread ? null : <TickerLeadChart symbol={signal.symbol} series={series} solo={mode === 'solo'} accountLevel={chartLevel} paid={paid} />}
            {unread ? (
              <div className="mt-[16px]">
                <Notice kind="caution" headline={unread.headline} lines={unread.lines} />
              </div>
            ) : null}
            <SessionOpenNote open={signal.priceFinal === false} behind={signal.priceBehind === true} scoredThrough={signal.scoredThrough} />
          </section>
          <RiskCard risks={risks} />
        </div>
        <div className="grid min-w-0 gap-[8px] lg:col-start-2 lg:row-start-2" data-testid="ticker-buttons">
          <TickerActions symbol={signal.symbol} watching={watching} mode={mode} check={tradeCheck} />
          {!notTried ? <TryWithPretendMoney key={signal.symbol} symbol={signal.symbol} cameFrom="stock_page" /> : signal.sample ? null : <CannotTry why={notTried} />}
        </div>
        <div className="grid min-w-0 gap-[12px] lg:col-start-1 lg:row-start-4" data-testid="ticker-reading">
          <div data-testid="ticker-score" className="min-w-0">
            <WhyOneToWatch signal={signal} mode={mode} tags={watchTags} ask={ask} />
          </div>
          {whatItDoes}
          {/* The drawing puts these two in the left order on a phone and in the right column on a laptop: one copy is always hidden. */}
          {whoRunsIt ? <div className="min-w-0 empty:hidden lg:hidden" data-testid="ticker-who-runs-phone">{whoRunsIt}</div> : null}
          {whereItSits ? <div className="min-w-0 empty:hidden lg:hidden" data-testid="ticker-where-phone">{whereItSits}</div> : null}
          {money ? <div className="min-w-0 empty:hidden lg:hidden" data-testid="ticker-money-phone">{money}</div> : null}
          {doing}
          {newsUsual}
          <TickerNews signal={signal} {...intel} />
          {whatIsNew}
        </div>
        <div className="grid min-w-0 gap-[12px] lg:col-start-2 lg:row-span-2 lg:row-start-3" data-testid="ticker-yours">
          <div data-book className="min-w-0 empty:hidden">{book}</div>
          {whoRunsIt ? <div className="min-w-0 empty:hidden max-lg:hidden" data-testid="ticker-who-runs-laptop">{whoRunsIt}</div> : null}
          {whereItSits ? <div className="min-w-0 empty:hidden max-lg:hidden" data-testid="ticker-where-laptop">{whereItSits}</div> : null}
          {money ? <div className="min-w-0 empty:hidden max-lg:hidden" data-testid="ticker-money-laptop">{money}</div> : null}
          <div data-testid="ticker-about-row">
            <ListCard label={`More about ${signal.symbol}`}>
              <PlainRow tall chevron icon={FileCheck} name={`More about ${signal.symbol}`} second="Every figure, filing and trade" href={`/tickers/${encodeURIComponent(signal.symbol)}/more`} />
            </ListCard>
          </div>
          <div data-testid="ticker-source" className="min-w-0">
            {sourceLine ?? <PriceSourceLine {...priceTime(signal, mode, now)} now={now} />}
          </div>
        </div>
      </div>
    </section>
  );
}
