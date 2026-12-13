import { dayInWords } from '@/lib/local-day';
import { priceAsOf, watchPriceAsOf } from '@/lib/price-as-of';

/** "as of close, Wed 9 Dec" beside a price; "- stale" when the figure is more than a trading day old. Absent without a stamp. */
export function PriceAsOf({ stamp, symbol, sessionDate, source, priceDay, priceFinal, now, readerZone, className = '' }: { stamp?: string | null; symbol: string; sessionDate?: string; source?: string; priceDay?: string | null; priceFinal?: boolean; now?: Date; readerZone?: string; className?: string }) {
  const read = priceDay ? priceAsOf(`${priceDay}T12:00:00Z`, symbol, now) : readerZone ? watchPriceAsOf(stamp, symbol, readerZone, now) : priceAsOf(stamp, symbol, now);
  if (!read && !sessionDate && !priceDay) return null;
  return (
    <span data-testid="price-as-of" className={`font-sans text-[12px] ${read?.stale ? 'text-negative-soft' : 'text-ink-3'} ${className}`.trim()}>
      {sessionDate ? `ASX close, ${dayInWords(sessionDate)}${source ? ` · ${source}` : ''}` : priceDay ? `as of ${priceFinal === false ? 'open session' : 'close'}, ${dayInWords(priceDay)}` : `as of ${read?.label}`}
      {read?.stale ? ' - stale' : ''}
    </span>
  );
}
