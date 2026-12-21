// @vitest-environment jsdom
/**
 * One Learn track open, as learn-home.html's "One track open" draws it: the hero with how much is done
 * and its bar, numbered lessons with Done and Next, the track's topics, then the way in.
 */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/education',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('not found');
  },
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

import TrackPage from '@/app/education/tracks/[track]/page';
import { getModule, topicNames } from '@/lib/education';
import { LEARN_PROGRESS_KEY } from '@/lib/learn-progress';
import { TRACKS, getTrack } from '@/lib/lessons';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const seed = (done: Record<string, string>) => window.localStorage.setItem(LEARN_PROGRESS_KEY, JSON.stringify({ v: 1, done }));
const open = async (track: string) => render(<>{await TrackPage({ params: Promise.resolve({ track }) })}</>);
const everyLesson = (id: string) => Object.fromEntries(getTrack(id)!.lessons.map((_, i) => [`${id}/${i + 1}`, '2026-12-18']));

beforeEach(installMemoryStorage);
afterEach(cleanup);

describe('one track open', () => {
  it('says how much is done over what the track is for, with the bar at that share', async () => {
    seed({ 'lyra-itself/1': '2026-12-16', 'lyra-itself/2': '2026-12-17' });
    const { container } = await open('lyra-itself');
    const label = await screen.findByText('Track · 2 of 6 done');
    const hero = label.closest('section')!;
    expect(within(hero).getByRole('heading', { level: 2 }).textContent).toBe(getTrack('lyra-itself')!.about);
    expect(hero.querySelector<HTMLElement>('[aria-hidden] > div')!.style.width).toBe('33%');
    // The hero is first under the header, as drawn: no line between them.
    expect(container.querySelector('section')).toBe(hero);
  });

  it('numbers each lesson, with Done or Next in place of the arrow', async () => {
    seed({ 'lyra-itself/1': '2026-12-16', 'lyra-itself/2': '2026-12-17' });
    await open('lyra-itself');
    await screen.findByText('Track · 2 of 6 done');
    const rows = within(screen.getByRole('region', { name: 'Lessons' })).getAllByRole('link');
    const { lessons } = getTrack('lyra-itself')!;
    expect(rows.map((row) => row.textContent)).toEqual(
      lessons.map((lesson, i) => `${i + 1}${lesson.title}About ${lesson.minutes} minutes${['Done', 'Done', 'Next'][i] ?? ''}`),
    );
    expect(rows.map((row) => Boolean(row.querySelector('svg')))).toEqual([false, false, false, true, true, true]);
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(lessons.map((_, i) => `/education/lesson/lyra-itself/${i + 1}`));
  });

  it('lists the topics its lessons lead to, each opening its page, once', async () => {
    await open('lyra-itself');
    const links = within(screen.getByRole('region', { name: 'Topics in this track' })).getAllByRole('link');
    const ids = [...new Set(getTrack('lyra-itself')!.lessons.flatMap((lesson) => lesson.topic ?? []))];
    expect(ids.length).toBeGreaterThan(0);
    expect(links.map((link) => link.textContent)).toEqual(ids.map((id) => topicNames(getModule(id)!.title).short));
    expect(links.map((link) => link.getAttribute('href'))).toEqual(ids.map((id) => `/education/topics/${id}`));
  });

  it('draws no topics card for a track whose lessons have none', async () => {
    const plain = TRACKS.find((track) => track.lessons.every((lesson) => !lesson.topic))!;
    await open(plain.id);
    expect(screen.queryByText('Topics in this track')).toBeNull();
  });

  it('ends on the next lesson, and on the way back to Learn when all are done', async () => {
    seed({ 'lyra-itself/1': '2026-12-16' });
    await open('lyra-itself');
    expect((await screen.findByRole('link', { name: 'Start lesson 2' })).getAttribute('href')).toBe('/education/lesson/lyra-itself/2');
    cleanup();

    seed(everyLesson('lyra-itself'));
    await open('lyra-itself');
    await waitFor(() => expect(screen.getByText('Track · 6 of 6 done')).toBeTruthy());
    expect(screen.getByRole('link', { name: 'Back to Learn' }).getAttribute('href')).toBe('/education');
    expect(screen.queryByRole('link', { name: /^Start lesson/ })).toBeNull();
  });
});
