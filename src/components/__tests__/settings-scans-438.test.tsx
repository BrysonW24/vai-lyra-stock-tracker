// @vitest-environment jsdom
/**
 * Row 438 (V4-075): on an account, /settings said "Ticker universe" over a 62-row table. It is now
 * headed "What Lyra scans", says in one line how many names are scanned and how many are paused,
 * and keeps the list behind one fold with a 44px summary.
 */
import { cleanup, render, screen } from '@testing-library/react';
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
    expect(screen.getByRole('heading', { level: 1, name: 'What Lyra scans' })).toBeTruthy();
    expect(container.querySelector('[data-scan-summary]')?.textContent).toBe(`Lyra scans ${data.tickers.length} names.`);
    const summary = container.querySelector('details > summary') as HTMLElement;
    expect(summary.textContent).toBe(`Show all ${data.tickers.length} names`);
    expect(summary.className).toContain('min-h-11');
    expect(screen.queryByText('Ticker universe')).toBeNull();
  });

  it('counts the paused names', () => {
    const tickers = demoDashboardData.tickers.map((ticker, i) => (i < 2 ? { ...ticker, isActive: false } : ticker));
    const { container } = render(<SettingsPanel data={account(tickers)} />);
    expect(container.querySelector('[data-scan-summary]')?.textContent).toBe(`Lyra scans ${tickers.length - 2} names, and 2 are paused.`);
    expect(container.querySelectorAll('tbody tr')).toHaveLength(tickers.length);
  });
});
