import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { phoneFit } from './fall-states';
import { reader } from './session';

/** How you trade on fourteen practice trades (twin-rows.mjs): an early read, with the trades it rests on one tap down. */
export const TWIN_STATES = [
  { name: 'how-you-trade-early', path: '/twin', user: reader('bolder-reader@example.test'), darkToo: true, open: async (page: Page) => expect(page.getByText('Early read', { exact: true })).toBeVisible() },
  {
    name: 'how-you-trade-trades', path: '/twin', user: reader('bolder-reader@example.test'), darkToo: true,
    open: async (page: Page) => {
      // The row, not its name: on a touch screen the row's own press area lies over the name (globals.css).
      await page.locator('summary').filter({ hasText: '14 practice trades behind this' }).click();
      await expect(page.getByText('Show the other 4')).toBeVisible();
      await phoneFit(page, page.getByRole('region', { name: 'What you said, and what you do' }));
    },
  },
];
