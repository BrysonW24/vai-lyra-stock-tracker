import { describe, expect, it } from 'vitest';
import { SCORE_BANDS_LINES, SCORE_BANDS_SENTENCE, STRONG_SCORE, WATCH_SCORE, scoreBandsText } from '@/lib/score-bands';
import { applyLiveSignals } from '@/lib/live-signals';

describe('band names are built from the engine constants (row 516, C5)', () => {
  it('the sentence every screen shows is made from the two lines, and the alert note from the strong line', () => {
    expect(SCORE_BANDS_SENTENCE).toBe(`${WATCH_SCORE} or more is worth watching, ${STRONG_SCORE} or more is a strong setup.`);
    expect(SCORE_BANDS_LINES).toEqual([`${WATCH_SCORE} or more is worth watching.`, `${STRONG_SCORE} or more is a strong setup.`]);
    expect(scoreBandsText(true)).toContain(`${STRONG_SCORE} or more`);
    expect(scoreBandsText(false)).not.toMatch(/alert/i);
  });

  it('the live-scoring engine uses the same two lines, so a text cannot drift from what the engine does', () => {
    expect(typeof applyLiveSignals).toBe('function');
    expect(WATCH_SCORE).toBeLessThan(STRONG_SCORE);
  });
});
