/** News against usual: a week's stories against the usual week, where a day that was not read is a gap and never nought. */
import { describe, expect, it } from 'vitest';
import { isCounted, newsAgainstUsual, newsMark, newsSource, notCountedWords, rowNewsMarks, storiesWords, usualWords, type CompanyDay, type NewsRead } from '@/lib/news/against-usual';

const FEEDS = ['rss-cisa-advisories', 'rss-eia-today-in-energy', 'rss-nasa-news-releases', 'rss-robohub'];
const TODAY = '2026-12-24';
const DAY = 86_400_000;
const back = (days: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - days * DAY).toISOString().slice(0, 10);

/**
 * Every feed read every day for `weeks` weeks ending today. `perWeek[0]` is this week's stories for FTNT and each
 * later figure the week before; they are all put on the week's last day, under CISA.
 */
function days(perWeek: number[], { lists = 'c1-a', skip = [] as string[] } = {}): CompanyDay[] {
  return perWeek.flatMap((stories, week) =>
    Array.from({ length: 7 }, (_, day) => back(week * 7 + day)).flatMap((day, place) =>
      skip.includes(day) ? [] : ['all', ...FEEDS].map((source) => ({ day, source, lists, companies: (place === 0 && stories > 0 && (source === 'all' || source === FEEDS[0]) ? { FTNT: stories } : {}) as Record<string, number> })),
    ),
  );
}
const counted = (read: NewsRead) => {
  if (read.state !== 'counted') throw new Error(`not counted: ${read.state}`);
  return read;
};
const USUAL_3 = [3, 2, 4, 3, 3, 1, 5, 3, 2, 4, 3, 3];

describe('this week against the usual week', () => {
  it('adds a week from its seven days and takes the middle of the 12 weeks before as the usual', () => {
    const read = counted(newsAgainstUsual('FTNT', days([9, ...USUAL_3]), TODAY));
    expect(read).toMatchObject({ to: TODAY, count: 9, daysRead: 7, usual: 3, weeksCounted: 12, feeds: ['CISA'] });
    expect(read.weeks.map((week) => week.count)).toEqual([...USUAL_3].reverse().concat(9));
    expect([read.weeks[0]!.to, read.weeks[12]!.to]).toEqual([back(84), TODAY]);
    // An even number of weeks has two in the middle: the usual is between them.
    expect(counted(newsAgainstUsual('FTNT', days([9, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3]), TODAY)).usual).toBe(2.5);
  });

  it('counts a name nobody wrote about as nought, which is not the same as not counted', () => {
    expect(counted(newsAgainstUsual('OKTA', days([9, ...USUAL_3]), TODAY))).toMatchObject({ count: 0, usual: 0, feeds: [] });
    expect(isCounted('okta')).toBe(true);
    // Not on the themes' list, or listed outside the United States: no figure of any kind.
    for (const symbol of ['BHP.AX', 'AI.PA', 'ZZZZ']) expect(newsAgainstUsual(symbol, days([9, ...USUAL_3]), TODAY)).toEqual({ state: 'not-counted' });
  });

  it('leaves a week with a day that was not read as a gap, and gives no usual with fewer than 12 weeks counted', () => {
    const read = counted(newsAgainstUsual('FTNT', days([9, ...USUAL_3], { skip: [back(16)] }), TODAY));
    expect(read.weeks[10]).toEqual({ to: back(14), count: null });
    expect(read).toMatchObject({ count: 9, usual: null, weeksCounted: 11 });
    expect(newsMark(read)).toBeNull();
    // A day one feed alone was not read is a gap too: the total would be short without saying so.
    const oneFeed = days([9, ...USUAL_3]).filter((row) => !(row.day === back(16) && row.source === FEEDS[3]));
    expect(counted(newsAgainstUsual('FTNT', oneFeed, TODAY)).weeksCounted).toBe(11);
    // Five weeks of history is five of twelve.
    expect(counted(newsAgainstUsual('FTNT', days([4, 1, 1, 1, 1, 1]), TODAY))).toMatchObject({ count: 4, usual: null, weeksCounted: 5 });
  });

  it('ends the week on the last day every feed was counted, and says so when that was days ago or never', () => {
    const yesterday = counted(newsAgainstUsual('FTNT', days([9, ...USUAL_3, 0], { skip: [TODAY] }), TODAY));
    expect(yesterday.to).toBe(back(1));
    expect(newsAgainstUsual('FTNT', days([9, ...USUAL_3], { skip: [0, 1, 2, 3].map(back) }), TODAY)).toEqual({ state: 'stale', lastCounted: back(4) });
    expect(newsAgainstUsual('FTNT', [], TODAY)).toEqual({ state: 'stale', lastCounted: null });
  });

  it('says the day counting began and the first day a usual can exist, and no date once days were missed', () => {
    // Counting began 30 days ago: the first usual is 13 whole weeks from that day.
    const young = counted(newsAgainstUsual('FTNT', days([4, 1, 1, 1, 1]).filter((row) => row.day >= back(30)), TODAY));
    expect(young).toMatchObject({ usual: null, weeksCounted: 3, began: back(30), usualFrom: back(30 - 90) });
    // The first night: one day counted, 91 days to a usual.
    expect(counted(newsAgainstUsual('FTNT', days([1]).filter((row) => row.day === TODAY), TODAY))).toMatchObject({ began: TODAY, usualFrom: back(-90), count: null, daysRead: 1 });
    // Counted for longer than 13 weeks with a day missed: the first date has passed, so none is promised.
    const gap = counted(newsAgainstUsual('FTNT', days([9, ...USUAL_3, 0], { skip: [back(16)] }), TODAY));
    expect(gap).toMatchObject({ usual: null, usualFrom: null });
    expect(counted(newsAgainstUsual('FTNT', days([9, ...USUAL_3]), TODAY)).usualFrom).toBeNull();
  });

  it('gives no count for a week that is not whole yet, and says how many days were read', () => {
    const read = counted(newsAgainstUsual('FTNT', days([9]).filter((row) => row.day >= back(2)), TODAY));
    expect(read).toMatchObject({ count: null, daysRead: 3, usual: null, weeksCounted: 0 });
    expect(newsSource(read)).toBeNull();
  });

  it('never adds days counted under two versions of the lists together', () => {
    const mixed = [...days([9]), ...days([0, ...USUAL_3], { lists: 'c1-old' }).filter((row) => row.day < back(6))];
    expect(counted(newsAgainstUsual('FTNT', mixed, TODAY))).toMatchObject({ count: 9, usual: null, weeksCounted: 0 });
  });
});

