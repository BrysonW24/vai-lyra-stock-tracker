import 'server-only';
import { unstable_cache } from 'next/cache';
import { cacheGet, cacheSet } from '@/lib/cache';
import { RATES_CREDIT, rateOn, type DailyRates } from './aud-per-usd';
import { firstFileInZip } from './us-market-history';

/** Every daily rate since 1999, all currencies, in one zipped file. No key, and the same address for every reader. */
const FILE = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.zip';
/** The bank adds a day at about 4pm in Frankfurt, which is the middle of the night in Sydney. */
const READ_EVERY_SECONDS = 6 * 3600;
/** After a failed read the bank is left alone this long, however many readers ask. */
const REST_SECONDS = 3600;
const RESTING = 'aud-per-usd:resting';

/** In December 2026 the file was 0.65 MB zipped and 1.94 MB open, and grows by about 70 KB a year open. */
const MOST_ZIPPED = 3_000_000;
const MOST_OPEN = 8_000_000;

const FIRST_DAY = '1999-01-04';
/** It had 7,165 days in December 2026. Fewer than this is a cut-off file. */
const LEAST_DAYS = 7_100;

const SYDNEY_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' });

/**
 * The bank's table as Australian dollars for one US dollar, oldest first. A day without both rates is left out.
 * Throws when the table is not the shape it has always had, is cut off, or holds a move that could not be real.
 */
export function parseEuroRates(text: string): Pick<DailyRates, 'dates' | 'audPerUsd'> {
  const [head = '', ...rows] = text.split(/\r?\n/);
  // Found by name: the bank adds and drops currencies, and a place in the row would start naming another one.
  const names = head.replace(/^\uFEFF/, '').split(',').map((name) => name.trim());
  const [usd, aud] = [names.indexOf('USD'), names.indexOf('AUD')];
  if (names[0] !== 'Date' || usd < 0 || aud < 0) throw new Error('the columns have changed');

  const days = rows.flatMap((row) => {
    const cells = row.split(',');
    const [date, us, australian] = [cells[0]!.trim(), Number(cells[usd]), Number(cells[aud])];
    return /^\d{4}-\d{2}-\d{2}$/.test(date) && us > 0 && australian > 0 ? [{ date, rate: Number((australian / us).toFixed(6)) }] : [];
  }).sort((a, b) => (a.date < b.date ? -1 : 1));

  if (days.length < LEAST_DAYS || days[0]!.date !== FIRST_DAY) throw new Error('the history is cut off');
  for (let i = 1; i < days.length; i += 1) {
    if (days[i]!.date === days[i - 1]!.date) throw new Error('a day is there twice');
    // The largest real move from one day to the next is under 8%.
    if (Math.abs(days[i]!.rate / days[i - 1]!.rate - 1) > 0.2) throw new Error('a rate could not be real');
  }
  return { dates: days.map(({ date }) => date), audPerUsd: days.map(({ rate }) => rate) };
}

async function readFile(): Promise<DailyRates> {
  if (await cacheGet<boolean>(RESTING)) throw new Error('resting after a failed read');
  try {
    const res = await fetch(FILE, { cache: 'no-store', signal: AbortSignal.timeout(8_000) });
    if (!res.ok) throw new Error(`the bank answered ${res.status}`);
    const zip = Buffer.from(await res.arrayBuffer());
    if (zip.length > MOST_ZIPPED) throw new Error('the file is far too big');
    return { ...parseEuroRates(firstFileInZip(zip, MOST_OPEN)), source: RATES_CREDIT.name, readOn: SYDNEY_DAY.format(new Date()) };
  } catch (error) {
    await cacheSet(RESTING, true, REST_SECONDS);
    throw error;
  }
}

/** A failed read throws, so it is never kept, and the last good copy goes on being served in its place. */
const kept = unstable_cache(readFile, ['aud-per-usd-v1'], { revalidate: READ_EVERY_SECONDS });

/**
 * Every daily rate since 1999, or null when none could be read. The first read takes about three seconds and at most
 * eight, so ask for it from an API route and never while a page waits to be drawn.
 */
export async function readAudPerUsd(): Promise<DailyRates | null> {
  try {
    return await kept();
  } catch {
    return null;
  }
}

/** One US dollar in Australian dollars for today's totals, with the day the bank published it. */
export interface LatestRate {
  /** To four places: the figure shown is the figure used. */
  rate: number;
  /** The day it was published, YYYY-MM-DD. */
  session: string;
}

/** The last rate published, picked from the history: null with no history, or when the last one is over a week old. */
export function latestOf(rates: DailyRates | null, day: string = SYDNEY_DAY.format(new Date())): LatestRate | null {
  const found = rates ? rateOn(rates, day) : null;
  return found ? { rate: Math.round(found.audPerUsd * 10_000) / 10_000, session: found.published } : null;
}

/** How long a page waits for the rate. An API route waits the read out; a page shows the currencies apart and is not held up. */
const PAGE_WAITS_MS = 2_500;

/**
 * The rate every total across the two currencies uses, so a figure on one screen is the figure on the next.
 * `forPage` gives up after a short wait: the kept copy answers at once, and only a first read ever takes longer.
 */
export async function latestAudPerUsd({ forPage = false }: { forPage?: boolean } = {}): Promise<LatestRate | null> {
  if (!forPage) return latestOf(await readAudPerUsd());
  let timer: ReturnType<typeof setTimeout> | undefined;
  const gaveUp = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), PAGE_WAITS_MS);
  });
  try {
    return latestOf(await Promise.race([readAudPerUsd(), gaveUp]));
  } finally {
    clearTimeout(timer);
  }
}
