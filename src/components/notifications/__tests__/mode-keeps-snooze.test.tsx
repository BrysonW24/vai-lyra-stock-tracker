// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';
import { loadAlertPrefs, saveAlertPrefsOnDevice, snoozeEndLabel } from '@/lib/alert-prefs';
import { PushNotificationSetup } from '../PushNotificationSetup';

beforeEach(() => {
  const stored = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) },
    configurable: true,
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const inAnHour = () => new Date(Date.now() + 3_600_000).toISOString();

/** The account as the screen sees it; `patches` is what the screen wrote back. */
function account(muteAll: boolean, snoozedUntil: string | null) {
  const patches: Array<Record<string, unknown>> = [];
  const state = { muteAll };
  vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      const sent = (JSON.parse(init.body as string) as { preferences: Record<string, unknown> }).preferences;
      patches.push(sent);
      if (sent.muteAll === false) state.muteAll = snoozedUntil !== null;
      return new Response('{"ok":true}');
    }
    return new Response(
      JSON.stringify({ ok: true, preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, muteAll: state.muteAll }, snoozedUntil }),
    );
  });
  return patches;
}

const quiet = () => screen.getByRole('button', { name: /^Quiet/ });
const chooseQuiet = async () => {
  fireEvent.click(quiet());
  await waitFor(() => expect(quiet().getAttribute('aria-pressed')).toBe('true'));
};

describe('choosing an alert mode on the notification screen', () => {
  it('leaves a snooze running and still says when it ends', async () => {
    const until = inAnHour();
    const patches = account(true, until);
    saveAlertPrefsOnDevice({ mutedUntil: Date.parse(until) });

    render(<PushNotificationSetup />);
    await screen.findByText(/snoozed until/);
    await chooseQuiet();

    expect(patches[0]).toMatchObject({ alertMode: 'quiet', muteAll: false });
    expect(patches[0]).not.toHaveProperty('mutedUntil');
    expect(loadAlertPrefs()).toMatchObject({ mode: 'quiet', mutedUntil: Date.parse(until) });
    expect(screen.getByText(/snoozed until/).textContent).toContain(snoozeEndLabel(until));
  });

  it('ends a mute that has no end time', async () => {
    const patches = account(true, null);
    saveAlertPrefsOnDevice({ mode: 'muted' });

    render(<PushNotificationSetup />);
    await screen.findByText(/Your alerts are muted/);
    await chooseQuiet();

    expect(patches[0]).toMatchObject({ alertMode: 'quiet', muteAll: false });
    expect(screen.queryByText(/Your alerts are muted/)).toBeNull();
    expect(loadAlertPrefs()).toMatchObject({ mode: 'quiet', mutedUntil: null });
  });

  it('keeps the snooze through a settings save made afterwards', async () => {
    const patches = account(true, inAnHour());

    render(<PushNotificationSetup />);
    await screen.findByText(/snoozed until/);
    await chooseQuiet();
    const [save] = screen.getAllByRole('button', { name: /save preferences/i });
    await waitFor(() => expect(save).toHaveProperty('disabled', false));
    fireEvent.click(save);

    await waitFor(() => expect(patches).toHaveLength(2));
    expect(patches[1]).not.toHaveProperty('muteAll');
    expect(patches[1]).not.toHaveProperty('mutedUntil');
  });

  it('drops a snooze this device still holds after it was ended elsewhere', async () => {
    account(false, null);
    saveAlertPrefsOnDevice({ mutedUntil: Date.parse(inAnHour()) });

    render(<PushNotificationSetup />);
    await screen.findByText(/off unless you choose|decides which/);
    await chooseQuiet();

    expect(loadAlertPrefs().mutedUntil).toBeNull();
  });
});
