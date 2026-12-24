import { countedHistory, type SignalHistory } from '@/lib/outcomes';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { WIN_THRESHOLD_PCT } from '@/lib/track-record';

/**
 * How past signals of each status turned out, counted in the database: how many have a 20-day result, and how many of
 * those rose by more than the cost of trading. Two counts a status and no rows, so a page can ask on every load. The
 * results are open to every reader, Look around included, so everyone gets the same true count.
 *
 * Every way a read can fail (an error, no count, a throw, no answer in time) is `unread`. It is never nought, and
 * nothing ever stands in for it.
 */
const READ_MS = 5_000;

type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

async function countStatus(supabase: Client, status: string): Promise<SignalHistory> {
  const measuredRows = () => supabase.from('signal_outcomes').select('id', { count: 'exact', head: true }).eq('signal_status', status).not('return_20d', 'is', null);
  const [measured, rose] = await Promise.all([measuredRows(), measuredRows().gt('return_20d', WIN_THRESHOLD_PCT)]);
  if (measured.error || rose.error || typeof measured.count !== 'number' || typeof rose.count !== 'number') return { state: 'unread' };
  return countedHistory(measured.count, rose.count);
}

export async function readSignalHistory(statuses: readonly string[], waitMs = READ_MS): Promise<Record<string, SignalHistory>> {
  const asked = [...new Set(statuses)];
  const all = (state: 'unread' | 'not_kept') => Object.fromEntries(asked.map((status) => [status, { state }] as const));
  if (!asked.length) return {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return all('not_kept');
    const late = new Promise<SignalHistory>((resolve) => {
      timer = setTimeout(() => resolve({ state: 'unread' }), waitMs);
    });
    const read = (status: string) => Promise.race([countStatus(supabase, status).catch((): SignalHistory => ({ state: 'unread' })), late]);
    return Object.fromEntries(await Promise.all(asked.map(async (status) => [status, await read(status)] as const)));
  } catch {
    return all('unread');
  } finally {
    clearTimeout(timer);
  }
}
