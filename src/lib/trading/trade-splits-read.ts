/**
 * The split record behind trade-splits.ts, read. Server only. It is the one the drawn line of "Did it pay?" and every
 * holding on Portfolio already use (corporate-actions.ts, Yahoo Finance), and Yahoo's is the nightly job's too.
 */
import { readActions } from '@/lib/market/corporate-actions';
import { isRetired } from '@/lib/retired-symbols';
import type { Split } from '@/lib/holding-splits';
import type { SplitsOf } from './trade-splits';

/** A page waits this long and no longer. A symbol with no answer by then was not read. */
export const SPLITS_LIMIT_MS = 4_000;

export type ReadSplits = (symbols: readonly string[]) => Promise<SplitsOf>;

async function splitsFor(symbol: string): Promise<readonly Split[] | null> {
  // A retired ticker can now be another company, whose splits are not this share's.
  if (await isRetired(symbol)) return null;
  const actions = await readActions(symbol);
  return actions && actions.splitsKnown !== false ? actions.splits : null;
}

/** The splits of these symbols. Never throws: a symbol that could not be read answers null. */
export const readTradeSplits: ReadSplits = async (symbols) => {
  const read = new Map<string, readonly Split[]>();
  const names = [...new Set(symbols)];
  if (names.length === 0) return () => null;
  const all = Promise.all(names.map((symbol) => splitsFor(symbol).then((splits) => void (splits && read.set(symbol, splits)), () => undefined)));
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([all, new Promise((done) => void (timer = setTimeout(done, SPLITS_LIMIT_MS)))]);
  clearTimeout(timer);
  // What answers late must not change a sum already begun.
  const known = new Map(read);
  return (symbol) => known.get(symbol) ?? null;
};
