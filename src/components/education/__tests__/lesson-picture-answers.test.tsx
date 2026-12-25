// @vitest-environment jsdom
/**
 * Check yourself answered with pictures: an answer is a small picture to tap, or a point to tap on one picture.
 * Each option is a real button with a spoken name, the reply to a tap says why and can draw the picture again with
 * the mistake marked, and nothing about an answer is kept.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/education',
  useSearchParams: () => new URLSearchParams(),
}));

import { LessonPictureAnswers, answerMode } from '@/components/education/LessonPictureAnswers';
import { LessonPlayer } from '@/components/education/LessonPlayer';
import { lessonKey, loadLearnProgress, markLessonDone } from '@/lib/learn-progress';
import { TRACKS, getLesson, type LessonAnswerData, type LessonPicture } from '@/lib/lessons';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(installMemoryStorage);
afterEach(cleanup);

const line = (label: string, points: number[]): LessonPicture => ({ kind: 'line', points, marks: [12, 10, 8], unit: '$', days: ['Week 1', 'Week 5'], label, caption: 'Made-up shapes' });
/** A redrawn picture with the mistake said on it, as every wrong answer carries. */
const marked = (label: string, says: string, points: number[]): LessonPicture => ({ kind: 'marked', lines: [{ look: 'own', end: true, points }], top: 12, bottom: 8, labels: [{ says, look: 'plain', at: 1, value: 11 }], days: ['Week 1', 'Week 5'], label, caption: 'Made-up shapes' });
const QUESTION = 'Which line has turned up?';
const PICTURES: LessonAnswerData[] = [
  { value: 'up', label: 'Fell, then turned up', why: 'It has turned.', picture: line('Falls then turns up', [12, 10, 9, 10]) },
  {
    value: 'down',
    label: 'Rose, then turned down',
    why: 'It is heading down.',
    picture: line('Rises then turns down', [8, 10, 11, 10]),
    shows: marked('Your pick drawn again, with the turn down marked', 'Heading down', [8, 10, 11, 10]),
  },
  { value: 'flat', label: 'Flat all along', says: 'No move', why: 'It has not turned.', picture: line('Stays flat', [10, 10, 10, 10]), shows: marked('Your pick drawn again, flat all the way', 'No turn', [10, 10, 10, 10]) },
];
const ON = line('A rising line', [8, 9, 10, 11]);
const POINTS: LessonAnswerData[] = [
  { value: 'first', label: 'The first week', why: 'The fastest.', spot: [11, 68], shows: marked('The line again, with the first week marked as the fastest', 'The fastest week', [8, 9, 10, 11]) },
  { value: 'last', label: 'The last week', why: 'The slowest.', spot: [74, 12] },
  { value: 'never', label: 'It never slows', why: 'It does slow.', shows: marked('The line again, with the slower last week marked', 'Slower here', [8, 9, 10, 11]) },
];

