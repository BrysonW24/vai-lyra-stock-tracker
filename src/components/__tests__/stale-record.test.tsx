// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import { TrackRecordView } from '@/components/track-record/TrackRecordView';

/** A record that stopped months ago once read exactly like a current one. */

vi.mock('@/components/ShareButton', () => ({ ShareButton: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function recordEnding(daysAgo: number) {
  const to = new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
  const horizon = { n: 1, winRatePct: 100, avgReturnPct: 1, medianReturnPct: 1 };
  const body = {
    ok: true,
    provenance: 'measured',
    totalOutcomes: 1,
    signalTypes: ['recovery'],
    window: { from: '2026-01-01', to },
    groups: [
      {
        signalStatus: 'STRONG',
        totalRows: 1,
        horizons: ['1d', '5d', '20d', '60d'].map((h) => ({ horizon: h, ...horizon })),
      },
    ],
  };
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => body })));
}

describe('Track record age', () => {
  it('says the record is not current when its newest signal is old', async () => {
    recordEnding(120);
    render(<TrackRecordView />);
    // One sentence: the date and how long ago it was.
    expect(await screen.findByText(/The newest signal in this record is from \d+ \w{3} \d{4}, 120 days ago\./)).toBeTruthy();
  });

  it('says nothing when the record is recent', async () => {
    recordEnding(2);
    render(<TrackRecordView />);
    expect(await screen.findByText(/1 Jan 2026 to/)).toBeTruthy();
    expect(screen.queryByText(/The newest signal in this record is from/)).toBeNull();
  });
});
