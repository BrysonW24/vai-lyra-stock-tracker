// @vitest-environment jsdom
/**
 * Audit V4-151 (row 464): Home is one column on a phone and two from 1100px. since the widget Home Home is a
 * frame of widgets, so the columns are the frame's: a card takes one, a tape takes both.
 */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { HomeFrame } from './home-widgets';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('next/link', () => ({ default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

const view = () =>
  render(
    <HomeFrame
      data={{ ...demoDashboardData, mode: 'solo', generatedFrom: 'demo', portfolio: [], watchlist: [] }}
      governmentBacked={0}
      leadingThemes={[]}
      setupStatus={{ signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false }}
      economySlot={<section data-testid="economy">economy</section>}
    />,
  );

describe('Home columns', () => {
  it('draws the tape, then the book, what moved it and the names you watch, each in its own cell', () => {
    const { container } = view();
    const cells = [...container.querySelectorAll('[data-home-widgets] > [data-widget]')].map((cell) => cell.getAttribute('data-widget'));
    // What moved your portfolio sits straight under the book (home-v3.html); its cell is empty, and hidden, until two holdings have a move.
    expect(cells.slice(0, 4)).toEqual(['markets-tape', 'book', 'moved', 'watching']);
    expect(container.querySelector('[data-widget="book"]')?.textContent).toContain('Your book');
    expect(container.querySelector('[data-widget="watching"]')?.textContent).toContain('Names you watch');
    expect(screen.getByText('Coming up')).toBeTruthy();
  });

  it('stays one column below 1100px and widens only from there, with a tape across both', () => {
    const { container } = view();
    const grid = container.querySelector('[data-home-widgets]') as HTMLElement;
    expect(grid.className).toMatch(/(^|\s)grid-cols-1/);
    expect(grid.className).toMatch(/min-\[1100px\]:grid-cols-2/);
    expect(grid.className).not.toMatch(/(^|\s)grid-cols-2/);
    expect(container.querySelector('[data-widget="markets-tape"]')?.className).toMatch(/min-\[1100px\]:col-span-2/);
    expect(container.querySelector('[data-widget="book"]')?.className).not.toMatch(/col-span-2/);
  });
});
