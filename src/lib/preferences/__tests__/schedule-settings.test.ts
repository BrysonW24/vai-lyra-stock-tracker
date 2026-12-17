// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadAlertPrefs } from '@/lib/alert-prefs';
import { loadDeviceProfile } from '../device';
import { DEFAULT_SCHEDULE, dueSlots, normaliseSchedule } from '../schedule';
import { SLOT_TIMES, loadScheduleSettings, savedLine, saveScheduleSettings, slotNote, withQuietHours, type ScheduleForm } from '../schedule-settings';

const FORM: ScheduleForm = {
  morning: '07:30',
  evening: '22:30',
  morningDays: [2, 6],
  days: [1, 2],
  quietHoursEnabled: true,
  quietStart: '22:00',
  quietEnd: '07:00',
};

type Answer = { status?: number; body: unknown };
const server = (answers: Record<string, Answer>) => {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(init.body as string) : null });
    const answer = answers[url];
    return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 });
  }) as typeof fetch;
  return { calls, fetcher };
};

// Node's own `localStorage` global shadows jsdom's and is undefined without a flag.
beforeEach(() => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, String(value)),
    removeItem: (key: string) => void store.delete(key),
  };
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
});

describe('schedule screen logic', () => {
  it('offers every half hour', () => {
    expect(SLOT_TIMES).toHaveLength(48);
    expect(SLOT_TIMES[0]).toBe('00:00');
    expect(SLOT_TIMES.at(-1)).toBe('23:30');
  });

  it('says when a slot has to wait for quiet hours to end, and not when they are off', () => {
    expect(slotNote(FORM, 'evening')).toContain('7:00am');
    expect(slotNote(FORM, 'morning')).toBeNull();
    expect(slotNote({ ...FORM, quietHoursEnabled: false }, 'evening')).toBeNull();
    expect(slotNote({ ...FORM, evening: null }, 'evening')).toBeNull();
  });

  it('lays quiet hours over a schedule, so the due check holds a slot in the reader\'s zone', () => {
    const schedule = { ...DEFAULT_SCHEDULE, morning: null, evening: '22:30', days: [1], timezone: 'Australia/Sydney' };
    // Monday 7 Dec 2026, 22:30 in Sydney (UTC+11).
    const at = Date.parse('2026-12-07T11:30:00Z');
    expect(dueSlots(withQuietHours(schedule, FORM), at)).toEqual([]);
    expect(dueSlots(withQuietHours(schedule, { ...FORM, quietHoursEnabled: false }), at)).toEqual([{ slot: 'evening', date: '2026-12-07' }]);
  });

  it('sends the default morning on Saturday for Friday\'s US session, and not on Monday', () => {
    const schedule = { ...DEFAULT_SCHEDULE, morning: '09:00', evening: null, timezone: 'Australia/Sydney' };
    // 09:00 in Sydney (UTC+11) on Saturday 12 Dec and on Monday 7 Dec 2026.
    expect(dueSlots(schedule, Date.parse('2026-12-11T22:00:00Z'))).toEqual([{ slot: 'morning', date: '2026-12-12' }]);
    expect(dueSlots(schedule, Date.parse('2026-12-06T22:00:00Z'))).toEqual([]);
    // A record saved before morning days existed takes the default too.
    expect(normaliseSchedule({ days: [1, 2, 3, 4, 5] }).morningDays).toEqual([2, 3, 4, 5, 6]);
  });

  it('keeps everything on the device when there is no account', async () => {
    const { calls, fetcher } = server({});
    const result = await saveScheduleSettings(FORM, false, fetcher);
    expect(calls).toHaveLength(0);
    expect(savedLine(result)).toBe('Saved on this device only.');
    expect(loadDeviceProfile().schedule).toMatchObject({ morning: '07:30', evening: '22:30', morningDays: [2, 6], days: [1, 2] });
    expect(loadAlertPrefs()).toMatchObject({ quietHoursEnabled: true, quietStart: '22:00' });
    const loaded = await loadScheduleSettings(false, fetcher);
    expect(loaded).toMatchObject({ status: 'ready', form: FORM, timesFrom: 'device' });
  });

  it('writes times to the profile and quiet hours to the alert preferences, once each', async () => {
    const { calls, fetcher } = server({ '/api/preferences': { body: { ok: true } }, '/api/notifications': { body: { ok: true } } });
    const spy = vi.spyOn(globalThis, 'fetch');
    expect(savedLine(await saveScheduleSettings(FORM, true, fetcher))).toBe('Saved to your account.');
    expect(spy).not.toHaveBeenCalled();
    expect(calls.map((c) => `${c.method} ${c.url}`).sort()).toEqual(['PATCH /api/notifications', 'PUT /api/preferences']);
    expect(calls.find((c) => c.method === 'PATCH')!.body).toMatchObject({ preferences: { quietStart: '22:00', quietHoursEnabled: true } });
    spy.mockRestore();
  });

  it('says the times are on this device only while the table is missing', async () => {
    const { fetcher } = server({
      '/api/preferences': { body: { ok: false, unavailable: true } },
      '/api/notifications': { body: { ok: true } },
    });
    expect(savedLine(await saveScheduleSettings(FORM, true, fetcher))).toContain('on this device only for now');
  });

  it('never reports a failed account write as saved', async () => {
    const { fetcher } = server({
      '/api/preferences': { status: 500, body: { ok: false } },
      '/api/notifications': { body: { ok: true } },
    });
    expect(savedLine(await saveScheduleSettings(FORM, true, fetcher))).toContain('Could not save');
  });

  it('shows the account\'s own values, and nothing at all when a read fails', async () => {
    const notifications = { body: { ok: true, preferences: { quietHoursEnabled: false, quietStart: '23:00', quietEnd: '06:00', timezone: 'Europe/London' } } };
    const ok = server({
      '/api/preferences': { body: { ok: true, stored: true, profile: { schedule: { morning: '06:00', evening: null, days: [0] } } } },
      '/api/notifications': notifications,
    });
    expect(await loadScheduleSettings(true, ok.fetcher)).toMatchObject({
      status: 'ready',
      form: { morning: '06:00', evening: null, days: [0], quietHoursEnabled: false, quietStart: '23:00' },
      timesFrom: 'account',
      quietFrom: 'account',
      storedZone: 'Europe/London',
    });
    const broken = server({ '/api/preferences': { status: 500, body: { ok: false } }, '/api/notifications': notifications });
    expect(await loadScheduleSettings(true, broken.fetcher)).toEqual({ status: 'unavailable' });
  });
});
