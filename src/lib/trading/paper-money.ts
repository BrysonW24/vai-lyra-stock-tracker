/**
 * The practice account's money. A share is bought and sold in its own currency, and that is how its
 * price and profit are stored. The account is kept in US dollars, so a share's value is turned into US
 * dollars at a dated rate before anything is added up.
 */
import { cached } from '@/lib/cache';
import { fxRate, tradingCurrency, type FxRate } from '@/lib/fx';

/** The currency a practice account is kept in. */
export const PAPER_CURRENCY = 'USD';

export interface PaperRates {
  /** US dollars for one unit of the share's own currency. Null: Lyra cannot turn it into US dollars, so it is not counted. */
  perUnit: (symbol: string) => number | null;
  /** The rate Australian shares were counted at. Absent when none was needed or none could be read. */
  aud?: FxRate;
}

/** The rates for these shares. The Australian rate is only looked up when one of them needs it. */
export async function paperRates(symbols: string[]): Promise<PaperRates> {
  const needed = symbols.some((symbol) => tradingCurrency(symbol) === 'AUD');
  const aud = needed ? await cached('fx:aud-usd', 3600, () => fxRate('AUD', PAPER_CURRENCY)).catch(() => null) : null;
  return ratesFrom(aud);
}

export function ratesFrom(aud: FxRate | null): PaperRates {
  return {
    perUnit: (symbol) => {
      const currency = tradingCurrency(symbol);
      if (currency === PAPER_CURRENCY) return 1;
      return currency === 'AUD' ? (aud?.rate ?? null) : null;
    },
    ...(aud ? { aud } : {}),
  };
}
