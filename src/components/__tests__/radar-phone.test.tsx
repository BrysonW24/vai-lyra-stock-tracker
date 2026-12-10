// @vitest-environment jsdom
/**
 * The radar on a phone (row 430): a row carries the status, the score and its change, with nothing
 * cut short; every filter is big enough to tap and says in one line what it keeps.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignalTable } from '@/components/SignalTable';
import { demoDashboardData } from '@/lib/demo-data';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  installMemoryStorage();
});
afterEach(cleanup);

const signals = demoDashboardData.signals;
const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
const phoneRows = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-view="list"] button')].filter((row) => !row.textContent?.startsWith('Show ')) as HTMLElement[];

describe('a radar row on a phone', () => {
  it('shows the status, the score and its change in points, and leaves the rest for the tap', () => {
    const { container } = render(<SignalTable signals={signals} />);
    const top = [...signals].sort((a, b) => b.score - a.score)[0];
    const row = phoneRows(container)[0];
    expect(row.textContent).toContain(top.symbol);
    expect(row.textContent).toContain(top.companyName);
    expect(row.textContent).toContain(`Score ${top.score}`);
    expect(row.textContent).toMatch(/Change [+-]?\d+ pts/);
    // The old row squeezed price, RSI, histogram and volume into one line that was cut with an ellipsis.
    for (const words of ['RSI', 'Hist', 'Vol', '$']) expect(row.textContent).not.toContain(words);
  });

  it('is a full-height tap target and cuts no figure short', () => {
    const { container } = render(<SignalTable signals={signals} />);
    for (const row of phoneRows(container)) {
      expect(classesOf(row)).toContain('min-h-11');
      const cut = [...row.querySelectorAll('.truncate')].map((el) => el.textContent);
      // Only the company name may be shortened.
      expect(cut.every((text) => signals.some((signal) => signal.companyName === text))).toBe(true);
    }
  });

  it('says what the two numbers are, above the rows', () => {
    const { container } = render(<SignalTable signals={signals} />);
    expect(within(container.querySelector('[data-view="list"]') as HTMLElement).getByText(/Score out of 100, with its change in points since the last scan/)).toBeTruthy();
  });
});

describe('the radar filters on a phone', () => {
  it('are 44px tap targets that say which one is on', () => {
    render(<SignalTable signals={signals} />);
    const chips = within(screen.getByRole('group', { name: 'Filter the radar' })).getAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual(['All', 'Strong', 'Watchlist', 'Portfolio', 'Weakening', 'RSI < 50', 'Hist Rising', 'Near 60D Low', 'Above 200MA', 'Delta > 8']);
    for (const chip of chips) {
      expect(classesOf(chip)).toContain('max-md:min-h-11');
      expect(classesOf(chip)).toContain('max-md:min-w-11');
    }
    expect(chips.filter((chip) => chip.getAttribute('aria-pressed') === 'true').map((chip) => chip.textContent)).toEqual(['All']);
  });

  it('say in one line what the chosen filter keeps, and the rows match that line', () => {
    const { container } = render(<SignalTable signals={signals} />);
    const gloss = () => container.querySelector('[data-filter-gloss]')?.textContent;
    expect(gloss()).toBe('All: Every name Lyra scans.');

    fireEvent.click(screen.getByRole('button', { name: 'Near 60D Low' }));
    expect(gloss()).toBe('Near 60D Low: Names priced within 10% of their 60-period low.');
    expect(phoneRows(container).length).toBe(Math.min(12, signals.filter((signal) => signal.distanceFromLow <= 10).length));

    fireEvent.click(screen.getByRole('button', { name: 'Delta > 8' }));
    expect(gloss()).toBe('Delta > 8: Names whose score rose by more than 8 points since the last scan.');
    expect(phoneRows(container).length).toBe(Math.min(12, signals.filter((signal) => signal.scoreDelta > 8).length));

    for (const chip of within(screen.getByRole('group', { name: 'Filter the radar' })).getAllByRole('button')) {
      fireEvent.click(chip);
      expect(gloss()?.startsWith(`${chip.textContent}: `)).toBe(true);
      expect((gloss() ?? '').length).toBeGreaterThan(`${chip.textContent}: `.length + 10);
    }
  });

  it('leave the Compact switch to the table, where it does something', () => {
    render(<SignalTable signals={signals} />);
    const compact = screen.getByRole('button', { name: /Compact|Comfort/ });
    expect(classesOf(compact)).toContain('hidden');
    expect(classesOf(compact)).toContain('md:flex');
  });
});
