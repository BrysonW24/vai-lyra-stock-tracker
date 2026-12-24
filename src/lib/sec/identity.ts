/**
 * Which company a ticker is, to the SEC - pure.
 *
 * A filing is used for a stock only when the SEC's company number and the ticker agree. The SEC's own
 * ticker list can give one ticker to two companies; such a ticker is dropped and said plainly, never
 * guessed. A reply from the SEC is used only when it carries the company number that was asked for, and,
 * where it lists its tickers, the ticker too.
 */

/** In a ticker map: the SEC lists this ticker for more than one company. Never a real company number. */
export const TWO_COMPANIES = -1;

export interface ListedTicker {
  cik_str: number;
  ticker: string;
}

export type CompanyNumber = { state: 'one'; cik: number } | { state: 'two' } | { state: 'none' };

/**
 * Only plain US tickers are SEC filers: BHP.AX, 7203.T or SHEL.L never are. A US share class (BRK.B,
 * BRK-B, HEI.A) is, and SEC lists it with a dash. A one-letter suffix past C is an exchange (.L London,
 * .V Venture, .F Frankfurt), never a class.
 */
export function secTicker(symbol: string): string | null {
  const upper = symbol.trim().toUpperCase();
  if (/^[A-Z]{1,5}([.-][A-C])?$/.test(upper)) return upper.replace('.', '-');
  return null;
}

/** SEC writes a share class with a dash (BRK-B); readers write a dot. */
const plain = (ticker: string) => ticker.trim().toUpperCase().replace('.', '-');

/** Ticker to company number. `wanted` keeps the map to those tickers, spelled as SEC spells them. */
export function tickerNumbers(listed: ListedTicker[], wanted?: ReadonlySet<string>): Record<string, number> {
  // No inherited keys: a ticker is only ever what SEC listed.
  const map: Record<string, number> = Object.create(null);
  for (const entry of listed) {
    if (!entry || typeof entry.ticker !== 'string' || !Number.isInteger(entry.cik_str) || entry.cik_str <= 0) continue;
    const ticker = entry.ticker.toUpperCase();
    if (wanted && !wanted.has(ticker)) continue;
    const seen = map[ticker];
    map[ticker] = seen === undefined || seen === entry.cik_str ? entry.cik_str : TWO_COMPANIES;
  }
  return map;
}

export function companyNumber(map: Record<string, number>, ticker: string): CompanyNumber {
  const cik = Object.hasOwn(map, ticker) ? map[ticker] : undefined;
  if (cik === TWO_COMPANIES) return { state: 'two' };
  return typeof cik === 'number' && cik > 0 ? { state: 'one', cik } : { state: 'none' };
}

/**
 * Is this SEC reply about the company that was asked for? Its company number must match. A reply that
 * lists tickers (a submissions file) must list this one; company facts carry no tickers, so the number
 * decides alone.
 */
export function sameCompany(reply: { cik?: unknown; tickers?: unknown } | null | undefined, cik: number, ticker: string): boolean {
  if (!reply || Number(reply.cik) !== cik) return false;
  if (!Array.isArray(reply.tickers) || reply.tickers.length === 0) return true;
  return reply.tickers.some((listed) => typeof listed === 'string' && plain(listed) === plain(ticker));
}
