/**
 * Does the score beat simply holding? The test behind "Against the market" on /track-record.
 *
 * The totals above it count every hourly signal, so a name that stays strong for a week is counted dozens of
 * times, and they never say what the market did meanwhile. This test fixes both:
 *
 * - ONE COUNT PER STOCK PER STRETCH. A name's first signal in a band counts once in each four-week stretch, the
 *   stretches running from the first signal in the record. Strong and Watchlist are counted apart.
 * - SAME HOURS, TWO YARDSTICKS. The nightly job stores what the average scanned name and the Nasdaq-100 returned
 *   over each setup's own window (workers/stock_scanner/outcome_baseline.py). A setup without its yardstick is not
 *   compared with it.
 * - COSTS. Acting on a setup costs a round trip and holding costs nothing, so the cost comes off the setup first,
 *   against both yardsticks.
 * - NO VERDICT ON LUCK. Setups come in bunches (one bad week makes thirty of them), so they are grouped into spells
 *   as long as the holding period, and the difference must be clear across spells. Too few spells is "too early".
 *
 * THE PASS MARK, written down on 22 December 2026, before any result was seen. Over 20 days, after costs, Strong
 * setups must be clearly ahead of BOTH yardsticks, and ahead on average both when the Nasdaq-100 rose and when it
 * fell. How much history that takes is worked out from how far setups scatter, not picked: `detectablePct` is the
 * smallest gap this many spells would show four times in five, and `enoughFrom` is when a gap of
 * MEANINGFUL_EDGE_PCT would show at the pace so far. Until then a missing edge reads "too early", never "failed".
 *
 * THE COUNTING CHANGED ONCE, on 24 December 2026 at 8:13pm Sydney, AFTER SOME RESULTS HAD BEEN SEEN. It first counted a
 * name again whenever it came back after NEW_SETUP_AFTER_DAYS out of its band. "Each stock counted once" was written
 * as the goal at 12:34pm that day. The published figures under the first counting had been seen by then, and the
 * once-per-stretch gap itself was seen that evening, shortly before this was built. So `firstCounting` keeps the first figure, and the two are always reported together. The pass
 * mark, the costs, the yardsticks and the date formula did not change.
 *
 * A COUNTING FAULT WAS FIXED on 24 December 2026, also after some results had been seen. The spells in a rising and in
 * a falling market were counted from 1 January 1970, not from the first signal as the verdict's are, so one stretch
 * could count as two: a history with a single falling stretch could pass. Both now start where the verdict starts.
 * MIN_SPELLS_EACH_WAY did not change.
 *
 * HOW A RESULT IS READ CHANGED in December 2026 (found on the 25th), also after results had been seen. The worker read a
 * result by counting hourly prices, seven to a day. A day that closes early has about four (27 November and
 * 24 December 2026), so 414 of 19,918 five-day results, 317 of 16,416 twenty-day and 1,462 of 10,877 sixty-day were
 * read from the next trading day. From the first night the new code runs, a result is read at the setup's own hour on
 * the Nth day its exchange trades (workers/stock_scanner/outcome_days.py), the setup and both yardsticks over the same
 * hours. A figure saved before that stays as saved until workers/stock_scanner/outcome_day_fix.py corrects it by hand,
 * keeping the old figure (migration 145); one whose index price for the right hours cannot be read is left as it was. Worked out
 * before any correction, correcting them all would take the Strong 20-day gap after costs from -0.08 to -0.01 against
 * the average scanned stock and from +2.58 to +2.68 against the Nasdaq-100: clear neither before nor after, so the mark
 * stays "too early". The first counting's smallest showable gap would go from 1.0006 to 0.9865, under
 * MEANINGFUL_EDGE_PCT, so its line would read "not passed". The pass mark, the costs, the yardsticks, the counting and
 * every threshold did not change.
 *
 * A TICKER THAT CHANGES HANDS, written down on 26 December 2026, before any saved row was affected. When a company is
 * bought or renamed its ticker can pass to another company (contracts/ended-listings.json holds the day). This test does
 * not look at that: it would count a setup flagged on or after the day, and a result read on or after it, as any other.
 * Checked that day against all five tickers in the file, the record held neither. The ideas card (picks-proof.ts) leaves
 * both out, so the two would stop counting the same setups once one is saved. Leaving them out here too can move the pass
 * mark, so it is decided before such a row is counted, and never after seeing which way it moves the result.
 *
 * The rows are the worker's own scores, made from HOURLY bars. Screens show a score remade from daily bars.
 *
 * Pure: it only averages rows the worker already labelled.
 */
