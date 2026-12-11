import { describe, expect, it } from 'vitest';
import { composeStory, sourcesLine } from '../compose';
import type { StoryInputs, StorySignal } from '../build-facts';

const NOW = new Date('2026-12-10T08:00:00Z');
const signal: StorySignal = {
  symbol: 'NVDA',
  companyName: 'NVDA Corp',
  score: 62,
  scoreDelta: 3,
  status: 'watchlist_setup',
  priceChange1d: -3.2,
  lastUpdated: '2026-12-10T07:00:00Z',
  dataSource: 'live',
};
const input = (over: Partial<StoryInputs> = {}): StoryInputs => ({
  now: NOW, timeZone: 'Australia/Sydney', snapshot: null, signals: [signal], held: ['NVDA'], watched: [], catalysts: [], headlines: [], official: [], crossovers: [], previousCloseAt: null, ...over,
});

describe('Solo story sources (row 600)', () => {
  it('names a Lyra scan for an account', () => {
    const story = composeStory(input());
    expect(sourcesLine(story)).toContain('Lyra scan');
  });

  it('never names a Lyra scan on Solo, which has none', () => {
    const story = composeStory(input({ solo: true }));
    expect(story.sources.length).toBeGreaterThan(0);
    expect(sourcesLine(story)).not.toContain('Lyra scan');
    expect(sourcesLine(story)).toContain('Yahoo Finance prices');
    for (const beat of story.beats) for (const fact of beat.facts) expect(fact.source.name).not.toBe('Lyra scan');
  });
});
