// @vitest-environment jsdom
/**
 * Every lesson as a picture, as learn-lessons-list-visual-b-v3.html draws it: the tracks with their counts, a tile a
 * lesson led by its own picture, a filled dot for done and a ring for not done, and the empty and failed screens.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/education/tracks',
  useSearchParams: () => new URLSearchParams(),
  redirect: vi.fn(),
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

import EducationPage from '@/app/education/page';
import LessonsError from '@/app/education/tracks/(list)/error';
import LessonsLoading from '@/app/education/tracks/(list)/loading';
import LessonsPage from '@/app/education/tracks/(list)/page';
import { LessonThumb } from '@/components/education/LessonThumb';
import { LessonsList } from '@/components/education/LessonsList';
import { LEARN_PROGRESS_KEY } from '@/lib/learn-progress';
import { LESSON_TILES } from '@/lib/lesson-tiles';
import { LESSON_COUNT, TRACKS, lessonHref, lessonPicture, shownNumber, type LessonPicture } from '@/lib/lessons';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const seed = (...done: string[]) =>
  window.localStorage.setItem(LEARN_PROGRESS_KEY, JSON.stringify({ v: 1, done: Object.fromEntries(done.map((key) => [key, '2026-12-18'])) }));
const open = async () => render(<>{await LessonsPage()}</>);
const [first, second] = TRACKS;
const tilesOf = (title: string) => within(screen.getByRole('region', { name: title })).getAllByRole('link');
const marks = (root: Element) => Array.from(root.querySelectorAll('[data-check]')).map((mark) => mark.getAttribute('data-check'));
const said = (tile: Element) => Array.from(tile.querySelectorAll('.sr-only')).at(-1)?.textContent;

beforeEach(installMemoryStorage);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the lessons as tiles', () => {
  it('shows every written lesson in its track, each opening that lesson and led by its own picture', async () => {
    await open();
    for (const track of TRACKS) {
      const tiles = tilesOf(track.title);
      expect(tiles.map((tile) => tile.getAttribute('href'))).toEqual(track.lessons.map((_, i) => lessonHref(track.id, i + 1)));
      tiles.forEach((tile, i) => {
        const lesson = track.lessons[i]!;
        expect(tile.textContent).toContain(lesson.title);
        const thumb = tile.querySelector('[data-thumb-kind]')!;
        expect(thumb.getAttribute('data-thumb-kind')).toBe(LESSON_TILES[lesson.id] ? 'tile' : lessonPicture(lesson)?.kind);
        // Never an empty box: a lesson whose picture is too busy to shrink has a shape drawn for its tile.
        expect(thumb.childElementCount).toBeGreaterThan(0);
        // The picture leads: the title follows it.
        expect(thumb.compareDocumentPosition(within(tile).getByText(lesson.title)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      });
    }
  });

  it("prints the number the lesson's own page shows, which can carry on from the track before", async () => {
    await open();
    expect(TRACKS.some((track) => track.startsAt)).toBe(true);
    for (const track of TRACKS) {
      const numbers = tilesOf(track.title).map((tile) => tile.querySelector('.sr-only')!.parentElement!.textContent);
      expect(numbers).toEqual(track.lessons.map((_, i) => `Lesson ${shownNumber(track, i + 1)}`));
    }
  });

  it('marks what this device finished with a filled dot and the rest with a ring, and says it in words', async () => {
    seed(`${first!.id}/1`, `${first!.id}/3`, `${second!.id}/2`);
    await open();
    await screen.findByText(`3 of ${LESSON_COUNT} done`);
    const tiles = tilesOf(first!.title);
    expect(tiles.map((tile) => marks(tile))).toEqual(first!.lessons.map((_, i) => [i === 0 || i === 2 ? 'pass' : 'not']));
    expect(tiles.map(said)).toEqual(first!.lessons.map((_, i) => (i === 0 || i === 2 ? 'Done' : 'Not done')));
    const key = screen.getByRole('list', { name: 'What the marks mean' });
    expect(within(key).getAllByRole('listitem').map((item) => [item.textContent?.trim(), ...marks(item)])).toEqual([['Done', 'pass'], ['Not done', 'not']]);
  });

  it('counts each track and the whole list, with the bar at that share', async () => {
    seed(`${first!.id}/1`, `${second!.id}/1`, `${second!.id}/2`);
    const { container } = await open();
    await screen.findByText(`3 of ${LESSON_COUNT} done`);
    expect(screen.getByRole('region', { name: first!.title }).textContent).toContain(`1 of ${first!.lessons.length} done`);
    expect(screen.getByRole('region', { name: second!.title }).textContent).toContain(`2 of ${second!.lessons.length} done`);
    expect(parseFloat(container.querySelector<HTMLElement>('[data-done-bar]')!.style.width)).toBeCloseTo((3 / LESSON_COUNT) * 100, 3);
  });

  it('takes no notice of a kept lesson that is not in the list', async () => {
    seed(`${first!.id}/1`, `${first!.id}/99`, 'a-track-that-went/1');
    await open();
    expect(await screen.findByText(`1 of ${LESSON_COUNT} done`)).toBeTruthy();
  });

  it('offers the first lesson when nothing is done, and no button once something is', async () => {
    const { unmount } = await open();
    const start = await screen.findByRole('link', { name: `Start with ${first!.lessons[0]!.title}` });
    expect(start.getAttribute('href')).toBe(lessonHref(first!.id, 1));
    unmount();
    seed(`${second!.id}/1`);
    await open();
    await screen.findByText(`1 of ${LESSON_COUNT} done`);
    expect(screen.queryByRole('link', { name: /^Start with/ })).toBeNull();
  });

  it('is opened from Learn', async () => {
    render(<>{await EducationPage({ searchParams: Promise.resolve({}) })}</>);
    expect(screen.getByRole('link', { name: 'Lessons in pictures' }).getAttribute('href')).toBe('/education/tracks');
  });
});

describe('when done is not known', () => {
  it('claims nothing before this device is read: no mark on a tile and no count of done', () => {
    const page = document.createElement('div');
    page.innerHTML = renderToString(<LessonsList />);
    expect(page.querySelectorAll('a [data-check]')).toHaveLength(0);
    expect(page.textContent).not.toMatch(/\d of \d/);
    expect(page.textContent).toContain(`${LESSON_COUNT} lessons`);
    expect(page.textContent).not.toContain('Start with');
  });

  it('says so when this device will not give its progress, and still opens every lesson', async () => {
    vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { container } = await open();
    await waitFor(() => expect(screen.getByText('Your progress could not be read just now')).toBeTruthy());
    expect(marks(container)).toEqual([]);
    expect(container.textContent).not.toMatch(/\d of \d/);
    expect(TRACKS.flatMap((track) => tilesOf(track.title))).toHaveLength(LESSON_COUNT);
    expect(screen.queryByRole('link', { name: /^Start with/ })).toBeNull();
  });
});

describe('the lessons, not there yet', () => {
  it('keeps its name over grey outlines while it loads, with no count', () => {
    const { container } = render(<LessonsLoading />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Lessons');
    expect(screen.getByText('Loading the page').getAttribute('role')).toBe('status');
    expect(container.textContent).not.toMatch(/done/);
  });

  it('says what is done is kept when the page fails, and Try again asks for it again', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reset = vi.fn();
    render(<LessonsError error={new Error('no read')} reset={reset} />);
    expect(screen.getByRole('alert').textContent?.replace(/\s+/g, ' ')).toBe('The lessons did not load. What you have done is kept.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});

describe('a small picture', () => {
  const small = (picture: LessonPicture) => render(<LessonThumb lesson={{ id: 'made-up', cards: [{ kind: 'picture', picture, line: 'A line', lines: [], tryIt: { screen: 'radar', does: 'look' } }] }} />).container;
  const words = { label: 'A made-up picture', caption: 'Made up' };

  it('draws a rise as a rise and keeps its words off', () => {
    const drawn = small({ kind: 'line', points: [8, 10, 12], marks: [12, 8], days: ['Mon', 'Fri'], ...words });
    const heights = drawn.querySelector('path')!.getAttribute('d')!.split(/[ML]/).filter(Boolean).map((spot) => Number(spot.trim().split(' ')[1]));
    // Higher on the picture is a smaller number.
    expect(heights[0]).toBeGreaterThan(heights[1]!);
    expect(heights[1]).toBeGreaterThan(heights[2]!);
    expect(drawn.textContent).toBe('');
  });

  it('draws one line for each name, and the level where there is one', () => {
    const lines = [{ name: 'One', points: [1, 2] }, { name: 'Two', points: [2, 1] }];
    const drawn = small({ kind: 'lines', lines, days: ['Mon', 'Fri'], level: { at: 2, name: 'Target' }, ...words });
    expect(drawn.querySelectorAll('[data-thumb="line"]')).toHaveLength(2);
    expect(drawn.querySelectorAll('[data-thumb="level"]')).toHaveLength(1);
  });

  it('sets a fall left of the middle and a rise right of it, each by its size', () => {
    const drawn = small({ kind: 'moves', rows: [{ name: 'Up', value: 4 }, { name: 'Down', value: -2 }], ...words });
    const [up, down] = Array.from(drawn.querySelectorAll('rect')).map((bar) => ({ x: Number(bar.getAttribute('x')), width: Number(bar.getAttribute('width')) }));
    expect(up!.x).toBe(50);
    expect(down!.x + down!.width).toBeCloseTo(50, 1);
    expect(up!.width).toBeCloseTo(down!.width * 2, 1);
  });

  it('shades the part a lesson is about, dashes its levels and its average, and leaves its words off', () => {
    const drawn = small({
      kind: 'marked', top: 100, bottom: 0, days: ['Week 1', 'Week 4'], levels: [80, 20], shade: { from: 1, to: 3, tone: 'positive', level: 20 },
      lines: [{ look: 'own', points: [80, 20, 40, 60] }, { look: 'dashed', points: [70, 60, 50, 50] }],
      labels: [{ says: 'Sold here', look: 'plain', at: 1, value: 20 }], ...words,
    });
    expect(drawn.querySelectorAll('[data-thumb="level"]')).toHaveLength(2);
    expect(Array.from(drawn.querySelectorAll('[data-thumb="line"]')).map((line) => line.hasAttribute('stroke-dasharray'))).toEqual([false, true]);
    // From the low at 20 of 100 (32 down a thumb 40 high), along the line, and back at that height.
    expect(drawn.querySelector('[data-thumb="shade"]')!.getAttribute('d')).toBe('M33.3 32.0 L66.7 24.0 L100.0 16.0 L100.0 32.0 L33.3 32.0 Z');
    expect(drawn.textContent).toBe('');
  });

  it('shades the whole height where no level is given', () => {
    const drawn = small({ kind: 'marked', top: 10, bottom: 0, days: ['Mon', 'Fri'], lines: [{ look: 'own', points: [9, 5, 4] }], shade: { from: 1, to: 2, tone: 'negative' }, ...words });
    expect(drawn.querySelector('[data-thumb="shade"]')!.getAttribute('d')).toBe('M50.0 0 H100.0 V40 H50.0 Z');
  });

  it('stands the one height amounts are read against across every bar', () => {
    const drawn = small({ kind: 'amounts', of: 2, mark: { at: 1, name: 'A normal day' }, rows: [{ name: 'Quiet', value: 0.5, text: '0.5x' }, { name: 'Busy', value: 2, text: '2.0x', tone: 'positive' }], ...words });
    expect(drawn.querySelector('[data-thumb="mark"]')!.getAttribute('x1')).toBe('50.0');
    expect(drawn.textContent).toBe('');
  });

  it('shows the shape drawn for the tile where a lesson has one, in place of its own picture', () => {
    const own: LessonPicture = { kind: 'amounts', of: 3, rows: [{ name: 'First', value: 1, text: '1' }, { name: 'Last', value: 3, text: '3' }], ...words };
    const tile = render(<LessonThumb lesson={{ id: 'revenge-trades', cards: [{ kind: 'idea', label: 'Idea', line: 'A line', lines: [], picture: own }] }} />).container;
    expect(tile.querySelectorAll('rect')).toHaveLength(0);
    // A staircase: each step along stands higher than the one before, so its place down the tile is smaller.
    const steps = tile.querySelector('polyline')!.getAttribute('points')!.split(' ').map((spot) => Number(spot.split(',')[1]));
    expect([...new Set(steps)]).toEqual([...new Set(steps)].sort((a, b) => b - a));
    expect(new Set(steps).size).toBe(3);
  });

  it('has a lesson for every tile shape, so a changed id cannot leave one behind', () => {
    const ids = TRACKS.flatMap((track) => track.lessons.map((lesson) => lesson.id));
    expect(Object.keys(LESSON_TILES).filter((id) => !ids.includes(id))).toEqual([]);
  });

  it('keeps every tile shape on its own sheet, with no words', () => {
    for (const [id, tile] of Object.entries(LESSON_TILES)) {
      const [wide, high] = tile.stretch ? [100, 40] : [120, 36];
      const spots = tile.parts.flatMap((part): number[][] => {
        if ('box' in part) return [[part.box[0], part.box[1]], [part.box[0] + part.box[2], part.box[1] + part.box[3]]];
        if ('dot' in part) return [part.dot];
        return ('line' in part ? part.line : part.area).split(' ').map((spot) => spot.split(',').map(Number));
      });
      expect(spots.every(([x, y]) => x! >= 0 && x! <= wide! && y! >= 0 && y! <= high!), id).toBe(true);
      expect(render(<LessonThumb lesson={{ id, cards: [] }} />).container.textContent, id).toBe('');
    }
  });

  it('draws amounts as shares of the whole', () => {
    const drawn = small({ kind: 'amounts', of: 100, rows: [{ name: 'Some', value: 25, text: '25' }, { name: 'All', value: 100, text: '100' }], ...words });
    expect(Array.from(drawn.querySelectorAll('rect')).map((bar) => Number(bar.getAttribute('width')))).toEqual([25, 100]);
  });
});
