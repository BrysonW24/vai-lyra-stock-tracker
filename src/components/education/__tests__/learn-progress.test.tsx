// @vitest-environment jsdom
/**
 * Lesson progress (learn-progress.html), kept on this device only: written once, when a lesson reaches
 * its win card, and read by Learn, the track page and Your progress. Opening a page writes nothing.
 * "Clear this device" removes it and the local copy carries it. Gentle: no streak count, no warning,
 * no switch that does nothing (Sounds and Remind me are left out).
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/education',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('not found');
  },
  redirect: vi.fn(),
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

import { LessonPlayer } from '@/components/education/LessonPlayer';
import { ProgressScreen, TodayCard, TrackLessons, TracksCard } from '@/components/education/LearnProgressViews';
import { LearningPath } from '@/components/education/LearningPath';
import { CLEAR_LOCAL_REMOVES, buildLocalCopy, clearAllLocalData } from '@/lib/account';
import { LEARN_PROGRESS_KEY, doneInTrack, learnProgressUnread, lessonKey, lessonsLearned, lessonsOverTime, loadLearnProgress, localDay, markLessonDone, nextLesson, thisWeek } from '@/lib/learn-progress';
import { TRACKS, getLesson, getTrack } from '@/lib/lessons';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const track = TRACKS[0]!;
const stored = () => window.localStorage.getItem(LEARN_PROGRESS_KEY);
const seed = (done: Record<string, string>) => window.localStorage.setItem(LEARN_PROGRESS_KEY, JSON.stringify({ v: 1, done }));

beforeEach(installMemoryStorage);
afterEach(cleanup);

describe('the progress store', () => {
  it('reads nothing done from an empty, broken or other-version store', () => {
    expect(loadLearnProgress().done).toEqual({});
    window.localStorage.setItem(LEARN_PROGRESS_KEY, '{broken');
    expect(loadLearnProgress().done).toEqual({});
    window.localStorage.setItem(LEARN_PROGRESS_KEY, JSON.stringify({ v: 2, done: { 'lyra-itself/1': '2026-12-18' } }));
    expect(loadLearnProgress().done).toEqual({});
    seed({ 'lyra-itself/1': '2026-12-18', 'lyra-itself/2': 'yesterday' });
    expect(loadLearnProgress().done).toEqual({ 'what-a-share-is': '2026-12-18' });
  });

  it('marks a lesson finished on the device-local day', () => {
    // Local clock built and read in the same zone: safe on any machine.
    markLessonDone('lyra-itself', 2, new Date(2026, 11, 18, 23, 30));
    expect(JSON.parse(stored()!)).toEqual({ v: 1, done: { 'price-and-momentum': '2026-12-18' } });
    expect(localDay(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('offers lesson 1 first, then the next not done, and nothing once all are done', () => {
    expect(nextLesson(loadLearnProgress())).toMatchObject({ n: 1 });
    seed({ 'lyra-itself/1': '2026-12-16', 'lyra-itself/2': '2026-12-17' });
    expect(nextLesson(loadLearnProgress())).toMatchObject({ n: 3 });
    seed(Object.fromEntries(track.lessons.map((_, i) => [`lyra-itself/${i + 1}`, '2026-12-17'])));
    // Lyra itself done: the next track's first lesson is offered.
    expect(nextLesson(loadLearnProgress())).toMatchObject({ track: { id: 'how-markets-fit-together' }, n: 1 });
    // Every lesson, by its own id: a finished lesson is kept that way now, and a track added since has no place a device ever saved it by.
    seed(Object.fromEntries(TRACKS.flatMap((t) => t.lessons.map((lesson) => [lesson.id, '2026-12-17']))));
    expect(nextLesson(loadLearnProgress())).toBeNull();
  });

  it('marks the days of this week, Monday to Sunday, with a finished lesson', () => {
    seed({ 'lyra-itself/1': '2026-12-14', 'lyra-itself/2': '2026-12-16', 'lyra-itself/3': '2026-12-01' });
    const week = thisWeek(loadLearnProgress(), new Date(2026, 11, 18, 9, 0));
    expect(week.map((d) => d.date)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
    expect(week.filter((d) => d.learned).map((d) => d.day)).toEqual(['Monday', 'Wednesday']);
  });
});

describe('a device that saved its lessons by place', () => {
  /** Every lesson Lyra had while ticks were saved by place, in the order a device counted them. */
  const PLACES: Array<[string, string]> = [
    ['lyra-itself/1', 'what-a-share-is'], ['lyra-itself/2', 'price-and-momentum'], ['lyra-itself/3', 'rsi-in-plain-words'],
    ['lyra-itself/4', 'macd-in-plain-words'], ['lyra-itself/5', 'risk-comes-first'], ['lyra-itself/6', 'how-lyra-helps'],
    ['how-markets-fit-together/1', 'the-map'], ['how-markets-fit-together/2', 'what-this-study-is-called'],
    ['how-markets-fit-together/3', 'speed-and-change-of-speed'], ['how-markets-fit-together/4', 'inside-the-share-market'],
    ['how-markets-fit-together/5', 'when-markets-agree'], ['how-markets-fit-together/6', 'liquidity'],
    ['how-markets-fit-together/7', 'the-track-record'], ['how-markets-fit-together/8', 'risk-first'],
  ];

  it('keeps every tick on the lesson it was earned on, and only that one', () => {
    for (const [place, id] of PLACES) {
      seed({ [place]: '2026-12-20' });
      expect(loadLearnProgress().done, place).toEqual({ [id]: '2026-12-20' });
      expect(lessonsLearned(loadLearnProgress()), place).toBe(1);
    }
    seed(Object.fromEntries(PLACES.map(([place]) => [place, '2026-12-20'])));
    expect(lessonsLearned(loadLearnProgress())).toBe(PLACES.length);
  });

  it('writes nothing when it is read, and saves them all by id with the next lesson finished', () => {
    const old = { 'lyra-itself/1': '2026-12-16', 'how-markets-fit-together/6': '2026-12-17', 'gone/9': '2026-12-01' };
    seed(old);
    loadLearnProgress();
    expect(JSON.parse(stored()!)).toEqual({ v: 1, done: old });
    markLessonDone('lyra-itself', 2, new Date(2026, 11, 18, 9, 0));
    // A place no lesson ever held is kept as it was: nothing on the device is dropped.
    const kept = { 'what-a-share-is': '2026-12-16', liquidity: '2026-12-17', 'gone/9': '2026-12-01', 'price-and-momentum': '2026-12-18' };
    expect(JSON.parse(stored()!)).toEqual({ v: 1, done: kept });
    expect(loadLearnProgress().done).toEqual(kept);
  });

  it('counts a lesson saved both ways once, on its later day', () => {
    seed({ 'lyra-itself/1': '2026-12-16', 'what-a-share-is': '2026-12-20', 'price-and-momentum': '2026-12-15', 'lyra-itself/2': '2026-12-19' });
    expect(loadLearnProgress().done).toEqual({ 'what-a-share-is': '2026-12-20', 'price-and-momentum': '2026-12-19' });
    expect(lessonsLearned(loadLearnProgress())).toBe(2);
  });

  it('follows a lesson that moves in its track, or to another one', () => {
    const [first, second] = [TRACKS[0]!, TRACKS[1]!];
    const [before, after] = [[...first.lessons], [...second.lessons]];
    seed({ 'lyra-itself/1': '2026-12-16', 'price-and-momentum': '2026-12-17' });
    try {
      // The first lesson goes to the end of the next track; the rest of its own track moves up one.
      second.lessons.push(first.lessons.shift()!);
      const progress = loadLearnProgress();
      expect(doneInTrack(progress, first)).toBe(1);
      expect(progress.done[lessonKey(first.id, 1)]).toBe('2026-12-17');
      expect(progress.done[lessonKey(first.id, 2)]).toBeUndefined();
      expect(doneInTrack(progress, second)).toBe(1);
      expect(progress.done[lessonKey(second.id, second.lessons.length)]).toBe('2026-12-16');
      expect(lessonsLearned(progress)).toBe(2);
    } finally {
      first.lessons.splice(0, first.lessons.length, ...before);
      second.lessons.splice(0, second.lessons.length, ...after);
    }
  });

  it('needs an id no other lesson has, in any track', () => {
    const ids = TRACKS.flatMap((each) => each.lessons.map((lesson) => lesson.id));
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
    // A slash would read as a place.
    expect(ids.filter((id) => !/^[a-z0-9-]+$/.test(id))).toEqual([]);
  });
});

