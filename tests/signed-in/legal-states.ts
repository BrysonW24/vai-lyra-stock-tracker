import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { reader } from './session';

/**
 * Privacy, Terms and Disclaimer, for a person to set beside legal-page-v3.html: each as it opens, with the full text
 * folded, and Privacy once more with a section opened (the drawing's frame 4). The drawing shows 320 in dark too.
 */
const opened = (heading: string) => async (page: Page) => {
  await page.locator('summary', { hasText: heading }).click();
  await expect(page.locator('details[open]')).toHaveCount(1);
};

const SCREENS: { name: string; path: string; open?: (page: Page) => Promise<void> }[] = [
  { name: 'legal-privacy', path: '/privacy' },
  { name: 'legal-terms', path: '/terms' },
  { name: 'legal-disclaimer', path: '/disclaimer' },
  { name: 'legal-privacy-section-opened', path: '/privacy', open: opened('What we collect') },
];

export const LEGAL_STATES = SCREENS.map((screen) => ({ ...screen, user: reader('alerts-reader@example.test'), darkAt320: true }));
