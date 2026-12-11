// @vitest-environment jsdom
/**
 * Row 618, the drawings: SVG labels are sized in the drawing's own units, so the type floor in
 * globals.css never reaches them. On a phone the /models charts (720 units wide in a 291px card)
 * painted text at 4px, and the paper account's donut labels at 7.5-9px at every width.
 *
 * jsdom lays nothing out, so this computes the smallest scale each drawing can render at from what
 * the code fixes: a drawing held at a minimum width of its own viewBox renders at 1x or larger, and
 * one drawn at a fixed pixel size renders at that size over its viewBox. Every label times that scale
 * must reach 12px, at 375, 768 and 1280 alike.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ModelVerdict } from '@/components/models/ModelVerdict';
import { PaperAccountCharts } from '@/components/paper-bot/PaperAccountCharts';
import { loadModelEvidence } from '@/lib/models/evidence';

afterEach(cleanup);

/** The smallest number of CSS pixels one viewBox unit can paint as, whatever the screen width. */
function smallestScale(svg: SVGSVGElement): number {
  const viewBoxWidth = Number(svg.getAttribute('viewBox')?.split(/\s+/)[2]);
  expect(viewBoxWidth, 'the drawing has a viewBox').toBeGreaterThan(0);
  // Drawn at a fixed pixel width.
  const fixed = Number(svg.getAttribute('width')) || Number(/(?:^|\s)w-\[(\d+)px\]/.exec(svg.getAttribute('class') ?? '')?.[1]);
  if (fixed) return fixed / viewBoxWidth;
  // Or held at a minimum width by its frame, and allowed to grow with the card.
  let node: HTMLElement | null = svg.parentElement;
  while (node && !node.style.minWidth) node = node.parentElement;
  const floor = node ? parseFloat(node.style.minWidth) : 0;
  return floor / viewBoxWidth;
}

function smallestLabels(container: HTMLElement): { label: string; px: number }[] {
  return Array.from(container.querySelectorAll('svg')).flatMap((svg) => {
    const texts = Array.from(svg.querySelectorAll('text'));
    if (texts.length === 0) return [];
    const scale = smallestScale(svg);
    return texts.map((text) => ({ label: `${svg.getAttribute('aria-label') ?? 'drawing'}: "${text.textContent}"`, px: Number(text.getAttribute('font-size')) * scale }));
  });
}

describe('chart labels paint at 12px or more at every width (row 618)', () => {
  it('every label in every /models evidence chart', () => {
    const { container } = render(<ModelVerdict evidence={loadModelEvidence()} />);
    const labels = smallestLabels(container);
    expect(labels.length).toBeGreaterThan(20);
    for (const { label, px } of labels) expect(px, label).toBeGreaterThanOrEqual(12);
  });

  it('a chart wider than its card scrolls inside the card, not the page', () => {
    const { container } = render(<ModelVerdict evidence={loadModelEvidence()} />);
    for (const svg of Array.from(container.querySelectorAll('svg[role="img"]'))) {
      const scroller = svg.closest('.overflow-x-auto');
      expect(scroller, svg.getAttribute('aria-label') ?? '').not.toBeNull();
    }
  });

  it('the paper account donut labels', () => {
    const positions = [
      { symbol: 'NVDA', quantity: 10, avgEntryPrice: 100, currentPrice: 120, marketValue: 1200, unrealisedPnl: 200, unrealisedPnlPct: 20 },
      { symbol: 'AMD', quantity: 5, avgEntryPrice: 100, currentPrice: 90, marketValue: 450, unrealisedPnl: -50, unrealisedPnlPct: -10 },
    ] as unknown as Parameters<typeof PaperAccountCharts>[0]['positions'];
    const { container } = render(<PaperAccountCharts positions={positions} totalMarketValue={1650} equityCurve={[5000, 5100]} startingEquity={5000} />);
    const donut = Array.from(container.querySelectorAll('svg')).find((svg) => svg.getAttribute('viewBox') === '0 0 104 104');
    expect(donut).toBeTruthy();
    const labels = smallestLabels(donut!.parentElement as HTMLElement).filter((l) => l.label.startsWith('drawing'));
    expect(labels.length).toBe(2);
    for (const { label, px } of labels) expect(px, label).toBeGreaterThanOrEqual(12);
  });
});
