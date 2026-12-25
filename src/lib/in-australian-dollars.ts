/**
 * A book in both currencies, and the S&P 500 beside it, restated in Australian dollars so one line can be drawn for
 * each. Every close, dividend and purchase is taken at the rate of its own day, never at today's, so a move in the
 * dollar is in both lines alike. This is the rule `trueReturnInAud` already follows for its one figure.
 *
 * Pure: the rates come from /api/portfolio/frame, so nothing about the holdings leaves the browser for them.
 */
import type { IndexSeries } from '@/lib/portfolio-frame';
import type { CardMarket } from '@/lib/portfolio-first-card';
import type { ClosesBySymbol } from '@/lib/portfolio-lines';
import { currencyOf } from '@/lib/portfolio-totals';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { PortfolioHolding } from '@/types/scanner';

/** The rate on a day, or on the last day before it that has one. Null before the first. */
function rateOn(rates: IndexSeries, day: string): number | null {
  let low = 0;
  let high = rates.dates.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (rates.dates[middle]! <= day) low = middle + 1;
    else high = middle;
  }
  return low > 0 ? rates.closes[low - 1]! : null;
}

/** US dollar closes at each day's own rate. A day before the first rate is dropped: there is nothing to restate it with. */
function restated<T extends IndexSeries>(series: T, rates: IndexSeries): T {
  const kept = series.dates.flatMap((day, at) => {
    const rate = rateOn(rates, day);
    return rate === null ? [] : [{ day, close: series.closes[at]! * rate }];
  });
  return { ...series, dates: kept.map(({ day }) => day), closes: kept.map(({ close }) => close) };
}

export interface InAustralianDollars {
  holdings: PortfolioHolding[];
  closes: ClosesBySymbol | null;
  /** `indices.AUD` and `funds.AUD` are the S&P 500 and its fund here, not the ASX 200. */
  market: CardMarket;
  actions: ActionsBySymbol | null;
}

/** Null when the daily rates were not read: today's rate alone would draw a move the dollar made as if it were yours. */
export function inAustralianDollars(holdings: PortfolioHolding[], closes: ClosesBySymbol | null, market: CardMarket & { rates?: IndexSeries | null }, actions: ActionsBySymbol | null): InAustralianDollars | null {
  const { rates } = market;
  if (!rates?.closes.length) return null;
  const inUs = new Set(holdings.filter((holding) => currencyOf(holding) === 'USD').map((holding) => holding.symbol));
  const latest = rates.closes[rates.closes.length - 1]!;
  const usd = (series: IndexSeries | null | undefined) => (series ? restated(series, rates) : null);
  return {
    holdings: holdings.map((holding) => {
      if (!inUs.has(holding.symbol)) return holding;
      // A purchase before the first rate is left out by its day, since the restated index starts no earlier than the rates do.
      const then = (holding.purchaseDate && rateOn(rates, holding.purchaseDate.slice(0, 10))) || rates.closes[0]!;
      return {
        ...holding,
        currency: 'AUD',
        averagePrice: holding.averagePrice * then,
        ...(holding.brokerageFee == null ? {} : { brokerageFee: holding.brokerageFee * then }),
        currentPrice: holding.currentPrice * latest,
        marketValue: holding.marketValue * latest,
      };
    }),
    closes: closes && Object.fromEntries(Object.entries(closes).map(([symbol, series]) => [symbol, series && inUs.has(symbol) ? restated(series, rates) : series])),
    market: { audPerUsd: market.audPerUsd, indices: { USD: null, AUD: usd(market.indices.USD) }, funds: { USD: null, AUD: usd(market.funds?.USD) } },
    actions: actions && Object.fromEntries(Object.entries(actions).map(([symbol, known]) => [
      symbol,
      known && known.currency === 'USD'
        ? { ...known, currency: 'AUD', dividends: known.dividends.map((paid) => ({ ...paid, amount: paid.amount * (rateOn(rates, paid.exDate) ?? rates.closes[0]!) })) }
        : known,
    ])),
  };
}
