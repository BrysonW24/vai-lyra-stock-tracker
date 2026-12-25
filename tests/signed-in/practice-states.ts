import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { phoneFit } from './fall-states';
import { reader } from './session';

/** Practice, "What would you do?" (learn-practice-v3.html, frame 3): the chart up to the day of the choice, then what happened. */
const asked = (page: Page) => page.getByRole('region', { name: 'The setup' });
const base = { path: '/education/practice', user: reader('missed-reader@example.test'), darkToo: true };

const open = async (page: Page) => {
  await page.getByRole('button', { name: /What would you do\?/ }).click();
  await expect(asked(page).getByRole('img', { name: /hourly closes, past data/ })).toBeVisible();
  await phoneFit(page, asked(page));
};

export const PRACTICE_STATES = [
  { ...base, name: 'practice-setup', open },
  {
    ...base, name: 'practice-setup-answered',
    open: async (page: Page) => {
      await open(page);
      await asked(page).getByRole('button', { name: 'Wait and watch' }).click();
      await expect(page.getByRole('region', { name: 'What happened' }).getByRole('img')).toBeVisible();
      await phoneFit(page, page.locator('main').first());
    },
  },
];
