/**
 * The score's verdict in plain words: what Track Record says once the market test (src/lib/score-test.ts) has
 * an answer, whichever answer it is.
 *
 * The founder's ruling, 24 December 2026: if the score fails its market test, Lyra calls the Strong list a
 * reading list, not a reason to buy. So a fail is said as plainly as a pass, and each of the three marks has
 * one headline and the lines that make it true:
 *
 * - PASSED: ahead of both yardsticks, in rising and in falling markets. Said as a record, never a promise.
 * - NOT PASSED: the reading-list sentence first, then which comparison it lost, or which kind of market.
 * - TOO EARLY: no result is claimed either way, and the page says the score is not yet shown to beat holding.
 *
 * Pure words over the test's own result: no figure is worked out here.
 */
import { MEANINGFUL_EDGE_PCT, MIN_SPELLS_EACH_WAY, verdictWords, type FirstCounting, type MarketSide, type PassMark, type ScoreTest, type ScoreTestHorizon } from '@/lib/score-test';
import { dayWords } from '@/lib/track-record';

/** What Lyra calls the Strong list when the score has not passed. */
export const READING_LIST = 'So the Strong list is a reading list, not a reason to buy.';
/** What the page can say before there is a result either way. */
export const NOT_SHOWN_YET = 'Until it does, the score is not shown to beat simply holding.';
export const RECORD_NOT_PROMISE = 'A pass is a record of the past, not a promise.';
export const LIST_BEAT_FUND = 'The average scanned stock beat the fund too, so that lead comes from the list, not the score.';

export const VERDICT_HEADLINE: Record<PassMark, string> = {
  passed: 'The score passes its market test so far.',
  not_passed: 'The score has not passed its market test.',
  too_early: 'It is too early to say whether the score passes its market test.',
};

/** The verdict in two or three words: the first and largest thing on Track Record. */
export const VERDICT_SHORT: Record<PassMark, string> = {
  passed: 'Passed so far',
  not_passed: 'Not passed',
  too_early: 'Too early to say',
};

/**
 * What the verdict means for a reader: the ONE sentence under those words. The founder, 24 December 2026, on the
 * old nine-line notice: "why so much writing". So nothing else is written on the first view: the counting
 * rule, costs, the pass rule, gap sizes and dates are one tap down, in How the test works.
 */
export const VERDICT_SAY: Record<PassMark, string> = {
  passed: 'Strong setups have beaten the average scanned stock and a Nasdaq-100 fund, after costs.',
  not_passed: 'The Strong list is a reading list, not a reason to buy.',
  // As drawn (track-record-verdict-v3.html), the founder's yes on 24 December 2026: an untested score is no
  // more a reason to buy than a failed one.
  too_early: 'Until it passes, the Strong list is a reading list, not a reason to buy.',
};

/**
 * The one sentence when the two counts give different verdicts. The counting changed after some results had
 * been seen (24 December 2026), and Lyra-comms allowed the first count one tap down on this condition: if its
 * verdict ever differs from this one, the first view says so. Keyed by the FIRST count's mark.
 */
const AS_FIRST_COUNTED: Record<PassMark, string> = {
  passed: 'though the score passed as the test first counted setups',
  not_passed: 'though the score did not pass as the test first counted setups',
  too_early: 'though it was too early to say as the test first counted setups',
};

/**
 * The first count's own mark. Only the two marks are compared: a single row can differ between the counts
 * (the fund's did) without the verdict differing. A reply from before the test returned it carries none, and
 * then nothing is said.
 */
export function firstCountMark(test: ScoreTest): PassMark | null {
  // Lyra-data adds `passMark` to FirstCounting on claude/score-stretch-gaps; once that is on main this reads it plainly.
  return (test.firstCounting as (FirstCounting & { passMark?: PassMark }) | undefined)?.passMark ?? null;
}

/** What the verdict means, in one sentence, with the first count's verdict worked in when it differs. */
function sayOf(test: ScoreTest): string {
  const first = firstCountMark(test);
  const say = VERDICT_SAY[test.passMark];
  return first && first !== test.passMark ? `${say.replace(/\.$/, '')}, ${AS_FIRST_COUNTED[first]}.` : say;
}

export interface ScoreVerdictWords {
  passMark: PassMark;
  headline: string;
  /** One sentence to a line, the ones that matter most first. */
  lines: string[];
  /** The verdict in two or three words. */
  short: string;
  /** What it means for a reader, in one sentence. It also says when the first count's verdict differs. */
  say: string;
  /** What makes it true, one sentence to a line: which comparison, which kind of market. Never repeats `say`. */
  detail: string[];
  /** A fail is a caution; a pass and "too early" are plain. The gap itself is never coloured. */
  kind: 'info' | 'caution';
}

