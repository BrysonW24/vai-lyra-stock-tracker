// @vitest-environment jsdom
/**
 * Learn's lessons (learn-lesson.html): a lesson is its cards one at a time, one question that never
 * scores or blocks, then the win with the way on. The lessons are written content, so they are held to
 * the rules every lesson keeps: one sentence to a line, a question with one right answer and a why for
 * each, made-up examples only, and nothing that tells a reader to buy or sell.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
import LessonPage from '@/app/education/lesson/[track]/[n]/page';
import TrackPage from '@/app/education/tracks/[track]/page';
import EducationPage from '@/app/education/page';
import { getModule } from '@/lib/education';
import { LESSON_COUNT, TRACKS, getLesson } from '@/lib/lessons';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(installMemoryStorage);
afterEach(cleanup);

const track = TRACKS[0]!;
const play = (n: number) => {
  const lesson = getLesson(track.id, n)!;
  const following = track.lessons[n];
  return render(
    <LessonPlayer trackId={track.id} trackTitle={track.title} trackLength={track.lessons.length} n={n} lesson={lesson} next={following ? { n: n + 1, title: following.title } : null} />,
  );
};
const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));

describe('a lesson', () => {
  it('opens on its first card, labelled with its track and number, with the dots', () => {
    play(1);
    expect(screen.getByRole('heading', { level: 1, name: 'What a share is' })).toBeTruthy();
    expect(screen.getByText('Lyra itself · lesson 1')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Card 1 of 4' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/education/tracks/lyra-itself');
  });

  it('moves on with Next and back with the head arrow', () => {
    play(1);
    next();
    expect(screen.getByRole('img', { name: 'Card 2 of 4' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('img', { name: 'Card 1 of 4' })).toBeTruthy();
  });

  it('shows the why of any answer, marks the right one, and never blocks going on', () => {
    play(1);
    next();
    next();
    expect(screen.getByText('Check yourself')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'A loan to the business' }));
    expect(screen.getByText('That is a bond: a bond lends money, a share owns a slice.')).toBeTruthy();
    expect(screen.getByText('Yes')).toBeTruthy();
    next();
    expect(screen.getByRole('heading', { name: 'Lesson done' })).toBeTruthy();
  });

  it('ends on the win, with how much of the track this device has done and the next lesson', () => {
    play(3);
    next();
    next();
    next();
    expect(screen.getByText('You can read RSI: where it is, and which way it is turning.')).toBeTruthy();
    // A fresh device: this is the first lesson done in the track.
    expect(screen.getByRole('progressbar', { name: 'Lyra itself' }).getAttribute('aria-valuetext')).toBe('1 of 6');
    expect(screen.getByRole('link', { name: 'Next: MACD in plain words' }).getAttribute('href')).toBe('/education/lesson/lyra-itself/4');
    expect(screen.getByRole('link', { name: 'More on RSI' }).getAttribute('href')).toBe('/education/topics/rsi');
    expect(screen.getByRole('link', { name: 'Back to Learn' }).getAttribute('href')).toBe('/education');
  });

  it('after the last lesson, goes back to the track', () => {
    play(track.lessons.length);
    for (let i = 0; i < track.lessons.at(-1)!.cards.length; i++) next();
    expect(screen.getByRole('link', { name: 'Back to Lyra itself' }).getAttribute('href')).toBe('/education/tracks/lyra-itself');
    expect(screen.queryByRole('link', { name: /^Next:/ })).toBeNull();
  });

  it('labels a made-up picture as made up', () => {
    play(2);
    next();
    expect(screen.getByRole('img', { name: /made-up price line/i })).toBeTruthy();
    expect(screen.getByText('Made-up shape, not a real share')).toBeTruthy();
  });
});

describe('the lessons as written', () => {
  const lessons = TRACKS.flatMap((t) => t.lessons.map((lesson, index) => ({ where: `${t.id} ${index + 1}`, lesson })));
  const words = (lesson: (typeof lessons)[number]['lesson']) => [
    lesson.title,
    lesson.learned,
    ...lesson.cards.flatMap((card) => (card.kind === 'idea' ? [card.line, ...card.lines] : [card.line, ...card.answers.flatMap((a) => [a.label, a.why])])),
  ];

  it('lists only what is written: the first set is six lessons in one track', () => {
    expect(TRACKS.map((t) => [t.id, t.lessons.length])).toEqual([['lyra-itself', 6]]);
    expect(LESSON_COUNT).toBe(6);
  });

  it.each(lessons)('$where has two or three idea cards of up to three lines, then one question with a right answer', ({ lesson }) => {
    const ideas = lesson.cards.filter((card) => card.kind === 'idea');
    const questions = lesson.cards.filter((card) => card.kind === 'question');
    expect(ideas.length).toBeGreaterThanOrEqual(2);
    expect(ideas.length).toBeLessThanOrEqual(3);
    for (const idea of ideas) expect(idea.lines.length).toBeLessThanOrEqual(3);
    expect(questions).toHaveLength(1);
    const [question] = questions;
    expect(lesson.cards.at(-1)).toBe(question);
    expect(question.answers.length).toBeGreaterThanOrEqual(2);
    expect(question.answers.length).toBeLessThanOrEqual(3);
    expect(question.answers.map((a) => a.value)).toContain(question.right);
    for (const answer of question.answers) expect(answer.why.length).toBeGreaterThan(0);
    if (lesson.topic) expect(getModule(lesson.topic), lesson.topic).toBeTruthy();
  });

  it.each(lessons)('$where puts one sentence on each line', ({ lesson }) => {
    for (const line of words(lesson)) expect(line.split(/[.!?](?=\s+[A-Z])/).length, line).toBe(1);
  });

  it.each(lessons)('$where never tells a reader to buy or sell, and names no real share', ({ lesson }) => {
    const question = lesson.cards.find((card) => card.kind === 'question')!;
    // A wrong answer may name the mistake ("Lyra says buy it") only when its why corrects it.
    const wrong = question.kind === 'question' ? question.answers.filter((a) => a.value !== question.right) : [];
    for (const answer of wrong) if (/\b(buy|sell)\b/i.test(answer.label)) expect(answer.why, answer.label).toMatch(/\bnever\b/i);
    const taught = words(lesson).filter((line) => !wrong.some((answer) => answer.label === line));
    // Tickers are capitals; the only capital words allowed are the indicators the lessons teach.
    for (const line of words(lesson)) {
      for (const caps of line.match(/\b[A-Z]{2,5}\b/g) ?? []) expect(['RSI', 'MACD'], line).toContain(caps);
    }
    for (const line of taught) {
      // "Lyra never says buy or sell" is the one way the words appear: as what Lyra does not do.
      if (/\b(buy|sell)\b/i.test(line)) expect(line, line).toMatch(/\b(never|not|is a reason to look)\b/i);
    }
  });
});

describe('the lesson pages', () => {
  it('serve a written lesson and refuse one that does not exist', async () => {
    render(<>{await LessonPage({ params: Promise.resolve({ track: 'lyra-itself', n: '2' }) })}</>);
    expect(screen.getByRole('heading', { level: 1, name: 'Price and momentum' })).toBeTruthy();
    await expect(LessonPage({ params: Promise.resolve({ track: 'lyra-itself', n: '7' }) })).rejects.toThrow('not found');
    await expect(LessonPage({ params: Promise.resolve({ track: 'nope', n: '1' }) })).rejects.toThrow('not found');
    await expect(LessonPage({ params: Promise.resolve({ track: 'lyra-itself', n: '1.5' }) })).rejects.toThrow('not found');
  });

  it('list a track\'s lessons in order, each opening its lesson', async () => {
    render(<>{await TrackPage({ params: Promise.resolve({ track: 'lyra-itself' }) })}</>);
    expect(screen.getByRole('heading', { level: 1, name: 'Lyra itself' })).toBeTruthy();
    const rows = within(screen.getByRole('region', { name: 'Lessons' })).getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(track.lessons.map((_, i) => `/education/lesson/lyra-itself/${i + 1}`));
    expect(screen.getByRole('link', { name: 'Start lesson 1' }).getAttribute('href')).toBe('/education/lesson/lyra-itself/1');
  });

  it('show the written track on Learn, and the beginner Start opens its first lesson', async () => {
    installMemoryStorage();
    render(<>{await EducationPage({ searchParams: Promise.resolve({}) })}</>);
    const tracks = screen.getByRole('region', { name: 'Tracks' });
    const row = within(tracks).getByRole('link', { name: /Lyra itself/ });
    expect(row.getAttribute('href')).toBe('/education/tracks/lyra-itself');
    expect(row.textContent).toContain('6 lessons');
    expect(await screen.findByRole('link', { name: 'Start the first lesson' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Start the first lesson' }).getAttribute('href')).toBe('/education/lesson/lyra-itself/1');
  });
});
