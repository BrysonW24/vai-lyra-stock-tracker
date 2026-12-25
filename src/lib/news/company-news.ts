/**
 * One company's own stored stories for its page, and when its news was last read. The shared feed holds only the
 * newest stories across every company, so a quieter name would look as if nothing had been written about it.
 */
import { storyItem, type NewsRow } from '@/lib/intelligence-live';
import type { IntelligenceItem } from '@/lib/intelligence';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Enough for the card's three, with room for a story listed twice. */
const TAKEN = 6;

export type CompanyNews =
  /** `readAt`: when Finnhub last answered for this company, null when it never has. That read covers seven days. */
  | { status: 'read'; stories: IntelligenceItem[]; readAt: string | null }
  | { status: 'unavailable' };

/** Null where there is no database to read. */
export async function readCompanyNews(symbol: string): Promise<CompanyNews | null> {
  try {
    const db = await createSupabaseServerClient();
    if (!db) return null;
    const [tags, count] = await Promise.all([
      db.from('ticker_news_map').select('headline, source, published_at').eq('ticker', symbol).order('published_at', { ascending: false }).limit(TAKEN),
      db.from('hype_scores').select('computed_at').eq('ticker', symbol).limit(1),
    ]);
    if (tags.error || count.error) return { status: 'unavailable' };
    const wanted = new Set((tags.data ?? []).map((tag) => JSON.stringify([tag.headline, tag.source])));
    const readAt = (count.data?.[0]?.computed_at as string | undefined) ?? null;
    if (wanted.size === 0) return { status: 'read', stories: [], readAt };
    // Asked for by time and matched by headline below: a headline with a quote and a comma in it breaks a request.
    const found = await db.from('news_items').select('*').in('published_at', [...new Set((tags.data ?? []).map((tag) => tag.published_at))]).limit(200);
    if (found.error) return { status: 'unavailable' };
    const stories = ((found.data ?? []) as NewsRow[])
      .filter((row) => wanted.has(JSON.stringify([row.headline, row.source])))
      .flatMap((row) => storyItem(row, [symbol]) ?? []);
    return { status: 'read', stories, readAt };
  } catch {
    return { status: 'unavailable' };
  }
}

type PageNews = { news: IntelligenceItem[]; newsSource: 'live' | 'sample' | 'unavailable'; newsReadAt?: string | null };

/** The shared feed and the company's own stories as one list. A company's failed read is told only when the feed has nothing for it. */
export function withCompanyNews(symbol: string, feed: { feed: IntelligenceItem[]; source: PageNews['newsSource'] } | null, own: CompanyNews | null): PageNews {
  const shared: PageNews = { news: feed?.feed ?? [], newsSource: feed?.source ?? 'unavailable' };
  if (!own) return shared;
  if (own.status === 'unavailable') return shared.news.some((item) => item.tickers.includes(symbol)) ? shared : { news: [], newsSource: 'unavailable' };
  const held = new Set(own.stories.map((item) => item.id));
  return { news: [...own.stories, ...shared.news.filter((item) => !held.has(item.id))], newsSource: 'live', newsReadAt: own.readAt };
}
