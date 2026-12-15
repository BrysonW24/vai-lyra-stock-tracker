'use client';

import { useEffect, useState } from 'react';
import { SourceLine } from '@/components/ScreenKit';
import { DEFAULT_DAY_ZONE } from '@/lib/local-day';
import { readClock } from '@/lib/ticker-screen';

/**
 * The ticker page's source line: "Prices: Yahoo Finance, read 9:41pm · Research, not advice · How it
 * works". The read time is the reader's own clock. The server cannot know the reader's zone, so the
 * first paint is Sydney time (server and browser agree) and the browser's zone follows once mounted,
 * as LocalTime does. With no read (a figure that did not load) the line names no source.
 */
export function PriceSourceLine({ readAt, now }: { readAt: string | null; /** A test's fixed clock. */ now?: Date }) {
  const [zone, setZone] = useState<string | null>(null);
  useEffect(() => setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_DAY_ZONE), []);
  const clock = readClock(readAt, zone ?? DEFAULT_DAY_ZONE, now);
  return <SourceLine source={clock ? `Prices: Yahoo Finance, read ${clock}` : undefined} />;
}
