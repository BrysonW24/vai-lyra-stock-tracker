'use client';

import { useEffect, useState } from 'react';
import { SourceLine } from '@/components/ScreenKit';
import { calendarReadWords } from '@/lib/ipos';
import { DEFAULT_DAY_ZONE } from '@/lib/local-day';
import { deviceTimezone } from '@/lib/timezone';

/** A live listing's one source line, as the list writes it: "Finnhub IPO calendar, read 13 Dec". */
export function ListingSourceLine({ readAt }: { readAt: string | null }) {
  // The server cannot know the reader's zone: Sydney first, the device's zone after mount, as the list does it.
  const [zone, setZone] = useState(DEFAULT_DAY_ZONE);
  useEffect(() => setZone(deviceTimezone() ?? DEFAULT_DAY_ZONE), []);
  return <SourceLine words={calendarReadWords(readAt, zone)} />;
}
