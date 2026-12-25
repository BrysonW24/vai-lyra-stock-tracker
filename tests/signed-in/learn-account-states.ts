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
  // The picture-first lessons (learn-lesson-visuals-1-9-b-v3.html), each on its picture.
  ...['managing-emotions/fear', 'managing-emotions/greed', 'managing-emotions/revenge-trades', 'managing-emotions/sitting-on-your-hands', 'managing-emotions/size-so-you-can-sleep', 'reading-a-chart/trend', 'reading-a-chart/moving-averages', 'reading-a-chart/support-and-resistance', 'reading-a-chart/momentum', 'reading-a-chart/bollinger-bands', 'reading-a-chart/which-chart-to-read', 'indicators-and-their-limits/volume', 'indicators-and-their-limits/overbought-and-oversold', 'indicators-and-their-limits/what-rsi-is-saying', 'indicators-and-their-limits/macd-in-one-picture', 'indicators-and-their-limits/what-macd-is-saying', 'indicators-and-their-limits/the-setup-lyra-scores', 'indicators-and-their-limits/what-an-indicator-cannot-tell-you', 'the-calendar/earnings-day', 'the-calendar/rate-decisions', 'the-calendar/ex-dividend-dates', 'the-calendar/before-and-after', 'putting-it-together/from-a-score-to-a-plan', 'putting-it-together/entry', 'putting-it-together/size', 'putting-it-together/level-and-exit', 'putting-it-together/review', 'what-you-can-own/etfs', 'what-you-can-own/bonds', 'what-you-can-own/term-deposits', 'what-you-can-own/reits', 'what-you-can-own/currencies', 'how-markets-behave/corrections-are-normal', 'how-markets-behave/bear-markets-end', 'how-markets-behave/nobody-can-call-it', 'how-markets-behave/fees-compound-against-you', 'how-markets-behave/active-or-index', 'how-markets-behave/who-gives-you-advice', 'how-markets-behave/four-rules-that-last', 'how-markets-behave/the-plan-for-a-fall', 'how-markets-behave/your-brain-is-the-risk'].map((lesson) => ({
    name: `lesson-${lesson.split('/')[1]}`,
    path: `/education/lesson/${lesson}`,
    open: async (page: Page) => page.getByRole('link', { name: /Try it/ }).waitFor(),
  })),
  // The six chart lessons' checks (learn-lessons-new-charts-b-v3.html), before a tap.
  ...['reading-a-chart/moving-averages', 'reading-a-chart/momentum', 'reading-a-chart/bollinger-bands', 'indicators-and-their-limits/overbought-and-oversold', 'indicators-and-their-limits/macd-in-one-picture', 'indicators-and-their-limits/what-an-indicator-cannot-tell-you'].map((lesson) => ({
    name: `lesson-${lesson.split('/')[1]}-check`,
    path: `/education/lesson/${lesson}`,
    open: async (page: Page) => {
      await next(1)(page);
      await page.locator('[data-picture-answers]').waitFor();
    },
  })),
  // Lyra has no screen for this one, so there is no Try it link to wait for.
  { name: 'lesson-the-cost-of-sitting-out', path: '/education/lesson/how-markets-behave/the-cost-of-sitting-out', open: async (page: Page) => page.getByText('Lyra has no screen that shows this').waitFor() },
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
