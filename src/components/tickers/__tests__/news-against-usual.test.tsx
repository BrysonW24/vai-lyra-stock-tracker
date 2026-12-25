// @vitest-environment jsdom
/** "News this week" on the stock page (mockups/news-against-usual-v3.html): a count against the usual, never a verdict. */
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewsRead } from '@/lib/news/against-usual';

const mocks = vi.hoisted(() => ({ days: vi.fn(), stories: vi.fn() }));
vi.mock('@/lib/news/read-against-usual', () => ({ readCompanyDays: mocks.days, readWeekStories: mocks.stories }));
vi.mock('next/link', () => ({ default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));

import { NewsAgainstUsual, NewsAgainstUsualCard, NewsAgainstUsualLoading } from '@/components/tickers/NewsAgainstUsual';

afterEach(cleanup);
beforeEach(() => void vi.resetAllMocks());

type Counted = Extract<NewsRead, { state: 'counted' }>;
const weeks = (counts: Array<number | null>) => counts.map((count, place) => ({ to: new Date(Date.UTC(2026, 9, 1) + place * 7 * 86_400_000).toISOString().slice(0, 10), count }));
const read = (over: Partial<Counted> = {}): Counted => ({
  state: 'counted', to: '2026-12-24', count: 9, daysRead: 7, usual: 3, weeksCounted: 12, began: '2026-09-21', usualFrom: null, feeds: ['CISA'],
  weeks: weeks([3, 2, 4, 3, 3, 1, 5, 3, 2, 4, 3, 3, 9]), ...over,
});
const story = (id: string, title: string) => ({ id, title, feeds: ['CISA'], day: '2026-12-23', href: `https://publisher.example/${id}` });
const card = () => screen.getByRole('region', { name: 'News this week' });
const columns = () => [...card().querySelectorAll('[data-week]')].map((bar) => Number(bar.getAttribute('data-stories')));

describe('News this week', () => {
  it('says the count against the usual, draws 13 weeks with the usual across them, and names the feed', () => {
    render(<NewsAgainstUsualCard symbol="FTNT" read={read()} stories={[story('a', 'A made-up advisory'), story('b', 'Another made-up advisory')]} />);
    expect(card().textContent).toContain('9 stories, usually 3');
    expect(columns()).toEqual([3, 2, 4, 3, 3, 1, 5, 3, 2, 4, 3, 3, 9]);
    expect(card().querySelector('[data-usual]')).not.toBeNull();
    expect(within(card()).getByRole('img').getAttribute('aria-label')).toBe('Stories that named FTNT in each of 13 weeks to Thu 24 Dec: this week, 9 stories, usually 3');
    expect(within(card()).getByRole('list', { name: 'What the chart shows' }).textContent).toBe('This weekUsual week');
    expect(card().textContent).toContain('1 Oct');
    expect(card().textContent).toContain('24 Dec');
  });

  it('lists the week\'s stories by headline, feed and day, each opening the publisher, and never a story\'s text', () => {
    render(<NewsAgainstUsualCard symbol="FTNT" read={read()} stories={[story('a', 'A made-up advisory')]} />);
    const opener = card().querySelector('summary')!;
    expect(opener.textContent).toBe('See the storiesCISA');
    const list = within(card()).getByRole('list', { name: "This week's stories that name FTNT" });
    const link = within(list).getByRole('link');
    expect(link.textContent).toContain('A made-up advisory');
    expect(link.textContent).toContain('CISA · Wed 23 Dec');
    expect([link.getAttribute('href'), link.getAttribute('target')]).toEqual(['https://publisher.example/a', '_blank']);
  });

  it('says a usual week, a quiet week and a name usually not written about in their own words', () => {
    const { rerender } = render(<NewsAgainstUsualCard symbol="FTNT" read={read({ count: 2, usual: 2 })} stories={[]} />);
    expect(card().textContent).toContain('2 stories, as usual');
    rerender(<NewsAgainstUsualCard symbol="FTNT" read={read({ count: 0, usual: 2, feeds: [], weeks: weeks([2, 2, 0, 2, 2, 2, 2, 2, 2, 2, 2, 2, 0]) })} stories={[]} />);
    expect(card().textContent).toContain('No stories, usually 2');
    // A week read with no stories keeps its place on the line; there is no list to open.
    expect(columns()).toHaveLength(13);
    expect(card().querySelector('summary')).toBeNull();
    rerender(<NewsAgainstUsualCard symbol="FTNT" read={read({ count: 2, usual: 0 })} stories={[]} />);
    expect(card().textContent).toContain('2 stories, usually none');
  });

  it('shows no usual and no usual line with too few weeks, says how many were counted, and draws no column for a gap', () => {
    render(<NewsAgainstUsualCard symbol="FTNT" read={read({ count: 4, usual: null, weeksCounted: 5, weeks: weeks([null, null, null, null, null, null, null, 1, 2, 1, 0, 1, 4]) })} stories={[]} />);
    expect(card().textContent).toContain('4 stories, no usual yet');
    expect(card().querySelector('[data-no-usual]')!.textContent).toBe('5 of 12 weeks counted.');
    // The first weeks: the day counting began and the first day a usual can exist. Nothing is filled in before it.
    cleanup();
    render(<NewsAgainstUsualCard symbol="FTNT" read={read({ count: 4, usual: null, weeksCounted: 0, began: '2026-12-25', usualFrom: '2027-03-25' })} stories={[]} />);
    expect(card().querySelector('[data-no-usual]')!.textContent).toBe('0 of 12 weeks counted.Counting began Fri 25 Dec.A usual needs 12 whole weeks before this one: Thu 25 Mar 2027 at the earliest.');
    cleanup();
    render(<NewsAgainstUsualCard symbol="FTNT" read={read({ count: 4, usual: null, weeksCounted: 5, weeks: weeks([null, null, null, null, null, null, null, 1, 2, 1, 0, 1, 4]) })} stories={[]} />);
    expect(card().querySelector('[data-usual]')).toBeNull();
    expect(columns()).toEqual([1, 2, 1, 0, 1, 4]);
    expect(within(card()).getByRole('list', { name: 'What the chart shows' }).textContent).toBe('This week');
  });

  it('shows no count for a week that is not whole yet, and says the list could not be read when it could not', () => {
    const { rerender } = render(<NewsAgainstUsualCard symbol="FTNT" read={read({ count: null, daysRead: 3, usual: null, weeksCounted: 0 })} stories={[]} />);
    expect(card().textContent).toBe('News this weekThis week is not whole yet: 3 of 7 days read.No count is shown.');
    rerender(<NewsAgainstUsualCard symbol="FTNT" read={read()} stories={null} />);
    expect(card().textContent).toContain('The stories could not be listed just now.');
  });

  it('is a count and never a verdict: no word of good or bad, and no word about the price', () => {
    render(<NewsAgainstUsualCard symbol="FTNT" read={read()} stories={[]} />);
    expect(card().textContent).not.toMatch(/good|bad|positive|negative|bullish|bearish|because|price|rose|fell|score/i);
    expect(card().innerHTML).not.toMatch(/text-positive|text-negative|bg-positive|bg-negative/);
  });
});

describe('reading the count for a stock page', () => {
  const whole = { today: '2026-12-24', rows: [] };

  it('draws nothing for a name that is not counted, and asks for nothing', async () => {
    expect(await NewsAgainstUsual({ symbol: 'BHP.AX' })).toBeNull();
    expect(mocks.days).not.toHaveBeenCalled();
  });

  it('draws nothing where nothing is counted yet, and says so when the read failed', async () => {
    mocks.days.mockResolvedValue('none');
    expect(await NewsAgainstUsual({ symbol: 'FTNT' })).toBeNull();
    mocks.days.mockResolvedValue(whole);
    expect(await NewsAgainstUsual({ symbol: 'FTNT' })).toBeNull(); // never counted: the first days, not a fault
    mocks.days.mockResolvedValue('unread');
    render(await NewsAgainstUsual({ symbol: 'FTNT' }));
    expect(screen.getByRole('alert').textContent).toBe("This week's news could not be read. No count is shown.");
    expect(screen.getByRole('link', { name: 'Try again' }).getAttribute('href')).toBe('/tickers/FTNT');
    expect(mocks.stories).not.toHaveBeenCalled();
  });

  it('holds its place with a waiting shape while it reads', () => {
    render(<NewsAgainstUsualLoading />);
    expect(card().getAttribute('aria-busy')).toBe('true');
    expect(card().querySelector('[data-skeleton]')).not.toBeNull();
  });
});
