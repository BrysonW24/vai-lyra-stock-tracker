import type { Page } from '@playwright/test';
import { reader } from './session';

const LESSONS = ['order-types', 'stops-and-stop-limits', 'short-selling', 'options-a-call', 'options-a-put', 'margin-loans', 'leveraged-and-inverse-funds'];
const each = { user: reader('alerts-reader@example.test'), darkToo: true };

/** Lessons 27 to 33 (learn-lessons-new-instruments-v3.html): each on its picture, and the first with its question answered. */
export const LESSON_ORDERS_STATES = [
  ...LESSONS.map((lesson) => ({
    name: `lesson-${lesson}`,
    path: `/education/lesson/orders-and-instruments/${lesson}`,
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