describe('the one write', () => {
  it('happens when a lesson reaches its win card, and not before', () => {
    const lesson = getLesson(track.id, 1)!;
    render(<LessonPlayer trackId={track.id} trackTitle={track.title} trackLength={track.lessons.length} n={1} lesson={lesson} next={{ n: 2, title: 'Price and momentum' }} />);
    for (let i = 0; i < lesson.cards.length; i++) {
      expect(stored()).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    }
    expect(Object.keys(JSON.parse(stored()!).done)).toEqual(['what-a-share-is']);
    expect(screen.getByRole('img', { name: 'Lyra itself 1 of 6' })).toBeTruthy();
  });

  it('does not happen when a page that reads progress opens', async () => {
    render(
      <>
        <TodayCard />
        <TracksCard />
        <TrackLessons track={track} />
        <ProgressScreen />
        <LearningPath />
      </>,
    );
    await screen.findByText('Learned so far');
    expect(stored()).toBeNull();
  });
});

describe('what reads it', () => {
  it('Learn and the track page say what is done and what is next', async () => {
    seed({ 'lyra-itself/1': '2026-12-16', 'lyra-itself/2': '2026-12-17' });
    render(
      <>
        <TracksCard />
        <TrackLessons track={track} />
      </>,
    );
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Tracks' })).getByText('2 of 6 lessons')).toBeTruthy());
    const lessons = within(screen.getByRole('region', { name: 'Lessons' })).getAllByRole('link');
    expect(lessons.map((row) => row.textContent?.match(/Done|Next/)?.[0] ?? '')).toEqual(['Done', 'Done', 'Next', '', '', '']);
    expect(screen.getByRole('link', { name: 'Start lesson 3' }).getAttribute('href')).toBe('/education/lesson/lyra-itself/3');
  });

  it('Learn\'s today\'s lesson is the next one not done', async () => {
    seed({ 'lyra-itself/1': '2026-12-16' });
    render(<TodayCard />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Price and momentum'));
    expect(screen.getByRole('link', { name: "Start today's lesson" }).getAttribute('href')).toBe('/education/lesson/lyra-itself/2');
    // The lesson's own picture, from its card.
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('A made-up price line that falls from $40 to $28, flattens, then turns up to about $31');
    expect(screen.getByText('Lyra itself · lesson 2 of 6')).toBeTruthy();
  });

  it('Today counts a track that starts at lesson 6 by its place, so it never says "lesson 1" of a lesson 6', async () => {
    const earlier = TRACKS.slice(0, TRACKS.findIndex((each) => each.id === 'reading-patterns'));
    // By lesson id, as a finished lesson is kept now: a track added since the change has no saved place to read.
    seed(Object.fromEntries(earlier.flatMap((each) => each.lessons.map((lesson) => [lesson.id, '2026-12-16']))));
    render(<TodayCard />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Trend'));
    expect(screen.getByText(`Reading patterns · 1 of ${getTrack('reading-patterns')!.lessons.length}`)).toBeTruthy();
  });

  it('Your progress starts gently, says where it is kept, and has no switches', async () => {
    render(<ProgressScreen />);
    expect(await screen.findByText('Three minutes is enough to start.')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'This week' })).getByRole('img').getAttribute('aria-label')).toMatch(/^No lessons finished this week yet/);
    expect(screen.getByRole('link', { name: 'Start lesson 1' }).getAttribute('href')).toBe('/education/lesson/lyra-itself/1');
    expect(screen.getByText('Your progress is kept on this device only.')).toBeTruthy();
    expect(screen.queryAllByRole('switch')).toEqual([]);
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
    expect(screen.queryByText(/Sounds|Remind me|streak/i)).toBeNull();
  });

  it('Your progress with nothing done: the figure and the one button, no line, the week in its own card, and no Next card', async () => {
    render(<ProgressScreen />);
    const first = await screen.findByRole('region', { name: 'Learned so far' });
    // As drawn: with nothing done there is no chart, and the button sits right under the figure.
    expect(within(first).queryByRole('img')).toBeNull();
    expect(first.contains(screen.getByRole('region', { name: 'This week' }))).toBe(false);
    expect(within(first).getByRole('link', { name: 'Start lesson 1' })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Start lesson 1' })).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Next' })).toBeNull();
    // The cards in the drawn order.
    expect(screen.getAllByRole('region').map((card) => card.getAttribute('aria-label'))).toEqual(['Learned so far', 'This week', 'Tracks', 'Level']);
  });

  it('Your progress draws each track as a bar with how many of its lessons are done', async () => {
    const all = Object.fromEntries(track.lessons.map((_, i) => [`lyra-itself/${i + 1}`, '2026-12-16']));
    seed(all);
    render(<ProgressScreen />);
    const tracks = await screen.findByRole('region', { name: 'Tracks' });
    const rows = within(tracks).getAllByRole('link');
    expect(rows).toHaveLength(TRACKS.length);
    expect(rows.map((row) => row.textContent)).toEqual(TRACKS.map((each, i) => `${each.title}${i === 0 ? each.lessons.length : 0} of ${each.lessons.length}`));
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(TRACKS.map((each) => `/education/tracks/${each.id}`));
    // A bar under each: the share done, as a width.
    expect(rows.map((row) => (row.querySelector('[aria-hidden] > span') as HTMLElement).style.width)).toEqual(['100%', ...TRACKS.slice(1).map(() => '0%')]);
  });

  it('Your progress names the next lesson with its track and minutes, and the level in one line', async () => {
    seed({ 'lyra-itself/1': '2026-12-16' });
    render(<ProgressScreen />);
    const next = within(await screen.findByRole('region', { name: 'Next' })).getByRole('link');
    const lesson = track.lessons[1]!;
    expect(next.textContent).toBe(`${lesson.title}${track.title} · ${lesson.minutes} minutes`);
    expect(screen.queryByRole('link', { name: 'Start lesson 1' })).toBeNull();
    const level = within(screen.getByRole('region', { name: 'Level' })).getByRole('link');
    expect(level.getAttribute('href')).toBe('/education/path');
    await waitFor(() => expect(level.textContent).toBe('LevelBeginner'));
  });

  it('Your progress counts the lessons, the days this week and each track', async () => {
    const today = localDay(new Date());
    seed({ 'lyra-itself/1': today, 'lyra-itself/2': today });
    render(<ProgressScreen />);
    expect(await screen.findByText('Nicely done, and keep it easy.')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    const week = within(screen.getByRole('region', { name: 'This week' })).getByRole('img');
    expect(week.getAttribute('aria-label')).toMatch(/^1 day this week/);
    expect(week.getAttribute('aria-label')).toMatch(/Today is/);
    expect(within(screen.getByRole('region', { name: 'Tracks' })).getByText('2 of 6')).toBeTruthy();
    // Both on one day: too little to draw a line from.
    expect(within(screen.getByRole('region', { name: 'Learned so far' })).queryByRole('img')).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Next' })).getByRole('link', { name: /RSI in plain words/ }).getAttribute('href')).toBe('/education/lesson/lyra-itself/3');
  });
});

