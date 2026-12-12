import { NextResponse } from 'next/server';
import { getDashboardData } from '@/lib/data';
import { getMarketContextLive } from '@/lib/market-context-live';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { NewsNote } from '@/lib/market-story/build-facts';
import { fetchNewsByDay, headlinesForStory, newsSince, payloadForStory, type NewsRow } from '@/lib/market-story/load';
import { readCrossovers } from '@/lib/market-story/crossovers';

export const dynamic = 'force-dynamic';

/**
 * The inputs for the market story (row 527), read from what Lyra already stores. No model and no secret:
 * the reader's browser composes the story from this with its own time zone. A source that cannot be read
 * comes back empty, and the card says so - nothing is filled in.
 */
export async function GET() {
  const now = new Date();
  const [data, snapshot, calendar, crossoverRead] = await Promise.all([
    getDashboardData(),
    getMarketContextLive().catch(() => null),
    getCalendarEventsLive(now).catch(() => null),
    readCrossovers(),
  ]);

  let news: ReturnType<typeof headlinesForStory> = [];
  let newsNotes: NewsNote[] = [];
  try {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      // From the close before the session described - after a holiday weekend that is 96 hours back or more -
      // fetched a UTC day at a time so a busy table cannot crowd the session day out.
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

  return NextResponse.json(payloadForStory({ now, data, snapshot, calendar, news, newsNotes, crossoverRead }), { headers: { 'Cache-Control': 'no-store' } });
}
