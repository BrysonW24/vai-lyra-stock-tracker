import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { FigureSource } from '@/components/FigureSource';
import { formatCurrency } from '@/lib/format';

/**
 * The price tile at the top of a ticker page: the price, the tap-for-source note (register figure A01, with
 * the time it was read) and which session the price is from (row 517). The source line lives inside the tile
 * so the tile never loses it.
 */
export function TickerPriceTile({ symbol, close, stamp, sample = false, now }: { symbol: string; close: number; stamp?: string | null; sample?: boolean; now?: Date }) {
  return (
    <div className="rounded-cell border border-line-strong bg-panel p-2">
      <div className="flex items-center justify-end gap-1">
        <p className="truncate text-[9px] uppercase tracking-[0.12em] text-ink-3">Price</p>
        <FigureSource id="A01" label="the price" readAt={stamp} sample={sample} />
      </div>
      <p className="truncate text-sm font-semibold md:text-base">{formatCurrency(close)}</p>
      <PriceAsOf stamp={stamp} symbol={symbol} now={now} className="block" />
    </div>
  );
}
