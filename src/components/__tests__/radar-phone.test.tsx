// @vitest-environment jsdom
/**
 * The radar on a phone (row 430): a row carries the status, the score and its change, with nothing
 * cut short; every filter is big enough to tap and says in one line what it keeps.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignalTable } from '@/components/SignalTable';
import { demoDashboardData } from '@/lib/demo-data';
import { formatCurrency } from '@/lib/format';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';
import { byScoreDesc } from '@/lib/score-words';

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
    const top = [...signals].sort(byScoreDesc)[0];
    const row = phoneRows(container)[0];
    expect(row.textContent).toContain(top.symbol);
    expect(row.textContent).toContain(top.companyName);
    expect(row.textContent).toContain(`Score ${top.score}`);
    expect(row.textContent).toMatch(/Change [+-]?\d+ pts/);
    // The old row squeezed price, RSI, histogram and volume into one line that was cut with an ellipsis.
    for (const words of ['RSI', 'Hist', 'Vol']) expect(row.textContent).not.toContain(words);
  });

  it('puts the price beside the company name, 12px, where only the name may be cut', () => {
    const { container } = render(<SignalTable signals={signals} />);
    const rows = phoneRows(container);
    const sorted = [...signals].sort(byScoreDesc);
    rows.slice(0, 3).forEach((row, at) => {
      const price = row.querySelector('[data-price]') as HTMLElement;
      expect(price.textContent).toContain(`Price ${formatCurrency(sorted[at].close)}`);
      expect(within(price).getByTestId('price-as-of').textContent).toMatch(/as of/);
      expect(price.hasAttribute('data-price')).toBe(true);
      expect(classesOf(price)).toContain('shrink-0');
      expect(classesOf(price)).not.toContain('truncate');
      const line = price.parentElement as HTMLElement;
      expect(classesOf(line)).toContain('text-xs');
      expect(line.textContent).toContain(sorted[at].companyName);
      expect(classesOf(line.querySelector('.truncate') as Element)).toContain('min-w-0');
      expect(line.querySelector('.truncate')?.textContent).toBe(sorted[at].companyName);
    });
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
  it('keeps forming engine setups separate from names the reader saved', () => {
    const forming = signals.find((signal) => signal.status === 'watchlist_setup')!;
    const saved = signals.find((signal) => signal.status === 'strong_setup')!;
    const { container } = render(<SignalTable signals={[forming, saved]} watchlistSymbols={[saved.symbol]} />);
    const filters = within(screen.getByRole('group', { name: 'Filter the radar on a phone' }));

    fireEvent.click(filters.getByRole('button', { name: 'Forming' }));
    expect(phoneRows(container).map((row) => row.textContent)).toEqual([expect.stringContaining(forming.symbol)]);
    expect(container.querySelector('[data-filter-gloss]')?.textContent).toContain('not names you saved');

    fireEvent.click(filters.getByRole('button', { name: 'Your list' }));
    expect(phoneRows(container).map((row) => row.textContent)).toEqual([expect.stringContaining(saved.symbol)]);
    expect(within(screen.getByRole('group', { name: 'Filter the radar' })).getByRole('button', { name: 'Your list' }).getAttribute('title')).toContain('Only the names you saved');
  });

  it('open behind one filter control, with 44px choices and no sideways strip', () => {
    render(<SignalTable signals={signals} />);
    const disclosure = document.querySelector('[data-mobile-filters]') as HTMLDetailsElement;
    expect(disclosure.querySelector('summary')?.textContent).toContain('Filter: All');
    expect(classesOf(disclosure.querySelector('div[role="group"]') as Element)).toContain('grid-cols-2');
    const chips = within(screen.getByRole('group', { name: 'Filter the radar on a phone' })).getAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual(['All', 'Strong', 'Forming', 'Your list', 'Portfolio', 'Weakening', 'RSI < 50', 'Hist Rising', 'Near 60D Low', 'Above 200MA', 'Delta > 8']);
    for (const chip of chips) {
      expect(classesOf(chip)).toContain('min-h-11');
    }
    expect(chips.filter((chip) => chip.getAttribute('aria-pressed') === 'true').map((chip) => chip.textContent)).toEqual(['All']);
  });

  it('say in one line what the chosen filter keeps, and the rows match that line', () => {
    const { container } = render(<SignalTable signals={signals} />);
    const gloss = () => container.querySelector('[data-filter-gloss]')?.textContent;
    expect(gloss()).toBe('All: Every name Lyra scans.');

    fireEvent.click(within(screen.getByRole('group', { name: 'Filter the radar on a phone' })).getByRole('button', { name: 'Near 60D Low' }));
    expect(gloss()).toBe('Near 60D Low: Names priced within 10% of their 60-period low.');
    expect(phoneRows(container).length).toBe(Math.min(12, signals.filter((signal) => signal.distanceFromLow <= 10).length));

    fireEvent.click(within(screen.getByRole('group', { name: 'Filter the radar on a phone' })).getByRole('button', { name: 'Delta > 8' }));
    expect(gloss()).toBe('Delta > 8: Names whose score rose by more than 8 points since the last scan.');
    expect(phoneRows(container).length).toBe(Math.min(12, signals.filter((signal) => (signal.scoreDelta ?? 0) > 8).length));

    for (const chip of within(screen.getByRole('group', { name: 'Filter the radar on a phone' })).getAllByRole('button')) {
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

  it('keep the explanation line whatever the Compact switch says, and save nothing a phone could get stuck on', () => {
    const { container } = render(<SignalTable signals={signals} />);
    const before = window.localStorage.length;
    fireEvent.click(screen.getByRole('button', { name: /Compact|Comfort/ }));
    expect(screen.getByRole('button', { name: /Comfort/ })).toBeTruthy();
    expect(container.querySelector('[data-filter-gloss]')?.textContent).toBeTruthy();
    expect(window.localStorage.length).toBe(before);
  });
});

/** Font size in px on a phone, from the size classes an element carries. The page font is 15px. */
const SIZES: Record<string, number> = { xs: 12, sm: 13.125, base: 15, lg: 16.875, xl: 18.75, '2xl': 22.5 };
function phoneSize(el: Element): number | null {
  const classes = classesOf(el);
  const phone = classes.map((cls) => cls.match(/^max-md:text-(xs|sm|base|lg|xl|2xl)$/)).find(Boolean);
  if (phone) return SIZES[phone[1]];
  for (const cls of classes) {
    const px = cls.match(/^text-\[(\d+(?:\.\d+)?)px\]$/);
    if (px) return Number(px[1]);
    const named = cls.match(/^text-(xs|sm|base|lg|xl|2xl)$/);
    if (named) return SIZES[named[1]];
  }
  return null;
}
/** Not drawn on a phone: `hidden`, with nothing that shows it again below 768px. */
function hiddenOnPhone(el: Element): boolean {
  for (let at: Element | null = el; at; at = at.parentElement) {
    const classes = classesOf(at);
    if (classes.includes('hidden') && !classes.some((cls) => /^sm:(block|flex|grid|inline|inline-flex|inline-block|table-cell)$/.test(cls))) return true;
  }
  return false;
}
/** Every piece of text under `root` that would paint under 12px on a phone, as "words (size)". */
function textUnder12(root: Element): string[] {
  const small: string[] = [];
  for (const el of root.querySelectorAll('*')) {
    const words = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent?.trim() ?? '').join(' ').trim();
    if (!words || hiddenOnPhone(el)) continue;
    let size: number | null = null;
    for (let at: Element | null = el; at && size === null; at = at.parentElement) size = phoneSize(at);
    if (size !== null && size < 12) small.push(`${words} (${size}px)`);
  }
  return small;
}

describe('radar text on a phone', () => {
  it('has no text under 12px in the list, the filters or the header', () => {
    const { container } = render(<SignalTable signals={signals} />);
    expect(textUnder12(container)).toEqual([]);
    // The radar does carry the small labels this is about, so an empty list is not an empty page.
    expect(container.querySelectorAll('[class*="max-md:text-xs"]').length).toBeGreaterThan(0);
  });

  it('has no text under 12px in the detail that opens from a row', () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: false })));
    const { container } = render(<SignalTable signals={signals} />);
    const top = [...signals].sort(byScoreDesc)[0];
    fireEvent.click(phoneRows(container)[0]);
    // The drawer is open: its title is the name that was tapped.
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(top.symbol);
    expect(textUnder12(document.body)).toEqual([]);
    expect(document.querySelectorAll('[role="dialog"] [class*="max-md:text-xs"]').length).toBeGreaterThan(5);
    vi.unstubAllGlobals();
  });
});

