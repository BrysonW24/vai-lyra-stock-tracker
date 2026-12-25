'use client';

import { dayLabel } from '@/lib/local-day';
import { HandsOver } from '@/components/HandsOver';
import { endedListing } from '@/lib/ended-listings';
import type { MarketContextSnapshot } from '@/lib/market-context';
import { moveSide } from '@/lib/updates/flat-band';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Briefcase } from 'lucide-react';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT, type LocalHolding } from '@/lib/local-portfolio';
import { WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { buildLocalPortfolioHoldings, type LocalQuotes } from '@/lib/local-dashboard';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { useDeviceCurrency } from '@/lib/use-device-currency';
import Link from 'next/link';
import { ADD_PURCHASE_DATE_HREF, bookOf, convert, currencyOf, isPriced, splitUnclearFix, splitUnclearNote, splitUnresolved, uniqueNames } from '@/lib/portfolio-totals';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { HeadlineFigure, Notice } from '@/components/ScreenKit';
import { SKELETON } from '@/components/phone/Figure';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { moveDayWords } from '@/lib/home-words';
import { dayMove, type DayMove, type MoveDay } from '@/lib/day-move';
import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { formatCurrency, formatSignedPercent, formatWholeCurrency } from '@/lib/format';

/** Past this many unread names the card gives their count, not a list. */
const MAX_NAMED = 3;

/** How long a Solo price read may take before the book says what it could not read. */
export const PRICE_WAIT_MS = 8000;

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
function BookCard({ sub, sample = false, children }: { sub?: string; sample?: boolean; children?: ReactNode }) {
  return (
    <SimpleSection title={sample ? 'Sample portfolio' : 'Your book'} icon={Briefcase} href="/portfolio" linkLabel="Open portfolio" sub={sub}>
      {children}
    </SimpleSection>
  );
}

/** Each holding's move for its latest session, by the one rule (lib/day-move): a figure with its day, or null for not known. */
function movesOf(data: DashboardData, holdings: PortfolioHolding[], quotes: LocalQuotes): (DayMove | null)[] {
  const signals = new Map(data.signals.filter((signal) => !signal.sample).map((signal) => [signal.symbol, signal]));
  return holdings.map((holding) => dayMove(holding.symbol, { signal: signals.get(holding.symbol), quote: quotes[holding.symbol], holding }));
}

/** Each holding as it stood before its latest session's move, or null where no move was read for it. */
function beforeMove(data: DashboardData, holdings: PortfolioHolding[], quotes: LocalQuotes): (PortfolioHolding | null)[] {
  const moves = movesOf(data, holdings, quotes);
  return holdings.map((holding, index) => (moves[index] ? { ...holding, marketValue: holding.marketValue / (1 + moves[index]!.pct / 100) } : null));
}

/**
 * Where each read move is dated. An ASX name, or a US name over a holiday, can be on another day than the rest
 * of the book, so the line names one day only when these agree.
 */
export function bookMoveSources(data: DashboardData, holdings: PortfolioHolding[], quotes: LocalQuotes): MoveDay[] {
  return movesOf(data, holdings, quotes).flatMap((move) => (move ? [move.day] : []));
}

/**
 * The book's move over the latest session, in the total's currency, or null when any holding in the
 * total has no move read: a change over only part of the book is not the book's change.
 * `data.baseCurrency` must be the one `book` was worked out with, so that both days are counted the same way.
 */
export function bookDayChange(
  data: DashboardData,
  holdings: PortfolioHolding[],
  quotes: LocalQuotes,
  book: { value: number; currency: string },
): { money: number; pct: number } | null {
  const before = beforeMove(data, holdings, quotes);
  if (before.length === 0 || before.some((holding) => holding === null)) return null;
  // With no currency saved the total converts nothing, so the day before converts nothing either.
  const then = bookOf({ ...data, baseCurrency: book.currency, fx: data.baseCurrency == null ? null : data.fx }, before as PortfolioHolding[]).value;
  return then > 0 ? { money: book.value - then, pct: (book.value / then - 1) * 100 } : null;
}

/**
 * When some holdings have a move and some do not: the money moved by the part that was read, how many names that is
 * of how many, and which were not read. It is said as a part, never as the book's own move. Null when every name was
 * read (bookDayChange has the whole) or none was. `data.baseCurrency` must be the one the total was worked out with.
 */
export function bookPartMove(
  data: DashboardData,
  holdings: PortfolioHolding[],
  quotes: LocalQuotes,
  currency: string,
): { money: number; read: number; of: number; unread: string[] } | null {
  const before = beforeMove(data, holdings, quotes);
  const unread = uniqueNames(holdings.filter((_, index) => before[index] === null));
  if (unread.length === 0) return null;
  // Each name's own money, then into the total's currency. Never a book of the read part alone: with no holding in the
  // total's currency, that book counts in another one, and US$10 would print as A$10. As in the total, nothing is
  // converted for a reader who saved no currency, and a name that cannot be converted is not in it.
  const rates = data.baseCurrency == null ? null : (data.fx ?? null);
  const moved = holdings.flatMap((holding, index) => {
    const then = unread.includes(holding.symbol) ? null : before[index];
    const money = then ? convert(holding.marketValue - then.marketValue, currencyOf(holding), currency, rates) : null;
    return money !== null && Number.isFinite(money) ? [{ symbol: holding.symbol, money }] : [];
  });
  // Only the names whose money is in the figure are counted as read.
  const read = new Set(moved.map((move) => move.symbol)).size;
  return read > 0 ? { money: moved.reduce((sum, move) => sum + move.money, 0), read, of: uniqueNames(holdings).length, unread } : null;
}

/**
 * "Your book" on Home: one total and its move over the latest session. The holdings, their price
 * dates and split checks are on Portfolio.
 *
 * Solo keeps holdings in this browser, so this is a client component that layers local holdings
 * exactly as PortfolioView does.
 *
 * Nothing is stated before it is known (phone standard 3a): until this device's copy has been read,
 * and in Solo until the first price read has ended, the card shows its reading state. A total is
 * never built with a price missing: the card names what could not be read instead.
 */
type PriorQuote = { symbol: string; price: number; currency: string; asOf?: string | null; sessionDate?: string; source?: string };

function datedQuote(symbol: string, quote?: LocalQuotes[string]): PriorQuote | null {
  if (!quote || !Number.isFinite(quote.price) || (quote.price ?? 0) <= 0 || !quote.currency) return null;
  if (!(quote.asOf && Number.isFinite(Date.parse(quote.asOf))) && !(quote.sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(quote.sessionDate))) return null;
  return { symbol, price: quote.price!, currency: quote.currency, asOf: quote.asOf, sessionDate: quote.sessionDate, source: quote.source };
}

/**
 * The S&P 500's move over its latest session, to set beside the book's own. Only a figure that was
 * read counts: the bundled example figures show on the demo tour alone, and say they are a sample.
 * Null is "not known", which the card says in words: never a zero standing in for it.
 */
export function indexMove(market: Pick<MarketContextSnapshot, 'sp500ChangePct' | 'source' | 'days' | 'movingAt'> | undefined, demo: boolean): { pct: number; sample: boolean; day?: string } | null {
  if (!market || market.source === 'unavailable') return null;
  if (market.source === 'sample' && !demo) return null;
  const pct = market.sp500ChangePct;
  return typeof pct === 'number' && Number.isFinite(pct)
    // Its own trading day, once that session has closed. While it is moving, no day is claimed.
    ? { pct, sample: market.source === 'sample', ...(market.days?.sp500 && !market.movingAt?.sp500 ? { day: market.days.sp500 } : {}) }
    : null;
}

export function SimpleBook({ data, market, sample = false }: { /** Look around's sample portfolio, not the reader's: the card says so. */ sample?: boolean; data: DashboardData; /** The page's market read, for the S&P 500's move beside the book's. */ market?: MarketContextSnapshot }) {
  const soloMode =
    data.mode === 'solo' ? true : data.mode === 'supabase' ? false : !isSupabaseConfigured();
  // A signed-in read is the truth as rendered; anything else waits for this device's copy.
  const serverIsTruth = !soloMode && data.generatedFrom === 'supabase';
  /** This device's holdings; null until they have been read. */
  const [local, setLocal] = useState<LocalHolding[] | null>(null);
  const [waitedLongEnough, setWaitedLongEnough] = useState(false);

  const quotes = useSoloQuotes(data.signals, soloMode);
  const deviceCurrency = useDeviceCurrency(soloMode);
  const quotesRef = useRef(quotes);
  quotesRef.current = quotes;
  const [refreshing, setRefreshing] = useState(false);
  const [prior, setPrior] = useState<Record<string, PriorQuote>>({});
  const refreshStart = useRef<LocalQuotes | null>(null);

  useEffect(() => {
    if (!soloMode) return;
    const start = () => {
      const previous = quotesRef.current;
      const held = loadLocalHoldings();
      setPrior((before) => {
        const next: Record<string, PriorQuote> = {};
        for (const holding of held) {
          const retained = datedQuote(holding.symbol, previous[holding.symbol]) ?? before[holding.symbol];
          if (retained) next[holding.symbol] = retained;
        }
        return next;
      });
      refreshStart.current = previous;
      setRefreshing(true);
    };
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, start);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, start);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, start);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, start);
    };
  }, [soloMode]);

  useEffect(() => {
    if (refreshStart.current && quotes !== refreshStart.current) {
      refreshStart.current = null;
      setRefreshing(false);
    }
  }, [quotes]);

  useEffect(() => {
    const sync = () => setLocal(loadLocalHoldings());
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
  }, []);

  const localRead = serverIsTruth || local !== null;
  const visibleQuotes = useMemo(() => {
    if (!refreshing || !local) return quotes;
    const next = { ...quotes };
    for (const holding of local) delete next[holding.symbol];
    return next;
  }, [quotes, refreshing, local]);
  const priorRows = (local ?? []).map((holding) => prior[holding.symbol]).filter((row): row is PriorQuote => Boolean(row));
  const holdings = useMemo<PortfolioHolding[]>(
    () =>
      local && (soloMode || (data.generatedFrom !== 'supabase' && local.length > 0))
        ? buildLocalPortfolioHoldings(local, data.signals, visibleQuotes, { awaitSplits: soloMode })
        : data.portfolio,
    [local, soloMode, data.portfolio, data.signals, data.generatedFrom, visibleQuotes],
  );

  useEffect(() => {
    if (!soloMode) return;
    const timer = window.setTimeout(() => setWaitedLongEnough(true), PRICE_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [soloMode]);

  // The quote read writes an entry for every held name when it ends, priced or not.
  const pricesPending = soloMode && !waitedLongEnough && (local ?? []).some((holding) => !visibleQuotes[holding.symbol]);

  if (data.unavailable) {
    return (
      <BookCard>
        <Notice kind="trouble" headline="Your book did not load." lines={['This is not an empty book.']} />
      </BookCard>
    );
  }

  // A share count still being checked is waited for, but never past the price wait.
  const splitsPending = !waitedLongEnough && soloMode && holdings.some((h) => h.splitCheck === 'pending');
  if (!localRead || pricesPending || refreshing || splitsPending) {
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

  if (holdings.length === 0) return <BookCard sub="Nothing added yet" />;

  // A holding whose share count is unclear after a split has no value. It is left out and named, and
  // the rest of the book keeps its total and its change: one unclear holding does not blank them.
  const unresolved = holdings.filter(splitUnresolved);
  const counted = holdings.filter((h) => !splitUnresolved(h));
  const unpriced = counted.filter((h) => !isPriced(h));
  if (unpriced.length > 0 || counted.length === 0) {
    const reading = unpriced.filter((h) => soloMode && !h.retired && !visibleQuotes[h.symbol]);
    const retired = unpriced.filter((h) => h.retired);
    const failed = unpriced.filter((h) => !h.retired && !h.splitUnclear && !reading.includes(h));
    const unclear = splitUnclearNote(holdings);
    return (
      <BookCard sample={sample}>
        <div className="space-y-1 text-sm text-accent">
          <p>No total until every holding can be valued.</p>
          {reading.length > 0 && <p role="status">Reading {priceOf(reading)}.</p>}
          {failed.length > 0 && <p>Could not read {priceOf(failed)} just now.</p>}
          {retired.length > 0 && <p>No longer covered, so not priced: {retired.map((h) => { const ended = endedListing(h.symbol); return ended ? `${h.symbol} (${ended.short})` : h.symbol; }).join(', ')}.</p>}
          {unclear && <p>{unclear}.</p>}
          {splitUnclearFix(unresolved, holdings).lines.map((line) => <p key={line}>{line}</p>)}
          {splitUnclearFix(unresolved, holdings).needDate.map((symbol) => (
            <HandsOver key={symbol} to="purchase-date" symbol={symbol} className="inline-flex">
              <Link href={ADD_PURCHASE_DATE_HREF} aria-label={`Add purchase date for ${symbol}`} className="inline-flex min-h-11 items-center font-semibold text-blue-info">
                Add purchase date for {symbol}
              </Link>
            </HandsOver>
          ))}
          <PriorPrices rows={priorRows.filter((row) => !visibleQuotes[row.symbol]?.price)} refreshing={refreshing} />
        </div>
      </BookCard>
    );
  }

  // The total and its move in one currency: the account's, or the one chosen on this device.
  const own = { ...data, baseCurrency: data.baseCurrency ?? deviceCurrency };
  const book = bookOf(own, counted);
  const change = bookDayChange(own, counted, soloMode ? visibleQuotes : {}, book);
  // Some names read and some not: the part that was read is shown as a part, with the rest named.
  const part = change ? null : bookPartMove(own, counted, soloMode ? visibleQuotes : {}, book.currency);
  const moved = change?.money ?? part?.money ?? 0;
  const unclearNote = unresolved.length ? splitUnclearNote(unresolved) : null;
  const unclearFix = splitUnclearFix(unresolved, holdings);
  // One day is named only when every move in the figure is from that day; otherwise no single date is claimed.
  const day = moveDayWords(bookMoveSources(data, counted, soloMode ? visibleQuotes : {}));
  const oneDay = day !== 'last session';
  const when = oneDay ? day : "over each holding's latest session";
  const sign = moved < 0 ? '-' : '+';
  const doubted = counted.some((h) => h.splitCheck);
  const index = indexMove(market, data.mode === 'demo');
  const indexSide = index ? moveSide(index.pct) : null;

  const names = uniqueNames(holdings).length;

  return (
    <BookCard sample={sample} sub={sample ? `In ${names} sample holding${names === 1 ? '' : 's'}` : undefined}>
      {/* The card's header names the total, so the figure shows no label; a screen reader still hears its name (Lyra-comms, 15 Dec). */}
      <div role="group" aria-label={sample ? 'Sample portfolio' : 'Your book'} className="space-y-2 py-2">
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
            ...(index ? [{ figure: formatSignedPercent(index.pct, 2), tone: indexSide === 'up' ? ('up' as const) : indexSide === 'down' ? ('down' as const) : ('flat' as const), words: `S&P 500, ${index.day ? dayLabel(index.day) : 'its latest session'}${index.sample ? ' (sample)' : ''}` }] : []),
          ]}
          note={index ? undefined : 'S&P 500 move not known'}
        />
        {book.note && <p className="text-xs text-ink-3">{book.note}</p>}
        {unclearNote && (
          <div className="text-xs text-accent" data-testid="book-split-unclear">
            <p>{unclearNote}.</p>
            {unclearFix.lines.map((line) => <p key={line}>{line}</p>)}
            {unclearFix.needDate.map((symbol) => (
              <HandsOver key={symbol} to="purchase-date" symbol={symbol}>
                <Link href={ADD_PURCHASE_DATE_HREF} aria-label={`Add purchase date for ${symbol}`} className="inline-flex min-h-11 items-center font-semibold text-blue-info">
                  {unclearFix.needDate.length > 1 ? `Add purchase date for ${symbol}` : 'Add purchase date'}
                </Link>
              </HandsOver>
            ))}
          </div>
        )}
        {doubted && <p className="text-xs text-accent">Portfolio names the holding whose share split is not checked.</p>}
      </div>
    </BookCard>
  );
}
