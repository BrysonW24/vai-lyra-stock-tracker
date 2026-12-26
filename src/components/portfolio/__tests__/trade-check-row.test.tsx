// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradeCheckRow } from '@/components/portfolio/TradeCheckRow';
import { oneNameLimit } from '@/lib/size-limit';
import { handOver } from '@/lib/hand-over';
import { plannedReason, savePlannedReason, tradeCheckHref } from '@/lib/trade-check';
import type { PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ audPerUsd: 1.5 }))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/portfolio');
});

const nvda = { symbol: 'NVDA', quantity: 10, averagePrice: 80, marketValue: 1000, currency: 'USD', purchaseDate: new Date(Date.now() - 100 * 86_400_000).toISOString().slice(0, 10) } as PortfolioHolding;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Check a trade first', () => {
  it('shows nothing and reads nothing until there is a trade to check', () => {
    render(<ul><TradeCheckRow holdings={[nvda]} base="AUD" limit={oneNameLimit()} /></ul>);
    type('Ticker', 'nvda');
    type('Shares', '1e3');
    type('Price per share', '100');
    expect(screen.queryByRole('region', { name: 'What this trade would do' })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('puts the cost, the size and the tax date of a sale together', async () => {
    render(<ul><TradeCheckRow holdings={[nvda]} base="AUD" limit={oneNameLimit()} /></ul>);
    fireEvent.click(screen.getByRole('button', { name: 'Selling' }));
    type('Ticker', 'nvda');
    type('Shares', '4');
    type('Price per share', '100');
    const facts = (await screen.findByRole('region', { name: 'What this trade would do' })).textContent;
    expect(facts).toContain('You get');
    expect(facts).toContain('Cost to sellAbout A$7.56');
    // $80 on the price of 4 shares, less US$5.04 to sell them.
    expect(facts).toContain('Gain after costs, before taxUS$74.96');
    // The rule changes on 1 July 2027: the discount is promised only for gain made before it, with the source.
    expect(facts).toMatch(/discount can apply to gain made before 1 July 2027\.\s*Gain made from 1 July 2027 gets no discount: the cost is adjusted for inflation instead\.\s*You reach 12 months after \d+ \w{3} \d{4}, 26\d days away\./);
    expect(facts).toContain('Australian Taxation Office');
    expect(facts).toContain('Lyra is not a tax adviser.');
    expect(facts).not.toMatch(/should|recommend/i);
    // Breaking even is only a buyer's question.
    expect(facts).not.toContain('would have to rise');
    fireEvent.click(screen.getByRole('button', { name: 'Buying' }));
    expect(screen.getByRole('region', { name: 'What this trade would do' }).textContent).toContain('would have to rise');
  });

  it('names the rate, its source and its day once a figure is converted, and not for a book all in one currency', async () => {
    const check = async (holdings: PortfolioHolding[], ticker: string) => {
      render(<ul><TradeCheckRow holdings={holdings} base="AUD" limit={oneNameLimit()} /></ul>);
      type('Ticker', ticker);
      type('Shares', '1');
      type('Price per share', '100');
      return (await screen.findByRole('region', { name: 'What this trade would do' })).querySelector('[data-rate-from]')?.textContent ?? null;
    };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ audPerUsd: 1.5, rateSession: '2026-12-23' }))));
    expect(await check([], 'NVDA')).toBe('Converted at 1.5 AUD per USD (European Central Bank, Wed 23 Dec)');
    // The bank's terms ask for this beside its name.
    expect(screen.getByText('Worked out by Lyra from euro rates')).toBeTruthy();
    cleanup();
    // An Australian buy beside a US holding: the share is worked out through the rate.
    expect(await check([nvda], 'CBA.AX')).toBe('Converted at 1.5 AUD per USD (European Central Bank, Wed 23 Dec)');
    cleanup();
    expect(await check([], 'CBA.AX')).toBeNull();
    cleanup();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ audPerUsd: 1.5 }))));
    expect(await check([], 'NVDA')).toBe('Converted at 1.5 AUD per USD (European Central Bank)');
    cleanup();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ audPerUsd: null }))));
    expect(await check([], 'NVDA')).toBeNull();
  });

  it('keeps the reason on this device under the ticker', () => {
    render(<ul><TradeCheckRow holdings={[]} base="AUD" limit={oneNameLimit()} /></ul>);
    type('Ticker', 'cba.ax');
    type('Why this trade?', 'Below my target');
    expect(plannedReason('CBA.AX')).toBe('Below my target');
  });
});

