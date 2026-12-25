// @vitest-environment jsdom
/** Who sees what on /goal/message. The database hands out whatever it is asked for, so the page's own checks are what is tested. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ data: {} as Record<string, unknown>, user: null as { id: string } | null, open: true as boolean | 'fails', kept: [] as unknown[] | 'fails', asked: [] as string[] }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/goal/message' }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/loop/LoopTry', () => ({ LoopTry: ({ symbol }: { symbol: string }) => <button type="button">Try {symbol}</button> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => at.data }));
vi.mock('@/lib/circle/store', () => ({ CircleStore: class { ownerIds = async () => []; } }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: at.user } }) } }), createSupabaseServiceClient: () => null }));
vi.mock('@/lib/goal-messages/owner', () => ({
  getsGoalMessages: async () => {
    if (at.open === 'fails') throw new Error('down');
    return at.open;
  },
}));
vi.mock('@/lib/goal-messages/read', async () => {
  const { EXAMPLE_PICTURES } = await import('@/lib/goal-messages/example');
  return {
    closesReader: () => async () => null,
    readPictures: async () => EXAMPLE_PICTURES,
    readKeptMessages: async (_client: unknown, userId: string) => {
      at.asked.push(userId);
      if (at.kept === 'fails') throw new Error('down');
      return at.kept;
    },
  };
});
const { default: Page } = await import('../page');
const { EXAMPLE_PAST } = await import('@/lib/goal-messages/example');

const show = async (day?: string) => render(await Page({ searchParams: Promise.resolve(day ? { day } : {}) }));
const words = () => document.body.textContent?.replace(/\u00a0/g, ' ') ?? '';

beforeEach(() => {
  Object.assign(at, { data: { mode: 'supabase', portfolio: [], signals: [] }, user: { id: 'me' }, open: true, kept: EXAMPLE_PAST.map((row) => row.message), asked: [] });
});
afterEach(cleanup);

describe('/goal/message', () => {
  it('opens the newest message, with the others under it', async () => {
    await show();
    expect(at.asked).toEqual(['me']);
    expect(words()).toContain('Tue 22 Dec');
    expect(screen.getByRole('button', { name: 'Try HLSX' })).toBeTruthy();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).not.toContain('/goal/message?day=2026-12-22');
  });

  it('opens the message of the day asked for, and the newest for a day with none', async () => {
    await show('2026-12-16');
    expect(screen.getByRole('button', { name: 'Try NWIA' })).toBeTruthy();
    cleanup();
    await show('2020-01-01');
    expect(screen.getByRole('button', { name: 'Try HLSX' })).toBeTruthy();
  });

  it('reads no message for an account it is not open to, or one that could not be told', async () => {
    at.open = false;
    await show();
    expect(words()).toContain('not open to your account');
    cleanup();
    at.open = 'fails';
    await show();
    expect(words()).toContain('could not load your goal messages');
    expect(words()).not.toContain('HLSX');
    expect(at.asked).toEqual([]);
  });

  it('reads no message for a visitor', async () => {
    for (const change of [{ user: null }, { data: { mode: 'supabase', lookAround: true } }, { data: { mode: 'solo' } }]) {
      Object.assign(at, { user: { id: 'me' }, data: { mode: 'supabase' } }, change);
      await show();
      expect(words()).toContain('Sign in to see your goal messages.');
      cleanup();
    }
    expect(at.asked).toEqual([]);
  });

  it('tells a failed read from having none', async () => {
    at.kept = 'fails';
    await show();
    expect(words()).toContain('could not load your goal messages');
    cleanup();
    at.kept = [];
    await show();
    expect(words()).toContain('No goal messages yet');
  });
});
