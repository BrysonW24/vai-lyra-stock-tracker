// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PaperAccountPanel, signedMoney } from '@/components/paper-bot/PaperAccountPanel';
import type { Account } from '@/components/paper-bot/paper-bot-types';

vi.mock('@/components/paper-bot/PaperAccountCharts', () => ({ PaperAccountCharts: () => null }));

// Start 5,000, buy 10 @ 100 with fee 1, price now 120 -> equity 5,199, market value 1,200, cash 3,999.
const account: Account = {
  positions: [
    { symbol: 'NVDA', quantity: 10, avgEntryPrice: 100, currentPrice: 120, marketValue: 1200, unrealisedPnl: 199, unrealisedPnlPct: 19.9 },
    { symbol: 'ZZZ', quantity: 1, avgEntryPrice: 50, currentPrice: 50, marketValue: 50, unrealisedPnl: -12.34, unrealisedPnlPct: -24.7, priceMissing: true },
  ],
  totalInvested: 1000,
  marketValue: 1200,
  unrealisedPnl: 199,
  unrealisedPnlPct: 19.9,
  openPositions: 1,
  fillCount: 1,
  startingEquity: 5000,
  equity: 5199,
  equityCurve: [5000, 5199],
  realisedPnl: -50,
  closedTrades: 1,
  winRate: 0,
  avgWin: 0,
  avgLoss: 50,
  expectancy: -50,
  dataSource: 'persisted',
};

const australian: Account = {
  ...account,
  positions: [{ symbol: 'BHP.AX', quantity: 10, avgEntryPrice: 40, currentPrice: 44, marketValue: 286, unrealisedPnl: 24.7, unrealisedPnlPct: 9.5, currency: 'AUD' }],
  currency: 'USD',
  rates: [{ rate: 0.65, from: 'AUD', to: 'USD', session: '2026-12-24' }],
};

const props = { tourStep: 0, closing: null, onClosePosition: () => {}, onTourDismiss: () => {}, onTourReplay: () => {} };

