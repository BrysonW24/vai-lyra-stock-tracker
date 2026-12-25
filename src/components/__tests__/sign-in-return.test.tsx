// @vitest-environment jsdom
/** Signing in from a button on a page comes back to that page. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => vi.fn());
const signInWithPassword = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ usePathname: () => '/track-record', useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { signInWithPassword, getSession: async () => ({ data: { session: null } }) } }),
}));
vi.mock('@/components/DualLauncher', () => ({ DualLauncher: () => null }));
vi.mock('@/components/RatingPrompt', () => ({ RatingPrompt: () => null }));
vi.mock('@/components/DemoConversionCta', () => ({ DemoConversionCta: () => null }));
vi.mock('@/components/AlertStatusBadge', () => ({ AlertStatusBadge: () => null }));
vi.mock('@/components/AccountMenu', () => ({ AccountMenu: () => null }));
vi.mock('@/components/TickerQuickSearch', () => ({ TickerQuickSearch: () => null }));
vi.mock('@/components/simple/ViewModeToggle', () => ({ ViewModeToggle: () => null }));

import { AppShellClient } from '@/components/AppShellClient';
import { AuthForm } from '@/components/auth/AuthForm';
import Loading from '@/app/test-an-idea/loading';
import { LOADING_PATIENCE_MS } from '@/components/LoadingWatchdog';
import { keepSignInReturn, takeSignInReturn } from '@/lib/auth/sign-in-return';
import type { DashboardData } from '@/types/scanner';

const data = { generatedFrom: 'supabase', latestRun: { finishedAt: '2026-12-24T00:00:00Z', status: 'success', timeframe: '1h' } } as unknown as DashboardData;
const at = (pathname: string, search = '', hash = '') => ({ pathname, search, hash });

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  window.sessionStorage.clear();
  push.mockReset();
  signInWithPassword.mockReset().mockResolvedValue({ error: null });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.history.replaceState(null, '', '/');
});

const signIn = async () => {
  render(<AuthForm mode="login" />);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ana@example.com' } });
  fireEvent.change(screen.getByLabelText(/PIN/), { target: { value: '123456' } });
  fireEvent.submit(document.querySelector('form')!);
  await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
  return push.mock.calls[0]![0];
};

describe('signing in from a page', () => {
  it('comes back to the page, and the part of it, where Sign in was pressed', async () => {
    window.history.replaceState(null, '', '/track-record#pretend-trades');
    render(
      <AppShellClient data={data} viewMode="full">
        <a href="/auth/login" onClick={(event) => event.preventDefault()}><span>Sign in to see yours</span></a>
      </AppShellClient>,
    );
    fireEvent.click(screen.getByText('Sign in to see yours'));
    cleanup();
    expect(await signIn()).toBe('/track-record#pretend-trades');
  });

  it('goes to Home when no page was kept', async () => {
    expect(await signIn()).toBe('/');
  });

  it('is used once, not after half an hour, and never for another site or the sign-in pages', () => {
    keepSignInReturn(at('/goal/set', '?a=1'));
    expect(takeSignInReturn()).toBe('/goal/set?a=1');
    expect(takeSignInReturn()).toBe('/');
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T00:00:00Z') });
    keepSignInReturn(at('/goal'));
    vi.setSystemTime(new Date('2026-12-26T00:31:00Z'));
    expect(takeSignInReturn()).toBe('/');
    keepSignInReturn(at('//example.com'));
    expect(takeSignInReturn()).toBe('/');
    keepSignInReturn(at('/\t/example.com'));
    expect(takeSignInReturn()).toBe('/');
    for (const door of ['/auth/signup', '/welcome', '/onboarding']) {
      keepSignInReturn(at(door));
      expect(takeSignInReturn()).toBe('/');
    }
  });
});

it('Test an idea says what it is loading, and offers Reload when the wait is long', () => {
  vi.useFakeTimers();
  render(<Loading />);
  expect(screen.getByRole('status').textContent).toBe("Loading your goal, today's idea and your pretend trades");
  expect(screen.queryByText('Reload')).toBeNull();
  act(() => void vi.advanceTimersByTime(LOADING_PATIENCE_MS + 1));
  expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
});
