'use client';

import { dayLabel, sessionDayWords } from '@/lib/local-day';
import type { MarketContextSnapshot } from '@/lib/market-context';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Briefcase } from 'lucide-react';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT, type LocalHolding } from '@/lib/local-portfolio';
import { WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { buildLocalPortfolioHoldings, type LocalQuotes } from '@/lib/local-dashboard';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { useDeviceCurrency } from '@/lib/use-device-currency';
import { bookOf, convert, currencyOf, isPriced, splitUnresolved, uniqueNames, type Book, type FxRates } from '@/lib/portfolio-totals';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { Notice } from '@/components/ScreenKit';
import { PortfolioAgainstIndex } from '@/components/simple/PortfolioAgainstIndex';
import { signedPct } from '@/lib/portfolio-first-card';
import { tradeCurrency } from '@/lib/symbols';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { moveDayWords, sharedSession } from '@/lib/home-words';
import { dayMove, type DayMove, type MoveDay } from '@/lib/day-move';
import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { formatCurrency, formatWholeCurrency } from '@/lib/format';

/** How long a Solo price read may take before the book says what it could not read. */
export const PRICE_WAIT_MS = 8000;

/** The last good read of a held name, with its date: a fact about one name, never part of a total. */
function PriorPrices({ rows, refreshing }: { rows: PriorQuote[]; refreshing: boolean }) {
  if (rows.length === 0) return null;
  return <div className="space-y-1 text-sm text-ink-2">
    {rows.map((row) => <p key={row.symbol}>
      {row.symbol}: last known {formatCurrency(row.price, row.currency)} per share; {refreshing ? 'refreshing' : 'latest read failed'}.{' '}
      <PriceAsOf stamp={row.asOf} symbol={row.symbol} sessionDate={row.sessionDate} source={row.source} />
    </p>)}
    <p>Prior prices are not in the current total.</p>
  </div>;
}

/** By the symbols alone, before a price has said its currency: anything listed outside the US has a suffix. The early script asks the same. */
/** Something held is listed in the US, so the card keeps room for its chart (`canChartHome`). */
const someInUsDollars = (rows: ReadonlyArray<{ symbol: string }>) => rows.some((row) => tradeCurrency(row.symbol) === 'USD');

/**
 * Whose rate a total in two currencies was worked out at, and the rate's day, for the card itself. Null when nothing in
 * the total was converted. A rate with no source named says its day alone: a source is never filled in.
 */
export function bookRateLine(book: Pick<Book, 'note'>, fx: FxRates | null | undefined): string | null {
  if (!fx || !book.note?.startsWith('Includes')) return null;
  return fx.source ? `Rate, ${fx.asOf}: ${fx.source}.` : `Rate, ${fx.asOf}.`;
}

/** By the symbols alone: the book is in more than one currency, so its total will name a rate once it is read. */
const inTwoCurrencies = (rows: ReadonlyArray<{ symbol: string }>) => new Set(rows.map((row) => tradeCurrency(row.symbol))).size > 1;

/** The widget's card: the header row, and a body only when there is something to say. */
function BookCard({ sub, sample = false, children }: { sub?: string; sample?: boolean; children?: ReactNode }) {
  return (
    <SimpleSection title={sample ? 'Sample portfolio' : 'Your portfolio'} icon={Briefcase} href="/portfolio" linkLabel="Open portfolio" sub={sub}>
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
 * "Your portfolio" on Home: its move over the latest session, its line against the S&P 500 and one total. The holdings, their price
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
        <Notice kind="trouble" headline="Your portfolio did not load." lines={['This is not an empty portfolio.']} />
      </BookCard>
    );
  }

  // A book in two currencies, with a currency to total in and a rate read: its total will name the rate, so the line
  // has its room from the first drawing and keeps it whatever the read gives.
  const rateRoom = (data.baseCurrency ?? deviceCurrency) != null && !!data.fx && inTwoCurrencies(local?.length ? local : data.portfolio) ? ('room' as const) : null;

  // A share count still being checked is waited for, but never past the price wait.
  const splitsPending = !waitedLongEnough && soloMode && holdings.some((h) => h.splitCheck === 'pending');
  if (!localRead || pricesPending || refreshing || splitsPending) {
    const waiting = (inUsDollars: boolean, rate?: 'room' | null) => (
      <PortfolioAgainstIndex head={null} total={null} rate={rate} holdings={null} inUsDollars={inUsDollars} account={false} waiting={localRead ? 'Reading prices for your portfolio' : 'Loading your portfolio'}>
        {priorRows.length ? <PriorPrices rows={priorRows} refreshing={refreshing} /> : null}
      </PortfolioAgainstIndex>
    );
    if (localRead || !soloMode) return waiting(someInUsDollars(local?.length ? local : data.portfolio), rateRoom);
    // Only this browser knows what is held, so each card is sent and the early script's word picks one before the first paint.
    return (
      <>
        <div data-setup-if="holds-us">{waiting(true)}</div>
        <div data-setup-if="holds-other">{waiting(false)}</div>
        <div data-setup-unless="holds"><BookCard sub="Nothing added yet" /></div>
      </>
    );
  }

  if (holdings.length === 0) return <BookCard sub="Nothing added yet" />;

  // A holding whose share count is unclear after a split has no value. It is left out and named, and
  // the rest of the book keeps its total and its change: one unclear holding does not blank them.
  const unresolved = holdings.filter(splitUnresolved);
  const counted = holdings.filter((h) => !splitUnresolved(h));
  const unpriced = counted.filter((h) => !isPriced(h));
  if (unpriced.length > 0 || counted.length === 0) {
    // The same card as while it was being read, at the same height: how many are not valued goes on the line that
    // already has its room, in words short enough for one line at 320 (a name no longer covered never will be, so no
    // "yet"), and Portfolio names each one, why, and where a purchase date is added.
    const all = uniqueNames(holdings).length;
    const without = uniqueNames([...unpriced, ...unresolved]).length;
    const stale = priorRows.filter((row) => !visibleQuotes[row.symbol]?.price);
    const reading = unpriced.some((h) => soloMode && !h.retired && !visibleQuotes[h.symbol]);
    return (
      <PortfolioAgainstIndex
        name={sample ? 'Sample portfolio' : 'Your portfolio'}
        sample={sample}
        account={data.mode === 'supabase'}
        holdings={holdings}
        rate={rateRoom}
        waiting={reading ? 'Still reading prices' : undefined}
        head={{
          label: sample ? 'A sample portfolio' : 'Your portfolio',
          value: 'No total yet',
          line: { figure: `${without} of ${all} holding${all === 1 ? '' : 's'}`, words: 'not valued' },
        }}
        // Short enough for one line at 320: a second line here made the row taller than the one it replaced.
        total={{ value: 'Open portfolio', second: 'Each holding and why' }}
      >
        {/* Only after the reader's own refresh: the prices it had before, for what it could not read again. */}
        {stale.length ? <PriorPrices rows={stale} refreshing={refreshing} /> : null}
      </PortfolioAgainstIndex>
    );
  }

  // The total and its move in one currency: the account's, or the one chosen on this device.
  const own = { ...data, baseCurrency: data.baseCurrency ?? deviceCurrency };
  const book = bookOf(own, counted);
  const change = bookDayChange(own, counted, soloMode ? visibleQuotes : {}, book);
  // Some names read and some not: the part that was read is shown as a part, with the rest named.
  const part = change ? null : bookPartMove(own, counted, soloMode ? visibleQuotes : {}, book.currency);
  const moved = change?.money ?? part?.money ?? 0;
  // One day is named only when every move in the figure is from that day; otherwise no single date is claimed.
  const sources = bookMoveSources(data, counted, soloMode ? visibleQuotes : {});
  const day = moveDayWords(sources);
  const oneDay = day !== 'last session';
  const doubted = counted.some((h) => h.splitCheck);
  const index = indexMove(market, data.mode === 'demo');
  const session = sharedSession(sources);
  const side = (amount: number) => (amount > 0 ? ('up' as const) : amount < 0 ? ('down' as const) : ('flat' as const));
  // Worked from the figure as printed, so a move that prints as nought is neither green nor red, and has no sign.
  const money = `${Math.round(moved) > 0 ? '+' : Math.round(moved) < 0 ? '-' : ''}${formatWholeCurrency(Math.abs(moved), book.currency)}`;
  const tone = doubted ? 'flat' : change ? side(Math.round(change.pct * 10)) : side(Math.round(moved));
  // The index's own day is said only when it is not the day in the label.
  const indexDay = !index || (index.day ? session?.day === sessionDayWords(index.day) : session?.open) ? '' : index.day ? ` on ${dayLabel(index.day).slice(0, 3)}` : ', latest';
  const indexWords = index ? `· S&P 500 ${signedPct(index.pct)}${indexDay}${index.sample ? ' (sample)' : ''}` : '· S&P 500 not read';
  const names = uniqueNames(holdings).length;
  // What the total really holds: a holding in a currency with no rate is left out of it too, not only an unclear split.
  const valued = uniqueNames(book.valued.map((row) => row.holding)).length;
  const name = sample ? 'Sample portfolio' : 'Your portfolio';

  return (
    <PortfolioAgainstIndex
      name={name}
      sample={sample}
      account={data.mode === 'supabase'}
      holdings={holdings}
      head={
        change || part
          ? {
              label: `${part ? `${part.read} of ${part.of}${sample ? ' sample' : ''} holdings` : sample ? 'A sample portfolio' : name}${oneDay ? ` ${day}` : ', latest session'}`,
              value: change ? signedPct(change.pct) : money,
              tone,
              // A part has no percent of its own: its dollars lead, and the line under them is the index's.
              line: change ? { figure: money, tone, words: indexWords } : { figure: '', words: indexWords.slice(2) },
            }
          : { label: sample ? 'A sample portfolio' : name, value: formatWholeCurrency(book.value, book.currency), line: { figure: 'Latest move not known' } }
      }
      rate={bookRateLine(book, data.fx) ?? rateRoom}
      total={{
        value: change || part ? formatWholeCurrency(book.value, book.currency) : 'Open portfolio',
        // A holding left out of the total is counted here, and named on Portfolio.
        second: `In ${valued < names ? `${valued} of ${names}` : names}${sample ? ' sample' : ''} holding${names === 1 ? '' : 's'}`,
      }}
    />
  );
}
