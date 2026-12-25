/**
 * A book in both currencies, and the S&P 500 beside it, restated in Australian dollars so one line can be drawn for
 * each. Every close, dividend and purchase is taken at the rate of its own day, never at today's, so a move in the
 * dollar is in both lines alike.
 *
 * Pure, and safe in the browser: the rates are handed in (`readAudPerUsd`, sent once by the server), so nothing about
 * the holdings leaves the device for them. A rate is never made up: what has no rate is left out and named.
 */
import type { IndexSeries } from '@/lib/portfolio-frame';
import type { CardMarket } from '@/lib/portfolio-first-card';
import type { ClosesBySymbol } from '@/lib/portfolio-lines';
import { costOf, currencyOf } from '@/lib/portfolio-totals';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { PortfolioHolding } from '@/types/scanner';
import { RATES_CREDIT, rateOn, type DailyRates } from './aud-per-usd';

/** Why a holding is not in the restated book: priced in a third currency, or a day of its own has no rate. */
export type NotRestated = { symbol: string; why: 'currency' | 'rate' };

export interface InAustralianDollars {
  /** The holdings that could be restated, all in Australian dollars. */
  holdings: PortfolioHolding[];
  closes: ClosesBySymbol | null;
  /** `indices.AUD` and `funds.AUD` are the S&P 500 and its fund here, not the ASX 200. */
  market: CardMarket;
  actions: ActionsBySymbol | null;
  /** Named, so the page can say who is missing and why. */
  leftOut: NotRestated[];
  /** The day today's values are restated at, and the day that rate was published. Null when no holding needed one. */
  valuedOn: { day: string; published: string } | null;
}

const at = (rates: DailyRates, day: string | null | undefined): number | null => (day ? rateOn(rates, day.slice(0, 10))?.audPerUsd ?? null : null);

/** US dollar closes at each day's own rate. A day with no rate is dropped: there is nothing to restate it with. */
function restated<T extends IndexSeries>(series: T, rates: DailyRates): T {
  const kept = series.dates.flatMap((day, place) => {
    const rate = at(rates, day);
    return rate === null ? [] : [{ day, close: series.closes[place]! * rate }];
  });
  return { ...series, dates: kept.map(({ day }) => day), closes: kept.map(({ close }) => close) };
}

/**
 * Null when the daily rates were not read: today's rate alone would draw a move the dollar made as if it were yours.
 *
 * Today's values are restated at the rate of the day the lines end on (the S&P 500's last close, else the holding's
 * own), so the book's last point and the index's are in the same money.
 */
