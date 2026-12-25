import { describe, expect, it } from 'vitest';
import { scoreDays } from '@/components/chat/row-words';

describe('which close the scores under an answer are from', () => {
  it('says it once when the rows share it', () => {
    expect(scoreDays(['2026-12-23', '2026-12-23'])).toEqual({ line: 'Scored at the Wed 23 Dec close.' });
  });

  it('says it on each row when they differ, or when one is not known', () => {
    const { line, each } = scoreDays(['2026-12-23', '2026-12-22', undefined]);
    expect(line).toBeUndefined();
    expect(['2026-12-23', '2026-12-22', undefined].map((day) => each!(day))).toEqual(['Wed 23 Dec', 'Tue 22 Dec', 'Day not known']);
  });

  it('says the day is not known, and nothing where no score is drawn', () => {
    expect(scoreDays([undefined]).line).toBe('The day this score is from is not known.');
    expect(scoreDays([null, 'yesterday']).line).toBe('The day these scores are from is not known.');
    expect(scoreDays([])).toEqual({});
  });
});
