// @vitest-environment jsdom
/**
 * Lessons 27 to 33, Orders and instruments (learn-lessons-new-instruments-v3.html): each leads with its picture, the
 * figures in its question follow from its own sums, and a Try it row for something Lyra does not hold opens nothing.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/education',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

import { LessonPlayer } from '@/components/education/LessonPlayer';
import { breakEvens } from '@/components/ScreenKitShaded';
import { TRACKS, getLesson, getTrack, lessonLink, lessonNumber, shownNumber } from '@/lib/lessons';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(installMemoryStorage);
afterEach(cleanup);

const TRACK = 'orders-and-instruments';
const track = getTrack(TRACK)!;
const play = (n: number) => render(<LessonPlayer trackId={TRACK} trackTitle={track.title} trackLength={track.lessons.length} n={n} lesson={getLesson(TRACK, n)!} next={null} />);
const tryRow = () => screen.getByText('Try it').closest('li')!;

describe('Orders and instruments', () => {
  it('comes after What you can own, ten lessons counted 1 to 10 inside the track, each opened by its own id', () => {
    expect(TRACKS.indexOf(track)).toBe(TRACKS.findIndex((one) => one.id === 'what-you-can-own') + 1);
    // The ids the lessons list finds each tile's shape by.
    expect(track.lessons.map((lesson) => lesson.id)).toEqual(['order-types', 'stops-and-stop-limits', 'short-selling', 'options-a-call', 'options-a-put', 'options-selling-a-call', 'margin-loans', 'leveraged-and-inverse-funds', 'futures', 'cfds']);
    expect(lessonNumber(TRACK, 'options-a-put')).toBe(5);
    expect(track.lessons.map((lesson, index) => [shownNumber(track, index + 1), lesson.title])).toEqual([
      [1, 'Order types'],
      [2, 'Stops and stop-limits'],
      [3, 'Short selling'],
      [4, 'Options: a call'],
      [5, 'Options: a put'],
      [6, 'Options: selling a call'],
      [7, 'Margin loans'],
      [8, 'Leveraged and inverse funds'],
      [9, 'Futures'],
      [10, 'CFDs'],
    ]);
    expect(lessonLink(TRACK, 'margin-loans')).toBe('/education/lesson/orders-and-instruments/margin-loans');
  });

  it.each([1, 3, 4, 5, 7, 8])('lesson %i says Lyra has nowhere to try it, and its row opens nothing', (n) => {
    play(n);
    const row = tryRow();
    expect(row.textContent).toMatch(/^Try itLyra/);
    expect(row.querySelector('a, button')).toBeNull();
    expect(screen.queryByRole('link', { name: /Try it/ })).toBeNull();
  });

  it.each([
    [3, 50, 'Sold short at $50', ['Most you can gain: $50', 'No limit to the loss', 'Share price later']],
    [4, 53, 'Break even, $53', ['Gains above $53', 'Most you can lose: the $3 paid', 'Strike $50', 'Share price at the end']],
    [5, 47, 'Break even, $47', ['Gains below $47', 'Most you can lose: the $3 paid', 'Strike $50', 'Share price at the end']],
  ])('lesson %i draws its payoff with the kit chart, breaking even at $%i as its words say', (n, even, evenWords, words) => {
    const { container } = play(n);
    const card = getLesson(TRACK, n)!.cards[0]!;
    if (card.kind !== 'picture' || card.picture.kind !== 'payoff') throw new Error('a payoff picture');
    // The break-even comes from the line's own corners, so the words on the picture cannot disagree with it.
    expect(breakEvens(card.picture.points)).toEqual([even]);
    const chart = container.querySelector('[data-payoff-chart]')!;
    expect(chart.querySelector('[data-shade="gain"]')).toBeTruthy();
    expect(chart.querySelector('[data-shade="loss"]')).toBeTruthy();
    // The chart may break its break-even words over two lines, so the spaces are left out of the comparison.
    const printed = chart.textContent!.replace(/\s/g, '');
    for (const says of [evenWords, ...words]) expect(printed, says).toContain(says.replace(/\s/g, ''));
    expect(container.querySelector('[data-sketch]')).toBeNull();
  });

  it('the stops lesson opens the calculator that has a stop price', () => {
    play(2);
    const row = screen.getByRole('link', { name: /Try it/ });
    expect(row.getAttribute('href')).toBe('/calculators');
    expect(row.textContent).toContain('with its stop price');
    // The calculator works the sum as if the stop sold at its price, which is what the lesson warns about: the lesson says so.
    expect(screen.getByText("Lyra's calculator assumes the stop sells at its price.")).toBeTruthy();
  });

  it('shows its place in its own track, not a number that runs through every lesson', () => {
    play(3);
    expect(screen.getByText('Lesson 3 · Orders and instruments')).toBeTruthy();
  });

  it.each(track.lessons.map((lesson, index) => ({ n: index + 1, title: lesson.title, lesson })))('$title leads with its picture and names its risk in the words', ({ n, lesson }) => {
    const { container } = play(n);
    const card = lesson.cards[0]!;
    if (card.kind !== 'picture') throw new Error('a picture-first lesson');
    expect(screen.getByRole('img', { name: card.picture.label })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: card.line })).toBeTruthy();
    expect(container.textContent).toContain(card.picture.caption);
    for (const line of card.lines) expect(screen.getByText(line)).toBeTruthy();
  });

  it('answers each question from the lesson\'s own figures', () => {
    // A call with a $50 strike that cost $3, with the share at $52, is worth $2: a loss of $1.
    expect(Math.max(52 - 50, 0) - 3).toBe(-1);
    // A put with a $50 strike is worth nothing with the share at $55.
    expect(Math.max(50 - 55, 0)).toBe(0);
    // $10,000 of your own and $10,000 borrowed, down 30%, with the loan still owed in full.
    expect(20_000 * 0.7 - 10_000).toBe(4_000);
    // Up 10% and back to 100, three times: twice each day's move, and the opposite of each day's move.
    const days = [1.1, 100 / 110, 1.1, 100 / 110, 1.1, 100 / 110];
    const end = (times: number) => days.reduce((value, day) => value * (1 + times * (day - 1)), 100);
    expect(Math.round(end(1))).toBe(100);
    expect(Math.round(end(2))).toBe(95);
    expect(Math.round(end(-1))).toBe(95);
    const right = (id: string) => {
      const lesson = track.lessons.find((one) => one.id === id)!;
      const question = lesson.cards.at(-1)!;
      if (question.kind !== 'question') throw new Error('a question');
      return question.answers.find((answer) => answer.value === question.right)!.label;
    };
    expect(right('options-a-call')).toBe('Lost $1 a share');
    expect(right('options-a-put')).toBe('Nothing');
    expect(right('margin-loans')).toBe('$4,000');
    expect(right('leveraged-and-inverse-funds')).toBe('Lower than it began');
    expect(right('short-selling')).toBe('There is no limit');
    expect(right('stops-and-stop-limits')).toBe('Near $40');
    expect(right('order-types')).toBe('Nothing is bought');
  });

  it('shows why an answer is right, then the win', () => {
    play(7);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByText('$4,000'));
    expect(screen.getByText('$20,000 becomes $14,000, and the $10,000 loan is still owed.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('You can work out what a fall does to your own money when part is borrowed.')).toBeTruthy();
  });
});
