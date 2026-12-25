/**
 * Whether a holding is a company's shares, an index fund, some other fund, or not known.
 *
 * The price source says what a code is in the same answer Lyra already reads for its dividends and splits, so nothing
 * more is asked. Read on 26 Dec 2026 for 60 codes, it is right about most funds on both exchanges and wrong in two ways:
 * - on the ASX it calls some funds company shares (VTS, VEU, SPY, GOLD, HYGG). Their names, in the same answer, say ETF
 *   or structured product, so the name is read too;
 * - it calls every fund a fund: gold, bitcoin, borrowed-money and hand-picked ones are not told from index funds.
 * So an index fund is one on the short list below, and any other fund is only a fund. A code the source says nothing
 * usable about is not known, and is never taken for a company.
 *
 * A listed investment company (AFI, ARG) is a company here, as it is on the ASX.
 */
import { endedListing } from '@/lib/ended-listings';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';

export type HoldingKind = 'company' | 'index-fund' | 'other-fund' | 'unknown';

/** What the price source's own answer says, before the list below is looked at. */
export type SourceKind = 'company' | 'fund';

/**
 * Funds that follow one broad share index, by hand. A fund of bonds, property, one industry, a mix of funds or a chosen
 * style is left off, so the list is short on purpose: a missing one is shown as a fund, not as a company.
 */
export const INDEX_FUNDS: ReadonlySet<string> = new Set([
  // The US: the S&P 500, the whole market, the Nasdaq-100, the Dow, the Russell 2000, and the world.
  'SPY', 'VOO', 'IVV', 'SPYM', 'VTI', 'ITOT', 'SCHB', 'QQQ', 'QQQM', 'DIA', 'IWM', 'VT', 'VEA',
  // The ASX: the largest 200 or 300, then the US and the world.
  'STW.AX', 'IOZ.AX', 'A200.AX', 'VAS.AX', 'IVV.AX', 'SPY.AX', 'NDQ.AX', 'VTS.AX', 'VEU.AX', 'VGS.AX', 'VGAD.AX', 'BGBL.AX', 'IOO.AX', 'VAE.AX',
]);

const FUND_NAME = /\b(?:ETF|ETC|Index Fund)\b|\bStructured(?: Product)?$/i;

/** Undefined when the answer does not say, or says something that is neither: a coin, a currency, an index. */
export function sourceKind(meta: { instrumentType?: string; longName?: string; shortName?: string }): SourceKind | undefined {
  const type = meta.instrumentType?.toUpperCase();
  if (type === 'ETF' || type === 'MUTUALFUND') return 'fund';
  if (type !== 'EQUITY') return undefined;
  const names = [meta.longName, meta.shortName].flatMap((name) => (name?.trim() ? [name.trim()] : []));
  // With no name there is nothing to catch a fund the source calls a share.
  if (names.length === 0) return undefined;
  return names.some((name) => FUND_NAME.test(name)) ? 'fund' : 'company';
}

export function holdingKind(symbol: string, actions: ActionsBySymbol | null): HoldingKind {
  if (INDEX_FUNDS.has(symbol)) return 'index-fund';
  // Its letters may now price something else, so the source is not asked. Every one on that list was a company.
  if (endedListing(symbol)) return 'company';
  const said = actions?.[symbol]?.kind;
  return said === 'fund' ? 'other-fund' : (said ?? 'unknown');
}
