// @vitest-environment jsdom
/** Row 424 (V9-S050): the Strategy question replays on the strategy already chosen, kept on this device. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

import OnboardingPage from '@/app/onboarding/page';

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }));
  saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, strategy: { strategyId: 'trend-continuation', overrides: {} } });
  window.history.replaceState(null, '', '/onboarding?beat=strategy&only=1');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('Strategy on replay', () => {
  it('opens on the strategy that was chosen, not the standard one', async () => {
    render(<OnboardingPage />);
    await waitFor(() => expect(screen.getAllByText(/Trend Continuation/).length).toBeGreaterThan(0));
    expect(screen.queryByText(/Until then it uses its standard one, Oversold Recovery/)).toBeNull();
  });
});

it('reads the first-run risk for the match, and a tap in All seven uses that set', async () => {
  saveOnboardingSummary({
    onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0,
    riskComfort: 'experimental', skipped: ['strategy'], strategy: { strategyId: 'trend-continuation', overrides: { rsiMax: 47 } },
  });
  render(<OnboardingPage />);
  const weekly = await screen.findByRole('button', { name: 'Weekly' });
  expect(screen.getByText('Question 1 of 3', { exact: false })).toBeTruthy();
  fireEvent.click(weekly);
  // Risk is not asked twice: the first-run answer (Experimental, read as Aggressive) feeds the match.
  expect(screen.queryByRole('button', { name: 'Aggressive' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Ride momentum' }));
  fireEvent.click(screen.getByRole('button', { name: 'Some' }));
  expect(screen.getByRole('heading', { name: 'Breakout Watch' })).toBeTruthy();
  expect(screen.getByText('Not measured yet')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'See all seven' }));
  expect(screen.getByText('Tap one to use it')).toBeTruthy();
  expect(loadOnboardingSummary()?.strategy?.strategyId).toBe('trend-continuation');
  fireEvent.click(screen.getByRole('button', { name: /Oversold Bounce/ }));
  // The tap is the choice: saved with the answers tapped, the first-run risk never written for them.
  await waitFor(() => expect(loadOnboardingSummary()?.strategy).toEqual({
    strategyId: 'oversold-bounce',
    overrides: { activity: 'weekly', approach: 'waves', growth: 'moderate', rsiMax: 47 },
  }));
  expect(loadOnboardingSummary()?.skipped).toEqual([]);
});

it('leaves the saved choice untouched when a reader goes back or closes', async () => {
  render(<OnboardingPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Weekly' }));
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByRole('button', { name: 'Weekly' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(loadOnboardingSummary()?.strategy).toEqual({ strategyId: 'trend-continuation', overrides: {} });
});

describe('three questions, one at a time', () => {
  it('counts three, never writes an unanswered question, and saves exactly the three taps', async () => {
    render(<OnboardingPage />);
    await screen.findByRole('button', { name: 'Weekly' });
    expect(screen.getByText('Question 1 of 3', { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Weekly' }));
    expect(screen.getByText('Question 2 of 3', { exact: false })).toBeTruthy();
    // Risk is asked in the first run only, so there is no risk question here.
    for (const name of ['Cautious', 'Balanced', 'Aggressive']) expect(screen.queryByRole('button', { name })).toBeNull();
    for (const name of ['Ride momentum', 'Some']) fireEvent.click(screen.getByRole('button', { name }));
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }));
    await waitFor(() => expect(loadOnboardingSummary()?.strategy).toEqual({
      strategyId: 'momentum-recovery',
      overrides: { activity: 'weekly', approach: 'waves', growth: 'moderate' },
    }));
  });

  it('leaving after two answers saves nothing', async () => {
    render(<OnboardingPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Weekly' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ride momentum' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(loadOnboardingSummary()?.strategy).toEqual({ strategyId: 'trend-continuation', overrides: {} });
  });
});