import { HORIZONS, MIN_SAMPLE_FOR_CONFIDENCE, WIN_THRESHOLD_PCT, type Horizon } from '@/lib/track-record';

export interface ScoreTestRow {
  symbol?: string | null;
  signal_status: string;
  signal_candle_time?: string | null;
  return_1d: number | null;
  return_5d: number | null;
  return_20d: number | null;
  return_60d: number | null;
  scan_return_1d?: number | null;
  scan_return_5d?: number | null;
  scan_return_20d?: number | null;
  scan_return_60d?: number | null;
  index_return_1d?: number | null;
  index_return_5d?: number | null;
  index_return_20d?: number | null;
  index_return_60d?: number | null;
}

/** The yardstick columns, kept apart so a read can go without them until migration 124 is applied. */
export const YARDSTICK_COLUMNS = HORIZONS.flatMap((h) => [`scan_return_${h}`, `index_return_${h}`]).join(', ');

export const NEW_SETUP_AFTER_DAYS = 7;
/** Calendar days in the stretch a stock counts once in. */
export const STRETCH_DAYS = 28;
/**
 * The day (YYYY-MM-DD) the score's formula last changed, or null while it never has. Setups before it are spent and
 * the test starts again from it, so set it in the pull request that changes the formula.
 */
export const SCORE_CHANGED_ON: string | null = null;
/** A round trip, in percent: the same figure a win has to clear. */
export const ROUND_TRIP_COST_PCT = WIN_THRESHOLD_PCT;
/** Fewer spells than this cannot tell skill from one good or bad stretch. */
export const MIN_SPELLS = 6;

/** The smallest edge over 20 days worth acting on: about three round trips. */
export const MEANINGFUL_EDGE_PCT = 1;
/** Spells needed on each side of the market before "in rising and falling markets" can be said. */
export const MIN_SPELLS_EACH_WAY = 2;
/** Added to the 95% line so a gap of that size would show four times in five. */
const POWER_80 = 0.84;

/** Calendar days a spell lasts: at least a week, and never shorter than the holding period. */
const SPELL_DAYS: Record<Horizon, number> = { '1d': 7, '5d': 7, '20d': 28, '60d': 84 };

const DAY_MS = 86_400_000;

export type ScoreVerdict = 'ahead' | 'behind' | 'no_clear_difference' | 'too_early';

export interface YardstickComparison {
  /** Setups that carry both their own return and this yardstick. */
  n: number;
  /** Average return of those setups, in percent, before costs. */
  setupPct: number;
  /** Average return of the yardstick over the same hours. */
  yardstickPct: number;
  /** Setup minus yardstick, after costs. */
  differencePct: number;
  spells: number;
  verdict: ScoreVerdict;
  /** The smallest gap, in points, this much history could show. Null while there is under two spells to judge scatter by. */
  detectablePct: number | null;
  /** The day (YYYY-MM-DD) there would be enough history to show MEANINGFUL_EDGE_PCT; null when there already is, or it cannot be judged. */
  enoughFrom: string | null;
  /** How many spells that day needs in all, counted with `spells`. Null when `enoughFrom` is; absent on a reply kept from before it was returned. */
  spellsNeeded?: number | null;
}

/** Average gap, after costs, while the Nasdaq-100 rose or fell over the setup's own window. */
export interface MarketSide {
  n: number;
  spells: number;
  scanDifferencePct: number;
  indexDifferencePct: number;
}

export type PassMark = 'passed' | 'not_passed' | 'too_early';

/** One four-week stretch: how many setups in it carry the scan yardstick, and their average gap to it after costs. */
export interface StretchGap {
  /** The stretch's first day, YYYY-MM-DD. */
  from: string;
  n: number;
  differencePct: number;
}

export interface ScoreTestHorizon {
  horizon: Horizon;
  scan: YardstickComparison | null;
  index: YardstickComparison | null;
  rising: MarketSide | null;
  falling: MarketSide | null;
  /** Strong setups at 20 days only: the gap to the average scanned stock in each stretch, oldest first. */
  stretches?: StretchGap[];
}

export interface ScoreTestBand {
  signalStatus: string;
  /** Setups counted once each, measured or not. */
  setups: number;
  horizons: ScoreTestHorizon[];
}

