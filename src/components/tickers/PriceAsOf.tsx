import { priceAsOf } from '@/lib/price-as-of';

/** "as of close, Wed 9 Dec" beside a price; "- stale" when the figure is more than a trading day old. Absent without a stamp. */
export function PriceAsOf({ stamp, symbol, now, className = '' }: { stamp?: string | null; symbol: string; now?: Date; className?: string }) {
  const read = priceAsOf(stamp, symbol, now);
  if (!read) return null;
  return (
    <span data-testid="price-as-of" className={`font-sans text-[12px] ${read.stale ? 'text-negative-soft' : 'text-ink-3'} ${className}`.trim()}>
      as of {read.label}
      {read.stale ? ' - stale' : ''}
    </span>
  );
}
