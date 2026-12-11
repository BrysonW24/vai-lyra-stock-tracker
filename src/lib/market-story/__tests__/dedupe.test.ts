import { describe, expect, it } from 'vitest';
import { composeStory, sourcesLine } from '../compose';
import type { StoryInputs } from '../build-facts';

const NOW = new Date('2026-12-10T08:00:00Z');
const hl = (n: number, source = 'Yahoo Finance') => ({ headline: `Wall Street slides as yields jump ${n}`, source, url: `https://example.com/${n}`, at: new Date(NOW.getTime() - 3 * 3_600_000).toISOString() });
const input = (over: Partial<StoryInputs> = {}): StoryInputs => ({
  now: NOW, timeZone: 'Australia/Sydney',
  snapshot: { sp500ChangePct: -2, nasdaqChangePct: -2.5, vix: 21, asOf: '2026-12-10T08:30:00Z' } as never,
  signals: [], held: [], watched: [], catalysts: [], headlines: [hl(1), hl(2), hl(3)], official: [], crossovers: [], previousCloseAt: null, ...over,
});

describe('story sources and notes are counted once (row 622)', () => {
  it('counts an outlet once however many headlines it supplied', () => {
    const story = composeStory(input());
    const yahoo = story.sources.filter((s) => s.name === 'Yahoo Finance');
    expect(yahoo.length).toBeLessThanOrEqual(1);
    expect(story.sourceCount).toBe(story.sources.length);
    const names = story.sources.map((s) => s.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    expect(sourcesLine(story)).not.toMatch(/Yahoo Finance.*Yahoo Finance/);
  });
  it('prints the same news note once', () => {
    const note = { kind: 'cut' as const, at: '2026-12-10T08:00:00Z', limit: 200 };
    const story = composeStory(input({ newsNotes: [note, note] }));
    expect(story.notes).toHaveLength(1);
    expect(story.notes[0]).toContain('latest 200 headlines');
  });
});