/** Strong setups at 20 days: the row the pass mark is read from. */
export function strongMonth(test: ScoreTest): ScoreTestHorizon | undefined {
  return test.bands.find((band) => band.signalStatus === 'strong_setup')?.horizons.find((row) => row.horizon === '20d');
}

const aheadOfBoth = (side: MarketSide | null): boolean => Boolean(side && side.scanDifferencePct > 0 && side.indexDifferencePct > 0);
const measured = (side: MarketSide | null): boolean => Boolean(side && side.spells >= MIN_SPELLS_EACH_WAY);

export function scoreVerdict(test: ScoreTest): ScoreVerdictWords {
  const { passMark } = test;
  const month = strongMonth(test);
  const scan = month?.scan ?? null;
  const index = month?.index ?? null;
  const tooEarly = passMark === 'too_early';
  // While the headline already says "too early", a comparison that is also too early would only repeat it.
  const said = [
    scan && !(tooEarly && scan.verdict === 'too_early') ? verdictWords(scan.verdict, 'the average stock Lyra scans') : null,
    index && !(tooEarly && index.verdict === 'too_early') ? verdictWords(index.verdict, 'a Nasdaq-100 fund') : null,
    // Ahead of the fund alone is not the score's doing when any scanned stock was.
    test.listBeatFund ? LIST_BEAT_FUND : null,
  ].filter((line): line is string => line !== null);

  const aheadOnBoth = scan?.verdict === 'ahead' && index?.verdict === 'ahead';
  const lines: string[] = [];
  const detail: string[] = [];

  if (passMark === 'passed') {
    detail.push('They were ahead when the Nasdaq-100 rose and when it fell.', RECORD_NOT_PROMISE);
    lines.push(...said, ...detail);
  } else if (passMark === 'not_passed') {
    detail.push(...said);
    // Ahead of both on average, and still not a pass: say which kind of market it was lost in.
    if (aheadOnBoth && month) {
      const lostIn = [!aheadOfBoth(month.rising) ? 'rose' : null, !aheadOfBoth(month.falling) ? 'fell' : null].filter((side): side is string => side !== null);
      if (lostIn.length > 0) detail.push(`But they were not ahead of both when the Nasdaq-100 ${lostIn.join(', nor when it ')}.`);
    }
    lines.push(READING_LIST, ...detail);
  } else {
    detail.push(...said);
    // Ahead of both, and waiting only on a market that has gone one way.
    if (aheadOnBoth && month && !(measured(month.rising) && measured(month.falling))) {
      detail.push('They have not yet been measured in both a rising and a falling market.');
    }
    lines.push(NOT_SHOWN_YET, ...detail);
  }

  return { passMark, headline: VERDICT_HEADLINE[passMark], lines, kind: passMark === 'not_passed' ? 'caution' : 'info', short: VERDICT_SHORT[passMark], say: sayOf(test), detail };
}

const DAY_MS = 86_400_000;

/** More than a year off, a day is said by its month: the day would be false precision. */
const roughDay = (day: string, today: string): { words: string; far: boolean } => {
  const far = Date.parse(day) - Date.parse(today) > 366 * DAY_MS;
  return { words: far ? dayWords(day).replace(/^\d+ /, '') : dayWords(day), far };
};

/** How far the test has got: the stretches measured of those it needs, and about when. */
export interface VerdictProgress {
  done: number;
  needed: number;
  /** "19 Apr 2027", or "Apr 2029" when that is more than a year off. */
  about: string;
}

/**
 * What the row of dots under "Too early to say" draws. Both counts are the test's own. Null once there is a verdict,
 * when the day has gone (it is not a promise), and on a reply from before the test returned the counts.
 */
export function verdictProgress(test: ScoreTest, today: string): VerdictProgress | null {
  const waiting = test.passMark === 'too_early' ? test.waitingOn : null;
  const done = waiting?.spells ?? 0;
  const needed = waiting?.spellsNeeded ?? 0;
  if (!waiting || done < 1 || needed <= done || waiting.enoughFrom <= today) return null;
  return { done, needed, about: roughDay(waiting.enoughFrom, today).words };
}

/**
 * When a gap would show, as a sentence. A day more than a year off is said by its month: its day would be
 * false precision. `today` is a day (YYYY-MM-DD).
 */
export function gapShowsFrom(day: string, today: string): string {
  const { words, far } = roughDay(day, today);
  return far
    ? `A gap of ${MEANINGFUL_EDGE_PCT} point would not show until about ${words}.`
    : `A gap of ${MEANINGFUL_EDGE_PCT} point would show from about ${words}.`;
}
