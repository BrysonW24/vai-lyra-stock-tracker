// @vitest-environment jsdom
/** An opened theme ends on the research and the month it was written, the words the theme list ends on. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ signals: [] }) }));
vi.mock('@/lib/investor-filings', () => ({ getInvestorsRead: async () => ({ investors: [], failed: false }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/themes/ThemeDossier', () => ({ ThemeDossier: () => <p>dossier</p> }));
vi.mock('@/components/twin/TwinCaptureBeacon', () => ({ TwinCaptureBeacon: () => null }));

import ThemeDetailPage from '@/app/themes/[slug]/page';

afterEach(cleanup);

describe('/themes/[slug]', () => {
  it('ends on the research and the month it was written, then How it works', async () => {
    render(await ThemeDetailPage({ params: Promise.resolve({ slug: 'power-grid' }) }));
    expect(screen.getByText('dossier')).toBeTruthy();
    expect(screen.getByText(`Lyra research, written ${RESEARCH_AS_OF}`, { exact: false })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/account/how-it-works');
  });
});
