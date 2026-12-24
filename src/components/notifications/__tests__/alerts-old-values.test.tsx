// @vitest-environment jsdom
/**
 * Lyra-comms Q1 and N1: every alert setting an account already holds shows the right Alerts control
 * state on the Notifications page and in the account menu, and nothing is written until a tap, so
 * each one keeps sending exactly what it sent (src/lib/__tests__/alerts-control.test.ts runs the router).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationPreferences } from '@/lib/notifications/types';
import { AccountMenu } from '@/components/AccountMenu';
import { PushNotificationSetup } from '../PushNotificationSetup';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push() {}, refresh() {} }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => null,
}));

beforeEach(() => {
  const stored = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value), removeItem: (key: string) => stored.delete(key) },
    configurable: true,
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  // The device's zone matches the account's, so reading the account writes nothing back.
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Australia/Sydney' } as Intl.ResolvedDateTimeFormatOptions);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const later = () => new Date(Date.now() + 3_600_000).toISOString();

/** What /api/notifications returns for each stored setting (alert_mode, quiet_hours_enabled, mute_all, muted_until). */
const STORED: Array<{
  name: string;
  account: Partial<NotificationPreferences>;
  snooze: boolean;
  shows: 'On' | 'Quiet hours' | 'Muted' | null;
  important: boolean;
}> = [
  { name: 'never chose (no alert mode)', account: { alertMode: 'live', perStockPings: false, quietHoursEnabled: true }, snooze: false, shows: null, important: false },
  { name: 'Live with quiet hours', account: { alertMode: 'live', perStockPings: true, quietHoursEnabled: true }, snooze: false, shows: 'Quiet hours', important: false },
  { name: 'Live without quiet hours', account: { alertMode: 'live', perStockPings: true, quietHoursEnabled: false }, snooze: false, shows: 'On', important: false },
  { name: 'Quiet with quiet hours', account: { alertMode: 'quiet', perStockPings: true, quietHoursEnabled: true }, snooze: false, shows: 'Quiet hours', important: true },
  { name: 'Quiet without quiet hours', account: { alertMode: 'quiet', perStockPings: true, quietHoursEnabled: false }, snooze: false, shows: 'On', important: true },
  { name: 'Custom without quiet hours', account: { alertMode: 'custom', perStockPings: true, quietHoursEnabled: false }, snooze: false, shows: 'On', important: false },
  { name: 'Custom with quiet hours', account: { alertMode: 'custom', perStockPings: true, quietHoursEnabled: true }, snooze: false, shows: 'Quiet hours', important: false },
  { name: 'Muted', account: { alertMode: 'muted', perStockPings: false, muteAll: true, quietHoursEnabled: true }, snooze: false, shows: 'Muted', important: false },
  { name: 'Live under a running snooze', account: { alertMode: 'live', perStockPings: true, muteAll: true, quietHoursEnabled: false }, snooze: true, shows: 'On', important: false },
];

/** The account as both screens read it; `patches` is everything written back. */
function serve(row: (typeof STORED)[number]) {
  const patches: Array<Record<string, unknown>> = [];
  const snoozedUntil = row.snooze ? later() : null;
  vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      patches.push((JSON.parse(init.body as string) as { preferences: Record<string, unknown> }).preferences);
      return new Response('{"ok":true}');
    }
    return new Response(JSON.stringify({ ok: true, preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, ...row.account }, snoozedUntil }));
  });
  return patches;
}

const CHOICES = ['On', 'Quiet hours', 'Muted'] as const;
const pressedChoice = () => CHOICES.filter((label) => screen.getByRole('button', { name: label }).getAttribute('aria-pressed') === 'true');

describe('each stored alert setting on the Notifications page', () => {
  it.each(STORED)('$name shows $shows and writes nothing', async (row) => {
    const patches = serve(row);
    render(<PushNotificationSetup />);
    await screen.findByRole('button', { name: 'On' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'On' }).hasAttribute('disabled')).toBe(false));

    expect(pressedChoice()).toEqual(row.shows ? [row.shows] : []);
    fireEvent.click(screen.getByRole('button', { name: 'How alerts work' }));
    fireEvent.click(screen.getByRole('button', { name: 'More alerts' }));
    const toggle = screen.getByRole('switch', { name: 'Only the important ones' });
    expect(toggle.getAttribute('aria-checked')).toBe(String(row.important));
    expect(toggle.hasAttribute('disabled')).toBe(row.shows === 'Muted');
    expect(Boolean(screen.queryByText(/Snoozed until/))).toBe(row.snooze);
    expect(patches).toEqual([]);
  });
});

describe('each stored alert setting in the account menu', () => {
  it.each(STORED)('$name shows $shows and writes nothing', async (row) => {
    const patches = serve(row);
    render(<AccountMenu />);
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));

    // The menu reads the account when it opens; this device then shows what the account holds.
    await waitFor(() => expect(pressedChoice()).toEqual(row.shows ? [row.shows] : []));
    expect(Boolean(screen.queryByText(/Snoozed until/))).toBe(row.snooze);
    expect(patches).toEqual([]);
  });
});
