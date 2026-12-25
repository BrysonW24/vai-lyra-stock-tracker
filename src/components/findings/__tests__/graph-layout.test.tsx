// @vitest-environment jsdom
/**
 * The connections map as explore-graph.html draws it: the map with the selected name under it, a name opened
 * on its own screen with a row for each link, and the evidence behind a link in the drawer.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildInvestigationGraph, NODE_COLOR } from '@/lib/findings/graph';
import type { Entity, Finding } from '@/lib/findings/types';

let inv: string | null = null;
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/graph',
  useSearchParams: () => new URLSearchParams(inv ? { inv } : {}),
}));
// The rest of the module stays real: the kit's LogoTile reads logoLetters from it.
vi.mock('@/lib/ticker-logos', async (original) => ({ ...(await original<typeof import('@/lib/ticker-logos')>()), tickerLogoSources: () => [] }));

import { InvestigationGraph } from '@/components/findings/InvestigationGraph';

afterEach(() => { cleanup(); vi.restoreAllMocks(); inv = null; push.mockClear(); window.history.replaceState(null, '', '/graph'); });

/** The page's words: a line's last words are kept together with a no-break space. */
const words = (node: Element) => (node.textContent ?? '').replace(/\u00a0/g, ' ');
const graph = buildInvestigationGraph();
const selected = () => screen.getByRole('region', { name: 'Selected name' });
const onMap = (id: string) => document.querySelector(`svg g[data-node="${id}"]`)!;
const everyName = () => [...document.querySelectorAll('ul[aria-label="Every name on the map"] > li')];
/** What a tap put in the address. It is there at once: the router, which would ask the server first, is never used. */
const opens = () => {
  expect(push).not.toHaveBeenCalled();
  return decodeURIComponent(window.location.pathname + window.location.search);
};

/** One live finding: two companies on the same bottleneck. */
const company = (id: string, name: string): Entity => ({ id, type: 'company', name, ref: id });
const live: Finding = {
  id: 'f1', type: 'scanner_signal', title: 'f1', summary: '', state: 'Monitor', scores: { total: 50 }, whySurfaced: [],
  evidence: [{ id: 'e1', sourceType: 'filing', sourceName: 'SEC filing', eventDate: '2026-12-01', freshness: 'fresh', confidence: 'high', summary: 's', whyItMatters: 'w', whatItDoesNotProve: 'n', linkedEntityIds: ['AAA'] }],
  entities: [company('AAA', 'Alpha Co'), company('BBB', 'Beta Co'), { id: 'node:x', type: 'supply_chain_node', name: 'Bottleneck X' }],
  relationships: [
    { fromEntityId: 'AAA', toEntityId: 'node:x', relationshipType: 'supplies', confidence: 0.5, evidenceIds: ['e1'] },
    { fromEntityId: 'BBB', toEntityId: 'node:x', relationshipType: 'supplies', confidence: 0.5, evidenceIds: [] },
  ],
  risks: [], timeline: [], actions: [], createdAt: '2026-12-01T00:00:00Z',
};

