import { storedForMessages } from '@/lib/news/message-news';
import type { SupabaseLike } from '@/lib/subscribe-store';
import type { NewsRow } from './load';

/** `headline` is what a story's tags are matched by. */
const COLUMNS = 'title, headline, source, url, published_at';
const keyOf = (row: NewsRow) => JSON.stringify([row.title, row.source]);

/**
 * One day of stored headlines for the story, newest first: the newest `limit` of every scanned company's, and with
 * them each one naming a message company that those pushed out. The news worker stores far more in a day than it did
 * when it knew 15 companies, so the limit alone would drop stories the reader used to be shown. Throws when either
 * part could not be read, so the story says the day was not read and never shows part of it as the whole.
 */
export async function newsOfDay(db: SupabaseLike, from: string, to: string, limit: number): Promise<NewsRow[]> {
  const [newest, named] = await Promise.all([
    db.from('news_items').select(COLUMNS).gte('published_at', from).lt('published_at', to).order('published_at', { ascending: false }).limit(limit),
    storedForMessages<NewsRow>(db, COLUMNS, from, to),
  ]);
  if (newest.error || !newest.data || !named) throw new Error('stored news read failed');
  const rows = new Map<string, NewsRow>();
  // `named` takes in the last instant of its window, which belongs to the next day.
  for (const row of [...(newest.data as NewsRow[]), ...named.filter((each) => Date.parse(each.published_at ?? '') < Date.parse(to))]) {
    if (!rows.has(keyOf(row))) rows.set(keyOf(row), row);
  }
  return [...rows.values()].sort((a, b) => Date.parse(b.published_at ?? '') - Date.parse(a.published_at ?? ''));
}
