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
 * WHAT THE BANDS SAY TOGETHER is ruled by Lyra-comms (24 Dec 2026), before anyone had seen a real figure: the highest
 * band against the lowest, by the likely range of the difference between them. Two separate ranges that overlap would
 * be too strict a test. The bands between are shown and not judged.
 *
 * Pure: it only counts rows the worker already labelled.
 */
import { STRONG_SCORE, WATCH_SCORE } from '@/lib/score-bands';
import { MIN_SPELLS, ROUND_TRIP_COST_PCT, SCORE_CHANGED_ON, STRETCH_DAYS, oncePerStretch, type ScoreTestRow } from '@/lib/score-test';
import { MIN_SAMPLE_FOR_CONFIDENCE, WIN_THRESHOLD_PCT } from '@/lib/track-record';

export interface FlagRow extends ScoreTestRow {
  signal_score: number;
  /** The price when it was flagged. Rows from before 21 August 2026 were stored without it. */
  entry_price?: number | null;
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
 * The highest band with a result against the lowest one.
 * - `stronger_paid_more`: the likely range of the difference is above nought.
 * - `stronger_paid_less`: it is below nought.
 * - `no_clear_difference`: it takes in nought, or one flag going the other way would make it.
 * - `cannot_tell`: too few Strong flags in all, or results in one band only.
 */
export type BandOrder = 'stronger_paid_more' | 'stronger_paid_less' | 'no_clear_difference' | 'cannot_tell';

/** The middle one of a set of gaps, in points, and how many it is the middle of. */
export interface MiddleGap {
  n: number;
  points: number;
}

/** What the chart draws: Strong flags against the average name, over each flag's own days, after costs. */
export interface AgainstAverage {
  /** As `order`, but for beating the average name, and only between bands with enough flags to draw. */
  order: BandOrder;
  /** Many flags in every band, and all of them level: a higher score has not helped. */
  level: boolean;
  /** How far ahead the flags that beat the average finished, and how far behind the rest. Null with too few. */
  ahead: MiddleGap | null;
  behind: MiddleGap | null;
  /** The highest band compared, when most of its flags lost money after costs. Beating the average can still be a loss. */
  topLost: { label: string; lost: number; measured: number } | null;
}

/** One measured Strong flag, as the list behind a band shows it. Returns are percents, before costs. */
export interface MeasuredFlag {
  symbol: string;
  /** YYYY-MM-DD */
  day: string;
  price: number | null;
  returnPct: number;
  averagePct: number;
}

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
  /** Left out of a reply kept from before the chart was drawn. */
  against?: AgainstAverage;
  /**
   * Stronger flags paid more often, no band is a handful, AND the top band is clearly better than the average name
   * on enough flags from enough separate stretches. Until then: "not proven yet". A clear gap alone is never proof.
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

/** The 95% Wilson range for `hits` of `n`, as shares of 1. It stays sensible for a handful, where hits/n alone does not. */
function shareRange(hits: number, n: number): LikelyRange {
  const z = 1.96;
  const share = hits / n;
  const middle = share + (z * z) / (2 * n);
  const reach = z * Math.sqrt((share * (1 - share)) / n + (z * z) / (4 * n * n));
  const whole = 1 + (z * z) / n;
  return { from: (middle - reach) / whole, to: (middle + reach) / whole };
}

/** The same range in whole numbers out of 100, or out of `of` when the range is wanted in flags. */
export function likelyRange(hits: number, n: number, of = 100): LikelyRange {
  const { from, to } = shareRange(hits, n);
  return { from: Math.round(of * from), to: Math.round(of * to) };
}

type Paid = Pick<BandCount, 'paid' | 'measured'>;

/**
 * The 95% range for how much more often `a` paid than `b`, out of 100 and not rounded, so nought is exactly nought.
 * Newcombe's method (1998, his number 10): it is built from the two Wilson ranges, so it holds for small bands too.
 */
export function differenceRange(a: Paid, b: Paid): LikelyRange {
  const [shareA, shareB] = [a.paid / a.measured, b.paid / b.measured];
  const [rangeA, rangeB] = [shareRange(a.paid, a.measured), shareRange(b.paid, b.measured)];
  const gap = shareA - shareB;
  return {
    from: 100 * (gap - Math.hypot(shareA - rangeA.from, rangeB.to - shareB)),
    to: 100 * (gap + Math.hypot(rangeA.to - shareA, shareB - rangeB.from)),
  };
}

/** How far a flag finished from the average name over its own days, after costs. Null when either is not measured. */
function gapOf(row: FlagRow): number | null {
  return isNumber(row.return_20d) && isNumber(row.scan_return_20d) ? row.return_20d - ROUND_TRIP_COST_PCT - row.scan_return_20d : null;
}

function countOf(flags: FlagRow[], now: Date): BandCount {
  const measured = flags.filter((row) => isNumber(row.return_20d));
  const paid = measured.filter((row) => row.return_20d! > WIN_THRESHOLD_PCT).length;
  const compared = measured.filter((row) => isNumber(row.scan_return_20d));
  const beat = compared.filter((row) => gapOf(row)! > 0).length;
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

/** `a` paid more often than `b`, and still would have if any one flag had gone the other way. So one flag never decides it. */
function clearlyMore(a: Paid, b: Paid): boolean {
  const above = (x: Paid, y: Paid) => differenceRange(x, y).from > 0;
  return above(a, b) && above({ ...a, paid: a.paid - 1 }, b) && above(a, { ...b, paid: b.paid + 1 });
}

/** Whether each band paid more often than the next one down. Cross-multiplied, so equal shares are equal and not a rounding apart. */
const rises = (highestFirst: Paid[]) =>
  highestFirst.every((band, i) => i === 0 || highestFirst[i - 1]!.paid * band.measured > band.paid * highestFirst[i - 1]!.measured);

function orderOf(strong: BandCount, bands: BandCount[]): BandOrder {
  const measured = bands.filter((band) => band.measured > 0);
  if (strong.few || measured.length < 2) return 'cannot_tell';
  const [top, bottom] = [measured[0]!, measured.at(-1)!];
  if (clearlyMore(top, bottom)) return 'stronger_paid_more';
  return clearlyMore(bottom, top) ? 'stronger_paid_less' : 'no_clear_difference';
}

function middleOf(gaps: number[]): MiddleGap | null {
  if (gaps.length < MIN_SAMPLE_FOR_CONFIDENCE) return null;
  const sorted = [...gaps].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return { n: sorted.length, points: sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2 };
}

/** Every band this narrow, and all of them this close, is many flags saying the same thing. Both out of 100. */
const LEVEL_RANGE = 20;
const LEVEL_GAP = 3;

/** The chart's own comparison. The bars show how often a flag beat the average name, so its sentence is about that too. */
function againstAverage(strongFlags: FlagRow[], bands: FlagBand[]): AgainstAverage {
  const gaps = strongFlags.map(gapOf).filter(isNumber);
  // A band too small to draw is too small to compare.
  const drawn = bands.flatMap(({ label, againstAverage: of }) => (of && of.measured >= MIN_SAMPLE_FOR_CONFIDENCE ? [{ label, paid: of.beat, measured: of.measured }] : []));
  const [top, bottom] = [drawn[0], drawn.at(-1)];
  const shares = drawn.map(({ paid, measured }) => (100 * paid) / measured);
  const lost = strongFlags.filter((row) => gapOf(row) !== null && bandOf(row) === top?.label && row.return_20d! < ROUND_TRIP_COST_PCT).length;
  let order: BandOrder = 'cannot_tell';
  if (top && bottom && drawn.length > 1) {
    if (clearlyMore(top, bottom) && rises(drawn)) order = 'stronger_paid_more';
    else order = clearlyMore(bottom, top) ? 'stronger_paid_less' : 'no_clear_difference';
  }
  return {
    order,
    level:
      order === 'no_clear_difference' &&
      drawn.every(({ paid, measured }) => 100 * (shareRange(paid, measured).to - shareRange(paid, measured).from) < LEVEL_RANGE) &&
      Math.max(...shares) - Math.min(...shares) < LEVEL_GAP,
    ahead: middleOf(gaps.filter((gap) => gap > 0)),
    behind: middleOf(gaps.filter((gap) => gap <= 0)),
    topLost: top && lost > top.measured / 2 ? { label: top.label, lost, measured: top.measured } : null,
  };
}

const bandOf = (row: FlagRow): string => STRONG_BANDS.find(({ floor }) => row.signal_score >= floor)!.label;
export const STRONG_BAND_LABELS: readonly string[] = STRONG_BANDS.map(({ label }) => label);

/** The flags every count here is made from: the same rows and the same first day as testScore, so both count the same setups. */
function countedFlags(rows: readonly FlagRow[], restartedOn: string | null): { flags: FlagRow[]; start: number } {
  const since = restartedOn ? Date.parse(restartedOn) : -Infinity;
  // The table never stores a flag without a score. One that came back without it belongs to no band.
  const live = rows.filter((row) => row.symbol && isNumber(row.signal_score) && timeOf(row) >= since);
  const start = live.reduce((earliest, row) => Math.min(earliest, timeOf(row)), Infinity);
  return { flags: live.length ? oncePerStretch(live, start) : [], start };
}

const toHundredths = (value: number) => Math.round(value * 100) / 100;

/** The flags behind each Strong band's count against the average name, newest first. Each list is as long as that count. */
export function flagsBehindBands(rows: readonly FlagRow[], restartedOn: string | null = SCORE_CHANGED_ON): Record<string, MeasuredFlag[]> {
  const behind: Record<string, MeasuredFlag[]> = {};
  const measured = countedFlags(rows, restartedOn).flags.filter((row) => row.signal_status === 'strong_setup' && gapOf(row) !== null);
  for (const row of measured.sort((a, b) => timeOf(b) - timeOf(a) || a.symbol!.localeCompare(b.symbol!))) {
    (behind[bandOf(row)] ??= []).push({
      symbol: row.symbol!,
      day: row.signal_candle_time!.slice(0, 10),
      price: isNumber(row.entry_price) ? row.entry_price : null,
      returnPct: toHundredths(row.return_20d!),
      averagePct: toHundredths(row.scan_return_20d!),
    });
  }
  return behind;
}

/** Null when no flag has been raised since the score last changed. */
export function flagCalibration(rows: readonly FlagRow[], now: Date = new Date(), restartedOn: string | null = SCORE_CHANGED_ON): FlagCalibration | null {
  const { flags, start } = countedFlags(rows, restartedOn);
  if (!flags.length) return null;
  const strongFlags = flags.filter((row) => row.signal_status === 'strong_setup');
  const formingFlags = flags.filter((row) => row.signal_status === 'watchlist_setup');

  const byLabel = new Map<string, FlagRow[]>(STRONG_BANDS.map(({ label }) => [label, []]));
  for (const row of strongFlags) byLabel.get(bandOf(row))!.push(row);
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
    against: againstAverage(strongFlags, bands),
    proven:
      order === 'stronger_paid_more' &&
      // The order looks at the top and bottom bands only. Proven asks it of every band on the way down.
      rises(bands.filter((band) => band.measured > 0)) &&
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
  if (order === 'stronger_paid_less') return 'Stronger flags paid less often.';
  if (order === 'no_clear_difference') return 'No clear difference between the bands yet.';
  if (order === 'cannot_tell') return 'Too few flags to say whether a higher score helps.';
  // A clear gap that is not proven says so. Proven names what else was tested: the strongest band against the average name.
  return proven ? 'Stronger flags paid more often, and the strongest beat the average name.' : 'Stronger flags paid more often, not proven yet.';
}

/**
 * The sentence that closes the chart. It follows the counts against the average name, never the other count.
 * `passed` is the page's own verdict: until the score passes its market test, a lead here is "not proven yet".
 */
export function againstWords({ against, proven }: Pick<FlagCalibration, 'against' | 'proven'>, passed: boolean): string {
  switch (against?.order) {
    case 'stronger_paid_more':
      return proven && passed ? 'Stronger flags beat the average more often.' : 'Stronger flags beat the average more often, not proven yet.';
    case 'stronger_paid_less':
      return 'Stronger flags beat the average less often.';
    case 'no_clear_difference':
      return against.level ? 'A higher score has not helped.' : 'No clear difference between the bands yet.';
    default:
      return 'Too few to compare the bands.';
  }
}

/** Said under a lead, when beating the average still meant losing money for most of the strongest flags. */
export function stillLostWords(against: AgainstAverage): string | null {
  const top = against.topLost;
  if (against.order !== 'stronger_paid_more' || !top) return null;
  return `${top.lost.toLocaleString('en-US')} of the ${top.measured.toLocaleString('en-US')} flags scored ${top.label} still lost money after costs.`;
}
