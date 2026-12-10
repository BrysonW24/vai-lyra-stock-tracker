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
