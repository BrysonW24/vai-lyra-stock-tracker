// @vitest-environment jsdom
/**
 * Row 438 (V4-076). /usage named a "Surface heatmap" and showed an old visit as the raw path "/onboarding".
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UsageDashboard } from '@/components/UsageDashboard';
import { summarizeUsage, emptyUsage } from '@/lib/usage';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/settings' }));

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

const NOW = '2026-12-13T00:00:00.000Z';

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
