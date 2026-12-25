import { Spark } from '@/components/ScreenKitCharts';
import type { DailyPriceSeries } from '@/lib/live-signals';
import { formatSharePrice } from '@/lib/format';
import { rangeRead } from '@/lib/price-range';

const MONTH_DAYS = 30;

/**
 * The small line beside the price (mockups/ticker-v3.html, frame 1): the last month of daily closes, green when it
 * ended up and red when it ended down, dashed where the month began. When the closes start later than that, the
 * words under it name the day they start, so a new listing's few days never pass for a month. With under two closes,
 * or closes with no currency, there is no line and no words. The ranges and the reader's own level are on More about.
 */
export function LastMonthLine({ symbol, series }: { symbol: string; series?: DailyPriceSeries }) {
  const read = series ? rangeRead(series, MONTH_DAYS) : null;
  if (!series || read?.kind !== 'line') return null;
  const money = (place: number) => formatSharePrice(read.points.at(place)!.value, series.currency);
  return (
    <div data-testid="ticker-month-line" className="flex shrink-0 flex-col items-end gap-[4px]">
      <div role="img" aria-label={`${symbol} daily closes ${read.since ? `since ${read.since}` : 'over the last month'}, from ${money(0)} to ${money(-1)}`}>
        <Spark card values={read.points.map((point) => point.value)} />
      </div>
      <p className="whitespace-nowrap text-small text-ink-3">{read.since ? `Since ${read.since}` : 'Last month'}</p>
    </div>
  );
}
