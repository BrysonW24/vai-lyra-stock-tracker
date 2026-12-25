// @vitest-environment jsdom
/** A theme's company the scan does not cover showed its stand-in 50 as a Momentum score until 25 Dec 2026. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeDossier } from '@/components/themes/ThemeDossier';
import { getCapitalEvents, getNodesForTheme, getTheme, scoreThemeCompanies } from '@/lib/world-radar';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => '/themes', useSearchParams: () => new URLSearchParams() }));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const slug = 'power-grid';
const symbol = scoreThemeCompanies(slug, {})[0]!.symbol;

function momentumOf(scores: Record<string, number>, scanFailed = false) {
  // A fresh visit: what was open is kept with the page's place in the history.
  window.history.replaceState(null, '');
  const companies = scoreThemeCompanies(slug, scores).filter((company) => company.symbol === symbol);
  render(<ThemeDossier theme={getTheme(slug)!} nodes={getNodesForTheme(slug)} companies={companies} events={getCapitalEvents(slug)} investors={[]} scanFailed={scanFailed} />);
  fireEvent.click(screen.getAllByRole('button', { expanded: false }).find((button) => button.textContent?.includes(symbol))!);
  return screen.getByText('Momentum').nextElementSibling?.textContent;
}

describe('Momentum on a theme’s company', () => {
  it('says Not scanned yet for a name the scan does not cover', () => {
    expect(momentumOf({})).toBe('Not scanned yet');
  });

  it('says Data unavailable when the scan could not be read', () => {
    expect(momentumOf({}, true)).toBe('Data unavailable');
  });

  it('shows a measured score, a real 50 and a real 0 included', () => {
    expect(momentumOf({ [symbol]: 50 })).toBe('50');
    cleanup();
    expect(momentumOf({ [symbol]: 0 })).toBe('0');
  });
});
