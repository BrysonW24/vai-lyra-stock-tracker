import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { phoneFit } from './fall-states';
import { reader } from './session';

/** Strategy rules: the score's five parts as one bar, and the fixed settings one tap down. */
const reads = (page: Page) => page.getByRole('region', { name: 'What the score reads' });
const base = { path: '/settings/rules', user: reader('alerts-reader@example.test'), darkToo: true };

export const RULES_STATES = [
  {
    ...base, name: 'strategy-rules',
    open: async (page: Page) => {
      await expect(reads(page).getByRole('img', { name: /^The 100 points/ })).toBeVisible();
      await phoneFit(page, reads(page));
    },
  },
  {
    ...base, name: 'strategy-rules-settings',
    open: async (page: Page) => {
      // The row, not its name: on a touch screen the row's own press area lies over the name (globals.css).
      await reads(page).locator('summary').filter({ hasText: 'The fixed settings' }).click();
      await expect(reads(page).getByText('12 / 26 / 9')).toBeVisible();
      await phoneFit(page, reads(page));
    },
  },
];
