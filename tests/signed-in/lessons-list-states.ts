import type { Page } from '@playwright/test';
import { reader } from './session';

/** What Learn keeps on a device (src/lib/learn-progress.ts), set before the page opens. */
const KEY = 'lyra.learn.progress';
const finished = (...lessons: string[]) => async (page: Page) => {
  const value = JSON.stringify({ v: 1, done: Object.fromEntries(lessons.map((lesson) => [lesson, '2026-12-18'])) });
  await page.addInitScript(([key, kept]) => window.localStorage.setItem(key!, kept!), [KEY, value]);
};

/** The lessons as tiles (learn-lessons-list-visual-b-v3.html): the drawing's five done, none done, and a device that gives no progress. Drawn in dark at 320 too. */
const each = { path: '/education/tracks', user: reader('alerts-reader@example.test'), darkToo: true };
export const LESSONS_LIST_STATES = [
  { name: 'lessons-list', ...each, before: finished('managing-emotions/1', 'managing-emotions/2', 'managing-emotions/3', 'managing-emotions/4', 'reading-patterns/1') },
  { name: 'lessons-list-nothing-done', ...each },
  { name: 'lessons-list-progress-lost', ...each, before: async (page: Page) => page.addInitScript(([key]) => window.localStorage.setItem(key!, '{not json'), [KEY]) },
];