describe('the size limit in its words', () => {
  // A$1,500 of NVDA, all of the book, and A$150 more of CBA: about 9%.
  const buyCba = () => {
    type('Ticker', 'cba.ax');
    type('Shares', '1');
    type('Price per share', '150');
    return screen.findByRole('region', { name: 'What this trade would do' });
  };

  it('holds the trade to the number the reader chose, and says it is theirs', async () => {
    render(<ul><TradeCheckRow holdings={[nvda]} base="AUD" limit={oneNameLimit(5)} /></ul>);
    expect((await buyCba()).textContent).toContain('That is over the 5% you chose as the most to hold in one name.');
  });

  it('says nothing about size under the default, and does not call 20% theirs when it is passed', async () => {
    render(<ul><TradeCheckRow holdings={[nvda]} base="AUD" limit={oneNameLimit()} /></ul>);
    expect((await buyCba()).textContent).not.toMatch(/one name/);
    type('Shares', '10');
    const over = screen.getByRole('region', { name: 'What this trade would do' }).textContent;
    expect(over).toContain('over the 20% in one name');
    expect(over).not.toContain('you chose');
  });
});

describe('opened from a link for one name', () => {
  const box = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
  const arrive = (href: string, name?: string) => {
    if (name) handOver('trade-check', name);
    window.history.replaceState(null, '', href);
  };
  const row = (holdings: PortfolioHolding[] = [{ ...nvda, currentPrice: 100.123456 }]) =>
    render(<ul><TradeCheckRow holdings={holdings} base="AUD" limit={oneNameLimit()} /></ul>).container.querySelector('details')!;

  it('opens on that name with its last price and any reason kept, and waits for the shares', () => {
    savePlannedReason('NVDA', 'Too big a part of it');
    arrive(tradeCheckHref('sell'), 'NVDA');
    expect(row().open).toBe(true);
    expect([box('Ticker').value, box('Price per share').value, box('Shares').value]).toEqual(['NVDA', '100.1235', '']);
    expect(screen.getByRole('button', { name: 'Selling' }).getAttribute('aria-pressed')).toBe('true');
    expect(box('Why this trade?').value).toBe('Too big a part of it');
    expect(document.activeElement).toBe(box('Shares'));
    expect(screen.queryByRole('region', { name: 'What this trade would do' })).toBeNull();
  });

  it('is used once: the address goes back to the page, so a refresh opens it as usual', () => {
    arrive('/portfolio?view=all#check-buy', 'NVDA');
    row();
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/portfolio?view=all');
  });

  it('opens when the address changes while the page is showing', () => {
    const details = row();
    expect(details.open).toBe(false);
    arrive('/portfolio#check-buy', 'CBA.AX');
    fireEvent(window, new window.Event('hashchange'));
    expect(details.open).toBe(true);
    expect(box('Ticker').value).toBe('CBA.AX');
  });

  it('leaves the price blank when Lyra has none it can stand behind', () => {
    for (const patch of [{ marketValue: Number.NaN }, { splitCheck: 'pending' as const }]) {
      arrive(tradeCheckHref(), 'NVDA');
      row([{ ...nvda, currentPrice: 100, ...patch }]);
      expect(box('Price per share').value).toBe('');
      cleanup();
    }
  });

  it('opens empty, on the ticker box, when no name came with the link, as in a new tab', () => {
    arrive('/portfolio#check-sell');
    expect(row().open).toBe(true);
    expect([box('Ticker').value, box('Price per share').value]).toEqual(['', '']);
    expect(document.activeElement).toBe(box('Ticker'));
  });

  it('stays closed, and leaves the address alone, for any other link', () => {
    arrive('/portfolio#add-holding');
    expect(row().open).toBe(false);
    expect(window.location.hash).toBe('#add-holding');
  });
});
