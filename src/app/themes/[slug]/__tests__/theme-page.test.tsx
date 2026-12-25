// @vitest-environment jsdom
/** An opened theme ends on the research and the month it was written, the words the theme list ends on. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { getThemeCompanies } from '@/lib/world-radar';

let scan: { signals: { symbol: string; score: number; scoredDay?: string }[]; retiredSymbols?: string[]; unavailable?: boolean; latestRun?: { finishedAt: string; unscored: { tooLittleData: string[]; other: string[] } } } = { signals: [] };
let retiredByHand: string[] = [];
let handed: Record<string, string> = {};
let handedNoScores: Record<string, unknown> = {};

vi.mock('@/lib/data', () => ({ getDashboardData: async () => scan }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: async (symbol: string) => retiredByHand.includes(symbol) }));
vi.mock('@/lib/investor-filings', () => ({ getInvestorsRead: async () => ({ investors: [], failed: false }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/themes/ThemeDossier', () => ({ ThemeDossier: ({ tickerPages, noScores }: { tickerPages: Record<string, string>; noScores: Record<string, unknown> }) => { handed = tickerPages; handedNoScores = noScores; return <p>dossier</p>; } }));
vi.mock('@/components/twin/TwinCaptureBeacon', () => ({ TwinCaptureBeacon: () => null }));

import ThemeDetailPage from '@/app/themes/[slug]/page';

afterEach(() => { cleanup(); scan = { signals: [] }; retiredByHand = []; handed = {}; });

describe('/themes/[slug]', () => {
  it('ends on the research and the month it was written, then How it works', async () => {
    render(await ThemeDetailPage({ params: Promise.resolve({ slug: 'power-grid' }) }));
    expect(screen.getByText('dossier')).toBeTruthy();
    expect(screen.getByText(`Lyra research, written ${RESEARCH_AS_OF}`, { exact: false })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/account/how-it-works');
  });

  it('names the scan behind the price part of its company scores, with the month kept to the research', async () => {
    const [first] = getThemeCompanies('power-grid').map((company) => company.symbol);
    scan = { signals: [{ symbol: first!, score: 60, scoredDay: '2026-12-11' }] };
    render(await ThemeDetailPage({ params: Promise.resolve({ slug: 'power-grid' }) }));
    expect(document.body.textContent?.replace(/\u00a0/g, ' ')).toContain(`Lyra research, written ${RESEARCH_AS_OF}, with prices from the Fri 11 Dec scan`);
  });

  it('hands on the companies the last scan read and could not score, with its day', async () => {
    const [first] = getThemeCompanies('power-grid').map((company) => company.symbol);
    scan = { signals: [], latestRun: { finishedAt: '2026-12-23T20:05:00Z', unscored: { tooLittleData: [first!, 'ELSE'], other: [] } } };
    render(await ThemeDetailPage({ params: Promise.resolve({ slug: 'power-grid' }) }));
    expect(handedNoScores).toEqual({ [first!]: { why: 'too-little-data', day: '2026-12-24' } });
  });

  it('says which companies have a stock page: scanned, not scanned or retired, and unread when the scan was not read', async () => {
    const [first, second, third, fourth] = getThemeCompanies('power-grid').map((company) => company.symbol);
    scan = { signals: [first, second, third].map((symbol) => ({ symbol: symbol!, score: 60 })), retiredSymbols: [second!] };
    retiredByHand = [third!];
    render(await ThemeDetailPage({ params: Promise.resolve({ slug: 'power-grid' }) }));
    expect(handed).toMatchObject({ [first!]: 'scanned', [second!]: 'not-scanned', [third!]: 'not-scanned', [fourth!]: 'not-scanned' });
    cleanup();
    scan = { signals: [], unavailable: true };
    render(await ThemeDetailPage({ params: Promise.resolve({ slug: 'power-grid' }) }));
    expect(new Set(Object.values(handed))).toEqual(new Set(['unread']));
  });
});
