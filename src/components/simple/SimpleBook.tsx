'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Briefcase } from 'lucide-react';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT, type LocalHolding } from '@/lib/local-portfolio';
import { WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { buildLocalPortfolioHoldings, type LocalQuotes } from '@/lib/local-dashboard';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { useDeviceCurrency } from '@/lib/use-device-currency';
import { bookOf, isPriced, NO_COST, hasCost, splitCaveat, splitUnclearNote } from '@/lib/portfolio-totals';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { TickerLogo } from '@/components/TickerLogo';
import { EmptyState } from '@/components/phone/EmptyState';
import { FigureText, SKELETON } from '@/components/phone/Figure';
import { ListRow } from '@/components/phone/ListRow';
import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { formatCurrency } from '@/lib/format';

/** How long a Solo price read may take before the book is shown with what it has. */
export const PRICE_WAIT_MS = 8000;

/** "BHP.AX's price", or "prices for BHP.AX, CBA.AX". */
function priceOf(rows: PortfolioHolding[]): string {
  return rows.length === 1 ? `${rows[0]!.symbol}'s price` : `prices for ${rows.map((row) => row.symbol).join(', ')}`;
}

type PriorQuote = { symbol: string; price: number; currency: string; asOf?: string | null; sessionDate?: string; source?: string };

function datedQuote(symbol: string, quote?: LocalQuotes[string]): PriorQuote | null {
  if (!quote || !Number.isFinite(quote.price) || (quote.price ?? 0) <= 0 || !quote.currency) return null;
  if (!(quote.asOf && Number.isFinite(Date.parse(quote.asOf))) && !(quote.sessionDate && /^\d{4}-\d{2}-\d{2}$/.test(quote.sessionDate))) return null;
  return { symbol, price: quote.price!, currency: quote.currency, asOf: quote.asOf, sessionDate: quote.sessionDate, source: quote.source };
}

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

/**
 * "Your book" in Simple view: what you own, what it is worth, and what each name is
 * doing. No donut, no sparkline, no sector split - the founder asked for no charts, and
 * a list of five rows answers "how am I doing" faster than a chart does anyway.
 *
 * Solo keeps holdings in this browser, so this is a client component that layers local
 * holdings exactly as PortfolioView does. Unscanned rows read "Not priced yet" (they carry NaN by
 * contract) rather than echoing your own buy price back as a market price.
 *
 * Nothing is stated before it is known (phone standard 3a): until this device's copy has been read,
 * and in Solo until the first price read has ended, the card shows a skeleton - never "No holdings
 * yet" or "$0.00" to someone who has a book.
 *
 * The rows are worked out while rendering, from this device's holdings and the prices read so far.
 * They used to be rebuilt in an effect, one paint after a price arrived, and that one frame paired
 * the new "prices are in" with the old unpriced rows: "1 holding not priced" flashed on a slow read.
 */
export function SimpleBook({ data }: { data: DashboardData }) {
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

  if (!localRead || pricesPending) {
    return (
      <div aria-busy="true" className="space-y-3">
        <span data-skeleton className={`block h-6 w-32 ${SKELETON}`} />
        <ul className="divide-y divide-line/70">
          <ListRow title="" loading />
          <ListRow title="" loading />
        </ul>
        <p role="status" className="text-sm text-ink-2">{localRead ? 'Reading prices for your book' : 'Loading your book'}</p>
        <PriorPrices rows={priorRows} refreshing={refreshing} />
      </div>
    );
  }

  if (holdings.length === 0) {
    return (
      <EmptyState
        icon={Briefcase}
        message="No holdings yet. Add what you own and Lyra reads your actual positions."
        action={{ label: 'Add what you own', href: '/onboarding?beat=holdings&only=1' }}
      />
    );
  }

  // In Solo a name with no price is spoken for below, by why it has none, so the total's own note
  // ("1 holding not priced") is left to the other currencies.
  const unpriced = soloMode ? holdings.filter((h) => !isPriced(h)) : [];
  const reading = unpriced.filter((h) => !h.retired && !visibleQuotes[h.symbol]);
  // A share count that cannot be told across a split is not a failed price read, and Portfolio says so too.
  const failed = unpriced.filter((h) => !h.retired && !h.splitUnclear && visibleQuotes[h.symbol]);
  const unclear = soloMode ? splitUnclearNote(holdings) : null;
  const retired = unpriced.filter((h) => h.retired);
  const book = bookOf({ ...data, baseCurrency: data.baseCurrency ?? deviceCurrency }, soloMode ? holdings.filter(isPriced) : holdings);
  // With no price at all there is no total: zero would be a figure nobody read.
  const nothingPriced = holdings.every((h) => !isPriced(h));
  const shown = [...holdings].sort((a, b) => (b.marketValue || 0) - (a.marketValue || 0)).slice(0, 5);
  // A gain that may only be an unread split is not coloured as a gain or a loss.
  const unsure = holdings.some((h) => h.splitCheck);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <FigureText
          figure={{ kind: 'currency', value: nothingPriced ? Number.NaN : book.value, currency: book.currency }}
          missing={reading.length > 0 ? 'Reading prices' : 'Not priced yet'}
          size="hero"
          tone="neutral"
        />
        {nothingPriced ? null : Number.isFinite(book.pnl) ? (
          <FigureText figure={{ kind: 'currency', value: book.pnl, currency: book.currency, change: true }} missing={book.noGain} tone={unsure ? 'neutral' : undefined} />
        ) : (
          <span className="text-sm text-ink-2">{book.noGain}</span>
        )}
        {Number.isFinite(book.pnlPct) && (
          <FigureText figure={{ kind: 'percent', value: book.pnlPct }} missing={book.noGain} tone={unsure ? 'neutral' : undefined} />
        )}
        <span className="text-sm text-ink-2">
          {holdings.length} {holdings.length === 1 ? 'holding' : 'holdings'}
        </span>
      </div>

      {book.note && <p className="text-sm text-accent">{book.note}</p>}
      <PriorPrices rows={priorRows.filter((row) => !visibleQuotes[row.symbol]?.price)} refreshing={refreshing} />
      {reading.length > 0 && (
        <p role="status" className="text-sm text-ink-2">
          Reading {priceOf(reading)}. {reading.length === 1 ? 'It is' : 'They are'} not in the total above yet.
        </p>
      )}
      {failed.length > 0 && (
        <p className="text-sm text-accent">
          Could not read {priceOf(failed)} just now. {failed.length === 1 ? 'It is' : 'They are'} not in the total above.
        </p>
      )}
      {retired.length > 0 && (
        <p className="text-sm text-accent">No longer covered, so not priced: {retired.map((h) => h.symbol).join(', ')}.</p>
      )}
      {unclear && <p className="text-sm text-accent">{unclear}.</p>}
      {book.gainNote && <p className="text-sm text-accent">{book.gainNote}</p>}

      <ul className="-mx-3 divide-y divide-line/70">
        {shown.map((h) => (
          <ListRow
            key={h.symbol}
            href={`/tickers/${h.symbol}`}
            leading={<TickerLogo symbol={h.symbol} companyName={h.symbol} size={24} />}
            title={<span className="font-mono font-semibold">{h.symbol}</span>}
            supportWraps
            support={
              <>
                {h.splitUnclear ? 'Share count unclear after a split' : splitCaveat(h) ? 'Gain not checked for a share split' : h.retired ? 'No longer covered, not priced' : h.scanned === false ? 'Not scanned, price only' : h.suggestedAction}
                {isPriced(h) && <PriceAsOf stamp={h.priceAsOf} symbol={h.symbol} sessionDate={h.priceSessionDate} priceDay={h.priceBarDay} priceFinal={h.priceFinal} source={h.priceSource} className="block" />}
              </>
            }
            figures={[
              { figure: { kind: 'currency', value: h.marketValue, currency: h.currency ?? 'USD' }, missing: h.splitUnclear ? 'Share count unclear' : reading.includes(h) ? 'Reading price' : 'Not priced', label: 'Value' },
              { figure: { kind: 'percent', value: hasCost(h) ? h.unrealisedPnlPercent : null }, missing: !hasCost(h) ? NO_COST : h.splitUnclear ? 'Share count unclear' : h.splitCheck === 'pending' ? 'Checking splits' : 'Not priced', label: 'Gain', tone: h.splitCheck ? 'neutral' : undefined },
            ]}
          />
        ))}
      </ul>

      {holdings.length > shown.length && (
        <p className="text-sm text-ink-2">
          +{holdings.length - shown.length} more in your portfolio
        </p>
      )}
    </div>
  );
}
