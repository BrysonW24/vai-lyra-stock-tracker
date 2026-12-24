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
    <p>Prior prices are not in the current book total.</p>
  </div>;
}

/** The widget's card: the header row, and a body only when there is something to say. */
function BookCard({ sub, children }: { sub?: string; children?: ReactNode }) {
  return (
    <SimpleSection title="Your book" icon={Briefcase} href="/portfolio" linkLabel="Open portfolio" sub={sub}>
      {children}
    </SimpleSection>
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
 * "Your book" on Home: one total and its move over the latest session. The holdings, their price
 * dates and split checks are on Portfolio.
 *
 * Solo keeps holdings in this browser, so this is a client component: `useHomeBook` reads them.
 *
 * Nothing is stated before it is known (phone standard 3a): until this device's copy has been read,
 * and in Solo until the first price read has ended, the card shows its reading state. A total is
 * never built with a price missing: the card names what could not be read instead.
 */
export function SimpleBook({ data, market }: { data: DashboardData; /** The page's market read, for the S&P 500's move beside the book's. */ market?: MarketContextSnapshot }) {
  const { state, soloMode, localRead, refreshing, priorRows, quotes, holdings, counted, unresolved, unpriced, book, own } = useHomeBook(data);

  if (state === 'unavailable') {
    return (
      <BookCard>
        <Notice kind="trouble" headline="Your book did not load." lines={['This is not an empty book.']} />
      </BookCard>
    );
  }

  if (state === 'reading') {
    return (
      <BookCard>
        <div aria-busy="true" className="space-y-2">
          <span data-skeleton className={`block h-8 w-40 ${SKELETON}`} />
          <p role="status" className="text-sm text-ink-2">{localRead ? 'Reading prices for your book' : 'Loading your book'}</p>
          <PriorPrices rows={priorRows} refreshing={refreshing} />
        </div>
      </BookCard>
    );
  }

  if (state === 'empty') return <BookCard sub="Nothing added yet" />;

  if (state === 'unvalued') {
    const reading = unpriced.filter((h) => soloMode && !h.retired && !quotes[h.symbol]);
    const retired = unpriced.filter((h) => h.retired);
    const failed = unpriced.filter((h) => !h.retired && !h.splitUnclear && !reading.includes(h));
    const unclear = splitUnclearNote(holdings);
    return (
      <BookCard>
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

  // `own` carries the currency the total was counted in, so the move is counted the same way.
  const change = bookDayChange(own, counted, quotes, book);
  // Some names read and some not: the part that was read is shown as a part, with the rest named.
  const part = change ? null : bookPartMove(own, counted, quotes, book.currency);
  const moved = change?.money ?? part?.money ?? 0;
  const unclearNote = unresolved.length ? splitUnclearNote(unresolved) : null;
  const unclearFix = splitUnclearFix(unresolved, holdings);
  // One day is named only when every move in the figure is from that day; otherwise no single date is claimed.
  const day = moveDayWords(bookMoveSources(data, counted, quotes));
  const oneDay = day !== 'last session';
  const when = oneDay ? day : "over each holding's latest session";
  const sign = moved < 0 ? '-' : '+';
  const doubted = counted.some((h) => h.splitCheck);
  const index = indexMove(market, data.mode === 'demo');
  const indexSide = index ? moveSide(index.pct) : null;

  return (
    <BookCard>
      {/* The card's header names the total, so the figure shows no label; a screen reader still hears its name (Lyra-comms, 15 Dec). */}
      <div role="group" aria-label="Your book" className="space-y-2 py-2">
        <HeadlineFigure
          value={formatWholeCurrency(book.value, book.currency)}
          change={
            change
              ? `${sign}${formatWholeCurrency(Math.abs(change.money), book.currency)} (${sign}${Math.abs(change.pct).toFixed(2)}%) ${when}`
              : part
                ? `${sign}${formatWholeCurrency(Math.abs(part.money), book.currency)} ${when}`
                : undefined
          }
          tone={(!change && !part) || doubted ? 'flat' : moved > 0 ? 'up' : moved < 0 ? 'down' : 'flat'}
          // Not known is said in words. A missing move is never drawn as nothing, and never as zero.
          sub={change || part ? undefined : 'Latest move not known'}
          lines={[
            // The figure leads; then how much of the book it covers and what was not read. A long list is counted, not named.
            ...(part ? [{ figure: `${part.read} of ${part.of} holdings`, tone: 'flat' as const, words: `· no move read for ${part.unread.length > MAX_NAMED ? `${part.unread.length} holdings` : part.unread.join(', ')}${oneDay ? ` ${when}` : ''}` }] : []),
            ...(index ? [{ figure: formatSignedPercent(index.pct, 2), tone: indexSide === 'up' ? ('up' as const) : indexSide === 'down' ? ('down' as const) : ('flat' as const), words: `S&P 500, its latest session${index.sample ? ' (sample)' : ''}` }] : []),
          ]}
          note={index ? undefined : 'S&P 500 move not known'}
        />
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
      </div>
    </BookCard>
  );
}
