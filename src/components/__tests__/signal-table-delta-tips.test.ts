/**
 * The radar's Delta, RSI Delta and Hist Delta columns compare two reads. Which two depends on
 * where the scores came from, and the column tips must say the true one: the previous trading
 * day when scores were recomputed on daily prices, the last scan only for rows that kept the
 * worker's stored scan.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

import { columnHelp, readKindOf } from '@/components/SignalTable';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';

const base = demoDashboardData.signals.slice(0, 3);
const rows = (scoredOn: SignalRow['scoredOn'], sample = false): SignalRow[] => base.map((s) => ({ ...s, scoredOn, sample }));
const DELTA_TERMS = ['Delta', 'RSI Delta', 'Hist Delta'];
const deltaText = (kind: ReturnType<typeof readKindOf>): string =>
  columnHelp(kind)
    .filter((c) => DELTA_TERMS.includes(c.term))
    .map((c) => `${c.tip} ${c.what}`)
    .join(' ');

describe('which two reads the radar compares', () => {
  it('is the previous trading day when every row was scored on daily prices', () => {
    expect(readKindOf(rows('daily'), false)).toBe('daily');
  });

  it('is the last scan only when every row kept the stored hourly scan', () => {
    expect(readKindOf(rows('hourly'), false)).toBe('scan');
    expect(readKindOf(rows(undefined), false)).toBe('scan');
  });

  it('is mixed when some rows are daily and some kept the scan', () => {
    expect(readKindOf([...rows('daily'), ...rows('hourly')], false)).toBe('mixed');
  });

  it('is always daily in Solo, which has no scanner', () => {
    expect(readKindOf(rows('hourly'), true)).toBe('daily');
    expect(readKindOf(rows(undefined), true)).toBe('daily');
    expect(readKindOf([], true)).toBe('daily');
  });

  it('ignores sample rows, which were not read at all', () => {
    expect(readKindOf([...rows('daily'), ...rows('hourly', true)], false)).toBe('daily');
    expect(readKindOf([], false)).toBe('mixed');
  });
});

describe('the Delta column tips', () => {
  it('never say "scan" for daily reads', () => {
    const text = deltaText('daily');
    expect(text).toContain('since the previous trading day');
    expect(text).toContain('from one trading day to the next');
    expect(text).not.toMatch(/scan/i);
  });

  it('say "since the last scan" for stored hourly scans', () => {
    const text = deltaText('scan');
    expect(text).toContain('since the last scan');
    expect(text).not.toMatch(/trading day/i);
  });

  it('name both reads when the rows are mixed', () => {
    const text = deltaText('mixed');
    expect(text).toContain('the previous trading day');
    expect(text).toContain('the last hourly scan');
  });

  it('keep every other column and use no em dash', () => {
    for (const kind of ['daily', 'scan', 'mixed'] as const) {
      const help = columnHelp(kind);
      expect(help.map((c) => c.term)).toEqual(columnHelp('scan').map((c) => c.term));
      expect(help).toHaveLength(15);
      expect(JSON.stringify(help)).not.toContain('—');
    }
  });
});
