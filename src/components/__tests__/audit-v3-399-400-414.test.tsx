// @vitest-environment jsdom
/** Audit v3 rows 399 (B25), 400 (B29) and 414: an unscored name, a split-safe saved price, a Ready line that does not repeat Coverage. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { SetupSummaryCard } from '@/components/onboarding/SetupSummaryCard';
import { priceSinceSaved } from '@/lib/saved-price-since';
import type { WatchlistRow } from '@/types/scanner';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const row = (over: Partial<WatchlistRow>): WatchlistRow =>
  ({
    symbol: 'ZZZ', companyName: 'Zed Co', category: 'tech', targetBuyZone: null, targetSignalScore: 60, currentPrice: 10,
    distanceToTarget: 0, signalScore: 0, scoreDelta: 0, signalStatus: 'watchlist_setup', triggerState: 'not_ready',
    rsi: 50, macdHistogram: 0, volumeRatio: 1, notes: '', ...over,
  }) as unknown as WatchlistRow;

describe('row 399: a name with no score yet', () => {
  it('shows a dash and Not scored yet, not 0 +0 and a Watchlist Setup badge', () => {
    const { container } = render(<WatchTriggers rows={[row({ scanned: false })]} signals={[]} soloMode={false} />);
    expect(container.textContent).toContain('Not scored yet');
    expect(container.textContent).not.toMatch(/Watchlist Setup/i);
    expect(container.textContent).not.toContain('0 +0');
  });

  it('still shows the score for a scored name', () => {
    const { container } = render(<WatchTriggers rows={[row({ signalScore: 64, scoreDelta: 3 })]} signals={[]} soloMode={false} />);
    expect(container.textContent).toContain('64');
    expect(container.textContent).not.toContain('Not scored yet');
  });
});

describe('row 400: saved price across a split', () => {
  const split = { date: '2026-06-10', factor: 10, label: '10-for-1' };
  it('puts the saved price into today\'s shares', () => {
    // Saved at 1000 before a 10-for-1; the restated close is 105: that is +5%, not -89.5%.
    expect(priceSinceSaved(105, 1000, '2026-05-01T00:00:00Z', [split], '2026-12-10')).toBeCloseTo(5, 5);
  });
  it('leaves a save made after the split alone', () => {
    expect(priceSinceSaved(105, 100, '2026-07-01T00:00:00Z', [split], '2026-12-10')).toBeCloseTo(5, 5);
  });
  it('holds the figure back when the split history has not been read', () => {
    expect(priceSinceSaved(105, 1000, '2026-05-01T00:00:00Z', null, '2026-12-10')).toBeNull();
  });

  it('the saved list shows +5.0% for a name that split since it was saved', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ actions: { NVDA: { splits: [{ date: '2026-06-10', factor: 10, label: '10-for-1' }] } } })));
    vi.doMock('@/lib/research-queue', async (orig) => ({
      ...(await orig<typeof import('@/lib/research-queue')>()),
      loadQueue: () => [{ symbol: 'NVDA', label: 'NVIDIA', savedAt: '2026-05-01T00:00:00Z', savedPrice: 1000, savedScore: 60 }],
    }));
    vi.resetModules();
    const { ResearchQueueView: View } = await import('@/components/research/ResearchQueueView');
    render(<View current={{ NVDA: { score: 62, scoreDelta: 0, close: 105, companyName: 'NVIDIA', status: 'x' } }} />);
    await waitFor(() => expect(document.body.textContent).toMatch(/\+5\.0\d?% price|\+5% price/));
  });
});

describe('row 414: the Ready line does not repeat Coverage', () => {
  it('says the Coverage text once', () => {
    const { container } = render(<SetupSummaryCard state={{ watchlist: [], portfolio: [] } as never} onFinish={() => {}} />);
    const text = container.textContent ?? '';
    expect(text.match(/from daily prices/g)?.length).toBe(1);
    expect(text).toMatch(/Ready\./);
    expect(screen.getByText(/^Ready\./).textContent).not.toMatch(/price only|daily prices/);
  });
});
