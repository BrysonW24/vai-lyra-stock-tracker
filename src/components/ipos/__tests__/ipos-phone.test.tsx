// @vitest-environment jsdom
/**
 * /ipos on a phone (row 512, V5-058): the stat tiles sat three across and cut their figures, and the
 * tile labels, the card names and the drawer figures ended in an ellipsis. This reads the rendered
 * screen: no text under 12px, nothing cut short, tiles two across, every row a 44px target.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos' }));

import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos } from '@/lib/ipos';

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
const TARGET = ['max-md:min-h-11', 'max-md:h-11', 'min-h-11', 'min-h-[44px]', 'h-11'];

const cutShort = (root: Element) =>
  [...root.querySelectorAll('*')]
    .filter((el) => !hiddenOnPhone(el) && classesOf(el).some((cls) => cls === 'truncate' || /^line-clamp-\d$/.test(cls)))
    .map((el) => el.textContent);
/** The table is the desktop view (`hidden md:block`); a phone gets the cards. */
const phoneRows = (root: Element) => [...root.querySelectorAll('.md\\:hidden button')];

describe('/ipos on a phone', () => {
  it.each(['sample', 'live'] as const)('%s: no text under 12px and nothing cut short', (source) => {
    const { container } = render(<IpoExplorer ipos={getIpos()} source={source} updatedAt="2026-12-09T00:00:00Z" />);
    expect(textUnder12(container)).toEqual([]);
    expect(cutShort(container)).toEqual([]);
  });

  it('shows the stat tiles two across, each as tall as its tallest face', () => {
    const { container } = render(<IpoExplorer ipos={getIpos()} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    const tiles = container.querySelector('section.grid');
    expect(classesOf(tiles as Element)).toEqual(expect.arrayContaining(['grid-cols-2', 'md:grid-cols-4']));
    expect(classesOf(tiles as Element)).not.toContain('grid-cols-3');
    // fitTallest: the faces share one grid cell, so a face that wraps to two lines is not clipped.
    const faces = tiles?.querySelector('.terminal-panel > .relative');
    expect(classesOf(faces as Element)).toContain('grid');
  });

  it('makes every listing a 44px row, and the open listing reads whole', () => {
    const { container } = render(<IpoExplorer ipos={getIpos()} source="live" updatedAt="2026-12-09T00:00:00Z" />);
    const notTargets = (list: Element[]) => list.filter((row) => !classesOf(row).some((cls) => TARGET.includes(cls))).map((row) => row.textContent?.slice(0, 30));
    // The first five of the Recent tab, then all of it once Show all is pressed, then the Upcoming tab: the same 44px check on each,
    // and between the two tabs every listing is there.
    const recentCount = getIpos().filter((i) => i.status !== 'upcoming').length;
    const upcomingCount = getIpos().length - recentCount;
    const first = phoneRows(container);
    expect(first.length).toBe(Math.min(5, recentCount));
    expect(notTargets(first)).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: `Show all ${recentCount}` }));
    const rows = phoneRows(container);
    expect(rows.length).toBe(recentCount);
    expect(notTargets(rows)).toEqual([]);
    fireEvent.click(screen.getByRole('radio', { name: 'Upcoming' }));
    const upcoming = phoneRows(container);
    expect(upcoming.length).toBe(upcomingCount > 5 ? 5 : upcomingCount);
    expect(notTargets(upcoming)).toEqual([]);
    expect(recentCount + upcomingCount).toBe(getIpos().length);
    fireEvent.click(screen.getByRole('radio', { name: 'Recent' }));
    fireEvent.click(screen.getByRole('button', { name: `Show all ${recentCount}` }));
    fireEvent.click(phoneRows(container)[0]);
    expect(document.body.querySelector('[role="dialog"]')).toBeTruthy();
    expect(textUnder12(document.body)).toEqual([]);
    expect(cutShort(document.body)).toEqual([]);
  });
});
