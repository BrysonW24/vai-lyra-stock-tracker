import { describe, expect, it } from 'vitest';
import { headlinesForStory, previousUsClose } from '@/lib/market-story/load';

describe('previousUsClose', () => {
  it('is 16:00 New York the same weekday once the market has closed (winter: 21:00Z)', () => {
    expect(previousUsClose(new Date('2026-12-10T23:30:00Z'))).toBe('2026-12-10T21:00:00.000Z');
  });
  it('is the day before while the market is still open or before it opens', () => {
    expect(previousUsClose(new Date('2026-12-10T15:00:00Z'))).toBe('2026-12-09T21:00:00.000Z');
  });
  it('skips the weekend: Saturday and Monday morning both give Friday', () => {
    expect(previousUsClose(new Date('2026-12-12T03:00:00Z'))).toBe('2026-12-11T21:00:00.000Z');
    expect(previousUsClose(new Date('2026-12-14T14:00:00Z'))).toBe('2026-12-11T21:00:00.000Z');
  });
  it('is 20:00Z in daylight time', () => {
    expect(previousUsClose(new Date('2026-07-09T23:30:00Z'))).toBe('2026-07-09T20:00:00.000Z');
  });
});

describe('headlinesForStory', () => {
  const row = { title: 'NVIDIA beats', source: 'Reuters', url: 'https://example.com/a', published_at: '2026-12-10T01:00:00Z' };
  it('keeps a headline with an http(s) link', () => {
    expect(headlinesForStory([row])).toEqual([{ headline: 'NVIDIA beats', source: 'Reuters', url: 'https://example.com/a', at: '2026-12-10T01:00:00Z' }]);
  });
  it('drops a headline with no link, a script link, or a missing outlet or time: it cannot be traced', () => {
    expect(headlinesForStory([{ ...row, url: null }, { ...row, url: 'javascript:alert(1)' }, { ...row, source: null }, { ...row, published_at: null }])).toEqual([]);
  });
});
