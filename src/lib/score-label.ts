/**
 * The one label beside the score, the Strong list and a rise rate, wherever a person meets them.
 *
 * The founder's ruling, 24 December 2026: until the score passes its market test, the Strong list is a reading
 * list, not a reason to buy. Track Record said so and no other screen did, so a person first met the score with
 * nothing beside it. These are the words for every other screen: one short line, the same everywhere, chosen by
 * the test's own verdict (src/lib/score-test.ts), so it changes by itself the day the test passes.
 *
 * A verdict that could not be read is treated as no pass: the caution is the safe thing to say.
 *
 * The caution's words are one contract, contracts/notifications/score-label.json, shared with the messages
 * (Telegram, WhatsApp, the workers), so the app and a message say it the same way. They never say buy, sell, add,
 * trim, should or review: the alert card's standing rule, kept here too. A message cannot read the verdict; the app
 * can, so only the app has words for a pass.
 */
import contract from '../../contracts/notifications/score-label.json';
import type { PassMark } from '@/lib/score-test';

/** While the score has not passed, or the verdict is unread. At most two lines of a row at 320 wide. */
export const SCORE_NOT_PROVEN: string = contract.untested;
/** Once it has. A record, never a promise. */
export const SCORE_PASSED = 'Passed its market test so far';

export const SCORE_LABEL: Record<PassMark, string> = {
  passed: SCORE_PASSED,
  not_passed: SCORE_NOT_PROVEN,
  too_early: SCORE_NOT_PROVEN,
};

/**
 * The short tag beside the title of a card that is the Strong list itself, where a line would be too much writing.
 * The full line is one tap away, at the foot of the same page.
 */
export const SCORE_TAG_NOT_PROVEN = 'Reading list';
export const SCORE_TAG_PASSED = 'Test passed so far';

export function scoreTag(mark: PassMark | null | undefined): ScoreLabelWords {
  return mark === 'passed' ? { words: SCORE_TAG_PASSED, passed: true } : { words: SCORE_TAG_NOT_PROVEN, passed: false };
}

/** What a screen reader is told the link is. */
export const SCORE_LABEL_OPENS = 'Open Track Record';

export interface ScoreLabelWords {
  words: string;
  /** False while the label is a caution. */
  passed: boolean;
}

export function scoreLabel(mark: PassMark | null | undefined): ScoreLabelWords {
  return mark === 'passed' ? { words: SCORE_PASSED, passed: true } : { words: SCORE_NOT_PROVEN, passed: false };
}
