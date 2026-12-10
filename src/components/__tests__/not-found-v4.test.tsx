// @vitest-environment jsdom
/** Board row 439 (audit V4-079): the 404 page says "Home" as the bottom bar does, and offers the ticker search. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import NotFound from '@/app/not-found';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/nope' }));
vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));

afterEach(cleanup);

describe('the 404 page', () => {
  it('calls the first screen Home, not Command', () => {
    render(<NotFound />);
    expect(screen.getByRole('link', { name: 'Back to Home' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Command/);
  });

  it('has a ticker search so a mistyped link can be recovered from', () => {
    render(<NotFound />);
    expect(screen.getByLabelText('Search a ticker')).toBeTruthy();
  });

  it('keeps both buttons at 44px', () => {
    render(<NotFound />);
    for (const link of screen.getAllByRole('link')) expect(link.className).toContain('min-h-11');
  });
});
