/**
 * A sector's own daily price line, and a stock divided by it: is the stock leading its sector or lagging it?
 *
 * US sectors use the sector's fund (State Street's Select Sector funds), ASX sectors the S&P/ASX 200 sector index.
 * Both are read as every daily close is (readDailyCloses): prices only, dividends left out on both sides, nothing stored.
 * A fund holds the large US companies of its sector, not only the names Lyra scans, so a screen names the line it used.
 */
import { readDailyCloses, type ClosesRange, type DailyCloses } from '@/lib/market/daily-closes';
import { sectorOf, type Sector, type SectorId } from '@/lib/market/sectors';
import type { IndexSeries } from '@/lib/portfolio-frame';

/** The US fund and the ASX index of each sector, as the price source writes them. */
export const SECTOR_LINES: Record<SectorId, { us: string; asx: string }> = {
  technology: { us: 'XLK', asx: '^AXIJ' },
  communication: { us: 'XLC', asx: '^AXTJ' },
  consumer: { us: 'XLY', asx: '^AXDJ' },
  everyday: { us: 'XLP', asx: '^AXSJ' },
  financials: { us: 'XLF', asx: '^AXFJ' },
  health: { us: 'XLV', asx: '^AXHJ' },
  industrials: { us: 'XLI', asx: '^AXNJ' },
  energy: { us: 'XLE', asx: '^AXEJ' },
  materials: { us: 'XLB', asx: '^AXMJ' },
  utilities: { us: 'XLU', asx: '^AXUJ' },
  property: { us: 'XLRE', asx: '^AXRE' },
};

export interface SectorLine extends DailyCloses {
  sector: Sector;
  /** The fund or index the closes belong to, as the price source writes it. */
  symbol: string;
  /** What a screen calls it: "Technology sector fund (XLK)", "ASX 200 health index". */
  label: string;
}

/** What a screen calls a sector's line, read or not: "Technology sector fund (XLK)", "ASX 200 health index". */
export const sectorLineLabel = (sector: Sector, onAsx: boolean) => (onAsx ? `ASX 200 ${sector.name.toLowerCase()} index` : `${sector.name} sector fund (${SECTOR_LINES[sector.id].us})`);

/** The line of a stock's own sector. Null when the stock has no sector, or the line did not answer. */
export async function readSectorLine(stock: string, range: ClosesRange, fetchImpl: typeof fetch = fetch, now: () => number = Date.now): Promise<SectorLine | null> {
  const sector = sectorOf(stock);
  if (!sector) return null;
  const onAsx = stock.trim().toUpperCase().endsWith('.AX');
  const symbol = SECTOR_LINES[sector.id][onAsx ? 'asx' : 'us'];
  const closes = await readDailyCloses(symbol, range, fetchImpl, now);
  if (!closes) return null;
  return { ...closes, sector, symbol, label: sectorLineLabel(sector, onAsx) };
}

export interface RelativePoint {
  /** The exchange's own day, YYYY-MM-DD. */
  date: string;
  /** 100 on the first day. 110 means the stock did 10% better than the line since then, whichever way both moved. */
  value: number;
}

/** Every entry on a day still open is left out: the source can send more than one for it. */
const finishedDays = ({ dates, closes, lastDayFinished }: IndexSeries & { lastDayFinished?: boolean }) =>
  new Map(dates.map((date, index) => [date, closes[index]!] as const).filter(([date]) => lastDayFinished !== false || date !== dates.at(-1)));

/**
 * The stock divided by the line on every finished day both have, from `from` (YYYY-MM-DD) on, starting at 100.
 * The line may be a sector's or an index's. A day only one of them has is left out, never filled in: two closes from
 * different days would show a gap that was not there. Empty with fewer than two shared days.
 */
export function relativeStrength(stock: IndexSeries & { lastDayFinished?: boolean }, line: IndexSeries & { lastDayFinished?: boolean }, from = ''): RelativePoint[] {
  const other = finishedDays(line);
  const ratios = [...finishedDays(stock)]
    .filter(([date]) => date >= from)
    .flatMap(([date, close]) => {
      const against = other.get(date);
      return close > 0 && against !== undefined && against > 0 ? [{ date, ratio: close / against }] : [];
    });
  if (ratios.length < 2) return [];
  const first = ratios[0]!.ratio;
  return ratios.map(({ date, ratio }) => ({ date, value: Number(((ratio / first) * 100).toFixed(2)) }));
}
