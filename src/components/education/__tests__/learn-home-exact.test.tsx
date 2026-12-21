// @vitest-environment jsdom
/** Learn, as learn-home.html draws it: Back and the title, today's lesson with its journey, the tracks, the reference rows, the closing line. */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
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
import { LEARN_PROGRESS_KEY } from '@/lib/learn-progress';
import { TRACKS } from '@/lib/lessons';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(installMemoryStorage);
afterEach(cleanup);

const icons = (root: Element) => Array.from(root.querySelectorAll('svg.lucide')).map((svg) => [...svg.classList].find((name) => name.startsWith('lucide-') && name !== 'lucide'));
const open = async () => render(<>{await EducationPage({ searchParams: Promise.resolve({}) })}</>);

describe('Learn, as learn-home.html draws it', () => {
  it('opens on Back and "Guides", the name the menu shows, with no line under the title', async () => {
    const { container } = await open();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    const title = screen.getByRole('heading', { level: 1 });
    expect(title.textContent).toBe('Guides');
    expect(container.textContent).not.toContain('Continue a lesson or look up a term.');
    expect(container.textContent).not.toContain('Your learning path');
  });

  it('puts today\'s lesson first: the label, the title, its track, the journey and the one gradient button', async () => {
    const { container } = await open();
    const today = screen.getByRole('region', { name: "Today's lesson" });
    expect(container.querySelector('section')).toBe(today);
    expect(within(today).getByText(`Today · ${TRACKS[0]!.lessons[0]!.minutes} minutes`)).toBeTruthy();
    expect(within(today).getByRole('heading', { level: 2 }).textContent).toBe('What a share is');
    expect(within(today).getByText('Lyra itself · lesson 1 of 6')).toBeTruthy();
    expect(within(today).getByRole('img').getAttribute('aria-label')).toBe('Lyra itself: lesson one, What a share is, is next, five to come');
    const start = within(today).getByRole('link', { name: "Start today's lesson" });
    expect(start.getAttribute('href')).toBe('/education/lesson/lyra-itself/1');
    expect(start.className).toContain('min-h-11');
    expect(container.querySelectorAll('[class*="lyra-brand-gradient"]')).toHaveLength(1);
  });

  it('lists the tracks with a tile, the count, the bar, and Done for a finished one', async () => {
    const [first] = TRACKS;
    window.localStorage.setItem(LEARN_PROGRESS_KEY, JSON.stringify({ v: 1, done: Object.fromEntries(first!.lessons.map((_, i) => [`${first!.id}/${i + 1}`, '2026-12-16'])) }));
    await open();
    const tracks = screen.getByRole('region', { name: 'Tracks' });
    expect(within(tracks).getByRole('heading', { level: 2 }).textContent).toBe('Tracks');
    const rows = within(tracks).getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(TRACKS.map((t) => `/education/tracks/${t.id}`));
    expect(icons(rows[0]!)).toEqual(['lucide-compass']);
    await waitFor(() => expect(rows[0]!.textContent).toBe(`${first!.title}${first!.lessons.length} of ${first!.lessons.length} lessonsDone`));
    expect((rows[0]!.querySelector('[aria-hidden] > span') as HTMLElement).style.width).toBe('100%');
    // A track not finished ends on its arrow, its bar at its share.
    expect(rows[1]!.textContent).not.toContain('Done');
    expect(icons(rows[1]!)).toEqual(['lucide-network', 'lucide-chevron-right']);
  });

  it('keeps Practice, Your progress, the Glossary and All topics as rows, with the counts at the end', async () => {
    await open();
    const rows = within(screen.getByRole('region', { name: 'Look something up' })).getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(['/education/practice', '/education/progress', '/education/glossary', '/education/topics']);
    expect(rows.map((row) => icons(row)[0])).toEqual(['lucide-circle-play', 'lucide-trophy', 'lucide-book', 'lucide-list']);
    await waitFor(() => expect(rows[1]!.textContent).toBe('Your progress0 lessons'));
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
    const walk = await screen.findByRole('button', { name: /Hide walkthrough/ });
    expect(walk.getAttribute('aria-expanded')).toBe('true');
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
    expect(screen.getByRole('button', { name: /Start the beginner walkthrough/i })).toBeTruthy();
  });

  it('keeps Start the beginner walkthrough to one line on a phone, and 44px on touch (GAPS row 88)', async () => {
    render(<>{await LearningPathPage()}</>);
    const walk = screen.getByRole('button', { name: 'Start the beginner walkthrough' });
    // Capitals with wide letter spacing wrapped it at 320 and 375; sentence case at 12px fits.
    expect(walk.className).not.toMatch(/(^|\s)uppercase(\s|$)/);
    expect(walk.className).not.toMatch(/tracking-/);
    expect(walk.className).toContain('text-xs');
    expect(walk.className).toContain('[@media(pointer:coarse)]:min-h-11');
  });
});
