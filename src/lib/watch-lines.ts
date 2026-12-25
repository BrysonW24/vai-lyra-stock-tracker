import type { DashboardData } from '@/types/scanner';
import { recentCloses, type DatedClose } from '@/lib/live-signals';
import { onesToWatch } from '@/lib/watch-reasons';

/** The span of the small line in a row of Ones to watch, in calendar days: the card says "lines show 30 days". */
export const WATCH_LINE_DAYS = 30;

/**
 * Lines are read for this many names, though the card shows three. With no account the watchlist and the
 * holdings are on the reader's device, so the server cannot know which three will be left once those are
 * taken out.
 */
export const WATCH_LINES_READ = 8;

/** Each name's dated closes, by symbol. A name whose prices could not be read is not in it. */
export type WatchLines = Record<string, DatedClose[]>;

/**
 * The 30-day lines for Home's Ones to watch, in one call for all of them. On the server, after the dashboard is
 * read: each name's prices were read to score it, so they come from the same cached answer. It never throws and
 * never holds the card back: a name that cannot be read has no line, and its row stands without one.
 */
export async function readWatchLines(data: DashboardData, nowMs: number = Date.now()): Promise<WatchLines> {
  if (data.unavailable) return {};
  const solo = data.mode === 'solo';
  // The card leaves out what the reader watches or holds (SimpleSetups), so no line is read for those.
  const mine = solo ? [] : [...data.watchlist, ...data.portfolio].map((row) => row.symbol);
  const symbols = onesToWatch(data.signals, mine, solo).ones.slice(0, WATCH_LINES_READ).map(({ signal }) => signal.symbol);
  return readLines(symbols, nowMs);
}

/** The closes in day order, by symbol, and the day of the last one: what a small line is drawn from. A day with no close is null. */
export type ScanLines = Record<string, { closes: Array<number | null>; to: string | null }>;

/** How many names' prices are asked for at once for the scan list. */
const AT_ONCE = 12;

/**
 * The 30-day lines for every name with a score on the scan list. As on Home, each name's prices were read to
 * score it, so they come from the same cached answer. It never throws: a name that cannot be read has no line.
 */
export async function readScanLines(data: DashboardData, nowMs: number = Date.now()): Promise<ScanLines> {
  if (data.unavailable) return {};
  const symbols = data.signals.filter((signal) => !signal.sample).map((signal) => signal.symbol);
  const lines: ScanLines = {};
  for (let at = 0; at < symbols.length; at += AT_ONCE) {
    const read = await readLines(symbols.slice(at, at + AT_ONCE), nowMs);
    for (const [symbol, closes] of Object.entries(read)) lines[symbol] = { closes: closes.map(({ close }) => close), to: [...closes].reverse().find(({ close }) => close !== null)?.day ?? null };
  }
  return lines;
}

async function readLines(symbols: string[], nowMs: number): Promise<WatchLines> {
  const read = await Promise.all(symbols.map((symbol) => recentCloses(symbol, WATCH_LINE_DAYS, nowMs).catch(() => null)));
  const lines: WatchLines = {};
  symbols.forEach((symbol, index) => {
    const closes = read[index];
    if (closes) lines[symbol] = closes;
  });
  return lines;
}
