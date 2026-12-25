// @vitest-environment jsdom
/**
 * The Practice: Paper Bot mockup: the page says its figure is practice money, the empty account is
 * the drawn empty card, the command line is a plain row like Position alerts, and nothing on the page
 * is under the 12px text floor or 44px taps.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('@/lib/account', () => ({ loadAi: () => ({ provider: 'fixture' }) }));
vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));
// The How it works sheet ends with a rotating lesson card, which is not what these tests read.
vi.mock('@/components/Insight', () => ({ Insight: () => null }));

import { PaperBotView } from '../PaperBotView';
import type { Account } from '../paper-bot-types';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const account: Account = {
  positions: [{ symbol: 'NVDA', quantity: 10, avgEntryPrice: 100, currentPrice: 120, marketValue: 1200, unrealisedPnl: 199, unrealisedPnlPct: 19.9 }],
  totalInvested: 1000,
  marketValue: 1200,
  unrealisedPnl: 199,
  unrealisedPnlPct: 19.9,
  openPositions: 1,
  fillCount: 3,
  startingEquity: 5000,
  equity: 5199,
  equityCurve: [5000, 5100, 5199],
  realisedPnl: 40,
  closedTrades: 2,
  winRate: 50,
  avgWin: 60,
  wins: 1,
  losses: 1,
  avgLoss: 20,
  expectancy: 20,
  dataSource: 'persisted',
};

/** No open position and no closed trade: the drawing's Empty frame. */
const empty: Account = { ...account, positions: [], totalInvested: 0, marketValue: 0, unrealisedPnl: 0, unrealisedPnlPct: 0, openPositions: 0, fillCount: 0, equity: 5000, equityCurve: [5000], realisedPnl: 0, closedTrades: 0 };

const asked: string[] = [];
const serve = (body: Account | null) =>
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    asked.push(url);
    if (url === '/api/trading/paper-account') return body ? Response.json(body) : new Promise<Response>(() => {});
    if (url === '/api/trading/notifications') return Response.json({ flags: [], channels: [] });
    return new Response(null, { status: 404 });
  }));

describe('Paper Bot uplift', () => {
  it('says the account figure is practice money: the page is named Practice account', async () => {
    serve(account);
    render(<PaperBotView />);
    await screen.findByText('$5,199');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Practice account');
    expect(screen.getByText('Paper account')).toBeTruthy();
    expect(screen.getByText(/^Pretend money, real prices\./)).toBeTruthy();
    // Two closed trades are too few for a rate: how many won, each average with its own count, and no win rate or expectancy.
    expect(screen.getByText('2 closed · 1 won')).toBeTruthy();
    expect(screen.getByText('Average win, 1 trade').closest('div')?.textContent).toContain('+$60.00');
    expect(screen.getByText('Average loss, 1 trade').closest('div')?.textContent).toContain('-$20.00');
    expect(screen.getByText('Lyra shows a win rate and expectancy after 20 closed trades.')).toBeTruthy();
    expect(screen.queryByText(/50% won/)).toBeNull();
    expect(screen.queryByText('Expectancy')).toBeNull();
  });

  it('counts a trade that came out even as neither a win nor a loss', async () => {
    serve({ ...account, closedTrades: 3, winRate: 33.33, wins: 1, losses: 1 });
    render(<PaperBotView />);
    expect(await screen.findByText('3 closed · 1 won')).toBeTruthy();
    expect(screen.getByText('Average loss, 1 trade')).toBeTruthy();
  });

  it('still says how many won from a reply kept before the counts were, and shows no average loss without its count', async () => {
    const { wins: _wins, losses: _losses, ...older } = account;
    serve({ ...older, closedTrades: 3, winRate: 66.67 });
    render(<PaperBotView />);
    expect(await screen.findByText('3 closed · 2 won')).toBeTruthy();
    expect(screen.getByText('Average win, 2 trades')).toBeTruthy();
    expect(screen.queryByText(/Average loss/)).toBeNull();
  });

  it('shows the closed-trade rate once 20 trades have closed', async () => {
    serve({ ...account, closedTrades: 25, winRate: 56 });
    render(<PaperBotView />);
    expect(await screen.findByText('25 closed · 56% won')).toBeTruthy();
    expect(screen.getByText('Expectancy')).toBeTruthy();
    // A loss is shown as a loss.
    expect(screen.getByText('Average loss').closest('div')?.textContent).toContain('-$20.00');
    expect(screen.queryByText(/Average (win|loss), \d/)).toBeNull();
  });

  it('shows three dots, never a dash, while the account is read', () => {
    serve(null);
    render(<PaperBotView />);
    expect(screen.getByText('...')).toBeTruthy();
    expect(screen.getByText('Reading your practice account…')).toBeTruthy();
    expect(document.body.textContent).not.toContain('—');
  });

  it('draws the command line as a plain row, closed, with 44px taps inside', async () => {
    serve(account);
    render(<PaperBotView />);
    await screen.findByText('$5,199');
    const row = screen.getByText('Command line').closest('details') as HTMLDetailsElement;
    expect(row.open).toBe(false);
    expect(row.closest('li')?.parentElement?.contains(screen.getByText('Position alerts'))).toBe(true);
    const inside = within(row);
    expect(inside.getByRole('textbox', { name: 'Command' }).className).toContain('min-h-11');
    expect(inside.getByRole('button', { name: 'Run command' }).className).toMatch(/min-h-11.*min-w-11/);
    for (const chip of ['status', 'positions', 'flags']) expect(inside.getByRole('button', { name: chip }).className).toContain('min-h-11');
    expect(row.textContent).not.toMatch(/\bshow\b|\bhide\b/);
  });

  it('keeps Run command off until something is typed, then sends what was typed', async () => {
    const sent: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/trading/paper-account') return Response.json(account);
      if (url === '/api/trading/notifications') return Response.json({ flags: [], channels: [] });
      if (url !== '/api/trading/paper-bot/command') return new Response(null, { status: 404 });
      sent.push((JSON.parse(String(init?.body)) as { line: string }).line);
      return Response.json({ ok: true, lines: ['Nothing held.'] });
    }));
    render(<PaperBotView />);
    await screen.findByText('$5,199');
    const inside = within(screen.getByText('Command line').closest('details') as HTMLDetailsElement);
    const run = inside.getByRole('button', { name: 'Run command' }) as HTMLButtonElement;
    const box = inside.getByRole('textbox', { name: 'Command' });
    expect(run.disabled).toBe(true);
    fireEvent.change(box, { target: { value: '   ' } });
    expect(run.disabled).toBe(true);
    fireEvent.click(run);
    expect(sent).toEqual([]);

    fireEvent.change(box, { target: { value: 'positions' } });
    expect(run.disabled).toBe(false);
    fireEvent.click(run);
    expect(await inside.findByText('Nothing held.')).toBeTruthy();
    expect(sent).toEqual(['positions']);
    // The line is empty again, so the button is off again; the ready-made commands stay on.
    expect(run.disabled).toBe(true);
    await waitFor(() => expect((inside.getByRole('button', { name: 'status' }) as HTMLButtonElement).disabled).toBe(false));
  });

  it('keeps every word on the page at 12px or more, and no tap that shrinks on a wide screen', async () => {
    serve(account);
    const { container } = render(<PaperBotView />);
    await screen.findByText('$5,199');
    const tiny = [...container.querySelectorAll('[class]')].filter((el) => /text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]|sm:min-h-0/.test(el.getAttribute('class') ?? ''));
    expect(tiny.map((el) => `${el.tagName} ${el.textContent?.slice(0, 30)}`)).toEqual([]);
  });
});

