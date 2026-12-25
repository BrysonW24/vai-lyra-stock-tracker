/**
 * Commodity prices for /commodities: the last recorded close of each material's front-month future and
 * its change from the close before, read from the sessions the world board already records
 * (table world_sessions). Only futures named in contracts/world/instruments.json are recorded, so a
 * material with no future there has no price, and the page shows none for it.
 *
 * Read-only and never a requirement: no database gives 'none' (Solo and the sample have no recorded
 * closes), a refused or slow read gives 'failed', and the page says which.
 */
import contract from '../../../contracts/world/instruments.json';
import { readRecordedCloses } from './stored';

export interface CommodityPrice {
  /** The last recorded close, in US dollars. */
  price: number;
  /** The change from the close before, in percent. Null when that close is not usable: never a made-up 0. */
  dayPct: number | null;
  /** The day of that close, YYYY-MM-DD, as recorded. */
  session: string;
  /** What one price buys: "troy ounce", "barrel". */
  per: string;
}

export type CommodityPrices =
  | { status: 'none' }
  | { status: 'failed' }
  /** Keyed by the material's name in content/commodities.jsonl. A material with no recorded close has no key. */
  | { status: 'ok'; prices: Record<string, CommodityPrice> };

/** Each material's future on Yahoo Finance and the unit its price is quoted in. Uranium, lithium, nickel and rare earths have no clean future there: monthly-prices.ts reads those. */
export const COMMODITY_FUTURES: Record<string, { symbol: string; per: string }> = {
  Gold: { symbol: 'GC=F', per: 'troy ounce' },
  Silver: { symbol: 'SI=F', per: 'troy ounce' },
  Copper: { symbol: 'HG=F', per: 'pound' },
  'Crude oil': { symbol: 'CL=F', per: 'barrel' },
  'Natural gas': { symbol: 'NG=F', per: 'million BTU' },
  Platinum: { symbol: 'PL=F', per: 'troy ounce' },
};

const RECORDED = new Set(contract.instruments.filter((instrument) => instrument.kind === 'commodity').map((instrument) => instrument.symbol));

/** The futures Lyra records today: the only ones a price can be read for. */
export function recordedCommodityFutures(): Array<{ name: string; symbol: string; per: string }> {
  return Object.entries(COMMODITY_FUTURES)
    .filter(([, future]) => RECORDED.has(future.symbol))
    .map(([name, future]) => ({ name, ...future }));
}

/** Ten calendar days: two closes for every future over a long holiday, and nothing older is shown as a price. */
const WINDOW_DAYS = 10;

export async function readCommodityPrices(
  nowMs: number = Date.now(),
  fetchImpl?: typeof fetch,
  url?: string,
  key?: string,
): Promise<CommodityPrices> {
  const futures = recordedCommodityFutures();
  if (futures.length === 0) return { status: 'none' };
  const symbols = futures.map((future) => future.symbol);
  // Only the last argument differs from the reader's own defaults; undefined leaves each default in place.
  const read = await readRecordedCloses(symbols, nowMs, fetchImpl, url, key, WINDOW_DAYS);
  if (read.status === 'unconfigured') return { status: 'none' };
  if (read.status === 'failed') return { status: 'failed' };
  const prices: Record<string, CommodityPrice> = {};
  for (const future of futures) {
    const series = read.series.get(future.symbol);
    if (!series) continue;
    const closes = series.bars.closes;
    const last = closes[closes.length - 1];
    const before = closes[closes.length - 2];
    if (typeof last !== 'number' || !Number.isFinite(last) || last <= 0) continue;
    const dayPct = typeof before === 'number' && Number.isFinite(before) && before > 0 ? ((last - before) / before) * 100 : null;
    prices[future.name] = { price: last, dayPct, session: series.latest, per: future.per };
  }
  return { status: 'ok', prices };
}
