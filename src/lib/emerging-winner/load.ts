/**
 * Server-side loader for the Emerging Winner Engine research queue. Reads the latest run's predictions
 * from the immutable ledger (migration 056) via the anon key (RLS: read-only), every page of it. Demo-safe:
 * with no Supabase it returns the generated DEMO_QUEUE (labelled illustrative). With no run, or a run
 * that ranked nobody, it returns that set marked `empty` with the reason, so a page can say which. A
 * failed read, of any page, is `unavailable` - samples must never stand in for a run that could not be loaded.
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

export async function loadEmergingWinnerQueue(): Promise<EmergingWinnerQueue> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return DEMO_QUEUE;

  try {
    const { data: runs, error: runErr } = await supabase
      .from('emerging_winner_runs')
      .select('id, started_at, engine_version')
      .order('started_at', { ascending: false })
      .limit(1);
    if (runErr) return UNAVAILABLE;
    if (!runs || runs.length === 0) return { ...DEMO_QUEUE, empty: { reason: 'no_run' } };

    const run = runs[0] as { id: string; started_at: string; engine_version: string };
    // Read the whole run, page by page, so every count on the page comes from the same full list. One
    // failed page fails the whole read: a part of a run is never shown as the run.
    const queue: EmergingWinnerResult[] = [];
    let whole = false;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const { data: preds, error: predErr } = await supabase
        .from('emerging_winner_predictions')
        .select('payload')
        .eq('run_id', run.id)
        .order('surfaced', { ascending: false })
        .order('priority_score', { ascending: false })
        .order('id', { ascending: true })
        .range(page * PAGE, page * PAGE + PAGE - 1);
      if (predErr || !preds) return UNAVAILABLE;
      for (const p of preds) queue.push((p as { payload: EmergingWinnerResult }).payload);
      if (preds.length < PAGE) {
        whole = true;
        break;
      }
    }
    if (!whole) return UNAVAILABLE;
    if (queue.length === 0) {
      return { ...DEMO_QUEUE, empty: { reason: 'no_rows', runAt: run.started_at, version: run.engine_version } };
    }

    return {
      queue,
      generated_at: run.started_at,
      engine_version: run.engine_version,
      demo: false,
      note: SHADOW_NOTE,
    };
  } catch {
    return UNAVAILABLE;
  }
}
