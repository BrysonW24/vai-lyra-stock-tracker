import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { SignalRow, SignalStatus } from '@/types/scanner';

/**
 * Scores read once a weekday, after the close, for companies outside the half-hourly scan (workers/daily_scores,
 * migration 154). Worked out from hourly prices, as the scan's stored scores and the messages are, while most screens
 * score a scanned company on daily prices: a screen that shows one of these says so, and says it is read once a day.
 * A company the scan covers keeps the scan's score, so a page never shows two.
 */
export interface DailyScore {
  symbol: string;
  companyName: string;
  score: number;
  status: SignalStatus;
  /** The exchange's own day the reading is from, "2026-12-24". */
  day: string;
  /** The last price of that day, in the listing's own currency. Missing when the row carries none. */
  close?: number;
  currency?: string;
}

/** What the price part of a research score needs from a row, whichever read it came from. */
export type MomentumRow = Pick<SignalRow, 'symbol' | 'score' | 'sample' | 'scoredDay'> & { onceADay?: boolean };

/** A long weekend and a day's miss. Older than this it is no longer called a score. */
export const DAILY_SCORE_DAYS = 6;

const COLUMNS = 'symbol, company_name, score, signal_status, session_day, close, currency';
/** PostgREST's word for a table that is not there: the migration is applied by hand, so that is "none yet". */
const NO_TABLE = 'PGRST205';

/** Every daily score still fresh, or null when they could not be read. Empty with no database, or before the first run. */
export async function readDailyScores(now = new Date()): Promise<DailyScore[] | null> {
  try {
    const client = await createSupabaseServerClient();
    if (!client) return [];
    const oldest = new Date(now.getTime() - DAILY_SCORE_DAYS * 86_400_000).toISOString().slice(0, 10);
    const rows: DailyScore[] = [];
    for (;;) {
      const { data, error } = await client
        .from('daily_scores')
        .select(COLUMNS)
        .eq('enabled', true)
        .gte('session_day', oldest)
        .order('symbol')
        .range(rows.length, rows.length + 999);
      if (error) return error.code === NO_TABLE ? [] : null;
      for (const row of data ?? []) {
        const close = Number(row.close);
        const price = row.close != null && close > 0 && row.currency ? { close, currency: row.currency } : {};
        rows.push({ symbol: row.symbol, companyName: row.company_name, score: Number(row.score), status: row.signal_status as SignalStatus, day: row.session_day, ...price });
      }
      if ((data ?? []).length < 1000) return rows;
    }
  } catch {
    return null;
  }
}

/** The scan's rows, then each daily score the scan has no row for. */
export function withDailyScores(signals: SignalRow[], daily: DailyScore[] | null): MomentumRow[] {
  const scanned = new Set(signals.filter((signal) => !signal.sample).map((signal) => signal.symbol));
  return [...signals, ...(daily ?? []).filter((row) => !scanned.has(row.symbol)).map((row) => ({ symbol: row.symbol, score: row.score, scoredDay: row.day, onceADay: true }))];
}
