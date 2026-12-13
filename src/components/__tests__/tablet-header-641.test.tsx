// @vitest-environment jsdom
/**
 * Row 641: at 640-1023px the header left the ticker search 1px wide. The search now keeps a minimum
 * width from 640px, and the header icons that crowded it keep their size. The real layout is
 * measured in tests/e2e/tablet-header-641.e2e.ts; this pins the classes that hold it.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TickerQuickSearch } from '@/components/TickerQuickSearch';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(cleanup);

describe('the header search on a tablet (row 641)', () => {
  it('is never squeezed below a typing width from 640px up', () => {
    render(<TickerQuickSearch />);
    const box = screen.getByRole('textbox', { name: 'Search a ticker' }).closest('.relative')!;
    const classes = Array.from(box.classList);
    expect(classes).toContain('sm:min-w-[8rem]');
    expect(classes).toContain('md:min-w-[10rem]');
    expect(classes).toContain('flex-1');
  });
});
