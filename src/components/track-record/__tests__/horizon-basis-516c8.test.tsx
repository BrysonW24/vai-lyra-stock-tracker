// @vitest-environment jsdom
/** Row 516 C8: a result over a horizon says how long was followed and how many signals; no rate where none were measured. */
import { cleanup, render, screen, within } from '@testing-library/react';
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
  it('shows the days followed and the signal count, and no rate for a horizon nobody reached', async () => {
    const record = aggregateTrackRecord([...Array.from({ length: 40 }, () => row(3)), ...Array.from({ length: 5 }, () => row(null))]);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, ...record, window: { from: '2026-12-04', to: '2026-12-04' } }))));
    render(<TrackRecordView />);
    const card = await screen.findByRole('region', { name: 'Strong setups by how long you wait' });
    const [day, , month, quarter] = within(card).getAllByRole('listitem');
    expect(within(day).getByText('1 day')).toBeTruthy();
    expect(within(day).getByText('45 signals')).toBeTruthy();
    expect(within(month).getByText('20 days')).toBeTruthy();
    expect(within(month).getByText('40 signals')).toBeTruthy();
    expect(within(quarter).getByText('60 days')).toBeTruthy();
    expect(within(quarter).getByText('Not measured yet')).toBeTruthy();
    expect(quarter.textContent).not.toMatch(/%/);
  });
});
