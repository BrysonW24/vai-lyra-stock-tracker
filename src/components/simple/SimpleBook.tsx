'use client';

import { useEffect, useState } from 'react';
import { Briefcase } from 'lucide-react';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { bookTotals, NO_COST, hasCost, splitCaveat } from '@/lib/portfolio-totals';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { TickerLogo } from '@/components/TickerLogo';
import { EmptyState } from '@/components/phone/EmptyState';
import { FigureText, SKELETON } from '@/components/phone/Figure';
import { ListRow } from '@/components/phone/ListRow';

/** How long a Solo price read may take before the book is shown with what it has. */
const PRICE_WAIT_MS = 8000;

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
 */
export function SimpleBook({ data }: { data: DashboardData }) {
  const soloMode =
    data.mode === 'solo' ? true : data.mode === 'supabase' ? false : !isSupabaseConfigured();
  // A signed-in read is the truth as rendered; anything else waits for this device's copy.
  const serverIsTruth = !soloMode && data.generatedFrom === 'supabase';
  const [holdings, setHoldings] = useState<PortfolioHolding[]>(data.portfolio);
  const [localRead, setLocalRead] = useState(serverIsTruth);
  const [localSymbols, setLocalSymbols] = useState<string[]>([]);
  const [waitedLongEnough, setWaitedLongEnough] = useState(false);

  const quotes = useSoloQuotes(data.signals, soloMode);

  useEffect(() => {
    function sync() {
      const local = loadLocalHoldings();
      setLocalSymbols(local.map((holding) => holding.symbol));
      setHoldings(
        soloMode || (data.generatedFrom !== 'supabase' && local.length > 0)
          ? buildLocalPortfolioHoldings(local, data.signals, quotes, { awaitSplits: soloMode })
          : data.portfolio,
      );
      setLocalRead(true);
    }
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
  }, [soloMode, data.portfolio, data.signals, data.generatedFrom, quotes]);

  useEffect(() => {
    if (!soloMode) return;
    const timer = window.setTimeout(() => setWaitedLongEnough(true), PRICE_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [soloMode]);

  // The quote read writes an entry for every held name when it ends, priced or not.
  const pricesPending = soloMode && !waitedLongEnough && localSymbols.some((symbol) => !quotes[symbol]);

  if (!localRead || pricesPending) {
    return (
      <div aria-busy="true" className="space-y-3">
        <span data-skeleton className={`block h-6 w-32 ${SKELETON}`} />
        <ul className="divide-y divide-line/70">
          <ListRow title="" loading />
          <ListRow title="" loading />
        </ul>
        <span className="sr-only">{localRead ? 'Reading prices' : 'Loading your book'}</span>
      </div>
    );
  }

  if (holdings.length === 0) {
    return (
      <EmptyState
        icon={Briefcase}
        message="No holdings yet. Add what you own and Lyra reads your actual positions."
        action={{ label: 'Add what you own', href: '/onboarding?beat=holdings' }}
      />
    );
  }

  const book = bookTotals(holdings);
  const shown = [...holdings].sort((a, b) => (b.marketValue || 0) - (a.marketValue || 0)).slice(0, 5);
  // A gain that may only be an unread split is not coloured as a gain or a loss.
  const unsure = holdings.some((h) => h.splitCheck);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <FigureText figure={{ kind: 'currency', value: book.value, currency: book.currency }} missing="Not priced yet" size="hero" tone="neutral" />
        {Number.isFinite(book.pnl) ? (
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
      {book.gainNote && <p className="text-sm text-accent">{book.gainNote}</p>}

      <ul className="-mx-3 divide-y divide-line/70">
        {shown.map((h) => (
          <ListRow
            key={h.symbol}
            href={`/tickers/${h.symbol}`}
            leading={<TickerLogo symbol={h.symbol} companyName={h.symbol} size={24} />}
            title={<span className="font-mono font-semibold">{h.symbol}</span>}
            support={splitCaveat(h) ? 'Gain not checked for a share split' : h.retired ? 'No longer covered, not priced' : h.scanned === false ? 'Not scanned, price only' : h.suggestedAction}
            figures={[
              { figure: { kind: 'currency', value: h.marketValue, currency: h.currency ?? 'USD' }, missing: 'Not priced', label: 'Value' },
              { figure: { kind: 'percent', value: hasCost(h) ? h.unrealisedPnlPercent : null }, missing: NO_COST, label: 'Gain', tone: h.splitCheck ? 'neutral' : undefined },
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
