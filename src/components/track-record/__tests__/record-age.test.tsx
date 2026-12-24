// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TrackRecordView } from '@/components/track-record/TrackRecordView';
import { aggregateTrackRecord, dateWithAge, type OutcomeRow } from '@/lib/track-record';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const row = (status: string, time: string): OutcomeRow => ({
  signal_type: 'momentum_recovery',
  signal_status: status,
  return_1d: 1,
  return_5d: 1,
  return_20d: 1,
  return_60d: null,
  signal_candle_time: time,
});

describe('how old the record is', () => {
  it('reads the newest date from the rows of each group', () => {
    const record = aggregateTrackRecord([
      row('strong_setup', '2026-07-01T14:00:00Z'),
      row('strong_setup', '2026-07-31T19:00:00Z'),
      row('watchlist_setup', '2026-06-15T14:00:00Z'),
    ]);
    expect(record.groups.map((g) => g.newest)).toEqual(['2026-07-31', '2026-06-15']);
  });

  it('words the age plainly', () => {
    const now = new Date('2026-12-07T01:00:00Z');
    expect(dateWithAge('2026-07-31', now)).toBe('31 Jul 2026, 129 days ago');
    expect(dateWithAge('2026-12-06', now)).toBe('6 Dec 2026, yesterday');
  });

  it('puts it beside each group of figures, even when the record is fresh', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T01:00:00Z') });
    const record = aggregateTrackRecord([row('strong_setup', '2026-12-04T19:00:00Z')]);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, ...record, window: { from: '2026-12-04', to: '2026-12-04' } }))));
    render(<TrackRecordView />);
    expect(await screen.findByText('Newest signal here: 4 Dec 2026, 3 days ago.')).toBeTruthy();
    expect(screen.queryByText(/The newest signal is from/)).toBeNull();
  });

  it('says the day the figures were measured, since the page is given the last good answer', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T01:00:00Z') });
    const record = aggregateTrackRecord([row('strong_setup', '2026-12-04T19:00:00Z')]);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, ...record, window: { from: '2026-12-04', to: '2026-12-04' }, measuredAt: '2026-12-05T12:00:00.000Z' }))));
    render(<TrackRecordView />);
    expect(await screen.findByText('1 signals recorded, 4 Dec 2026 to 4 Dec 2026. Measured 5 Dec 2026.')).toBeTruthy();
  });
});
