// @vitest-environment jsdom
/**
 * Row 438 (V4-075): on an account, /settings said "Ticker universe" over a 62-row table. It is now
 * headed "What Lyra scans", says in one line how many names are scanned and how many are paused,
 * and keeps the list behind one fold with a 44px summary.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsPanel } from '@/components/SettingsPanel';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/settings' }));

afterEach(cleanup);

const account = (tickers = demoDashboardData.tickers): DashboardData => ({ ...demoDashboardData, mode: 'supabase', tickers });

describe('What Lyra scans, on an account (row 438)', () => {
  it('says how many names are scanned, and keeps the list behind one fold', () => {
    const data = account();
    const { container } = render(<SettingsPanel data={data} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Scan list' })).toBeTruthy();
    expect(container.querySelector('[aria-label="Scan list"]')?.textContent).toContain(`What Lyra scans${data.tickers.length}names`);
    expect(container.querySelector('[data-scan-summary]')).toBeNull();
    // Rows, not a table (account-scan-list.html): the first few, then one button for the rest.
    expect(container.querySelectorAll('li[data-name]')).toHaveLength(5);
    const more = screen.getByRole('button', { name: `Show all ${data.tickers.length}` });
    expect(more.className).toContain('min-h-11');
    fireEvent.click(more);
    expect(container.querySelectorAll('li[data-name]')).toHaveLength(data.tickers.length);
    expect(screen.queryByText('Ticker universe')).toBeNull();
  });

  it('counts the paused names', () => {
    const tickers = demoDashboardData.tickers.map((ticker, i) => (i < 2 ? { ...ticker, isActive: false } : ticker));
    const { container } = render(<SettingsPanel data={account(tickers)} />);
    expect(container.querySelector('[aria-label="Scan list"]')?.textContent).toContain(`What Lyra scans${tickers.length - 2}names`);
    expect(container.querySelector('[data-scan-summary]')?.textContent).toBe('2 paused');
    fireEvent.click(screen.getByRole('button', { name: `All ${tickers.length}` }));
    fireEvent.click(screen.getByRole('button', { name: `Show all ${tickers.length}` }));
    expect(container.querySelectorAll('li[data-name]')).toHaveLength(tickers.length);
  });
});

describe('a list that could not be read', () => {
  it('says so, with no figure, search, chips or sort', () => {
    const { container } = render(<SettingsPanel data={{ ...account([]), unavailable: true }} />);
    expect(screen.getByText('Lyra could not load the scan list just now.')).toBeTruthy();
    expect(container.textContent).not.toMatch(/\b0 names?\b/);
    expect(container.querySelector('[data-scan-summary]')).toBeNull();
    expect(screen.queryByLabelText('Find a name')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Sort/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^All \d+$/ })).toBeNull();
  });

  it('keeps 0 for a read that really returned no names', () => {
    const { container } = render(<SettingsPanel data={account([])} />);
    expect(container.querySelector('[aria-label="Scan list"]')?.textContent).toContain('What Lyra scans0names');
    expect(screen.queryByText('Lyra could not load the scan list just now.')).toBeNull();
    expect(screen.getByLabelText('Find a name')).toBeTruthy();
  });
});

/** The choices the Sort button opens. */
const sortChoices = () => {
  fireEvent.click(screen.getByRole('button', { name: /^Sort/ }));
  return within(screen.getByRole('dialog')).getAllByRole('button').map((button) => button.textContent ?? '');
};

describe('the sort menu', () => {
  it('has no sector options while every sector is the same, and gets them when the list spans more', () => {
    const same = demoDashboardData.tickers.map((ticker) => ({ ...ticker, sector: 'Technology' }));
    const { unmount } = render(<SettingsPanel data={account(same)} />);
    expect(sortChoices().some((text) => text.startsWith('Sector'))).toBe(false);
    unmount();
    const mixed = same.map((ticker, i) => (i === 0 ? { ...ticker, sector: 'Energy' } : ticker));
    render(<SettingsPanel data={account(mixed)} />);
    expect(sortChoices().filter((text) => text.startsWith('Sector'))).toHaveLength(1);
  });
});
