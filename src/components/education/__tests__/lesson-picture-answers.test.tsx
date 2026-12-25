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
import { TRACKS, getLesson, lessonNumber, type LessonAnswerData, type LessonPicture } from '@/lib/lessons';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(installMemoryStorage);
afterEach(cleanup);

const line = (label: string, points: number[]): LessonPicture => ({ kind: 'line', points, marks: [12, 10, 8], unit: '$', days: ['Week 1', 'Week 5'], label, caption: 'Made-up shapes' });
const QUESTION = 'Which line has turned up?';
const PICTURES: LessonAnswerData[] = [
  { value: 'up', label: 'Fell, then turned up', why: 'It has turned.', picture: line('Falls then turns up', [12, 10, 9, 10]) },
  {
    value: 'down',
    label: 'Rose, then turned down',
    why: 'It is heading down.',
    picture: line('Rises then turns down', [8, 10, 11, 10]),
    shows: line('Your pick drawn again, with the turn down marked', [8, 10, 11, 10]),
  },
  { value: 'flat', label: 'Flat all along', why: 'It has not turned.', picture: line('Stays flat', [10, 10, 10, 10]) },
];
const ON = line('A rising line', [8, 9, 10, 11]);
const POINTS: LessonAnswerData[] = [
  { value: 'first', label: 'The first week', why: 'The fastest.', spot: [11, 68] },
  { value: 'last', label: 'The last week', why: 'The slowest.', spot: [74, 12] },
];

/** The piece as the lesson holds it: the pick lives in the page, and nowhere else. */
function Held({ answers, right, on }: { answers: LessonAnswerData[]; right: string; on?: LessonPicture }) {
  const [picked, setPicked] = useState<string | null>(null);
  return <LessonPictureAnswers label={QUESTION} answers={answers} right={right} on={on} picked={picked} onPick={setPicked} />;
}
const options = () => within(screen.getByRole('group', { name: QUESTION })).getAllByRole('button');
const reply = () => document.querySelector<HTMLElement>('[data-answer-reply]');

