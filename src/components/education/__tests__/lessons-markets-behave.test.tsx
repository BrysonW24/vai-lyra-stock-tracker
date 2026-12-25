// @vitest-environment jsdom
/**
 * How markets behave, lessons 1 to 5 (learn-lessons-markets-1-5-c-v3.html): where the track sits, what each lesson may
 * say, where each figure came from, and the one lesson with no screen to try.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/education',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

import { LessonPlayer } from '@/components/education/LessonPlayer';
import { LessonThumb } from '@/components/education/LessonThumb';
import { LESSON_TILES } from '@/lib/lesson-tiles';
import { TRACKS, feeEnd, getLesson, getTrack, lessonLink, type Lesson } from '@/lib/lessons';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(installMemoryStorage);
afterEach(cleanup);

const TRACK = 'how-markets-behave';
const IDS = ['corrections-are-normal', 'bear-markets-end', 'nobody-can-call-it', 'the-cost-of-sitting-out', 'fees-compound-against-you'];
const track = getTrack(TRACK)!;
const pictureCard = (lesson: Lesson) => {
  const [card] = lesson.cards;
  if (card?.kind !== 'picture' || card.picture.kind !== 'sketch') throw new Error(`${lesson.id} opens on a drawn picture`);
  return { ...card, picture: card.picture };
};
/** Every word a reader sees in a lesson: its title, its picture's words and caption, its lines, its question and what was learned. */
const wordsOf = (lesson: Lesson): string[] => {
  const card = pictureCard(lesson);
  const question = lesson.cards[1]!;
  return [
    lesson.title,
    lesson.learned,
    card.line,
    ...card.lines,
    'says' in card.tryIt ? card.tryIt.says : card.tryIt.does,
    card.picture.caption,
    card.picture.label,
    ...(card.picture.note ?? []),
    ...card.picture.parts.flatMap((part) => ('says' in part ? [part.says] : [])),
    ...(question.kind === 'question' ? [question.line, ...question.answers.flatMap((answer) => [answer.label, answer.why])] : []),
  ];
};
const play = (n: number) => render(<LessonPlayer trackId={TRACK} trackTitle={track.title} trackLength={track.lessons.length} n={n} lesson={getLesson(TRACK, n)!} next={null} />);

describe('How markets behave, as a track', () => {
  it('sits after Managing emotions and before Reading patterns, with its five lessons in the drawing\'s order', () => {
    const order = TRACKS.map((each) => each.id);
    expect(order.indexOf(TRACK)).toBe(order.indexOf('managing-emotions') + 1);
    expect(order.indexOf(TRACK)).toBe(order.indexOf('reading-patterns') - 1);
    expect(track.lessons.map((lesson) => lesson.id)).toEqual(IDS);
    expect(lessonLink(TRACK, 'bear-markets-end')).toBe('/education/lesson/how-markets-behave/bear-markets-end');
  });

  it('gives each lesson an id no other lesson in any track has, since a finished lesson is kept by it', () => {
    const all = TRACKS.flatMap((each) => each.lessons.map((lesson) => lesson.id));
    for (const id of IDS) expect(all.filter((other) => other === id), id).toHaveLength(1);
  });

  it('draws a tile of its own for each lesson, with no words on it', () => {
    for (const id of IDS) {
      expect(LESSON_TILES[id], id).toBeTruthy();
      expect(render(<LessonThumb lesson={{ id, cards: [] }} />).container.textContent, id).toBe('');
      cleanup();
    }
  });
});

