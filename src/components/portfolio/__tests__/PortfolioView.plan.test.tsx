// @vitest-environment jsdom
/** A holding card opens on the reader's plan, then weight, with gain against cost last. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) },
    configurable: true,
  });
  window.localStorage.setItem('lyra.holding.plans', JSON.stringify([{ symbol: 'NVDA', reason: 'chips', level: 90, reviewDate: null }]));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const holding = {
  symbol: 'NVDA', quantity: 2, averagePrice: 100, currentPrice: 130, marketValue: 260, unrealisedPnl: 60, unrealisedPnlPercent: 30,
  portfolioWeight: 100, signalScore: 50, scoreDelta: 0, signalStatus: 'watch', actionState: 'hold', rsi: 45, macdState: 'rising',
  riskState: 'neutral', suggestedAction: 'hold', explanation: { riskNotes: [] },
};

describe('holding card order', () => {
  it('shows plan status, then weight, then gain on cost', async () => {
    // Account mode with the plans saved on this device, so the book is the one passed in.
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, account: false, owner: null, plans: [] })));
    const data = { portfolio: [holding], signals: [], mode: 'supabase', generatedFrom: 'supabase', latestRun: { timeframe: '1h' } } as unknown as DashboardData;
    const { container } = render(<PortfolioView data={data} />);
    await waitFor(() => expect(screen.getAllByText(/Above your level of/).length).toBeGreaterThan(0));
    const card = container.querySelector('[data-view="list"] > li')!.textContent!;
    const [status, weight, gain] = ['Above your level', 'of book', 'since bought'].map((words) => card.indexOf(words));
    expect(status).toBeGreaterThan(-1);
    expect(weight).toBeGreaterThan(status);
    expect(gain).toBeGreaterThan(weight);
    // The ticker link is the name alone: the plan is not read with it, and tapping it does not leave the page.
    expect(container.querySelector('[data-view="list"] > li a')!.textContent).not.toContain('Above your level');
  });
});

describe('asking for a plan', () => {
  it('opens the plans row again for a second holding after the reader closed it', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, account: false, owner: null, plans: [] })));
    const data = { portfolio: [holding, { ...holding, symbol: 'MSFT' }], signals: [], mode: 'supabase', generatedFrom: 'supabase', latestRun: { timeframe: '1h' } } as unknown as DashboardData;
    const { container } = render(<PortfolioView data={data} />);
    await waitFor(() => expect(screen.getAllByText(/Above your level of/).length).toBeGreaterThan(0));
    const ask = (index: number) => fireEvent.click(container.querySelectorAll('[data-view="list"] > li')[index].querySelector('details button')!);
    const plans = () => container.querySelector('[data-card="plans"]')!.closest('details')!;
    expect(plans().open).toBe(false);
    ask(0);
    await waitFor(() => expect(document.getElementById('plan-reason-NVDA')).not.toBeNull());
    expect(plans().open).toBe(true);
    plans().open = false;
    ask(1);
    await waitFor(() => expect(document.getElementById('plan-reason-MSFT')).not.toBeNull());
    expect(plans().open).toBe(true);
  });
});
