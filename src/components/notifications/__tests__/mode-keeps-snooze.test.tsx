// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';
import { loadAlertPrefs, saveAlertPrefsOnDevice } from '@/lib/alert-prefs';
import { PushNotificationSetup } from '../PushNotificationSetup';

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

describe('choosing an alert mode during a snooze', () => {
  it('leaves the snooze running and says so', async () => {
    const until = new Date(Date.now() + 3_600_000).toISOString();
    const patches: Array<Record<string, unknown>> = [];
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        patches.push((JSON.parse(init.body as string) as { preferences: Record<string, unknown> }).preferences);
        return new Response('{"ok":true}');
      }
      return new Response(
        JSON.stringify({ ok: true, preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, muteAll: true }, snoozedUntil: until }),
      );
    });
    saveAlertPrefsOnDevice({ mutedUntil: Date.parse(until) });

    render(<PushNotificationSetup />);
    await screen.findByText(/snoozed until/);
    fireEvent.click(screen.getByRole('button', { name: /^Quiet/ }));

    await waitFor(() => expect(screen.getByRole('button', { name: /^Quiet/ }).getAttribute('aria-pressed')).toBe('true'));
    expect(patches[0]).toMatchObject({ alertMode: 'quiet', muteAll: false });
    expect(patches[0]).not.toHaveProperty('mutedUntil');
    expect(loadAlertPrefs()).toMatchObject({ mode: 'quiet', mutedUntil: Date.parse(until) });
    expect(screen.getByText(/snoozed until/)).toBeTruthy();
  });
});
