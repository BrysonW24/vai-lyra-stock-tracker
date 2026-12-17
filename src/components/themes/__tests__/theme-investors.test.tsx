// @vitest-environment jsdom
/** Investor activity on a theme comes from stored filings, with their quarter; a failed read never falls back to typed moves. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeDossier } from '@/components/themes/ThemeDossier';
import { getCapitalEvents, getInvestorsForTheme, getNodesForTheme, getThemes, scoreThemeCompanies } from '@/lib/world-radar';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/themes', useSearchParams: () => new URLSearchParams() }));
afterEach(cleanup);

const theme = getThemes().find((t) => getInvestorsForTheme(t.slug).some((i) => i.moves.length))!;
const typed = getInvestorsForTheme(theme.slug).filter((i) => i.moves.length);
const dossier = (investors: typeof typed, failed = false) =>
  render(<ThemeDossier theme={theme} nodes={getNodesForTheme(theme.slug)} companies={scoreThemeCompanies(theme.slug, {})} events={getCapitalEvents(theme.slug)} investors={investors} investorsFailed={failed} />);

describe('theme investor activity', () => {
  it('shows a manager whose filing is stored with its quarter', () => {
    const inv = { ...typed[0], source: 'sec' as const, periodEnd: '2025-12-31', filingType: '13F' };
    dossier([inv]);
    expect(screen.getByText(/13F · Q4 2025/)).toBeTruthy();
  });

  it('leaves out hand-typed managers and says no stored filing names the theme', () => {
    dossier(typed.map((i) => ({ ...i, source: 'hand-typed' as const })));
    expect(screen.queryByText('Investor activity')).toBeNull();
    expect(screen.getByText("No stored filing names this theme's companies yet.")).toBeTruthy();
  });

  it('says filings are not connected on a site with no database', () => {
    render(<ThemeDossier theme={theme} nodes={[]} companies={[]} events={[]} investors={[]} filingsConnected={false} />);
    expect(screen.getByText('Filings are not connected on this site.')).toBeTruthy();
  });

  it('names the quarter only from a stored earlier filing, else says its previous filing', () => {
    const withMove = (action: 'new' | 'hold') => ({ ...typed[0], source: 'sec' as const, periodEnd: '2025-12-31', filingType: '13F', moves: typed[0].moves.map((m) => ({ ...m, action })) });
    const first = dossier([{ ...withMove('new'), comparedWithPeriod: '2025-03-31' }]);
    expect(screen.getByText(/New and added are against Q1 2025\./)).toBeTruthy();
    first.unmount();
    const second = dossier([withMove('new')]);
    expect(screen.getByText('New and added are against its previous filing.')).toBeTruthy();
    expect(screen.getByText(/15 largest positions/)).toBeTruthy();
    second.unmount();
    dossier([withMove('hold')]);
    expect(screen.queryByText(/New and added are against/)).toBeNull();
  });

  it('says the filings did not load, and shows no typed moves, on a failed read', () => {
    dossier([], true);
    expect(screen.getByText('Data unavailable')).toBeTruthy();
    expect(screen.queryByText('Investor activity')).toBeNull();
  });
});
