// @vitest-environment jsdom
/**
 * A holding card in the render's order (portfolio.html, approved 15 Dec; order ruled by Lyra-comms,
 * D3): its share of the book, then the gain on cost, then the plan as a tag. The plan in full and the
 * button that opens it are in the opened row.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  it('shows weight, then gain on cost, then the plan as a tag, with the plan in full in the opened row', async () => {
    // Account mode with the plans saved on this device, so the book is the one passed in.
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, account: false, owner: null, plans: [] })));
    const data = { portfolio: [holding], signals: [], mode: 'supabase', generatedFrom: 'supabase', latestRun: { timeframe: '1h' } } as unknown as DashboardData;
    const { container } = render(<PortfolioView data={data} />);
    await waitFor(() => expect(screen.getAllByText(/Above your level of/).length).toBeGreaterThan(0));
    const row = container.querySelector('[data-view="list"] > li')!;
    const opener = within(row as HTMLElement).getByRole('button', { name: 'NVDA details' });
    const opened = document.getElementById(opener.getAttribute('aria-controls')!)!;
    expect(opened.hidden).toBe(true);
    fireEvent.click(opener);
    expect(opened.hidden).toBe(false);
    const face = row.textContent!.replace(opened.textContent!, '');
    const [weight, gain, tag] = ['of book', 'since bought', 'Plan: level US$90'].map((words) => face.indexOf(words));
    expect(weight).toBeGreaterThan(-1);
    expect(gain).toBeGreaterThan(weight);
    expect(tag).toBeGreaterThan(gain);
    // One grey line, as the render draws it: the sign, not a colour, says which way the holding went.
    const since = within(row as HTMLElement).getByText('+30.0% since bought');
    expect(since.className).toContain('text-ink-3');
    expect(since.className).not.toContain('text-positive');
    // The full sentence waits in the opened row, beside the button that edits the plan.
    expect(face).not.toContain('Above your level');
    expect(opened.textContent).toContain('Above your level of US$90.00');
    expect(within(opened).getByRole('button', { name: 'Edit plan for NVDA' })).toBeTruthy();
    // The ticker link is the name alone: the plan is not read with it, and tapping it does not leave the page.
    const link = row.querySelector('a')!.textContent!;
    expect(link).not.toContain('Above your level');
    expect(link).not.toContain('Plan:');
  });
});

describe('asking for a plan', () => {
  it('opens the plan again for a second holding after the reader closed the first', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, account: false, owner: null, plans: [] })));
    const data = { portfolio: [holding, { ...holding, symbol: 'MSFT' }], signals: [], mode: 'supabase', generatedFrom: 'supabase', latestRun: { timeframe: '1h' } } as unknown as DashboardData;
    const { container } = render(<PortfolioView data={data} />);
    await waitFor(() => expect(screen.getAllByText(/Above your level of/).length).toBeGreaterThan(0));
    const ask = (index: number) => {
      const row = within(container.querySelectorAll<HTMLElement>('[data-view="list"] > li')[index]);
      fireEvent.click(row.getByRole('button', { name: index === 0 ? 'NVDA details' : 'MSFT details' }));
      fireEvent.click(row.getByRole('button', { name: index === 0 ? 'Edit plan for NVDA' : 'Add plan for MSFT' }));
    };
    // There is no plans section to open: the plan shows for the holding a row asks about, and Done closes it.
    const plans = () => container.querySelector('[data-card="plans"]') as HTMLElement;
    expect(plans().hidden).toBe(true);
    ask(0);
    await waitFor(() => expect(within(plans()).getByRole('form', { name: 'Plan for NVDA' })).toBeTruthy());
    expect(plans().hidden).toBe(false);
    expect(plans().textContent).toContain('Your plan for NVDA');
    fireEvent.click(within(plans()).getByRole('button', { name: 'Done' }));
    expect(plans().hidden).toBe(true);
    ask(1);
    await waitFor(() => expect(within(plans()).getByRole('form', { name: 'Plan for MSFT' })).toBeTruthy());
    expect(plans().hidden).toBe(false);
  });
});
