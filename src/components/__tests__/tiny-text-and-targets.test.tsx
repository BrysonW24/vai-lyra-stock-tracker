// @vitest-environment jsdom
/**
 * Walk rows 367 and 368. The readability floor lifts class-sized text, but an inline style or an
 * SVG attribute beats it, so those must be drawn at the minimum. Controls under 28px on a phone
 * came from bare links and from the 24px tick box floor.
 *
 * Every test here renders the component and reads the drawn nodes. The tick box size is a
 * stylesheet rule for touch screens that jsdom cannot apply, so it is measured in a real browser in
 * tests/e2e/phone-touch.e2e.ts.
 */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/findings',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/ticker-logos', () => ({ tickerLogoSources: () => [] }));
import { CatalystCountdown } from '@/components/CatalystCountdown';
import { TickerLogo } from '@/components/TickerLogo';
import { BriefingView } from '@/components/briefing/BriefingView';
import { InvestigationGraph, wrapLabel } from '@/components/findings/InvestigationGraph';
import { buildInvestigationGraph } from '@/lib/findings/graph';

afterEach(cleanup);

describe('the fallback logo badge', () => {
  // Ruling on #433: the letter paints at half the badge, and is drawn only where that is 12px or
  // more. #415's aria-hidden badge stays exactly as it is.
  it.each([12, 13, 14, 16, 18, 20, 22])('draws no letter in a %ipx badge (it would paint under 12px), and stays hidden from screen readers', (size) => {
    const { container } = render(<TickerLogo symbol="NVDA" size={size} />);
    const badge = container.firstElementChild as HTMLElement;
    expect(container.textContent).toBe('');
    expect(badge.getAttribute('aria-hidden')).toBe('true');
    expect(badge.getAttribute('aria-label')).toBeNull();
  });

  it.each([24, 26, 40])('keeps the letter in a %ipx badge, painted at 12px or more, still hidden from screen readers', (size) => {
    const { container } = render(<TickerLogo symbol="NVDA" size={size} />);
    const badge = container.firstElementChild as HTMLElement;
    expect(container.textContent).toBe('N');
    expect(parseFloat(badge.style.fontSize)).toBeGreaterThanOrEqual(12);
    expect(badge.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('sizes the floor cannot lift', () => {
  it('draws no graph label under 11px', () => {
    const { container } = render(<InvestigationGraph />);
    const sizes = Array.from(container.querySelectorAll('svg text')).map((label) => parseFloat((label as SVGTextElement).style.fontSize));
    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes.every((size) => Number.isFinite(size))).toBe(true);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11);
  });

  it('fits the drawing to its card and sizes the type so a label still paints at 11px', () => {
    // A card 500px wide: the 760-unit drawing is fitted to it, so one unit paints at 500/760 of a pixel.
    const fitted = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 500, height: 500, top: 0, left: 0, right: 500, bottom: 500, x: 0, y: 0, toJSON: () => ({}) });
    const { container } = render(<InvestigationGraph />);
    fitted.mockRestore();
    const svg = container.querySelector('svg[aria-label="Investigation relationship graph"]')!;
    const units = Number(svg.getAttribute('viewBox')!.split(' ')[2]);
    const sizes = Array.from(svg.querySelectorAll('text')).map((label) => parseFloat((label as SVGTextElement).style.fontSize));
    expect(sizes.length).toBeGreaterThan(0);
    for (const size of sizes) expect((size * 500) / units).toBeGreaterThanOrEqual(11);
    // Nothing forces the drawing wider than its card, and the card is not a sideways scroller.
    expect(Array.from(svg.classList).some((name) => name.includes('min-w-'))).toBe(false);
    expect(svg.classList.contains('w-full')).toBe(true);
    expect(svg.parentElement!.classList.contains('overflow-x-auto')).toBe(false);
  });
});

describe('the investigation map on a phone (row 563)', () => {
  const graph = buildInvestigationGraph();

  it('lists every node by its whole name, and opens one when it is tapped', () => {
    push.mockClear();
    const { container } = render(<InvestigationGraph />);
    const rows = Array.from(container.querySelectorAll('button[data-node-row]'));
    expect(rows).toHaveLength(graph.nodes.length);
    expect(rows.length).toBeGreaterThan(1);
    for (const node of graph.nodes) {
      const row = container.querySelector(`button[data-node-row="${node.id}"]`)!;
      expect(row.textContent).toContain(node.name);
      expect(row.classList.contains('min-h-[44px]')).toBe(true);
    }
    // The list is the phone's layout and the drawing is everyone else's.
    expect(rows[0].closest('ul')!.classList.contains('sm:hidden')).toBe(true);
    expect(container.querySelector('[data-graph-card]')!.classList.contains('hidden')).toBe(true);
    fireEvent.click(rows[0]);
    expect(push).toHaveBeenCalledTimes(1);
    expect(String(push.mock.calls[0][0])).toContain('?inv=');
  });

  it('cuts no name short and shows no id as a caption, in the list or on the drawing', () => {
    const { container } = render(<InvestigationGraph />);
    expect(container.textContent).not.toContain('…');
    const drawn = Array.from(container.querySelectorAll('svg g[data-node]'));
    expect(drawn).toHaveLength(graph.nodes.length);
    for (const node of graph.nodes) {
      const group = container.querySelector(`svg g[data-node="${node.id}"]`)!;
      const captions = Array.from(group.querySelectorAll('text')).map((text) => text.textContent ?? '');
      // The whole name, wrapped over lines, is under every node.
      expect(captions.some((caption) => caption.replace(/\s+/g, '') === node.name.replace(/\s+/g, ''))).toBe(true);
      // Only a company prints anything inside its circle, and that is its ticker.
      const inside = captions.filter((caption) => caption.replace(/\s+/g, '') !== node.name.replace(/\s+/g, ''));
      expect(inside).toEqual(node.type === 'company' && node.ref ? [node.ref] : []);
    }
    const ids = graph.nodes.filter((node) => node.type !== 'company' && node.ref).map((node) => node.ref as string);
    expect(ids.length).toBeGreaterThan(0);
    for (const row of Array.from(container.querySelectorAll('button[data-node-row]'))) {
      for (const id of ids) expect(row.textContent).not.toContain(id);
    }
  });

  it('wraps a long name onto short lines without dropping a word', () => {
    const name = 'Earth observation satellite imaging capacity';
    const lines = wrapLabel(name);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(' ')).toBe(name);
    for (const line of lines) expect(line.length <= 18 || !line.includes(' ')).toBe(true);
    expect(wrapLabel('NVDA')).toEqual(['NVDA']);
  });
});

