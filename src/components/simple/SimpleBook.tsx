'use client';

import type { MarketContextSnapshot } from '@/lib/market-context';
import { moveSide } from '@/lib/updates/flat-band';
import type { ReactNode } from 'react';
import { Briefcase } from 'lucide-react';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import Link from 'next/link';
import { bookDayChange, bookMoveSources, bookPartMove } from '@/lib/home-book';
import { addPurchaseDateHref, splitUnclearFix, splitUnclearNote, uniqueNames } from '@/lib/portfolio-totals';
import { useHomeBook, type PriorQuote } from '@/lib/use-home-book';
import { HeadlineFigure, Notice } from '@/components/ScreenKit';
import { SKELETON } from '@/components/phone/Figure';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { moveDayWords } from '@/lib/home-words';
import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { formatCurrency, formatSignedPercent, formatWholeCurrency } from '@/lib/format';

// The sums and the reading moved to their own files; the pages that already ask here still find them.
export { bookDayChange, bookMoveSources, bookPartMove } from '@/lib/home-book';
export { PRICE_WAIT_MS } from '@/lib/use-home-book';

/** Past this many unread names the card gives their count, not a list. */
const MAX_NAMED = 3;

/** "BHP.AX's price", or "prices for BHP.AX, CBA.AX". */
function priceOf(rows: PortfolioHolding[]): string {
  const names = uniqueNames(rows);
  return names.length === 1 ? `${names[0]}'s price` : `prices for ${names.join(', ')}`;
}

/** The last good read of a held name, with its date: a fact about one name, never part of a total. */
function PriorPrices({ rows, refreshing }: { rows: PriorQuote[]; refreshing: boolean }) {
  if (rows.length === 0) return null;
  return <div className="space-y-1 text-sm text-ink-2">
    {rows.map((row) => <p key={row.symbol}>
      {row.symbol}: last known {formatCurrency(row.price, row.currency)} per share; {refreshing ? 'refreshing' : 'latest read failed'}.{' '}
      <PriceAsOf stamp={row.asOf} symbol={row.symbol} sessionDate={row.sessionDate} source={row.source} />
    </p>)}
    <p>Prior prices are not in the total.</p>
  </div>;
}

/** Home's first card has no header row: its figure names it, and the row at its foot opens Portfolio. */
function BookCard({ busy = false, children }: { busy?: boolean; children: ReactNode }) {
  return (
    <section aria-label={NAME} aria-busy={busy || undefined} className="terminal-panel grid gap-[12px] overflow-hidden rounded-panel p-[16px]">
      {children}
    </section>
  );
}

/** The last row, edge to edge: the total, and the way to Portfolio. */
function TotalRow({ value, holdings }: { value: string; holdings: number }) {
  return (
    <ul className="-mx-[16px] -mb-[16px] border-t border-line [&>li]:px-[16px]">
      <PlainRow tall chevron name={value} second={holdings === 1 ? 'In 1 holding' : `In ${holdings} holdings`} href="/portfolio" />
    </ul>
  );
}

/**
 * The S&P 500's move over its latest session, to set beside the book's own. Only a figure that was
 * read counts: the bundled example figures show on the demo tour alone, and say they are a sample.
 * Null is "not known", which the card says in words: never a zero standing in for it.
 */
export function indexMove(market: Pick<MarketContextSnapshot, 'sp500ChangePct' | 'source'> | undefined, demo: boolean): { pct: number; sample: boolean } | null {
  if (!market || market.source === 'unavailable') return null;
  if (market.source === 'sample' && !demo) return null;
  const pct = market.sp500ChangePct;
  return typeof pct === 'number' && Number.isFinite(pct) ? { pct, sample: market.source === 'sample' } : null;
}

/**
 * "Your portfolio today", Home's first card, as home-v3.html draws it (the founder approved it on 24 Dec 2026):
 * the day's move as the one big figure, the money it came to beside the S&P 500's day, then your line against
 * the S&P 500 (`BookAgainstIndex`), then the total, which opens Portfolio.
 *
 * Solo keeps holdings in this browser, so this is a client component: `useHomeBook` reads them.
 *
 * Nothing is stated before it is known (phone standard 3a): until the holdings and their first prices have been
 * read the card is grey outlines. A total is never built with a price missing: the card names what could not be
 * read. With no move read the total leads instead, under the day its prices are from.
 */
