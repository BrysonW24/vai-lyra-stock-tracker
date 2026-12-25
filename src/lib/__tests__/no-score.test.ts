import { describe, expect, it } from 'vitest';
import { noScoreFrom, noScoreReading, noScoreSentence, readUnscored } from '@/lib/no-score';
import { noTickerPageWords } from '@/lib/scan-coverage';
import { buildSmallCapDetail } from '@/lib/small-caps-view';
import { demoDashboardData } from '@/lib/demo-data';
import type { ScannerRun } from '@/types/scanner';

/** A finished run as the worker stores it: names with no score are listed here and have no row of their own. */
const payload = {
  symbols_scanned: ['NVDA'],
  symbols_not_scored: ['HELD'],
  symbols_failed: ['LOST'],
  scan_coverage: { version: 1, universe: 'active_scan_tickers', listed_count: 4, scored_count: 1, price_only_count: 1, price_only_symbols: ['POWL'] },
};
// 7:05am on Thu 24 Dec in Sydney, still Wed 23 Dec in New York.
const run: ScannerRun = { ...demoDashboardData.latestRun, status: 'success', finishedAt: '2026-12-23T20:05:00Z', unscored: readUnscored('success', payload) };
const plain = (words: string) => words.replace(/\u00a0/g, ' ');
const momentum = (failed = false, last: ScannerRun | undefined = run) => buildSmallCapDetail('POWL', [], failed, [], 'read', last)!;
const reading = (detail: ReturnType<typeof momentum>) => detail.parts.find((part) => part.name === 'Price momentum');

describe('a company the scan read and could not score', () => {
  it('is named by the run, with why, and the day in Sydney', () => {
    expect(noScoreFrom(run, 'powl')).toEqual({ why: 'too-little-data', day: '2026-12-24' });
    expect(noScoreFrom(run, 'HELD')).toEqual({ why: 'other', day: '2026-12-24' });
    expect(noScoreFrom(run, 'LOST')).toEqual({ why: 'other', day: '2026-12-24' });
  });

  it('is not a scored name, one outside the scan, or any name when the run kept no list', () => {
    expect(noScoreFrom(run, 'NVDA')).toBeUndefined();
    expect(noScoreFrom(run, 'ELSE')).toBeUndefined();
    expect(noScoreFrom({ ...run, unscored: null }, 'POWL')).toBeUndefined();
    expect(noScoreFrom(undefined, 'POWL')).toBeUndefined();
  });

  it('is read from a finished run only, one marked failed for another reason included', () => {
    expect(readUnscored('failed', payload)?.tooLittleData).toEqual(['POWL']);
    for (const status of ['running', 'skipped'] as const) expect(readUnscored(status, payload)).toBeNull();
    for (const old of [null, undefined, {}, { scan_coverage: null }, { scan_coverage: { version: 2, price_only_symbols: ['POWL'] } }]) expect(readUnscored('success', old)).toBeNull();
    expect(readUnscored('success', { scan_coverage: { version: 1, price_only_symbols: 'POWL' } })).toEqual({ tooLittleData: [], other: [] });
  });

  it('says so with the day, and claims no reason it was not given', () => {
    expect(plain(noScoreSentence('POWL', noScoreFrom(run, 'POWL')!))).toBe('Lyra scanned POWL on Thu 24 Dec, but there was not enough data for a score.');
    expect(plain(noScoreSentence('HELD', noScoreFrom(run, 'HELD')!))).toBe('Lyra could not score HELD on Thu 24 Dec.');
    expect(noScoreSentence('POWL', noScoreFrom({ ...run, finishedAt: '' }, 'POWL')!)).toBe('Lyra scanned POWL last time, but there was not enough data for a score.');
    expect(noScoreReading({ why: 'other', day: null })).toBe('No score yet');
  });

  it('leaves the other two answers as they were', () => {
    expect(noTickerPageWords('POWL', 'not-scanned')).toBe('Lyra does not scan POWL yet, so it has no score to open.');
    expect(noTickerPageWords('POWL', 'unread', { why: 'too-little-data', day: '2026-12-24' })).toContain('Data unavailable');
  });
});

describe('its own page under Small companies', () => {
  it('says there was not enough data, and draws no bar', () => {
    expect(reading(momentum())).toEqual({ name: 'Price momentum', reading: 'Not enough data yet', share: null });
    expect(momentum().noScore).toEqual({ why: 'too-little-data', day: '2026-12-24' });
  });

  it('keeps Not scanned yet for a name outside the scan, and Data unavailable for a failed read', () => {
    expect(reading(momentum(false, { ...run, unscored: { tooLittleData: [], other: [] } }))?.reading).toBe('Not scanned yet');
    expect(reading(momentum(true))?.reading).toBe('Data unavailable');
  });

  it('shows a score it still holds, though the last run could not give a new one', () => {
    const row = { ...demoDashboardData.signals[0]!, symbol: 'POWL', score: 61, sample: false, scoredDay: '2026-12-22' };
    const detail = buildSmallCapDetail('POWL', [row], false, [], 'read', run)!;
    expect(reading(detail)?.share).toBe(0.61);
    expect(detail.noScore).toBeUndefined();
  });

  it('does not take a sample row for a score', () => {
    const row = { ...demoDashboardData.signals[0]!, symbol: 'POWL', score: 61, sample: true };
    expect(reading(buildSmallCapDetail('POWL', [row], false, [], 'read', run)!)?.reading).toBe('Not enough data yet');
  });
});
