/**
 * Server-side loader for the Emerging Winner Engine research queue. Reads the newest FINISHED run's
 * predictions (candidate_count set and equal to its rows) from the immutable ledger (migration 056) via
 * the anon key (RLS: read-only), every page of it. Demo-safe: with no Supabase it returns the generated
 * DEMO_QUEUE (labelled illustrative). With no run, or no run with a complete result (a run with no rows counts as unfinished), it
 * returns an EMPTY queue marked `empty` with the reason, so a page can say which; a reader that wants
 * the illustrative set (the Model Lab) reads DEMO_QUEUE itself. A failed read, of any page, is
 * `unavailable` - samples must never stand in for a run that could not be loaded.
 * The Python worker owns every number; this only reads them back.
 */
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { DEMO_QUEUE } from './demo';
import type { EmergingWinnerQueue, EmergingWinnerResult } from './types';

const SHADOW_NOTE =
  'Beta: predictions are computed and logged to an immutable ledger. The classifier now carries real ' +
  'historical backtest evidence, but results are not surfaced as truth until live calibration on ' +
  'matured ledger outcomes earns it. Research only, never advice.';

const UNAVAILABLE: EmergingWinnerQueue = {
  queue: [],
  generated_at: null,
  engine_version: '',
  demo: false,
  unavailable: true,
  note: 'The latest run could not be loaded. Reload in a minute.',
};

/** Rows per read. A run scores about 300 companies, so it takes more than one page: every page is read. */
export const PAGE = 200;
/** A run is never this long; the stop keeps a misbehaving read from looping. */
const MAX_PAGES = 50;

/** The Model Lab runs on the illustrative set, labelled as such, when there is no finished run to show. */
export function queueForLab(ew: EmergingWinnerQueue): EmergingWinnerQueue {
  return ew.empty ? DEMO_QUEUE : ew;
}

/** How many recent runs to look through for the newest finished one. */
const RUNS_TO_CHECK = 5;

type EmptyReason = NonNullable<EmergingWinnerQueue['empty']>;

/** No list to show, and why. The queue is empty: the illustrative names never stand in for a run. */
function nothingToShow(empty: EmptyReason): EmergingWinnerQueue {
  return {
    queue: [],
    generated_at: 'runAt' in empty ? empty.runAt : null,
    engine_version: '',
    demo: false,
    empty,
    note: SHADOW_NOTE,
  };
}

interface RunRow {
  id: string;
  started_at: string;
  engine_version: string;
  candidate_count: number | null;
}

export async function loadEmergingWinnerQueue(): Promise<EmergingWinnerQueue> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return DEMO_QUEUE;

  try {
    const { data: runs, error: runErr } = await supabase
      .from('emerging_winner_runs')
      .select('id, started_at, engine_version, candidate_count')
      .order('started_at', { ascending: false })
      .limit(RUNS_TO_CHECK);
    if (runErr) return UNAVAILABLE;
    if (!runs || runs.length === 0) return nothingToShow({ reason: 'no_run' });

    // The worker writes the run row first, its names in batches of 200, and candidate_count last. A run
    // is finished only when candidate_count matches the rows it holds; one still being written, or one
    // that stopped part way, is passed over for the newest finished run before it, shown with its own date.
    for (const run of runs as RunRow[]) {
      const { count, error: countErr } = await supabase
        .from('emerging_winner_predictions')
        .select('id', { count: 'exact', head: true })
        .eq('run_id', run.id);
      if (countErr || typeof count !== 'number') return UNAVAILABLE;
      // 0 rows and a count of 0 is also how a run just started, or one that died, looks: never "finished".
      if (typeof run.candidate_count !== 'number' || count !== run.candidate_count || count === 0) continue;
      const queue = await readRun(supabase, run.id);
      // One failed page, or a count that moved under the read, fails the whole read: a part of a run is never shown.
      if (!queue || queue.length !== count) return UNAVAILABLE;
      return {
        queue,
        generated_at: run.started_at,
        engine_version: run.engine_version,
        demo: false,
        note: SHADOW_NOTE,
        ...(run.id !== (runs[0] as RunRow).id ? { passedOver: { runAt: (runs[0] as RunRow).started_at } } : {}),
      };
    }
    const newest = runs[0] as RunRow;
    return nothingToShow({ reason: 'unfinished', runAt: newest.started_at });
  } catch {
    return UNAVAILABLE;
  }
}

/** Every row of one run, page by page, or null if any page fails or the read never ends. */
async function readRun(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  runId: string,
): Promise<EmergingWinnerResult[] | null> {
  const queue: EmergingWinnerResult[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data: preds, error: predErr } = await supabase
      .from('emerging_winner_predictions')
      .select('payload')
      .eq('run_id', runId)
      .order('surfaced', { ascending: false })
      .order('priority_score', { ascending: false })
      .order('id', { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (predErr || !preds) return null;
    for (const p of preds) queue.push((p as { payload: EmergingWinnerResult }).payload);
    if (preds.length < PAGE) return queue;
  }
  return null;
}
