import 'server-only';
import { getDashboardData } from '@/lib/data';
import { getMarketContextLive } from '@/lib/market-context-live';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { NewsNote } from './build-facts';
import { fetchNewsByDay, headlinesForStory, newsSince, payloadForStory, type NewsRow } from './load';
import { readCrossovers } from './crossovers';
import { readWorldEventCandidates } from './world-event-cache';

/** Shared, server-owned source read for the default story and its optional explanation. */
export async function loadStoryPayload() {
  const now = new Date();
  const [data, snapshot, calendar, crossoverRead, worldEventCandidates] = await Promise.all([
    getDashboardData(),
    getMarketContextLive().catch(() => null),
    getCalendarEventsLive(now).catch(() => null),
    readCrossovers(),
    readWorldEventCandidates(),
  ]);

  let news: ReturnType<typeof headlinesForStory> = [];
  let newsNotes: NewsNote[] = [];
  try {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const since = newsSince(now);
      const fetched = await fetchNewsByDay(async (from, to, limit) => {
        const { data: found, error } = await supabase
          .from('news_items')
          .select('title, source, url, published_at')
          .gte('published_at', from)
          .lt('published_at', to)
          .order('published_at', { ascending: false })
          .limit(limit);
        if (error) throw new Error('stored news read failed');
        return (found ?? []) as NewsRow[];
      }, since, now);
      news = headlinesForStory(fetched.rows);
      newsNotes = fetched.notes;
    } else {
      newsNotes = [{ kind: 'all' }];
    }
  } catch {
    news = [];
    newsNotes = [{ kind: 'all' }];
  }

  return payloadForStory({ now, data, snapshot, calendar, news, newsNotes, crossoverRead, worldEventCandidates });
}
