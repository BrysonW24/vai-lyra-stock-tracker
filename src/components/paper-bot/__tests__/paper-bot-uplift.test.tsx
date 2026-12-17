// @vitest-environment jsdom
/**
 * The Practice: Paper Bot mockup: the account figure is marked as practice, the command line is a
 * plain row like Position alerts, and nothing on the page is under the 12px text floor or 44px taps.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('@/lib/account', () => ({ loadAi: () => ({ provider: 'fixture' }) }));
vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));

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
  avgLoss: 20,
  expectancy: 20,
  dataSource: 'persisted',
};

const serve = (body: Account | null) =>
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url === '/api/trading/paper-account') return body ? Response.json(body) : new Promise<Response>(() => {});
    if (url === '/api/trading/notifications') return Response.json({ flags: [], channels: [] });
    return new Response(null, { status: 404 });
  }));

describe('Paper Bot uplift', () => {
  it('marks the paper account figure as practice', async () => {
    serve(account);
    render(<PaperBotView />);
    const figure = await screen.findByText('$5,199');
    expect(figure.parentElement?.textContent).toContain('Practice');
    // Two closed trades are too few for a rate: the count, and no win rate, averages or expectancy.
    expect(screen.getByText('2 closed · too few to read yet')).toBeTruthy();
    expect(screen.getByText('Lyra shows a win rate, averages and expectancy after 20 closed trades.')).toBeTruthy();
    expect(screen.queryByText(/50% won/)).toBeNull();
    expect(screen.queryByText('Expectancy')).toBeNull();
  });

  it('shows the closed-trade rate once 20 trades have closed', async () => {
    serve({ ...account, closedTrades: 25, winRate: 56 });
    render(<PaperBotView />);
    expect(await screen.findByText('25 closed · 56% won')).toBeTruthy();
    expect(screen.getByText('Expectancy')).toBeTruthy();
    expect(screen.queryByText(/too few to read yet/)).toBeNull();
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

  it('keeps every word on the page at 12px or more, and no tap that shrinks on a wide screen', async () => {
    serve(account);
    const { container } = render(<PaperBotView />);
    await screen.findByText('$5,199');
    const tiny = [...container.querySelectorAll('[class]')].filter((el) => /text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]|sm:min-h-0/.test(el.getAttribute('class') ?? ''));
    expect(tiny.map((el) => `${el.tagName} ${el.textContent?.slice(0, 30)}`)).toEqual([]);
  });
});

describe('the home paper strip win rate', () => {
  it('shows a dash under 20 closed trades and the rate from 20', async () => {
    const { PaperBotStrip } = await import('../PaperBotStrip');
    const strip = (closedTrades: number) => ({ ...account, closedTrades, winRate: 67 }) as unknown as Parameters<typeof PaperBotStrip>[0]['account'];
    const { rerender } = render(<PaperBotStrip account={strip(3)} />);
    const rate = () => screen.getByText('Win rate').nextElementSibling?.textContent;
    expect(rate()).toBe('-');
    rerender(<PaperBotStrip account={strip(20)} />);
    expect(rate()).toBe('67%');
  });
});

describe('the home paper strip', () => {
  it('marks its equity as practice and keeps every label at 12px or more', async () => {
    const { PaperBotStrip } = await import('../PaperBotStrip');
    const { container } = render(<PaperBotStrip account={account as unknown as Parameters<typeof PaperBotStrip>[0]['account']} />);
    expect(screen.getByText('Equity').textContent).toContain('Practice');
    expect(container.querySelectorAll('[class*="text-[10px]"], [class*="text-[11px]"]')).toHaveLength(0);
  });

  it('keeps the first-trade invitation at 12px too', async () => {
    const { PaperBotStrip } = await import('../PaperBotStrip');
    const { container } = render(<PaperBotStrip account={{ ...account, fillCount: 0, openPositions: 0 } as unknown as Parameters<typeof PaperBotStrip>[0]['account']} />);
    expect(screen.getByText(/Paper Bot/)).toBeTruthy();
    expect(container.querySelectorAll('[class*="text-[10px]"], [class*="text-[11px]"]')).toHaveLength(0);
  });
});
