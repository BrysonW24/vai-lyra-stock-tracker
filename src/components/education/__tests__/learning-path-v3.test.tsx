// @vitest-environment jsdom
/**
 * Your learning path (learn-path-v3.html): the next step and the whole path, with Done and Next only from the lesson
 * progress this device keeps, and nothing claimed on the two levels the app keeps no progress for.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LearningPath } from '@/components/education/LearningPath';
import { LEARN_PROGRESS_KEY } from '@/lib/learn-progress';
import { getTrack } from '@/lib/lessons';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));

const lessons = getTrack('lyra-itself')!.lessons;
const seed = (count: number) =>
  window.localStorage.setItem(LEARN_PROGRESS_KEY, JSON.stringify({ v: 1, done: Object.fromEntries(lessons.slice(0, count).map((_, index) => [`lyra-itself/${index + 1}`, '2026-12-18'])) }));
const minutes = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;
const list = (name: string) => screen.getByRole('region', { name });
const tags = (label: string) => within(list('Lessons')).queryAllByText(label).length;
const level = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  installMemoryStorage();
  window.history.replaceState({}, '', '/education/path');
});
afterEach(cleanup);

describe('the beginner level', () => {
  it('starts at lesson 1 when nothing is done', () => {
    render(<LearningPath />);
    expect(screen.getByText(`Start here · ${minutes(lessons[0]!.minutes)}`)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Start lesson 1' }).getAttribute('href')).toBe('/education/lesson/lyra-itself/1');
    expect(screen.getByText(`0 of ${lessons.length} done`)).toBeTruthy();
    expect(tags('Done')).toBe(0);
    expect(tags('Next')).toBe(1);
  });

  it('offers the first lesson not done, and ticks only the lessons this device finished', () => {
    seed(2);
    render(<LearningPath />);
    expect(screen.getByText(`Next · ${minutes(lessons[2]!.minutes)}`)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Start lesson 3' }).getAttribute('href')).toBe('/education/lesson/lyra-itself/3');
    expect(screen.getByText(`2 of ${lessons.length} done`)).toBeTruthy();
    expect(tags('Done')).toBe(2);
    expect(tags('Next')).toBe(1);
  });

  it('opens each lesson from its row', () => {
    render(<LearningPath />);
    const hrefs = within(list('Lessons')).getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(lessons.map((_, index) => `/education/lesson/lyra-itself/${index + 1}`));
  });

  it('says the level is finished and leads on to the next one', () => {
    seed(lessons.length);
    render(<LearningPath />);
    expect(screen.getByText(`All ${lessons.length} done`)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Start lesson/ })).toBeNull();
    expect(tags('Done')).toBe(lessons.length);
    level('Go to Intermediate');
    expect(screen.getByText('Idea 1 of 5')).toBeTruthy();
  });

  it('says so when progress cannot be read, claims nothing, and every lesson still opens', () => {
    window.localStorage.setItem(LEARN_PROGRESS_KEY, '{broken');
    render(<LearningPath />);
    expect(screen.getByText('Your progress could not be read.')).toBeTruthy();
    expect(screen.getByText('Every lesson still opens.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(tags('Done')).toBe(0);
    expect(tags('Next')).toBe(0);
    expect(screen.queryByText(/of \d+ done/)).toBeNull();
    expect(within(list('Lessons')).getAllByRole('link')).toHaveLength(lessons.length);
  });

  it('brings back the lessons already done on Try again, once the device can be read', () => {
    window.localStorage.setItem(LEARN_PROGRESS_KEY, '{broken');
    render(<LearningPath />);
    seed(2);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByText('Your progress could not be read.')).toBeNull();
    expect(screen.getByRole('link', { name: 'Start lesson 3' })).toBeTruthy();
    expect(screen.getByText(`2 of ${lessons.length} done`)).toBeTruthy();
    expect(tags('Done')).toBe(2);
  });

  it('reads progress again on Try again', () => {
    window.localStorage.setItem(LEARN_PROGRESS_KEY, '{broken');
    render(<LearningPath />);
    window.localStorage.removeItem(LEARN_PROGRESS_KEY);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByText('Your progress could not be read.')).toBeNull();
    expect(screen.getByRole('link', { name: 'Start lesson 1' })).toBeTruthy();
  });

  it('keeps the walkthrough as a row that opens in place, shut until asked for, and says which it is', () => {
    render(<LearningPath />);
    const row = within(list('Walkthrough')).getByText('Beginner walkthrough').closest('details')!;
    expect(row.querySelector('summary')!.textContent).toMatch(/\d+ cards/);
    // A details element: a screen reader hears open or shut from it, and the cards sit inside it.
    expect(row.open).toBe(false);
    expect(row.querySelectorAll('button[aria-label^="Go to slide "]').length).toBeGreaterThan(0);
  });

  it('opens with the walkthrough showing from the beginner link', () => {
    window.history.replaceState({}, '', '/education/path?track=beginner');
    render(<LearningPath />);
    expect(screen.getByText('Beginner walkthrough').closest('details')!.open).toBe(true);
  });
});

describe('the other two levels', () => {
  it('draw no Done or Next, whatever lessons are finished: nothing records that an idea was read', () => {
    seed(lessons.length);
    render(<LearningPath />);
    for (const name of ['Intermediate', 'Advanced']) {
      level(name);
      const ideas = list('Ideas');
      expect(within(ideas).getAllByRole('button')).toHaveLength(5);
      expect(within(ideas).queryByText('Done')).toBeNull();
      expect(within(ideas).queryByText('Next')).toBeNull();
      expect(screen.queryByText(/of \d+ done/)).toBeNull();
    }
  });

  it('open an idea one tap down, walk on to the next, and come back to the path', () => {
    render(<LearningPath />);
    level('Intermediate');
    level('Open idea 1');
    expect(screen.getByText('Intermediate · 1 of 5')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Ideas' })).toBeNull();
    for (const name of ['What it is', 'Why it matters', 'How Lyra uses it', 'Example']) expect(within(list('About this idea')).getByText(name)).toBeTruthy();
    level('Next: Support & resistance');
    expect(screen.getByText('Intermediate · 2 of 5')).toBeTruthy();
    level('Back to the path');
    expect(list('Ideas')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Intermediate' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('puts the top of the view on screen and the focus on it when an idea opens, moves on or closes', () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    render(<LearningPath />);
    level('Intermediate');
    // A change of level leaves the focus where it was.
    expect(scrolled).not.toHaveBeenCalled();
    fireEvent.click(within(list('Ideas')).getByRole('button', { name: /Moving averages/ }));
    const opened = document.querySelector<HTMLElement>('[data-path-idea]')!;
    expect(document.activeElement).toBe(opened);
    expect(opened.getAttribute('aria-label')).toBe('Moving averages');
    expect(scrolled).toHaveBeenCalledTimes(1);
    level('Next: Volume confirmation');
    expect(document.activeElement).toBe(document.querySelector('[data-path-idea]'));
    expect(document.activeElement!.getAttribute('aria-label')).toBe('Volume confirmation');
    expect(scrolled).toHaveBeenCalledTimes(2);
    level('Back to the path');
    expect(document.activeElement).toBe(document.querySelector('[data-path-list]'));
    expect(scrolled).toHaveBeenCalledTimes(3);
  });

  it('ends the last idea on the way back, with no next', () => {
    render(<LearningPath />);
    level('Advanced');
    fireEvent.click(within(list('Ideas')).getByRole('button', { name: /Backtest a rule/ }));
    expect(screen.getByText('Advanced · 5 of 5')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Next:/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Back to the path' }).length).toBeGreaterThan(0);
  });
});
