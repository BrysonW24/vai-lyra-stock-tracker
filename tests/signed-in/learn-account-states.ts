import type { Page } from '@playwright/test';
import { reader } from './session';

/**
 * Learn, Account, Support and Live trading, for a person to set beside their v3 drawings. Each is the page as it
 * opens for a reader with alerts on. The founder's drawings show 320 in dark as well, so these are taken in dark at every width.
 */
const PAGES = {
  'learn-home': '/education',
  'learn-practice': '/education/practice',
  'learn-progress': '/education/progress',
  'learn-glossary': '/education/glossary',
  'learn-whats-new': '/whats-new',
  'learn-live-trading': '/trading',
  'account-hub': '/account',
  'account-profile': '/account/profile',
  'account-appearance': '/account/appearance',
  'account-advanced': '/account/advanced',
  'account-knows': '/account/knows',
  'account-data': '/account/data',
  'account-ai': '/account/ai',
  'account-activity': '/usage',
  'account-scan-list': '/settings',
  'account-strategy-rules': '/settings/rules',
  support: '/support',
};

const next = (times: number) => async (page: Page) => {
  for (let i = 0; i < times; i++) await page.getByRole('button', { name: 'Next', exact: true }).click();
};

/** One lesson (learn-lesson-v3.html): each kind of picture, a question answered, and the win. */
const LESSONS: Array<{ name: string; path: string; open: (page: Page) => Promise<void> }> = [
  { name: 'lesson-price', path: '/education/lesson/lyra-itself/price-and-momentum', open: next(1) },
  { name: 'lesson-lines', path: '/education/lesson/how-markets-fit-together/5', open: next(1) },
  { name: 'lesson-moves', path: '/education/lesson/how-markets-fit-together/4', open: next(1) },
  { name: 'lesson-amounts', path: '/education/lesson/lyra-itself/5', open: next(1) },
  {
    name: 'lesson-answered',
    path: '/education/lesson/lyra-itself/1',
    open: async (page) => {
      await next(2)(page);
      await page.getByText('A loan to the business').click();
      await page.getByText('Yes', { exact: true }).waitFor();
    },
  },
  {
    name: 'lesson-win',
    path: '/education/lesson/lyra-itself/3',
    open: async (page) => {
      await next(3)(page);
      await page.getByText('Lesson done').waitFor();
    },
  },
];

const each = { user: reader('alerts-reader@example.test'), darkToo: true };
export const LEARN_ACCOUNT_STATES = [
  ...Object.entries(PAGES).map(([name, path]) => ({ name, path, ...each })),
  ...LESSONS.map((lesson) => ({ ...lesson, ...each })),
];
