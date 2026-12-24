// @vitest-environment jsdom
/**
 * /ipos on a phone (row 512, V5-058): the stat tiles sat three across and cut their figures, and the
 * tile labels, the card names and the drawer figures ended in an ellipsis. This reads the rendered
 * screen: no text under 12px, nothing cut short, tiles two across, every row a 44px target.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos' }));

import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos } from '@/lib/ipos';
import { todayHere } from '@/lib/today-here';

afterEach(cleanup);

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
/** Not drawn on a phone: `hidden`, with nothing that shows it again below 768px. */
function hiddenOnPhone(el: Element): boolean {
  for (let at: Element | null = el; at; at = at.parentElement) {
    const classes = classesOf(at);
    if (classes.includes('hidden') && !classes.some((cls) => /^sm:(block|flex|grid|inline|inline-flex|inline-block|table-cell)$/.test(cls))) return true;
  }
  return false;
}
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
/** The least height a row takes on a phone, in px, from the height class it carries (h-11 is 44px). */
function phoneHeight(el: Element): number {
  for (const cls of classesOf(el)) {
    if (/^(max-md:)?(min-h|h)-11$/.test(cls)) return 44;
    const px = cls.match(/^(?:max-md:)?(?:min-h|h)-\[(\d+)px\]$/);
    if (px) return Number(px[1]);
  }
  return 0;
}

const cutShort = (root: Element) =>
  [...root.querySelectorAll('*')]
    .filter((el) => !hiddenOnPhone(el) && classesOf(el).some((cls) => cls === 'truncate' || /^line-clamp-\d$/.test(cls)))
    .map((el) => el.textContent);
/** The table is the desktop view (`hidden md:block`); a phone gets the cards. */
// Each listing opens its own page, so a phone row is a link to it.
const phoneRows = (root: Element) => [...root.querySelectorAll('.md\\:hidden a[href^="/ipos/"]')];

describe('/ipos on a phone', () => {
  it.each(['sample', 'live'] as const)('%s: no text under 12px, and nothing but a ticker code can be cut', (source) => {
    const { container } = render(<IpoExplorer ipos={getIpos()} source={source} updatedAt="2026-12-09T00:00:00Z" />);
    expect(textUnder12(container)).toEqual([]);
    // The kit's row keeps a ticker code on one line. Every company name, day and figure still reads whole.
    const codes = new Set(getIpos().map((ipo) => ipo.symbol));
    expect(cutShort(container).filter((text) => !codes.has(text ?? ''))).toEqual([]);
  });

  it('shows the stat tiles two across, standing still with every figure in them', () => {
    const { container } = render(<IpoExplorer ipos={getIpos()} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    const tiles = container.querySelector('section.grid');
    expect(classesOf(tiles as Element)).toEqual(expect.arrayContaining(['grid-cols-2', 'md:grid-cols-4']));
    expect(classesOf(tiles as Element)).not.toContain('grid-cols-3');
    // Each tile rolled through its figures every 5 seconds, and a phone had no hover to hold one.
    for (const label of ['Tracked IPOs', 'Priced', 'Top 5 value', 'Upcoming', 'Next up', 'Biggest ahead']) {
      expect(within(tiles as HTMLElement).getByText(label).closest('[aria-hidden="true"], .invisible, .opacity-0'), label).toBeNull();
    }
  });

  it('makes every listing a row at least 44px tall, and the open listing reads whole', () => {
    const { container } = render(<IpoExplorer ipos={getIpos()} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    const notTargets = (list: Element[]) => list.filter((row) => phoneHeight(row) < 44).map((row) => row.textContent?.slice(0, 30));
    // Recent is what traded in the last 90 days: its first five, then every listing that has traded after Show all.
    // Upcoming holds what has not traded, priced deals included. Each list gets the same 44px check, and between them every listing is there.
    const windowStart = new Date(Date.parse(`${todayHere(new Date())}T12:00:00Z`) - 90 * 86_400_000).toISOString().slice(0, 10);
    const traded = getIpos().filter((i) => i.status === 'recent');
    const notTraded = getIpos().filter((i) => i.status !== 'recent');
    const showAll = (n: number) => { const more = screen.queryByRole('button', { name: `Show all ${n}` }); if (more) fireEvent.click(more); };
    const first = phoneRows(container);
    expect(first.length).toBe(Math.min(5, traded.filter((i) => i.ipoDate >= windowStart).length));
    expect(notTargets(first)).toEqual([]);
    showAll(traded.length);
    expect(phoneRows(container).length).toBe(traded.length);
    expect(notTargets(phoneRows(container))).toEqual([]);
    fireEvent.click(screen.getByRole('radio', { name: 'Upcoming' }));
    expect(phoneRows(container).length).toBe(Math.min(5, notTraded.length));
    showAll(notTraded.length);
    expect(phoneRows(container).length).toBe(notTraded.length);
    expect(notTargets(phoneRows(container))).toEqual([]);
    expect(traded.length + notTraded.length).toBe(getIpos().length);
    fireEvent.click(screen.getByRole('radio', { name: 'Recent' }));
    showAll(traded.length);
    // The open listing is its own page now: src/app/ipos/[symbol]/__tests__ reads it whole.
    for (const row of phoneRows(container)) expect(row.getAttribute('href')).toMatch(/^\/ipos\/[^/]+$/);
  });
});
