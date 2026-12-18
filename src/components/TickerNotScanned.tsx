import { TickerQuickSearch } from '@/components/TickerQuickSearch';
import Link from 'next/link';
import { Radar, SearchX } from 'lucide-react';
import { TickerLogo } from '@/components/TickerLogo';
import { dayInWords } from '@/lib/local-day';
import { formatCurrency } from '@/lib/format';
import type { MarketQuote } from '@/lib/market/quote';
import type { AsxFundamentals } from '@/lib/market/eodhd-asx';
import { OwnedNotScored, type OwnedLine } from '@/components/OwnedNotScored';
import { NotScannedPrice, type Lookup } from '@/components/NotScannedPrice';
import { scoredOfListed } from '@/lib/scan-coverage';

/**
 * Honest destination for a ticker Lyra has not scanned - shown instead of a bare 404 when a
 * user types a symbol (via the header quick-search) that is not in the latest run's signal set
 * (the 2026-07-27 audit V3 fix: the autocomplete used to dead-end on notFound()). It tells the
 * truth - Lyra scans a focused universe, this name is not in it yet - and offers the covered
 * names as the next step rather than a blind alley.
 */
export function TickerNotScanned({
  symbol,
  scannedCount,
  listedCount,
  priceRead = null,
  examples,
  retired = false,
  accountLots = [],
  asxClose,
  asxFundamentals,
}: {
  symbol: string;
  scannedCount?: number | null;
  /** How many names Lyra lists (it can price each); with it the page says scored-of-listed, not a bare count. */
  listedCount?: number;
  /** The server's own read of the name's price and when it was read, so a signed-out visitor sees it with no wait. */
  priceRead?: Lookup | null;
  examples: { symbol: string; companyName: string }[];
  /** Lyra used to cover this symbol and switched it off - say that, with no name or price. */
  retired?: boolean;
  /** The signed-in reader's own lots of this name; Solo readers' are read from the browser. */
  accountLots?: OwnedLine[];
  asxClose?: MarketQuote | null;
  asxFundamentals?: AsxFundamentals | null;
}) {
  const clean = symbol.trim().toUpperCase();
  const priced = priceRead?.valid && typeof priceRead.price === 'number' && priceRead.price > 0;
  return (
    <div className="mx-auto max-w-2xl px-3 py-10">
      <div className="terminal-panel rounded-panel p-6 text-center">
        <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full border border-line-strong bg-panel">
          <SearchX size={22} className="text-accent" />
        </div>
        <h1 className="font-mono text-lg font-semibold text-ink">
          {retired ? `Lyra no longer covers ${clean}` : asxClose ? (asxClose.name ?? clean) : priced ? (priceRead.name ? `${priceRead.name} (${clean})` : clean) : `We don't cover ${clean} yet`}
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-2">
          {retired ? (
            <>
              The company this symbol stood for is no longer tracked under it, so no price, score or
              history is shown. A holding or watch you have under {clean} is kept.
            </>
          ) : asxClose ? (
            <>ASX · {clean} · AUD. Lyra has no score, RSI or chart for this listing.</>
          ) : priced ? (
            <>Price only for {clean}. Lyra has no score, RSI or chart for this listing.</>
          ) : (
            <>
              We don&apos;t cover {clean} yet. {scannedCount == null ? 'Coverage counts are unavailable for the last completed scan.' : listedCount && listedCount >= scannedCount ? scoredOfListed(scannedCount, listedCount) : `Lyra only shows a score for the ${scannedCount} name${scannedCount === 1 ? '' : 's'} it follows.`} It will not make a score up for a name it has not measured. Search for another name below.
            </>
          )}
        </p>

        {asxClose && asxClose.price !== null && asxClose.sessionDate && (
          <div className="mt-4 space-y-2 rounded-cell border border-line-strong bg-panel p-3">
            <p className="text-lg font-semibold text-ink">{formatCurrency(asxClose.price, 'AUD')}</p>
            <p className="text-xs text-ink-2">ASX close, {dayInWords(asxClose.sessionDate)} · {asxClose.source}</p>
            {asxFundamentals && (
              <dl aria-label={`EODHD fundamentals read ${dayInWords(asxFundamentals.readAt.slice(0, 10))}`} className="flex flex-wrap justify-center gap-3 text-xs text-ink-2">
                {asxFundamentals.sector && <div><dt>Sector</dt><dd>{asxFundamentals.sector}</dd></div>}
                {asxFundamentals.industry && <div><dt>Industry</dt><dd>{asxFundamentals.industry}</dd></div>}
                {asxFundamentals.trailingPE !== null && <div><dt>Trailing P/E</dt><dd>{asxFundamentals.trailingPE.toFixed(2)}</dd></div>}
              </dl>
            )}
          </div>
        )}
        {!retired && <OwnedNotScored symbol={clean} accountLots={accountLots} />}
        {!retired && <NotScannedPrice symbol={clean} accountLots={accountLots} initial={priceRead} />}
        {!retired && (
          <div className="mx-auto mt-5 max-w-sm">
            <TickerQuickSearch />
          </div>
        )}

        {examples.length > 0 && (
          <div className="mt-6 text-left">
            <p className="text-xs uppercase tracking-[0.14em] text-ink-3">
              Names Lyra is scanning now
            </p>
            <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {examples.map((t) => (
                <Link
                  key={t.symbol}
                  href={`/tickers/${t.symbol}`}
                  className="flex min-h-11 items-center gap-2 rounded-cell border border-line bg-panel px-2.5 py-1.5 transition-colors md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 hover:border-line-strong hover:bg-line/30"
                >
                  <TickerLogo symbol={t.symbol} companyName={t.companyName} size={18} />
                  <span className="truncate font-mono text-[12px] font-semibold text-ink-title">
                    {t.symbol}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}

        <Link
          href="/radar"
          className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-cell border border-line-strong bg-panel px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-accent transition-colors hover:bg-line/30"
        >
          <Radar size={14} />
          See the full radar
        </Link>
      </div>
    </div>
  );
}
