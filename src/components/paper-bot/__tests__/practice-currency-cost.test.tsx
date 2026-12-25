// @vitest-environment jsdom
/** The currency cost of a practice trade is on its own line before the reader approves it, and an older trade says it has none. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaperAccountPanel } from '../PaperAccountPanel';
import { PaperBotView } from '../PaperBotView';
import type { Account, AccountPosition, BotRun } from '../paper-bot-types';

vi.mock('@/lib/account', () => ({ loadAi: () => ({ provider: 'fixture' }) }));
vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));
vi.mock('@/lib/request-quote', () => ({ requestTickerLookup: async (symbol: string) => Response.json({ valid: true, symbol, currency: 'USD', price: 40 }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const account = (over: Partial<Account> = {}): Account => ({
  positions: [], totalInvested: 0, marketValue: 0, unrealisedPnl: 0, unrealisedPnlPct: 0, openPositions: 0, fillCount: 0, startingEquity: 10000, equity: 10000,
  equityCurve: [], realisedPnl: 0, closedTrades: 0, winRate: 0, avgWin: 0, avgLoss: 0, expectancy: 0, dataSource: 'persisted', currency: 'AUD', ...over,
});

describe('before a buy is approved', () => {
  const review = async (costs: BotRun['costs']) => {
    vi.stubGlobal('fetch', async (url: string) => {
      if (url === '/api/trading/paper-account') return Response.json(account());
      if (url === '/api/trading/notifications') return Response.json({ flags: [], channels: [] });
      return Response.json({
        ok: true, status: 'proposed', token: 'one', report: { passed: true, requiresApproval: true }, costs,
        intent: { id: 'd', symbol: 'MSFT', side: 'buy', quantity: 100, notionalValue: 4000, status: 'pending_approval' },
      });
    });
    render(<PaperBotView start={{ symbol: 'MSFT', quantity: 100 } as never} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review practice trade' }));
    await screen.findByRole('button', { name: 'Approve practice fill' });
  };
  const line = (label: string) => screen.queryByText(label)?.parentElement?.textContent;

  it('has the cost on its own line, and says why', async () => {
    await review({ simulatedFee: 4, currencyCost: 20.02, currency: 'USD' });
    expect(line('Brokerage')).toBe('BrokerageUS$4.00');
    expect(line('Currency cost')).toBe('Currency costUS$20.02');
    expect(screen.getByText('This share is in another currency than your account, so you pay to change money.')).toBeTruthy();
  });

  it('has no line when no money is changed', async () => {
    await review({ simulatedFee: 4, currencyCost: 0, currency: 'USD' });
    expect(line('Brokerage')).toBe('BrokerageUS$4.00');
    expect(line('Currency cost')).toBeUndefined();
  });

  it('says it was not counted when Lyra cannot tell', async () => {
    await review({ simulatedFee: 4, currencyCost: null, currency: 'USD' });
    expect(line('Currency cost')).toBe('Currency costNot counted');
  });
});

describe('a holding, and what was sold', () => {
  const position = (over: Partial<AccountPosition>): AccountPosition => ({ symbol: 'MSFT', quantity: 100, avgEntryPrice: 40, currentPrice: 41, marketValue: 6150, unrealisedPnl: 100, unrealisedPnlPct: 1.7, currency: 'USD', ...over });
  const show = (over: Partial<Account>) => render(<PaperAccountPanel account={account({ openPositions: 1, ...over })} closing={null} onClosePosition={() => {}} />);
  const askToClose = () => fireEvent.click(screen.getByText('Close practice trade in MSFT'));

  it('bought before the cost was counted: says so, and that the sale adds none', () => {
    show({ positions: [position({ beforeCurrencyCost: 'all' })] });
    expect(screen.getByText('This result has no currency cost, because you bought before Lyra counted it.')).toBeTruthy();
    askToClose();
    expect(screen.getByText('This sale adds no currency cost.')).toBeTruthy();
  });

  it('bought since: the cost of the sale is there before it is confirmed', () => {
    show({ positions: [position({ saleCurrencyCost: 20.5 })] });
    expect(screen.queryByText(/before Lyra counted/)).toBeNull();
    askToClose();
    expect(screen.getByText('Currency cost about US$20.50.')).toBeTruthy();
    expect(screen.getByText('Confirm practice close')).toBeTruthy();
  });

  it.each([
    [1, 1, 'This result has no currency cost, because you bought before Lyra counted it.'],
    [2, 2, 'These results have no currency cost, because you bought before Lyra counted it.'],
    [2, 5, '2 of these 5 trades had shares bought before Lyra counted currency cost, so those shares have none.'],
  ])('%s of %s closed trades', (closedBeforeCurrencyCost, closedTrades, words) => {
    show({ openPositions: 0, closedTrades, closedBeforeCurrencyCost });
    fireEvent.click(screen.getByText('Closed trades'));
    expect(screen.getByText(words)).toBeTruthy();
  });
});
