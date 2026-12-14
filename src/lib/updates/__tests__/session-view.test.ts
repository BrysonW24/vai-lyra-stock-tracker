import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SessionRow } from '@/lib/updates/facts';
import { sessionView } from '@/lib/updates/session-view';

/** The same file tests/test_session_view_counts.py gives the worker: one odd row of each kind. */
const { rows, expected } = JSON.parse(readFileSync('tests/fixtures/session_view_rows.json', 'utf8')) as {
  rows: SessionRow[];
  expected: { names: number; up: number; down: number; flat: number; middle: number; strong: string[]; new: string[]; left: string[]; rises: string[]; falls: string[]; groups: [string, number][] };
};
const symbols = (names: Array<{ symbol: string }>) => names.map((name) => name.symbol);

describe('the figures Updates draws as rows', () => {
  it('counts the published read by the worker rules', () => {
    const view = sessionView({ rows }, 'worker');
    expect([view.names, view.up, view.down, view.flat]).toEqual([expected.names, expected.up, expected.down, expected.flat]);
    expect(view.middle).toBeCloseTo(expected.middle, 2);
    expect(symbols(view.strong)).toEqual(expected.strong);
    expect(symbols(view.strong.filter((name) => name.isNew))).toEqual(expected.new);
    expect(symbols(view.left)).toEqual(expected.left);
    expect(symbols(view.rises)).toEqual(expected.rises);
    expect(symbols(view.falls)).toEqual(expected.falls);
    expect(view.groups.map((group) => [group.name, Math.round(group.mean * 100) / 100])).toEqual(expected.groups);
  });

  it('counts Solo by its own read, with no move on a previous close of zero or none', () => {
    const view = sessionView({ rows }, 'solo');
    expect(view.names).toBe(rows.length);
    expect(symbols([...view.rises, ...view.falls])).not.toContain('ZERO');
    expect(symbols([...view.rises, ...view.falls])).not.toContain('NONE');
    // Strong the session before goes by status for Solo, so CCC (76, on watch) did not leave.
    expect(symbols(view.left)).toEqual(['DDD']);
  });
});
