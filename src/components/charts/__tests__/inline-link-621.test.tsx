// @vitest-environment jsdom
/**
 * Row 621: on /charts, each tab with nothing to draw (outside the demo tour) points at the Economy page.
 * The link used to sit inside a sentence, where a 44px box stretched the line. As explore-charts.html
 * draws it, it is now the kit's quiet button under the notice, so no sentence carries a tap.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ChartsTabs } from '@/components/charts/ChartsTabs';

afterEach(cleanup);

describe('the way to the Economy page is a button of its own (row 621)', () => {
  it.each(['Economy', 'Markets', 'Commodities'])('on the %s tab', (tab) => {
    render(<ChartsTabs portfolio={null} pageMode="solo" />);
    fireEvent.click(screen.getByRole('button', { name: tab }));
    const link = screen.getByRole('link', { name: "Open Australia's economy" });
    expect(link.getAttribute('href')).toBe('/economy');
    expect(link.closest('p'), 'not inside a sentence').toBeNull();
    expect(link.className).toMatch(/min-h-(11|\[44px\])/);
    expect(document.body.textContent).toContain('Nothing is drawn here until it is real data');
  });
});
