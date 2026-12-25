/** The server reads behind News this week: counted days, and the week's stories by the company they name. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, fail: '' as string, code: 'XX000', client: true }));

/** A stand-in for the few PostgREST calls the reads make. */
function query(table: string) {
  let rows = [...(db.tables[table] ?? [])];
  const step = {
    select: () => step,
    // Times are compared as times, as the database does: "+00:00" and "Z" are the same instant.
    gte: (column: string, value: string) => ((rows = rows.filter((row) => Date.parse(String(row[column])) >= Date.parse(value))), step),
    lt: (column: string, value: string) => ((rows = rows.filter((row) => Date.parse(String(row[column])) < Date.parse(value))), step),
    in: (column: string, values: string[]) => ((rows = rows.filter((row) => values.includes(String(row[column])))), step),
    contains: (column: string, values: string[]) => ((rows = rows.filter((row) => values.every((value) => (row[column] as string[]).includes(value)))), step),
    order: (column: string, { ascending }: { ascending: boolean }) => ((rows = rows.sort((a, b) => String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1))), step),
    limit: () => step,
    then: (done: (answer: { data: Row[] | null; error: { code: string; message: string } | null }) => unknown) =>
      Promise.resolve(db.fail === table ? { data: null, error: { code: db.code, message: 'no' } } : { data: rows, error: null }).then(done),
  };
  return step;
}
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: () => (db.client ? { from: query } : null) }));
vi.mock('react', async () => ({ ...(await vi.importActual<typeof import('react')>('react')), cache: <T,>(read: T) => read }));

import { readCompanyDays, readWeekStories } from '@/lib/news/read-against-usual';

const story = (id: string, source_id: string, published_at: string, url: string | null = `https://publisher.example/${id}`) => ({ id, source_id, title: `Headline ${id}`, url, published_at });

beforeEach(() => {
  db.fail = '';
  db.code = 'XX000';
  db.client = true;
  db.tables = {
    scout_company_days: [{ day: new Date().toISOString().slice(0, 10), source_id: 'all', companies: { FTNT: 2 }, lists: 'c1-a' }, { day: '2020-01-01', source_id: 'all', companies: {}, lists: 'c1-a' }],
    scout_story_companies: [
      { story_id: 'a', symbols: ['FTNT'] }, { story_id: 'b', symbols: ['FTNT', 'OKTA'] }, { story_id: 'c', symbols: ['OKTA'] },
      { story_id: 'old', symbols: ['FTNT'] }, { story_id: 'elsewhere', symbols: ['FTNT'] }, { story_id: 'uncounted', symbols: ['FTNT'] },
    ],
    scout_items: [
      story('a', 'rss-cisa-advisories', '2026-12-23T09:00:00+00:00'),
      story('b', 'rss-nasa-news-releases', '2026-12-24T23:59:00+00:00', 'javascript:alert(1)'),
      story('c', 'rss-cisa-advisories', '2026-12-23T09:00:00+00:00'),
      story('old', 'rss-cisa-advisories', '2026-12-17T23:59:00+00:00'),
      story('elsewhere', 'rss-some-other-feed', '2026-12-18T00:00:00+00:00'),
      story('uncounted', 'rss-some-other-feed', '2026-12-20T00:00:00+00:00'),
    ],
    scout_story_feeds: [{ story_id: 'elsewhere', source_id: 'rss-robohub' }, { story_id: 'a', source_id: 'rss-robohub' }],
  };
});

describe('the counted days', () => {
  it('reads the days it needs and nothing older', async () => {
    const read = await readCompanyDays();
    expect(read).toMatchObject({ rows: [{ source: 'all', companies: { FTNT: 2 }, lists: 'c1-a' }] });
  });

  it('tells a copy with no database or no table yet from a read that failed', async () => {
    db.client = false;
    expect(await readCompanyDays()).toBe('none');
    db.client = true;
    db.fail = 'scout_company_days';
    expect(await readCompanyDays()).toBe('unread');
    db.code = 'PGRST205';
    expect(await readCompanyDays()).toBe('none');
  });
});

describe("the week's stories", () => {
  it('lists the stories that name the company in the seven days, newest first, with every counted feed that listed each', async () => {
    const stories = await readWeekStories('ftnt', '2026-12-24');
    expect(stories?.map((each) => [each.id, each.feeds, each.day])).toEqual([
      ['b', ['NASA'], '2026-12-24'],
      ['a', ['CISA', 'Robohub'], '2026-12-23'],
      // Stored under a feed that is not counted, and listed by one that is.
      ['elsewhere', ['Robohub'], '2026-12-18'],
    ]);
    // A day before the week, another company's story and one no counted feed listed are not the count's.
    expect(stories?.map((each) => each.title)).not.toContain('Headline old');
  });

  it('links only a web address, and says nothing where the read failed', async () => {
    const stories = await readWeekStories('FTNT', '2026-12-24');
    expect(stories?.map((each) => each.href)).toEqual([null, 'https://publisher.example/a', 'https://publisher.example/elsewhere']);
    db.fail = 'scout_items';
    expect(await readWeekStories('FTNT', '2026-12-24')).toBeNull();
    db.fail = '';
    expect(await readWeekStories('ZS', '2026-12-24')).toEqual([]);
  });
});
