// @vitest-environment jsdom
/**
 * Row 438 (V4-075, V4-076). /settings by address still read "enabled" down a ticker list, and
 * /usage named a "Surface heatmap" and showed an old visit as the raw path "/onboarding".
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsPanel } from '@/components/SettingsPanel';
import { UsageDashboard } from '@/components/UsageDashboard';
import { demoDashboardData } from '@/lib/demo-data';
import { summarizeUsage, emptyUsage } from '@/lib/usage';
import type { DashboardData } from '@/types/scanner';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/settings' }));

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

const NOW = '2026-12-13T00:00:00.000Z';

describe('/settings on an account (row 438)', () => {
  it('says a name is scanned or paused, never "enabled"', () => {
    const tickers = demoDashboardData.tickers.map((ticker, i) => (i === 0 ? { ...ticker, isActive: false } : ticker));
    const data: DashboardData = { ...demoDashboardData, mode: 'supabase', tickers };
    const { container } = render(<SettingsPanel data={data} />);
    fireEvent.click(screen.getByRole('button', { name: `All ${tickers.length}` }));
    fireEvent.click(screen.getByRole('button', { name: `Show all ${tickers.length}` }));
    const cells = Array.from(container.querySelectorAll('[data-status]')).map((cell) => cell.textContent);
    expect(cells).toContain('Scanned');
    expect(cells).toContain('Paused');
    expect(cells).not.toContain('Enabled');
  });

  it('puts the names first on a phone, then the rows to the other settings', () => {
    render(<SettingsPanel data={{ ...demoDashboardData, mode: 'supabase' }} navigation={<p>VIEW SETTINGS</p>} />);
    expect(screen.getByText('VIEW SETTINGS').closest('aside')?.className).not.toContain('order-first');
  });
});

describe('/usage (row 438)', () => {
  it('names an old setup visit "Setup", not "/onboarding"', () => {
    const record = { ...emptyUsage(NOW), bySurface: { '/onboarding': { visits: 3, ms: 60_000 } } };
    expect(summarizeUsage(record).surfaces[0].label).toBe('Setup');
  });

  it('speaks of pages, not surfaces', () => {
    const record = { ...emptyUsage(NOW), sessions: 2, bySurface: { '/onboarding': { visits: 3, ms: 60_000 }, '/portfolio': { visits: 1, ms: 5_000 } } };
    window.localStorage.setItem('lyra.usage.v1', JSON.stringify(record));
    render(<UsageDashboard />);
    // One list since account-usage.html (17 Dec): the heat grid and the second list said the same thing.
    expect(screen.getByRole('heading', { name: 'Pages you use most' })).toBeTruthy();
    const body = document.body.textContent ?? '';
    expect(body).not.toMatch(/surface/i);
    expect(body).not.toContain('/onboarding');
    expect(within(screen.getByRole('region', { name: 'Pages you use most' })).getByText('Setup')).toBeTruthy();
  });
});
