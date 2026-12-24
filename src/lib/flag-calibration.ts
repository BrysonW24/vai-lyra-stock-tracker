/**
 * Did stronger flags pay more often? The figures behind the calibration chart on /track-record.
 *
 * - THE SAME SETUPS AS THE VERDICT. A stock counts once in each four-week stretch (src/lib/score-test.ts), under the
 *   score it carried when it was first flagged there. So the Strong bands add up to the Strong setups the page tests.
 * - PAID means up by more than 0.3%, the cost of buying and selling, 20 trading days after the flag.
 * - THE AVERAGE NAME is compared flag by flag, over that flag's own days, after costs: did this flag do better than
 *   the average scanned name? The share of names that paid with no flag at all is not stored, and Lyra-comms ruled on
 *   24 Dec 2026 that this count stands in its place. Reading that share off the
 *   average name's return would be wrong: an average of many names swings less than one name does, so in a rising
 *   month it "pays" nearly every time.
 * - NOTHING IS HIDDEN FOR BEING SMALL (founder, 24 Dec 2026). Every band gives its counts in plain words at every
 *   size. `few` and `proven` say how far to trust a count; neither is ever a reason to leave one out.
 *
 * The likely range is the 95% Wilson range of a count. Flags raised in the same weeks move together, so the true
 * range is wider. That is why "proven" also asks for flags from MIN_SPELLS separate stretches.
 *
 * Pure: it only counts rows the worker already labelled.
 */
import { STRONG_SCORE, WATCH_SCORE } from '@/lib/score-bands';
import { MIN_SPELLS, ROUND_TRIP_COST_PCT, SCORE_CHANGED_ON, STRETCH_DAYS, oncePerStretch, type ScoreTestRow } from '@/lib/score-test';
import { MIN_SAMPLE_FOR_CONFIDENCE, WIN_THRESHOLD_PCT } from '@/lib/track-record';

export interface FlagRow extends ScoreTestRow {
  signal_score: number;
}

/** Trading days after the flag that every count here is over. */
export const BAND_DAYS = 20;

const DAY_MS = 86_400_000;
/** 20 trading days fit in this many calendar days, holidays included. A flag older than this with no return is not waiting. */
const WAITING_DAYS = 40;
/** Better than the average name as often as not. */
const EVEN = 50;

/** Whole numbers out of 100. */
export interface LikelyRange {
  from: number;
  to: number;
}

export interface BandCount {
  /** Flags raised, measured or not. */
  flags: number;
  /** Flags whose 20 days are up and measured. */
  measured: number;
  /** Of `measured`, how many paid. */
  paid: number;
  /** Flags whose 20 days are not up yet. The rest of the unmeasured ones have no price to measure by. */
  waiting: number;
  /** Too few to lean on. The count still shows, with no percentage beside it. */
  few: boolean;
  /** Where the true share that pays could sit. Null when nothing is measured. */
  likely: LikelyRange | null;
  /** Against the average scanned name over the same days. Null when no flag here carries it. */
  againstAverage: { measured: number; beat: number; likely: LikelyRange } | null;
}

export interface FlagBand extends BandCount {
  /** "85 to 89", in the score a flag carried when it was raised. */
  label: string;
}

/**
 * - `stronger_paid_more`: every band paid more often than the one below it.
 * - `no_help`: it did not, among the bands with enough flags to say.
 * - `cannot_tell`: too few flags to call it either way. A band with a handful never decides it alone.
 */
export type BandOrder = 'stronger_paid_more' | 'no_help' | 'cannot_tell';

export interface FlagCalibration {
  days: typeof BAND_DAYS;
  /** The first and last day (YYYY-MM-DD) a counted flag was raised. */
  from: string;
  to: string;
  /** All Strong flags together. */
  strong: BandCount;
  /** Strong flags by score, highest first. Only bands that hold a flag. */
  bands: FlagBand[];
  /** Flags that were not yet strong; null when there are none. */
  forming: FlagBand | null;
  order: BandOrder;
  /**
   * Stronger flags paid more often, no band is a handful, AND the top band is clearly better than the average name
   * on enough flags from enough separate stretches. Until then: "not proven yet". It does not test the gap between bands.
   */
  proven: boolean;
}

/** Highest first. Scores can hold decimals: 84.5 is in "80 to 84". The last one catches a Strong flag under today's cut-off, so no flag is ever dropped. */
const STRONG_BANDS = [
  { floor: 90, label: '90 and over' },
  { floor: 85, label: '85 to 89' },
  { floor: 80, label: '80 to 84' },
  { floor: STRONG_SCORE, label: `${STRONG_SCORE} to 79` },
  { floor: -Infinity, label: `Under ${STRONG_SCORE}` },
];
const FORMING_LABEL = `${WATCH_SCORE} to ${STRONG_SCORE - 1}`;

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const timeOf = (row: FlagRow) => Date.parse(row.signal_candle_time ?? '');

/** The 95% Wilson range for `hits` of `n`, out of 100. It stays sensible for a handful, where hits/n alone does not. */
export function likelyRange(hits: number, n: number): LikelyRange {
  const z = 1.96;
  const share = hits / n;
  const middle = share + (z * z) / (2 * n);
  const reach = z * Math.sqrt((share * (1 - share)) / n + (z * z) / (4 * n * n));
  const whole = 1 + (z * z) / n;
  return { from: Math.round((100 * (middle - reach)) / whole), to: Math.round((100 * (middle + reach)) / whole) };
}

