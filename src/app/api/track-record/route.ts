import { unstable_cache } from 'next/cache';
import { after, type NextRequest, NextResponse } from 'next/server';
import { createSupabasePublicClient, createSupabaseServerClient } from '@/lib/supabase/server';
import { aggregateTrackRecord, type OutcomeRow, type TrackRecord, type TrackRecordGroup } from '@/lib/track-record';
import { STRONG_BAND_LABELS, flagCalibration, flagsBehindBands, type FlagCalibration, type FlagRow, type MeasuredFlag } from '@/lib/flag-calibration';
import { countedOnce, testScore, YARDSTICK_COLUMNS, type ScoreTest } from '@/lib/score-test';
import { picksProof, type PicksProof } from '@/lib/picks-proof';
import { rateLimitShared } from '@/lib/ratelimit';
import { clientIp } from '@/lib/api/ai-guard';
import { SIGNAL_OUTCOMES_MAX_PAGES, fetchAllRows } from '@/lib/supabase/paging';
import { cacheGet, cacheSet, sharedStoreConfigured } from '@/lib/cache';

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
 *
 * The last good answer is kept with the moment it was measured, and a reader is given it at once. Once it is five
 * minutes old the record is measured again after that reply has gone, and a measurement that fails leaves the last
 * good answer in place. It used to be kept for five minutes only, so the first reader after any quiet spell waited
 * for the whole table: 11 seconds on 25 December 2026. The nightly job asks for it once the results are in.
 *
 * A second copy is kept in the site's own cache, as the exchange rates are (aud-per-usd-read.ts), so an open never
 * waits for the whole table only because the first copy is not there. Either copy carries the moment it was measured:
 * the page shows that day, and after two days says that nothing newer has been measured (TrackRecordView.tsx).
 *
 * `?band=85 to 89` answers with the flags behind one bar of the chart. They are kept beside the record and not in it,
 * because every signal list reads the record and only a reader who opens a bar needs them.
 *
 * `proof` is every Strong idea against the fund, for Track Record's own card. It names each idea, so it is kept beside
 * the record too: the score's label reads the kept record on most pages and never needs it.
 *
 * `?mark=1` answers with the market test's verdict alone, from the kept record, for the label beside every score
 * (src/lib/score-label.ts). Home, a stock's page and the watchlist all ask it, so it never measures and never starts
 * a measurement: with nothing kept it says null, which the label reads as no pass. It has its own allowance, so a
 * run of page loads cannot use up Track Record's.
 */

export const dynamic = 'force-dynamic';
// An uncached read of the whole table took 4 seconds at 20,000 rows; 60 leaves room for it to grow.
export const maxDuration = 60;

// Every signal list reads this on load and the record only moves when outcomes are labelled, so a
// few minutes of the same answer beats reading the whole table each time.
const FRESH_MS = 5 * 60_000;
// How long the last good answer is there to be served while a new one is measured.
const KEEP_SECONDS = 30 * 86_400;
// v4: kept for 30 days with `measuredAt`. A copy of the site from before that would serve it and never measure again.
// v5: `proof` is kept with it, so no answer is served from before there was one.
const CACHE_KEY = 'track-record:v5';
// The flags behind each band, from the same measurement.
const FLAGS_KEY = `${CACHE_KEY}:flags`;
// Every Strong idea against the fund, from the same measurement.
const PROOF_KEY = `${CACHE_KEY}:proof`;
// While this is there somebody is already measuring. It ends by itself, so a failed try is made again a minute later.
const MEASURING_KEY = `${CACHE_KEY}:measuring`;
const MEASURING_SECONDS = 60;
// The second copy is measured again a minute sooner than the first, as its time starts when the measuring ends. So an
// answer five minutes old is always measured again, which the nightly job counts on.
const COPY_FRESH_SECONDS = FRESH_MS / 1000 - MEASURING_SECONDS;
// Pages of the table asked for together. One at a time, 21 pages took over five seconds.
const PAGES_AT_ONCE = 5;

