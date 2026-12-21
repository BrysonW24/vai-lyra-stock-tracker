// @vitest-environment jsdom
/**
 * Row 572, /emerging-winners: a card held back by the risk gates was drawn at 70% opacity, which
 * took its dim text to 3.15 to 1 in dark and 2.94 in light (ink-dim 5.31 and 5.28 at full). It now
 * draws at full strength under its "Filtered out by the risk gates" heading, marked by a dashed
 * edge, and the small lines in the card row are 12px on a phone.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EmergingWinnerView } from '@/components/emerging-winner/EmergingWinnerView';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';

afterEach(cleanup);

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);

describe('/emerging-winners held-back cards read at full strength (row 572)', () => {
  it('draws no row faded and marks the held-back ones with a dashed edge', () => {
    expect(DEMO_QUEUE.queue.some((r) => !r.surfaced)).toBe(true);
    const { container } = render(<EmergingWinnerView queue={DEMO_QUEUE} />);
    const rows = [...container.querySelectorAll('ul[aria-label] > li')];
    expect(rows.length).toBe(DEMO_QUEUE.queue.length);
    for (const row of rows) {
      expect(row.querySelector('[class*="opacity-"]')).toBeNull();
      expect(row.closest('[class*="opacity-"]')).toBeNull();
    }
    const heldBack = screen.getByText(/Filtered out by the risk gates/).nextElementSibling as HTMLElement;
    expect(heldBack.getAttribute('aria-label')).toBe('Held back by the risk gates');
    expect(heldBack.querySelectorAll(':scope > li').length).toBe(DEMO_QUEUE.queue.filter((r) => !r.surfaced).length);
    expect(classesOf(heldBack)).toContain('!border-dashed');
    expect(classesOf(screen.getByRole('list', { name: 'Ranked names' }))).not.toContain('!border-dashed');
  });

  it('gives the small lines in each card row 12px on a phone', () => {
    const { container } = render(<EmergingWinnerView queue={DEMO_QUEUE} />);
    for (const row of container.querySelectorAll('ul[aria-label] > li')) {
      for (const el of row.querySelectorAll('*')) {
        const cls = classesOf(el);
        if (cls.some((c) => /^text-\[(10|11)px\]$/.test(c))) expect(cls, el.textContent ?? '').toContain('max-md:text-xs');
      }
    }
  });
});
