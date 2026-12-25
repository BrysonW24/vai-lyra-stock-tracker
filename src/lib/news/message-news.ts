/**
 * The stored news the Telegram reads choose from: stories that name one of the 15 companies in
 * contracts/message-news-names.json, and no others. The news worker tags every scanned company, and reads the same
 * file, so the app can show more news without the messages changing. Adding a name there changes what messages say.
 */
import messageNames from '../../../contracts/message-news-names.json';
import { fetchAllRows } from '@/lib/supabase/paging';
import type { SupabaseLike } from '@/lib/subscribe-store';

export const MESSAGE_NEWS_NAMES: ReadonlySet<string> = new Set(Object.keys(messageNames));

type Story = { headline?: string | null; title?: string | null; source?: string | null };
type Tag = { ticker?: string | null; headline?: string | null; source?: string | null };

const keyOf = (story: Story) => JSON.stringify([story.headline ?? story.title, story.source]);

/**
 * Stored stories published since `since`, newest first, leaving out each one tagged only to companies outside the
 * 15. Null when the stories or their tags could not be read in full: without the tags nobody can tell them apart.
 */
export async function storedForMessages<T extends Story>(db: SupabaseLike, columns: string, since: string, until?: string): Promise<T[] | null> {
  const page = (table: string, wanted: string) => (from: number, to: number) => {
    const query = db.from(table).select(wanted).gte('published_at', since);
    return (until ? query.lte('published_at', until) : query).order('published_at', { ascending: false }).order('id').range(from, to);
  };
  const [stories, tags] = await Promise.all([
    fetchAllRows<T>(page('news_items', columns)),
    fetchAllRows<Tag>(page('ticker_news_map', 'ticker, headline, source')),
  ]);
  if (!stories.complete || !tags.complete) return null;
  const ours = new Set<string>();
  const others = new Set<string>();
  for (const tag of tags.rows) if (tag.ticker) (MESSAGE_NEWS_NAMES.has(tag.ticker) ? ours : others).add(keyOf(tag));
  return stories.rows.filter((story) => ours.has(keyOf(story)) || !others.has(keyOf(story)));
}
