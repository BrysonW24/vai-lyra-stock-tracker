// @vitest-environment jsdom
/** A company opened inside a theme leads to its stock page when Lyra scans it, and says everything in plain words. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => '/themes', useSearchParams: () => new URLSearchParams() }));

import { ThemeDossier } from '@/components/themes/ThemeDossier';
import type { TickerPageState } from '@/lib/scan-coverage';
import { STRONG_SCORE } from '@/lib/score-bands';
import { getThemes, scoreCompany, STATE_WORDS, type ScoredCompany, type ThemeCompany } from '@/lib/world-radar';

afterEach(cleanup);

const theme = getThemes().find((t) => t.slug === 'power-grid')!;
const company = (patch: Partial<ThemeCompany> = {}): ScoredCompany => {
  const base: ThemeCompany = {
    symbol: 'ZZGRID', name: 'Zed Grid', theme: 'power-grid', nodes: [], sizeBucket: 'mid', exposure: 'direct', whyItMatters: 'It makes switches.',
    evidence: 55, evidenceSummary: 'Two signed orders.', financialQuality: 61, liquidity: 47, crowding: 36, hypeRisk: 36, dilutionRisk: 36, risks: ['One large customer'], ...patch,
  };
  return { ...base, score: scoreCompany(base, undefined, []) };
};
/** The theme with one company, opened. */
function open(one: ScoredCompany, tickerPages?: Record<string, TickerPageState>) {
  // A fresh visit: what was open is kept with the page's place in the history.
  window.history.replaceState(null, '');
  render(<ThemeDossier theme={theme} nodes={[]} companies={[one]} events={[]} investors={[]} tickerPages={tickerPages} />);
  const row = within(screen.getByRole('region', { name: 'Top companies' })).getByRole('button');
  fireEvent.click(row);
  return row.nextElementSibling as HTMLElement;
}
/** The figure beside a name. */
const beside = (opened: HTMLElement, label: string) => within(opened).getByText(label).nextElementSibling?.textContent;

describe('a company opened inside a theme', () => {
  it('opens the stock page of a company Lyra scans, its symbol made safe for an address', () => {
    expect(within(open(company(), { ZZGRID: 'scanned' })).getByRole('link', { name: 'Open ZZGRID' }).getAttribute('href')).toBe('/tickers/ZZGRID');
    cleanup();
    expect(within(open(company({ symbol: 'ZZ/B' }), { 'ZZ/B': 'scanned' })).getByRole('link', { name: 'Open ZZ/B' }).getAttribute('href')).toBe('/tickers/ZZ%2FB');
  });

  it('says so, with no link, for a company Lyra does not scan, and does not guess when the scan was not read', () => {
    let opened = open(company(), { ZZGRID: 'not-scanned' });
    expect(within(opened).queryByRole('link')).toBeNull();
    expect(opened.textContent).toContain('Lyra does not scan ZZGRID yet');
    cleanup();
    opened = open(company());
    expect(within(opened).queryByRole('link')).toBeNull();
    expect(opened.textContent).toContain('could not read its scan');
    expect(opened.textContent).not.toContain('does not scan');
  });

  it('never calls a Lyra score strong below the strong line every other screen uses', () => {
    const wordsAt = (score: number) => STATE_WORDS[scoreCompany(company(), score, []).state];
    expect(wordsAt(70)).toBe('Fair evidence, and a Lyra score of 70 or more');
    for (let score = 0; score < STRONG_SCORE; score += 1) expect(wordsAt(score)).not.toMatch(/strong Lyra score/i);
  });

  it('writes the size, the tie to the theme and the research in words, with no raw label left', () => {
    const opened = open(company(), { ZZGRID: 'scanned' });
    expect(beside(opened, 'Company size')).toBe('Mid-sized');
    expect(beside(opened, 'Tie to the theme')).toBe('Works in it directly');
    expect(beside(opened, 'Strength of the evidence')).toBe('55');
    // Crowding, hype and new shares at 36 each take 36 x 0.25 = 9 points off.
    expect(beside(opened, 'Taken off for risk')).toBe('9 points');
    expect(opened.textContent).not.toMatch(/\bmonitor\b|\bdirect\b|penalty|second-order|dilution|-9/i);
  });
});
