import { describe, expect, it } from 'vitest';
import { readScanCoverage, scanCoverageText } from '@/lib/scan-coverage';

const payload = { scan_coverage: { version: 1, universe: 'active_scan_tickers', listed_count: 5, scored_count: 2, price_only_count: 1 } };

describe('completed-run scan coverage', () => {
  it('reads one producer record without deriving price-only from the unscored remainder', () => {
    const coverage = readScanCoverage('success', payload);
    expect(coverage).toEqual({ listed: 5, scored: 2, priceOnly: 1 });
    expect(scanCoverageText(coverage)).toBe('Scored on the last completed scan: 2 of 5 listed names. Prices only: 1.');
  });

  it('leaves out a count of none', () => {
    expect(scanCoverageText({ listed: 100, scored: 100, priceOnly: 0 })).toBe('Scored on the last completed scan: 100 of 100 listed names.');
  });

  it.each(['failed', 'skipped', 'running'] as const)('does not claim counts from a %s run', (status) => {
    expect(readScanCoverage(status, payload)).toBeNull();
  });

  it('keeps old and malformed payloads unknown', () => {
    for (const value of [null, {}, { scan_coverage: { ...payload.scan_coverage, price_only_count: 4 } }, { scan_coverage: { ...payload.scan_coverage, price_only_count: '1' } }]) {
      expect(readScanCoverage('success', value)).toBeNull();
    }
    expect(scanCoverageText(null)).toContain('unavailable');
  });
});
