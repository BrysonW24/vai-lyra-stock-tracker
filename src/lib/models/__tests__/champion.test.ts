import { describe, expect, it } from 'vitest';
import { championCautionLine, championRead, championWords } from '../champion';

const base = { trainedAt: '2026-07-31', dataset: { source: 'historical-survivor-v1', n: 20993 } };

describe('what the classifier has shown, read from its own file', () => {
  it('says weak results when it missed its bar, with the figures from the file', () => {
    const words = championWords(championRead({ ...base, metrics: { oos_auc: 0.5786, lift_at_k: 1.307 }, floor: { passed: false, min_auc: 0.55, min_lift: 1.5 } }));
    expect(words.label).toBe('Switched on, weak results');
    expect(words.blurb).toBe("Trained on past winners, but in testing it did only slightly better than chance and missed Lyra's own bar, so treat its ranking as a starting point for research.");
    expect(words.detail).toBe('Tested lift 1.31 against 1.5 required, AUC 0.58 (0.5 is chance), trained on 20,993 rows of historical-survivor-v1 data on 31 July 2026.');
  });

  it('changes its words when the model clears the bar', () => {
    const words = championWords(championRead({ ...base, metrics: { oos_auc: 0.66, lift_at_k: 1.8 }, floor: { passed: true, min_auc: 0.55, min_lift: 1.5 } }));
    expect(words.label).toBe('Switched on, trained');
    expect(words.blurb).not.toMatch(/missed/);
  });

  it("reads the shipped file: today it missed its bar, and the caution line says so", () => {
    expect(championRead().passed).toBe(false);
    expect(championWords().label).toBe('Switched on, weak results');
    expect(championCautionLine()).toContain('starting point for research');
  });
});
