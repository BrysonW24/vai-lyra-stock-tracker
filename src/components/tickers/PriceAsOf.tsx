import { dayInWords } from '@/lib/local-day';
import { priceAsOf, watchPriceAsOf } from '@/lib/price-as-of';

/** "as of close, Wed 9 Dec" beside a price; "- stale" when the figure is more than a trading day old. Absent without a stamp. */
export function PriceAsOf({ stamp, symbol, sessionDate, source, now, readerZone, className = '' }: { stamp?: string | null; symbol: string; sessionDate?: string; source?: string; now?: Date; readerZone?: string; className?: string }) {
  const read = readerZone ? watchPriceAsOf(stamp, symbol, readerZone, now) : priceAsOf(stamp, symbol, now);
  if (!read && !sessionDate) return null;
  return (
    <span data-testid="price-as-of" className={`font-sans text-[12px] ${read?.stale ? 'text-negative-soft' : 'text-ink-3'} ${className}`.trim()}>
      {sessionDate ? `ASX close, ${dayInWords(sessionDate)}${source ? ` · ${source}` : ''}` : `as of ${read?.label}`}
      {read?.stale ? ' - stale' : ''}
    </span>
  );
}
