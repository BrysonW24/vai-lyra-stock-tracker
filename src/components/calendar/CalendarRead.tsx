'use client';

import { readWords } from '@/components/calendar/words';
import { useReaderZone } from '@/components/useReadClock';
import type { CalendarEvent } from '@/lib/calendar';
import { writtenDay } from '@/lib/local-day';

/**
 * The small line under a Home card's dates: "Finnhub calendar, read Wed 23 Dec", in the Calendar page's own words.
 * `handKept` is the day Lyra's own list was last updated, given when a row from it is shown. Nothing is drawn for
 * rows whose source was not stored: they are never given one.
 */
export function CalendarRead({ events, handKept }: { events: readonly CalendarEvent[]; handKept?: string | null }) {
  const zone = useReaderZone();
  const dated = events.filter(({ source }) => source?.readAt && Number.isFinite(Date.parse(source.readAt)));
  const words = [dated.length > 0 ? readWords(dated, null, zone) : null, handKept ? `Lyra's own list, updated ${writtenDay(handKept)}` : null].filter(Boolean).join(' · ');
  return words ? <p data-calendar-read className="py-2 text-xs text-ink-3">{words}</p> : null;
}
