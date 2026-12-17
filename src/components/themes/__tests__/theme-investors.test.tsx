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

  it('leaves out hand-typed managers', () => {
    dossier(typed.map((i) => ({ ...i, source: 'hand-typed' as const })));
    expect(screen.queryByText('Investor activity')).toBeNull();
  });

  it('says the filings did not load, and shows no typed moves, on a failed read', () => {
    dossier([], true);
    expect(screen.getByText('The investor filings did not load.')).toBeTruthy();
    expect(screen.queryByText('Investor activity')).toBeNull();
  });
});
