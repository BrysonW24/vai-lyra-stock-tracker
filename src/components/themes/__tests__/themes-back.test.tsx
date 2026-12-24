// @vitest-environment jsdom
/**
 * explore-themes.html heads the Themes list with a back arrow beside its name, as the other Discover
 * lists have (Today's scan, Small companies, Calendar). It goes Home, and it stays when the themes
 * could not be read, so a reader is never left on a page with no way back.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import { ThemeRadar } from '@/components/themes/ThemeRadar';
import { getThemes } from '@/lib/world-radar';

afterEach(cleanup);

it('heads the list with a back arrow that goes Home', () => {
  const view = render(<ThemeRadar themes={getThemes()} />);
  expect(view.getByRole('heading', { level: 1 }).textContent).toBe('Themes');
  expect(view.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/');
});

it('keeps the back arrow when the themes could not be read', () => {
  const view = render(<ThemeRadar themes={[]} />);
  expect(view.getByText('Data unavailable')).toBeTruthy();
  expect(view.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/');
});
