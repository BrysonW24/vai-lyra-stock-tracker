/**
 * The one place the AI reads listings, dated events and economy figures from, the way /ipos, /calendar and
 * /economy read them. Server only.
 */
import { economyPage } from '@/lib/ai/prompts/economy-facts';
import { getCalendarEventsLive, type CalendarDataset } from '@/lib/calendar-live';
import { getEconomyRead } from '@/lib/economy/live';
import type { EconomyRead } from '@/lib/economy/types';
import { getIposLive, type IpoDataset } from '@/lib/ipos-live';

/** A read that cannot wait: the chat does not hold an answer for a slow table or a slow agency. */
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

/**
 * The figures of the economy page the reader is on, from that page's own cached reader. Undefined on any other
 * page, where nothing is read; null if it took too long or failed.
 */
export async function readEconomyForAi(screen: string | null): Promise<EconomyRead | null | undefined> {
  if (!economyPage(screen)) return undefined;
  return Promise.race([
    getEconomyRead({ charts: true }).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), READ_MS)),
  ]);
}
