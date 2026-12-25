import { type NextRequest, NextResponse } from 'next/server';
import { buildLiveSignal } from '@/lib/live-signals';
import { formatMeasuredOutcome, historyWords, type SignalHistory } from '@/lib/outcomes';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { rateLimitShared } from '@/lib/ratelimit';
import { isTickerSymbol } from '@/lib/recent-tickers';
import { readSignalHistory } from '@/lib/signal-history';
import { MIN_SAMPLE_FOR_CONFIDENCE, dateWithAge } from '@/lib/track-record';
import { clientIp } from '@/lib/api/ai-guard';

/**
 * Per-symbol signal refresh: the deterministic engine recomputed NOW for one name,
 * plus how similar past setups actually resolved, from the labelled signal_outcomes at any
 * size. Nothing made up ever stands in for them (src/lib/outcomes.ts). Powers the SignalDrawer's
 * refetch-on-open so an explainer opened minutes after page load shows current
 * numbers, not the page-load snapshot.
 */

const MAX_SYMBOL_LENGTH = 10;
// The averages and the rate are caveated as low-confidence until the sample is comfortably large.
const LOW_CONFIDENCE_BELOW = 40;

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

/** How past setups of this status turned out: the count under 20 results, the averages and the rate from 20. */
async function pastOutcomes(status: string): Promise<PastOutcome | null> {
  const history = (await readSignalHistory([status]))[status]!;
  // Not a setup now, so there are no past ones like it and the drawer shows no panel.
  if (history.state === 'not_counted') return null;
  if (history.state !== 'counted') return pastOutcome(history);
  const { measured, rose, median, mean, newest } = history;
  const newestNote = newest ? ` Newest of them: ${dateWithAge(newest)}.` : '';
  if (measured < MIN_SAMPLE_FOR_CONFIDENCE) return pastOutcome(history, `${historyWords(history)}.${newestNote}`);
  const caveat = measured < LOW_CONFIDENCE_BELOW ? ' Small sample - low confidence.' : '';
  return pastOutcome(history, formatMeasuredOutcome({ count: measured, median, mean, winRatePct: Math.round((rose / measured) * 100), newestNote, caveat }));
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ symbol: string }> }) {
  // Unauthenticated Yahoo-backed refresh - same abuse damping as ticker-lookup.
  const rl = await rateLimitShared(`ip:${clientIp(request)}`, { scope: 'signals', capacity: 30, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, reason: 'rate_limited' }, { status: 429 });
  }

  const { symbol: raw } = await params;
  const symbol = raw.toUpperCase().trim();
  if (!isTickerSymbol(symbol) || symbol.length > MAX_SYMBOL_LENGTH) {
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
