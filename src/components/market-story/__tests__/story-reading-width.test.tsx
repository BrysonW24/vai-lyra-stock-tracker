// @vitest-environment jsdom
/**
 * /story at laptop width: the cards sit in a reading column, as on Watchlist and Saved, instead of
 * running the full 1280 (the walk on 17 Dec).
 */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/story', useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/lib/data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data')>()),
  getDashboardData: async () => ({ mode: 'demo' }),
}));
vi.mock('@/components/market-story/MarketStoryCard', () => ({ MarketStoryCard: () => <section aria-label="What moved" /> }));

afterEach(cleanup);

describe('/story reading width', () => {
  it('holds the header and the cards in one centred reading column', async () => {
    const { default: StoryPage } = await import('@/app/story/page');
    render(<>{await StoryPage()}</>);
    const column = screen.getByRole('heading', { level: 1 }).closest('.max-w-3xl');
    expect(column?.className).toContain('mx-auto');
    expect(column?.contains(screen.getByRole('region', { name: 'What moved' }))).toBe(true);
  });
});
