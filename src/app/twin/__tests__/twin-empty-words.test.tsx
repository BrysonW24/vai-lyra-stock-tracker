// @vitest-environment jsdom
/** The How you trade mockup: the subtitle says where the page learns from, with or without a profile yet. */
import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/twin' }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ mode: 'solo' }) }));
vi.mock('@/lib/twin/repo', () => ({ loadTwinReflection: async () => null }));
vi.mock('@/components/Insight', () => ({ Insight: () => null }));

import TwinPage from '@/app/twin/page';

afterEach(() => cleanup());

describe('How you trade, before there is a profile', () => {
  it('reads "Learned from what you watch and practise", not a list of sources', async () => {
    render(await TwinPage());
    expect(screen.getByText('Learned from what you watch and practise')).toBeTruthy();
    expect(screen.queryByText('Watchlist and practice trades')).toBeNull();
  });
});
