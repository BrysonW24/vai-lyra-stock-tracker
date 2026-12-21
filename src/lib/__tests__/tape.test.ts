import { describe, expect, it } from 'vitest';
import { NEWS_LONGEST, NEWS_ON_TAPE, TAPE_SPEED, estimatedLoop, newsForTape, tapeFits, tapeSeconds } from '@/lib/tape';

describe('how fast a tape moves', () => {
  it('is the same however much is on it: more content takes longer, not faster', () => {
    for (const loop of [336, 777, 5_687, 87_749]) expect(loop / tapeSeconds(loop)).toBeCloseTo(TAPE_SPEED, 6);
    expect(TAPE_SPEED).toBeLessThanOrEqual(50);
  });

  it('is never fast in the page as it arrives, before anything is measured', () => {
    // A headline's letters measured 6.8px each in bold at 14px, with 16px after each headline.
    for (const count of [2, 12, 120]) {
      const words = Array.from({ length: count }, (_, i) => 'x'.repeat(50 + (i % 5) * 12));
      const real = words.reduce((width, text) => width + text.length * 6.8 + 16, 0);
      const speed = real / tapeSeconds(estimatedLoop(words));
      expect(speed).toBeGreaterThan(35);
      expect(speed).toBeLessThanOrEqual(50);
    }
  });

  it('stands still when everything fits its row', () => {
    expect(tapeFits(336, 731)).toBe(true);
    expect(tapeFits(336, 336)).toBe(true);
    expect(tapeFits(336, 335)).toBe(false);
  });
});

describe('the headlines on the News tape', () => {
  const item = (id: number, length: number) => ({ id, headline: 'h'.repeat(length), publishedAt: new Date(Date.UTC(2026, 11, 21, 0, id)).toISOString() });

  it('are the newest 12, newest first, whatever order the feed is in', () => {
    const feed = Array.from({ length: 120 }, (_, i) => item((i * 7) % 120, 60));
    expect(newsForTape(feed).map((news) => news.id)).toEqual(Array.from({ length: NEWS_ON_TAPE }, (_, i) => 119 - i));
  });

  it('leave a long one out whole, and never cut it', () => {
    const feed = [item(3, NEWS_LONGEST + 1), item(2, NEWS_LONGEST), item(1, 20)];
    expect(newsForTape(feed)).toEqual([feed[1], feed[2]]);
    expect(newsForTape([item(1, 200)])).toEqual([]);
  });

  it('do not reorder the feed they came from', () => {
    const feed = [item(1, 20), item(2, 20)];
    newsForTape(feed);
    expect(feed.map((news) => news.id)).toEqual([1, 2]);
  });
});
