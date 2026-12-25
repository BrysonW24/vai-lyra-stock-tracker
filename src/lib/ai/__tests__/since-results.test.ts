import { describe, expect, it } from 'vitest';
import { asksSinceResults, sinceResultsLine } from '@/lib/ai/since-results';
import type { NewItem } from '@/components/tickers/what-is-new';

const row = (kind: NewItem['kind'], day: string, title: string, over: Partial<NewItem> = {}): NewItem => ({ id: kind + day, kind, day, title, meta: `${kind} · ${day}`, href: 'https://www.sec.gov/x', dated: null, ...over });
const results = row('results', '2026-11-12', 'Sales up 12% on a year earlier', { value: 'US$2.2bn' });
const later = row('contract', '2026-12-01', 'US Army contract', { value: 'US$48m', valueNote: 'so far' });
const same = row('insider', '2026-11-12', 'An officer bought shares the same day');
const before = row('insider', '2026-10-02', 'An officer bought shares before');

describe('what came after the last results', () => {
  it('knows the question the card asks, and leaves others alone', () => {
    expect(asksSinceResults('What changed since its last results?')).toBe(true);
    expect(asksSinceResults("What is new since NVDA's last earnings?")).toBe(true);
    expect(asksSinceResults('When are its next results?')).toBe(false);
    expect(asksSinceResults('How has it moved since June?')).toBe(false);
  });

  it('gives the results, then only what is dated after they were filed', () => {
    const line = sinceResultsLine([later, results, same, before]);
    expect(line.detail).toContain('Sales up 12% on a year earlier, US$2.2bn');
    expect(line.more).toEqual(['US Army contract, US$48m so far (contract, 2026-12-01).']);
    expect(line.url).toBe(results.href);
  });

  it('tells nothing found, no results held and a read that failed apart', () => {
    expect(sinceResultsLine([results, before]).more?.[0]).toMatch(/^No insider purchase or US government contract dated after them/);
    expect(sinceResultsLine([later]).detail).toMatch(/holds no recent dated results/);
    expect(sinceResultsLine(undefined).detail).toMatch(/did not load/);
  });
});
