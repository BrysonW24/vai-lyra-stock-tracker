// @vitest-environment jsdom
/**
 * Learn's lessons (learn-lesson-v3.html): a lesson is its cards one at a time, one question that never
 * scores or blocks, then the win with the way on. The lessons are written content, so they are held to
 * the rules every lesson keeps: one sentence to a line, a question with one right answer and a why for
 * each, made-up examples only, and nothing that tells a reader to buy or sell.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
import { LESSON_COUNT, TRACKS, getLesson, lessonLink, lessonNumber } from '@/lib/lessons';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { NAMES_NONE, NAMES_ONE, sharesNamed } from './names-a-share';
import { DESCRIBED, TOLD, tellsToTrade } from './tells-to-trade';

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
  it('opens on its first card, with its track and number in the head, and a strip of steps', () => {
    play(1);
    expect(screen.getByRole('heading', { level: 1, name: 'What a share is' })).toBeTruthy();
    expect(screen.getByText('Lesson 1 of 6 · Lyra itself')).toBeTruthy();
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
    expect(screen.getByText('Lesson done')).toBeTruthy();
  });

  it('ends on the win, with how much of the track this device has done and the next lesson', () => {
    play(3);
    next();
    next();
    next();
    expect(screen.getByText('You can read RSI: where it is, and which way it is turning.')).toBeTruthy();
    // A fresh device: this is the first lesson done in the track.
    expect(screen.getByRole('img', { name: 'Lyra itself 1 of 6' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Next: MACD in plain words' }).getAttribute('href')).toBe('/education/lesson/lyra-itself/4');
    expect(screen.getByRole('link', { name: 'Read more: RSI' }).getAttribute('href')).toBe('/education/topics/rsi');
    expect(screen.getByRole('link', { name: 'Back to Learn' }).getAttribute('href')).toBe('/education');
  });

  it('after the last lesson, goes back to the track', () => {
    play(track.lessons.length);
    for (let i = 0; i < track.lessons.at(-1)!.cards.length; i++) next();
    expect(screen.getByRole('link', { name: 'Back to Lyra itself' }).getAttribute('href')).toBe('/education/tracks/lyra-itself');
    expect(screen.queryByRole('link', { name: /^Next:/ })).toBeNull();
  });

  it('leads a card with its picture: prices down its side, days along its foot, and that it is made up', () => {
    play(2);
    next();
    const picture = screen.getByRole('img', { name: /made-up price line/i });
    const line = screen.getByRole('heading', { level: 2 });
    expect(picture.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const words of ['$40', '$25', 'Week 1', 'Week 5', 'A made-up shape']) expect(screen.getByText(words)).toBeTruthy();
  });

  it('says when this device did not keep the lesson, and keeps it on a second try', () => {
    const store = window.localStorage;
    const full = vi.spyOn(store, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    play(1);
    for (let i = 0; i < track.lessons[0]!.cards.length; i++) next();
    expect(screen.getByRole('status').textContent).toContain('Not saved yet');
    // The way on is still there.
    expect(screen.getByRole('link', { name: 'Next: Price and momentum' })).toBeTruthy();
    full.mockRestore();
    act(() => screen.getByRole('button', { name: 'Try saving again' }).click());
    expect(screen.queryByText('Not saved yet')).toBeNull();
    expect(screen.getByRole('img', { name: 'Lyra itself 1 of 6' })).toBeTruthy();
  });
});

describe('the lessons as written', () => {
  const lessons = TRACKS.flatMap((t) => t.lessons.map((lesson, index) => ({ where: `${t.id} ${index + 1}`, lesson })));
  const words = (lesson: (typeof lessons)[number]['lesson']) => [
    lesson.title,
    lesson.learned,
    ...lesson.cards.flatMap((card) =>
      card.kind === 'idea' ? [card.line, ...card.lines] : card.kind === 'picture' ? [card.line, ...card.lines, ...(card.rows ?? []).flatMap((row) => [row.name, row.second]), 'says' in card.tryIt ? card.tryIt.says : card.tryIt.does, ...('note' in card.tryIt && card.tryIt.note ? card.tryIt.note : []), card.picture.caption, card.picture.label, ...(card.picture.kind === 'band' ? [...(card.picture.notes ?? []).map((note) => note.says), ...card.picture.keys.map((key) => key.name)] : []), ...(card.picture.kind === 'marked' ? [...(card.picture.labels ?? []).map((label) => label.says), ...(card.picture.signs ?? []).flatMap((sign) => [sign.name, ...(sign.second ? [sign.second] : [])])] : card.picture.kind === 'payoff' ? [card.picture.across, ...[card.picture.gain, card.picture.lose, card.picture.even].flatMap((says) => (says ? [says] : [])), ...card.picture.points.flatMap((point) => (point.says ? [point.says] : []))] : card.picture.kind === 'sketch' ? [...(card.picture.note ?? []), ...card.picture.parts.flatMap((part) => ('says' in part ? [part.says] : []))] : [])] : card.kind === 'list' ? [card.line, ...card.rows.flatMap((r) => [r.name, r.line])] : [card.line, ...card.answers.flatMap((a) => [a.label, a.why, ...(a.says ? [a.says] : [])]), ...[card.on, ...card.answers.flatMap((a) => [a.picture, a.shows])].flatMap((picture) => (picture ? [picture.label, picture.caption] : []))],
    ),
  ];

  it('lists only what is written, track by track', () => {
    expect(TRACKS.map((t) => [t.id, t.lessons.length])).toEqual([['lyra-itself', 6], ['how-markets-fit-together', 8], ['managing-emotions', 5], ['how-markets-behave', 10], ['reading-a-chart', 6], ['indicators-and-their-limits', 7], ['the-calendar', 4], ['putting-it-together', 5], ['what-you-can-own', 5], ['orders-and-instruments', 10], ['dividends-and-tax', 2]]);
    expect(LESSON_COUNT).toBe(68);
  });

  it('gives every lesson a stable id, unique in its track, that its link opens', async () => {
    for (const t of TRACKS) {
      const ids = t.lessons.map((l) => l.id);
      expect(new Set(ids).size, t.id).toBe(ids.length);
      for (const [i, id] of ids.entries()) {
        expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
        expect(lessonNumber(t.id, id)).toBe(i + 1);
      }
    }
    expect(lessonLink('how-markets-fit-together', 'liquidity')).toBe('/education/lesson/how-markets-fit-together/liquidity');
  });

  it.each(lessons)('$where teaches in two or three short cards or on one picture, then asks one question with a right answer', ({ lesson }) => {
    const pictured = lesson.cards.filter((card) => card.kind === 'picture');
    const ideas = lesson.cards.filter((card) => card.kind === 'idea');
    const lists = lesson.cards.filter((card) => card.kind === 'list');
    const questions = lesson.cards.filter((card) => card.kind === 'question');
    if (pictured.length > 0) {
      // A picture-first lesson is one card: the picture, one headline, and under 60 words of reading.
      expect(lesson.cards.map((card) => card.kind)).toEqual(['picture', 'question']);
      for (const card of pictured) {
        expect([...card.lines, ...(card.rows ?? []).flatMap((row) => [row.name, row.second])].join(' ').split(/\s+/).length).toBeLessThan(60);
        if (card.picture.kind === 'marked') expect((card.picture.labels ?? []).length).toBeLessThanOrEqual(3);
      }
    } else {
      expect(ideas.length + lists.length).toBeGreaterThanOrEqual(2);
      expect(ideas.length + lists.length).toBeLessThanOrEqual(3);
    }
    for (const list of lists) expect(list.kind === 'list' && list.rows.length).toBeGreaterThan(0);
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

  it.each(lessons)('$where has a picture that says it is made up, or is Lyra\'s own score, and whose figures fit its scale', ({ lesson }) => {
    const pictures = lesson.cards.flatMap((card) => ((card.kind === 'idea' || card.kind === 'picture') && card.picture ? [card.picture] : []));
    expect(pictures.length).toBeGreaterThan(0);
    for (const picture of pictures) {
      expect(picture.caption).toMatch(/made.up|Lyra's score/i);
      expect(picture.label.length).toBeGreaterThan(0);
      if (picture.kind === 'line') {
        expect(Math.max(...picture.points)).toBeLessThanOrEqual(picture.marks[0]!);
        expect(Math.min(...picture.points)).toBeGreaterThanOrEqual(picture.marks.at(-1)!);
      }
      if (picture.kind === 'lines') expect(new Set(picture.lines.map((line) => line.points.length)).size).toBe(1);
      if (picture.kind === 'marked') {
        expect(new Set(picture.lines.map((line) => line.points.length)).size).toBe(1);
        const heights = [...picture.lines.flatMap((line) => line.points), ...(picture.grid ?? []), ...(picture.levels ?? []), ...(picture.labels ?? []).map((label) => label.value)];
        expect(Math.max(...heights)).toBeLessThanOrEqual(picture.top);
        expect(Math.min(...heights)).toBeGreaterThanOrEqual(picture.bottom);
      }
      if (picture.kind === 'band') {
        // The same days for the price, its average and its band, and each note on a day it has.
        expect([picture.band.length, picture.middle?.length]).toEqual([picture.points.length, picture.points.length]);
        for (const day of picture.band) expect(day!.low).toBeLessThan(day!.high);
        for (const note of picture.notes ?? []) expect(note.at).toBeLessThan(picture.points.length);
      }
      if (picture.kind === 'sketch') {
        const [wide, high] = picture.size;
        for (const part of picture.parts) {
          const corners = ([x, y, w, h]: [number, number, number, number]) => [[x, y], [x + w, y + h]];
          const points = (list: string) => list.split(' ').map((point) => point.split(',').map(Number));
          const spots = 'line' in part ? points(part.line) : 'shape' in part ? points(part.shape) : 'box' in part ? corners(part.box) : 'grid' in part ? corners(part.grid) : 'dot' in part ? [part.dot] : [part.at];
          for (const [x, y] of spots) expect(x! >= 0 && x! <= wide && y! >= 0 && y! <= high, JSON.stringify(part)).toBe(true);
        }
      }
      if (picture.kind === 'amounts') for (const row of picture.rows) expect(row.value).toBeLessThanOrEqual(picture.of);
    }
  });

  it.each(lessons)('$where puts one sentence on each line', ({ lesson }) => {
    for (const line of words(lesson)) expect(line.split(/[.!?](?=\s+[A-Z])/).length, line).toBe(1);
  });

  it.each(lessons)('$where never tells a reader to buy or sell, and names a real share only over made-up figures', ({ lesson }) => {
    const question = lesson.cards.find((card) => card.kind === 'question')!;
    // A wrong answer may name the mistake ("Lyra says buy it") only when its why corrects it.
    const wrong = question.kind === 'question' ? question.answers.filter((a) => a.value !== question.right) : [];
    for (const answer of wrong) if (tellsToTrade(answer.label)) expect(answer.why, answer.label).toMatch(/\bnever\b/i);
    const taught = words(lesson).filter((line) => !wrong.some((answer) => answer.label === line));
    // Tickers are capitals. A well-known one may lead the line under a picture that says its figures are made up (the
    // founder's rule for samples); nothing the lesson teaches, asks or says aloud names a real share.
    const samples = lesson.cards.flatMap((card) => ('picture' in card && card.picture && /^(MSFT|AAPL|ADBE|NVDA) · .*made-up/.test(card.picture.caption) ? [card.picture.caption] : []));
    for (const line of words(lesson).filter((words) => !samples.includes(words))) {
      expect(sharesNamed(line), line).toEqual([]);
    }
    // A line may describe how a trade works; it may not tell or urge the reader to make one (tells-to-trade.ts).
    expect(taught.filter(tellsToTrade)).toEqual([]);
  });

  it('calls the lines at 30 and 70 and the width of the band usual settings, not findings of its own', () => {
    const taught = (id: string) => lessons.flatMap(({ lesson }) => (lesson.id === id ? lesson.cards : [])).flatMap((card) => ('lines' in card ? card.lines : []));
    const naming = (id: string, setting: RegExp) => taught(id).filter((line) => setting.test(line));
    for (const [id, setting] of [['overbought-and-oversold', /above 70/i], ['what-rsi-is-saying', /above 70/i], ['bollinger-bands', /standard deviations/i]] as const) {
      expect(naming(id, setting), id).toHaveLength(1);
      expect(naming(id, setting)[0], id).toMatch(/\busual (setting|line)\b/);
    }
  });

  it('says where a real person said it, and the day it was read, on the card that quotes them', () => {
    const quoting = lessons.flatMap(({ lesson }) => lesson.cards).filter((card) => 'lines' in card && [card.line, ...card.lines].join(' ').includes('Druckenmiller'));
    expect(quoting).toHaveLength(2);
    for (const card of quoting) expect('lines' in card && card.lines.at(-1)).toMatch(/^Source: .+, read \d{1,2} [A-Z][a-z]{2} \d{4}\.$/);
  });

  it.each(NAMES_ONE)('refuses a line that names a real share: %s', (line, share) => {
    expect(sharesNamed(line)).toEqual([share]);
  });

  it.each(NAMES_NONE)('allows a line that names none: %s', (line) => {
    expect(sharesNamed(line)).toEqual([]);
  });

  it.each(TOLD)('refuses a line that tells or urges a trade: %s', (line) => {
    expect(tellsToTrade(line)).toBe(true);
  });

  it.each(DESCRIBED)('allows a line that only describes one: %s', (line) => {
    expect(tellsToTrade(line)).toBe(false);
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

  it('serve a lesson by its stable id, the way a link from outside opens it', async () => {
    render(<>{await LessonPage({ params: Promise.resolve({ track: 'how-markets-fit-together', n: 'liquidity' }) })}</>);
    expect(screen.getByRole('heading', { level: 1, name: 'Liquidity' })).toBeTruthy();
    expect(screen.getByText('Lesson 6 of 8 · How markets fit together')).toBeTruthy();
    await expect(LessonPage({ params: Promise.resolve({ track: 'how-markets-fit-together', n: 'no-such-lesson' }) })).rejects.toThrow('not found');
  });

  it('draw the map as a list of markets, each with its one line', () => {
    const markets = TRACKS[1]!;
    render(<LessonPlayer trackId={markets.id} trackTitle={markets.title} trackLength={8} n={1} lesson={markets.lessons[0]!} next={{ n: 2, title: markets.lessons[1]!.title }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('What each market tends to say.')).toBeTruthy();
    for (const name of ['Shares, by group', 'Bonds and rates', 'The money market', 'Credit', 'Currencies', 'Commodities', 'Volatility', 'Positioning']) expect(screen.getByText(name)).toBeTruthy();
  });

  it('label a picture of several made-up lines as made up, each line named', () => {
    const markets = TRACKS[1]!;
    render(<LessonPlayer trackId={markets.id} trackTitle={markets.title} trackLength={8} n={5} lesson={markets.lessons[4]!} next={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('img', { name: /shares up 4% while copper falls 2% and bond yields fall 5%/i })).toBeTruthy();
    const keys = within(screen.getByRole('list', { name: 'Lines in the picture' }));
    for (const name of ['Shares', 'Copper', 'Bond yields']) expect(keys.getByText(name)).toBeTruthy();
    expect(screen.getByText('Made-up markets')).toBeTruthy();
  });

  it('caption a made-up market as a market, not a share (lesson 3)', () => {
    const markets = TRACKS[1]!;
    render(<LessonPlayer trackId={markets.id} trackTitle={markets.title} trackLength={8} n={3} lesson={markets.lessons[2]!} next={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('A made-up market')).toBeTruthy();
  });

  it('teach that higher rates tighten money without removing it (lesson 6)', () => {
    const markets = TRACKS[1]!;
    render(<LessonPlayer trackId={markets.id} trackTitle={markets.title} trackLength={8} n={6} lesson={markets.lessons[5]!} next={null} />);
    next();
    next();
    fireEvent.click(screen.getByRole('radio', { name: 'Tightening it' }));
    expect(screen.getByText('Selling bonds pulls money out, and higher rates make the money left dearer to borrow.')).toBeTruthy();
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
    expect(row.textContent).toContain('0 of 6');
    const markets = within(tracks).getByRole('link', { name: /How markets fit together/ });
    expect(markets.getAttribute('href')).toBe('/education/tracks/how-markets-fit-together');
    expect(markets.textContent).toContain('0 of 8');
    expect((await screen.findByRole('link', { name: 'Start lesson 1' })).getAttribute('href')).toBe('/education/lesson/lyra-itself/1');
  });
});
