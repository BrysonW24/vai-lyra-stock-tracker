/** IANA zone helpers for quiet hours, which are wall-clock times in the user's own zone. */
export function validTimezone(value: unknown): string | null {
  // A region label such as "Australia" is not a zone; Intl rejects it.
  // UTC and GMT are the two zones with no region: a device set to London in winter, or a bare GMT, reports GMT.
  if (typeof value !== 'string' || (!value.includes('/') && value !== 'UTC' && value !== 'GMT')) return null;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return value;
  } catch {
    return null;
  }
}

export function deviceTimezone(): string | undefined {
  return validTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? undefined;
}

/**
 * The next 00:00 UTC as a clock in the given zone shows it: "11am", "10:30am". The AI's daily
 * allowances reset then. With no zone, the device's own clock.
 */
export function nextUtcMidnightClock(now: Date, timeZone?: string): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const parts = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).formatToParts(next);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  const minute = part('minute');
  return `${part('hour')}${minute && minute !== '00' ? `:${minute}` : ''}${part('dayPeriod').toLowerCase()}`;
}

/** A zone's place name, for "11am Sydney time": the last part of its name. UTC and GMT stay as they are. */
export function zonePlace(timeZone: string): string {
  return (timeZone.split('/').pop() ?? timeZone).replace(/_/g, ' ');
}
