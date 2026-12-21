// @vitest-environment jsdom
/**
 * From the walk of live 0.635.0 (Lyra-walk, 21 Dec):
 * - an empty list steps aside while the add form's More is open, as the render's "Adding" frame draws it;
 * - Solo sends no alerts, so a met rule there is "Rule met", never an alert rule;
 * - a Solo row the scan scores says nothing about scoring, whatever the type-ahead's starter list holds;
 * - "Alerts need an account." has a Sign in link only on a site with accounts to sign in to.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const accounts = vi.hoisted(() => ({ exist: false }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => accounts.exist, createSupabaseBrowserClient: () => null }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
// No splits on record: a saved level is read as it was set.
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));

import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { SoloAlertsLine } from '@/components/watchlist/BookAlerts';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { addLocalWatchItem } from '@/lib/local-watchlist';
import { demoDashboardData } from '@/lib/demo-data';
import { SCORE_BANDS_LINES } from '@/lib/score-bands';
import { UNIVERSE_TICKERS } from '@/lib/universe';

afterEach(() => {
  cleanup();
  accounts.exist = false;
});

function device() {
  const kept = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) },
  });
}

const adbe = demoDashboardData.signals.filter((signal) => signal.symbol === 'ADBE');

describe('an empty list while a name is being added', () => {
  it.each([false, true])('steps aside while More is open, and comes back when it closes (Solo: %s)', async (soloMode) => {
    device();
    const { container } = render(<><AddWatchRuleForm /><WatchTriggers rows={[]} signals={[]} soloMode={soloMode} /></>);
    await waitFor(() => expect(container.querySelector('[data-watchlist-empty]')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    await waitFor(() => expect(container.querySelector('[data-watchlist-empty]')).toBeNull());
    expect(container.textContent).not.toContain('Not watching anything yet.');
    // The line under the form is still there, and names the score bands.
    expect(container.querySelector('[data-watchlist-source]')?.textContent).toContain(SCORE_BANDS_LINES[0]);

    fireEvent.click(screen.getByRole('button', { name: 'Less' }));
    await waitFor(() => expect(container.querySelector('[data-watchlist-empty]')?.textContent).toContain('Not watching anything yet.'));
  });

  it('leaves a list with names where it is', async () => {
    device();
    addLocalWatchItem({ symbol: 'ADBE' });
    const { container } = render(<><AddWatchRuleForm /><WatchTriggers rows={[]} signals={adbe} soloMode simple /></>);
    await waitFor(() => expect(container.querySelector('[data-watch-list] > li')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    await waitFor(() => expect(container.querySelector('[data-watchlist-source]')?.textContent).toContain(SCORE_BANDS_LINES[0]));
    expect(container.querySelector('[data-watch-list] > li')?.textContent).toContain('ADBE');
  });
});

describe('a Solo name the scan scores', () => {
  it('is not in the type-ahead\'s starter list, which is why that list cannot answer for the scan', () => {
    expect(adbe).toHaveLength(1);
    expect(UNIVERSE_TICKERS.some((ticker) => ticker.symbol === 'ADBE')).toBe(false);
  });

  it('shows its score and says nothing about not being scored', async () => {
    device();
    addLocalWatchItem({ symbol: 'ADBE' });
    const { container } = render(<WatchTriggers rows={[]} signals={adbe} soloMode simple />);
    await waitFor(() => expect(container.querySelector('[data-watch-list] > li')).toBeTruthy());
    const row = container.querySelector('[data-watch-list] > li')!.textContent!;
    expect(row).toContain(String(adbe[0]!.score));
    expect(row).not.toContain('not scored');
  });
});

describe('a met rule', () => {
  it('is "Rule met" on Solo, which sends no alerts', async () => {
    device();
    // Under its level and at its score: the rule is met.
    addLocalWatchItem({ symbol: 'ADBE', targetBuyPrice: adbe[0]!.close + 100, targetSignalScore: 60 });
    const { container } = render(<WatchTriggers rows={[]} signals={adbe} soloMode simple />);
    await waitFor(() => expect(container.querySelector('[data-watch-list] > li')?.textContent).toContain('Rule met'));
    expect(container.textContent).not.toMatch(/alert rule/i);
    // What the rule is, one tap deeper.
    expect(container.querySelector('[data-watch-list] > li')!.textContent).toContain('Rule: a score of 60 or more');
  });
});

describe('"Alerts need an account."', () => {
  it('is the sentence alone on Solo, with no link to a sign-in page that has no accounts', () => {
    const { container } = render(<SoloAlertsLine />);
    expect(container.textContent).toBe('Alerts need an account.');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('keeps Sign in for a guest on a site with accounts', () => {
    accounts.exist = true;
    render(<SoloAlertsLine />);
    expect(screen.getByText('Alerts need an account.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
  });
});