/** The comparison a verdict is still waiting on, and what its history can show so far. */
export interface WaitingOn {
  yardstick: 'scan' | 'index';
  /** The smallest gap, in points, the history so far could show. */
  detectablePct: number;
  /** The day (YYYY-MM-DD) a gap of MEANINGFUL_EDGE_PCT would show. */
  enoughFrom: string;
  /** The stretches measured, and how many it needs by that day. Absent on a reply kept from before they were returned. */
  spells?: number;
  spellsNeeded?: number;
}

/** Strong setups over 20 days as the test first counted them: once per setup, not once per stretch. */
export interface FirstCounting {
  setups: number;
  scan: YardstickComparison | null;
  index: YardstickComparison | null;
  /** The pass mark this counting would give. When it differs from the test's own, the page must say so first. */
  passMark?: PassMark;
}

export interface ScoreTest {
  /** The bars the tested score was made from. This and the three below are absent from an empty or older cached reply. */
  basis?: 'hourly';
  /** The day (YYYY-MM-DD) of the first setup counted. */
  startedOn?: string;
  /** The day the test last started again because the score changed; null when it never has. */
  restartedOn?: string | null;
  firstCounting?: FirstCounting;
  bands: ScoreTestBand[];
  passMark: PassMark;
  /** While the mark is "too early": the comparison that cannot be told yet, the later one when both wait. */
  waitingOn: WaitingOn | null;
  /** The average scanned stock beat the fund over the same setups, so a lead over the fund alone is the list's. */
  listBeatFund: boolean;
}

const timeOf = (row: ScoreTestRow): number => Date.parse(row.signal_candle_time ?? '');

/** Each name's first signal in a band, until it has been out of that band for a week. Oldest first. */
export function oncePerSetup<T extends ScoreTestRow>(rows: readonly T[]): T[] {
  const dated = rows.filter((row) => row.symbol && Number.isFinite(timeOf(row))).sort((a, b) => timeOf(a) - timeOf(b));
  const lastSeen = new Map<string, number>();
  const kept: T[] = [];
  for (const row of dated) {
    const key = `${row.symbol}|${row.signal_status}`;
    const at = timeOf(row);
    const last = lastSeen.get(key);
    if (last === undefined || at - last > NEW_SETUP_AFTER_DAYS * DAY_MS) kept.push(row);
    lastSeen.set(key, at);
  }
  return kept;
}

/** Each name's first signal in a band in each four-week stretch, the stretches counted from `from`. Oldest first. */
export function oncePerStretch<T extends ScoreTestRow>(rows: readonly T[], from: number): T[] {
  const dated = rows.filter((row) => row.symbol && Number.isFinite(timeOf(row))).sort((a, b) => timeOf(a) - timeOf(b));
  const first = new Map<string, T>();
  for (const row of dated) {
    const key = `${row.symbol}|${row.signal_status}|${Math.floor((timeOf(row) - from) / (STRETCH_DAYS * DAY_MS))}`;
    if (!first.has(key)) first.set(key, row);
  }
  return [...first.values()];
}

/**
 * The rows every count of setups starts from: signals since the score last changed (`live`), the first of them
 * (`from`, where the stretches start), and each stock once a stretch (`setups`). The test and the Track Record's
 * status groups both read this, so they can never count differently.
 */
