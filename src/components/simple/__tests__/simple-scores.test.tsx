// @vitest-environment jsdom
/**
 * The Scores card (home-widgets-extras.html): the names counted by band from the engine's own thresholds,
 * the unscored counted apart, "N closing in · N at risk", and the scan said in words when it failed.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleScores, scoreBands } from '@/components/simple/SimpleScores';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData, SignalRow } from '@/types/scanner';

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
afterEach(cleanup);

const base = demoDashboardData.signals[0]!;
const sig = (symbol: string, score: number | null, extra: Partial<SignalRow> = {}): SignalRow =>
  ({ ...base, symbol, score: score as number, scoreDelta: 0, sample: false, status: 'neutral', ...extra }) as SignalRow;
const data = (signals: SignalRow[], extra: Partial<DashboardData> = {}): DashboardData => ({
  ...demoDashboardData,
  generatedFrom: 'supabase',
  thresholds: { ...demoDashboardData.thresholds, alert: 80, watchlist: 50 },
  latestRun: { ...demoDashboardData.latestRun, status: 'success', finishedAt: new Date().toISOString(), tickersScanned: signals.length },
  signals,
  ...extra,
} as DashboardData);

describe('the bands', () => {
  it('take their edges from the thresholds, not from numbers typed in', () => {
    const d = data([sig('A', 80), sig('B', 79), sig('C', 50), sig('D', 49)]);
    expect(scoreBands(d)).toMatchObject({ strong: 1, watch: 2, below: 1, unscored: 0, edges: { alert: 80, watchlist: 50 } });
    render(<SimpleScores data={d} />);
    expect(screen.getByText('80 and over')).toBeTruthy();
    expect(screen.getByText('50 to under 80')).toBeTruthy();
    expect(screen.getByText('Under 50')).toBeTruthy();
  });

  it('count a name with no score apart, never as below', () => {
    const d = data([sig('A', 90), sig('B', null), sig('C', Number.NaN)]);
    expect(scoreBands(d)).toMatchObject({ strong: 1, below: 0, unscored: 2 });
    const { container } = render(<SimpleScores data={d} />);
    expect(container.querySelector('[data-unscored]')?.textContent).toBe('2 names have no score yet, so they are not in a band.');
  });
});

describe('the card', () => {
  it('says how many names were scanned and when, when the scan is healthy', () => {
    const { container } = render(<SimpleScores data={data([sig('A', 90), sig('B', 40)])} />);
    expect(container.querySelector('[data-scan-health]')?.textContent).toMatch(/^2 names scanned /);
    expect(container.querySelector('[data-closing]')?.textContent).toMatch(/^\d+ closing in · \d+ at risk$/);
  });

  it('says a failed scan in words, with its time', () => {
    const d = data([sig('A', 90)], { latestRun: { ...demoDashboardData.latestRun, status: 'failed', finishedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), tickersScanned: 1 } as DashboardData['latestRun'] });
    const { container } = render(<SimpleScores data={d} />);
    const words = container.querySelector('[data-scan-health]')?.textContent ?? '';
    expect(words).toMatch(/^The last scan failed .*\.These counts are from before it\.$/);
    expect(words).not.toMatch(/^1 name scanned/);
    cleanup();
    // The scores can be newer than the scan that failed, so their own close is said when every one has a day.
    const dated = render(<SimpleScores data={{ ...d, signals: d.signals.map((signal) => ({ ...signal, sample: false, scoredDay: '2020-12-11' })) }} />);
    expect(dated.container.querySelector('[data-scan-health]')?.textContent).toMatch(/^The last scan failed .*\.Scores: Lyra, Fri 11 Dec's close\.$/);
  });

  it('says a stale scan in words', () => {
    const d = data([sig('A', 90)], { latestRun: { ...demoDashboardData.latestRun, status: 'success', finishedAt: new Date(Date.now() - 5 * 3_600_000).toISOString(), tickersScanned: 1 } as DashboardData['latestRun'] });
    const { container } = render(<SimpleScores data={d} />);
    expect(container.querySelector('[data-scan-health]')?.textContent).toMatch(/That is longer ago than expected\.$/);
  });

  it('shows no counts when the read failed', () => {
    const { container } = render(<SimpleScores data={data([sig('A', 90)], { unavailable: true })} />);
    expect(screen.getByText('Scores are unavailable just now.')).toBeTruthy();
    expect(container.querySelector('[data-scan-health]')).toBeNull();
    expect(screen.queryByText('Strong')).toBeNull();
  });

  it('carries the sample mark when any row is a sample', () => {
    render(<SimpleScores data={data([sig('A', 90, { sample: true })])} />);
    expect(screen.getByText('Sample')).toBeTruthy();
  });

  it('says no scan yet when there are no rows', () => {
    render(<SimpleScores data={data([])} />);
    expect(screen.getByText('No scan yet today')).toBeTruthy();
  });
});

describe('while a scan runs (ported from the old Scan tile, row 580)', () => {
  const finishedAt = new Date(Date.now() - 40 * 60_000).toISOString();
  const health = (extra: Partial<DashboardData['latestRun']>) => {
    const d = data([sig('A', 90), sig('B', 40)]);
    const { container } = render(<SimpleScores data={{ ...d, latestRun: { ...d.latestRun, ...extra } } as DashboardData} />);
    return container.querySelector('[data-scan-health]')?.textContent ?? '';
  };

  it('says a scan is running and keeps when the last finished one ended', () => {
    const text = health({ status: 'success', finishedAt, tickersScanned: 99, scanning: true });
    expect(text).toContain('A scan is running.');
    expect(text).toMatch(/The last one finished /);
  });

  it('on the very first scan, says it is under way instead of counting 0 names', () => {
    const startedAt = new Date(Date.now() - 60_000).toISOString();
    const text = health({ status: 'running', startedAt, finishedAt: startedAt, tickersScanned: 0, scanning: true });
    expect(text).toContain('The first scan is under way.');
    expect(text).not.toMatch(/0 names/);
  });

  it('with no scan running, never says one is', () => {
    const text = health({ status: 'success', finishedAt, tickersScanned: 99 });
    expect(text).not.toContain('running');
    expect(text).not.toContain('under way');
  });
});