/** The piece as the lesson holds it: the pick lives in the page, and nowhere else. */
function Held({ answers, right, on }: { answers: LessonAnswerData[]; right: string; on?: LessonPicture }) {
  const [picked, setPicked] = useState<string | null>(null);
  return <LessonPictureAnswers label={QUESTION} answers={answers} right={right} on={on} picked={picked} onPick={setPicked} />;
}
const group = () => screen.getByRole('group', { name: QUESTION });
const options = () => within(group()).getAllByRole('button');
const reply = () => document.querySelector<HTMLElement>('[data-answer-reply]');
const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('answers that are pictures', () => {
  it('makes each answer one real button, named by its words and not by its chart', () => {
    render(<Held answers={PICTURES} right="up" />);
    expect(options().map((button) => button.getAttribute('aria-label'))).toEqual(['Fell, then turned up', 'Rose, then turned down', 'Flat all along']);
    for (const button of options()) {
      expect(button.tagName).toBe('BUTTON');
      expect(button.getAttribute('aria-pressed')).toBe('false');
      expect((button as HTMLButtonElement).disabled).toBe(false);
    }
    // Three small shapes are drawn, and silent: a screen reader hears three names, not three charts.
    expect(group().querySelectorAll('[data-tile-shape]')).toHaveLength(3);
    expect(within(group()).queryAllByRole('img')).toHaveLength(0);
    expect(reply()).toBeNull();
  });

  it('prints a letter under each picture, or the few words it is given, and never the answer itself', () => {
    render(<Held answers={PICTURES} right="up" />);
    const printed = [...group().querySelectorAll('[data-answer-tile]')].map((tile) => tile.textContent);
    expect(printed).toEqual(['A', 'B', 'No move']);
    expect(group().textContent).not.toContain('Fell, then turned up');
  });

  it('marks a wrong tap with a cross, says why, draws the picture again, and does not give the right one away', () => {
    render(<Held answers={PICTURES} right="up" />);
    tap('Rose, then turned down');
    const picked = screen.getByRole('button', { name: 'Rose, then turned down, not this one' });
    expect(picked.getAttribute('aria-pressed')).toBe('true');
    expect(picked.closest('[data-answer-tile]')!.querySelector('[data-answer-mark="wrong"]')).toBeTruthy();
    const said = within(reply()!);
    expect(said.getByText('Not this one')).toBeTruthy();
    expect(said.getByText('It is heading down.')).toBeTruthy();
    expect(said.getByLabelText('Your pick drawn again, with the turn down marked')).toBeTruthy();
    // The reply sits where a screen reader is told of it.
    expect(reply()!.closest('[role="status"]')).toBeTruthy();
    // The right answer is still unmarked, in its look and in its name, so the reader can try again.
    expect(screen.getByRole('button', { name: 'Fell, then turned up' })).toBeTruthy();
    expect(group().querySelectorAll('[data-answer-mark]')).toHaveLength(1);
    expect(group().querySelectorAll('[data-answer-tile="right"]')).toHaveLength(0);
  });

  it('marks the right tap with a tick and says "Right", and lets the reader tap another', () => {
    render(<Held answers={PICTURES} right="up" />);
    tap('Fell, then turned up');
    expect(screen.getByRole('button', { name: 'Fell, then turned up, right' }).closest('[data-answer-tile]')!.querySelector('[data-answer-mark="right"]')).toBeTruthy();
    expect(within(reply()!).getByText('Right')).toBeTruthy();
    expect(within(reply()!).getByText('It has turned.')).toBeTruthy();
    expect(within(reply()!).queryByText('Not this one')).toBeNull();
    tap('Flat all along');
    expect(within(reply()!).getByText('It has not turned.')).toBeTruthy();
    expect(options().filter((button) => button.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
    expect(group().querySelectorAll('[data-answer-mark]')).toHaveLength(1);
  });

  it('says once, under the set, that the shapes are made up', () => {
    render(<Held answers={PICTURES} right="up" />);
    expect(screen.getAllByText('Made-up shapes')).toHaveLength(1);
  });
});

describe('answers that are points on one picture', () => {
  it('puts a real button at each point, named by its answer, and an answer with no point in a row under the picture', () => {
    render(<Held answers={POINTS} right="last" on={ON} />);
    const [first, last, never] = options() as [HTMLElement, HTMLElement, HTMLElement];
    expect(first.getAttribute('aria-label')).toBe('The first week');
    expect(first.style.left).toBe('11%');
    expect(first.style.top).toBe('68%');
    expect(last.style.left).toBe('74%');
    expect(first.getAttribute('data-answer-spot')).toBe('open');
    // A ring with a dot, not a number: nothing printed on the point.
    expect(first.textContent).toBe('');
    expect(never.getAttribute('aria-label')).toBe('It never slows');
    expect(never.getAttribute('data-answer-row')).toBe('open');
    expect(never.textContent).toBe('It never slows');
    expect(never.style.left).toBe('');
    for (const button of options()) expect(button.tagName).toBe('BUTTON');
    // One picture, silent: the points carry the names.
    expect(screen.queryByRole('img', { name: 'A rising line' })).toBeNull();
    expect(screen.queryByLabelText('A rising line')).toBeTruthy();
  });

  it('measures the points on the plot itself, not on the days and key under it', () => {
    const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
    const measured = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      // The sheet is 300 by 240 at 20, 100; the plot inside it is 250 by 200, starting 10 in and 5 down.
      return this.tagName.toLowerCase() === 'svg' ? box(30, 105, 250, 200) : box(20, 100, 300, 240);
    });
    render(<Held answers={POINTS} right="last" on={ON} />);
    const [first] = options() as [HTMLElement];
    expect(first.style.left).toBe(`${10 + 0.11 * 250}px`);
    expect(first.style.top).toBe(`${5 + 0.68 * 200}px`);
    measured.mockRestore();
  });

  it('marks a wrong point with a cross and the mistake on the question picture itself, not on a second one', () => {
    render(<Held answers={POINTS} right="last" on={ON} />);
    tap('The first week');
    expect(screen.getByRole('button', { name: 'The first week, not this one' }).getAttribute('data-answer-spot')).toBe('wrong');
    expect(within(reply()!).getByText('Not this one')).toBeTruthy();
    expect(within(reply()!).getByText('The fastest.')).toBeTruthy();
    // The redrawn picture stands where the question's stood; the reply holds only the tag and the sentence.
    expect(within(group()).getByLabelText('The line again, with the first week marked as the fastest')).toBeTruthy();
    expect(within(group()).queryByLabelText('A rising line')).toBeNull();
    expect(reply()!.querySelector('svg')).toBeNull();
    // The right point is still an open ring.
    expect(screen.getByRole('button', { name: 'The last week' }).getAttribute('data-answer-spot')).toBe('open');
  });

  it('marks the right point with a tick, and a wrong row with a cross', () => {
    render(<Held answers={POINTS} right="last" on={ON} />);
    tap('The last week');
    expect(screen.getByRole('button', { name: 'The last week, right' }).getAttribute('data-answer-spot')).toBe('right');
    expect(within(reply()!).getByText('Right')).toBeTruthy();
    expect(within(group()).getByLabelText('A rising line')).toBeTruthy();
    tap('It never slows');
    const row = screen.getByRole('button', { name: 'It never slows, not this one' });
    expect(row.getAttribute('data-answer-row')).toBe('wrong');
    expect(row.querySelector('[data-answer-mark="wrong"]')).toBeTruthy();
    expect(within(reply()!).getByText('It does slow.')).toBeTruthy();
  });
});

