import { describe, expect, it } from 'vitest';
import { priceLines, scoreDays, scoreFrom } from '@/components/chat/row-words';

describe('where the scores under an answer are from', () => {
  it('says it once when the rows share a close', () => {
    expect(scoreDays(['2026-12-23', '2026-12-23'])).toEqual({ line: "Scores from Lyra's scan, at the Wed 23 Dec close." });
    expect(scoreDays(['2026-12-23']).line).toBe("Score from Lyra's scan, at the Wed 23 Dec close.");
  });

  it('gives each row its day when they differ, or when one is not known', () => {
    const { line, each } = scoreDays(['2026-12-23', '2026-12-22', undefined]);
    expect(line).toBe("Scores from Lyra's scan, each at its own day's close.");
    expect(['2026-12-23', '2026-12-22', undefined].map((day) => each!(day))).toEqual(['Wed 23 Dec', 'Tue 22 Dec', 'Day not known']);
  });

  it('says the day is not known, and nothing where no score is drawn', () => {
    expect(scoreDays([undefined]).line).toBe("Score from Lyra's scan, day not known.");
    expect(scoreFrom('yesterday')).toBe("Lyra's scan, day not known");
    expect(scoreDays([])).toEqual({});
  });
});

describe('where the prices on the company rows are from', () => {
  const priced = (symbol: string, from?: string) => ({ symbol, price: { price: 'US$9.10', move: { text: '+1.8% on Wednesday', tone: 'up' as const }, ...(from ? { from } : {}) } });

  it('says it once when they share it, by name when they do not, and nothing for a company with no price', () => {
    expect(priceLines([priced('AAAA', 'Yahoo Finance, Wed 23 Dec'), priced('BBBB', 'Yahoo Finance, Wed 23 Dec')])).toEqual(['Prices from Yahoo Finance, Wed 23 Dec.']);
    expect(priceLines([priced('AAAA', 'Yahoo Finance, Wed 23 Dec'), priced('BBBB', 'Yahoo Finance, Tue 22 Dec')])).toEqual(['AAAA price from Yahoo Finance, Wed 23 Dec.', 'BBBB price from Yahoo Finance, Tue 22 Dec.']);
    expect(priceLines([priced('AAAA'), { symbol: 'CCCC' }])).toEqual([]);
    expect(priceLines(undefined)).toEqual([]);
  });
});
