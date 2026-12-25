/**
 * Whether a holding is a company's shares, an index fund, some other fund, or not known.
 *
 * The price source says what a code is in the same answer Lyra already reads for its dividends and splits, so nothing
 * more is asked. Read on 26 Dec 2026 for 60 codes, it is right about most funds on both exchanges and wrong in two ways:
 * - on the ASX it calls some funds company shares (VTS, VEU, SPY, GOLD, HYGG). Their names, in the same answer, say ETF
 *   or structured product, so the name is read too. One that says only "Fund" could be hand-picked, or a listed
 *   investment company, so it is not known;
 * - it calls every fund a fund: gold, bitcoin, borrowed-money and hand-picked ones are not told from index funds.
 * So an index fund is one on the short list in index-funds.ts, and any other fund is only a fund. A code the source says nothing
 * usable about is not known, and is never taken for a company.
 *
 * EODHD's ASX history (EODHD_ASX_FULL_HISTORY, off unless set to true) does not say: with it on, a signed-in reader's
 * ASX companies would be not known. Its price feed (ENABLE_EODHD_ASX) does not touch this read.
 *
 * A listed investment company (AFI, ARG) is a company here, as it is on the ASX.
 */
import { endedListing } from '@/lib/ended-listings';
import { INDEX_FUNDS } from './index-funds';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';

export type HoldingKind = 'company' | 'index-fund' | 'other-fund' | 'unknown';

/** What the price source's own answer says, before that list is looked at. */
export type SourceKind = 'company' | 'fund';

const FUND_NAME = /\b(?:ETF|ETC|Index Fund)\b|\bStructured(?: Product)?$/i;
/** Some kind of fund, but not which: "Example Global Fund (Managed Fund)". Never taken for a company. */
const SAYS_FUND = /\bFunds?\b/i;
/** The code an ASX short name ends in, "BHP GROUP FPO [BHP]": it is not part of the name, and ETC could be a company's. */
const ASX_CODE = /\s*\[[^\]]*\]\s*$/;

/** Undefined when the answer does not say, or says something that is neither: a coin, a currency, an index. */
export function sourceKind(meta: { instrumentType?: string; longName?: string; shortName?: string }): SourceKind | undefined {
  const type = meta.instrumentType?.toUpperCase();
  if (type === 'ETF' || type === 'MUTUALFUND') return 'fund';
  if (type !== 'EQUITY') return undefined;
  const names = [meta.longName, meta.shortName].map((name) => (name ?? '').replace(ASX_CODE, '').trim()).filter(Boolean);
  // With no name there is nothing to catch a fund the source calls a share.
  if (names.length === 0) return undefined;
  if (names.some((name) => FUND_NAME.test(name))) return 'fund';
  return names.some((name) => SAYS_FUND.test(name)) ? undefined : 'company';
}

export function holdingKind(symbol: string, actions: ActionsBySymbol | null): HoldingKind {
  if (Object.hasOwn(INDEX_FUNDS, symbol)) return 'index-fund';
  // Its letters may now price something else, so the source is not asked. Every one on that list was a company.
  if (endedListing(symbol)) return 'company';
  const said = actions?.[symbol]?.kind;
  return said === 'fund' ? 'other-fund' : (said ?? 'unknown');
}
