// @vitest-environment jsdom
/** A reader who never chose a mode is not shown "Live", and the device zone reaches the account. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadAlertPrefs, readAccountSnooze, saveAlertPrefs } from '@/lib/alert-prefs';

const calls: { url: string; init?: RequestInit }[] = [];

function account(prefs: { perStockPings: boolean; alertMode: string; timezone: string }) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return { json: async () => ({ snoozedUntil: null, preferences: prefs }) };
  }));
}

beforeEach(() => {
  calls.length = 0;
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
    configurable: true,
  });
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'America/New_York' } as Intl.ResolvedDateTimeFormatOptions);
});

describe('alert mode truth', () => {
  it('marks the mode not chosen when the account sends no per-stock pings', async () => {
    account({ perStockPings: false, alertMode: 'live', timezone: 'America/New_York' });
    await readAccountSnooze();
    expect(loadAlertPrefs().modeChosen).toBe(false);
  });

  it('counts Muted and a picked mode as chosen, and picking one clears the flag', async () => {
    account({ perStockPings: false, alertMode: 'muted', timezone: 'America/New_York' });
    await readAccountSnooze();
    expect(loadAlertPrefs().modeChosen).toBe(true);
    account({ perStockPings: false, alertMode: 'live', timezone: 'America/New_York' });
    await readAccountSnooze();
    expect(loadAlertPrefs().modeChosen).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({}) })));
    saveAlertPrefs({ mode: 'quiet' });
    expect(loadAlertPrefs().modeChosen).toBe(true);
  });
});

describe('stored timezone', () => {
  it('sends the device zone when the account still holds another', async () => {
    account({ perStockPings: true, alertMode: 'live', timezone: 'Australia/Sydney' });
    await readAccountSnooze();
    const patch = calls.find((c) => c.init?.method === 'PATCH');
    expect(JSON.parse(String(patch?.init?.body))).toEqual({ preferences: { timezone: 'America/New_York' } });
  });

  it('sends nothing when the zone already matches', async () => {
    account({ perStockPings: true, alertMode: 'live', timezone: 'America/New_York' });
    await readAccountSnooze();
    expect(calls.some((c) => c.init?.method === 'PATCH')).toBe(false);
  });
});
