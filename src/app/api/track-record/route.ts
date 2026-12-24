import { type NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { aggregateTrackRecord, type OutcomeRow, type TrackRecord, type TrackRecordGroup } from '@/lib/track-record';
import { flagCalibration, type FlagCalibration, type FlagRow } from '@/lib/flag-calibration';
import { countedOnce, testScore, YARDSTICK_COLUMNS, type ScoreTest } from '@/lib/score-test';
import { rateLimitShared } from '@/lib/ratelimit';
import { clientIp } from '@/lib/api/ai-guard';
import { SIGNAL_OUTCOMES_MAX_PAGES, fetchAllRows } from '@/lib/supabase/paging';
import { cacheGet, cacheSet } from '@/lib/cache';

/**
 * Public, read-only measured track record of Lyra's live signals, aggregated from real
 * signal_outcomes rows (global-read research data, no user scope). The deterministic
 * aggregation owns every number; this route only fetches rows and returns the result plus
 * the window it was measured over, so the UI can state sample size and dates honestly.
 *
 * Demo-safe: when Supabase is not configured, or no outcomes exist yet, provenance is
 * 'empty' and the UI says "not yet measured" - never a decorative win rate.
 *
 * A read that throws or comes back incomplete answers 500, never ok + empty: on this page an empty
 * record reads as "Not measured yet", which is a claim about the record, not about the database.
 */

export const dynamic = 'force-dynamic';
// An uncached read of the whole table took 4 seconds at 20,000 rows; 60 leaves room for it to grow.
export const maxDuration = 60;

// Every signal list reads this on load and the record only moves when outcomes are labelled, so a
// few minutes of the same answer beats reading the whole table each time.
// v3: the groups count each stock once in four weeks, so a v2 reply must never be read as one.
const CACHE_KEY = 'track-record:v3';
const CACHE_TTL_SECONDS = 300;

// The record is ALL-TIME, so it must be built from every row. One request cannot do that:
// PostgREST returns at most 1000 rows whatever the limit says (see lib/supabase/paging). This
// route asked for 5000, silently received 1000 of 1,587, and reported that as the whole history.

type WindowRow = OutcomeRow & FlagRow & { signal_candle_time: string | null };

const SELECT = 'symbol, signal_type, signal_status, signal_score, return_1d, return_5d, return_20d, return_60d, signal_candle_time';

/** `calibration` is left out of a reply cached before it existed: read it as missing, never as no flags. */
type Reply = TrackRecord & { window: { from: string; to: string } | null; scoreTest: ScoreTest | null; calibration?: FlagCalibration | null };

/**
 * The status groups, each stock counted once in four weeks as the test counts it. A stock is flagged every hour it
 * stays a setup, so counting flags let one stock stand for dozens. A group's dates still come from all its signals:
 * the first signal of a stretch can be four weeks old, which would make a live record look stale.
 *
 * CHANGED on 25 December 2026, after results had been seen. Until then every hourly signal counted here.
 */
function groupsCountedOnce(rows: WindowRow[]): TrackRecordGroup[] {
  const { live, setups } = countedOnce(rows);
  const dates = new Map(aggregateTrackRecord(live).groups.map(({ signalStatus, newest, oldest }) => [signalStatus, { newest, oldest }]));
  return aggregateTrackRecord(setups).groups.map((group) => ({ ...group, ...dates.get(group.signalStatus) }));
}

/** Only the one case migration 124 explains: its columns are not there yet. Any other failure is a failure. */
function yardsticksMissing(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  return (code === '42703' || code === 'PGRST204') && /(scan|index)_return_/.test(String(message ?? ''));
}

export async function GET(request: NextRequest) {
  const limited = await rateLimitShared(clientIp(request), {
    scope: 'track-record',
    capacity: 30,
    windowMs: 60_000,
  });
  if (!limited.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Rate limit exceeded.' },
      { status: 429, headers: { 'Retry-After': String(limited.retryAfterSec) } },
    );
  }

  const empty: Reply = {
    provenance: 'empty',
    totalOutcomes: 0,
    signalTypes: [],
    groups: [],
    window: null,
    scoreTest: null,
    calibration: null,
  };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ ok: true, demo: true, ...empty });

  const hit = await cacheGet<Reply>(CACHE_KEY);
  if (hit) return NextResponse.json({ ok: true, ...hit });

  try {
    // `id` breaks ties so a page boundary can never repeat or skip a row (many outcomes share a
    // candle time).
    let failure: unknown = null;
    const read = (columns: string) =>
      fetchAllRows<WindowRow>(async (from, to) => {
        const page = (await supabase
          .from('signal_outcomes')
          .select(columns)
          .order('signal_candle_time', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to)) as unknown as { data: WindowRow[] | null; error: unknown };
        if (page.error) failure = page.error;
        return page;
      }, { maxPages: SIGNAL_OUTCOMES_MAX_PAGES });
    let result = await read(`${SELECT}, ${YARDSTICK_COLUMNS}`);
    if (!result.complete && yardsticksMissing(failure)) result = await read(SELECT);
    const { rows, complete } = result;

    // Part of the history is not the history: never publish a partial aggregate as the record.
    if (!complete) return NextResponse.json({ ok: false, error: 'The track record could not be read in full.' }, { status: 500 });
    const record = aggregateTrackRecord(rows);

    // Honest window: the first/last labelled signal this aggregate covers.
    const times = rows.map((r) => r.signal_candle_time).filter((t): t is string => Boolean(t)).sort();
    const window = times.length
      ? { from: times[0].slice(0, 10), to: times[times.length - 1].slice(0, 10) }
      : null;

    const reply: Reply = { ...record, groups: groupsCountedOnce(rows), window, scoreTest: rows.length ? testScore(rows) : null, calibration: flagCalibration(rows) };

    // Only a measured record is kept: a failed or empty read is asked again next time.
    if (record.provenance === 'measured') await cacheSet(CACHE_KEY, reply, CACHE_TTL_SECONDS);
    return NextResponse.json({ ok: true, ...reply });
  } catch {
    return NextResponse.json({ ok: false, error: 'The track record could not be read.' }, { status: 500 });
  }
}