describe('lessons learned over time', () => {
  const now = new Date(2026, 11, 24, 9, 0);

  it('counts up day by day from the day before the first lesson to today', () => {
    const days = lessonsOverTime({ v: 1, done: { 'what-a-share-is': '2026-12-20', 'price-and-momentum': '2026-12-22', 'rsi-in-plain-words': '2026-12-22' } }, now)!;
    expect(days.map((day) => `${day.date} ${day.learned}`)).toEqual(['2026-12-19 0', '2026-12-20 1', '2026-12-21 1', '2026-12-22 3', '2026-12-23 3', '2026-12-24 3']);
  });

  it('has nothing to draw until lessons were finished on two days', () => {
    expect(lessonsOverTime({ v: 1, done: {} }, now)).toBeNull();
    expect(lessonsOverTime({ v: 1, done: { 'what-a-share-is': '2026-12-20', 'price-and-momentum': '2026-12-20' } }, now)).toBeNull();
  });

  it('ends on the count beside it: a lesson that is not written is left out, and a later day counts as today', () => {
    const progress = { v: 1 as const, done: { 'what-a-share-is': '2026-12-23', 'price-and-momentum': '2027-01-09', 'gone/1': '2026-10-01' } };
    const days = lessonsOverTime(progress, now)!;
    expect(days[0]).toEqual({ date: '2026-12-22', learned: 0 });
    expect(days.at(-1)).toEqual({ date: '2026-12-24', learned: lessonsLearned(progress) });
  });

  const ago = (days: number) => {
    const at = new Date();
    return localDay(new Date(at.getFullYear(), at.getMonth(), at.getDate() - days));
  };
  const line = () => within(screen.getByRole('region', { name: 'Learned so far' })).getByRole('img').getAttribute('aria-label')!;

  it('is drawn on Your progress, with a shorter time to choose once there is more than that to show', async () => {
    seed({ 'lyra-itself/1': ago(60), 'lyra-itself/2': ago(40), 'lyra-itself/3': ago(2) });
    render(<ProgressScreen />);
    await screen.findByText('Learned so far');
    expect(line()).toMatch(/^Lessons learned, from 0 on .+ to 3 on /);
    // 61 days so far: a month is shorter than that, three months is not.
    expect(screen.getAllByRole('radio').map((choice) => choice.textContent)).toEqual(['1M', 'All']);
    fireEvent.click(screen.getByRole('radio', { name: '1M' }));
    expect(line()).toMatch(/^Lessons learned, from 2 on .+ to 3 on /);
  });

  it('offers no switch while there is less than a month', async () => {
    seed({ 'lyra-itself/1': ago(6), 'lyra-itself/2': ago(1) });
    render(<ProgressScreen />);
    await screen.findByText('Learned so far');
    expect(line()).toMatch(/ to 2 on /);
    expect(screen.queryAllByRole('radio')).toEqual([]);
  });
});

