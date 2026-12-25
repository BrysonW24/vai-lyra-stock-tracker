import 'server-only';
import { inflateRawSync } from 'node:zlib';
import { unstable_cache } from 'next/cache';
import { cacheGet, cacheSet } from '@/lib/cache';
import type { MarketHistory } from '@/lib/goal-range';

/**
 * The US share market month by month since July 1926, dividends included, from Kenneth R. French's data library.
 *
 * His page allows charts and summary figures but not passing the data on. So the months stay on the server:
 * never commit the file, never return `MarketHistory` from a route or hand it to a client component. Send only
 * what goal-range.ts works out from it, with HISTORY_CREDIT and the last month beside it.
 */
const FILE = 'https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/F-F_Research_Data_Factors_CSV.zip';
/** The file changes about once a month. */
const READ_EVERY_SECONDS = 7 * 86_400;
/** After a failed read the library is left alone this long, however many readers ask. */
const REST_SECONDS = 6 * 3600;
const RESTING = 'us-market-history:resting';

/** Far above the real sizes (13 KB zipped, 53 KB open), and low enough that a wrong file cannot fill memory. */
const MOST_ZIPPED = 500_000;
const MOST_OPEN = 2_000_000;

const FIRST_MONTH = '1926-07';
/** The history had 1,204 months in October 2026. Fewer than this is a cut-off file. */
const LEAST_MONTHS = 1200;

/** The first file inside a zip, as text. Throws when it is not a zip this can open, or is larger than `mostOpen` bytes once open. */
export function firstFileInZip(zip: Buffer, mostOpen = MOST_OPEN): string {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error('not a zip');
  const entry = zip.readUInt32LE(end + 16);
  if (zip.readUInt32LE(entry) !== 0x02014b50) throw new Error('no file in the zip');
  const method = zip.readUInt16LE(entry + 10);
  const size = zip.readUInt32LE(entry + 20);
  const local = zip.readUInt32LE(entry + 42);
  if (zip.readUInt32LE(local) !== 0x04034b50) throw new Error('no file in the zip');
  const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  const packed = zip.subarray(start, start + size);
  if (packed.length !== size) throw new Error('the zip is cut off');
  if (method === 0) return packed.toString('latin1');
  if (method !== 8) throw new Error('unknown packing');
  return inflateRawSync(packed, { maxOutputLength: mostOpen }).toString('latin1');
}

/**
 * The monthly table as moves. Each row gives the market above one-month Treasury bills and the bills
 * themselves, both in percent, so the market is the two added together. Throws when the table is not the shape
 * it has always had, when a month is missing or marked unknown, or when a move could not be real.
 */
export function parseFrenchMonths(text: string): MarketHistory {
  const lines = text.split(/\r?\n/);
  const top = lines.findIndex((line) => /^\s*,\s*Mkt-RF\s*,\s*SMB\s*,\s*HML\s*,\s*RF\s*$/.test(line));
  if (top < 0) throw new Error('the columns have changed');
  const moves: number[] = [];
  for (const line of lines.slice(top + 1)) {
    const cells = line.split(',').map((cell) => cell.trim());
    if (!/^\d{6}$/.test(cells[0]!)) break;
    const next = Number(FIRST_MONTH.slice(0, 4)) * 12 + Number(FIRST_MONTH.slice(5)) - 1 + moves.length;
    if (Number(cells[0]!.slice(0, 4)) * 12 + Number(cells[0]!.slice(4)) - 1 !== next) throw new Error('a month is missing');
    const [above, bills] = [cells[1], cells[4]];
    if (!above || !bills) throw new Error('a figure is missing');
    const move = 1 + (Number(above) + Number(bills)) / 100;
    // The largest real months are a fall of about 29% and a rise of about 39%. Unknown months are written -99.99.
    if (!(move > 0.5 && move < 1.6)) throw new Error('a month could not be real');
    moves.push(Number(move.toFixed(6)));
  }
  if (moves.length < LEAST_MONTHS) throw new Error('the history is cut off');
  return { firstMonth: FIRST_MONTH, moves };
}

async function readFile(): Promise<MarketHistory> {
  if (await cacheGet<boolean>(RESTING)) throw new Error('resting after a failed read');
  try {
    const res = await fetch(FILE, { cache: 'no-store', signal: AbortSignal.timeout(8_000) });
    if (!res.ok) throw new Error(`the library answered ${res.status}`);
    const zip = Buffer.from(await res.arrayBuffer());
    if (zip.length > MOST_ZIPPED) throw new Error('the file is far too big');
    return parseFrenchMonths(firstFileInZip(zip));
  } catch (error) {
    await cacheSet(RESTING, true, REST_SECONDS);
    throw error;
  }
}

/** A failed read throws, so it is never kept, and the last good copy goes on being served in its place. */
const kept = unstable_cache(readFile, ['us-market-history-v1'], { revalidate: READ_EVERY_SECONDS });

/** Null only when no read has ever worked. */
export async function readUsMarketHistory(): Promise<MarketHistory | null> {
  try {
    return await kept();
  } catch {
    return null;
  }
}