export function countedOnce<T extends ScoreTestRow>(rows: readonly T[], restartedOn: string | null = SCORE_CHANGED_ON): { live: T[]; from: number; setups: T[] } {
  const since = restartedOn ? Date.parse(restartedOn) : -Infinity;
  const live = rows.filter((row) => row.symbol && timeOf(row) >= since);
  const from = live.reduce((earliest, row) => Math.min(earliest, timeOf(row)), Infinity);
  return { live, from, setups: oncePerStretch(live, from) };
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

type Judgement = Pick<YardstickComparison, 'spells' | 'verdict' | 'detectablePct' | 'enoughFrom' | 'spellsNeeded'>;

/** Whether the average difference is clear of zero once setups from the same spell are treated as one stretch. Spells run from `from`, or from the first difference. */
function judge(differences: Array<{ at: number; value: number }>, horizon: Horizon, from?: number): Judgement {
  const spellMs = SPELL_DAYS[horizon] * DAY_MS;
  const first = from ?? Math.min(...differences.map((d) => d.at));
  const average = mean(differences.map((d) => d.value));
  const strayBySpell = new Map<number, number>();
  for (const { at, value } of differences) {
    const spell = Math.floor((at - first) / spellMs);
    strayBySpell.set(spell, (strayBySpell.get(spell) ?? 0) + (value - average));
  }
  const spells = strayBySpell.size;
  if (spells < 2) return { spells, verdict: 'too_early', detectablePct: null, enoughFrom: null, spellsNeeded: null };
  const squares = [...strayBySpell.values()].reduce((sum, stray) => sum + stray * stray, 0);
  const error = Math.sqrt((squares * spells) / (spells - 1)) / differences.length;
  // Close to the 95% line of Student's t for this many spells: stricter when there are few.
  const line = 1.96 + 3 / (spells - 1);
  const detectablePct = (line + POWER_80) * error;
  // Scatter shrinks with the square root of the spells, so the history needed grows with the square of the shortfall.
  const spellsNeeded = Math.max(MIN_SPELLS, Math.ceil(spells * (detectablePct / MEANINGFUL_EDGE_PCT) ** 2));
  // A setup in the last spell needed still has to run its holding period before it can be counted.
  const enoughFrom = spellsNeeded > spells ? new Date(first + (spellsNeeded + 1) * spellMs).toISOString().slice(0, 10) : null;
  let verdict: ScoreVerdict = 'no_clear_difference';
  if (differences.length < MIN_SAMPLE_FOR_CONFIDENCE || spells < MIN_SPELLS) verdict = 'too_early';
  else if (Math.abs(average) > line * error) verdict = average > 0 ? 'ahead' : 'behind';
  return { spells, verdict, detectablePct, enoughFrom, spellsNeeded: enoughFrom ? spellsNeeded : null };
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function compare(setups: ScoreTestRow[], horizon: Horizon, yardstick: 'scan' | 'index', from?: number): YardstickComparison | null {
  const pairs: Array<{ at: number; setup: number; held: number; value: number }> = [];
  for (const row of setups) {
    const setup = row[`return_${horizon}`];
    const held = row[`${yardstick}_return_${horizon}`];
    if (isNumber(setup) && isNumber(held)) pairs.push({ at: timeOf(row), setup, held, value: setup - ROUND_TRIP_COST_PCT - held });
  }
  if (pairs.length === 0) return null;
  return {
    n: pairs.length,
    setupPct: mean(pairs.map((p) => p.setup)),
    yardstickPct: mean(pairs.map((p) => p.held)),
    differencePct: mean(pairs.map((p) => p.value)),
    ...judge(pairs, horizon, from),
  };
}

/** The scan gap one stretch at a time, on the same setups and stretches as the verdict, so the two cannot disagree. */
function stretchGaps(setups: ScoreTestRow[], from: number): StretchGap[] {
  const byStretch = new Map<number, number[]>();
  for (const row of setups) {
    if (!isNumber(row.return_20d) || !isNumber(row.scan_return_20d)) continue;
    const stretch = Math.floor((timeOf(row) - from) / (STRETCH_DAYS * DAY_MS));
    byStretch.set(stretch, [...(byStretch.get(stretch) ?? []), row.return_20d - ROUND_TRIP_COST_PCT - row.scan_return_20d]);
  }
  return [...byStretch.entries()]
    .sort(([a], [b]) => a - b)
    .map(([stretch, gaps]) => ({ from: new Date(from + stretch * STRETCH_DAYS * DAY_MS).toISOString().slice(0, 10), n: gaps.length, differencePct: mean(gaps) }));
}

/** The setups whose market rose, or fell, while they ran. Spells run from `from`, the same start as the verdict's. */
function marketSide(setups: ScoreTestRow[], horizon: Horizon, rose: boolean, from: number): MarketSide | null {
  const gaps: Array<{ at: number; scan: number; index: number }> = [];
  for (const row of setups) {
    const setup = row[`return_${horizon}`];
    const scan = row[`scan_return_${horizon}`];
    const index = row[`index_return_${horizon}`];
    if (!isNumber(setup) || !isNumber(scan) || !isNumber(index) || index > 0 !== rose) continue;
    const kept = setup - ROUND_TRIP_COST_PCT;
    gaps.push({ at: timeOf(row), scan: kept - scan, index: kept - index });
  }
  if (gaps.length === 0) return null;
  const spellMs = SPELL_DAYS[horizon] * DAY_MS;
  return {
    n: gaps.length,
    spells: new Set(gaps.map((gap) => Math.floor((gap.at - from) / spellMs))).size,
    scanDifferencePct: mean(gaps.map((gap) => gap.scan)),
    indexDifferencePct: mean(gaps.map((gap) => gap.index)),
  };
}

/** A comparison is settled when it is clearly ahead, or when a gap worth having would have shown by now. */
const canTell = (c: YardstickComparison) => c.verdict === 'ahead' || (c.verdict === 'no_clear_difference' && c.enoughFrom === null);

/** What a "too early" mark waits on. A comparison that is already clear is never the one named. */
function waitingOnOf(month: ScoreTestHorizon | undefined): WaitingOn | null {
  const waiting: WaitingOn[] = [];
  for (const yardstick of ['scan', 'index'] as const) {
    const c = month?.[yardstick];
    if (c && !canTell(c) && c.verdict !== 'behind' && c.enoughFrom && c.detectablePct !== null) waiting.push({ yardstick, detectablePct: c.detectablePct, enoughFrom: c.enoughFrom, spells: c.spells, ...(c.spellsNeeded ? { spellsNeeded: c.spellsNeeded } : {}) });
  }
  return waiting.sort((a, b) => b.enoughFrom.localeCompare(a.enoughFrom))[0] ?? null;
}

/** The pass mark in the header, read from Strong setups at 20 days. */
function markOf(month: ScoreTestHorizon | undefined): PassMark {
  if (!month?.scan || !month.index) return 'too_early';
  const { scan, index, rising, falling } = month;
  if (scan.verdict === 'behind' || index.verdict === 'behind') return 'not_passed';
  if (!canTell(scan) || !canTell(index)) return 'too_early';
  if (scan.verdict !== 'ahead' || index.verdict !== 'ahead') return 'not_passed';
  if (!rising || !falling || rising.spells < MIN_SPELLS_EACH_WAY || falling.spells < MIN_SPELLS_EACH_WAY) return 'too_early';
  const ahead = (side: MarketSide) => side.scanDifferencePct > 0 && side.indexDifferencePct > 0;
  return ahead(rising) && ahead(falling) ? 'passed' : 'not_passed';
}

export function testScore(rows: readonly ScoreTestRow[], restartedOn: string | null = SCORE_CHANGED_ON): ScoreTest {
  const { live, from, setups: counted } = countedOnce(rows, restartedOn);
  if (!live.length) return { bands: [], passMark: 'too_early', waitingOn: null, listBeatFund: false };
  const byBand = new Map<string, ScoreTestRow[]>();
  for (const row of counted) byBand.set(row.signal_status, [...(byBand.get(row.signal_status) ?? []), row]);
  const bands = [...byBand.entries()]
    .map(([signalStatus, setups]) => ({
      signalStatus,
      setups: setups.length,
      horizons: HORIZONS.map((horizon) => ({ horizon, scan: compare(setups, horizon, 'scan', from), index: compare(setups, horizon, 'index', from), rising: marketSide(setups, horizon, true, from), falling: marketSide(setups, horizon, false, from), ...(signalStatus === 'strong_setup' && horizon === '20d' ? { stretches: stretchGaps(setups, from) } : {}) })),
    }))
    .sort((a, b) => a.signalStatus.localeCompare(b.signalStatus));
  const month = bands.find((band) => band.signalStatus === 'strong_setup')?.horizons.find((row) => row.horizon === '20d');
  const passMark = markOf(month);
  const listBeatFund = Boolean(month?.scan && month.index && month.index.verdict === 'ahead' && month.scan.verdict !== 'ahead' && month.scan.yardstickPct > month.index.yardstickPct);
  const asFirstCounted = oncePerSetup(live.filter((row) => row.signal_status === 'strong_setup'));
  const firstMonth: ScoreTestHorizon = {
    horizon: '20d',
    scan: compare(asFirstCounted, '20d', 'scan'),
    index: compare(asFirstCounted, '20d', 'index'),
    rising: marketSide(asFirstCounted, '20d', true, from),
    falling: marketSide(asFirstCounted, '20d', false, from),
  };
  return {
    basis: 'hourly',
    startedOn: new Date(from).toISOString().slice(0, 10),
    restartedOn,
    firstCounting: { setups: asFirstCounted.length, scan: firstMonth.scan, index: firstMonth.index, passMark: markOf(firstMonth) },
    bands,
    passMark,
    waitingOn: passMark === 'too_early' ? waitingOnOf(month) : null,
    listBeatFund,
  };
}

/** The result in one plain sentence, for the 20-day row the page leads with. */
export function verdictWords(verdict: ScoreVerdict, against: string): string {
  switch (verdict) {
    case 'ahead':
      return `So far Strong setups have done better than ${against}.`;
    case 'behind':
      return `So far Strong setups have done worse than ${against}.`;
    case 'no_clear_difference':
      return `So far there is no clear difference between Strong setups and ${against}.`;
    case 'too_early':
      return `It is too early to say whether Strong setups do better than ${against}.`;
  }
}