describe('How markets behave, as written', () => {
  it.each(track.lessons)('$id never tells a reader what to do with their money', (lesson) => {
    for (const line of wordsOf(lesson)) expect(line, line).not.toMatch(/\b(buy|buying|sell|selling|should|must|invest in|get out|get in)\b/i);
  });

  it.each(track.lessons)('$id names no book, no author and no real fund or share', (lesson) => {
    // The only outside names are the two publishers a figure was read at, and they appear only under a picture.
    const card = pictureCard(lesson);
    for (const line of wordsOf(lesson).filter((line) => line !== card.picture.caption && !card.lines.includes(line))) {
      expect(line, line).not.toMatch(/Hartford|JPMorgan|Ned Davis|Vanguard|Fidelity|BlackRock|S&P/i);
    }
  });

  it('shows no count of corrections, and no year a count started from: none could be read at an index provider', () => {
    const corrections = wordsOf(track.lessons[0]!);
    for (const line of corrections) expect(line, line).not.toMatch(/\b(19|20)\d\d\b|\b\d+ (corrections|times|falls)\b/);
    expect(pictureCard(track.lessons[0]!).picture.caption).toMatch(/made-up/);
    expect(pictureCard(track.lessons[0]!).picture.caption).toMatch(/no count is shown/);
  });

  it('gives the bear market count with its source, the year it was published and the day it was read', () => {
    const card = pictureCard(track.lessons[1]!);
    expect(card.lines).toContain('Hartford Funds counts 27 on the American index since 1928.');
    expect(card.picture.caption).toContain('27 since 1928, average loss 35%, average length 9.6 months: Hartford Funds, citing Ned Davis Research, 2025, read 25 Dec 2026');
    // The recovery is said as "so far", never as a promise.
    expect(card.line).toMatch(/^So far/);
    expect(card.lines).toContain('Past recoveries do not promise the next.');
  });

  it('quotes no study for the forecasts lesson, and says its picture is made up', () => {
    const card = pictureCard(track.lessons[2]!);
    expect(card.picture.caption).toBe('A made-up line and made-up forecasts, and no study is quoted');
    for (const line of wordsOf(track.lessons[2]!)) expect(line, line).not.toMatch(/\d/);
  });

  it('gives the sitting-out figures with their source, their dates and the day they were read, and no figure for the third bar', () => {
    const card = pictureCard(track.lessons[3]!);
    expect(card.picture.caption).toContain('$10,000 in the American index with dividends put back in, 2 Jan 2006 to 31 Dec 2025, before fees: JPMorgan Asset Management, Guide to Retirement 2026, read 25 Dec 2026');
    expect(card.picture.caption).toContain('the third bar is a made-up shape with no figure');
    const said = card.picture.parts.flatMap((part) => ('says' in part ? [part.says] : []));
    expect(said.filter((word) => word.startsWith('$'))).toEqual(['$10,000', '$80,619', '$35,866']);
    expect(said).toContain('Higher');
    // More than halved: the source's two figures say so.
    expect(35_866).toBeLessThan(80_619 / 2);
    // The two bars are drawn to the figures: each $1,000 is as tall on one as on the other.
    const [stayed, missed] = card.picture.parts.flatMap((part) => ('box' in part ? [part.box[3]] : []));
    expect(missed! / stayed!).toBeCloseTo(35_866 / 80_619, 2);
  });

  it('works the fees sum on the page: $100,000 at 8% a year less the fee, for 30 years', () => {
    expect([feeEnd(0.01), feeEnd(0.02), feeEnd(0.03)]).toEqual([761_226, 574_349, 432_194]);
    const card = pictureCard(track.lessons[4]!);
    expect(card.lines).toContain('Going from 1% to 2% costs $186,877 here; to 3%, $329,032.');
    expect(761_226 - 574_349).toBe(186_877);
    expect(761_226 - 432_194).toBe(329_032);
    const said = card.picture.parts.flatMap((part) => ('says' in part ? [part.says] : []));
    expect(said).toEqual(expect.arrayContaining(['1%: $761,226', '2%: $574,349', '3%: $432,194', 'Today: $100,000']));
    expect(card.picture.caption).toMatch(/made-up example worked here/);
    expect(card.picture.caption).toMatch(/no real fund/);
    expect(card.lines).toContain('The 8% is an assumption to show the sum, not a forecast.');
    // Every line starts at $100,000 and the cheapest fee ends highest on the sheet.
    const lines = card.picture.parts.flatMap((part) => ('line' in part && part.line.split(' ').length > 2 ? [part.line.split(' ').map((spot) => spot.split(',').map(Number))] : []));
    expect(lines).toHaveLength(3);
    expect(new Set(lines.map((line) => line[0]!.join())).size).toBe(1);
    const ends = lines.map((line) => line.at(-1)![1]!);
    expect(ends).toEqual([...ends].sort((a, b) => b - a));
  });
});

describe('How markets behave, on the lesson page', () => {
  it('opens a lesson on its picture with a screen to try, numbered in its own track', () => {
    play(2);
    expect(screen.getByRole('img', { name: /falls well below its old peak, then climbs back above it/ })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'So far, the American index has passed every old peak.' })).toBeTruthy();
    const row = screen.getByRole('link', { name: /Try it/ });
    expect(row.textContent).toContain('Portfolio: how far down from the top');
    expect(row.getAttribute('href')).toBe('/portfolio');
    expect(screen.getByText(/Hartford Funds, citing Ned Davis Research, 2025, read 25 Dec 2026/)).toBeTruthy();
  });

  it('names a screen by its own title when that says it all', () => {
    play(3);
    const row = screen.getByRole('link', { name: /Try it/ });
    expect(row.textContent).toContain('How past signals did');
    expect(row.textContent).not.toContain(':');
    expect(row.getAttribute('href')).toBe('/track-record');
  });

  it('says so where Lyra has no screen for the idea, and opens nothing', () => {
    play(4);
    expect(screen.getByText('Lyra has no screen that shows this')).toBeTruthy();
    expect(screen.getByText('Try it')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Try it/ })).toBeNull();
    expect(screen.getByText(/JPMorgan Asset Management, Guide to Retirement 2026, read 25 Dec 2026/)).toBeTruthy();
  });

  it('sends the fees lesson to the compound interest calculator', () => {
    play(5);
    const row = screen.getByRole('link', { name: /Try it/ });
    expect(row.textContent).toContain('Calculators, Compound interest: try 7%, then 5%');
    expect(row.getAttribute('href')).toBe('/calculators');
  });
});
