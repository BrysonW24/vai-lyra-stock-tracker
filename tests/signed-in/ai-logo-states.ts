import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { reader } from './session';

/** The AI screens with each company's own mark: who answers, whose key it is, the five to pick from, and how Lyra's AI works. */

const status = (facts: object) => async (page: Page) => {
  await page.route('**/api/ai/status', (route) => route.fulfill({ json: { authenticated: true, aiIncluded: true, hostedOpenAi: false, sharedGoogle: false, openFirst: true, ...facts } }));
};
/** Every mark on the screen has loaded: a box still showing letters is a company Lyra holds no mark for. */
const loaded = async (page: Page) => {
  // A mark below the fold waits to be scrolled to, so each is asked for now.
  await page.locator('[data-logo] img').evaluateAll((all) => all.forEach((img) => { (img as HTMLImageElement).loading = 'eager'; }));
  await expect.poll(() => page.locator('main [data-logo] img, [role="dialog"] [data-logo] img').evaluateAll((all) => all.filter((img) => !(img as HTMLImageElement).naturalWidth).length)).toBe(0);
};
const keySheet = async (page: Page) => {
  await page.getByRole('button', { name: /^Choose a different AI/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Use your own key' });
  await expect(sheet).toBeVisible();
  return sheet;
};
/** Saves a made-up key in this browser, as a reader does. Nothing is sent. */
const ownKey = (company: string) => async (page: Page) => {
  const sheet = await keySheet(page);
  await sheet.locator('label', { hasText: company }).click();
  await sheet.getByLabel('API key').fill('made-up-key');
  await sheet.getByRole('button', { name: 'Save AI settings' }).click();
  await expect(sheet).toBeHidden();
  await loaded(page);
};

const base = { path: '/account/ai', user: reader('alerts-reader@example.test'), darkToo: true };
export const AI_LOGO_STATES = [
  {
    ...base, name: 'ai-logos-free', before: status({ freeAvailable: true }),
    open: async (page: Page) => {
      await expect(page.getByText('Free, run by')).toBeVisible();
      await loaded(page);
    },
  },
  {
    ...base, name: 'ai-logos-pick', before: status({ freeAvailable: true }),
    open: async (page: Page) => {
      const sheet = await keySheet(page);
      const picks = sheet.locator('label:has(input[type="radio"])');
      await expect(picks).toHaveCount(5);
      const low = await picks.evaluateAll((all) => all.filter((el) => el.getBoundingClientRect().height < 43.5).map((el) => el.textContent));
      expect.soft(low, 'smaller than 44px').toEqual([]);
      await loaded(page);
    },
  },
  { ...base, name: 'ai-logos-own-key', before: status({ freeAvailable: true }), open: ownKey('Claude') },
  {
    ...base, name: 'ai-logos-lab-sources', path: '/models',
    open: async (page: Page) => {
      await page.getByRole('button', { name: /^Change the question/ }).click();
      await page.getByRole('button', { name: /^Data sources/ }).click();
      await expect(page.getByRole('dialog', { name: 'Data sources' }).getByText('SEC filings')).toBeVisible();
    },
  },
  ...([
    ['ai-logos-model', '/transparency/parts/models/gemma-4', 'Cloudflare'],
    ['ai-logos-job', '/transparency/models/filing-summaries', 'Groq'],
    ['ai-logos-routes', '/transparency/routes', 'Telegram'],
    ['ai-logos-speaks', '/transparency/parts/speaks', 'Telegram'],
  ] as const).map(([name, path, company]) => ({
    ...base, name, path,
    open: async (page: Page) => {
      await expect(page.getByRole('main').getByText(company).filter({ visible: true }).first()).toBeVisible();
      await loaded(page);
    },
  })),
  {
    ...base, name: 'ai-logos-account', before: status({ freeAvailable: true }),
    open: async (page: Page) => {
      await ownKey('Google Gemini')(page);
      await page.goto('/account');
      await expect(page.getByRole('link', { name: /Your key\s*Gemini/ })).toBeVisible();
      await loaded(page);
    },
  },
];
