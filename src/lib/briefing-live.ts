/**
 * Server-side read of the AI briefing: the `stock_scanner_runs` rows the briefing worker writes
 * (job_name `ai_briefing`, workers/stock_scanner/ai_briefing.py), one per evening, with the
 * checked items on the row's payload. The mapping itself is in briefing.ts (client-safe); this
 * file only does the read.
 *
 * Fallback contract: unconfigured, empty, or any error degrades to `source: 'none'` and an empty list,
 * never a sample dressed as tonight's research. When either source did not answer, `failed` says so: with
 * nothing found the page says it did not load, and with an edition found it says a newer one may be missing.
 */
import { briefingFromRow, type Briefing, type BriefingRunRow } from '@/lib/briefing';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { loadRecentBriefings, updatesAvailable } from '@/lib/updates/store';

export interface BriefingDataset {
  briefings: Briefing[];
  /** 'live' = rows from the worker; 'none' = nothing stored yet (or unreachable). */
  source: 'live' | 'none';
  /** A source did not answer, so what was found may not be all there is, or the newest. */
  failed?: boolean;
}

/**
 * Both briefings Lyra publishes, newest first and one per date: the paid briefing's rows from the
 * database when it is configured, and the free briefing from the updates store (Redis - the one
 * that needs no database). A date with both keeps the paid one (it researched the web).
 */
export async function getBriefings(limit = 7): Promise<BriefingDataset> {
  // Either source failing leaves the other, and is said: the one that answered can hold only old editions.
  const [paidRead, freeRead] = await Promise.allSettled([paidBriefingsOrThrow(limit), freeBriefingsOrThrow(limit)]);
  const paid = paidRead.status === 'fulfilled' ? paidRead.value : [];
  const free = freeRead.status === 'fulfilled' ? freeRead.value : [];
  const seen = new Set(paid.map((briefing) => briefing.date));
  const briefings = [...paid, ...free.filter((briefing) => !seen.has(briefing.date))].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, limit);
  const failed = paidRead.status === 'rejected' || freeRead.status === 'rejected';
  return { briefings, source: briefings.length > 0 ? 'live' : 'none', failed };
}

/** The free briefing's evenings; an unconfigured store is none, and a store that does not answer throws. */
async function freeBriefingsOrThrow(limit: number): Promise<Briefing[]> {
  if (!updatesAvailable()) return [];
  const stored = await loadRecentBriefings(limit);
  return stored.map((entry) => briefingFromRow({ payload: entry.payload, finished_at: entry.publishedAt })).filter((briefing): briefing is Briefing => briefing !== null);
}

/** The paid briefing's rows; no database is none, and a read that fails throws. */
async function paidBriefingsOrThrow(limit: number): Promise<Briefing[]> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('stock_scanner_runs')
    .select('started_at, finished_at, payload')
    .eq('job_name', 'ai_briefing')
    .eq('status', 'success')
    .order('started_at', { ascending: false })
    // A "no briefing tonight" run is a success row with no items; over-fetch so `limit` is briefings.
    .limit(limit * 3);
  if (error) throw new Error(error.message);
  if (!data) return [];
  const seen = new Set<string>();
  const briefings: Briefing[] = [];
  for (const row of data as BriefingRunRow[]) {
    const briefing = briefingFromRow(row);
    if (!briefing || seen.has(briefing.date)) continue;
    seen.add(briefing.date);
    briefings.push(briefing);
    if (briefings.length >= limit) break;
  }
  return briefings;
}

/** The newest briefing either source holds, or why there is none to show. */
export type LatestBriefing = { status: 'stored'; briefing: Briefing } | { status: 'empty' } | { status: 'failed' };

/**
 * The newest briefing, for a card that only shows what is stored (Home's Evening briefing). Unlike
 * getBriefings it keeps "nothing stored" apart from "could not look": a source that did not answer,
 * with nothing found in the other, is 'failed', never 'empty'. A date with both keeps the paid one.
 */
export async function readLatestBriefing(): Promise<LatestBriefing> {
  const [paid, free] = await Promise.allSettled([paidBriefingsOrThrow(1), freeBriefingsOrThrow(1)]);
  const found = [...(paid.status === 'fulfilled' ? paid.value : []), ...(free.status === 'fulfilled' ? free.value : [])];
  // Stable sort: on the same date the paid briefing, listed first, stays first.
  const newest = found.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))[0];
  if (newest) return { status: 'stored', briefing: newest };
  return paid.status === 'rejected' || free.status === 'rejected' ? { status: 'failed' } : { status: 'empty' };
}
