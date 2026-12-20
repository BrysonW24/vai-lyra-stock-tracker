// @vitest-environment jsdom
/**
 * Walk of live 0.545.0 (20 Dec): with the summary step down, /smart-money listed about 44 general world headlines
 * (oil, Disney, the Bank of England) and none was about backing. A headline now shows only when it names a backer
 * and money; when none does, the page says the backing events could not be worked out, with the time of the read.
 * "Nothing found" is for a summary step that ran and found none, never for one that did not run.
 */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aboutBacking } from '@/lib/smart-money';

const read = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/smart-money-live', () => ({ fetchLiveSmartMoney: async () => read.value }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ signals: [], tickers: [], portfolio: [], watchlist: [], mode: 'live' }) }));
vi.mock('@/lib/updates/book', () => ({ bookFor: () => ({}) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/SmartMoneyCard', () => ({ SmartMoneyCard: () => null }));
vi.mock('@/components/LocalTime', () => ({ LocalTime: ({ iso }: { iso: string }) => <span>{iso.slice(0, 10)}</span> }));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));

import Page from '@/app/smart-money/page';

afterEach(cleanup);

const headline = (text: string, n: number) => ({ headline: text, source: 'Example Wire', datetime: 1765965600 + n, url: `https://example.com/${n}` });
const WORLD = [
  'Oil climbs as supply worries return',
  'Disney names a new head of its parks business',
  'Bank of England holds rates and signals patience',
];
// 10:00 UTC on 17 Dec is 9pm in Sydney.
const READ_AT = '2026-12-17T10:00:00Z';

describe('/smart-money when the summary step is down', () => {
  it('says the events could not be worked out, with the read time, when no headline is about backing, and lists none of them', async () => {
    read.value = { status: 'headlines', readAt: READ_AT, headlines: WORLD.map(headline) };
    render(await Page());
    expect(screen.getByText('Backing events could not be worked out')).toBeTruthy();
    expect(screen.getByText('Lyra read the latest headlines at 9pm Sydney time but could not pick out backing events from them.')).toBeTruthy();
    for (const text of WORLD) expect(screen.queryByText(text)).toBeNull();
    expect(screen.queryByText('Nothing found')).toBeNull();
    expect(screen.queryByText('Headlines about backing')).toBeNull();
    expect(screen.queryByRole('link', { name: /Oil climbs/ })).toBeNull();
  });

  it('lists only the headlines about backing when some are', async () => {
    read.value = { status: 'headlines', readAt: READ_AT, headlines: [...WORLD, 'Rocket Lab wins NASA launch contract for 10 missions'].map(headline) };
    render(await Page());
    expect(screen.getByText('Backing events could not be worked out')).toBeTruthy();
    expect(screen.getByText('Headlines about backing')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Rocket Lab wins NASA launch contract/ }).getAttribute('href')).toBe('https://example.com/3');
    for (const text of WORLD) expect(screen.queryByText(text)).toBeNull();
    expect(screen.queryByText('Nothing found')).toBeNull();
  });
});

describe('aboutBacking', () => {
  it('needs both a backer and money', () => {
    expect(aboutBacking('Rocket Lab wins NASA launch contract')).toBe(true);
    expect(aboutBacking('Nvidia takes a stake in a small chip designer')).toBe(true);
    expect(aboutBacking('US Navy orders ship systems from American Superconductor')).toBe(true);
    expect(aboutBacking('Department of Energy awards grant to Oklo')).toBe(true);
    expect(aboutBacking('Nvidia shares slip after a record run')).toBe(false);
    expect(aboutBacking('Disney to invest in new theme parks')).toBe(false);
    expect(aboutBacking('Hedge funds pile into chip stocks')).toBe(false);
    for (const text of WORLD) expect(aboutBacking(text)).toBe(false);
  });
});
