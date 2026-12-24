/**
 * The practice account's money. A share is bought and sold in its own currency, and that is how its
 * price and profit are stored. The account is kept in one currency, so a share's value is turned into
 * that one at a dated rate before anything is added up.
 */
import { cached } from '@/lib/cache';
import { fxRate, tradingCurrency, type FxRate } from '@/lib/fx';

export interface PaperRates {
  /** The account's currency for one unit of the share's own. Null: Lyra has no rate for it, so it is in no total. */
  perUnit: (symbol: string) => number | null;
  /** The rates used, each with its trading day. Empty when every share is in the account's own currency. */
  used: FxRate[];
}

/** The rates for these shares into the account's currency. A rate is only looked up when a share needs it. */
export async function paperRates(symbols: string[], into: string): Promise<PaperRates> {
  const needed = [...new Set(symbols.map(tradingCurrency))].filter((currency) => currency !== null && currency !== into) as string[];
  const read = await Promise.all(needed.map((from) => cached(`fx:${from}-${into}`, 3600, () => fxRate(from, into)).catch(() => null)));
  return ratesFrom(read.filter((rate): rate is FxRate => rate !== null), into);
}

export function ratesFrom(used: FxRate[], into: string): PaperRates {
  return {
    perUnit: (symbol) => {
      const currency = tradingCurrency(symbol);
      if (currency === null) return null;
      return currency === into ? 1 : (used.find((rate) => rate.from === currency)?.rate ?? null);
    },
    used,
  };
}
