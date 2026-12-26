// @vitest-environment jsdom
/**
 * A fill typed at the command line in "How it works" gives the account its first trade. The sheet
 * offers the command line only until the account has one, so its row used to leave the sheet with the
 * reply in it. The row now stays until the reader closes the sheet, and the page holds its own back
 * meanwhile, so there is one command line and one log on screen.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('@/lib/account', () => ({ loadAi: () => ({ provider: 'fixture' }) }));
vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));
vi.mock('@/components/Insight', () => ({ Insight: () => null }));

import { PaperBotView } from '../PaperBotView';
import type { Account } from '../paper-bot-types';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const traded: Account = {
  positions: [{ symbol: 'NVDA', quantity: 10, avgEntryPrice: 100, currentPrice: 120, marketValue: 1200, unrealisedPnl: 199, unrealisedPnlPct: 19.9 }],
  totalInvested: 1000, marketValue: 1200, unrealisedPnl: 199, unrealisedPnlPct: 19.9, openPositions: 1, fillCount: 1,
  startingEquity: 5000, equity: 5199, equityCurve: [5000, 5199], realisedPnl: 0, closedTrades: 0, winRate: 0, avgWin: 0, avgLoss: 0,
  expectancy: 0, dataSource: 'persisted',
};
const empty: Account = { ...traded, positions: [], totalInvested: 0, marketValue: 0, unrealisedPnl: 0, unrealisedPnlPct: 0, openPositions: 0, fillCount: 0, equity: 5000, equityCurve: [5000] };
const REPLY = 'Paper filled BUY 10 NVDA at $100';

it('keeps the reply to a fill typed in the sheet on screen until the sheet is closed', async () => {
  // The account has no trades until the typed command fills one.
  let filled = false;
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url === '/api/trading/paper-account') return Response.json(filled ? traded : empty);
    if (url === '/api/trading/notifications') return Response.json({ flags: [], channels: [] });
    if (url === '/api/trading/paper-bot/command') {
      filled = true;
      return Response.json({ ok: true, lines: [REPLY] });
    }
    return new Response(null, { status: 404 });
  }));
  render(<PaperBotView />);
  await screen.findByText('No pretend trades yet');
  fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
  const sheet = () => screen.getByRole('dialog', { name: 'How it works' });
  const commandLines = () => document.querySelectorAll<HTMLInputElement>('input[aria-label="Command"]');

  const typed = sheet().querySelector<HTMLInputElement>('input[aria-label="Command"]')!;
  fireEvent.change(typed, { target: { value: 'execute' } });
  fireEvent.submit(typed.closest('form')!);

  // The reply arrives, then the account is read again and has its first trade.
  await within(sheet()).findByText(REPLY);
  await screen.findByText('$5,199.00');
  expect(within(sheet()).getByText(REPLY)).toBeTruthy();
  expect(within(sheet()).getByText('Command line')).toBeTruthy();
  // One command line: the sheet's, and not the page's as well.
  expect(commandLines()).toHaveLength(1);
  expect(sheet().contains(commandLines()[0]!)).toBe(true);

  // Closed, the page draws the row, with what was typed still in its log.
  fireEvent.click(within(sheet()).getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(commandLines()).toHaveLength(1);
  expect(screen.getByText('Command line').closest('details')!.textContent).toContain(REPLY);

  // Opened again, the sheet has no command line: the page draws it now.
  fireEvent.click(screen.getByText('How it works'));
  expect(within(sheet()).queryByText('Command line')).toBeNull();
});

it('holds a typed draft in the page and sends it with the next command, until it is told to let go', async () => {
  const draft = { intent: { id: 'draft-1' }, token: 'signed' };
  const answers = [{ ok: true, lines: ['proposed'], draft }, { ok: true, lines: ['held'] }, { ok: true, lines: ['filled'], draft: null }, { ok: true, lines: ['done'] }];
  const sent: Array<{ line: string; draft?: unknown }> = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url === '/api/trading/paper-account') return Response.json(traded);
    if (url === '/api/trading/notifications') return Response.json({ flags: [], channels: [] });
    if (url !== '/api/trading/paper-bot/command') return new Response(null, { status: 404 });
    sent.push(JSON.parse(String(init?.body)));
    return Response.json(answers[sent.length - 1]);
  }));
  render(<PaperBotView />);
  await screen.findByText('$5,199.00');
  const typed = document.querySelector<HTMLInputElement>('input[aria-label="Command"]')!;
  for (const [index, line] of ['propose NVDA 10', 'status', 'execute', 'status'].entries()) {
    fireEvent.change(typed, { target: { value: line } });
    fireEvent.submit(typed.closest('form')!);
    await screen.findByText(answers[index]!.lines[0]!);
    await vi.waitFor(() => expect(typed.disabled).toBe(false));
  }
  expect(sent.map((body) => body.draft)).toEqual([undefined, draft, draft, undefined]);
});