// The record is ALL-TIME, so it must be built from every row. One request cannot do that:
// PostgREST returns at most 1000 rows whatever the limit says (see lib/supabase/paging). This
// route asked for 5000, silently received 1000 of 1,587, and reported that as the whole history.

type WindowRow = OutcomeRow & FlagRow & { signal_candle_time: string | null };

const SELECT = 'symbol, signal_type, signal_status, signal_score, return_1d, return_5d, return_20d, return_60d, signal_candle_time';

/** `calibration` is left out of a reply cached before it existed: read it as missing, never as no flags. */
type Reply = TrackRecord & { window: { from: string; to: string } | null; scoreTest: ScoreTest | null; calibration?: FlagCalibration | null; measuredAt?: string };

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

/** Only what migrations 121 and 124 explain: their columns are not there yet. Any other failure is a failure. */
function newColumnsMissing(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  return (code === '42703' || code === 'PGRST204') && /(scan|index)_return_|entry_price/.test(String(message ?? ''));
}

type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>> | NonNullable<ReturnType<typeof createSupabasePublicClient>>;

interface Measured {
  reply: Reply;
  flags: Record<string, MeasuredFlag[]>;
  /** Null when it could not be worked out: the page says so, and the rest of the record stands. */
  proof: PicksProof | null;
}

const keep = ({ reply, flags, proof }: Measured) =>
  Promise.all([cacheSet(CACHE_KEY, reply, KEEP_SECONDS), cacheSet(FLAGS_KEY, flags, KEEP_SECONDS), cacheSet(PROOF_KEY, proof, KEEP_SECONDS)]);

/**
 * `raised` stays null: the table of flags no longer reaches back to the first saved result, so what is left of it
 * cannot say that every idea was counted. The card then says that ideas with no saved result are missing.
 */
function proofOf(rows: WindowRow[], measuredAt: string): PicksProof | null {
  try {
    return picksProof(rows, { now: new Date(measuredAt), raised: null });
  } catch {
    console.warn('[track-record] the ideas could not be set against the fund');
    return null;
  }
}

/** The whole record from every row, kept when it is a measured one. Null when the history could not be read in full. */
async function measure(supabase: Client): Promise<Measured | null> {
  const measuredAt = new Date().toISOString();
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
    }, { maxPages: SIGNAL_OUTCOMES_MAX_PAGES, atOnce: PAGES_AT_ONCE });
  let result = await read(`${SELECT}, entry_price, ${YARDSTICK_COLUMNS}`);
  const noFundColumns = !result.complete && newColumnsMissing(failure);
  if (noFundColumns) result = await read(SELECT);
  const { rows, complete } = result;

  // Part of the history is not the history: never publish a partial aggregate as the record.
  if (!complete) return null;
  const record = aggregateTrackRecord(rows);

  // Honest window: the first/last labelled signal this aggregate covers.
  const times = rows.map((r) => r.signal_candle_time).filter((t): t is string => Boolean(t)).sort();
  const window = times.length
    ? { from: times[0].slice(0, 10), to: times[times.length - 1].slice(0, 10) }
    : null;

  const reply: Reply = { ...record, groups: groupsCountedOnce(rows), window, scoreTest: rows.length ? testScore(rows) : null, calibration: flagCalibration(rows), measuredAt };

  // With no fund figures read at all, no idea could be compared, which is not the same as none having finished.
  const measured = { reply, flags: flagsBehindBands(rows), proof: noFundColumns ? null : proofOf(rows, measuredAt) };

  // Only a measured record is kept: a failed or empty read is asked again next time.
  if (record.provenance === 'measured') await keep(measured);
  return measured;
}