describe('the map', () => {
  it('says it is an example, draws every name whole, and selects the most linked one', () => {
    render(<InvestigationGraph />);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Connections map']);
    expect(words(screen.getByRole('status'))).toContain('Example map.');
    expect(document.body.textContent).toContain('Drawn from example findings');
    expect(document.querySelectorAll('svg g[data-node]')).toHaveLength(graph.nodes.length);
    for (const node of graph.nodes) {
      const label = onMap(node.id).querySelector('text')!;
      expect([...label.querySelectorAll('tspan')].map((line) => line.textContent).join(' ')).toBe(node.name);
    }
    // XORB1 has three links in the example, more than any other name.
    expect(onMap('XORB1').getAttribute('aria-pressed')).toBe('true');
    expect(words(selected())).toContain('XORB1Example Orbital Co · Company');
    expect(words(selected())).toContain('Linked to 3: a theme, a bottleneck and an agency.');
  });

  // What each of these colours is, in both themes: graph-colours-576.test.ts.
  it("rings each name in its kind's own colour", () => {
    render(<InvestigationGraph />);
    const ring = (id: string) => onMap(id).querySelectorAll<SVGCircleElement>('circle')[1].style;
    for (const node of graph.nodes) expect([ring(node.id).stroke, ring(node.id).fill], node.name).toEqual([NODE_COLOR[node.type], NODE_COLOR[node.type]]);
  });

  it('puts a tapped name under the map, by touch or by keyboard, and its row opens it', () => {
    render(<InvestigationGraph />);
    fireEvent.click(onMap('theme:ai-voice'));
    expect(words(selected())).toContain('AI voice infrastructure');
    expect(words(selected())).toContain('Linked to 1 company.');
    expect(opens()).toBe('/graph');
    fireEvent.keyDown(onMap('XVOX1'), { key: 'Enter' });
    expect(words(selected())).toContain('XVOX1Example Voice Systems');
    fireEvent.click(within(selected()).getByRole('button'));
    expect(opens()).toBe('/graph?inv=company:XVOX1');
  });

  it('has a chip for each kind, which fades the others and selects within it', () => {
    render(<InvestigationGraph />);
    const chips = within(screen.getByRole('group', { name: 'Show names by kind' }));
    expect(chips.getAllByRole('button').map((chip) => chip.textContent)).toEqual([`All ${graph.nodes.length}`, 'Companies', 'Themes', 'Bottlenecks', 'Agencies']);
    fireEvent.click(chips.getByText('Agencies'));
    // Only the ring fades: the card's colour under it stays solid, so no line shows through, and the name can be read.
    const [ground, ring] = [...onMap('XORB1').querySelectorAll('circle')];
    expect(ground.getAttribute('opacity')).toBeNull();
    expect(ring.getAttribute('opacity')).toBe('0.35');
    expect(onMap('XORB1').getAttribute('opacity')).toBeNull();
    expect(onMap('XORB1').querySelector('text')!.getAttribute('class')).toContain('fill-ink-3');
    expect(onMap('agency:example-defence').querySelectorAll('circle')[1].getAttribute('opacity')).toBe('1');
    expect(words(selected())).toContain('Agency');
    expect(everyName()).toHaveLength(1);
    // One kind of link: its number is said once.
    fireEvent.click(chips.getByText('Bottlenecks'));
    expect(words(selected())).toContain('Linked to 2 companies.');
  });

  it('keeps every name in words, one tap deeper, and shows no id', () => {
    render(<InvestigationGraph />);
    expect(everyName()).toHaveLength(graph.nodes.length);
    const text = everyName().map(words);
    for (const node of graph.nodes) expect(text.some((row) => row.startsWith(node.name))).toBe(true);
    expect(text[0]).toContain('Example Orbital Co (XORB1)Company. Linked to ');
    for (const node of graph.nodes) if (node.type !== 'company') expect(document.body.textContent).not.toContain(node.id);
    fireEvent.click(everyName()[0].querySelector('button')!);
    expect(opens()).toBe('/graph?inv=company:XORB1');
  });
});

