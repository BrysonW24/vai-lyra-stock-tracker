// @vitest-environment jsdom
/** /economy/<figure>: one figure as its own page, with one heading that says what the tab says. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ read: vi.fn(), shell: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/lib/economy/live', () => ({ getEconomyRead: mocks.read }));
vi.mock('@/components/AppShell', () => ({
  AppShell: ({ children, pageFigures }: { children: ReactNode; pageFigures?: boolean }) => {
    mocks.shell(pageFigures);
    return <main>{children}</main>;
  },
}));

import EconomyPage from '../page';
import FigurePage, { metadata } from './page';
import { JUNE_2026 } from '@/lib/economy/__tests__/fixtures';
import { readEconomy } from '@/lib/economy/read';

afterEach(cleanup);

it('opens a figure the read has, with its charts read, and one heading that says what the tab says', async () => {
  mocks.read.mockResolvedValue(readEconomy(JUNE_2026));
  render(await FigurePage({ params: Promise.resolve({ figure: 'cpi' }) }));
  expect(mocks.read).toHaveBeenCalledWith({ charts: true, kept: true });
  expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([metadata.title]);
  expect(screen.getByText('Inflation · year to Sep 2026')).toBeTruthy();
});

it('is not a page for an id no figure has, and says so when nothing could be fetched at all', async () => {
  mocks.read.mockResolvedValue(readEconomy(JUNE_2026));
  await expect(FigurePage({ params: Promise.resolve({ figure: 'noSuchFigure' }) })).rejects.toThrow('NEXT_NOT_FOUND');
  mocks.read.mockResolvedValue(readEconomy([]));
  render(await FigurePage({ params: Promise.resolve({ figure: 'noSuchFigure' }) }));
  expect(screen.getByText('No official figures available')).toBeTruthy();
});

it('tells Ask whether the page has figures, for its source line, on both economy pages', async () => {
  const told = async (read: ReturnType<typeof readEconomy>, page: 'all' | string) => {
    mocks.read.mockResolvedValue(read);
    render(page === 'all' ? await EconomyPage() : await FigurePage({ params: Promise.resolve({ figure: page }) }));
    return mocks.shell.mock.lastCall?.[0];
  };
  expect(await told(readEconomy(JUNE_2026), 'all')).toBe(true);
  expect(await told(readEconomy(JUNE_2026), 'cpi')).toBe(true);
  expect(await told(readEconomy([]), 'all')).toBe(false);
  expect(await told(readEconomy([]), 'cpi')).toBe(false);
});