describe('which way a question is answered', () => {
  it('is pictures when every answer has one, and points when the question has a picture and an answer has a spot', () => {
    expect(answerMode({ answers: PICTURES })).toBe('pictures');
    expect(answerMode({ answers: POINTS, on: ON })).toBe('points');
  });

  it('turns a half-made set back into written answers', () => {
    expect(answerMode({ answers: [PICTURES[0]!, { value: 'x', label: 'Words only', why: 'No picture.' }] })).toBe('words');
    expect(answerMode({ answers: POINTS })).toBe('words');
    expect(answerMode({ answers: [{ value: 'x', label: 'No point', why: 'Nowhere.' }], on: ON })).toBe('words');
    expect(answerMode({ answers: [...POINTS, PICTURES[0]!], on: ON })).toBe('words');
  });

  const questions = TRACKS.flatMap((track) =>
    track.lessons.flatMap((lesson) => lesson.cards.flatMap((card) => (card.kind === 'question' ? [{ where: `${track.id} ${lesson.id}`, card }] : []))),
  );
  it('is in use: at least one lesson is answered with pictures and one with points', () => {
    const lived = TRACKS.flatMap((track) => track.lessons.flatMap((lesson) => lesson.cards.flatMap((card) => (card.kind === 'question' ? [answerMode(card)] : []))));
    expect(lived).toContain('pictures');
    expect(lived).toContain('points');
  });

  // The same rules are also held against the made-up questions of this file.
  questions.push({ where: 'made-up pictures', card: { kind: 'question', line: QUESTION, answers: PICTURES, right: 'up' } }, { where: 'made-up points', card: { kind: 'question', line: QUESTION, answers: POINTS, right: 'last', on: ON } });

  // A half-made set would quietly show written answers, so the lessons themselves are held to a whole one.
  it.each(questions)('$where is a whole set: all pictures, or a picture with at least one spot, or neither', ({ card }) => {
    const withPicture = card.answers.filter((answer) => answer.picture).length;
    const withSpot = card.answers.filter((answer) => answer.spot).length;
    expect([0, card.answers.length], 'some answers have a picture and some do not').toContain(withPicture);
    expect(withPicture && withSpot, 'pictures and spots in one question').toBe(0);
    expect(Boolean(card.on), 'spots need the question to have a picture, and that picture needs a spot').toBe(withSpot > 0);
    if (withPicture) expect(card.answers.length, 'three tiles side by side').toBeLessThanOrEqual(3);
    if (withPicture || withSpot) expect(answerMode(card)).not.toBe('words');
    for (const answer of card.answers) {
      for (const hundredth of answer.spot ?? []) {
        expect(hundredth).toBeGreaterThanOrEqual(0);
        expect(hundredth).toBeLessThanOrEqual(100);
      }
      if (answer.says) expect(answer.says.split(' ').length, answer.says).toBeLessThanOrEqual(6);
      for (const picture of [answer.picture, answer.shows]) if (picture) expect(picture.caption).toMatch(/made.up/i);
    }
    if (card.on) expect(card.on.caption).toMatch(/made.up/i);
  });

  // The reply to a wrong tap is the picture drawn again with the mistake said on it, so every wrong answer needs one.
  it.each(questions.filter(({ card }) => answerMode(card) !== 'words'))('$where gives every wrong answer its picture, with the mistake labelled on it', ({ card }) => {
    for (const answer of card.answers) {
      if (answer.value === card.right) continue;
      const shows = answer.shows;
      expect(shows, `${answer.label} has no redrawn picture`).toBeTruthy();
      const labelled = shows!.kind === 'marked' ? (shows!.labels ?? []).length > 0 : shows!.kind === 'sketch' ? shows!.parts.some((part) => 'says' in part) : false;
      expect(labelled, `${answer.label}: its redrawn picture says nothing about the mistake`).toBe(true);
    }
  });
});

