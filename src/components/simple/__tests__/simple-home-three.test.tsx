// @vitest-environment jsdom
/**
 * Row 75 (from draft #30): on a phone, Home's lists show three items each, so the page stays short.
 * Renders the real Home body with five awards and counts what is drawn.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SimpleHome, type SimpleHomeProps } from '@/components/simple/SimpleHome';
import { demoDashboardData } from '@/lib/demo-data';
import type { GovAward } from '@/lib/gov-awards';
import type { DashboardData } from '@/types/scanner';

vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('@/components/SourceFavicon', () => ({ SourceFavicon: () => null }));

const award = (n: number): GovAward => ({
  id: `a${n}`,
  region: 'US',
  kind: 'contract',
  agency: 'Department of Defense',
  recipient: `RECIPIENT ${n} INC`,
  tickers: [],
  theme: 'drones',
  amount: '$6K',
  date: '2026-09-03',
  summary: `AWARD SUMMARY NUMBER ${n}.`,
  why: 'x',
  source: { name: 'USAspending', domain: 'usaspending.gov', url: 'https://www.usaspending.gov/' },
});

const solo: DashboardData = { ...demoDashboardData, mode: 'solo', generatedFrom: 'demo', portfolio: [], watchlist: [] };
const props: SimpleHomeProps = {
  data: solo,
  news: [],
  newsSource: 'live',
  awards: [1, 2, 3, 4, 5].map(award),
  awardsSource: 'mixed',
  govBackedCaps: [],
  themes: [],
  themeCount: 0,
  setupStatus: { signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false },
};

describe('Home lists on a phone', () => {
  it('shows three awards, not five', () => {
    const html = renderToStaticMarkup(<SimpleHome {...props} />);
    const shown = [1, 2, 3, 4, 5].filter((n) => new RegExp(`award summary number ${n}`, 'i').test(html));
    expect(shown).toEqual([1, 2, 3]);
  });
});
