/**
 * The 30-day closes behind the small lines on Updates, read on the server for a few names. Scanned
 * names were priced to score them, so this comes from the same cached answer. It never throws and
 * never holds the page: past the limit, or for a name that cannot be read, there is no line.
 */
import { recentCloses, type DatedClose } from '@/lib/live-signals';

export const NAME_LINE_DAYS = 30;
export const NAME_LINES_LIMIT_MS = 1_500;

export type NameLines = Record<string, DatedClose[]>;

export async function readNameLines(
  symbols: readonly string[],
  limitMs: number = NAME_LINES_LIMIT_MS,
  nowMs: number = Date.now(),
  read: (symbol: string, days: number, nowMs: number) => Promise<DatedClose[] | null> = recentCloses,
): Promise<NameLines> {
  if (symbols.length === 0) return {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const all = Promise.all(symbols.map((symbol) => read(symbol, NAME_LINE_DAYS, nowMs).catch(() => null))).then((found) => {
    const lines: NameLines = {};
    symbols.forEach((symbol, index) => {
      const closes = found[index];
      if (closes) lines[symbol] = closes;
    });
    return lines;
  });
  try {
    return await Promise.race([all, new Promise<NameLines>((done) => { timer = setTimeout(() => done({}), limitMs); })]);
  } catch {
    return {};
  } finally {
    if (timer) clearTimeout(timer);
  }
}
