// @vitest-environment jsdom
/** A name with no score, in the same cards as a scored one (mockups/ticker.html, "Not scored"): "-" and the plain reason, never a figure. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TickerNotScanned } from '@/components/TickerNotScanned';
import { InsiderCount } from '@/components/tickers/InsiderCount';
import type { MarketQuote } from '@/lib/market/quote';

const insider = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/emerging-winner/insider-filings', () => ({ getInsiderFilings: insider }));

afterEach(() => {
  cleanup();
  insider.mockReset();
});

const names = [{ symbol: 'NVDA', companyName: 'Nvidia' }];
const score = () => screen.getByTestId('ticker-score');
const lastLine = (container: HTMLElement) => container.querySelector('[data-testid="ticker-source"]')!.lastElementChild!.textContent;

describe('a listed name Lyra does not score', () => {
  const close = { valid: true, symbol: 'CBA.AX', name: 'Commonwealth Bank of Australia', price: 158.2, currency: 'AUD', sessionDate: '2026-12-11', source: 'EODHD' } as unknown as MarketQuote;

  it('says so when the close is the last one checked and a newer one could not be read', () => {
    render(<TickerNotScanned symbol="cba.ax" examples={names} asxClose={{ ...close, olderClose: { expectedSession: '2026-12-14' } }} priceRead={{ valid: false }} />);
    expect(screen.getByTestId('ticker-price').textContent).toContain('Last checked ASX close, Fri 11 Dec');
  });

  it('draws who, the dated price, "-" with one plain reason, and ends on the source line', () => {
    const { container } = render(<TickerNotScanned symbol="cba.ax" examples={names} asxClose={close} priceRead={{ valid: false }} coverage={<p>Coverage footnote</p>} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('CBA.AX');
    expect(screen.getByTestId('ticker-who').getAttribute('href')).toBe('/tickers/CBA.AX/more');
    expect(screen.getByTestId('ticker-price').textContent).toContain('A$158.20');
    expect(screen.getByTestId('ticker-price').textContent).toContain('ASX close, Fri 11 Dec');
    expect(within(score()).getByText('-')).toBeTruthy();
    expect(score().textContent).toContain('Lyra has no score, RSI or chart for this listing.');
    expect(score().textContent).not.toMatch(/\d/);
    // The price it shows is never also called unread.
    expect(container.textContent).not.toContain('could not be read');
    expect(container.textContent!.indexOf('Coverage footnote')).toBeLessThan(container.textContent!.indexOf('How it works'));
    expect(lastLine(container)).toContain('Prices: EODHD');
    const order = ['ticker-who', 'ticker-price', 'ticker-score', 'ticker-source'].map((id) => container.innerHTML.indexOf(`data-testid="${id}"`));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // The names Lyra scores are one tap away, on More about.
    expect(container.querySelector('a[href="/tickers/NVDA"]')).toBeNull();
  });

  it('keeps the link to the original quote page', () => {
    render(<TickerNotScanned symbol="BHP.AX" examples={[]} priceRead={{ valid: true, name: 'BHP Group', price: 45.2, currency: 'AUD', sessionDate: '2026-12-10', source: 'Yahoo Finance' }} />);
    expect(within(screen.getByTestId('ticker-price')).getByRole('link').getAttribute('href')).toBe('https://finance.yahoo.com/quote/BHP.AX');
  });
});

describe('a company the weekly list holds by name alone', () => {
  const unknown = "Lyra does not know this company's size, industry or website.";

  it('names it and says what is not known, with its price when there is one', () => {
    render(<TickerNotScanned symbol="QUIET" examples={names} listedName="Quiet Holdings" priceRead={{ valid: true, price: 4.2, currency: 'USD', sessionDate: '2026-12-24', source: 'Yahoo Finance' }} />);
    expect(screen.getByTestId('ticker-who').textContent).toContain('Quiet Holdings');
    expect(within(score()).getByText(unknown)).toBeTruthy();
    expect(score().textContent).not.toMatch(/\d/);
  });

  it('is never called unlisted or a spelling slip when no price is found', () => {
    render(<TickerNotScanned symbol="QUIET" examples={names} listedName="Quiet Holdings" priceRead={{ valid: false }} />);
    expect(within(score()).getByRole('heading', { name: 'No price found for QUIET' })).toBeTruthy();
    expect(within(score()).getByText('Lyra found no price under this symbol.')).toBeTruthy();
    expect(within(score()).getByText(unknown)).toBeTruthy();
    expect(score().textContent).not.toMatch(/No market listing|Check the spelling/);
  });
});

describe('a name Lyra does not know', () => {
  it('takes the same score card, says no listing was found, names no price source, and offers the search and the scored names', () => {
    const { container } = render(<TickerNotScanned symbol="ZZZZ" examples={names} priceRead={{ valid: false }} />);
    expect(within(score()).getByText('-')).toBeTruthy();
    expect(within(score()).getByRole('heading', { name: 'No market listing found for ZZZZ' })).toBeTruthy();
    expect(within(score()).getByText('Lyra found no price under this symbol.')).toBeTruthy();
    expect(within(score()).getByText('Check the spelling, or search for the company.')).toBeTruthy();
    // Not a real name whose price is late (Lyra-walk, 24 Dec): no "Price only" card, no "could not be read", no "yet".
    expect(screen.queryByTestId('not-scanned-price')).toBeNull();
    expect(container.textContent).not.toMatch(/Price only|could not be read|We don't cover|yet/);
    expect(score().textContent).not.toMatch(/\d/);
    expect(screen.queryByTestId('ticker-price')).toBeNull();
    expect(container.querySelector('input')).toBeTruthy();
    expect(container.querySelector('a[href="/tickers/NVDA"]')).toBeTruthy();
    expect(screen.getByRole('link', { name: /See the full radar/ }).getAttribute('href')).toBe('/radar');
    expect(lastLine(container)).not.toContain('Prices:');
  });

  it('claims neither a price nor a missing listing when the server read did not come back: the browser asks', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    try {
      const { container } = render(<TickerNotScanned symbol="ZZZZ" examples={names} priceRead={null} />);
      expect(within(score()).queryByRole('heading')).toBeNull();
      expect(score().textContent).toContain('Lyra has no score, RSI or chart for ZZZZ.');
      expect(container.textContent).not.toContain('No market listing found');
      expect(screen.getByTestId('not-scanned-price').textContent).toContain('Reading the price of ZZZZ');
      expect(container.querySelector('input')).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows a name Lyra stopped covering with no price, no search and the reason', () => {
    const { container } = render(<TickerNotScanned symbol="ANSS" retired examples={[]} />);
    expect(within(score()).getByRole('heading', { name: 'Lyra no longer covers ANSS' })).toBeTruthy();
    expect(within(score()).getByText('-')).toBeTruthy();
    expect(screen.queryByTestId('ticker-price')).toBeNull();
    expect(container.querySelector('input')).toBeNull();
  });
});

describe('the insider count that follows the page', () => {
  const sale = { date: '2026-12-01', side: 'sell', shares: 100, price_usd: 120, value_usd: 12000 };
  const read = (transactions: unknown[]) => ({ status: 'available', predictedAt: '2026-12-12T02:00:00Z', filings: [{ filed: '2026-12-05', url: 'https://www.sec.gov/a', read_at: null, transactions }] });
  // A failed read is held per symbol for the length of this file, so each case that fails has a symbol of its own.
  const said = async (symbol = 'NVDA') => render(await InsiderCount({ symbol })).container;

  it('says the real count, none, or that the read failed', async () => {
    insider.mockResolvedValueOnce(read([sale, sale]));
    expect((await said()).textContent).toBe('2 sales in the last 90 days');
    insider.mockResolvedValueOnce(read([]));
    expect((await said()).textContent).toBe('No open-market trades in the last 90 days');
    insider.mockResolvedValueOnce({ status: 'unavailable' });
    expect((await said('MU')).textContent).toBe('Did not load');
    insider.mockRejectedValueOnce(new Error('SEC EDGAR refused the read'));
    expect((await said('QCOM')).querySelector('.text-negative')?.textContent).toBe('Did not load');
    expect(insider.mock.calls.map(([symbol]) => symbol)).toEqual(['NVDA', 'NVDA', 'MU', 'QCOM']);
  });

  it('leaves SEC alone for ten minutes after a failed read, then asks again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-14T10:00:00Z'));
      insider.mockResolvedValue({ status: 'unavailable' });
      await said('INTC');
      vi.setSystemTime(new Date('2026-12-14T10:09:00Z'));
      expect((await said('INTC')).textContent).toBe('Did not load');
      expect(insider).toHaveBeenCalledTimes(1);

      insider.mockResolvedValue(read([sale]));
      vi.setSystemTime(new Date('2026-12-14T10:11:00Z'));
      expect((await said('INTC')).textContent).toBe('1 sale in the last 90 days');
      expect(insider).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
