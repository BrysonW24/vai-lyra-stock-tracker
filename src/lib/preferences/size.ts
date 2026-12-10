/**
 * A company's size tier from its market value in US$ millions (the `market_cap_m` Lyra keeps), for
 * ordering a read by the sizes someone chose. No figure, or one that is not a positive number,
 * gives null - which never counts as a match, so nothing is guessed into a tier.
 */
import { CAP_TIERS, type CapTier } from './profile';

export function tierForMarketCapM(marketCapM: number | null | undefined): CapTier | null {
  if (typeof marketCapM !== 'number' || !Number.isFinite(marketCapM) || marketCapM <= 0) return null;
  const usd = marketCapM * 1_000_000;
  return CAP_TIERS.find((tier) => usd >= tier.minUsd && (tier.maxUsd === null || usd < tier.maxUsd))?.id ?? null;
}
