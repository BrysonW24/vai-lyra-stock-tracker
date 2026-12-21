// @vitest-environment jsdom
/**
 * Board rows 401, 515, 517 and 509: what a screen says about money, typed figures, price dates and
 * calendar warnings. Renders the real components and reads what they print.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarView } from '@/components/calendar/CalendarView';
import { DataSourceBanner } from '@/components/DataSourceBanner';
import { AmountField } from '@/components/forms/AmountField';
import { TradeLogView } from '@/components/trades/TradeLogView';
import type { CalendarEvent } from '@/lib/calendar';
import { doublingSentence } from '@/lib/calculators';
import type { SignalRow } from '@/types/scanner';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  Object.defineProperty(window, 'localStorage', { configurable: true, value: globalThis.localStorage });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a device trade names its currency (row 401)', () => {
  it('reads an ASX trade saved before currencies were recorded as Australian dollars', async () => {
    store.set('lyra.trades.logs', JSON.stringify([{ id: 'local-1', symbol: 'CBA.AX', side: 'buy', notional_value: 340, quantity_delta: 2, fill_price: 170, cash_delta: -340, status: 'applied', source: 'form', created_at: '2026-12-11T02:00:00Z', undone_at: null }]));
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ demo: true }) })));
    render(<TradeLogView />);
    expect((await screen.findByText('A$340.00')).textContent).toBe('A$340.00');
    expect(screen.getByText('A$170.00')).toBeTruthy();
  });
});

describe('a paste a number box cannot read is refused out loud (row 515)', () => {
  const paste = (text: string) => {
    render(<AmountField id="x" label="Start Value" value={100} onChange={() => {}} min={1} max={1000} step={1} slider={false} />);
    return fireEvent.paste(screen.getByLabelText('Start Value'), { clipboardData: { getData: () => text } });
  };
  it('says why "1e" did not go in', () => {
    expect(paste('1e')).toBe(false);
    expect(screen.getByText(/"1e" is not a number, so nothing was pasted/)).toBeTruthy();
  });
  it('lets a number through', () => {
    expect(paste('250.5')).toBe(true);
    expect(screen.queryByText(/nothing was pasted/)).toBeNull();
  });
  it('gives the doubling rate one decimal place, as the card above it does', () => {
    expect(doublingSentence(14.87)).toContain('At 14.9%');
  });
});

describe('"Live" means under a day old (row 517)', () => {
  const banner = (hoursAgo: number) =>
    render(<DataSourceBanner source="live" updatedAt={new Date(Date.now() - hoursAgo * 3_600_000).toISOString()} sampleLabel="s" liveLabel="news as last synced." />);
  it('keeps the live mark inside a day', () => {
    banner(2);
    expect(screen.getByText('Live')).toBeTruthy();
  });
  it('says not live after a day', () => {
    banner(26);
    expect(screen.getByText('Not live')).toBeTruthy();
    expect(screen.queryByText('Live')).toBeNull();
  });
});

describe('the calendar warns only about names it can list (row 509)', () => {
  const events: CalendarEvent[] = [{ id: 'e1', date: '2026-12-14', type: 'earnings', ticker: 'ORCL', title: 'ORCL Earnings', importance: 'high' }];
  const signals = [{ symbol: 'ORCL', status: 'strong_setup' }] as unknown as SignalRow[];
  const view = (ownSymbols: string[]) => render(<CalendarView signals={signals} events={events} source="live" todayIso="2026-12-13" ownSymbols={ownSymbols} />);
  it('is silent about a name the "My names" filter hides', () => {
    view(['AAPL']);
    fireEvent.click(screen.getByRole('button', { name: 'My names' }));
    expect(screen.queryByText(/Event Risk Alert/)).toBeNull();
  });
  it('warns when the name is the reader\'s', () => {
    view(['ORCL']);
    fireEvent.click(screen.getByRole('button', { name: 'My names' }));
    expect(screen.getByText(/Event Risk Alert/)).toBeTruthy();
  });
});
