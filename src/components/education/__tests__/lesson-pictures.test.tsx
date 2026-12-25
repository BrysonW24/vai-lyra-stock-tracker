// @vitest-environment jsdom
/**
 * The picture-first lessons (learn-lesson-visuals-1-9-c-v3.html): the picture leads, one headline says what it shows, a
 * Try it row opens a screen that exists, then the question. And the lesson's own loading and failed screens.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const where = vi.hoisted(() => ({ params: {} as { track?: string; n?: string } }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/education',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => where.params,
}));

import LessonError from '@/app/education/lesson/[track]/[n]/error';
import LessonLoading from '@/app/education/lesson/[track]/[n]/loading';
import { TrackLessons } from '@/components/education/LearnProgressViews';
import { LessonPlayer } from '@/components/education/LessonPlayer';
import { LessonSketch } from '@/components/education/LessonSketch';
import { TRY_SCREENS, getLesson, getTrack, lessonPicture } from '@/lib/lessons';
import { loadLearnProgress } from '@/lib/learn-progress';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { getTheme } from '@/lib/world-radar';

beforeEach(installMemoryStorage);
afterEach(cleanup);

const play = (trackId: string, n: number) => {
  const track = getTrack(trackId)!;
  return render(<LessonPlayer trackId={trackId} trackTitle={track.title} trackLength={track.lessons.length} n={n} lesson={getLesson(trackId, n)!} next={null} />);
};
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('a picture-first lesson', () => {
  it('leads with its picture, then the headline, the reading and a screen to try', () => {
    play('managing-emotions', 1);
    const picture = screen.getByRole('img', { name: /falls from \$100 to \$60 by week 7/ });
    const headline = screen.getByRole('heading', { level: 2, name: 'Fear is loudest near the low.' });
    const reading = screen.getByText('Not every fall recovers, which is why an exit is chosen early.');
    const row = screen.getByRole('link', { name: /Try it/ });
    expect(before(picture, headline) && before(headline, reading) && before(reading, row)).toBe(true);
    expect(row.textContent).toContain('Practice: study a past setup');
    expect(row.getAttribute('href')).toBe('/education/practice');
    expect(screen.getByText('Lesson 1 · Managing emotions')).toBeTruthy();
    expect(screen.getByText('A made-up share over 12 weeks')).toBeTruthy();
  });

  it('names the parts on the picture, and says them once to a screen reader', () => {
    const { container } = play('managing-emotions', 1);
    const labels = [...container.querySelectorAll('[data-marked-label]')];
    expect(labels.map((label) => label.textContent)).toEqual(['Sold here, $60', 'Five weeks on, $78']);
    for (const label of labels) expect(label.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('[data-shade="positive"]')).toBeTruthy();
    expect(container.querySelector('[data-shape="sell"]')).toBeTruthy();
  });

  it('steps up after each loss, with one key that says what the marks are', () => {
    const { container } = play('managing-emotions', 3);
    // Flat, then straight up: the size holds until the next trade.
    expect(container.querySelector('[data-line="own"]')!.getAttribute('d')).toMatch(/^M0 80\.77 H33\.33 V61\.54 H66\.67 V23\.08 H100\.00 V23\.08$/);
    expect(container.querySelectorAll('[data-marked-chart] [data-shape="results"]')).toHaveLength(2);
    expect(screen.getAllByText('A loss')).toHaveLength(1);
  });

  it('shades the fees as the gap between the two lines', () => {
    const { container } = play('managing-emotions', 4);
    const gap = container.querySelector('[data-shade="negative"]')!.getAttribute('d')!;
    expect(gap.startsWith('M0.00 40.00')).toBe(true);
    expect(gap).toContain('L100.00 15.00 L100.00 65.00');
    expect(screen.getByText('A made-up year, $10,000 put in')).toBeTruthy();
  });

  it('asks its question next, then keeps the lesson as done', () => {
    play('managing-emotions', 1);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Read the exit you wrote before you went in' }));
    expect(screen.getByText('It was chosen while you were calm.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('You can tell fear from a plan.')).toBeTruthy();
    expect(loadLearnProgress().done.fear).toBeTruthy();
  });

  it('draws amounts as bars with one shared key for the mark', () => {
    play('reading-patterns', 4);
    const rows = within(screen.getByRole('list', { name: /How busy three made-up days were/ })).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([expect.stringContaining('0.6x'), expect.stringContaining('1.0x'), expect.stringContaining('2.0x')]);
    expect(screen.getAllByText('A normal day, 1.0x')).toHaveLength(1);
  });

  it('lists the three signs of the setup under its picture', () => {
    play('reading-patterns', 3);
    const signs = within(screen.getByRole('list', { name: 'The signs' })).getAllByRole('listitem');
    expect(signs.map((sign) => sign.textContent)).toEqual(['RSI 42, and risingBetween 35 and 50', 'MACD bars shrinkingStill below zero', 'Price close to its low']);
  });

  it('counts on from the track before: Reading patterns starts at lesson 6', async () => {
    play('reading-patterns', 1);
    expect(screen.getByText('Lesson 6 · Reading patterns')).toBeTruthy();
    cleanup();
    render(<TrackLessons track={getTrack('reading-patterns')!} />);
    // The number is what is shown; the address still counts from 1.
    expect((await screen.findByRole('link', { name: 'Start lesson 6' })).getAttribute('href')).toBe('/education/lesson/reading-patterns/1');
    expect(screen.getByRole('link', { name: /Volume/ }).textContent).toContain('9');
  });

  it('draws a sketch from its entry, with a key where no word says what a colour is', () => {
    const { container } = play('reading-patterns', 6);
    expect(screen.getByRole('img', { name: /MACD line crosses its signal line in week 7/ })).toBeTruthy();
    expect([...container.querySelectorAll('[data-sketch] text')].map((text) => text.textContent)).toEqual(expect.arrayContaining(['Turn, week 5', '2 weeks late', 'Cross, week 7']));
    const keys = within(screen.getByRole('list', { name: 'Lines in the picture' })).getAllByRole('listitem');
    expect(keys.map((key) => key.textContent)).toEqual(['MACD line', 'Signal line']);
    // Each dot is its own line's colour: the MACD line is the solid one, the signal line the dashed one.
    const colour = (element: Element) => /series-\d/.exec(element.getAttribute('class') ?? '')?.[0];
    const drawn = [...container.querySelectorAll('[data-sketch] polyline')].filter((line) => colour(line));
    const macd = drawn.find((line) => !line.getAttribute('stroke-dasharray'))!;
    const signal = drawn.find((line) => line.getAttribute('stroke-dasharray'))!;
    expect(drawn).toHaveLength(2);
    expect(colour(macd)).not.toBe(colour(signal));
    expect(keys.map((key) => colour(key.querySelector('[aria-hidden]')!))).toEqual([colour(macd), colour(signal)]);
  });

  it('draws a basket as equal cells: half of one lost, or a fifth of every one', () => {
    const { container } = play('what-you-can-own', 1);
    const [one, , company, basket] = [...container.querySelectorAll('[data-sketch] rect:not([data-lost])')].map((rect) => Number(rect.getAttribute('height')));
    expect(one).toBeCloseTo(37.7, 1);
    const lost = [...container.querySelectorAll('[data-lost]')].map((rect) => Number(rect.getAttribute('height')));
    expect(lost).toHaveLength(1 + 50);
    expect(lost[0]! / company!).toBeCloseTo(0.5, 5);
    expect(lost[50]! / basket!).toBeCloseTo(0.2, 5);
    expect(screen.getByText('Equal money in each square. Red is lost.')).toBeTruthy();
  });

  it('draws the same sketch small with no words, silent beside a title', () => {
    const picture = lessonPicture(getLesson('putting-it-together', 1)!)!;
    if (picture.kind !== 'sketch') throw new Error('lesson 17 is a sketch');
    const { container } = render(<LessonSketch silent size={picture.size} parts={picture.parts} label={picture.label} />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelectorAll('text')).toHaveLength(0);
    // Everything but its words: the band for size, the entry, exit, price and base lines, and the dot where the price is.
    expect(['rect', 'polyline', 'circle'].map((shape) => container.querySelectorAll(shape).length)).toEqual([1, 4, 1]);
  });

  it.each(Object.entries(TRY_SCREENS))('Try it opens a screen that exists: %s', (_, { href }) => {
    // One file serves every theme, so the theme itself must exist too: an unknown one opens "not found".
    const theme = href.match(/^\/themes\/([^/]+)$/)?.[1];
    if (theme) expect(getTheme(theme)?.slug, href).toBe(theme);
    const path = href.replace(/^\/tickers\/[^/]+/, '/tickers/[symbol]').replace(/^\/themes\/[^/]+/, '/themes/[slug]');
    expect(existsSync(join(process.cwd(), 'src/app', path, 'page.tsx')), href).toBe(true);
  });
});

describe('a lesson that is not there yet', () => {
  it('names the lesson while it loads', () => {
    where.params = { track: 'reading-patterns', n: 'volume' };
    render(<LessonLoading />);
    expect(screen.getByRole('heading', { level: 1, name: 'Volume' })).toBeTruthy();
    expect(screen.getByText('Lesson 9 · Reading patterns')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Loading the lesson');
  });

  it('says it did not load and tries again', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    where.params = { track: 'managing-emotions', n: '2' };
    const reset = vi.fn();
    render(<LessonError error={new Error('no data')} reset={reset} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Greed' })).toBeTruthy();
    expect(screen.getByText('This lesson did not load.')).toBeTruthy();
    expect(screen.getByText('Your place is kept.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reset).toHaveBeenCalledOnce();
    quiet.mockRestore();
  });

  it('still has a head and a way back when the address names no lesson', () => {
    where.params = { track: 'nope', n: '1' };
    render(<LessonLoading />);
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/education');
  });
});
