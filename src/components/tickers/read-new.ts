import { cache } from 'react';
import type { NewReason } from '@/components/tickers/what-is-new';
import { readSourcedReasons } from '@/lib/ingestion/sourced-reasons';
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
