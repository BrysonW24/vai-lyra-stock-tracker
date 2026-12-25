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
function account(muteAll: boolean, snoozedUntil: string | null, briefingsOnly = false) {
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
      JSON.stringify({ ok: true, briefingsOnly, preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, muteAll: state.muteAll }, snoozedUntil }),
    );
  });
  return patches;
}

it('shows the three Sydney editions instead of per-stock controls for a briefing-only account', async () => {
  account(false, null, true);
  render(<PushNotificationSetup />);
  expect(await screen.findByText('Telegram briefings')).toBeTruthy();
  for (const label of ['8 am', 'Noon', '6 pm']) expect(screen.getByText(label)).toBeTruthy();
  expect(screen.queryByText('How many')).toBeNull();
  expect(screen.getByRole('button', {name:'Muted'})).toBeTruthy();
});

// The Alerts control's On: quiet hours off, unmuted (Lyra-comms N1).
const on = () => screen.getByRole('button', { name: 'On' });
const chooseOn = async () => {
  fireEvent.click(on());
  await waitFor(() => expect(on().getAttribute('aria-pressed')).toBe('true'));
};

describe('choosing in the Alerts control on the notification screen', () => {
  it('leaves a snooze running and still says when it ends', async () => {
    const until = inAnHour();
    const patches = account(true, until);
    saveAlertPrefsOnDevice({ mutedUntil: Date.parse(until) });

    render(<PushNotificationSetup />);
    await screen.findByText(/Snoozed until/);
    await chooseOn();

    expect(patches[0]).toMatchObject({ alertMode: 'live', muteAll: false, quietHoursEnabled: false });
    expect(patches[0]).not.toHaveProperty('mutedUntil');
    expect(loadAlertPrefs()).toMatchObject({ mode: 'live', quietHoursEnabled: false, mutedUntil: Date.parse(until) });
    expect(screen.getByText(/Snoozed until/).textContent).toContain(snoozeEndLabel(until));
  });

  it('ends a mute that has no end time', async () => {
    const patches = account(true, null);
    saveAlertPrefsOnDevice({ mode: 'muted' });

    render(<PushNotificationSetup />);
    await screen.findByText(/Your alerts are muted/);
    await chooseOn();

    expect(patches[0]).toMatchObject({ alertMode: 'live', muteAll: false, quietHoursEnabled: false });
    expect(screen.queryByText(/Your alerts are muted/)).toBeNull();
    expect(loadAlertPrefs()).toMatchObject({ mode: 'live', mutedUntil: null });
  });

  it('keeps the snooze through a settings save made afterwards', async () => {
    const patches = account(true, inAnHour());

    render(<PushNotificationSetup />);
    await screen.findByText(/Snoozed until/);
    await chooseOn();
    const [save] = screen.getAllByRole('button', { name: /save preferences/i });
    await waitFor(() => expect(save).toHaveProperty('disabled', false));
    fireEvent.click(screen.getByRole('switch', { name: 'My holdings' }));
    fireEvent.click(save);

    await waitFor(() => expect(patches).toHaveLength(2));
    expect(patches[1]).not.toHaveProperty('muteAll');
    expect(patches[1]).not.toHaveProperty('mutedUntil');
  });

  it('drops a snooze this device still holds after it was ended elsewhere', async () => {
    account(false, null);
    saveAlertPrefsOnDevice({ mutedUntil: Date.parse(inAnHour()) });

    render(<PushNotificationSetup />);
    await screen.findByText(/off until you choose On or Quiet hours/);
    await chooseOn();

    expect(loadAlertPrefs().mutedUntil).toBeNull();
  });
});
