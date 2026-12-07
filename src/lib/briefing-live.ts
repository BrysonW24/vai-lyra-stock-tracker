/**
 * Server-side read of the AI briefing: the `stock_scanner_runs` rows the briefing worker writes
 * (job_name `ai_briefing`, workers/stock_scanner/ai_briefing.py), one per evening, with the
 * checked items on the row's payload. The mapping itself is in briefing.ts (client-safe); this
 * file only does the read.
 *
 * Fallback contract (same as intelligence-live.ts): unconfigured, empty, or any error degrades to
 * `source: 'none'` and an empty list - the page says there is no briefing yet rather than showing a
 * sample dressed as tonight's research.
 */
import { briefingFromRow, type Briefing, type BriefingRunRow } from '@/lib/briefing';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { loadRecentBriefings, updatesAvailable } from '@/lib/updates/store';

export interface BriefingDataset {
  briefings: Briefing[];
  /** 'live' = rows from the worker; 'none' = nothing stored yet (or unreachable). */
  source: 'live' | 'none';
}

/**
 * Both briefings Lyra publishes, newest first and one per date: the paid briefing's rows from the
 * database when it is configured, and the free briefing from the updates store (Redis - the one
 * that needs no database). A date with both keeps the paid one (it researched the web).
 */
export async function getBriefings(limit = 7): Promise<BriefingDataset> {
  const [paid, free] = await Promise.all([paidBriefings(limit), freeBriefings(limit)]);
  const seen = new Set(paid.map((briefing) => briefing.date));
  const briefings = [...paid, ...free.filter((briefing) => !seen.has(briefing.date))].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, limit);
  return { briefings, source: briefings.length > 0 ? 'live' : 'none' };
}

/** The free briefing's evenings from the updates store; an unconfigured or unreachable store is simply none. */
async function freeBriefings(limit: number): Promise<Briefing[]> {
  if (!updatesAvailable()) return [];
  try {
    const stored = await loadRecentBriefings(limit);
    return stored.map((entry) => briefingFromRow({ payload: entry.payload, finished_at: entry.publishedAt })).filter((briefing): briefing is Briefing => briefing !== null);
  } catch {
    return [];
  }
}

async function paidBriefings(limit: number): Promise<Briefing[]> {
  const none: Briefing[] = [];
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return none;
    const { data, error } = await supabase
      .from('stock_scanner_runs')
      .select('started_at, finished_at, payload')
      .eq('job_name', 'ai_briefing')
      .eq('status', 'success')
      .order('started_at', { ascending: false })
      // A "no briefing tonight" run is a success row with no items; over-fetch so `limit` is briefings.
      .limit(limit * 3);
    if (error || !data) return none;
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
  } catch {
    return none;
  }
}
