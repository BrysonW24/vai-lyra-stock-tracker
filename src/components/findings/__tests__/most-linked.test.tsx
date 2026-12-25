// @vitest-environment jsdom
/** The finding that leads the Connections map: the most linked name, above the chips and the map. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/graph',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/ticker-logos', async (original) => ({ ...(await original<typeof import('@/lib/ticker-logos')>()), tickerLogoSources: () => [] }));

import { InvestigationGraph, newestFindingDay } from '@/components/findings/InvestigationGraph';
import type { Finding } from '@/lib/findings/types';
import { MostLinked, mostLinked } from '@/components/findings/MostLinked';
import { buildInvestigationGraph } from '@/lib/findings/graph';
import { linkedTo } from '@/lib/findings/map-layout';

afterEach(cleanup);
const card = () => document.querySelector('[data-most-linked]');
const words = (node: Element | null) => (node?.textContent ?? '').replace(/\u00a0/g, ' ');

describe('the most linked name', () => {
  it('is the first name with the highest count, and says how many share it', () => {
    expect(mostLinked([{ name: 'A', links: 3 }, { name: 'B', links: 1 }])).toEqual({ name: 'A', links: 3, tied: 1, names: 2 });
    expect(mostLinked([{ name: 'A', links: 2 }, { name: 'B', links: 2 }, { name: 'C', links: 0 }])).toEqual({ name: 'A', links: 2, tied: 2, names: 3 });
    expect(mostLinked([])).toEqual({ name: '', links: 0, tied: 0, names: 0 });
  });

  it('says the count, the name and how many names are on the map', () => {
    render(<MostLinked name="Orbital Co" links={3} tied={1} names={9} example={false} />);
    expect(words(card())).toContain('Most linked name');
    expect(words(card())).toContain('3');
    expect(words(card())).toContain('links');
    expect(words(card())).toContain('Orbital Co · of 9 names on the map');
    expect(words(card())).not.toContain('example');
  });

  it('says a tie, one link in the singular, and that an example is an example', () => {
    render(<MostLinked name="Orbital Co" links={1} tied={2} names={2} example />);
    expect(words(card())).toContain('Most linked name, in the example');
    expect(words(card())).toContain('link');
    expect(words(card())).not.toContain('links');
    expect(words(card())).toContain('2 names tied, Orbital Co first · of 2 names on the map');
  });

  it('says the day of the newest finding counted, and no day on the example', () => {
    const { unmount } = render(<MostLinked name="Orbital Co" links={3} tied={1} names={9} example={false} newest="12 Dec" />);
    expect(words(card())).toContain('of 9 names on the map · Newest finding 12 Dec');
    unmount();
    render(<MostLinked name="Orbital Co" links={3} tied={1} names={9} example newest="12 Dec" />);
    expect(words(card())).not.toContain('Newest finding');
  });

  it('takes that day from the newest finding, on the reader Sydney day', () => {
    const at = (createdAt: string) => ({ createdAt }) as Finding;
    // 2pm UTC on the 11th is the 12th in Sydney, whatever zone the machine keeps.
    expect(newestFindingDay([at('2026-12-09T02:00:00Z'), at('2026-12-11T14:00:00Z')])).toBe('12 Dec');
    expect(newestFindingDay([])).toBeNull();
    expect(newestFindingDay([at('not a time')])).toBeNull();
  });

  it('draws nothing when no name has a link', () => {
    render(<MostLinked name="Orbital Co" links={0} tied={1} names={1} example={false} />);
    expect(card()).toBeNull();
  });
});

describe('the Connections map', () => {
  it('opens on the finding, then the chips, then the map, so the chips never move when the map is drawn again', () => {
    render(<InvestigationGraph />);
    const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const map = document.querySelector('svg g[data-node]')!;
    const chips = screen.getByRole('group', { name: 'Show names by kind' });
    expect(before(card()!, chips)).toBe(true);
    expect(before(chips, map)).toBe(true);
    expect(before(map, screen.getByRole('region', { name: 'Selected name' }))).toBe(true);
  });

  it('counts links as the page counts them, on the example map and marked as an example', () => {
    render(<InvestigationGraph />);
    const graph = buildInvestigationGraph();
    const most = Math.max(...graph.nodes.map((node) => linkedTo(node.id, graph.nodes, graph.edges).length));
    expect(words(card())).toContain('in the example');
    expect(words(card())).toContain(`of ${graph.nodes.length} names on the map`);
    expect(card()?.querySelector('.font-mono')?.textContent).toBe(String(most));
  });
});
