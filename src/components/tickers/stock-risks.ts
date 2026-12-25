import type { Risk } from '@/components/ScreenKitCards';
import type { DailyPriceSeries } from '@/lib/live-signals';
import type { AccountLimits } from '@/lib/next-reader';
import { lossMarkFrom } from '@/lib/loss-mark';
import { holdingRows } from '@/lib/next-rows';
import type { FxRates } from '@/lib/portfolio-totals';
import { oneNameLimit } from '@/lib/size-limit';
import { biggestFall, dayAndMonth, riskLine } from '@/lib/trading/paper-risk';
import type { PortfolioHolding } from '@/types/scanner';

export interface StockRiskInput {
  symbol: string;
  /** Every holding, since a share of the portfolio is worked out from them all. */
  holdings: PortfolioHolding[];
  /** The reader's saved limits. Null when they could not be read, which is never the same as none saved. */
  limits: AccountLimits | null;
  fx: FxRates | null;
  baseCurrency: string | null;
  /** The holdings could not be read. */
  unavailable: boolean;
  /** The year of daily closes the page already read for this name. */
  prices: DailyPriceSeries | null;
  now: Date;
}

/**
 * The line on the price. Only the closes are read here, so where there is no fall to give it says that much and no
 * more: it can stand right under a limit that was passed.
 */
function priceRisk(prices: DailyPriceSeries | null): Risk {
  const points = prices?.points ?? [];
  if (points.length < 2) return { fact: 'Its past prices could not be read just now', from: 'That does not mean there is no risk.' };
  if (!biggestFall(points)) {
    return { fact: `It has not closed lower since ${dayAndMonth(points[0]!.date, points.at(-1)!.date)}`, from: "By Yahoo's closes, but other risks can exist." };
  }
  const { fact, from } = riskLine({ results: null, today: '', checkDay: null, year: null, sale: null, prices });
  // The kit's card writes a fact with no full stop.
  return { fact: fact.replace(/\.$/, ''), from };
}

/**
 * "What could go wrong" on the stock page (the design review of 25 Dec 2026, number 1): the reader's own lines this
 * holding has passed, in Portfolio's words, then the share's biggest fall in the past year with its two prices. A
 * limit the reader never set is not said as one, and a loss line says whether it is theirs or Lyra's. There is always
 * a line on the price: where the closes were not read it says so, so no answer is never taken for no risk.
 *
 * The next results date is not here yet: the only stored dates come from Finnhub, and new parts use none of its figures.
 */
export function stockRisks({ symbol, holdings, limits, fx, baseCurrency, unavailable, prices, now }: StockRiskInput): Risk[] {
  const name = symbol.toUpperCase();
  const held = !unavailable && holdings.some((holding) => holding.symbol.toUpperCase() === name);
  const passed = held && limits
    ? holdingRows({
        place: 'account', mode: 'supabase', signals: [], events: [], calendarSource: 'sample',
        holdings, fx, baseCurrency, now, maxPositionPct: limits.maxPositionPct, riskComfort: limits.riskComfort,
      }).filter(({ key }) => {
        const [kind, of] = key.split(':');
        return of?.toUpperCase() === name && (kind === 'loss' || (kind === 'size' && oneNameLimit(limits.maxPositionPct).own));
      })
    : [];
  return [
    ...passed.map(({ text, detail }) => ({ fact: text, from: detail.replace('loss line', `loss line, ${lossMarkFrom(limits?.riskComfort)}`) })),
    ...(held && !limits ? [{ fact: 'Your own limits were not checked', from: 'Lyra could not read them just now.' }] : []),
    priceRisk(prices),
  ];
}
