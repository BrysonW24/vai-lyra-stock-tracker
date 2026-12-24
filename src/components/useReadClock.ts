'use client';

import { useEffect, useState } from 'react';
import { DEFAULT_DAY_ZONE } from '@/lib/local-day';
import { readClock } from '@/lib/ticker-screen';

/**
 * The reader's own zone, for saying when a figure was read. The server cannot know it, so the first paint is
 * Sydney time (server and browser agree) and the browser's zone follows once mounted, as LocalTime does.
 */
export function useReaderZone(): string {
  const [zone, setZone] = useState<string | null>(null);
  useEffect(() => setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_DAY_ZONE), []);
  return zone ?? DEFAULT_DAY_ZONE;
}

/** "Yahoo Finance, read 9:41pm", with the day when that is not today. Null with no read time: a source is never dated by a guess. */
export function readLine(source: string, readAt: string | null | undefined, zone: string, now?: Date): string | null {
  const clock = readClock(readAt, zone, now);
  return clock ? `${source}, read ${clock}` : null;
}
