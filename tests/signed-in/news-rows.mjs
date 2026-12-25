/**
 * Made-up counts for "News this week" on the stock page, for the stand-in database: every counted feed read on each
 * of the last 13 weeks' days, with one company named 9 times this week against a usual week of 3. The headlines and
 * their addresses are made up; no real story is shown. The feeds' names are the real ones the count is made from.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FEEDS = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../src/lib/news/counted-feeds.json'), 'utf8')).map((feed) => feed.id);
const DAY = 86_400_000;
/** The stock page the pictures draw. */
export const NEWS_NAME = 'NVDA';
/** This week first, then the 12 weeks before it. */
const WEEKS = [9, 3, 2, 4, 3, 3, 1, 5, 3, 2, 4, 3, 3];
const LISTS = 'c1-sample';

export function newsRows(now) {
  const day = (ago) => new Date(now - ago * DAY).toISOString().slice(0, 10);
  const scout_company_days = WEEKS.flatMap((stories, week) =>
    Array.from({ length: 7 }, (_, place) => day(week * 7 + place)).flatMap((on, place) =>
      ['all', ...FEEDS].map((source_id) => ({ day: on, source_id, lists: LISTS, companies: place === 1 && (source_id === 'all' || source_id === FEEDS[0]) ? { [NEWS_NAME]: stories } : {} })),
    ),
  );
  const stories = Array.from({ length: WEEKS[0] }, (_, n) => ({
    id: `sample-news-${n + 1}`, source_id: FEEDS[0], source_kind: 'rss', url: `https://example.org/sample-advisory-${n + 1}`,
    title: `Sample advisory ${n + 1}: a made-up headline that names the company`, summary: '', published_at: `${day(1)}T0${n}:00:00+00:00`,
    symbols: [], matched_themes: [], unmapped: false, created_at: `${day(1)}T10:00:00+00:00`,
  }));
  return {
    scout_company_days,
    scout_items: stories,
    scout_story_companies: stories.map((story) => ({ story_id: story.id, symbols: [NEWS_NAME], lists: LISTS })),
    scout_story_feeds: [],
  };
}
