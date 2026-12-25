import type { Page } from '@playwright/test';
import { reader } from './session';

const LESSONS = [
  ...['order-types', 'stops-and-stop-limits', 'short-selling', 'options-a-call', 'options-a-put', 'options-selling-a-call', 'margin-loans', 'leveraged-and-inverse-funds', 'futures', 'cfds'].map((id) => `orders-and-instruments/${id}`),
  'dividends-and-tax/dividends-and-franking',
  'dividends-and-tax/tax-on-a-sale',
];
const each = { user: reader('alerts-reader@example.test'), darkToo: true };

/** Orders and instruments, and Dividends and tax (learn-lessons-new-instruments-v3.html and -2-v3.html): each on its picture, and the first with its question answered. */
export const LESSON_ORDERS_STATES = [
  ...LESSONS.map((lesson) => ({
    name: `lesson-${lesson.split('/')[1]}`,
    path: `/education/lesson/${lesson}`,
    open: async (page: Page) => page.getByText('Try it').waitFor(),
    ...each,
  })),
  {
    name: 'lesson-order-types-answered',
    path: '/education/lesson/orders-and-instruments/order-types',
    open: async (page: Page) => {
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await page.getByText('Nothing is bought').click();
      await page.getByText('A limit order fills only at its price or better.').waitFor();
    },
    ...each,
  },
];
