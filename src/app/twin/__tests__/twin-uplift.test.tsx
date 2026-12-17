// @vitest-environment jsdom
/** How you trade: the attention shares say how many actions they rest on. */
import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ mode: 'live' }) }));
const twin = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/lib/twin/repo', () => ({ loadTwinReflection: async () => twin.value }));

import TwinPage from '@/app/twin/page';

afterEach(cleanup);

const reflection = (topThemes: Array<{ key: string; sharePct: number }>, interactions: number) => ({
  hasEnoughData: true,
  headline: '',
  observations: [],
  reconciliation: { statedRisk: 'balanced', revealedRisk: 'bold', gap: 'bolder-than-stated', summary: 'Your practice trades run larger than a balanced plan would.', factors: [] },
  topThemes,
  topSymbols: [],
  topSignalKinds: [],
  stageLean: null,
  interactions,
});

describe('How you trade', () => {
  it('says how many actions the attention shares rest on', async () => {
    twin.value = reflection([{ key: 'AI chips', sharePct: 46 }, { key: 'Power grid', sharePct: 12 }], 14);
    render(await TwinPage());
    expect(screen.getByText('46%')).toBeTruthy();
    expect(screen.getByText('From 14 things you watched or practised, recent ones counting more.')).toBeTruthy();
  });

  it('says no count where no theme stands out', async () => {
    twin.value = reflection([], 5);
    render(await TwinPage());
    expect(screen.getByText('No one theme stands out yet')).toBeTruthy();
    expect(screen.queryByText(/things you watched or practised/)).toBeNull();
  });
});
