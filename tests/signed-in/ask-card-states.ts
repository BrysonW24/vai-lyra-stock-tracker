import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { phoneFit } from './fall-states';
import { reader } from './session';

/** Ask opened from Ones to watch, on made-up names: a row for each fact with its source, and one for what could go wrong. */
export const ASK_CARD_STATES = [
  {
    name: 'ask-from-ones-to-watch', path: '/visual-library/ones-to-watch', user: reader('alerts-reader@example.test'), darkToo: true,
    before: async (page: Page) => {
      await page.route('**/api/ai/status', (route) => route.fulfill({ json: { hostedOpenAi: false, hostedOpenAiModel: '', sharedGoogle: false, freeAvailable: true, authenticated: true } }));
    },
    open: async (page: Page) => {
      await page.getByRole('main').getByRole('button', { name: /Why is \S+ on this list\?/ }).click();
      const sheet = page.getByRole('dialog', { name: 'Lyra copilot chat' });
      await expect(sheet.getByText('What could go wrong', { exact: true })).toBeVisible();
      await phoneFit(page, sheet);
    },
  },
];
