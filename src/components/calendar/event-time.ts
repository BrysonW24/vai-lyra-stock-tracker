import { macroEventMeta, type CalendarEvent } from '@/lib/calendar';
import { localDayIso } from '@/lib/local-day';
import { zonePlace } from '@/lib/timezone';

/** Only scheduled announcements have an instant. Earnings and IPO dates stay on
 * the published day, with no assumption about which side of the close they fall. */
export function eventInZone(event: CalendarEvent, zone: string) {
  const local = macroEventMeta(event)?.timeLocal;
  const match = local?.match(/^(\d+):(\d+)(am|pm) (Sydney|ET)$/);
  if (!match) return { event, time: null };
  const at = new Date(`${event.date}T00:00:00Z`);
  if (!Number.isFinite(at.getTime())) return { event, time: null };

  const market = match[4] === 'Sydney' ? 'Australia/Sydney' : 'America/New_York';
  const clock = new Intl.DateTimeFormat('en-CA', {
    timeZone: market, hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
    year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const target = at.getTime() + ((Number(match[1]) % 12 + (match[3] === 'pm' ? 12 : 0)) * 60 + Number(match[2])) * 60_000;
  // Re-read the offset at the announcement itself, including on a daylight-saving boundary.
  for (let pass = 0; pass < 2; pass++) {
    const wall = Object.fromEntries(clock.formatToParts(at).map(({ type, value }) => [type, Number(value)]));
    const seen = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
    at.setTime(at.getTime() + target - seen);
  }
  const time = new Intl.DateTimeFormat('en-AU', { timeZone: zone, hour: 'numeric', minute: '2-digit', hour12: true })
    .format(at).replace(/\s/g, '').toLowerCase();
  return {
    event: { ...event, date: localDayIso(at, zone), title: event.title.replace(` (${local})`, '') },
    time: `${time} ${zonePlace(zone)}`,
  };
}
