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
import { TRY_SCREENS, getLesson, getTrack, lessonPicture, namedLesson, namedTrack } from '@/lib/lessons';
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
    expect(screen.getByText('Lesson 1 of 5 · Managing emotions')).toBeTruthy();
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
    play('indicators-and-their-limits', 1);
    const rows = within(screen.getByRole('list', { name: /How busy three made-up days were/ })).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([expect.stringContaining('0.6x'), expect.stringContaining('1.0x'), expect.stringContaining('2.0x')]);
    expect(screen.getAllByText('A normal day, 1.0x')).toHaveLength(1);
  });

  it('lists the three signs of the setup under its picture', () => {
    play('indicators-and-their-limits', 6);
    const signs = within(screen.getByRole('list', { name: 'The signs' })).getAllByRole('listitem');
    expect(signs.map((sign) => sign.textContent)).toEqual(['RSI 42, and risingBetween 35 and 50', 'MACD bars shrinkingStill below zero', 'Price close to its low']);
  });

  it('says its place in its own track, and the track page counts from 1', async () => {
    play('indicators-and-their-limits', 3);
    expect(screen.getByText('Lesson 3 of 7 · Indicators and their limits')).toBeTruthy();
    cleanup();
    render(<TrackLessons track={getTrack('indicators-and-their-limits')!} />);
    expect((await screen.findByRole('link', { name: 'Start lesson 1' })).getAttribute('href')).toBe('/education/lesson/indicators-and-their-limits/1');
    const rows = within(screen.getByRole('region', { name: 'Lessons' })).getAllByRole('link');
    expect(rows.map((row) => row.textContent!.match(/^\d+/)?.[0])).toEqual(['1', '2', '3', '4', '5', '6', '7']);
  });

  it('opens the same lesson from an address made before Reading patterns was split', () => {
    const opened = (raw: string) => {
      const found = namedLesson('reading-patterns', raw);
      return found && `${found.track.id}/${found.n} ${found.lesson.title}`;
    };
    expect(['1', '3', '7', 'volume', 'what-rsi-is-saying'].map(opened)).toEqual([
      'reading-a-chart/1 Trend',
      'indicators-and-their-limits/6 The setup Lyra scores',
      'reading-a-chart/6 Which chart to read',
      'indicators-and-their-limits/1 Volume',
      'indicators-and-their-limits/3 What RSI is saying',
    ]);
    // A lesson that track never held is still not found there.
    expect(['0', '8', 'momentum', 'nonsense'].map(opened)).toEqual([null, null, null, null]);
    expect(namedTrack('reading-patterns')?.id).toBe('reading-a-chart');
    expect(namedTrack('nonsense')).toBeUndefined();
  });

  it('teaches RSI and MACD before the setup that is scored on them', () => {
    expect(['reading-a-chart', 'indicators-and-their-limits'].map((id) => getTrack(id)!.lessons.map((lesson) => lesson.title))).toEqual([
      ['Trend', 'Moving averages', 'Support and resistance', 'Momentum', 'Bollinger Bands', 'Which chart to read'],
      ['Volume', 'Overbought and oversold', 'What RSI is saying', 'MACD in one picture', 'What MACD is saying', 'The setup Lyra scores', 'What an indicator cannot tell you'],
    ]);
  });

  it.each([
    ['reading-a-chart', 2, ['20-day', '50-day', '200-day', 'Price'], ['one', 'two', 'three', 'quiet']],
    ['indicators-and-their-limits', 4, ['Fast, 12 days', 'Slow, 26 days', 'MACD'], ['one', 'two', 'ink']],
    ['indicators-and-their-limits', 5, ['MACD line', 'Signal line'], ['one', 'two']],
  ] as const)('gives each line in %s %i the colour its key names', (trackId, n, names, inks) => {
    const { container } = play(trackId, n);
    const colour = { ink: 'ink', quiet: 'ink-3', one: 'series-1', two: 'series-2', three: 'series-3' };
    const keys = within(screen.getByRole('list', { name: 'Lines in the picture' })).getAllByRole('listitem');
    expect(keys.map((key) => key.textContent)).toEqual(names);
    expect(keys.map((key) => key.querySelector('span')!.classList.contains(`bg-${colour[inks[keys.indexOf(key)]!]}`))).toEqual(names.map(() => true));
    const drawn = [...container.querySelectorAll('[data-sketch] polyline')].map((line) => line.getAttribute('class'));
    for (const ink of inks) expect(drawn).toContain(`stroke-${colour[ink]}`);
  });

  it.each([
    ['reading-a-chart', 2, 'pictures', 3],
    ['reading-a-chart', 4, 'pictures', 3],
    ['reading-a-chart', 5, 'points', 3],
    ['indicators-and-their-limits', 2, 'points', 3],
    ['indicators-and-their-limits', 4, 'points', 3],
    ['indicators-and-their-limits', 7, 'points', 2],
  ] as const)('checks %s %i on a picture: each tap says why', (trackId, n, way, options) => {
    const { container } = play(trackId, n);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const question = getLesson(trackId, n)!.cards.at(-1)!;
    if (question.kind !== 'question') throw new Error('the last card is the question');
    expect(container.querySelector('[data-picture-answers]')!.getAttribute('data-picture-answers')).toBe(way);
    const taps = () => within(screen.getByRole('group', { name: question.line })).getAllByRole('button');
    expect(taps()).toHaveLength(options);
    for (const [place, answer] of question.answers.entries()) {
      fireEvent.click(taps()[place]!);
      const reply = within(screen.getByRole('status'));
      expect(reply.getByText(answer.why)).toBeTruthy();
      expect(reply.getByText(answer.value === question.right ? 'Right' : 'Not this one')).toBeTruthy();
    }
    // Two lines in a tile need their key, said once for the three.
    const keys = screen.queryAllByRole('list', { name: 'Lines in the pictures' }).map((list) => list.textContent);
    expect(keys).toEqual(n === 2 && trackId === 'reading-a-chart' ? ['50-day200-day'] : []);
  });

  it('shades each four weeks of the rise from where they began, the last far smaller', () => {
    const { container } = play('reading-a-chart', 4);
    const rises = [...container.querySelectorAll('[data-sketch] polygon')].map((part) => {
      const heights = part.getAttribute('points')!.split(' ').map((spot) => Number(spot.split(',')[1]));
      return Math.max(...heights) - Math.min(...heights);
    });
    // $12 against $3, drawn to one scale.
    expect(rises[0]! / rises[1]!).toBeCloseTo(4, 1);
  });

  it('draws the price in its band, with a key for each and what it says true of its own figures', () => {
    const { container } = play('reading-a-chart', 5);
    expect(screen.getByRole('img', { name: /inside a shaded band round its 20-day average/ })).toBeTruthy();
    expect(container.querySelector('[data-band]')).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Lines in the picture' })).getAllByRole('listitem').map((key) => key.textContent)).toEqual(['Price', '20-day average and band']);
    const picture = lessonPicture(getLesson('reading-a-chart', 5)!)!;
    if (picture.kind !== 'band') throw new Error('Bollinger Bands is a band chart');
    const inside = picture.points.filter((price, day) => price! >= picture.band[day]!.low && price! <= picture.band[day]!.high).length;
    expect(Math.round((inside / picture.points.length) * 100)).toBe(82);
  });

  it('opens a screen by its name alone where that says it', () => {
    play('indicators-and-their-limits', 7);
    const row = screen.getByRole('link', { name: /Try it/ });
    expect(row.textContent).toBe('Try itHow past signals did');
    expect(row.getAttribute('href')).toBe('/track-record');
  });

  it('draws a sketch from its entry, with a key where no word says what a colour is', () => {
    const { container } = play('indicators-and-their-limits', 5);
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
    where.params = { track: 'indicators-and-their-limits', n: 'volume' };
    render(<LessonLoading />);
    expect(screen.getByRole('heading', { level: 1, name: 'Volume' })).toBeTruthy();
    expect(screen.getByText('Lesson 1 of 7 · Indicators and their limits')).toBeTruthy();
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
