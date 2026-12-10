import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { formatCurrency } from '@/lib/format';

/** The price tile at the top of a ticker page: the price, and which session it is from (row 517). */
export function TickerPriceTile({ symbol, close, stamp, now }: { symbol: string; close: number; stamp?: string | null; now?: Date }) {
  return (
    <div className="rounded-cell border border-line-strong bg-panel p-2">
      <p className="truncate text-[9px] uppercase tracking-[0.12em] text-ink-3">Price</p>
      <p className="truncate text-sm font-semibold md:text-base">{formatCurrency(close)}</p>
      <PriceAsOf stamp={stamp} symbol={symbol} now={now} className="block" />
    </div>
  );
}
