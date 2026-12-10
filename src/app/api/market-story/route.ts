import { NextResponse } from 'next/server';
import { getDashboardData } from '@/lib/data';
import { getMarketContextLive } from '@/lib/market-context-live';
import { getCalendarEventsLive } from '@/lib/calendar-live';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { headlinesForStory, newsSince, payloadForStory } from '@/lib/market-story/load';

export const dynamic = 'force-dynamic';

/**
 * The inputs for the market story (row 527), read from what Lyra already stores. No model and no secret:
 * the reader's browser composes the story from this with its own time zone. A source that cannot be read
 * comes back empty, and the card says so - nothing is filled in.
 */
export async function GET() {
  const now = new Date();
  const [data, snapshot, calendar] = await Promise.all([
    getDashboardData(),
    getMarketContextLive().catch(() => null),
    getCalendarEventsLive(now).catch(() => null),
  ]);

  let news: ReturnType<typeof headlinesForStory> = [];
  try {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      // From the close before the session described - after a holiday weekend that is 96 hours back or more.
      const since = newsSince(now);
      const { data: rows } = await supabase
        .from('news_items')
        .select('title, source, url, published_at')
        .gte('published_at', since)
        .order('published_at', { ascending: false })
        .limit(150);
      news = headlinesForStory((rows ?? []) as Parameters<typeof headlinesForStory>[0]);
    }
  } catch {
    news = [];
  }

  return NextResponse.json(payloadForStory({ now, data, snapshot, calendar, news }), { headers: { 'Cache-Control': 'no-store' } });
}
