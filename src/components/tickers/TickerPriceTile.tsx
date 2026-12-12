import { PriceAsOf } from '@/components/tickers/PriceAsOf';
import { FigureSource } from '@/components/FigureSource';
import { priceAsOf } from '@/lib/price-as-of';
import { dayInWords } from '@/lib/local-day';
import { formatCurrency } from '@/lib/format';

/**
 * The price tile at the top of a ticker page: the price, the tap-for-source note (register figure A01, with
 * the data timestamp) and which session the price is from (row 517). The source line lives inside the tile
 * so the tile never loses it.
 */
export function TickerPriceTile({ symbol, close, stamp, sample = false, priceDay, daily = false, final = true, now }: { symbol: string; close: number; stamp?: string | null; sample?: boolean; priceDay?: string | null; daily?: boolean; final?: boolean; now?: Date }) {
  const stale = daily && priceDay && priceAsOf(priceDay + 'T12:00:00Z', symbol, now)?.stale;
  return (
    <div className="rounded-cell border border-line-strong bg-panel p-2">
      <div className="flex items-center justify-end gap-1">
        <p className="truncate text-[9px] uppercase tracking-[0.12em] text-ink-3">Price</p>
        <FigureSource id="A01" label="the price" asOf={stamp} sample={sample} />
      </div>
      <p className="truncate text-sm font-semibold md:text-base">{formatCurrency(close)}</p>
      {daily ? (priceDay && <span className={stale ? 'block text-xs text-negative-soft' : 'block text-xs text-ink-3'}>{final ? 'as of close' : 'Open session'}, {dayInWords(priceDay)}{stale ? ' - stale' : ''}</span>)
        : <PriceAsOf stamp={stamp} symbol={symbol} now={now} className="block" />}
    </div>
  );
}