describe('a name opened', () => {
  it('heads the page with the name, counts its links by kind, and says who shares each', () => {
    inv = 'company:XORB1';
    render(<InvestigationGraph />);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Example Orbital Co']);
    expect(document.body.textContent).toContain('XORB1 · Company');
    expect(screen.getByText('A theme, a bottleneck and an agency')).toBeTruthy();
    expect(document.querySelector('svg g[data-node]')).toBeNull();
    const rows = within(screen.getByRole('region', { name: 'What Example Orbital Co links to' })).getAllByRole('button');
    // The rows come in the order the count's line says them.
    expect(rows.map((row) => words(row).match(/Theme|Bottleneck|Agency/)?.[0])).toEqual(['Theme', 'Bottleneck', 'Agency']);
    expect(words(rows[1])).toContain('Bottleneck · shared with Example Imaging Co');
    // Its ticker is made up, so there is no page to open.
    expect(screen.queryByText('Open XORB1')).toBeNull();
    fireEvent.click(rows[0]);
    expect(opens()).toMatch(/^\/graph\?inv=company:XORB1~/);
    fireEvent.click(screen.getByLabelText('Back'));
    expect(opens()).toBe('/graph');
  });

  it('keeps what Lyra holds on the name, and its evidence, in closed rows', () => {
    inv = 'company:XORB1';
    render(<InvestigationGraph />);
    const more = screen.getByRole('region', { name: 'More about Example Orbital Co' });
    const folds = [...more.querySelectorAll('details')];
    expect(folds.map((fold) => fold.open)).toEqual([false, false]);
    expect(more.textContent).toContain('A made-up small-cap earth-observation');
    fireEvent.click(within(more).getByText('Example federal award record'));
    expect(opens()).toBe('/graph?inv=company:XORB1~evidence:ev-xorb1-contract');
  });

  it('opens a link in the drawer over the name, and closing it returns to the name', () => {
    inv = 'company:XORB1~supply_chain_node:node:earth-observation';
    render(<InvestigationGraph />);
    const drawer = document.querySelector('[role=dialog]')!;
    expect(drawer.textContent).toContain('Earth observation analytics');
    // A shared link can open both at once: the focus is in the drawer, not on the page behind it.
    expect(drawer.contains(document.activeElement)).toBe(true);
    expect(drawer.textContent).toContain('Example federal award record');
    fireEvent.click([...drawer.querySelectorAll('button')].find((button) => button.textContent === 'Close')!);
    expect(opens()).toBe('/graph?inv=company:XORB1');
  });
});

describe('the top of the page', () => {
  it('is where a name opens and where its Back returns, and a link opened over it moves nothing', () => {
    const scrolled = vi.fn();
    document.documentElement.scrollTo = scrolled;
    const page = render(<InvestigationGraph />);
    const follow = () => {
      inv = new URLSearchParams(window.location.search).get('inv');
      page.rerender(<InvestigationGraph />);
    };
    fireEvent.click(within(selected()).getByRole('button'));
    expect(scrolled).not.toHaveBeenCalled();
    follow();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Example Orbital Co');
    // At once, not sliding: the page's own scrolling is smooth.
    expect(scrolled.mock.calls).toEqual([[{ top: 0, behavior: 'instant' }]]);

    fireEvent.click(within(screen.getByRole('region', { name: 'What Example Orbital Co links to' })).getAllByRole('button')[0]);
    follow();
    expect(document.querySelector('[role=dialog]')).not.toBeNull();
    expect(scrolled).toHaveBeenCalledTimes(1);
    fireEvent.click([...document.querySelectorAll('[role=dialog] button')].find((button) => button.textContent === 'Close')!);
    follow();
    fireEvent.click(screen.getByLabelText('Back'));
    follow();
    expect(document.querySelector('svg g[data-node]')).not.toBeNull();
    expect(scrolled).toHaveBeenCalledTimes(2);
  });
});

describe('live findings', () => {
  it('draws them without the example notice, with each company\u2019s industry, and opens its page on a tap', () => {
    const page = render(<InvestigationGraph findings={[live]} industries={{ AAA: 'Semiconductors' }} />);
    expect(screen.queryByText('Example map.')).toBeNull();
    expect(document.body.textContent).toContain('Drawn from your findings');
    page.unmount();
    inv = 'company:AAA';
    render(<InvestigationGraph findings={[live]} industries={{ AAA: 'Semiconductors' }} />);
    expect(document.body.textContent).toContain('AAA · Semiconductors');
    fireEvent.click(screen.getByRole('button', { name: 'Open AAA' }));
    expect(push.mock.calls).toEqual([['/tickers/AAA']]);
  });
});
