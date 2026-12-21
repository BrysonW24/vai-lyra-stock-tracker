// @vitest-environment jsdom
// The theme list shows three news rows, the rest behind Show all (walk, 21 Dec: eight).
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ThemeRadar } from '@/components/themes/ThemeRadar';
import { getCapitalEvents, getThemes } from '@/lib/world-radar';

afterEach(cleanup);

describe('newest capital news', () => {
  it('shows three, then all of them on Show all', () => {
    const newest = getCapitalEvents().slice(0, 8);
    const view = render(<ThemeRadar themes={getThemes()} newest={newest} />);
    const rows = () => view.container.querySelectorAll('time').length;
    expect(rows()).toBe(3);
    fireEvent.click(screen.getByRole('button', { name: `Show all ${newest.length} news` }));
    expect(rows()).toBe(newest.length);
  });
});
