// @vitest-environment jsdom
/**
 * Walk of live 0.545.0 (20 Dec): /calendar under All listed about 190 earnings rows like "AIMUF Earnings /
 * Earnings / medium", with no company and no time. A row is kept only when Lyra can name the company: a name the
 * scan carries, one of the reader's own, or a title that names it. Market-wide dates stay.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CalendarView } from '@/components/calendar/CalendarView';
import { namesItsCompany, type CalendarEvent } from '@/lib/calendar';
import type { SignalRow } from '@/types/scanner';

afterEach(cleanup);

const SYDNEY = 'Australia/Sydney';
const events: CalendarEvent[] = [
  { id: 'a', date: '2026-12-21', type: 'earnings', ticker: 'AIMUF', title: 'AIMUF Earnings', importance: 'medium' },
  { id: 'b', date: '2026-12-21', type: 'earnings', ticker: 'BRDCY', title: 'BRDCY Earnings', importance: 'medium' },
  { id: 'n', date: '2026-12-22', type: 'earnings', ticker: 'NVDA', title: 'NVDA Earnings', importance: 'high' },
  { id: 'm', date: '2026-12-22', type: 'macro', ticker: null, title: 'RBA Board Minutes (11:30am Sydney)', importance: 'medium' },
  { id: 'f', date: '2026-12-23', type: 'ipo', ticker: 'FIG', title: 'Figma IPO (FIG)', importance: 'medium' },
  { id: 'h', date: '2026-12-24', type: 'earnings', ticker: 'HOLDF', title: 'HOLDF Earnings', importance: 'medium' },
];
const signals = [{ symbol: 'NVDA', companyName: 'Nvidia', status: 'strong_setup', score: 80 }] as unknown as SignalRow[];

describe('/calendar keeps a company row only when Lyra can name the company', () => {
  const view = () => {
    render(<CalendarView signals={signals} events={events} source="live" todayIso="2026-12-18" ownSymbols={['HOLDF']} zone={SYDNEY} />);
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
  };

  it('leaves the unnamed earnings rows out of All, and keeps scanned, own, titled and market-wide rows', () => {
    view();
    expect(screen.queryByText('AIMUF Earnings')).toBeNull();
    expect(screen.queryByText('BRDCY Earnings')).toBeNull();
    expect(screen.getByText('NVDA Earnings')).toBeTruthy();
    expect(screen.getByText('Nvidia')).toBeTruthy();
    expect(screen.getByText('HOLDF Earnings')).toBeTruthy();
    expect(screen.getByText('Figma IPO (FIG)')).toBeTruthy();
    expect(screen.getByText('RBA Board Minutes (11:30am Sydney)')).toBeTruthy();
  });

  it('gives a day with only unnamed rows no dot and no tap in the week strip', () => {
    view();
    const monday = screen.getByRole('button', { name: 'Mon 21 Dec' });
    expect(monday.hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: 'Tue 22 Dec, events' }).hasAttribute('disabled')).toBe(false);
  });

  it('keeps them out under the Earnings filter too', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Earnings' }));
    expect(screen.queryByText('AIMUF Earnings')).toBeNull();
    expect(screen.getByText('NVDA Earnings')).toBeTruthy();
    expect(screen.getByText('HOLDF Earnings')).toBeTruthy();
  });
});

describe('namesItsCompany', () => {
  const none = new Set<string>();
  const row = (ticker: string | null, title: string, type: CalendarEvent['type'] = 'earnings') => ({ ticker, title, type });

  it('is false for a bare "<TICKER> Earnings" in any case, with or without a quarter', () => {
    expect(namesItsCompany(row('AIMUF', 'AIMUF Earnings'), none)).toBe(false);
    expect(namesItsCompany(row('AIMUF', 'aimuf earnings'), none)).toBe(false);
    expect(namesItsCompany(row('XYZ.AX', 'XYZ.AX Q3 FY2026 Earnings call'), none)).toBe(false);
    expect(namesItsCompany(row('ABC', 'ABC Investor Day', 'investor_day'), none)).toBe(false);
  });

  it('is true for a title that names the company, a known ticker, or a market-wide date', () => {
    expect(namesItsCompany(row('FIG', 'Figma IPO (FIG)', 'ipo'), none)).toBe(true);
    expect(namesItsCompany(row('NVDA', 'Nvidia Q1 FY2027 Earnings'), none)).toBe(true);
    expect(namesItsCompany(row('AIMUF', 'AIMUF Earnings'), new Set(['AIMUF']))).toBe(true);
    expect(namesItsCompany(row('aimuf', 'AIMUF Earnings'), new Set(['AIMUF']))).toBe(true);
    expect(namesItsCompany(row(null, 'US CPI Release', 'macro'), none)).toBe(true);
  });
});
