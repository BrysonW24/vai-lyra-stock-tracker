/** Row 580: the Home tiles read the newest FINISHED scan; a scan that has just started is a flag, not a run with 0 names. */
import { describe, expect, it } from 'vitest';
import { pickLatestRun, RUNNING_MAX_HOURS } from '@/lib/latest-run';

const NOW = Date.parse('2026-12-11T03:00:00Z');
const run = (status: string, startedAt: string, extra: Record<string, unknown> = {}) => ({ status, started_at: startedAt, ...extra });

describe('pickLatestRun', () => {
  it('a scan that started a minute ago is scanning, and the tiles keep the last finished run', () => {
    const picked = pickLatestRun([run('running', '2026-12-11T02:59:00Z'), run('success', '2026-12-11T02:30:00Z', { tickers_scanned: 99 })], NOW);
    expect(picked.scanning).toBe(true);
    expect(picked.record).toMatchObject({ status: 'success', tickers_scanned: 99 });
  });

  it('with nothing running, the newest run is the one and nothing is scanning', () => {
    const picked = pickLatestRun([run('success', '2026-12-11T02:30:00Z'), run('failed', '2026-12-11T02:00:00Z')], NOW);
    expect(picked.scanning).toBe(false);
    expect(picked.record?.status).toBe('success');
  });

  it('a failed run is still reported as the latest: only a running row is skipped', () => {
    const picked = pickLatestRun([run('failed', '2026-12-11T02:30:00Z'), run('success', '2026-12-11T02:00:00Z')], NOW);
    expect(picked.record?.status).toBe('failed');
  });

  it('a running row older than the limit is a scan that died, not one under way', () => {
    const old = new Date(NOW - (RUNNING_MAX_HOURS * 3_600_000 + 60_000)).toISOString();
    const picked = pickLatestRun([run('running', old), run('success', '2026-12-10T20:00:00Z')], NOW);
    expect(picked.scanning).toBe(false);
    expect(picked.record?.status).toBe('success');
  });

  it('the very first scan: only a running row, so it is reported with scanning set', () => {
    const picked = pickLatestRun([run('running', '2026-12-11T02:59:00Z')], NOW);
    expect(picked.scanning).toBe(true);
    expect(picked.record?.status).toBe('running');
  });

  it('no rows is no record and not scanning', () => {
    expect(pickLatestRun([], NOW)).toEqual({ record: null, scanning: false });
  });

  it('a skipped night is passed over as in #490, and a running scan still shows over it', () => {
    const picked = pickLatestRun([run('running', '2026-12-11T02:59:00Z'), run('skipped', '2026-12-11T02:30:00Z'), run('success', '2026-12-10T20:00:00Z', { tickers_scanned: 99 })], NOW);
    expect(picked.scanning).toBe(true);
    expect(picked.record).toMatchObject({ status: 'success', tickers_scanned: 99 });
  });
});