function countOf(flags: FlagRow[], now: Date): BandCount {
  const measured = flags.filter((row) => isNumber(row.return_20d));
  const paid = measured.filter((row) => row.return_20d! > WIN_THRESHOLD_PCT).length;
  const compared = measured.filter((row) => isNumber(row.scan_return_20d));
  const beat = compared.filter((row) => row.return_20d! - ROUND_TRIP_COST_PCT > row.scan_return_20d!).length;
  return {
    flags: flags.length,
    measured: measured.length,
    paid,
    waiting: flags.filter((row) => !isNumber(row.return_20d) && now.getTime() - timeOf(row) <= WAITING_DAYS * DAY_MS).length,
    few: measured.length < MIN_SAMPLE_FOR_CONFIDENCE,
    likely: measured.length ? likelyRange(paid, measured.length) : null,
    againstAverage: compared.length ? { measured: compared.length, beat, likely: likelyRange(beat, compared.length) } : null,
  };
}

/** Whether each band paid more often than the next one down. Cross-multiplied, so equal shares are equal and not a rounding apart. */
const rises = (highestFirst: BandCount[]) =>
  highestFirst.every((band, i) => i === 0 || highestFirst[i - 1]!.paid * band.measured > band.paid * highestFirst[i - 1]!.measured);

function orderOf(strong: BandCount, bands: BandCount[]): BandOrder {
  const measured = bands.filter((band) => band.measured > 0);
  if (strong.few || measured.length < 2) return 'cannot_tell';
  if (rises(measured)) return 'stronger_paid_more';
  // One flag in a small band can break the order, so only bands with enough flags can say a higher score did not help.
  return rises(measured.filter((band) => !band.few)) ? 'cannot_tell' : 'no_help';
}

/** Null when no flag has been raised since the score last changed. */
export function flagCalibration(rows: readonly FlagRow[], now: Date = new Date(), restartedOn: string | null = SCORE_CHANGED_ON): FlagCalibration | null {
  // The same rows and the same first day as testScore, so both count the same setups.
  const since = restartedOn ? Date.parse(restartedOn) : -Infinity;
  // The table never stores a flag without a score. One that came back without it belongs to no band.
  const live = rows.filter((row) => row.symbol && isNumber(row.signal_score) && timeOf(row) >= since);
  if (!live.length) return null;
  const start = live.reduce((earliest, row) => Math.min(earliest, timeOf(row)), Infinity);
  const flags = oncePerStretch(live, start);
  const strongFlags = flags.filter((row) => row.signal_status === 'strong_setup');
  const formingFlags = flags.filter((row) => row.signal_status === 'watchlist_setup');

  const byLabel = new Map<string, FlagRow[]>(STRONG_BANDS.map(({ label }) => [label, []]));
  for (const row of strongFlags) byLabel.get(STRONG_BANDS.find(({ floor }) => row.signal_score >= floor)!.label)!.push(row);
  const held = [...byLabel].filter(([, inBand]) => inBand.length > 0);
  const bands = held.map(([label, inBand]) => ({ label, ...countOf(inBand, now) }));

  const strong = countOf(strongFlags, now);
  const order = orderOf(strong, bands);
  const topAt = bands.findIndex((band) => band.measured > 0);
  const topAgainst = bands[topAt]?.againstAverage ?? null;
  const topStretches = new Set((held[topAt]?.[1] ?? []).filter((row) => isNumber(row.scan_return_20d)).map((row) => Math.floor((timeOf(row) - start) / (STRETCH_DAYS * DAY_MS)))).size;
  const days = flags.map((row) => row.signal_candle_time!.slice(0, 10)).sort();
  return {
    days: BAND_DAYS,
    from: days[0]!,
    to: days.at(-1)!,
    strong,
    bands,
    forming: formingFlags.length ? { label: FORMING_LABEL, ...countOf(formingFlags, now) } : null,
    order,
    proven:
      order === 'stronger_paid_more' &&
      bands.every((band) => band.measured === 0 || !band.few) &&
      topStretches >= MIN_SPELLS &&
      topAgainst !== null &&
      topAgainst.measured >= MIN_SAMPLE_FOR_CONFIDENCE &&
      topAgainst.likely.from > EVEN,
  };
}

/** The count in plain words: "paid 6 of the 9 times". Never a percentage, so it reads the same for 9 flags and 900. */
export function paidWords({ paid, measured }: Pick<BandCount, 'paid' | 'measured'>): string {
  if (measured === 0) return `no flag is ${BAND_DAYS} trading days old yet`;
  if (measured === 1) return paid ? 'paid the one time' : 'did not pay the one time';
  return `paid ${paid} of the ${measured} times`;
}

/** The other count in plain words: "beat the average name 5 of the 9 times". Null when no flag here carries the average. */
export function beatWords({ againstAverage }: Pick<BandCount, 'againstAverage'>): string | null {
  if (!againstAverage) return null;
  const { beat, measured } = againstAverage;
  if (measured === 1) return beat ? 'beat the average name the one time' : 'did not beat the average name the one time';
  return `beat the average name ${beat} of the ${measured} times`;
}

/** What the bands say together, in one sentence. */
export function orderWords({ order, proven }: Pick<FlagCalibration, 'order' | 'proven'>): string {
  if (order === 'no_help') return 'A higher score did not help.';
  if (order === 'cannot_tell') return 'Too few flags to say whether a higher score helps.';
  // Says what was tested: the strongest band against the average name, not one band against another.
  return proven ? 'Stronger flags paid more often, and the strongest beat the average name.' : 'Stronger flags paid more often, not proven yet.';
}
