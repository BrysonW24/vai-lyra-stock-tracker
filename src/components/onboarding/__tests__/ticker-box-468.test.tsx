// @vitest-environment jsdom
/**
 * Row 468 (audit V5B-013): the setup ticker box gave "CBA" as its own example, then met it with
 * "Not in our list", which reads as an error, and the price it added had no date. These render the
 * watchlist and holdings steps, type into the box, and read what is on screen.
 *
 * Row 499 (V5B-063) and the row 468 walk note: on a tablet the money step's boxes and buttons were 32px
 * tall, and "Run what-if scenarios with trade amounts." was cut off with an ellipsis at 320.
 */
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WatchlistBuilder } from '@/components/onboarding/WatchlistBuilder';
import { PortfolioBuilderTable } from '@/components/onboarding/PortfolioBuilderTable';
import { priceAsOfLabel } from '@/components/onboarding/TickerLookupInput';
import { CapitalContextForm } from '@/components/onboarding/CapitalContextForm';
import type { CapitalContext, PortfolioHolding, WatchlistItem } from '@/lib/onboarding';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

// The market set this price at 4pm in Sydney on 9 Dec: 9 Dec in every zone from New York to Sydney.
const CBA = { valid: true, symbol: 'CBA.AX', name: 'Commonwealth Bank of Australia', price: 172.73, currency: 'AUD', exchange: 'ASX', asOf: '2026-12-09T05:00:00.000Z' };

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (String(url).includes('ticker-lookup')) return new Response(JSON.stringify(CBA), { status: 200 });
      return new Response('{}', { status: 200 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Watchlist() {
  const [list, setList] = useState<WatchlistItem[]>([]);
  return <WatchlistBuilder watchlist={list} onChange={setList} onNext={() => {}} hideContinue />;
}
function Holdings() {
  const [book, setBook] = useState<PortfolioHolding[]>([]);
  return <PortfolioBuilderTable portfolio={book} onChange={setBook} onNext={() => {}} hideContinue />;
}

const box = () => screen.getByPlaceholderText('Search or type a ticker - NVDA, CBA, BHP.AX...');

describe('the setup ticker box (V5B-013)', () => {
  it('offers the Australian bank while CBA, its own example, is typed', () => {
    render(<Watchlist />);
    fireEvent.focus(box());
    fireEvent.change(box(), { target: { value: 'cba' } });
    const match = screen.getByRole('button', { name: /CBA\.AX.*Commonwealth Bank of Australia/ });
    expect(match.textContent).toContain('ASX');
    expect(screen.queryByText(/Not in our list/)).toBeNull();
  });

  it('asks which BHP listing to add even before the reference search answers', () => {
    render(<Holdings />);
    fireEvent.focus(box());
    fireEvent.change(box(), { target: { value: 'BHP' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByText(/BHP is listed in more than one place/).textContent).toMatch(/BHP \(NYSE, USD\).*BHP\.AX \(ASX, AUD\)/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('says what Add will do for a ticker it has no match for, not that it is missing', () => {
    render(<Watchlist />);
    fireEvent.focus(box());
    fireEvent.change(box(), { target: { value: 'qqqzx' } });
    expect(document.querySelector('[data-lookup-hint]')?.textContent).toBe('Press Add to look up QQQZX.');
    expect(screen.queryByText(/Not in our list/)).toBeNull();
  });

  it('shows the date of the price it added, on the watchlist and on the holdings step', async () => {
    for (const Step of [Watchlist, Holdings]) {
      render(<Step />);
      fireEvent.change(box(), { target: { value: 'CBA.AX' } });
      fireEvent.click(screen.getByRole('button', { name: 'Add' }));
      await waitFor(() => expect(document.querySelector('[data-price]')).toBeTruthy());
      expect(document.querySelector('[data-price]')?.textContent).toBe('A$172.73as of 9 Dec');
      cleanup();
    }
  });

  it('names who each holding price came from, and says nothing before there is one', async () => {
    // As the lookup answers: Yahoo's price, then a close from the licensed ASX feed.
    const answers = [{ ...CBA, source: 'Yahoo Finance' }, { ...CBA, symbol: 'WES.AX', name: 'Wesfarmers', price: 45.1, asOf: undefined, sessionDate: '2026-12-09', source: 'EODHD · ASX' }];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes('ticker-lookup') ? answers.shift() : {}))));
    const add = (symbol: string) => {
      fireEvent.change(box(), { target: { value: symbol } });
      fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    };
    render(<Holdings />);
    expect(screen.queryByText(/^Prices:/)).toBeNull();
    add('CBA.AX');
    expect((await screen.findByText(/^Prices:/)).textContent).toBe('Prices: Yahoo Finance');
    add('WES.AX');
    await waitFor(() => expect(screen.getByText(/^Prices:/).textContent).toBe('Prices: Yahoo Finance and EODHD · ASX'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove CBA.AX' }));
    expect(screen.getByText(/^Prices:/).textContent).toBe('Prices: EODHD · ASX');
  });

  it('gives the day and the source of a close that came with no time, on both steps', async () => {
    // A US close and an ASX one, each with its trading day alone. The day is the exchange's, so it is said as written.
    for (const [symbol, source] of [['AMD', 'Yahoo Finance'], ['WES.AX', 'EODHD · ASX']] as const) {
      const close = { ...CBA, symbol, currency: 'USD', price: 45.1, asOf: null, sessionDate: '2026-12-09', source };
      vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes('ticker-lookup') ? close : {}))));
      for (const Step of [Watchlist, Holdings]) {
        render(<Step />);
        fireEvent.change(box(), { target: { value: symbol } });
        fireEvent.click(screen.getByRole('button', { name: 'Add' }));
        await waitFor(() => expect(document.querySelector('[data-price]')?.textContent).toBe('US$45.10as of 9 Dec'));
        expect(screen.getByText(/^Prices:/).textContent).toBe(`Prices: ${source}`);
        cleanup();
      }
    }
  });

  it('names no source for a holding with no price', () => {
    render(<PortfolioBuilderTable portfolio={[{ symbol: 'CBA.AX', quantity: 3 }]} onChange={() => {}} onNext={() => {}} />);
    expect(screen.queryByText(/^Prices:/)).toBeNull();
  });

  it('shows no date when the lookup sent none or sent nonsense', () => {
    expect(priceAsOfLabel(null, 'CBA.AX')).toBe('');
    expect(priceAsOfLabel('not a time', 'CBA.AX')).toBe('');
    expect(priceAsOfLabel('2026-12-09T05:00:00.000Z', 'CBA.AX')).toBe('as of 9 Dec');
  });

  it("gives a price its exchange's own day, whatever the reader's clock says", () => {
    // 4pm on Wednesday 9 December in New York is 8am on Thursday 10 December in Sydney.
    expect(priceAsOfLabel('2026-12-09T21:00:00Z', 'AMD')).toBe('as of 9 Dec');
    // 10:30am on Thursday 10 December in Sydney is still Wednesday 9 December in New York.
    expect(priceAsOfLabel('2026-12-09T23:30:00Z', 'BHP.AX')).toBe('as of 10 Dec');
  });

  it('labels the lookup, announces a duplicate, and clears its draft', async () => {
    render(<WatchlistBuilder watchlist={[{ symbol: 'CBA.AX', alertPcts: [] }]} onChange={() => {}} onNext={() => {}} />);
    expect(box().getAttribute('aria-label')).toBe('Ticker or company name');
    fireEvent.change(box(), { target: { value: 'CBA.AX' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('CBA.AX is already added.'));
    expect((box() as HTMLInputElement).value).toBe('');
  });

  it('names US dollars in a watchlist that can also hold Australian prices', () => {
    render(<WatchlistBuilder watchlist={[{ symbol: 'NVDA', lastPrice: 132.82, currency: 'USD', alertPcts: [] }]} onChange={() => {}} onNext={() => {}} />);
    expect(document.querySelector('[data-price]')?.textContent).toBe('US$132.82');
  });
});

describe('the money step on a phone or tablet (V5B-063)', () => {
  function Money() {
    const [capital, setCapital] = useState<CapitalContext>({ simulationEnabled: true });
    return <CapitalContextForm capital={capital} onChange={setCapital} onNext={() => {}} />;
  }

  it('makes every box, list and percentage button 44px tall below a laptop, and keeps the laptop size', () => {
    const { container } = render(<Money />);
    const controls = [
      ...container.querySelectorAll('input[inputmode], select'),
      ...['5%', '10%', '15%', '20%'].map((pct) => screen.getByRole('button', { name: pct })),
    ];
    // Cash, monthly, default trade amount; currency and outcome; the four percentages.
    expect(controls.length).toBe(9);
    for (const control of controls) {
      const classes = control.className.split(/\s+/);
      expect(classes, control.outerHTML.slice(0, 80)).toContain('h-11');
      expect(classes).toContain('lg:h-8');
      expect(classes).not.toContain('h-8');
    }
  });

  it('shows the whole simulations line, never cut off', () => {
    const { container } = render(<Money />);
    const note = container.querySelector('[data-sim-note]') as HTMLElement;
    expect(note.textContent).toBe('Run what-if scenarios with trade amounts.');
    expect(note.className).not.toMatch(/\btruncate\b/);
  });

  it('lays out max position choices two per row on a narrow phone', () => {
    render(<Money />);
    const choices = screen.getByRole('button', { name: '5%' }).parentElement;
    expect(choices?.className).toContain('grid-cols-2');
    expect(choices?.className).toContain('sm:grid-cols-4');
  });
});
