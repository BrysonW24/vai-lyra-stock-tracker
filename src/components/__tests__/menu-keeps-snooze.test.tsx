// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { loadAlertPrefs, saveAlertPrefsOnDevice } from '@/lib/alert-prefs';
import { AccountMenu } from '../AccountMenu';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push() {}, refresh() {} }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true, createSupabaseBrowserClient: () => null }));

beforeEach(() => {
  const stored = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) },
    configurable: true,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('choosing in the account menu\'s Alerts control during a snooze', () => {
  it('keeps a snooze set on another device and says when it ends', async () => {
    const until = new Date(Date.now() + 3_600_000).toISOString();
    const patches: Array<Record<string, unknown>> = [];
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        patches.push((JSON.parse(init.body as string) as { preferences: Record<string, unknown> }).preferences);
        return new Response('{"ok":true}');
      }
      return new Response(JSON.stringify({ ok: true, snoozedUntil: until }));
    });

    render(<AccountMenu />);
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    await screen.findByText(/Snoozed until/);
    // This device starts at Quiet hours (the default), so On is a change: quiet hours off, unmuted.
    fireEvent.click(screen.getByRole('button', { name: 'On' }));

    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toMatchObject({ alertMode: 'live', muteAll: false, quietHoursEnabled: false });
    expect(patches[0]).not.toHaveProperty('mutedUntil');
    expect(loadAlertPrefs()).toMatchObject({ mode: 'live', quietHoursEnabled: false, mutedUntil: Date.parse(until) });
    expect(screen.getByRole('button', { name: 'On' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/Snoozed until/)).toBeTruthy();
  });

  it('drops a snooze this device still holds once the account says there is none', async () => {
    vi.stubGlobal('fetch', async () => new Response('{"ok":true,"snoozedUntil":null}'));
    saveAlertPrefsOnDevice({ mutedUntil: Date.now() + 3_600_000 });

    render(<AccountMenu />);
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));

    await waitFor(() => expect(loadAlertPrefs().mutedUntil).toBeNull());
    expect(screen.queryByText(/Snoozed until/)).toBeNull();
  });
});