describe('answers that are pictures', () => {
  it('makes each answer one real button, named by its words and not by its chart', () => {
    render(<Held answers={PICTURES} right="up" />);
    expect(options().map((button) => button.getAttribute('aria-label'))).toEqual(['Fell, then turned up', 'Rose, then turned down', 'Flat all along']);
    for (const button of options()) {
      expect(button.tagName).toBe('BUTTON');
      expect(button.getAttribute('aria-pressed')).toBe('false');
      expect((button as HTMLButtonElement).disabled).toBe(false);
    }
    // The three charts are drawn, and silent: a screen reader hears three names, not three charts.
    expect(screen.queryByLabelText('Falls then turns up')).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Falls then turns up' })).toBeNull();
    expect(reply()).toBeNull();
  });

  it('answers a wrong tap with why, and the picture drawn again with the mistake marked', () => {
    render(<Held answers={PICTURES} right="up" />);
    fireEvent.click(screen.getByRole('button', { name: 'Rose, then turned down' }));
    expect(screen.getByRole('button', { name: 'Rose, then turned down' }).getAttribute('aria-pressed')).toBe('true');
    const said = within(reply()!);
    expect(said.getByText('Not quite')).toBeTruthy();
    expect(said.getByText('It is heading down.')).toBeTruthy();
    expect(said.getByLabelText('Your pick drawn again, with the turn down marked')).toBeTruthy();
    // The reply sits where a screen reader is told of it.
    expect(reply()!.closest('[role="status"]')).toBeTruthy();
    // The right one is now marked, in its name too.
    expect(screen.getByRole('button', { name: 'Fell, then turned up, the right answer' })).toBeTruthy();
  });

  it('answers the right tap with why and no "Not quite", and lets the reader tap another', () => {
    render(<Held answers={PICTURES} right="up" />);
    fireEvent.click(screen.getByRole('button', { name: 'Fell, then turned up' }));
    expect(within(reply()!).getByText('It has turned.')).toBeTruthy();
    expect(within(reply()!).queryByText('Not quite')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Flat all along' }));
    expect(within(reply()!).getByText('It has not turned.')).toBeTruthy();
    expect(options().filter((button) => button.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
  });

  it('says once, under the set, that the shapes are made up', () => {
    render(<Held answers={PICTURES} right="up" />);
    expect(screen.getAllByText('Made-up shapes')).toHaveLength(1);
  });
});

describe('answers that are points on one picture', () => {
  it('puts a real button at each point, named by its answer', () => {
    render(<Held answers={POINTS} right="last" on={ON} />);
    const [first, last] = options() as [HTMLElement, HTMLElement];
    expect(first.getAttribute('aria-label')).toBe('The first week');
    expect(first.style.left).toBe('11%');
    expect(first.style.top).toBe('68%');
    expect(last.style.left).toBe('74%');
    expect(last.tagName).toBe('BUTTON');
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

  it('says why on a tap and marks the right point', () => {
    render(<Held answers={POINTS} right="last" on={ON} />);
    fireEvent.click(screen.getByRole('button', { name: 'The first week' }));
    expect(within(reply()!).getByText('Not quite')).toBeTruthy();
    expect(within(reply()!).getByText('The fastest.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'The last week, the right answer' })).toBeTruthy();
  });
});

describe('which way a question is answered', () => {
  it('needs the whole set: one answer short and it is the written answers', () => {
    expect(answerMode({ answers: PICTURES })).toBe('pictures');
    expect(answerMode({ answers: POINTS, on: ON })).toBe('points');
    expect(answerMode({ answers: [PICTURES[0]!, { value: 'x', label: 'Words only', why: 'No picture.' }] })).toBe('words');
    expect(answerMode({ answers: POINTS })).toBe('words');
    expect(answerMode({ answers: [POINTS[0]!, { value: 'x', label: 'No point', why: 'Nowhere.' }], on: ON })).toBe('words');
  });

  const questions = TRACKS.flatMap((track) =>
    track.lessons.flatMap((lesson) => lesson.cards.flatMap((card) => (card.kind === 'question' ? [{ where: `${track.id} ${lesson.id}`, card }] : []))),
  );

  it.each(questions)('$where takes one way for all its answers, with points on the sheet and pictures that say they are made up', ({ card }) => {
    const withPicture = card.answers.filter((answer) => answer.picture).length;
    const withPoint = card.answers.filter((answer) => answer.spot).length;
    expect([0, card.answers.length]).toContain(withPicture);
    expect([0, card.answers.length]).toContain(withPoint);
    expect(withPicture && withPoint).toBe(0);
    expect(Boolean(card.on)).toBe(withPoint > 0);
    for (const answer of card.answers) {
      for (const at of answer.spot ?? []) {
        expect(at).toBeGreaterThanOrEqual(0);
        expect(at).toBeLessThanOrEqual(100);
      }
      for (const picture of [answer.picture, answer.shows]) if (picture) expect(picture.caption).toMatch(/made.up/i);
    }
    if (card.on) expect(card.on.caption).toMatch(/made.up/i);
  });

  it('is in use: at least one lesson is answered with pictures and one with points', () => {
    expect(questions.some(({ card }) => answerMode(card) === 'pictures')).toBe(true);
    expect(questions.some(({ card }) => answerMode(card) === 'points')).toBe(true);
  });
});

describe('in a lesson', () => {
  const track = TRACKS[0]!;
  const play = (id: string) => {
    const n = lessonNumber(track.id, id)!;
    const lesson = getLesson(track.id, n)!;
    render(<LessonPlayer trackId={track.id} trackTitle={track.title} trackLength={track.lessons.length} n={n} lesson={lesson} next={null} />);
    for (let card = 1; card < lesson.cards.length; card++) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    return lesson;
  };

  it('asks the question with pictures, keeps nothing about the answer, and never blocks going on', () => {
    const lesson = play('price-and-momentum');
    const question = lesson.cards.at(-1)!;
    expect(screen.getByText('Check yourself')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: question.line })).getAllByRole('button')).toHaveLength(3);
    const kept = () => JSON.stringify(Object.fromEntries(Array.from({ length: window.localStorage.length }, (_, i) => window.localStorage.key(i)!).map((key) => [key, window.localStorage.getItem(key)])));
    const before = kept();
    fireEvent.click(screen.getByRole('button', { name: 'Rose, then turned down' }));
    expect(within(reply()!).getByText('Not quite')).toBeTruthy();
    expect(kept()).toBe(before);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Lesson done')).toBeTruthy();
  });
});