describe('the row mark', () => {
  const mark = (thisWeek: number, usual: number[]) => newsMark(newsAgainstUsual('FTNT', days([thisWeek, ...usual]), TODAY));

  it('shows only from 3 times the usual and at least 5 stories', () => {
    expect(mark(9, USUAL_3)).toEqual({ count: 9, usual: 3, feeds: ['CISA'], to: TODAY });
    expect(mark(8, USUAL_3)).toBeNull(); // under 3 times
    expect(mark(4, Array(12).fill(1))).toBeNull(); // 4 times, but only 4 stories
    expect(mark(5, Array(12).fill(1))).not.toBeNull();
    // A name usually not written about has nothing to be three times of.
    expect(mark(6, Array(12).fill(0))).toBeNull();
  });
});

describe("a list's marks", () => {
  it('marks only the names well above their usual, and names the ones that are not counted', () => {
    const read = rowNewsMarks(['ftnt', 'OKTA', 'BHP.AX', 'FTNT'], days([9, ...USUAL_3]), TODAY);
    expect(read.marks).toEqual({ FTNT: { count: 9, usual: 3, from: 'CISA, Thu 24 Dec' } });
    expect(read.notCounted).toEqual(['BHP.AX']);
    // A list keeps its own order: the marks are looked up by name and move nothing.
    expect(Object.keys(rowNewsMarks(['OKTA', 'FTNT'], days([9, ...USUAL_3]), TODAY).marks)).toEqual(['FTNT']);
  });

  it('says which names are not counted, and never as nought', () => {
    expect(notCountedWords([])).toBeNull();
    expect(notCountedWords(['BHP.AX'])).toBe('News not counted for BHP.AX');
    expect(notCountedWords(['BHP.AX', 'CSL.AX'])).toBe('News not counted for BHP.AX or CSL.AX');
    expect(notCountedWords(['A.AX', 'B.AX', 'C.AX'])).toBe('News not counted for 3 names');
  });
});

describe('the words', () => {
  it('says the count and the usual plainly', () => {
    expect([0, 1, 9].map(storiesWords)).toEqual(['No stories', '1 story', '9 stories']);
    expect(usualWords(9, 3)).toBe('usually 3');
    expect(usualWords(2, 2)).toBe('as usual');
    expect(usualWords(0, 2)).toBe('usually 2');
    expect(usualWords(2, 0)).toBe('usually none');
    expect(usualWords(0, 0)).toBe('as usual');
    expect(usualWords(4, null)).toBe('no usual yet');
    expect(usualWords(9, 2.5)).toBe('usually 2 or 3');
    expect(usualWords(3, 2.5)).toBe('as usual');
  });

  it('names the feeds that carried the week, or how many were read when none did', () => {
    expect(newsSource(newsAgainstUsual('FTNT', days([9, ...USUAL_3]), TODAY))).toBe('News: CISA, week to Thu 24 Dec');
    expect(newsSource(newsAgainstUsual('FTNT', days([0, ...USUAL_3]), TODAY))).toBe('News: 4 feeds, week to Thu 24 Dec');
    expect(newsSource({ state: 'not-counted' })).toBeNull();
  });
});