describe('bare text links on a phone', () => {
  // jsdom lays nothing out, so what can be read from the drawn link is the phone-only height it
  // carries. Its measured height is the phone walk's job (phone.e2e.ts).
  it('the countdown\'s calendar link carries a 44px height', () => {
    const { container } = render(<CatalystCountdown />);
    const links = Array.from(container.querySelectorAll('a[href="/calendar"]'));
    expect(links.length).toBeGreaterThan(0);
    // Train 28 made the old "All catalysts" link 44px tall on a phone; the header arrow that replaced it keeps that.
    for (const link of links) expect(link.classList.contains('min-h-11')).toBe(true);
  });

  it('the "Updates" link in the briefing notice is given height on a phone', () => {
    const book = { signedIn: false, symbols: [] } as unknown as Parameters<typeof BriefingView>[0]['book'];
    const { container } = render(<BriefingView briefings={[]} source="none" book={book} />);
    const link = container.querySelector('a[href="/updates"]');
    expect(link).not.toBeNull();
    // Height by padding with the same margin taken back: a flex box here broke the sentence in two.
    expect(link!.classList.contains('max-md:py-[calc((44px-1lh)/2)]')).toBe(true);
    expect(link!.classList.contains('max-md:-my-[calc((44px-1lh)/2)]')).toBe(true);
  });
});
