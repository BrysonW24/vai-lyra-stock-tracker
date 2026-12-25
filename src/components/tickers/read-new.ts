import { after } from 'next/server';
import { cache } from 'react';
import { readMoneyOnce } from '@/components/tickers/MoneyOnPage';
import { resultsItem } from '@/components/tickers/results-item';
import { whatIsNew, type NewItem, type NewReason } from '@/components/tickers/what-is-new';
import { readSourcedReasons } from '@/lib/ingestion/sourced-reasons';
import { keptFilingIndex } from '@/lib/sec/filings-live';
import { SCANNED_NAMES } from '@/lib/sec/names';
import { keptQuarters, quartersAreDue, refreshQuarters } from '@/lib/sec/read';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** How many of a name's newest items the page asks for, of each kind. */
const PER_NAME = 5;

/**
 * One name's stored insider purchases and US contract awards, read when the page is opened. Nothing is stored.
 * Two cards use it, What is new and Why it is one to watch, so one page view reads it once. A read that does not
 * come back gives none: the read does not say which of the two happened.
 */
export const readNew = cache(async (symbol: string): Promise<readonly NewReason[]> => {
  const db = await createSupabaseServerClient().catch(() => null);
  const found = await readSourcedReasons(db, [symbol], { perName: PER_NAME, eachKind: true }).catch(() => ({}) as Record<string, NewReason[]>);
  return found[symbol.toUpperCase()] ?? found[symbol] ?? [];
});

/** What was kept as this view began, looked up once, so the first rows and the wait for results never disagree. */
const quartersAtStart = cache((symbol: string) => keptQuarters(symbol).catch(() => null));

/**
 * The name's latest results, from the accounts already kept, so the page never waits on SEC. When they are missing or a
 * day old they are read once the page has answered, unless the page's own read of the accounts got there first.
 */
const readResults = cache(async (symbol: string): Promise<NewItem | null> => {
  const [quarters, index] = await Promise.all([quartersAtStart(symbol), keptFilingIndex(symbol).catch(() => null)]);
  if (quartersAreDue(quarters)) after(() => refreshQuarters(symbol));
  return resultsItem(quarters, index?.filings ?? [], new Date());
});

/** The rows under What is new, which the source line reads too: the stored items and the latest results. */
export const readNewRows = cache(async (symbol: string): Promise<readonly NewItem[]> => {
  const [reasons, results] = await Promise.all([readNew(symbol), readResults(symbol).catch(() => null)]);
  return whatIsNew(reasons, results);
});

/** True when none of the name's accounts were kept as this view began, so its results row may still come. Only a scanned name's are kept. */
export const resultsMayCome = cache(async (symbol: string): Promise<boolean> =>
  SCANNED_NAMES.some(([scanned]) => scanned === symbol.toUpperCase()) && (await quartersAtStart(symbol)) === null);

/**
 * The same rows once this view's own read of the accounts is back, the one "How it makes money" is drawn from: a first
 * visit then has the results row too, and SEC is asked nothing more for it.
 */
export async function readRowsWithResults(symbol: string): Promise<readonly NewItem[]> {
  await readMoneyOnce(symbol);
  const [reasons, quarters, index] = await Promise.all([readNew(symbol), keptQuarters(symbol).catch(() => null), keptFilingIndex(symbol).catch(() => null)]);
  return whatIsNew(reasons, resultsItem(quarters, index?.filings ?? [], new Date()));
}
