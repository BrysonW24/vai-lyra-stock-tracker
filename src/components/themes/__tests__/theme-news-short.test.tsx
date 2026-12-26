// @vitest-environment jsdom
// The theme list shows three news rows, the rest of those given behind Show more (walk, 21 Dec: eight).
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ThemeRadar } from '@/components/themes/ThemeRadar';
import { capitalEventSource, getCapitalEvents, getThemes } from '@/lib/world-radar';

afterEach(cleanup);

describe('newest capital news', () => {
  it('shows three, then the rest on Show more, never calling them all the news', () => {
    const newest = getCapitalEvents().slice(0, 8);
    const view = render(<ThemeRadar themes={getThemes()} newest={newest} />);
    const rows = () => view.container.querySelectorAll('time').length;
    expect(rows()).toBe(3);
    // Who each is from is on the closed row, not behind the press.
    view.container.querySelectorAll('summary').forEach((row, i) => expect(row.textContent).toContain(capitalEventSource(newest[i]!)));
    fireEvent.click(screen.getByRole('button', { name: `Show ${newest.length - 3} more` }));
    expect(rows()).toBe(newest.length);
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
    expect(rows()).toBe(3);
  });
});
