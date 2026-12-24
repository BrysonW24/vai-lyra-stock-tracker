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
import { MEANINGFUL_EDGE_PCT, MIN_SPELLS_EACH_WAY, verdictWords, type MarketSide, type PassMark, type ScoreTest, type ScoreTestHorizon, type ScoreVerdict, type YardstickComparison } from '@/lib/score-test';
import { MIN_SAMPLE_FOR_CONFIDENCE, dayWords } from '@/lib/track-record';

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

/** What the verdict means for a reader, in one sentence under those words. */
export const VERDICT_SAY: Record<PassMark, string> = {
  passed: 'Strong setups have beaten the average scanned stock and a Nasdaq-100 fund, after costs.',
  not_passed: 'The Strong list is a reading list, not a reason to buy.',
  // As drawn (track-record-verdict-v3.html). The founder's ruling covers a fail; whether the same words hold
  // while it is too early is his to say. If not: 'The score is not yet shown to beat the average scanned stock.'
  too_early: 'Until it passes, the Strong list is a reading list, not a reason to buy.',
};

export interface ScoreVerdictWords {
  passMark: PassMark;
  headline: string;
  /** One sentence to a line, the ones that matter most first. */
  lines: string[];
  /** The verdict in two or three words. */
  short: string;
  /** What it means for a reader, in one sentence. */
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

  return { passMark, headline: VERDICT_HEADLINE[passMark], lines, kind: passMark === 'not_passed' ? 'caution' : 'info', short: VERDICT_SHORT[passMark], say: VERDICT_SAY[passMark], detail };
}

const SCAN = 'the average scanned stock';
const FUND = 'a Nasdaq-100 fund';

/** A comparison's result as a few words, for the small lines under the verdict. */
const SHORT_RESULT: Record<ScoreVerdict, (against: string) => string> = {
  ahead: (against) => `ahead of ${against}`,
  behind: (against) => `behind ${against}`,
  no_clear_difference: (against) => `no clear gap over ${against}`,
  too_early: (against) => `too early to tell against ${against}`,
};

/** A comparison with enough setups to read; under that it is a count, not a result. */
const readable = (result: YardstickComparison | null): YardstickComparison | null => (result && result.n >= MIN_SAMPLE_FOR_CONFIDENCE ? result : null);
const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);
const stretches = (n: number, more = ''): string => `${n} four-week stretch${n === 1 ? '' : 'es'}${more}`;
const DAY_MS = 86_400_000;

/** A day more than a year off is said by its month: its day would be false precision. */
function gapShowsFrom(day: string, today: string): string {
  const far = Date.parse(day) - Date.parse(today) > 366 * DAY_MS;
  return far
    ? `A gap of ${MEANINGFUL_EDGE_PCT} point would not show until about ${dayWords(day).replace(/^\d+ /, '')}.`
    : `A gap of ${MEANINGFUL_EDGE_PCT} point would show from about ${dayWords(day)}.`;
}

/**
 * The small lines under the verdict: what it rests on, a sentence each, the shortest true account. The full
 * sentences stay one tap down, in How the test works. `today` is a day (YYYY-MM-DD): a date already gone is
 * not a promise, so it is left out.
 */
export function verdictNote(test: ScoreTest, today: string): string[] {
  const month = strongMonth(test);
  const scan = month?.scan ?? null;
  const index = month?.index ?? null;
  const note: string[] = [];
  if (test.restartedOn) note.push(`The score changed on ${dayWords(test.restartedOn)}, so the test started again.`);

  // Too few setups to draw a comparison from: say the count and stop.
  const scanRead = readable(scan);
  const indexRead = readable(index);
  if (!scanRead && !indexRead) {
    const n = scan?.n ?? index?.n ?? 0;
    // Setups with a return and nothing to hold it against are not "none measured".
    note.push(n === 0 ? 'No Strong setup can be compared with the market yet.' : `${n} Strong setup${n === 1 ? '' : 's'} measured so far, too few to compare.`);
    return note;
  }
  const spells = (scanRead ?? indexRead)?.spells ?? 0;
  const results = [scanRead ? SHORT_RESULT[scanRead.verdict](SCAN) : null, indexRead ? SHORT_RESULT[indexRead.verdict](FUND) : null].filter((words): words is string => words !== null);

  if (test.passMark === 'passed') {
    note.push(`${stretches(spells, ', ahead in rising and in falling markets')}.`, RECORD_NOT_PROMISE);
  } else if (test.passMark === 'not_passed') {
    note.push(`${stretches(spells)}.`, `${capital(results.join(', and '))}.`);
    if (scan?.verdict === 'ahead' && index?.verdict === 'ahead') note.push('But not in both rising and falling markets.');
  } else {
    note.push(`${stretches(spells, ' so far')}.`);
    const waiting = test.waitingOn;
    if (waiting && waiting.enoughFrom > today) note.push(gapShowsFrom(waiting.enoughFrom, today), 'If none shows by then, the score does not pass.');
    if (test.listBeatFund) note.push("The lead over the fund is the list's: the average scanned stock beat the fund too.");
  }
  return note;
}