describe('in a lesson', () => {
  const track = TRACKS[0]!;
  // A made-up lesson: a real one's first card, then one question answered with pictures or with points.
  const N = 2;
  const real = getLesson(track.id, N)!;
  const play = (way: 'pictures' | 'points') => {
    const lesson = { ...real, cards: [real.cards[0]!, way === 'pictures' ? { kind: 'question' as const, line: QUESTION, answers: PICTURES, right: 'up' } : { kind: 'question' as const, line: QUESTION, answers: POINTS, right: 'last', on: ON }] };
    render(<LessonPlayer trackId={track.id} trackTitle={track.title} trackLength={track.lessons.length} n={N} lesson={lesson} next={null} />);
    for (let card = 1; card < lesson.cards.length; card++) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    return lesson;
  };

  const kept = () => JSON.stringify(Object.fromEntries(Array.from({ length: window.localStorage.length }, (_, i) => window.localStorage.key(i)!).map((key) => [key, window.localStorage.getItem(key)])));
  const ticked = () => Boolean(loadLearnProgress().done[lessonKey(track.id, N)]);

  it('asks the question with pictures and keeps nothing about a wrong answer', () => {
    const lesson = play('pictures');
    const question = lesson.cards.at(-1)!;
    expect(screen.getByText('Check yourself')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: question.line })).getAllByRole('button')).toHaveLength(3);
    const before = kept();
    fireEvent.click(screen.getByRole('button', { name: 'Rose, then turned down' }));
    expect(within(reply()!).getByText('Not this one')).toBeTruthy();
    expect(kept()).toBe(before);
    expect(screen.queryByText('Lesson done')).toBeNull();
  });

  it('lets the reader go on without the right tap, but does not tick the lesson, and shows the way back', () => {
    play('pictures');
    fireEvent.click(screen.getByRole('button', { name: 'Flat all along' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getAllByText('Not ticked yet').length).toBeGreaterThan(0);
    expect(screen.queryByText('Lesson done')).toBeNull();
    expect(ticked()).toBe(false);
    // Nothing traps the reader: the ways out are there.
    expect(screen.getByRole('link', { name: `Back to ${track.title}` })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Check yourself' }));
    expect(screen.getByText('Check yourself')).toBeTruthy();
  });

  it('ticks the lesson on the right tap, there and then, after a wrong one', () => {
    const lesson = play('pictures');
    fireEvent.click(screen.getByRole('button', { name: 'Rose, then turned down' }));
    expect(ticked()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Fell, then turned up' }));
    expect(screen.getByText('Lesson done')).toBeTruthy();
    expect(screen.getByText(lesson.learned)).toBeTruthy();
    expect(ticked()).toBe(true);
    // The win takes the place of Next: the reply is still on the page above it.
    expect(within(reply()!).getByText('Right')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    expect(screen.getByRole('link', { name: `Back to ${track.title}` })).toBeTruthy();
  });

  it('stays won when the reader taps a wrong answer afterwards to read its why', () => {
    play('pictures');
    fireEvent.click(screen.getByRole('button', { name: 'Fell, then turned up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Flat all along' }));
    expect(within(reply()!).getByText('Not this one')).toBeTruthy();
    expect(screen.getByText('Lesson done')).toBeTruthy();
    expect(screen.queryByText('Not ticked yet')).toBeNull();
    expect(ticked()).toBe(true);
  });

  it('never says "Not ticked yet" about a lesson this device already holds as done', () => {
    markLessonDone(track.id, N);
    play('pictures');
    // Read again, and passed over without an answer.
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Lesson done')).toBeTruthy();
    expect(screen.queryByText('Not ticked yet')).toBeNull();
    expect(ticked()).toBe(true);
  });

  it('ticks a lesson answered with points on the right ring, and not on a wrong one', () => {
    play('points');
    fireEvent.click(screen.getByRole('button', { name: 'The first week' }));
    expect(ticked()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'The last week' }));
    expect(screen.getByText('Lesson done')).toBeTruthy();
    expect(ticked()).toBe(true);
  });
});
