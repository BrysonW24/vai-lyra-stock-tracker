'use client';

import { useEffect, useState } from 'react';
import { DEFAULT_DAY_ZONE } from '@/lib/local-day';
import { deviceTimezone } from '@/lib/timezone';

/** "10 Dec, 11:27 pm" for an instant in a zone. Pure so it can be tested with an explicit zone. */
export function formatReadAt(iso: string, zone: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: zone }).format(d);
}

/**
 * When a read was worked out, in the reader's own day and time, never UTC (row 547). The first paint
 * (server and client alike) is Sydney, so hydration matches; the device zone replaces it after mount.
 */
export function ReadAt({ iso }: { iso: string }) {
  const [zone, setZone] = useState(DEFAULT_DAY_ZONE);
  useEffect(() => {
    setZone(deviceTimezone() ?? DEFAULT_DAY_ZONE);
  }, []);
  return <time dateTime={iso}>{formatReadAt(iso, zone)}</time>;
}
