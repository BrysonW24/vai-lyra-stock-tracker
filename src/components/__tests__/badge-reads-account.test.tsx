// @vitest-environment jsdom
/** The header badge reads the account on load: no account menu has to be opened first. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ current: { user: { id: 'u1' } } as { user: { id: string } } | null, authListener: null as null | ((event: string, session: { user: { id: string } } | null) => void) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: session.current } }),
      onAuthStateChange: (cb: (event: string, session: { user: { id: string } } | null) => void) => {
        session.authListener = cb;
        return { data: { subscription: { unsubscribe: () => { session.authListener = null; } } } };
      },
    },
  }),
}));

import { AlertStatusBadge } from '@/components/AlertStatusBadge';
import { loadAlertPrefs, readAccountSnooze } from '@/lib/alert-prefs';

const calls: { url: string; method?: string; body?: string }[] = [];
let account: { perStockPings: boolean; alertMode: string; timezone: string; quietHoursEnabled?: boolean } = { perStockPings: false, alertMode: 'live', timezone: 'Australia/Sydney' };

beforeEach(() => {
  calls.length = 0;
  session.current = { user: { id: 'u1' } };
  account = { perStockPings: false, alertMode: 'live', timezone: 'Australia/Sydney' };
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
    configurable: true,
  });
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'America/New_York' } as Intl.ResolvedDateTimeFormatOptions);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method, body: init?.body as string | undefined });
    return { json: async () => ({ snoozedUntil: null, preferences: account }) };
  }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('alert badge when the account read fails', () => {
  it.each([
    ['offline', () => Promise.reject(new Error('offline'))],
    ['non-JSON', () => Promise.resolve({ json: async () => { throw new Error('not json'); } })],
    ['a demo reply', () => Promise.resolve({ json: async () => ({ demo: true }) })],
  ])('stays neutral, never a green Alerts on, on %s', async (_name, reply) => {
    vi.stubGlobal('fetch', vi.fn(reply));
    render(<AlertStatusBadge />);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.getByText('Alerts')).toBeTruthy();
    expect(screen.queryByText('Alerts on')).toBeNull();
  });
});

describe('alert badge on a fresh load', () => {
  it('shows a neutral placeholder, never Alerts on, before the account read returns', async () => {
    render(<AlertStatusBadge />);
    expect(screen.getByText('Alerts')).toBeTruthy();
    expect(screen.queryByText('Alerts on')).toBeNull();
    await waitFor(() => expect(screen.queryByText('Alerts')).toBeNull());
  });

  it('says Not set, not Alerts on, for an account with no chosen mode, without the menu being opened', async () => {
    render(<AlertStatusBadge />);
    await waitFor(() => expect(screen.getByText('Not set')).toBeTruthy());
    expect(screen.queryByText('Alerts on')).toBeNull();
  });

  it('stores the device timezone on load', async () => {
    render(<AlertStatusBadge />);
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(JSON.parse(calls.find((c) => c.method === 'PATCH')!.body!)).toEqual({ preferences: { timezone: 'America/New_York' } });
  });

  // This device's default is Quiet hours over Live; each row differs from it, so the badge must have read the account.
  it.each([
    ['muted', false, true, 'Alerts off', 'Alerts off - tap to turn them on'],
    ['quiet', true, true, 'Alerts on', 'Alerts on, quiet 22:00 to 07:00, only the important ones - tap to change'],
    ['custom', true, false, 'Alerts on', 'Alerts on - tap to change'],
  ])('shows the account\'s %s mode, not the device default, without the menu', async (alertMode, perStockPings, quietHoursEnabled, label, title) => {
    account = { perStockPings, alertMode, timezone: 'America/New_York', quietHoursEnabled };
    render(<AlertStatusBadge />);
    await waitFor(() => expect(screen.getByRole('button', { name: label }).getAttribute('title')).toBe(title));
    expect(screen.queryByText('Not set')).toBeNull();
  });

  it('asks the server nothing for a signed-out visitor', async () => {
    session.current = null;
    render(<AlertStatusBadge />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toHaveLength(0);
  });

  it('reads a neutral Alerts, never Alerts on, for a signed-out visitor (the demo tour has no alerts)', async () => {
    session.current = null;
    render(<AlertStatusBadge />);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.getByText('Alerts')).toBeTruthy();
    expect(screen.queryByText('Alerts on')).toBeNull();
  });
});

describe('a reply with a snooze and no preferences', () => {
  it('applies and saves the snooze on this device and counts as an answer', async () => {
    const until = new Date(Date.now() + 3_600_000).toISOString();
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ snoozedUntil: until }) })));
    expect(await readAccountSnooze()).toBe(true);
    expect(loadAlertPrefs().mutedUntil).toBe(Date.parse(until));
  });
});

describe('a neutral badge recovers and explains itself', () => {
  const failing = () => vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({}) })));

  it('re-reads on window focus after a failed read', async () => {
    failing();
    render(<AlertStatusBadge />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByText('Alerts')).toBeTruthy();
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ snoozedUntil: null, preferences: account }) })));
    // Within 30 seconds of the last read a focus is ignored; after that it re-reads.
    const t = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(t + 31_000);
    act(() => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(screen.getByText('Not set')).toBeTruthy());
  });

  it('keeps a settled badge when a later refresh fails, and reads at most once every 30 seconds', async () => {
    account = { perStockPings: true, alertMode: 'quiet', timezone: 'America/New_York' };
    render(<AlertStatusBadge />);
    const settled = () => screen.getByRole('button', { name: 'Alerts on' }).getAttribute('title');
    await waitFor(() => expect(settled()).toBe('Alerts on, quiet 22:00 to 07:00, only the important ones - tap to change'));
    const fetchCount = () => (fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length;
    const afterFirst = fetchCount();
    // A focus straight away is throttled: no request.
    act(() => void window.dispatchEvent(new Event('focus')));
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchCount()).toBe(afterFirst);
    // Later, the API fails on refocus: the real mode label stays, never neutral Alerts.
    const t = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(t + 31_000);
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({}) })));
    act(() => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect((fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 20));
    expect(settled()).toBe('Alerts on, quiet 22:00 to 07:00, only the important ones - tap to change');
    expect(screen.queryByText('Alerts')).toBeNull();
  });

  it('updates when the reader signs in without a reload', async () => {
    session.current = null;
    render(<AlertStatusBadge />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByText('Alerts')).toBeTruthy();
    session.current = { user: { id: 'u1' } };
    act(() => session.authListener?.('SIGNED_IN', session.current));
    await waitFor(() => expect(screen.getByText('Not set')).toBeTruthy());
  });

  it('a tap says why: sign in when signed out', async () => {
    session.current = null;
    render(<AlertStatusBadge />);
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('status').textContent).toBe('Sign in to set up alerts');
  });

  it('a tap says it is checking, not that it failed, while the first read is still going', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    render(<AlertStatusBadge />);
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('status').textContent).toBe('Checking your alert settings');
  });

  it('a tap says why and retries when the read failed', async () => {
    failing();
    render(<AlertStatusBadge />);
    await new Promise((r) => setTimeout(r, 20));
    const before = (fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length;
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('status').textContent).toBe('Could not read your alert settings. Tap to retry.');
    await waitFor(() => expect((fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBeGreaterThan(before));
  });
});

describe('an account change never shows the last account\'s mode', () => {
  it('SIGNED_OUT inside the throttle window goes neutral at once; then a failing read for account B stays neutral', async () => {
    account = { perStockPings: true, alertMode: 'live', timezone: 'America/New_York' };
    render(<AlertStatusBadge />);
    await waitFor(() => expect(screen.getByText('Alerts on')).toBeTruthy());
    // Signed out within 30 seconds of the last read: not throttled, no read, neutral Alerts and no Alerts on.
    session.current = null;
    act(() => session.authListener?.('SIGNED_OUT', null));
    await waitFor(() => expect(screen.getByText('Alerts')).toBeTruthy());
    expect(screen.queryByText('Alerts on')).toBeNull();
    // Account B signs in, and its read fails: neutral, never account A's label from this device's saved prefs.
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({}) })));
    session.current = { user: { id: 'u2' } };
    act(() => session.authListener?.('SIGNED_IN', session.current));
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.getByText('Alerts')).toBeTruthy();
    expect(screen.queryByText('Alerts on')).toBeNull();
  });
});
