'use client';

import { useEffect, useState } from 'react';

const FALLBACK_ZONE = 'Australia/Sydney';

function format(iso: string, timeZone: string | undefined): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, ...(timeZone ? { timeZone } : {}) }).format(at);
}

/**
 * A moment, shown in the reader's own time zone. The server cannot know it, so the first paint (server
 * and client agree) names Sydney time, and once mounted it switches to the browser's zone. Never a bare
 * UTC time: a reader should not have to convert.
 */
export function LocalTime({ iso }: { iso: string }) {
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => setLocal(format(iso, undefined)), [iso]);
  return <time dateTime={iso}>{local ?? `${format(iso, FALLBACK_ZONE)} Sydney time`}</time>;
}