export function inAustralianDollars(holdings: PortfolioHolding[], closes: ClosesBySymbol | null, market: CardMarket, actions: ActionsBySymbol | null, rates: DailyRates | null): InAustralianDollars | null {
  if (!rates?.dates.length) return null;
  const leftOut: NotRestated[] = [];
  let valuedOn: InAustralianDollars['valuedOn'] = null;
  const lastIndexDay = market.indices.USD?.dates.at(-1) ?? null;
  const kept: PortfolioHolding[] = [];
  const restatedActions: ActionsBySymbol = {};
  const wereUs: string[] = [];
  for (const holding of holdings) {
    const currency = currencyOf(holding);
    if (currency === 'AUD') {
      kept.push(holding);
      continue;
    }
    if (currency !== 'USD') {
      leftOut.push({ symbol: holding.symbol, why: 'currency' });
      continue;
    }
    const lastDay = lastIndexDay ?? closes?.[holding.symbol]?.dates.at(-1) ?? rates.dates.at(-1)!;
    const now = rateOn(rates, lastDay);
    // A purchase with no date keeps today's rate for its cost: the card leaves it out of "since bought" by its date.
    const then = holding.purchaseDate ? at(rates, holding.purchaseDate) : now?.audPerUsd ?? null;
    // Only a dividend this lot was paid, from its purchase to the day it is valued, needs a rate. A lot with no
    // purchase date is never counted a dividend, so it needs none.
    const known = actions?.[holding.symbol];
    const bought = holding.purchaseDate?.slice(0, 10) ?? '';
    const unpriced = Boolean(holding.purchaseDate) && known?.currency === 'USD' && known.dividends.some(({ exDate }) => exDate >= bought && exDate <= lastDay && at(rates, exDate) === null);
    if (!now || then === null || unpriced) {
      leftOut.push({ symbol: holding.symbol, why: 'rate' });
      continue;
    }
    valuedOn = { day: lastDay, published: now.published };
    wereUs.push(holding.symbol);
    const moved = {
      ...holding,
      currency: 'AUD',
      averagePrice: holding.averagePrice * then,
      ...(holding.brokerageFee == null ? {} : { brokerageFee: holding.brokerageFee * then }),
      currentPrice: holding.currentPrice * now.audPerUsd,
      marketValue: holding.marketValue * now.audPerUsd,
    };
    // The gain is worked out again from the new value and cost: the old one is in US dollars. One with no cost stays unknown.
    const gain = Number.isFinite(holding.unrealisedPnl) ? moved.marketValue - costOf(moved) : holding.unrealisedPnl;
    kept.push({ ...moved, unrealisedPnl: gain, unrealisedPnlPercent: Number.isFinite(gain) ? (gain / costOf(moved)) * 100 : holding.unrealisedPnlPercent });
  }
  // A share's dividends and closes go once, however many lots of it are kept.
  for (const symbol of new Set(wereUs)) {
    const known = actions?.[symbol];
    if (!known || known.currency !== 'USD') continue;
    restatedActions[symbol] = {
      ...known,
      currency: 'AUD',
      // A dividend on a day with no rate is dropped: one announced past the last rate, or paid before the first sent.
      // Neither counts for a lot that is kept (see `unpriced`).
      dividends: known.dividends.flatMap((dividend) => {
        const rate = at(rates, dividend.exDate);
        return rate === null ? [] : [{ ...dividend, amount: dividend.amount * rate }];
      }),
      // A split symbol's own closes, by day: a day with no rate is dropped, as in a line.
      closes: Object.fromEntries(Object.entries(known.closes).flatMap(([day, close]) => {
        const rate = at(rates, day);
        return rate === null ? [] : [[day, close * rate]];
      })),
    };
  }
  const inUs = new Set(wereUs);
  const keptSymbols = new Set(kept.map(({ symbol }) => symbol));
  const gone = new Set(leftOut.map(({ symbol }) => symbol).filter((symbol) => !keptSymbols.has(symbol)));
  const usd = (series: IndexSeries | null | undefined) => (series ? restated(series, rates) : null);
  return {
    holdings: kept,
    closes: closes && Object.fromEntries(Object.entries(closes).filter(([symbol]) => !gone.has(symbol)).map(([symbol, series]) => [symbol, series && inUs.has(symbol) ? restated(series, rates) : series])),
    market: { audPerUsd: market.audPerUsd, indices: { USD: null, AUD: usd(market.indices.USD) }, funds: { USD: null, AUD: usd(market.funds?.USD) } },
    actions: actions && Object.fromEntries(Object.entries(actions).filter(([symbol]) => !gone.has(symbol)).map(([symbol, known]) => [symbol, restatedActions[symbol] ?? known])),
    leftOut,
    valuedOn,
  };
}

const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * What a card says once its lines are restated: the money they are in, which day's rate today's values use, what was
 * left out by name, and last the rates' credit as two lines (who published them, and that Lyra worked them out).
 * `index` is the index's name as the card says it.
 */
export function rateFacts(inAud: InAustralianDollars, index: string): string[] {
  const other = inAud.leftOut.filter(({ why }) => why === 'currency').map(({ symbol }) => symbol);
  const unrated = inAud.leftOut.filter(({ why }) => why === 'rate').map(({ symbol }) => symbol);
  return [
    "Both lines are in Australian dollars, each day at that day's exchange rate.",
    // The bank is shut on some days New York is open, so the rate's day is said as the index's only when it is.
    ...(inAud.valuedOn
      ? [inAud.valuedOn.published === inAud.valuedOn.day
          ? `Today's values use the rate of ${shortDay(inAud.valuedOn.published)}, the day the ${index} last closed.`
          : `Today's values use the rate of ${shortDay(inAud.valuedOn.published)}, the last one published before the ${index} closed on ${shortDay(inAud.valuedOn.day)}.`]
      : []),
    ...(other.length ? [`Left out, priced in another currency: ${[...new Set(other)].join(', ')}.`] : []),
    ...(unrated.length ? [`Left out, with no exchange rate for a day of its own: ${[...new Set(unrated)].join(', ')}.`] : []),
    `Exchange rates: ${RATES_CREDIT.name}.`,
    `${RATES_CREDIT.worked}.`,
  ];
}
