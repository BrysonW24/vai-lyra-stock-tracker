// @vitest-environment jsdom
/**
 * How markets behave, lessons 1 to 5 (learn-lessons-markets-1-5-c-v3.html) and 6 to 10 (learn-lessons-markets-6-10-b-v3.html): where the track sits, what each lesson may
 * say, where each figure came from, and the one lesson with no screen to try.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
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
import { TRACKS, feeEnd, gainNeeded, getLesson, getTrack, lessonLink, type Lesson } from '@/lib/lessons';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(installMemoryStorage);
afterEach(cleanup);

const TRACK = 'how-markets-behave';
const IDS = ['corrections-are-normal', 'bear-markets-end', 'nobody-can-call-it', 'the-cost-of-sitting-out', 'fees-compound-against-you', 'active-or-index', 'who-gives-you-advice', 'four-rules-that-last', 'the-plan-for-a-fall', 'your-brain-is-the-risk'];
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
    ...(card.rows ?? []).flatMap((row) => [row.name, row.second]),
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
  it('sits after Managing emotions and before Reading patterns, with its ten lessons in the drawings\' order', () => {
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

const said = (lesson: Lesson) => pictureCard(lesson).picture.parts.flatMap((part) => ('says' in part ? [part.says] : []));
const dots = (lesson: Lesson, ink: string) => pictureCard(lesson).picture.parts.flatMap((part) => ('dot' in part && part.ink === ink ? [part.dot] : []));
const lines = (lesson: Lesson) => pictureCard(lesson).picture.parts.flatMap((part) => ('line' in part ? [part.line.split(' ').map((spot) => spot.split(',').map(Number) as [number, number])] : []));

describe('How markets behave, 6 to 10, as written', () => {
  const [funds, advice, rules, plan, brain] = track.lessons.slice(5) as [Lesson, Lesson, Lesson, Lesson, Lesson];

  it('says "most" of the funds and gives no figure: no scorecard could be read at its publisher', () => {
    for (const line of wordsOf(funds)) expect(line, line).not.toMatch(/\d/);
    expect(pictureCard(funds).picture.caption).toBe('Made-up dots that show the shape, not a count, and no study is quoted');
    // The picture agrees with the headline: more dots under the index line than over it, and none on it.
    const level = lines(funds)[0]![0]![1];
    const [ahead, behind] = [dots(funds, 'one'), dots(funds, 'quiet')];
    expect(ahead.every(([, y]) => y < level) && behind.every(([, y]) => y > level)).toBe(true);
    expect(behind.length).toBeGreaterThan(ahead.length);
  });

  it('names where the rules on advisers were read, and when', () => {
    expect(pictureCard(advice).picture.caption).toContain('Moneysmart, updated 23 Dec 2026, read 25 Dec 2026');
    expect(pictureCard(advice).picture.caption).toContain('Lyra is not a financial adviser');
    // Who pays is the one thing that differs between the two lanes.
    expect(said(advice).slice(3)).toEqual(['You', 'Adviser', 'You', 'Maker', 'Adviser', 'You']);
  });

  it('works the gain a loss needs: a fifth needs a quarter, a half needs double, three quarters needs four times', () => {
    for (const loss of [0.2, 0.5, 0.75]) expect((1 - loss) * (1 + gainNeeded(loss))).toBeCloseTo(1, 10);
    expect(said(rules)).toEqual(expect.arrayContaining(['Lose 20%, need 25%', 'Lose 50%, need 100%', 'Lose 75%, need 300%']));
    // Each dot sits on the curve.
    const curve = lines(rules)[1]!;
    for (const [x, y] of dots(rules, 'ink')) {
      const next = curve.findIndex((spot) => spot[0] >= x);
      const [[x0, y0], [x1, y1]] = [curve[next - 1]!, curve[next]!];
      expect(Math.abs(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) - y)).toBeLessThan(1);
    }
  });

  it('draws four losses and one gain to one scale, and gives no tax rate or date', () => {
    const rows = pictureCard(rules).rows!;
    const bars = rows[0]!.art!.parts.flatMap((part) => ('box' in part ? [part.box[3]] : []));
    expect(bars).toHaveLength(5);
    expect(bars[4]! / bars[0]!).toBeCloseTo(5, 5);
    for (const line of [rows[1]!.name, rows[1]!.second]) expect(line, line).not.toMatch(/\d/);
    expect(pictureCard(rules).picture.caption).toMatch(/not a tax or financial adviser/);
  });

  it('falls by a third against its own 20% line, with money added at even steps all the way through', () => {
    const [, twentyDown, , price] = lines(plan);
    const heights = price!.map(([, y]) => y);
    const [top, low] = [Math.min(...heights.slice(0, 4)), Math.max(...heights)];
    expect(((low - top) / (twentyDown![0]![1] - top)) * 20).toBeCloseTo(33.3, 0);
    // A step where the mix is put back is drawn as its own mark, so a gap is one step or two.
    const steps = dots(plan, 'one').map(([x]) => x);
    const gaps = steps.slice(1).map((x, place) => (x - steps[place]!) / (steps[1]! - steps[0]!));
    for (const gap of gaps) expect(Math.min(Math.abs(gap - 1), Math.abs(gap - 2))).toBeLessThan(0.05);
    expect(wordsOf(plan)).toContain("No index is sure to recover, and Japan's took decades.");
  });

  it('shows one share through two windows: three months down, ten years up', () => {
    const [, , months, years] = lines(brain);
    // Higher on the picture is a smaller number.
    expect(months!.at(-1)![1]).toBeGreaterThan(months![0]![1]);
    expect(years!.at(-1)![1]).toBeLessThan(years![0]![1]);
    // The three months are a strip as wide as three of the 120 months.
    const strip = pictureCard(brain).picture.parts.flatMap((part) => ('box' in part ? [part.box[2]] : []))[0]!;
    expect(strip / (years!.at(-1)![0] - years![0]![0])).toBeCloseTo(3 / 120, 3);
    expect(pictureCard(brain).rows).toHaveLength(6);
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

  it.each([
    [6, 'How past signals did: your pretend trades beside an index fund', '/track-record'],
    [7, 'Disclaimer: what Lyra is, and is not', '/disclaimer'],
    [8, 'Calculators, Position size', '/calculators'],
    [9, 'Calculators, Dollar-cost averaging', '/calculators'],
    [10, 'Plan a trade: write it before you go in', '/plan'],
  ])('lesson %i opens a screen to try it on', (n, words, href) => {
    play(n);
    const row = screen.getByRole('link', { name: /Try it/ });
    expect(row.textContent).toContain(words);
    expect(row.getAttribute('href')).toBe(href);
  });

  it('draws a small silent picture beside each of the other three rules', () => {
    const { container } = play(8);
    const rows = [...container.querySelectorAll('[data-lesson-rows] li')];
    expect(rows.map((row) => row.textContent)).toEqual(['Risk $1 to make $5Miss four, win one: still $1 ahead.', 'Count the taxWhat is left after tax is the real gain.', 'Spread itAcross assets, countries and time.']);
    for (const row of rows) expect(row.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    // The curve is the only drawing a screen reader is told of.
    expect(container.querySelectorAll('svg[role="img"]')).toHaveLength(1);
  });

  it('lists six habits, each with its counter', () => {
    const { container } = play(10);
    const list = within(container.querySelector<HTMLElement>('[data-lesson-rows]')!);
    expect(list.getAllByRole('term').map((term) => term.textContent)).toEqual(['Recency', 'Fear of loss', 'Greed', 'Overconfidence', 'Home bias', 'Seeking agreement']);
    expect(list.getAllByRole('definition')).toHaveLength(6);
  });

  it.each([
    [1, ['A fall of 10% or more'], ['bg-series-2']],
    [9, ['Money added', 'Mix put back'], ['bg-series-1', 'bg-series-2']],
  ])('lesson %i paints each key the colour of what it names on the picture', (n, names, colours) => {
    play(n);
    const keys = within(screen.getByRole('list', { name: 'Lines in the picture' })).getAllByRole('listitem');
    expect(keys.map((key) => key.textContent)).toEqual(names);
    expect(keys.map((key) => key.querySelector('span')!.className.match(/bg-series-\d/)![0])).toEqual(colours);
  });
});