export function SimpleBook({ data, market }: { data: DashboardData; /** The page's market read, for the S&P 500's move beside the book's. */ market?: MarketContextSnapshot }) {
  const { state, soloMode, localRead, refreshing, priorRows, quotes, holdings, counted, unresolved, unpriced, book } = useHomeBook(data);

  if (state === 'unavailable') {
    return (
      <BookCard>
        <Notice kind="trouble" headline="Your portfolio did not load." lines={['This is not an empty portfolio.']} />
      </BookCard>
    );
  }

  if (state === 'reading') {
    return (
      <BookCard busy>
        <span aria-hidden data-skeleton className={`block h-[34px] w-2/5 ${SKELETON}`} />
        <span aria-hidden data-skeleton className={`block h-[44px] w-[70%] ${SKELETON}`} />
        <ChartOutline />
        <span aria-hidden data-skeleton className={`block h-[44px] ${SKELETON}`} />
        <p role="status" className="sr-only">{localRead ? 'Reading prices for your portfolio' : 'Loading your portfolio'}</p>
        <PriorPrices rows={priorRows} refreshing={refreshing} />
      </BookCard>
    );
  }

  if (state === 'empty') return <SimpleSection title={NAME} icon={Briefcase} href="/portfolio" linkLabel="Open portfolio" sub="Nothing added yet" />;

  if (state === 'unvalued') {
    const reading = unpriced.filter((h) => soloMode && !h.retired && !quotes[h.symbol]);
    const retired = unpriced.filter((h) => h.retired);
    const failed = unpriced.filter((h) => !h.retired && !h.splitUnclear && !reading.includes(h));
    const unclear = splitUnclearNote(holdings);
    return (
      <BookCard>
        <h2 className={kitLabelClass}>{NAME}</h2>
        <div className="space-y-1 text-sm text-accent">
          <p>No total until every holding can be valued.</p>
          {reading.length > 0 && <p role="status">Reading {priceOf(reading)}.</p>}
          {failed.length > 0 && <p>Could not read {priceOf(failed)} just now.</p>}
          {retired.length > 0 && <p>No longer covered, so not priced: {retired.map((h) => h.symbol).join(', ')}.</p>}
          {unclear && <p>{unclear}.</p>}
          {splitUnclearFix(unresolved, holdings).lines.map((line) => <p key={line}>{line}</p>)}
          {splitUnclearFix(unresolved, holdings).needDate.map((symbol) => (
            <Link key={symbol} href={addPurchaseDateHref(symbol)} aria-label={`Add purchase date for ${symbol}`} className="inline-flex min-h-11 items-center font-semibold text-blue-info">
              Add purchase date for {symbol}
            </Link>
          ))}
          <PriorPrices rows={priorRows.filter((row) => !quotes[row.symbol]?.price)} refreshing={refreshing} />
        </div>
      </BookCard>
    );
  }

  const change = bookDayChange(data, counted, quotes, book);
  // Some names read and some not: the part that was read is shown as a part, with the rest named.
  const part = change ? null : bookPartMove(data, counted, quotes, book.currency);
  const unclearNote = unresolved.length ? splitUnclearNote(unresolved) : null;
  const unclearFix = splitUnclearFix(unresolved, holdings);
  const doubted = counted.some((h) => h.splitCheck);
  const total = formatWholeCurrency(book.value, book.currency);
  const money = (value: number) => {
    const whole = Math.round(value);
    return `${whole > 0 ? '+' : whole < 0 ? '-' : ''}${formatWholeCurrency(Math.abs(value), book.currency)}`;
  };
  const index = indexMove(market, data.mode === 'demo');
  const indexWords = index ? `S&P 500 ${formatMove(index.pct)}${index.sample ? ' (sample)' : ''}` : 'S&P 500 move not known';
  // One day is named only when every move in the figure is from that day; otherwise no single date is claimed.
  const day = moveDayWords(bookMoveSources(data, counted, quotes));
  const session = day === 'today' ? undefined : day.startsWith('on ') ? `${day.slice(3)}'s session` : 'Each at its latest session';
  const pricesFrom = pricedDay(counted);

  return (
    <BookCard>
      {change ? (
        <HeadlineFigure
          label="Your portfolio today"
          value={formatMove(change.pct)}
          valueTone={doubted ? 'flat' : moveSide(change.pct)}
          lines={[{ figure: money(change.money), tone: 'flat', words: `· ${indexWords}` }]}
          note={session}
        />
      ) : part ? (
        // The figure leads; then how much of the portfolio it covers and what was not read. A long list is counted, not named.
        <HeadlineFigure
          label="Part of your portfolio today"
          value={money(part.money)}
          valueTone={doubted || Math.round(part.money) === 0 ? 'flat' : part.money > 0 ? 'up' : 'down'}
          lines={[
            { figure: `${part.read} of ${part.of} holdings`, tone: 'flat', words: `· no move read for ${part.unread.length > MAX_NAMED ? `${part.unread.length} holdings` : part.unread.join(', ')}` },
            ...(index ? [{ figure: formatMove(index.pct), tone: 'flat' as const, words: `S&P 500${index.sample ? ' (sample)' : ''}` }] : []),
          ]}
          note={session}
        />
      ) : (
        <>
          <HeadlineFigure label={NAME} value={total} note={pricesFrom ? `At the last prices Lyra read, ${pricesFrom}` : 'At the last prices Lyra read'} />
          <Notice kind="caution" headline="Today's move could not be read just now." />
        </>
      )}
      {canDrawYou(counted) ? <BookAgainstIndex holdings={counted} account={!soloMode} /> : null}
      {book.note && <p className="text-xs text-ink-3">{book.note}</p>}
      {unclearNote && (
        <div className="text-xs text-accent" data-testid="book-split-unclear">
          <p>{unclearNote}.</p>
          {unclearFix.lines.map((line) => <p key={line}>{line}</p>)}
          {unclearFix.needDate.map((symbol) => (
            <Link key={symbol} href={addPurchaseDateHref(symbol)} aria-label={`Add purchase date for ${symbol}`} className="inline-flex min-h-11 items-center font-semibold text-blue-info">
              {unclearFix.needDate.length > 1 ? `Add purchase date for ${symbol}` : 'Add purchase date'}
            </Link>
          ))}
        </div>
      )}
      {doubted && <p className="text-xs text-accent">Portfolio names the holding whose share split is not checked.</p>}
      <TotalRow value={total} holdings={uniqueNames(counted).length} />
    </BookCard>
  );
}
