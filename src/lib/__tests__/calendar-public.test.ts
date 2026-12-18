/**
 * Solo reads main's public calendar (founder, 18 Dec: "Yes, show it"). Loaded, it is the live calendar; when main does
 * not answer it is a failed read with the time of the last good load, never the sample set and never an empty week.
 * Only the public Solo site asks main: a keyless local copy keeps the demo tour's sample.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCacheForTests } from '@/lib/cache';
import type { CalendarEvent } from '@/lib/calendar';

const host = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('next/headers', () => ({
  headers: async () => {
    if (host.value === null) throw new Error('headers() was called outside a request scope');
    return new Headers({ host: host.value });
  },
}));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => null }));

import { isSoloHost, readCalendarFromMain } from '@/lib/calendar-public';
import { getCalendarEventsLive } from '@/lib/calendar-live';

const rba: CalendarEvent = { id: 'rba-minutes-2026-12-22', date: '2026-12-22', type: 'macro', ticker: null, title: 'RBA Board Minutes', importance: 'medium', description: null };
const answer = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
const good = { ok: true, updatedAt: '2026-12-17T22:10:00Z', events: [rba] };

beforeEach(() => {
  resetCacheForTests();
  host.value = null;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-17T22:15:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Solo's calendar, read from main", () => {
  it('loaded: the live calendar, kept for half an hour so main is not asked on every page', async () => {
    const fetchImpl = answer({ ...good, events: [{ ...rba, followers: 3 }] });
    const read = await readCalendarFromMain(fetchImpl);
    expect(read).toEqual({ events: [rba], source: 'live', updatedAt: '2026-12-17T22:10:00Z' });
    expect(fetchImpl).toHaveBeenCalledWith('https://lyra.vivacityai.com.au/api/calendar/public', expect.objectContaining({ cache: 'no-store' }));
    // Nothing about the reader goes to main: no cookie, no names, only the address and that it wants JSON.
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.headers).toEqual({ accept: 'application/json' });
    vi.setSystemTime(new Date('2026-12-17T22:40:00Z'));
    await readCalendarFromMain(fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('an empty calendar from main is an empty calendar, not a failure', async () => {
    expect(await readCalendarFromMain(answer({ ok: true, updatedAt: null, events: [] }))).toEqual({ events: [], source: 'live', updatedAt: null });
  });

  it.each([
    ['main is down', vi.fn(async () => { throw new TypeError('fetch failed'); })],
    ['main says its read failed', answer({ ok: false, reason: 'unavailable' }, 503)],
    ['main answers with something that is not a calendar', answer({ ok: true, events: [{ id: 'x', date: 'soon' }] })],
  ])('failed (%s): said as a failed read, with no dates and never the sample', async (_, fetchImpl) => {
    expect(await readCalendarFromMain(fetchImpl as unknown as typeof fetch)).toEqual({ events: [], source: 'live', updatedAt: null, unavailable: true, lastReadAt: null });
  });

  it('failed after a good load: says when the calendar was last loaded, and waits before asking main again', async () => {
    await readCalendarFromMain(answer(good));
    // An hour later the kept copy has gone, and main does not answer.
    vi.setSystemTime(new Date('2026-12-17T23:20:00Z'));
    const down = vi.fn(async () => { throw new TypeError('fetch failed'); });
    expect(await readCalendarFromMain(down as unknown as typeof fetch)).toEqual({ events: [], source: 'live', updatedAt: null, unavailable: true, lastReadAt: '2026-12-17T22:15:00.000Z' });
    // A page a minute later does not wait on main again.
    vi.setSystemTime(new Date('2026-12-17T23:21:00Z'));
    expect((await readCalendarFromMain(down as unknown as typeof fetch)).unavailable).toBe(true);
    expect(down).toHaveBeenCalledTimes(1);
    // A few minutes later it asks again, and main is back.
    vi.setSystemTime(new Date('2026-12-17T23:25:00Z'));
    expect(await readCalendarFromMain(answer(good))).toEqual({ events: [rba], source: 'live', updatedAt: '2026-12-17T22:10:00Z' });
  });
});

describe('only the public Solo site asks main', () => {
  it('knows the Solo host, with a port or a forwarded list', () => {
    expect(isSoloHost('solo.lyra.vivacityai.com.au')).toBe(true);
    expect(isSoloHost('Solo.Lyra.VivacityAI.com.au:443')).toBe(true);
    expect(isSoloHost('solo.lyra.vivacityai.com.au, proxy.internal')).toBe(true);
    for (const other of ['lyra.vivacityai.com.au', 'localhost:3000', 'solo.lyra.vivacityai.com.au.evil.test', '', null]) expect(isSoloHost(other)).toBe(false);
  });

  it('on the Solo site, the calendar is main\'s', async () => {
    host.value = 'solo.lyra.vivacityai.com.au';
    const fetchImpl = answer(good);
    vi.stubGlobal('fetch', fetchImpl);
    expect(await getCalendarEventsLive()).toEqual({ events: [rba], source: 'live', updatedAt: '2026-12-17T22:10:00Z' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('a keyless local copy keeps the sample, and never calls the live site', async () => {
    const fetchImpl = answer(good);
    vi.stubGlobal('fetch', fetchImpl);
    host.value = 'localhost:3000';
    expect((await getCalendarEventsLive()).source).toBe('sample');
    host.value = null;
    expect((await getCalendarEventsLive()).source).toBe('sample');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
