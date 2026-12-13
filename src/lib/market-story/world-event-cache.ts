import 'server-only';
import { unstable_cache } from 'next/cache';
import { collectWorldEventCandidates } from './world-event-links';

// An hourly shared Next data-cache read bounds upstream work. There is no fetch on page views
// while disabled, no scheduler or environment configuration in this draft.
const cachedCandidates = unstable_cache(
  async () => collectWorldEventCandidates(new Date()),
  ['market-story-world-event-links-v1'],
  { revalidate: 3600 },
);

export async function readWorldEventCandidates() {
  if (process.env.MARKET_STORY_WORLD_EVENTS_ENABLED !== 'true') return [];
  try { return await cachedCandidates(); } catch { return []; }
}