describe('PaperAccountPanel figures', () => {
  it('rounds tiny positive and negative amounts to unsigned zero', () => {
    expect(signedMoney(-0.001, 2)).toBe('$0.00');
    expect(signedMoney(0.001, 2)).toBe('$0.00');
    expect(signedMoney(-0.001)).toBe('$0');
    expect(signedMoney(-0.01, 2)).toBe('-$0.01');
  });
  it('shows cash free as 3,999, not 4,199, and signs a loss before the dollar sign', () => {
    const { container } = render(<PaperAccountPanel account={account} {...props} />);
    const text = container.textContent ?? '';
    expect(text).toContain('$3,999');
    expect(text).not.toContain('$4,199');
    expect(text).toContain('-$50.00');
    expect(text).not.toMatch(/\$-\d/);
  });

  it('draws what is free and what is in shares as one bar, and says both aloud', () => {
    const { container } = render(<PaperAccountPanel account={{ ...account, currency: 'USD' }} {...props} />);
    expect(screen.getByRole('img', { name: 'Where the pretend money sits. Free US$3,999. Shares US$1,200.' })).toBeTruthy();
    const width = (part: string) => Number((container.querySelector(`[data-part="${part}"]`) as HTMLElement).style.flexGrow);
    expect([width('Free'), width('Shares')]).toEqual([3999, 1200]);
  });

  it('draws one part when everything is sold, and no bar when nothing can be added up', () => {
    const sold = render(<PaperAccountPanel account={{ ...account, currency: 'USD', positions: [], openPositions: 0, marketValue: 0, equity: 4950 }} {...props} />);
    expect(screen.getByRole('img', { name: 'Where the pretend money sits. Free US$4,950.' })).toBeTruthy();
    sold.unmount();
    render(<PaperAccountPanel account={{ ...account, currency: 'USD', notCounted: ['NVDA'] }} {...props} />);
    expect(screen.queryByRole('region', { name: 'Where it sits' })).toBeNull();
  });

  it('draws no bar when a move in the exchange rate takes what is free under zero, and none of its own for a part of a cent', () => {
    const at = (equity: number) => render(<PaperAccountPanel account={{ ...account, currency: 'AUD', equity, marketValue: 5_089.8 }} {...props} />);
    const under = at(5_000);
    expect(screen.queryByRole('region', { name: 'Where it sits' })).toBeNull();
    expect(under.container.textContent).toContain('A$5,000.00');
    expect(under.container.textContent).not.toContain('Free');
    under.unmount();
    at(5_089.799);
    expect(screen.getByRole('img', { name: 'Where the pretend money sits. Shares A$5,090.' })).toBeTruthy();
  });

  it('gives the worth and the change to the cent', () => {
    const words = render(<PaperAccountPanel account={{ ...account, currency: 'USD', equity: 4998 }} {...props} />).container.textContent ?? '';
    expect(words).toContain('US$4,998.00-US$2.00 since you started');
  });

  it('says why an account starts at US$5,000 and not at the cash saved, and only for one that did', () => {
    const line = (over: Partial<Account>) => render(<PaperAccountPanel account={{ ...australian, ...over }} {...props} />).container.querySelector('[data-opening-cash]')?.textContent ?? null;
    expect(line({})).toBe('A practice account starts at US$5,000 when you have no cash saved, or less than the smallest pretend trade.');
    expect(line({ startingEquity: 10_000 })).toBeNull();
    expect(line({ currency: 'AUD' })).toBeNull();
  });

  it('does not show a fees-only loss as a measured P/L when there is no price', () => {
    render(<PaperAccountPanel account={account} {...props} />);
    expect(screen.getByText('No price yet')).toBeTruthy();
    expect(screen.queryByText('-$12.34')).toBeNull();
  });

  it('names the currency of an Australian share and the rate it was counted at', () => {
    const { container } = render(<PaperAccountPanel account={australian} {...props} />);
    const words = container.textContent ?? '';
    expect(words).toContain('10 shares');
    expect(words).toContain('Bought at A$40.00');
    expect(words).toContain('Last price A$44.00');
    expect(words).toContain('US$286');
    expect(words).toContain('A$1 counted as');
    expect(words).toContain('0.6500 USD, 24 Dec');
  });

  it('shows each part in its own currency and no total when there is no rate', () => {
    const left: Account = { ...australian, rates: undefined, notCounted: ['BHP.AX'], positions: [{ ...australian.positions[0], marketValue: 440, unrealisedPnl: 38, notCounted: true }] };
    const { container } = render(<PaperAccountPanel account={left} {...props} />);
    const words = container.textContent ?? '';
    expect(words).toContain('Lyra has no exchange rate for BHP.AX right now, so nothing is added up.');
    expect(words).toContain('A$440');
    expect(words).toContain('+A$38.00 unrealised');
    expect(words).not.toMatch(/US\$[1-9]/);
    expect(words).not.toContain('since you started');
  });

  it('says a holding is valued at entry, and gives it no gain, when its splits could not be read', () => {
    const held: Account = { ...account, positions: [{ ...account.positions[1]!, splitsUnread: true }] };
    const words = render(<PaperAccountPanel account={held} {...props} />).container.textContent ?? '';
    expect(words).toContain('Share splits could not be read, so that position is valued at entry.');
    expect(words).not.toContain('-$12.34');
  });

  it('adds nothing up when a sale has no result, and names the share', () => {
    const left: Account = { ...account, currency: 'USD', notCounted: ['NVDA'], splitsUnread: ['NVDA'] };
    const words = render(<PaperAccountPanel account={left} {...props} />).container.textContent ?? '';
    expect(words).toContain('Lyra could not read the share splits for NVDA right now, so nothing is added up.');
    expect(words).not.toContain('since you started');
  });

  it('names the account\'s own currency on every figure', () => {
    const { container } = render(<PaperAccountPanel account={{ ...account, currency: 'AUD', positions: account.positions.map((held) => ({ ...held, currency: 'AUD' as const })) }} {...props} />);
    const words = container.textContent ?? '';
    expect(words).toContain('A$5,199');
    expect(words).toContain('A$3,999');
    expect(words).not.toMatch(/(^|[^A])\$\d/);
  });

  it('names US dollars on an account opened with no cash saved, and says nothing is bought', () => {
    const opened: Account = { ...account, currency: 'USD', positions: [], openPositions: 0, closedTrades: 0, fillCount: 0, marketValue: 0, equity: 5000, equityCurve: [5000] };
    const words = render(<PaperAccountPanel account={opened} {...props} />).container.textContent ?? '';
    expect(words).toContain('US$5,000');
    expect(words).toContain('Nothing bought yet');
    expect(words).not.toMatch(/(^|[^S])\$\d/);
  });

  it('asks for a currency, and shows no figure, when none is saved', () => {
    const { container } = render(<PaperAccountPanel account={{ ...account, positions: [], needsCurrency: true }} {...props} />);
    expect(container.textContent).toContain("Your currency isn't set.");
    expect(container.textContent).not.toMatch(/\d/);
    expect(screen.getByRole('link', { name: 'Set it in Your money' }).getAttribute('href')).toBe('/onboarding?beat=capital&only=1');
  });
});

describe('where the practice figures are from', () => {
  it('names the prices\' source and close, and the rate\'s source and day, with no press', () => {
    const { container } = render(<PaperAccountPanel {...props} account={{ ...australian, priceSessions: [{ market: 'ASX', open: false, day: '2026-12-24' }] }} />);
    const source = container.querySelector('[data-practice-source]')!;
    expect(source.closest('details')).toBeNull();
    expect(source.textContent).toMatch(/Prices: Yahoo Finance, .+'s close/);
    expect(source.textContent).toContain('Exchange rate for AUD: Yahoo Finance, 24 Dec');
  });
  it('names no source for prices when none was read', () => {
    const { container } = render(<PaperAccountPanel {...props} account={{ ...account, positions: account.positions.filter((p) => p.priceMissing) }} />);
    expect(container.querySelector('[data-practice-source]')).toBeNull();
  });
});
