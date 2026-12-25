import { CAP_TIERS, SIZE_TICKS, type CapTier } from '@/lib/preferences/profile';

/**
 * Company size, one rule for every read (board row 330). The bands are the ones a reader ticks at
 * setup (contracts/preferences/choices.json); the cap comes from the weekly reference list, in the
 * listing currency, so it is turned into US dollars first. A name with no cap, or in a currency we
 * hold no rate for, has no size: it is never guessed.
 */

export interface CompanySize {
  tier: CapTier;
  /** Market cap in millions of US dollars. */
  marketCapUsdM: number;
}

/**
 * The US exchanges, as Finnhub spells them in the reference list (read 26 December 2026). Whole names only: "NYSE
 * EURONEXT" and "NASDAQ OMX" are European. A figure marked USD on any other exchange is not proven to be US dollars:
 * four Indonesian companies carry rupiah under that label.
 */
export const US_EXCHANGES = ['NEW YORK STOCK EXCHANGE, INC.', 'NASDAQ NMS - GLOBAL MARKET', 'NYSE MKT LLC', 'BATS EXCHANGE', 'OTC MARKETS'];

export const isUsExchange = (exchange: string | null | undefined): boolean => US_EXCHANGES.includes(exchange ?? '');

/** US dollars per one unit of the currency; only currencies the reference list holds. */
export type UsdRates = Record<string, number>;

export function toUsdM(marketCapM: number | null | undefined, currency: string | null | undefined, rates: UsdRates): number | null {
  if (marketCapM == null || !Number.isFinite(marketCapM) || marketCapM <= 0 || !currency) return null;
  const rate = currency.toUpperCase() === 'USD' ? 1 : rates[currency.toUpperCase()];
  return rate && rate > 0 ? marketCapM * rate : null;
}

export function tierFor(marketCapUsdM: number): CapTier | null {
  const usd = marketCapUsdM * 1_000_000;
  const band = CAP_TIERS.find((tier) => usd >= tier.minUsd && (tier.maxUsd === null || usd < tier.maxUsd));
  return band?.id ?? null;
}

export function sizeOf(marketCapM: number | null | undefined, currency: string | null | undefined, rates: UsdRates): CompanySize | null {
  const usdM = toUsdM(marketCapM, currency, rates);
  if (usdM === null) return null;
  const tier = tierFor(usdM);
  return tier ? { tier, marketCapUsdM: usdM } : null;
}

export const TIER_LABEL: Record<CapTier, string> = Object.fromEntries(SIZE_TICKS.map((tier) => [tier.id, tier.label])) as Record<CapTier, string>;

/**
 * Order for a reader who chose sizes: names in a chosen size first, then the rest, each group in the
 * order it came in (the caller's own ranking). Names with no known size come last. With no sizes
 * chosen, nothing moves.
 */
export function bySizeChoice<T>(
  items: T[],
  symbolOf: (item: T) => string,
  sizes: Map<string, CompanySize>,
  chosen: readonly CapTier[],
  /** Whether a name's share price is under US$5; used only when 'penny' was chosen. */
  isPenny: (item: T) => boolean = () => false,
): T[] {
  if (chosen.length === 0) return items;
  const rank = (item: T): number => {
    if (chosen.includes('penny') && isPenny(item)) return 0;
    const size = sizes.get(symbolOf(item));
    return !size ? 2 : chosen.includes(size.tier) ? 0 : 1;
  };
  return items
    .map((item, index) => ({ item, index, rank: rank(item) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.item);
}
