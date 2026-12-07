// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetModules();
});

const answer = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body)));
const link = () => screen.getByText('How past signals turned out').closest('a')!;

describe('the link to the track record', () => {
  it('goes to the record and says how old it is, with no claim about results', async () => {
    vi.stubGlobal('fetch', answer({ ok: true, window: { from: '2026-05-01', to: '2026-07-31' } }));
    const { TrackRecordLink } = await import('@/components/track-record/TrackRecordLink');
    const { container } = render(<TrackRecordLink />);
    expect(link().getAttribute('href')).toBe('/track-record');
    expect(await screen.findByText(/Newest signal in the record: 31 Jul 2026, \d+ days ago/)).toBeTruthy();
    expect(container.textContent).not.toMatch(/%|accura|win|return/i);
  });

  it('shows the link alone when there is no record or the read fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
    const { TrackRecordLink } = await import('@/components/track-record/TrackRecordLink');
    render(<TrackRecordLink />);
    await Promise.resolve();
    expect(link()).toBeTruthy();
    expect(screen.queryByText(/Newest signal/)).toBeNull();
  });

  it('sits on the ticker page score panel and in the signal drawer', async () => {
    vi.stubGlobal('fetch', answer({ ok: false }));
    vi.doMock('@/components/TradingViewChart', () => ({ TradingViewChart: () => null }));
    const { SetupScorecard } = await import('@/components/tickers/SetupScorecard');
    const { SignalDrawer } = await import('@/components/SignalDrawer');
    render(<SetupScorecard signal={demoDashboardData.signals[0]} />);
    expect(link()).toBeTruthy();
    cleanup();
    render(<SignalDrawer signal={demoDashboardData.signals[0]} onClose={() => {}} />);
    expect(link()).toBeTruthy();
  });
});
