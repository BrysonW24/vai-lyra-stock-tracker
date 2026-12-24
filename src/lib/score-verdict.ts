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
import { MIN_SPELLS_EACH_WAY, verdictWords, type MarketSide, type PassMark, type ScoreTest, type ScoreTestHorizon } from '@/lib/score-test';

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

export interface ScoreVerdictWords {
  passMark: PassMark;
  headline: string;
  /** One sentence to a line, the ones that matter most first. */
  lines: string[];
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

  if (passMark === 'passed') {
    lines.push(...said, 'They were ahead when the Nasdaq-100 rose and when it fell.', RECORD_NOT_PROMISE);
  } else if (passMark === 'not_passed') {
    lines.push(READING_LIST, ...said);
    // Ahead of both on average, and still not a pass: say which kind of market it was lost in.
    if (aheadOnBoth && month) {
      const lostIn = [!aheadOfBoth(month.rising) ? 'rose' : null, !aheadOfBoth(month.falling) ? 'fell' : null].filter((side): side is string => side !== null);
      if (lostIn.length > 0) lines.push(`But they were not ahead of both when the Nasdaq-100 ${lostIn.join(', nor when it ')}.`);
    }
  } else {
    lines.push(NOT_SHOWN_YET, ...said);
    // Ahead of both, and waiting only on a market that has gone one way.
    if (aheadOnBoth && month && !(measured(month.rising) && measured(month.falling))) {
      lines.push('They have not yet been measured in both a rising and a falling market.');
    }
  }

  return { passMark, headline: VERDICT_HEADLINE[passMark], lines, kind: passMark === 'not_passed' ? 'caution' : 'info' };
}
