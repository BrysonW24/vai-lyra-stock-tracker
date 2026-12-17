/** The one place the AI reads listings and dated events from: the stored tables, the way /ipos and /calendar read them. Server only. */
import { getCalendarEventsLive, type CalendarDataset } from '@/lib/calendar-live';
import { getIposLive, type IpoDataset } from '@/lib/ipos-live';

/** A listings read that cannot wait: the chat does not hold an answer for a slow table. */
const READ_MS = 3000;

/** The dataset the AI reads, or "unavailable" if it took too long. */
export async function readIposForAi(now: Date = new Date()): Promise<IpoDataset> {
  const gone: IpoDataset = { ipos: [], source: 'unavailable', updatedAt: null };
  return Promise.race([
    getIposLive(now).catch(() => gone),
    new Promise<IpoDataset>((resolve) => setTimeout(() => resolve(gone), READ_MS)),
  ]);
}

/** The stored calendar the AI reads, or "could not be read" if it took too long or failed. */
export async function readCalendarForAi(now: Date = new Date()): Promise<CalendarDataset> {
  const gone: CalendarDataset = { events: [], source: 'live', updatedAt: null, unavailable: true };
  return Promise.race([
    getCalendarEventsLive(now).catch(() => gone),
    new Promise<CalendarDataset>((resolve) => setTimeout(() => resolve(gone), READ_MS)),
  ]);
}
