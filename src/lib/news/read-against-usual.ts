/**
 * Reads the daily counts by company (scout_company_days) and the week's stories, on the server with the service
 * role: the tables have no policy, and what leaves here is numbers, headlines and links to the publishers.
 */
import { cache } from 'react';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { isMissingTable } from '@/lib/subscribe-store';
import { DAYS_READ, feedName, type CompanyDay } from './against-usual';

const DAY = 86_400_000;
const utcDay = (at: Date) => at.toISOString().slice(0, 10);

/**
 * Every counted day the screens need, once a request. "none" is a copy with no database or one where the tables are
 * not applied yet: nothing is counted there, so nothing is drawn. "unread" is a read that failed, which is said.
 */
export const readCompanyDays = cache(async (): Promise<{ rows: CompanyDay[]; today: string } | 'none' | 'unread'> => {
  const supabase = createSupabaseAdminClient();
  if (!supabase) return 'none';
  const now = new Date();
  try {
    const { data, error } = await supabase
      .from('scout_company_days')
      .select('day, source_id, companies, lists')
      .gte('day', utcDay(new Date(now.getTime() - DAYS_READ * DAY)))
      .order('day', { ascending: true })
      .limit(1000);
    if (error) return isMissingTable(error) ? 'none' : 'unread';
    return {
      today: utcDay(now),
      rows: (data ?? []).map((row) => ({
        day: String(row.day),
        source: String(row.source_id),
        companies: (row.companies ?? {}) as Record<string, number>,
        lists: String(row.lists),
      })),
    };
  } catch {
    return 'unread';
  }
});

/** One story of the week's list: its headline, the counted feeds that listed it, its day and the publisher's page. */
export type WeekStory = { id: string; title: string; feeds: string[]; day: string; href: string | null };

/**
 * The stories that name `symbol`, published in the seven days ending on `to`, newest first: the ones the count is
 * made of. Never a story's text. Null when the read failed.
 */
export async function readWeekStories(symbol: string, to: string): Promise<WeekStory[] | null> {
  const supabase = createSupabaseAdminClient();
  if (!supabase) return null;
  const from = utcDay(new Date(Date.parse(`${to}T00:00:00Z`) - 6 * DAY));
  const until = utcDay(new Date(Date.parse(`${to}T00:00:00Z`) + DAY));
  try {
    const named = await supabase.from('scout_story_companies').select('story_id').contains('symbols', [symbol.toUpperCase()]).limit(1000);
    if (named.error) return null;
    const ids = (named.data ?? []).map((row) => String(row.story_id));
    if (ids.length === 0) return [];
    const [stories, listings] = await Promise.all([
      supabase.from('scout_items').select('id, title, url, source_id, published_at').in('id', ids).gte('published_at', `${from}T00:00:00Z`).lt('published_at', `${until}T00:00:00Z`).order('published_at', { ascending: false }),
      supabase.from('scout_story_feeds').select('story_id, source_id').in('story_id', ids),
    ]);
    if (stories.error || listings.error) return null;
    const listed = new Map<string, string[]>();
    for (const row of listings.data ?? []) listed.set(String(row.story_id), [...(listed.get(String(row.story_id)) ?? []), String(row.source_id)]);
    return (stories.data ?? []).flatMap((story) => {
      const names = [...new Set([String(story.source_id), ...(listed.get(String(story.id)) ?? [])].map(feedName).filter((name): name is string => name !== null))].sort();
      // A story no counted feed listed is not one of the count's.
      return names.length === 0 ? [] : [{ id: String(story.id), title: String(story.title), feeds: names, day: String(story.published_at).slice(0, 10), href: safeLink(story.url) }];
    });
  } catch {
    return null;
  }
}

/** Only a web address is linked: a feed's own text is never trusted to be one. */
function safeLink(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}
