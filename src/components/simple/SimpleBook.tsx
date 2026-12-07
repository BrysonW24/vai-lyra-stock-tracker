'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { formatCurrency, formatSignedPercent, toneClass } from '@/lib/format';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { buildLocalPortfolioHoldings } from '@/lib/local-dashboard';
import { useSoloQuotes } from '@/lib/use-solo-quotes';
import { bookTotals, NO_COST, hasCost, gainTone, splitCaveat } from '@/lib/portfolio-totals';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { TickerLogo } from '@/components/TickerLogo';
import { SimpleEmpty } from '@/components/simple/SimpleSection';

/**
 * "Your book" in Simple view: what you own, what it is worth, and what each name is
 * doing. No donut, no sparkline, no sector split - the founder asked for no charts, and
 * a list of five rows answers "how am I doing" faster than a chart does anyway.
 *
 * Solo keeps holdings in this browser, so this is a client component that layers local
 * holdings exactly as PortfolioView does. Unscanned rows render '-' (they carry NaN by
 * contract) rather than echoing your own buy price back as a market price.
 */
export function SimpleBook({ data }: { data: DashboardData }) {
  const soloMode =
    data.mode === 'solo' ? true : data.mode === 'supabase' ? false : !isSupabaseConfigured();
  const [holdings, setHoldings] = useState<PortfolioHolding[]>(data.portfolio);

  const quotes = useSoloQuotes(data.signals, soloMode);

  useEffect(() => {
    function sync() {
      const local = loadLocalHoldings();
      setHoldings(
        soloMode || (data.generatedFrom !== 'supabase' && local.length > 0)
          ? buildLocalPortfolioHoldings(local, data.signals, quotes, { awaitSplits: soloMode })
          : data.portfolio,
      );
    }
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
  }, [soloMode, data.portfolio, data.signals, data.generatedFrom, quotes]);

  if (holdings.length === 0) {
    return (
      <SimpleEmpty>
        No holdings yet.{' '}
        <Link href="/onboarding?beat=holdings" className="text-accent underline-offset-2 hover:underline">
          Add what you own
        </Link>{' '}
        and this becomes your book.
      </SimpleEmpty>
    );
  }

  const book = bookTotals(holdings);
  const shown = [...holdings].sort((a, b) => (b.marketValue || 0) - (a.marketValue || 0)).slice(0, 5);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-mono text-2xl font-semibold tabular-nums text-ink-title">
          {formatCurrency(book.value, book.currency)}
        </span>
        <span className={`font-mono text-[13px] tabular-nums ${toneClass(holdings.some((h) => h.splitCheck) ? 0 : book.pnl)}`}>
          {Number.isFinite(book.pnl) ? formatCurrency(book.pnl, book.currency) : book.noGain} {Number.isFinite(book.pnlPct) ? `(${formatSignedPercent(book.pnlPct)})` : ''}
        </span>
        <span className="text-[12px] text-ink-3">
          {holdings.length} {holdings.length === 1 ? 'holding' : 'holdings'}
        </span>
      </div>

      {book.note && <p className="text-[12px] text-accent">{book.note}</p>}
      {book.gainNote && <p className="text-[12px] text-accent">{book.gainNote}</p>}

      <ul className="divide-y divide-line/70">
        {shown.map((h) => (
          <li key={h.symbol}>
            <Link
              prefetch={false}
              href={`/tickers/${h.symbol}`}
              className="-mx-1 flex items-center gap-2.5 rounded px-1 py-2 transition hover:bg-panel/60"
            >
              <TickerLogo symbol={h.symbol} companyName={h.symbol} size={22} />
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-[13px] font-semibold text-ink">{h.symbol}</span>
                <span className="block truncate text-[11px] text-ink-3">
                  {h.retired ? 'No longer covered, not priced' : h.scanned === false ? 'Not scanned, price only' : h.suggestedAction}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-mono text-[13px] tabular-nums text-ink-title">
                  {formatCurrency(h.marketValue, h.currency)}
                </span>
                <span className={`block font-mono text-[11px] tabular-nums ${gainTone(h)}`}>
                  {hasCost(h) ? `${formatSignedPercent(h.unrealisedPnlPercent)}${splitCaveat(h)}` : NO_COST}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {holdings.length > shown.length && (
        <p className="text-[11px] text-ink-dim">
          +{holdings.length - shown.length} more in your portfolio
        </p>
      )}
    </div>
  );
}
