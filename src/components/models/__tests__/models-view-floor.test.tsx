// @vitest-environment jsdom
/**
 * The models list, the run charts and the saved runs keep the floor: nothing under 12px, every link
 * and row 44px on a phone and with touch and at least 28px with a mouse on a laptop, and chart text
 * drawn at 12px or more at the size each chart is shown. Looks only: every number and state is unchanged.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelsView } from '@/components/models/ModelsView';
import { RunBoard } from '@/components/models/lab/RunBoard';
import { PreviousRuns } from '@/components/models/lab/PreviousRuns';
import { DomainRadar } from '@/components/models/lab/viz/DomainRadar';
import { saveRun } from '@/lib/models/lab-history';
import { buildRun, RECOMMENDED_CONFIG, type RunData } from '@/lib/models/lab';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const UNDER_FLOOR = /\btext-\[(8|9|10|11)(\.5)?px\]|\btext-2xs\b/;
const under = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>('[class]'))
    .filter((el) => UNDER_FLOOR.test(String(el.getAttribute('class'))))
    .map((el) => el.textContent);
const BASE_44 = /(^|\s)(min-h-11|h-11|min-h-\[44px\])(\s|$)/;
const LAPTOP_UNDER_28 = /(^|\s)(md|lg):(min-h|h)-(0|[1-6])(\s|$)/;
const shortControls = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>('button, a[href]'))
    .filter((el) => {
      const c = String(el.getAttribute('class'));
      return !BASE_44.test(c) || LAPTOP_UNDER_28.test(c);
    })
    .map((el) => el.getAttribute('aria-label') ?? el.textContent);

/** Drawn size of SVG text: its font size in viewBox units times the width shown over the viewBox width. */
const drawnSizes = (svg: SVGSVGElement, shownWidth: number) => {
  const viewWidth = Number(String(svg.getAttribute('viewBox')).split(' ')[2]);
  return Array.from(svg.querySelectorAll('text')).map((t) => (Number(t.getAttribute('font-size')) * shownWidth) / viewWidth);
};

const sampleRun = () => {
  const data = { signals: [], tickers: [], ew: DEMO_QUEUE, watchlist: [], portfolio: [], generatedFrom: 'demo' } as unknown as RunData;
  return buildRun(RECOMMENDED_CONFIG, data);
};

describe('the models list', () => {
  it('draws every model and an opened one at 12px or more; its page link is 44px on touch, 28px with a mouse', () => {
    const { container } = render(<ModelsView />);
    const rows = Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-expanded]'));
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) fireEvent.click(row);
    expect(under(container)).toEqual([]);
    expect(shortControls(container)).toEqual([]);
    const opens = Array.from(container.querySelectorAll<HTMLAnchorElement>('a[href]')).filter((a) => a.textContent?.startsWith('Open '));
    expect(opens.length).toBeGreaterThan(0);
    for (const link of opens) {
      expect(link.className.split(' ')).toEqual(expect.arrayContaining(['min-h-11', 'md:min-h-7', 'md:[@media(pointer:coarse)]:min-h-11']));
    }
  });
});

describe('the run charts', () => {
  it('draws the funnel, map, heatmap and legends at 12px or more, with heatmap rows 44px on touch and 28px with a mouse', () => {
    const run = sampleRun();
    const { container } = render(<RunBoard run={run} focus={[]} selectedSymbol={null} onSelect={() => {}} />);
    expect(under(container)).toEqual([]);
    expect(shortControls(container)).toEqual([]);
    // The map is shown about 319px wide on a 375px phone (page and card padding taken off).
    const map = screen.getByRole('img', { name: 'Opportunity map' }) as unknown as SVGSVGElement;
    const sizes = drawnSizes(map, 319);
    expect(sizes.length).toBeGreaterThan(2);
    for (const px of sizes) expect(px).toBeGreaterThanOrEqual(12);
  });
});

describe('the domain radar', () => {
  it('draws its labels at 12px or more at the size the finding shows it, with room for the side labels', () => {
    const run = sampleRun();
    const ew = run.results.find((r) => r.ew)?.ew;
    expect(ew).toBeTruthy();
    const { container } = render(<DomainRadar domains={ew!.domains} size={220} />);
    const svg = container.querySelector('svg') as SVGSVGElement;
    const shown = Number(svg.getAttribute('width'));
    expect(Number(svg.getAttribute('height'))).toBe(220);
    const sizes = drawnSizes(svg, shown);
    expect(sizes).toHaveLength(ew!.domains.length);
    for (const px of sizes) expect(px).toBeGreaterThanOrEqual(12);
    // The view starts left of 0 so an end-anchored side label (as far left as x 15) has about 60 units of room.
    expect(Number(String(svg.getAttribute('viewBox')).split(' ')[0])).toBeLessThanOrEqual(-45);
  });
});

describe('the saved runs', () => {
  it('draws each saved run at 12px or more, with 44px Open and Clear buttons', () => {
    saveRun({
      id: 'run-1',
      at: new Date().toISOString(),
      modelKey: 'ew',
      modelName: 'Emerging Winner',
      outcomeLabel: '3 surfaced',
      universeLabel: 'Sample set',
      reviewed: 40,
      surfaced: 3,
      version: '1',
      config: RECOMMENDED_CONFIG,
    });
    const { container } = render(<PreviousRuns onReplay={() => {}} onSetUp={() => {}} />);
    expect(screen.getByText('3 surfaced')).toBeTruthy();
    expect(under(container)).toEqual([]);
    expect(shortControls(container)).toEqual([]);
  });
});
