// @vitest-environment jsdom
/**
 * Row 621: on /charts, the Economy and Markets tabs (outside the demo tour) carry an inline "Economy
 * page" link. As an inline-flex box 44px tall it stretched the line it sat on, so the sentence broke
 * with a tall gap. It is now an inline link on the sentence's own line height: no flex or block display,
 * no min-height, no line-height of its own; 15px of padding above and below keeps its tap area near 44px
 * without changing the line box.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ChartsTabs } from '@/components/charts/ChartsTabs';

afterEach(cleanup);

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);

describe('the inline Economy page link keeps its sentence on one line height (row 621)', () => {
  it.each(['Economy', 'Markets', 'Commodities'])('on the %s tab', (tab) => {
    render(<ChartsTabs portfolio={null} pageMode="solo" />);
    fireEvent.click(screen.getByRole('button', { name: tab }));
    const link = screen.getByRole('link', { name: 'Economy page' });
    expect(link.closest('p'), 'the link sits inside its sentence').toBeTruthy();
    const cls = classesOf(link);
    expect(cls).toContain('inline');
    for (const c of cls) {
      expect(c, 'no box display that makes its own line box').not.toMatch(/^(inline-flex|inline-block|flex|block|grid|inline-grid)$/);
      expect(c, 'no min-height').not.toMatch(/^min-h-/);
      expect(c, 'no line height of its own').not.toMatch(/^leading-/);
    }
    // The tap area: 12px text plus 15px above and below is about 44px.
    expect(cls).toContain('py-[15px]');
    expect(link.getAttribute('href')).toBe('/economy');
  });
});
