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
import { LEARN_PROGRESS_KEY, loadLearnProgress, localDay, markLessonDone, nextLesson, thisWeek } from '@/lib/learn-progress';
import { TRACKS, getLesson } from '@/lib/lessons';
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
    expect(loadLearnProgress().done).toEqual({ 'lyra-itself/1': '2026-12-18' });
  });

  it('marks a lesson finished on the device-local day', () => {
    // Local clock built and read in the same zone: safe on any machine.
    markLessonDone('lyra-itself', 2, new Date(2026, 11, 18, 23, 30));
    expect(JSON.parse(stored()!)).toEqual({ v: 1, done: { 'lyra-itself/2': '2026-12-18' } });
    expect(localDay(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('offers lesson 1 first, then the next not done, and nothing once all are done', () => {
    expect(nextLesson(loadLearnProgress())).toMatchObject({ n: 1 });
    seed({ 'lyra-itself/1': '2026-12-16', 'lyra-itself/2': '2026-12-17' });
    expect(nextLesson(loadLearnProgress())).toMatchObject({ n: 3 });
    seed(Object.fromEntries(track.lessons.map((_, i) => [`lyra-itself/${i + 1}`, '2026-12-17'])));
    // Lyra itself done: the next track's first lesson is offered.
    expect(nextLesson(loadLearnProgress())).toMatchObject({ track: { id: 'how-markets-fit-together' }, n: 1 });
    seed(Object.fromEntries(TRACKS.flatMap((t) => t.lessons.map((_, i) => [`${t.id}/${i + 1}`, '2026-12-17']))));
    expect(nextLesson(loadLearnProgress())).toBeNull();
  });

  it('marks the days of this week, Monday to Sunday, with a finished lesson', () => {
    seed({ 'lyra-itself/1': '2026-12-14', 'lyra-itself/2': '2026-12-16', 'lyra-itself/3': '2026-12-01' });
    const week = thisWeek(loadLearnProgress(), new Date(2026, 11, 18, 9, 0));
    expect(week.map((d) => d.date)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
    expect(week.filter((d) => d.learned).map((d) => d.day)).toEqual(['Monday', 'Wednesday']);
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
    expect(Object.keys(JSON.parse(stored()!).done)).toEqual(['lyra-itself/1']);
    expect(screen.getByRole('progressbar', { name: 'Lyra itself' }).getAttribute('aria-valuetext')).toBe('1 of 6');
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
    // Where it sits in its track, under the one name: the journey says it in words.
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Lyra itself: one lesson done, lesson two, Price and momentum, is next, four to come');
    expect(screen.getByText('Lyra itself · lesson 2 of 6')).toBeTruthy();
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

  it('Your progress with nothing done: one card holds the figure, the week and the one button, and no Next card', async () => {
    render(<ProgressScreen />);
    const first = await screen.findByRole('region', { name: 'Learned so far' });
    // As drawn: this week sits in the figure's card under its own title, and the button under the week.
    expect(first.contains(screen.getByRole('region', { name: 'This week' }))).toBe(true);
    expect(within(first).getByRole('heading', { level: 2, name: 'This week' })).toBeTruthy();
    expect(within(first).getByRole('link', { name: 'Start lesson 1' })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Start lesson 1' })).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Next' })).toBeNull();
    // The cards in the drawn order.
    expect(screen.getAllByRole('region').map((card) => card.getAttribute('aria-label') ?? 'This week')).toEqual(['Learned so far', 'This week', 'Tracks', 'Level']);
  });

  it('Your progress draws each track as Learn does: its tile, its bar, and Done only when every lesson is', async () => {
    const all = Object.fromEntries(track.lessons.map((_, i) => [`lyra-itself/${i + 1}`, '2026-12-16']));
    seed(all);
    render(<ProgressScreen />);
    const tracks = await screen.findByRole('region', { name: 'Tracks' });
    const rows = within(tracks).getAllByRole('link');
    expect(rows).toHaveLength(TRACKS.length);
    await waitFor(() => expect(rows[0]!.textContent).toContain(`${track.lessons.length} of ${track.lessons.length} lessons`));
    expect(rows[0]!.textContent).toContain('Done');
    for (const row of rows.slice(1)) expect(row.textContent).not.toContain('Done');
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
    expect(within(screen.getByRole('region', { name: 'Tracks' })).getByText('2 of 6 lessons')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Next' })).getByRole('link', { name: /RSI in plain words/ }).getAttribute('href')).toBe('/education/lesson/lyra-itself/3');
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
