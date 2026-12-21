// @vitest-environment jsdom
/**
 * The sheets over an opened holding (its plan, a trade, its alerts) belong to it: the phone's own Back
 * closes the holding and them together, and the list's button gives its gradient to whichever is open.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { addLocalHolding } from '@/lib/local-portfolio';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';
import type { DashboardData } from '@/types/scanner';

const hoisted = vi.hoisted(() => ({ account: false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => hoisted.account, createSupabaseBrowserClient: () => null }));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
vi.mock('@/lib/use-solo-quotes', () => {
  const quotes = {};
  return { useSoloQuotes: () => quotes };
});
vi.mock('@/lib/use-split-history', () => {
  const read = () => ({ splits: [] });
  return { useSplitHistory: () => read };
});

const nvda = {
  id: 'lot-nvda', symbol: 'NVDA', quantity: 20, averagePrice: 100, currentPrice: 120, marketValue: 2400, unrealisedPnl: 400,
  unrealisedPnlPercent: 20, portfolioWeight: 25, signalScore: 55, scoreDelta: 0, signalStatus: 'no_signal',
  actionState: 'hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
};
const book = {
  generatedFrom: 'supabase', mode: 'supabase', portfolio: [nvda, { ...nvda, id: 'lot-amd', symbol: 'AMD', portfolioWeight: 75 }],
  signals: [{ symbol: 'NVDA', companyName: 'NVIDIA', priceChange1d: 2, sample: false }], latestRun: { timeframe: '1h' },
} as unknown as DashboardData;
const solo = { portfolio: [], signals: [], mode: 'solo', generatedFrom: 'demo', latestRun: { timeframe: '1h' } } as unknown as DashboardData;

let width = 375;
const watchers = new Set<() => void>();
const turnTo = (next: number) => act(() => {
  width = next;
  watchers.forEach((changed) => changed());
});

beforeEach(() => {
  hoisted.account = false;
  width = 375;
  watchers.clear();
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(max-width: 639px)' && width < 640,
    addEventListener: (_: string, changed: () => void) => watchers.add(changed),
    removeEventListener: (_: string, changed: () => void) => watchers.delete(changed),
  }));
  vi.stubGlobal('fetch', async (url: string) => Response.json(
    String(url) === '/api/trades' ? { ok: true, logs: [] }
      : String(url) === '/api/holdings/actions' ? { actions: {} }
      : String(url) === '/api/notifications' ? { ok: true, preferences: DEFAULT_NOTIFICATION_PREFERENCES }
      : { ok: true, account: false, owner: null, plans: [] },
  ));
  window.history.replaceState(null, '', '/portfolio');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const page = () => document.querySelector('[data-holding-page]') as HTMLElement;
const tapRow = (symbol = 'NVDA') => {
  fireEvent.click(screen.getByRole('button', { name: `${symbol} details` }));
  return page();
};
/** The phone's own Back, not the row on the page. */
const back = async () => {
  window.history.back();
  await waitFor(() => expect(page()).toBeNull());
};
const reason = () => screen.queryByLabelText('Why you own it') as HTMLTextAreaElement | null;
const gradients = () => [...document.querySelectorAll('a, button')].filter((el) => el.className.includes('--lyra-brand-gradient')).map((el) => el.textContent);
const writePlan = async (words: string) => {
  fireEvent.click(await within(page()).findByRole('button', { name: 'Add plan for NVDA' }));
  await screen.findByRole('dialog', { name: 'Your plan for NVIDIA' });
  fireEvent.change(reason()!, { target: { value: words } });
};

describe('leaving an opened holding with a sheet up', () => {
  it('closes the plan with it: no editor under the list, and none over the next holding', async () => {
    render(<PortfolioView data={book} />);
    tapRow();
    await writePlan('chips');
    await back();
    await waitFor(() => expect(reason()).toBeNull());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((document.querySelector('[data-card="plans"]') as HTMLElement).hidden).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'NVDA details' }));

    tapRow('AMD');
    expect(screen.queryByRole('dialog')).toBeNull();
    await back();
    // Asked for again, it starts from what is saved, which is nothing.
    tapRow();
    fireEvent.click(within(page()).getByRole('button', { name: 'Add plan for NVDA' }));
    await waitFor(() => expect(reason()?.value).toBe(''));
    expect(window.localStorage.getItem('lyra.holding.plans')).toBeNull();
  });

  it('keeps a plan half typed when the phone is only turned', async () => {
    render(<PortfolioView data={book} />);
    tapRow();
    await writePlan('chips');
    turnTo(812);
    expect(page()).toBeNull();
    expect(reason()?.value).toBe('chips');
    turnTo(375);
    expect(within(screen.getByRole('dialog', { name: 'Your plan for NVIDIA' })).getByLabelText('Why you own it')).toBe(reason());
    expect(reason()?.value).toBe('chips');
  });

  it('closes the trade being logged', async () => {
    addLocalHolding({ symbol: 'NVDA', quantity: 5, averageBuyPrice: 100 });
    render(<PortfolioView data={solo} />);
    await screen.findByRole('button', { name: 'NVDA details' });
    fireEvent.click(within(tapRow()).getByRole('button', { name: 'Log a trade in NVDA' }));
    await screen.findByRole('dialog', { name: 'Log a trade' });
    await back();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes its alerts, whose Done is the one gradient while they are open', async () => {
    hoisted.account = true;
    render(<PortfolioView data={book} />);
    // The wide table draws a bell too; a phone sees the list's.
    const list = document.querySelector('[data-view="list"]') as HTMLElement;
    fireEvent.click(await within(list).findByRole('button', { name: 'Alerts for NVDA' }));
    expect(gradients()).toEqual(['Done']);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(gradients()).toEqual(['Add holding']);

    fireEvent.click(within(tapRow()).getByRole('button', { name: 'Alerts for NVDA' }));
    expect(screen.getByRole('dialog', { name: 'Alert me about NVIDIA' })).toBeTruthy();
    expect(gradients()).toEqual(['Done']);
    await back();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(gradients()).toEqual(['Add holding']);
  });
});
