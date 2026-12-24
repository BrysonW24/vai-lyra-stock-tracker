import { type NextRequest, NextResponse } from 'next/server';
import { buildLiveSignal } from '@/lib/live-signals';
import { countedHistory, formatMeasuredOutcome, historyWords, type SignalHistory } from '@/lib/outcomes';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { SIGNAL_OUTCOMES_MAX_PAGES, fetchAllRows } from '@/lib/supabase/paging';
import { rateLimitShared } from '@/lib/ratelimit';
import { MIN_SAMPLE_FOR_CONFIDENCE, WIN_THRESHOLD_PCT, dateWithAge, newestSignalDate } from '@/lib/track-record';
import { clientIp } from '@/lib/api/ai-guard';

/**
 * Per-symbol signal refresh: the deterministic engine recomputed NOW for one name,
 * plus how similar past setups actually resolved, from the labelled signal_outcomes at any
 * size. Nothing made up ever stands in for them (src/lib/outcomes.ts). Powers the SignalDrawer's
 * refetch-on-open so an explainer opened minutes after page load shows current
 * numbers, not the page-load snapshot.
 */

const SYMBOL_RE = /^[A-Z0-9.\-]{1,10}$/;
// The averages and the rate are caveated as low-confidence until the sample is comfortably large.
const LOW_CONFIDENCE_BELOW = 40;

interface OutcomeRow {
  return_20d: number | null;
  return_5d: number | null;
  signal_candle_time: string | null;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

interface PastOutcome {
  summary: string;
  /** How many results stand behind it; null when that is not known. */
  sampleSize: number | null;
  state: SignalHistory['state'];
  /** Every figure is measured. A drawer opened on an older version of the app reads this to say so. */
  source: 'live';
}

const pastOutcome = (history: SignalHistory, summary = `${historyWords(history)}.`): PastOutcome => ({
  summary,
  sampleSize: history.state === 'counted' ? history.measured : history.state === 'none' ? 0 : null,
  state: history.state,
  source: 'live',
});

/** How every labelled signal of this status turned out: the count under 20 results, the averages and the rate from 20. */
async function pastOutcomes(status: string): Promise<PastOutcome> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return pastOutcome({ state: 'not_kept' });
    // Every labelled outcome for this status - not an arbitrary 500 of them. The sentence below
    // states the sample size, so the sample has to be the whole population (see lib/supabase/paging).
    const { rows: all, complete } = await fetchAllRows<OutcomeRow>((from, to) =>
      supabase
        .from('signal_outcomes')
        .select('return_20d, return_5d, signal_candle_time')
        .eq('signal_status', status)
        .order('id', { ascending: true })
        .range(from, to),
      { maxPages: SIGNAL_OUTCOMES_MAX_PAGES },
    );
    if (!complete) return pastOutcome({ state: 'unread' });

    const rows = all.filter((r) => r.return_20d !== null);
    const returns = rows.map((r) => r.return_20d as number);
    const rose = returns.filter((r) => r > WIN_THRESHOLD_PCT).length;
    const history = countedHistory(rows.length, rose);
    const newest = newestSignalDate(rows);
    const age = newest ? ` Newest of them: ${dateWithAge(newest)}.` : '';
    const med = median(returns);
    if (med === null || rows.length < MIN_SAMPLE_FOR_CONFIDENCE) return pastOutcome(history, `${historyWords(history)}.${age}`);

    const caveat = rows.length < LOW_CONFIDENCE_BELOW ? ' Small sample - low confidence.' : '';
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const winRate = Math.round((rose / returns.length) * 100);
    return pastOutcome(history, formatMeasuredOutcome({ count: rows.length, median: med, mean, winRatePct: winRate, newestNote: age, caveat }));
  } catch {
    return pastOutcome({ state: 'unread' });
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ symbol: string }> }) {
  // Unauthenticated Yahoo-backed refresh - same abuse damping as ticker-lookup.
  const rl = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'signals', capacity: 30, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, reason: 'rate_limited' }, { status: 429 });
  }

  const { symbol: raw } = await params;
  const symbol = raw.toUpperCase().trim();
  if (!SYMBOL_RE.test(symbol)) {
    return NextResponse.json({ ok: false, reason: 'bad_symbol' }, { status: 400 });
  }

  // A switched-off symbol still returns prices, for whatever now trades under those letters.
  const supabase = await createSupabaseServerClient();
  if (supabase) {
    const { data: row } = await supabase.from('stock_tickers').select('is_active').eq('symbol', symbol).maybeSingle();
    if (row?.is_active === false) return NextResponse.json({ ok: false, reason: 'retired' });
  }

  const signal = await buildLiveSignal(symbol);
  if (!signal) {
    return NextResponse.json({ ok: false, reason: 'unavailable' });
  }

  const status = typeof signal.status === 'string' ? signal.status : 'inactive';
  const outcome = await pastOutcomes(status);

  return NextResponse.json({ ok: true, asOf: new Date().toISOString(), signal, outcome });
}
