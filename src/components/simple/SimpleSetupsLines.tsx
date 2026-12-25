import type { DashboardData } from '@/types/scanner';
import { SimpleSetups } from '@/components/simple/SimpleSetups';
import { readWatchLines } from '@/lib/watch-lines';
import type { WatchReason } from '@/lib/watch-reasons';

/**
 * "Ones to watch" with the 30-day line in each row, as home-v3.html draws it. A server piece: it reads the
 * closes, then draws the card with them. The page puts it inside Suspense with the plain card as the
 * fallback, so Home never waits on a price source: the card is there at once, and the lines join it when
 * they are read. `readWatchLines` never throws, and a name that cannot be read has no line.
 */
export async function SimpleSetupsLines({ data, sourced }: { data: DashboardData; sourced?: Record<string, readonly WatchReason[]> }) {
  const lines = await readWatchLines(data);
  return <SimpleSetups data={data} lines={lines} sourced={sourced} />;
}
