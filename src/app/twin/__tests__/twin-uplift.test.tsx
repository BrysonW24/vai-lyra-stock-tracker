// @vitest-environment jsdom
/** How you trade: each state says why it looks as it does, and the rows read as drawn. */
import type { ReactNode } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
const twin = vi.hoisted(() => ({ value: null as unknown, mode: 'supabase', user: null as unknown, checkFails: false }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ mode: twin.mode }) }));
vi.mock('@/lib/twin/repo', () => ({ loadTwinReflection: async () => twin.value }));
vi.mock('@/lib/supabase/server', () => ({
  getSessionUser: async () => {
    if (twin.checkFails) throw new Error('auth is down');
    return twin.user;
  },
}));

import TwinPage from '@/app/twin/page';

afterEach(() => {
  cleanup();
  Object.assign(twin, { value: null, mode: 'supabase', user: null, checkFails: false });
});

const SUMMARY = 'Your practice trades run larger than a balanced plan would.';
const reflection = (topThemes: Array<{ key: string; sharePct: number }>, interactions: number) => ({
  hasEnoughData: true,
  headline: '',
  observations: [],
  reconciliation: { statedRisk: 'balanced', revealedRisk: 'bold', gap: 'bolder-than-stated', summary: SUMMARY, factors: ['You hold through falls of more than 10%.'] },
  topThemes,
  topSymbols: [],
  topSignalKinds: [],
  stageLean: null,
  interactions,
});

describe('How you trade', () => {
  it('says how many actions the attention shares rest on, behind Why Lyra says so', async () => {
    twin.value = reflection([{ key: 'AI chips', sharePct: 46 }, { key: 'Power grid', sharePct: 12 }], 14);
    render(await TwinPage());
    expect(screen.getByText('46%')).toBeTruthy();
    const count = screen.getByText('The attention shares come from 14 things you watched or practised, recent ones counting more.');
    expect(within(count.closest('details')!).getByText('Why Lyra says so')).toBeTruthy();
  });

  it('shows the summary under Why Lyra says so while it is closed, and the reasons inside it', async () => {
    twin.value = reflection([], 5);
    render(await TwinPage());
    const row = screen.getByText('Why Lyra says so').closest('li')!;
    const summary = within(row).getByText(SUMMARY);
    // Outside the part that opens, so it shows while the row is closed.
    expect(summary.closest('details')).toBeNull();
    expect(within(row).getByText('You hold through falls of more than 10%.').closest('details')).not.toBeNull();
    expect(screen.getAllByText(SUMMARY)).toHaveLength(1);
  });

  it('says how often each signal showed up', async () => {
    twin.value = { ...reflection([], 5), topSignalKinds: [{ key: 'momentum', label: 'Early turns', count: 9 }, { key: 'bottleneck', label: 'Bottlenecks', count: 1 }] };
    render(await TwinPage());
    expect(within(screen.getByText('Early turns').closest('li')!).getByText('9 times')).toBeTruthy();
    expect(within(screen.getByText('Bottlenecks').closest('li')!).getByText('1 time')).toBeTruthy();
  });

  it('says no count where no theme stands out', async () => {
    twin.value = reflection([], 5);
    render(await TwinPage());
    expect(screen.getByText('No one theme stands out yet')).toBeTruthy();
    expect(screen.queryByText(/things you watched or practised/)).toBeNull();
  });
});

describe('How you trade, with no profile to show', () => {
  const link = (name: string) => screen.getByRole('link', { name }).getAttribute('href');

  it('says Lyra is still learning for a signed-in reader with little history, in the drawn words', async () => {
    twin.value = { ...reflection([], 2), hasEnoughData: false, observations: ['Watch a few names, build your watchlist, and paper-trade some setups.'] };
    render(await TwinPage());
    expect(screen.getByText('Lyra is still learning how you trade')).toBeTruthy();
    // How many it has is said; what it would read from two is not.
    expect(screen.getByText('2 things so far, and it takes 3.')).toBeTruthy();
    expect(screen.queryByText(/%|attention/)).toBeNull();
    expect(screen.queryByText(/paper-trade/)).toBeNull();
    expect(link('Add a name to watch')).toBe('/watchlist');
  });

  it('asks a guest to sign in, and does not read like an outage', async () => {
    render(await TwinPage());
    expect(screen.getByText('Sign in to see how you trade')).toBeTruthy();
    expect(link('Sign in')).toBe('/auth/login');
    expect(screen.queryByText(/unavailable|could not load/i)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Add a name to watch' })).toBeNull();
  });

  it('says the profile could not load for a signed-in reader, with a way to try again', async () => {
    twin.user = { id: 'reader-1' };
    render(await TwinPage());
    expect(screen.getByText('Lyra could not load your trading profile')).toBeTruthy();
    expect(link('Try again')).toBe('/twin');
    expect(screen.queryByText(/Sign in to see/)).toBeNull();
  });

  it('does not ask a reader to sign in when the sign-in check itself fails', async () => {
    twin.checkFails = true;
    render(await TwinPage());
    expect(screen.getByText('Lyra could not load your trading profile')).toBeTruthy();
    expect(screen.queryByText(/Sign in to see/)).toBeNull();
  });

  it.each(['solo', 'demo'])('says profiles need an account on a site with none (%s)', async (mode) => {
    twin.mode = mode;
    twin.user = { id: 'never-asked' };
    render(await TwinPage());
    expect(screen.getByText('Trading profiles need an account')).toBeTruthy();
    expect(link('Add a name to watch')).toBe('/watchlist');
  });
});