describe('Practice account, with no trades yet', () => {
  it('is the drawn empty card: two lines and the one button, at the kit height', async () => {
    serve(empty);
    render(<PaperBotView />);
    expect(await screen.findByText('$5,000')).toBeTruthy();
    expect(screen.getByText('Pretend money to practise with.')).toBeTruthy();
    expect(screen.getByText('No paper trades yet.')).toBeTruthy();
    expect(screen.getByText('Propose one and approve it yourself.')).toBeTruthy();
    const propose = screen.getAllByRole('button', { name: 'Propose a paper trade' });
    expect(propose).toHaveLength(1);
    expect(propose[0].className).toContain('min-h-11');
    expect(propose[0].className).not.toContain('min-h-[52px]');
  });

  it('draws no alerts or command line rows, no back arrow, and keeps the command line behind How it works', async () => {
    serve(empty);
    render(<PaperBotView />);
    await screen.findByText('$5,000');
    expect(screen.queryByText('Position alerts')).toBeNull();
    expect(screen.queryByText('Command line')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Back' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
    const sheet = within(screen.getByRole('dialog', { name: 'How it works' }));
    expect(sheet.getByText('Command line')).toBeTruthy();
    expect(sheet.getByRole('textbox', { name: 'Command' })).toBeTruthy();
  });

  it('does not put the command line in How it works once the page draws it', async () => {
    serve(account);
    render(<PaperBotView />);
    await screen.findByText('$5,199');
    fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
    expect(within(screen.getByRole('dialog', { name: 'How it works' })).queryByText('Command line')).toBeNull();
  });
});

describe('Practice account, signed out on a site with accounts', () => {
  it('reads the account and never asks for position alerts, which need an account', async () => {
    asked.length = 0;
    serve(empty);
    render(<PaperBotView guest />);
    await screen.findByText('$5,000');
    expect(asked).toContain('/api/trading/paper-account');
    expect(asked).not.toContain('/api/trading/notifications');
  });

  it('asks for them when a reader is signed in', async () => {
    asked.length = 0;
    serve(empty);
    render(<PaperBotView />);
    await screen.findByText('$5,000');
    expect(asked).toContain('/api/trading/notifications');
  });
});