/**
 * The second copy, for when the first is not there: the last good record at once, with the moment it was measured. An old one is measured again behind the reply, and a measurement that fails or finds nothing
 * leaves it in place. Measured here only when there is no copy at all, or no cache to keep one in. The copy is read by
 * everyone, so it is measured with no one's sign-in. Null and a throw mean what they do in `measure`.
 */
async function copyOrMeasured(supabase: Client): Promise<Measured | null> {
  const start = () => measure(createSupabasePublicClient() ?? supabase);
  const run: { own?: ReturnType<typeof measure> } = {};
  try {
    const copy = await unstable_cache(
      async () => {
        run.own = start();
        const measured = await run.own;
        if (measured?.reply.provenance !== 'measured') throw new Error('not a measured record, so it is not kept');
        return measured;
      },
      [CACHE_KEY, 'copy'],
      { revalidate: COPY_FRESH_SECONDS },
    )();
    // With no shared store this server keeps its own answer, which `?mark=1` reads. A shared one may hold a newer
    // record than this and only have failed to answer, so it is never written over from here.
    if (!run.own && !sharedStoreConfigured()) await keep(copy);
    return copy;
  } catch {
    return run.own ?? start();
  }
}

/**
 * Measure again behind a reply that has already gone, one at a time. It reads with no one's sign-in: the rows are
 * public, and a sign-in renewed after the reply could not be handed back to the reader's browser.
 */
async function measureAgain(): Promise<void> {
  if (await cacheGet<boolean>(MEASURING_KEY)) return;
  await cacheSet(MEASURING_KEY, true, MEASURING_SECONDS);
  try {
    const supabase = createSupabasePublicClient();
    if (supabase && !(await measure(supabase))) console.warn('[track-record] not read in full, the last answer stays');
  } catch {
    console.warn('[track-record] could not be read, the last answer stays');
  }
}

/** The verdict alone, from the kept record. It reads no table. */
async function markOnly(request: NextRequest): Promise<NextResponse> {
  const limited = await rateLimitShared(clientIp(request), { scope: 'track-record-mark', capacity: 120, windowMs: 60_000 });
  if (!limited.allowed) {
    return NextResponse.json({ ok: false, error: 'Rate limit exceeded.' }, { status: 429, headers: { 'Retry-After': String(limited.retryAfterSec) } });
  }
  const kept = await cacheGet<Reply>(CACHE_KEY);
  return NextResponse.json({ ok: true, mark: kept?.scoreTest?.passMark ?? null });
}

export async function GET(request: NextRequest) {
  if (request.nextUrl.searchParams.has('mark')) return markOnly(request);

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

  const band = request.nextUrl.searchParams.get('band');
  if (band !== null && !STRONG_BAND_LABELS.includes(band)) return NextResponse.json({ ok: false, error: 'Unknown band.' }, { status: 400 });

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
  if (!supabase) return NextResponse.json({ ok: true, demo: true, ...(band === null ? empty : { flags: [] }) });

  if (band !== null) {
    const flags = await cacheGet<Record<string, MeasuredFlag[]>>(FLAGS_KEY);
    if (flags) return NextResponse.json({ ok: true, flags: flags[band] ?? [] });
  }

  const kept = band === null ? await cacheGet<Reply>(CACHE_KEY) : null;
  if (kept) {
    // Written this way round so a missing or unreadable time counts as old.
    if (!(Date.now() - Date.parse(kept.measuredAt ?? '') < FRESH_MS)) after(measureAgain);
    return NextResponse.json({ ok: true, ...kept, proof: await cacheGet<PicksProof>(PROOF_KEY) });
  }

  try {
    const measured = await copyOrMeasured(supabase);
    if (!measured) return NextResponse.json({ ok: false, error: 'The track record could not be read in full.' }, { status: 500 });
    return NextResponse.json({ ok: true, ...(band === null ? { ...measured.reply, proof: measured.proof } : { flags: measured.flags[band] ?? [] }) });
  } catch {
    return NextResponse.json({ ok: false, error: 'The track record could not be read.' }, { status: 500 });
  }
}
