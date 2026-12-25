import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { reader } from './session';

/** How Lyra works, for a person to set beside account-how-it-works-v3.html. The drawing shows 320 in dark too. */
const page = { path: '/account/how-it-works', user: reader('alerts-reader@example.test'), darkAt320: true };

export const HOW_IT_WORKS_STATES = [
  { ...page, name: 'how-lyra-works' },
  {
    ...page, name: 'how-lyra-works-score-open',
    open: async (screen: Page) => {
      await screen.locator('summary', { hasText: 'How the score is built' }).click();
      await expect(screen.getByRole('list', { name: 'The five parts and their caps' })).toBeVisible();
      await screen.locator('#score').evaluate((el) => el.closest('details')!.scrollIntoView({ block: 'center' }));
    },
  },
  {
    // A reader has one section open at a time. Here every one is opened at once, so one long picture shows them all.
    ...page, name: 'how-lyra-works-every-section',
    open: async (screen: Page) => {
      await screen.locator('section[aria-label="Sections"]').evaluate((all) => {
        for (const row of all.querySelectorAll<HTMLDetailsElement>('details[name]')) {
          row.removeAttribute('name');
          row.open = true;
        }
      });
      await expect(screen.getByRole('list', { name: 'AI may not' })).toBeVisible();
    },
  },
];
