// @vitest-environment jsdom
/** Row 516 C8: a result over a horizon says how long was followed and how many setups; no rate where none were measured. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TrackRecordView } from '@/components/track-record/TrackRecordView';
import { aggregateTrackRecord, type OutcomeRow } from '@/lib/track-record';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const row = (r20: number | null): OutcomeRow => ({
  signal_type: 'momentum_recovery',
  signal_status: 'strong_setup',
  return_1d: 1,
  return_5d: 2,
  return_20d: r20,
  return_60d: null,
  signal_candle_time: '2026-12-04T19:00:00Z',
});

describe('horizon basis', () => {
  it('shows the days followed and the setup count, and no rate for a horizon nobody reached', async () => {
    const record = aggregateTrackRecord([...Array.from({ length: 40 }, () => row(3)), ...Array.from({ length: 5 }, () => row(null))]);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, ...record, window: { from: '2026-12-04', to: '2026-12-04' } }))));
    render(<TrackRecordView />);
    const bases = await screen.findAllByTestId('horizon-basis');
    const text = bases.map((b) => b.textContent);
    expect(text).toContain('after 20 trading days, 40 setups');
    expect(text).toContain('after 1 trading day, 45 setups');
    expect(screen.getAllByText('No setup has been followed for 60 trading days yet.').length).toBeGreaterThan(0);
  });
});