describe('progress this device will not give', () => {
  it('says so in place of a count of nought, and the level still opens', async () => {
    window.localStorage.setItem(LEARN_PROGRESS_KEY, '{broken');
    render(<ProgressScreen />);
    expect(await screen.findByText('Your progress could not be read just now')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('Learned so far')).toBeNull();
    expect(screen.getByRole('link', { name: /Level/ }).getAttribute('href')).toBe('/education/path');
  });

  it('is not what a device with nothing kept yet looks like', () => {
    expect(learnProgressUnread()).toBe(false);
  });
});

describe('clearing progress', () => {
  it('Your progress clears only the lesson progress, after asking, and shows the fresh start', async () => {
    seed({ 'lyra-itself/1': '2026-12-16' });
    window.localStorage.setItem('lyra.portfolio.holdings', '[]');
    render(<ProgressScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Clear my progress' }));
    const sheet = screen.getByRole('dialog', { name: 'Clear your lesson progress?' });
    expect(within(sheet).getByRole('alert').textContent).toMatch(/lessons\s+marked\s+done/);
    expect(stored()).not.toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Clear my progress' }));
    expect(stored()).toBeNull();
    expect(window.localStorage.getItem('lyra.portfolio.holdings')).toBe('[]');
    expect(await screen.findByText('Three minutes is enough to start.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clear my progress' })).toBeNull();
  });

  it('offers no clear when nothing is done', async () => {
    render(<ProgressScreen />);
    await screen.findByText('Learned so far');
    expect(screen.queryByRole('button', { name: 'Clear my progress' })).toBeNull();
  });
});

describe('one name for each lesson', () => {
  it('the beginner path calls its six steps by their lessons\' titles', async () => {
    render(<LearningPath />);
    for (const lesson of track.lessons) expect(screen.getAllByText(lesson.title).length, lesson.title).toBeGreaterThan(0);
    expect(screen.queryByText('What a share actually is')).toBeNull();
    expect(screen.queryByText('Price vs momentum')).toBeNull();
  });
});

describe('the registers', () => {
  it('"Clear this device" removes it, names it, and the local copy carries it', () => {
    seed({ 'lyra-itself/1': '2026-12-16' });
    expect(CLEAR_LOCAL_REMOVES).toContain('Your lesson progress');
    expect(buildLocalCopy(window.localStorage, new Date('2026-12-18T00:00:00Z')).data[LEARN_PROGRESS_KEY]).toEqual({ v: 1, done: { 'lyra-itself/1': '2026-12-16' } });
    act(() => clearAllLocalData());
    expect(stored()).toBeNull();
  });
});
