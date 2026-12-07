/**
 * Server-side loader for the Emerging Winner Engine research queue. Reads the latest run's predictions
 * from the immutable ledger (migration 056) via the anon key (RLS: read-only). Demo-safe: with no
 * Supabase, or an empty ledger, returns the generated DEMO_QUEUE (labelled illustrative). A failed read
 * is `unavailable` - samples must never stand in for a run that could not be loaded.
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
    if (!runs || runs.length === 0) return DEMO_QUEUE;

    const run = runs[0] as { id: string; started_at: string; engine_version: string };
    const { data: preds, error: predErr } = await supabase
      .from('emerging_winner_predictions')
      .select('payload')
      .eq('run_id', run.id)
      .order('surfaced', { ascending: false })
      .order('priority_score', { ascending: false })
      .limit(200);
    if (predErr) return UNAVAILABLE;
    if (!preds || preds.length === 0) return DEMO_QUEUE;

    const queue = preds.map((p) => (p as { payload: EmergingWinnerResult }).payload);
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
