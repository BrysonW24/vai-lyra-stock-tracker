import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { reader } from './session';

/**
 * The Model Lab, to set beside learn-model-lab-v3.html: the question, its data sources, a run that has finished,
 * one name opened, and Previous runs with none and with one. The engine has no stored run in the made-up rows, so
 * every name is from the bundled example set. A run is worked out in the page: nothing is started anywhere else.
 * Two failures: a run that cannot be worked out (the page's own sums are made to throw), and a read that fails
 * (tests/signed-in/stand-in.mjs refuses one reader's engine runs).
 */
const run = async (page: Page) => {
  await page.getByRole('button', { name: 'Run Emerging Winner' }).click();
  await expect(page.getByText('What is left')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: /^Ranked names/ })).toBeVisible();
};
const back = async (page: Page) => {
  await page.getByRole('button', { name: 'Back' }).first().click();
  await expect(page.getByRole('region', { name: 'The question' })).toBeVisible();
};
const previous = async (page: Page) => {
  await page.getByRole('button', { name: 'Previous runs' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Previous runs' })).toBeVisible();
};

const STATES: { name: string; open?: (page: Page) => Promise<void> }[] = [
  { name: 'model-lab' },
  {
    name: 'model-lab-sources',
    open: async (page) => {
      await page.getByRole('button', { name: /^Data sources,/ }).click();
      await expect(page.getByRole('dialog', { name: 'Data sources' })).toBeVisible();
    },
  },
  { name: 'model-lab-run', open: run },
  {
    name: 'model-lab-run-name',
    open: async (page) => {
      await run(page);
      const row = page.getByRole('region', { name: /^Ranked names/ }).getByRole('button', { expanded: false }).first();
      await row.click();
      await expect(page.getByRole('button', { name: 'Open finding' })).toBeVisible();
    },
  },
  {
    name: 'model-lab-run-stopped',
    open: async (page) => {
      await page.evaluate(() => { Number.prototype.toLocaleString = () => { throw new Error('made-up failure'); }; });
      await page.getByRole('button', { name: 'Run Emerging Winner' }).click();
      await expect(page.getByRole('button', { name: 'Run again' })).toBeVisible();
    },
  },
  { name: 'model-lab-previous-none', open: previous },
  {
    name: 'model-lab-previous',
    open: async (page) => {
      await run(page);
      await back(page);
      await previous(page);
      await expect(page.getByRole('button', { name: /^Open Emerging Winner/ })).toBeVisible();
    },
  },
];

const lab = { path: '/models', user: reader('alerts-reader@example.test'), darkAt320: true };
export const MODEL_LAB_STATES = [
  ...STATES.map((state) => ({ ...lab, ...state })),
  { ...lab, name: 'model-lab-not-read', user: reader('missed-reader@example.test'), open: async (page: Page) => { await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible(); } },
];
