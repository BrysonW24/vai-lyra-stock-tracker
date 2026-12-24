// @vitest-environment jsdom
/** /smart-money with events read: what the page adds from the scan list, and its source line at the foot. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sameCompany } from '@/lib/smart-money';

const read = vi.hoisted(() => ({ value: {} as unknown, mode: 'supabase', card: vi.fn() }));
vi.mock('@/lib/smart-money-live', () => ({ fetchLiveSmartMoney: async () => read.value }));
vi.mock('@/lib/data', () => ({
  getDashboardData: async () => ({
    signals: [{ symbol: 'RKLB', companyName: 'Rocket Lab USA, Inc.', score: 82 }, { symbol: 'AMSC', companyName: 'American Superconductor', score: 71 }],
    tickers: [{ symbol: 'RKLB', companyName: 'Rocket Lab USA, Inc.', category: 'semiconductor' }],
    portfolio: [], watchlist: [], mode: read.mode,
  }),
}));
vi.mock('@/lib/updates/book', () => ({ bookFor: () => ({}) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/SmartMoneyCard', () => ({ SmartMoneyCard: (props: unknown) => { read.card(props); return <p>events</p>; } }));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));

import Page from '@/app/smart-money/page';

afterEach(() => { cleanup(); read.card.mockClear(); });

const event = (ticker: string, company: string) => ({ ticker, company, backer: 'government', backerName: 'NASA', catalyst: 'Launch contract', date: '2026-12-10T20:00:00Z', source: 'Example Wire' });
// 10:00 UTC on 17 Dec is 9pm in Sydney.
const READ_AT = '2026-12-17T10:00:00Z';

describe('/smart-money with events', () => {
  it('adds the group and score only where the scan list has the company the event names', async () => {
    read.mode = 'supabase';
    // The second event's ticker is another company's: its score must not be borrowed.
    read.value = { status: 'extracted', readAt: READ_AT, items: [event('RKLB', 'Rocket Lab'), event('AMSC', 'Amaero Systems')] };
    render(await Page());
    expect(read.card.mock.calls[0]![0]).toMatchObject({ live: true, groups: { RKLB: 'Semiconductors' }, scores: { RKLB: 82 }, readClock: '9pm' });
  });

  it('never shows a sample scan\'s score beside a real event', async () => {
    read.mode = 'demo';
    read.value = { status: 'extracted', readAt: READ_AT, items: [event('RKLB', 'Rocket Lab')] };
    render(await Page());
    expect((read.card.mock.calls[0]![0] as { scores: unknown }).scores).toEqual({});
  });

  it('names the source and when it was read at the foot, after the events, and nowhere when the read failed', async () => {
    read.mode = 'supabase';
    read.value = { status: 'extracted', readAt: READ_AT, items: [event('RKLB', 'Rocket Lab')] };
    const { container } = render(await Page());
    const text = container.textContent!;
    expect(text).toContain('Headlines: Finnhub, read 9pm, 17 Dec');
    expect(text.indexOf('events')).toBeLessThan(text.indexOf('Headlines: Finnhub'));
    expect(screen.getByRole('link', { name: 'How it works' })).toBeTruthy();
    cleanup();
    read.value = { status: 'unavailable' };
    render(await Page());
    expect(document.body.textContent).not.toContain('Headlines: Finnhub');
  });
});

describe('sameCompany', () => {
  it('says a failed read in the render\'s words, with Try again and no events or figure in its place', async () => {
    read.mode = 'supabase';
    read.value = { status: 'unavailable' };
    render(await Page());
    const frame = screen.getByRole('region', { name: 'Data unavailable' });
    expect(frame.textContent!.replace(/\s+/g, ' ')).toContain('Lyra could not read the latest headlines. Nothing is shown in its place.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('events')).toBeNull();
    expect(read.card).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Smart Money' })).toBeTruthy();
  });

  it('keeps Solo\'s own line, with nothing to retry, where this copy reads no news', async () => {
    read.mode = 'solo';
    read.value = { status: 'unavailable' };
    render(await Page());
    expect(screen.getByText('Solo has no headlines feed')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByText('Data unavailable')).toBeNull();
    read.mode = 'supabase';
  });

  it('matches a company written with or without its legal ending, and nothing else', () => {
    expect(sameCompany('Rocket Lab', 'Rocket Lab USA, Inc.')).toBe(true);
    expect(sameCompany('Oklo Inc.', 'Oklo')).toBe(true);
    expect(sameCompany('Amaero Systems', 'American Superconductor')).toBe(false);
    expect(sameCompany('', 'Oklo')).toBe(false);
    expect(sameCompany('Oklo', null)).toBe(false);
  });
});
