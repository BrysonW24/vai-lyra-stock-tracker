// @vitest-environment jsdom
/**
 * From the walk of live 0.635.0 (Lyra-walk, 21 Dec):
 * - an empty list steps aside while the add form's More is open, as the render's "Adding" frame draws it;
 * - a met rule has no tag on the row's face, as the render draws it (ruling, 21 Dec): an account's opened
 *   row says which rule was met and at which scan, and Solo, which sends no alerts, says nothing;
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
import { scanTimeWords } from '@/lib/price-as-of';
import { SCORE_BANDS_LINES } from '@/lib/score-bands';
import { UNIVERSE_TICKERS } from '@/lib/universe';
import type { WatchlistRow } from '@/types/scanner';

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
  // It used to step aside while More was open, when the form sat above it. The form is under the list now
  // (v3 review, names before forms), so a card that went away would move More from under the finger.
  it.each([false, true])('stays where it is while More is open and after it closes (Solo: %s)', async (soloMode) => {
    device();
    const { container } = render(<><AddWatchRuleForm /><WatchTriggers rows={[]} signals={[]} soloMode={soloMode} /></>);
    await waitFor(() => expect(container.querySelector('[data-watchlist-empty]')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    // The line under the list names the score bands while More is open.
    await waitFor(() => expect(container.querySelector('[data-watchlist-source]')?.textContent).toContain(SCORE_BANDS_LINES[0]));
    expect(container.querySelector('[data-watchlist-empty]')?.textContent).toContain('Not watching anything yet.');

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
  const met = (changes: Partial<WatchlistRow> = {}): WatchlistRow => ({
    ...demoDashboardData.watchlist[0]!, symbol: 'MET', targetBuyZone: 100, distanceToTarget: -4, levelUnchecked: false, triggerState: 'triggered', scanned: true, signalScore: 73, targetSignalScore: 60, ...changes,
  });
  const phoneRow = (container: HTMLElement, symbol: string) => container.querySelector(`[data-watch-list] a[href="/tickers/${symbol}"]`)!.closest('li')!.textContent!;

  it('puts a scan\'s time on its exchange\'s own clock, whatever clock the machine keeps', () => {
    expect(scanTimeWords('2026-12-18T20:32:00Z', 'MET')).toBe('Fri 18 Dec, 15:32 New York');
    expect(scanTimeWords('2026-12-18T20:32:00Z', 'BHP.AX')).toBe('Sat 19 Dec, 07:32 Sydney');
    expect(scanTimeWords(null, 'MET')).toBeNull();
    expect(scanTimeWords('not a time', 'MET')).toBeNull();
  });

  it('on an account has no tag on the row, and the opened row says which rule was met and at which scan', () => {
    const { container } = render(<WatchTriggers rows={[met({ ruleReadAt: '2026-12-18T20:32:00Z' })]} signals={[]} soloMode={false} />);
    const row = phoneRow(container, 'MET');
    // Once, in the opened row: not also as a tag beside the price.
    expect(row.match(/Alert rule met/g)).toHaveLength(1);
    expect(row).toContain('Rule: a score of 60 or more, at or under your');
    expect(row).toContain('Price is below your level · Alert rule met at the last scan, Fri 18 Dec, 15:32 New York');
  });

  it('on an account says it plainly when the scan\'s time is not known', () => {
    const { container } = render(<WatchTriggers rows={[met()]} signals={[]} soloMode={false} />);
    const row = phoneRow(container, 'MET');
    expect(row.match(/Alert rule met/g)).toHaveLength(1);
    expect(row).not.toContain('at the last scan');
  });

  /** The wide table's rule cell for a name: the column headed "Alert". */
  const tableCell = (container: HTMLElement, symbol: string) => {
    const table = container.querySelector('[data-watch-table]')!;
    const column = [...table.querySelectorAll('thead th')].findIndex((heading) => heading.textContent?.trim().startsWith('Alert'));
    const row = table.querySelector(`a[href="/tickers/${symbol}"]`)!.closest('tr')!;
    expect(column).toBeGreaterThan(0);
    return row.querySelectorAll('td')[column]!.textContent;
  };

  it('on an account keeps its word in the wide table\'s own column, which is not a tag on the row', () => {
    const { container } = render(<WatchTriggers rows={[met()]} signals={[]} soloMode={false} />);
    expect(tableCell(container, 'MET')).toBe('triggered');
  });

  it('on Solo is not said in the wide table either, while a rule that is not met still says so', async () => {
    device();
    // ADBE is under its level and at its score, so its rule is met.
    addLocalWatchItem({ symbol: 'ADBE', targetBuyPrice: adbe[0]!.close + 100, targetSignalScore: 60 });
    const { container, unmount } = render(<WatchTriggers rows={[]} signals={adbe} soloMode />);
    await waitFor(() => expect(container.querySelector('[data-watch-table] a[href="/tickers/ADBE"]')).toBeTruthy());
    expect(tableCell(container, 'ADBE')).toBe('');
    unmount();

    device();
    // Far above its level: not met.
    addLocalWatchItem({ symbol: 'ADBE', targetBuyPrice: 1, targetSignalScore: 60 });
    const second = render(<WatchTriggers rows={[]} signals={adbe} soloMode />);
    await waitFor(() => expect(second.container.querySelector('[data-watch-table] a[href="/tickers/ADBE"]')).toBeTruthy());
    expect(tableCell(second.container, 'ADBE')).not.toBe('');
    expect(tableCell(second.container, 'ADBE')).not.toBe('triggered');
  });

  it('on Solo, which sends no alerts, is not said at all', async () => {
    device();
    // Under its level and at its score: the rule is met.
    addLocalWatchItem({ symbol: 'ADBE', targetBuyPrice: adbe[0]!.close + 100, targetSignalScore: 60 });
    const { container } = render(<WatchTriggers rows={[]} signals={adbe} soloMode simple />);
    await waitFor(() => expect(container.querySelector('[data-watch-list] > li')?.textContent).toContain('Price is below your level'));
    const row = container.querySelector('[data-watch-list] > li')!.textContent!;
    expect(row).not.toMatch(/rule met/i);
    expect(row).not.toContain('Price is below your level ·');
    // The reader's own rule and where the price sits against it are still there.
    expect(row).toContain('Rule: a score of 60 or more');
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
