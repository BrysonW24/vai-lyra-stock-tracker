// @vitest-environment jsdom
/** Learn, as learn-home-v3.html draws it: today's lesson with its picture and one button, the week, the tracks, the reference rows, the closing line. */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/education',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

import { redirect } from 'next/navigation';
import EducationPage from '@/app/education/page';
import LearningPathPage from '@/app/education/path/page';
import { ProgressScreen } from '@/components/education/LearnProgressViews';
import { EDUCATION_MODULES } from '@/lib/education';
import { GLOSSARY_TERM_COUNT } from '@/lib/glossary';
import { LEARN_PROGRESS_KEY, localDay } from '@/lib/learn-progress';
import { LESSON_COUNT, TRACKS, type LessonCardData } from '@/lib/lessons';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(installMemoryStorage);
afterEach(cleanup);

const icons = (root: Element) => Array.from(root.querySelectorAll('svg.lucide')).map((svg) => [...svg.classList].find((name) => name.startsWith('lucide-') && name !== 'lucide'));
const open = async () => render(<>{await EducationPage({ searchParams: Promise.resolve({}) })}</>);

describe('Learn, as learn-home-v3.html draws it', () => {
  it('opens on Back and "Guides", the name the menu shows, with only the day under it', async () => {
    const { container } = await open();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    const title = screen.getByRole('heading', { level: 1 });
    expect(title.textContent).toBe('Guides');
    expect(container.textContent).toMatch(/(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day \d{1,2} \p{Lu}\p{Ll}+/u);
    expect(container.textContent).not.toContain('Continue a lesson or look up a term.');
    expect(container.textContent).not.toContain('Your learning path');
  });

  it('puts today\'s lesson first: the label, the title, its track, its picture and the one gradient button', async () => {
    const { container } = await open();
    const today = screen.getByRole('region', { name: "Today's lesson" });
    expect(container.querySelector('section')).toBe(today);
    expect(within(today).getByText(`Today · ${TRACKS[0]!.lessons[0]!.minutes} minutes`)).toBeTruthy();
    expect(within(today).getByRole('heading', { level: 2 }).textContent).toBe('What a share is');
    expect(within(today).getByText('Lyra itself · lesson 1 of 6')).toBeTruthy();
    expect(within(today).getByRole('img').getAttribute('aria-label')).toBe("Harbour Bakery's made-up share price, rising unevenly from $8 to $12 over five years");
    expect(within(today).getByText('A made-up company')).toBeTruthy();
    const start = within(today).getByRole('link', { name: 'Start lesson 1' });
    expect(start.getAttribute('href')).toBe('/education/lesson/lyra-itself/1');
    expect(start.className).toContain('min-h-11');
    expect(container.querySelectorAll('[class*="lyra-brand-gradient"]')).toHaveLength(1);
  });

  it('puts the week under it, with how many of the written lessons are done', async () => {
    const day = localDay(new Date());
    window.localStorage.setItem(LEARN_PROGRESS_KEY, JSON.stringify({ v: 1, done: { 'lyra-itself/1': day, 'lyra-itself/2': day, 'lyra-itself/3': day } }));
    await open();
    const week = screen.getByRole('region', { name: 'This week' });
    expect(within(week).getByRole('img').getAttribute('aria-label')).toMatch(/^1 day this week/);
    const row = within(week).getByRole('link');
    expect(row.textContent).toBe(`3 of ${LESSON_COUNT} lessons learnedYour progress`);
    expect(row.getAttribute('href')).toBe('/education/progress');
    // Lesson 4 leads with its own picture, a week of bars, each a row with its name and figure; the button is no longer lesson 1's.
    const today = screen.getByRole('region', { name: "Today's lesson" });
    const bars = within(today).getByRole('list', { name: 'Made-up MACD bars, all below zero and smaller each day from Monday to Friday' });
    expect(within(bars).getAllByRole('listitem')).toHaveLength(5);
    expect(within(today).getByText('A made-up week of MACD bars')).toBeTruthy();
    expect(within(today).queryByRole('img')).toBeNull();
    expect(within(today).getByRole('link', { name: "Start today's lesson" }).getAttribute('href')).toBe('/education/lesson/lyra-itself/4');
    expect(screen.getAllByRole('region').map((card) => card.getAttribute('aria-label'))).toEqual(["Today's lesson", 'This week', 'Tracks', 'Look something up']);
  });

  it("draws a lesson's place in its track when it has no picture of its own", async () => {
    const lesson = TRACKS[0]!.lessons[3]!;
    const written = lesson.cards;
    lesson.cards = written.filter((card) => card.kind !== 'picture').map((card): LessonCardData => (card.kind === 'idea' ? { ...card, picture: undefined } : card));
    try {
      const day = localDay(new Date());
      window.localStorage.setItem(LEARN_PROGRESS_KEY, JSON.stringify({ v: 1, done: { 'lyra-itself/1': day, 'lyra-itself/2': day, 'lyra-itself/3': day } }));
      await open();
      const today = screen.getByRole('region', { name: "Today's lesson" });
      expect(within(today).getByRole('img').getAttribute('aria-label')).toMatch(/^Lyra itself: three lessons done, lesson four, /);
    } finally {
      lesson.cards = written;
    }
  });

  it('says so when this device will not give its progress, shows no count, and every track still opens', async () => {
    const blocked = vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    await open();
    expect(screen.getByText('Your progress could not be read just now')).toBeTruthy();
    expect(screen.queryByRole('region', { name: "Today's lesson" })).toBeNull();
    expect(screen.queryByRole('region', { name: 'This week' })).toBeNull();
    const tracks = within(screen.getByRole('region', { name: 'Tracks' })).getAllByRole('link');
    expect(tracks.map((track) => track.textContent)).toEqual(TRACKS.map((track) => track.title));
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    blocked.mockRestore();
  });

  it('holds each card at its height before this device is read, and shows nobody a lesson or a count yet', async () => {
    const html = renderToString(<>{await EducationPage({ searchParams: Promise.resolve({}) })}</>);
    const page = document.createElement('div');
    page.innerHTML = html;
    document.body.append(page);
    expect(page.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(0);
    expect(within(page).getByRole('status').textContent).toBe('Reading your progress on this device');
    // The cards are there for their height only: a screen reader finds none of them, and the reference rows are open.
    expect(within(page).getAllByRole('region').map((card) => card.getAttribute('aria-label'))).toEqual(['Look something up']);
    expect(within(page).queryByRole('link', { name: /lesson/ })).toBeNull();
    page.remove();
  });

  it('lists the tracks as tiles with a step a lesson, the count, and Done for a finished one', async () => {
    const [first] = TRACKS;
    window.localStorage.setItem(LEARN_PROGRESS_KEY, JSON.stringify({ v: 1, done: Object.fromEntries(first!.lessons.map((_, i) => [`${first!.id}/${i + 1}`, '2026-12-16'])) }));
    await open();
    const tracks = screen.getByRole('region', { name: 'Tracks' });
    expect(within(tracks).getByRole('heading', { level: 2 }).textContent).toBe('Tracks');
    const rows = within(tracks).getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(TRACKS.map((t) => `/education/tracks/${t.id}`));
    expect(rows.map((row) => row.textContent)).toEqual(TRACKS.map((t, i) => (i === 0 ? `${t.title}${t.lessons.length} of ${t.lessons.length}Done` : `${t.title}0 of ${t.lessons.length}`)));
    expect(rows.map((row) => row.querySelectorAll('[data-part]').length)).toEqual(TRACKS.map((t) => t.lessons.length));
  });

  it('keeps Practice, Your progress, the Glossary and All topics as rows, with the counts under the names', async () => {
    await open();
    const rows = within(screen.getByRole('region', { name: 'Look something up' })).getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(['/education/practice', '/education/progress', '/education/glossary', '/education/topics']);
    expect(rows.map((row) => icons(row)[0])).toEqual(['lucide-circle-play', 'lucide-trophy', 'lucide-book', 'lucide-list']);
    await waitFor(() => expect(rows[1]!.textContent).toBe(`Your progress0 of ${LESSON_COUNT} lessons`));
    expect(rows[2]!.textContent).toBe(`Glossary${GLOSSARY_TERM_COUNT} terms`);
    expect(rows[3]!.textContent).toBe(`All topics${EDUCATION_MODULES.length}`);
  });

  it('ends on the line that lessons never say buy or sell, one sentence to a line', async () => {
    const { container } = await open();
    const last = container.querySelector('main > div')!.lastElementChild!;
    expect(Array.from(last.querySelectorAll('span')).map((line) => line.textContent?.replace(/\u00a0/g, ' '))).toEqual(['Lessons teach how to think.', 'Lyra never says buy or sell.']);
  });
});

describe('the beginner walkthrough, one tap from Home (ruling, 21 Dec)', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('sends Home\'s beginner link to Your learning path, and any other visit stays on Guides', async () => {
    vi.mocked(redirect).mockClear();
    await EducationPage({ searchParams: Promise.resolve({ track: 'beginner' }) });
    expect(redirect).toHaveBeenCalledWith('/education/path?track=beginner');
    vi.mocked(redirect).mockClear();
    await EducationPage({ searchParams: Promise.resolve({}) });
    await EducationPage({ searchParams: Promise.resolve({ track: 'advanced' }) });
    expect(redirect).not.toHaveBeenCalled();
  });

  it('opens Your learning path there with the walkthrough open, and Back goes back the way the reader came', async () => {
    window.history.replaceState(null, '', '/education/path?track=beginner');
    render(<>{await LearningPathPage()}</>);
    // The walkthrough is already showing: its own title is on the page, under the row that opens it.
    expect(await screen.findByRole('heading', { level: 2, name: 'Learn the basics' })).toBeTruthy();
    // As main's button said it was open, the row says so: an open details element.
    expect(screen.getByText('Beginner walkthrough').closest('details')!.open).toBe(true);
    // The page's own Back, before its title, is a button that goes back (to Home, here), not a fixed
    // link to Your progress. The walkthrough below has a Back of its own for its steps.
    expect(screen.queryByRole('link', { name: 'Back' })).toBeNull();
    const [back] = screen.getAllByRole('button', { name: 'Back' });
    expect(back!.compareDocumentPosition(screen.getByRole('heading', { level: 1 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('Your learning path, one tap from Your progress', () => {
  it('opens from the Level row', async () => {
    render(<ProgressScreen />);
    const level = await screen.findByRole('link', { name: /Level/ });
    expect(level.getAttribute('href')).toBe('/education/path');
  });

  it('holds the three levels and their topics under its own title', async () => {
    render(<>{await LearningPathPage()}</>);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Your learning path');
    expect(screen.queryByRole('heading', { level: 2, name: 'Your learning path' })).toBeNull();
    expect(screen.getAllByRole('button', { pressed: undefined }).filter((b) => b.hasAttribute('aria-pressed')).map((b) => b.textContent?.replace(' · you', ''))).toEqual(['Beginner', 'Intermediate', 'Advanced']);
    expect(screen.getByText('Beginner walkthrough').closest('details')).toBeTruthy();
  });

  it('names the walkthrough in a row of its own and says how many cards it has (learn-path-v3.html)', async () => {
    render(<>{await LearningPathPage()}</>);
    const walk = screen.getByText('Beginner walkthrough').closest('details')!;
    expect(walk.querySelector('summary')!.textContent).toMatch(/\d+ cards/);
    // Shut until asked for, and it says so, as main's button did with aria-expanded.
    expect(walk.open).toBe(false);
  });
});
