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

it('applies first-run risk, lets the reader pick a different rule and saves only after confirmation', async () => {
  saveOnboardingSummary({
    onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0,
    riskComfort: 'experimental', skipped: ['strategy'], strategy: { strategyId: 'trend-continuation', overrides: { rsiMax: 47 } },
  });
  render(<OnboardingPage />);
  const weekly = await screen.findByRole('button', { name: 'Weekly' });
  expect(screen.getByText('1 of 4', { exact: false })).toBeTruthy();
  fireEvent.click(weekly);
  // The first-run answer (experimental -> Aggressive) is shown as picked on the risk question, and saved only once tapped.
  expect(screen.getByRole('button', { name: 'Aggressive' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'Aggressive' }));
  fireEvent.click(screen.getByRole('button', { name: 'Ride momentum' }));
  fireEvent.click(screen.getByRole('button', { name: 'Some' }));
  expect(screen.getByRole('heading', { name: 'Breakout Watch' })).toBeTruthy();
  expect(screen.getByText('Not measured yet')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'See all seven' }));
  fireEvent.click(screen.getByRole('button', { name: /Oversold Bounce/ }));
  expect(loadOnboardingSummary()?.strategy?.strategyId).toBe('trend-continuation');
  fireEvent.click(screen.getByRole('button', { name: 'Use this' }));
  await waitFor(() => expect(loadOnboardingSummary()?.strategy).toEqual({
    strategyId: 'oversold-bounce',
    overrides: { activity: 'weekly', approach: 'waves', growth: 'moderate', risk: 'aggressive', rsiMax: 47 },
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

describe('four questions, one at a time', () => {
  it('counts four, never writes an unanswered question, and saves exactly the four taps', async () => {
    render(<OnboardingPage />);
    await screen.findByRole('button', { name: 'Weekly' });
    expect(screen.getByText('1 of 4', { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Weekly' }));
    expect(screen.getByText('2 of 4', { exact: false })).toBeTruthy();
    // No first-run risk answer exists, so nothing is picked on the risk question.
    for (const name of ['Cautious', 'Balanced', 'Aggressive']) expect(screen.getByRole('button', { name }).getAttribute('aria-pressed')).toBe('false');
    for (const name of ['Balanced', 'Ride momentum', 'Some']) fireEvent.click(screen.getByRole('button', { name }));
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }));
    await waitFor(() => expect(loadOnboardingSummary()?.strategy).toEqual({
      strategyId: 'momentum-recovery',
      overrides: { activity: 'weekly', risk: 'balanced', approach: 'waves', growth: 'moderate' },
    }));
  });

  it('leaving after two answers saves nothing', async () => {
    render(<OnboardingPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Weekly' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cautious' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(loadOnboardingSummary()?.strategy).toEqual({ strategyId: 'trend-continuation', overrides: {} });
  });
});
