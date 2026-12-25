// @vitest-environment jsdom
/** Back from a stock page returned to the theme with the company closed again (Lyra-walk, 25 Dec 2026). */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => '/themes', useSearchParams: () => new URLSearchParams() }));

import { ThemeDossier } from '@/components/themes/ThemeDossier';
import { getThemes, scoreCompany, type ScoredCompany, type ThemeCompany } from '@/lib/world-radar';

const theme = getThemes().find((t) => t.slug === 'power-grid')!;
const companies: ScoredCompany[] = ['ZZA', 'ZZB', 'ZZC', 'ZZD', 'ZZE', 'ZZF'].map((symbol) => {
  const base: ThemeCompany = {
    symbol, name: `${symbol} Grid`, theme: 'power-grid', nodes: [], sizeBucket: 'mid', exposure: 'direct', whyItMatters: 'It makes switches.',
    evidence: 55, evidenceSummary: 'Two signed orders.', financialQuality: 61, liquidity: 47, crowding: 36, hypeRisk: 36, dilutionRisk: 36, risks: [],
  };
  return { ...base, score: scoreCompany(base, undefined, []) };
});
const show = () => render(<ThemeDossier theme={theme} nodes={[]} companies={companies} events={[]} investors={[]} />);
const row = (symbol: string) => within(screen.getByRole('region', { name: 'Top companies' })).getByRole('button', { name: new RegExp(symbol) });
const isOpen = (symbol: string) => row(symbol).getAttribute('aria-expanded') === 'true';
/** Leaves for another page at a new address, then comes back to the entry the theme was on. */
async function awayAndBack() {
  cleanup();
  window.history.pushState({ next: 'its own' }, '', '/tickers/ZZF');
  const back = new Promise((done) => window.addEventListener('popstate', done, { once: true }));
  window.history.back();
  await back;
  show();
}

beforeEach(() => window.history.replaceState({ next: 'its own' }, '', '/themes/power-grid'));
afterEach(cleanup);

describe('Back to a theme', () => {
  it('has the company still open, in the full list it was opened from', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 6' }));
    fireEvent.click(row('ZZF'));
    await awayAndBack();
    expect(isOpen('ZZF')).toBe(true);
    expect(isOpen('ZZA')).toBe(false);
  });

  it('has nothing open when the company was closed before leaving', async () => {
    show();
    fireEvent.click(row('ZZB'));
    fireEvent.click(row('ZZB'));
    await awayAndBack();
    expect(isOpen('ZZB')).toBe(false);
  });

  it('adds no step to Back, and leaves what else is kept there alone', () => {
    show();
    const steps = window.history.length;
    fireEvent.click(row('ZZB'));
    fireEvent.click(row('ZZC'));
    expect(window.history.length).toBe(steps);
    expect(window.history.state).toMatchObject({ next: 'its own' });
    expect(window.location.pathname).toBe('/themes/power-grid');
  });

  it('starts closed when the theme is opened by a link', () => {
    show();
    fireEvent.click(row('ZZB'));
    cleanup();
    window.history.pushState({ next: 'its own' }, '', '/themes/power-grid');
    show();
    expect(isOpen('ZZB')).toBe(false);
  });
});
