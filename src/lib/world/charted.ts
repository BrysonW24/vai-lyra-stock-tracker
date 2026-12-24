/**
 * The closes Charts draws on its Markets and Commodities tabs: the featured indices of the world board and
 * the commodities Lyra records, read from its own record of each session (table world_sessions). Nothing
 * here asks a live source, and nothing is filled in: a series with fewer than two recorded closes is left out.
 */
import { COMMODITY_FUTURES } from './commodity-prices';
import { cleanBars } from './compute';
import { WORLD_INSTRUMENTS, isOffBoard, type WorldInstrument } from './instruments';
import { readRecordedCloses } from './stored';

export type ChartedTab = 'Markets' | 'Commodities';

export interface ChartedSeries {
  symbol: string;
  name: string;
  tab: ChartedTab;
  /** 'index' or 'commodity': decides how the figure is written (a level, or US dollars). */
  kind: 'index' | 'commodity';
  /** What a commodity's price buys, as Commodities names it: "pound", "million BTU". An index has none. */
  per?: string;
  /** Recorded trading days, oldest first, YYYY-MM-DD. */
  days: string[];
  /** The close on each of `days`. */
  closes: number[];
}

/** No database (Solo), a read that failed, or the series that could be read (which may be none). */
export type ChartedRead = { status: 'none' } | { status: 'failed' } | { status: 'ok'; series: ChartedSeries[] };

/**
 * Six months of calendar days. One read returns at most 1,000 rows, and both tabs' series over about
 * 131 sessions each are more than that, so each tab is its own read.
 */
export const CHARTED_WINDOW_DAYS = 183;

/** The unit each future is priced in, from the one list Commodities reads. */
const PER = new Map(Object.values(COMMODITY_FUTURES).map(({ symbol, per }) => [symbol, per]));

const tabOf = (instrument: WorldInstrument): ChartedTab | null => {
  // Every commodity recorded, including those kept off the regional board (silver, copper, natural gas, platinum).
  if (instrument.kind === 'commodity') return 'Commodities';
  if (instrument.kind === 'index' && instrument.featured && !isOffBoard(instrument)) return 'Markets';
  return null;
};

/** What each tab draws, in the contract's own order. */
export function chartedInstruments(tab: ChartedTab): WorldInstrument[] {
  return WORLD_INSTRUMENTS.filter((instrument) => tabOf(instrument) === tab);
}

export async function readChartedCloses(
  nowMs: number = Date.now(),
  fetchImpl?: typeof fetch,
  url?: string,
  key?: string,
): Promise<ChartedRead> {
  const tabs: ChartedTab[] = ['Markets', 'Commodities'];
  // Left undefined, the reader falls back to its own defaults: the app's fetch and its configured database.
  const reads = await Promise.all(
    tabs.map((tab) => readRecordedCloses(chartedInstruments(tab).map((instrument) => instrument.symbol), nowMs, fetchImpl, url, key, CHARTED_WINDOW_DAYS)),
  );
  if (reads.every((read) => read.status === 'unconfigured')) return { status: 'none' };
  // One tab that could not be read is not shown as "nothing recorded" beside one that could.
  if (reads.some((read) => read.status !== 'ok')) return { status: 'failed' };
  const series: ChartedSeries[] = [];
  tabs.forEach((tab, index) => {
    const read = reads[index];
    if (read?.status !== 'ok') return;
    for (const instrument of chartedInstruments(tab)) {
      const stored = read.series.get(instrument.symbol);
      if (!stored) continue;
      const { closes, days } = cleanBars(stored.bars);
      if (closes.length < 2) continue;
      series.push({ symbol: instrument.symbol, name: instrument.label, tab, kind: instrument.kind === 'commodity' ? 'commodity' : 'index', per: PER.get(instrument.symbol), days, closes });
    }
  });
  return { status: 'ok', series };
}
