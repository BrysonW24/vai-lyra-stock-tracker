// @vitest-environment jsdom
/**
 * On a site with accounts, a reader who is not signed in can still propose and approve a paper fill.
 * That fill is saved to no account, and the account reads as empty afterwards
 * (src/lib/trading/__tests__/paper-account-signed-out.test.ts). So the page says it before the tap
 * that approves the fill: as the form opens, at the approval step, and once more after the fill.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('@/lib/account', () => ({ loadAi: () => ({ provider: 'fixture' }) }));
vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));
vi.mock('@/lib/request-quote', () => ({
  requestTickerLookup: async (symbol: string) => Response.json({ valid: true, symbol, currency: 'USD', price: 20 }),
}));
vi.mock('@/components/Insight', () => ({ Insight: () => null }));

import { PaperBotView } from '../PaperBotView';
import type { Account, BotRun, Intent } from '../paper-bot-types';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The account every reader starts with: the starting cash and no trades. */
const empty: Account = {
  positions: [], totalInvested: 0, marketValue: 0, unrealisedPnl: 0, unrealisedPnlPct: 0, openPositions: 0, fillCount: 0,
  startingEquity: 5000, equity: 5000, equityCurve: [5000], realisedPnl: 0, closedTrades: 0, winRate: 0, avgWin: 0, avgLoss: 0,
  expectancy: 0, dataSource: 'persisted',
};
const pending: Intent = { id: 'draft-1', symbol: 'MSFT', side: 'buy', quantity: 3, notionalValue: 60, status: 'pending_approval' };
const steps: Record<string, BotRun> = {
  propose: { ok: true, status: 'proposed', intent: pending, token: 'review-one', report: { passed: true, requiresApproval: true } },
  approve: { ok: true, status: 'approved', intent: { ...pending, status: 'approved' }, token: 'approved-one' },
  execute: { ok: true, status: 'paper_executed', fill: { symbol: 'MSFT', quantity: 3, side: 'buy', fillPrice: 20, notional: 60, simulatedFee: 1, simulatedSlippage: 0 } },
};

/** The server as the page meets it: the account as given, and a fill that goes through for anybody. */
const serve = (account: Account) =>
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/trading/paper-account') return Response.json(account);
    if (url === '/api/trading/notifications') return Response.json({ flags: [], channels: [] });
    if (url === '/api/trading/paper-bot') return Response.json(steps[(JSON.parse(String(init?.body)) as { action: string }).action]);
    return new Response(null, { status: 404 });
  });

const button = (name: string) => screen.getByRole('button', { name });
/** The page's words with every run of space as one space: a notice keeps a sentence's last words together. */
const words = (node: Element = document.body) => (node.textContent ?? '').replace(/\s+/g, ' ');
const page = () => words();

/** What a link that names a company opens the draft on. */
const DRAFT = { symbol: 'NVDA', quantity: 10 };

async function openForm(view: ReactElement) {
  render(view);
  await screen.findByRole('heading', { level: 1, name: 'Practice trade' });
}

async function review() {
  fireEvent.change(screen.getByRole('textbox', { name: 'Ticker' }), { target: { value: 'msft' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Shares' }), { target: { value: '3' } });
  fireEvent.click(button('Review practice trade'));
  return screen.findByRole('button', { name: 'Approve practice fill' });
}

describe('a practice fill by a reader who is not signed in, on a site with accounts', () => {
  it('keeps an Australian account in Australian dollars', async () => {
    serve({ ...empty, currency: 'AUD' });
    render(<PaperBotView />);
    expect(await screen.findByText('A$5,000.00')).toBeTruthy();
  });

  it('is said before the tap that approves it, and again once it has filled', async () => {
    serve({ ...empty, dataSource: 'demo', currency: 'USD', signedOut: true });
    render(<PaperBotView guest />);
    await screen.findByText('No pretend trades yet');
    expect(screen.getByText('US$5,000.00')).toBeTruthy();
    // The account page says whose account this is, with the one place to go.
    expect(screen.getByText('You are not signed in.')).toBeTruthy();
    expect(page()).toContain('This is an example practice account.');
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
    expect(page()).not.toContain('You are signed out.');
    // The ticket keeps every trade, so it asks for the sign-in before a company is picked.
    fireEvent.click(button('Propose a practice trade'));
    expect(screen.getByText('Sign in to keep a pretend trade.')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    cleanup();

    // As the draft opens from a link that names a company, with the one place to go.
    await openForm(<PaperBotView guest start={DRAFT} />);
    const notice = screen.getByText('You are not signed in.').closest('p')!;
    expect(words(notice)).toContain('A practice fill is saved to an account.');
    expect(words(notice)).toContain('A fill made now is not saved, and the practice account does not change.');
    expect(within(notice).getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');

    // At the step the reader approves, which sits above the button that does it.
    const approve = await review();
    const step = screen.getByRole('region', { name: 'Practice trade checks' });
    expect(words(step)).toContain('This fill will not be saved: you are not signed in.');
    expect(step.compareDocumentPosition(approve) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('You are not signed in.')).toBeTruthy();

    fireEvent.click(approve);
    await screen.findByRole('heading', { name: 'Practice trade filled' });
    expect(screen.getByText('This fill was not saved, and the practice account has not changed.')).toBeTruthy();
  });

  it('is said when only the account reading knows nobody is signed in', async () => {
    serve({ ...empty, dataSource: 'demo', currency: 'USD', signedOut: true });
    render(<PaperBotView />);
    // No account is drawn: the starting money is nobody's.
    await screen.findByText('You are signed out.');
    expect(page()).not.toMatch(/US\$5,000|No pretend trades yet/);
    fireEvent.click(button('Propose a practice trade'));
    expect(screen.getByText('Sign in to keep a pretend trade.')).toBeTruthy();
    cleanup();
    await openForm(<PaperBotView start={DRAFT} />);
    expect(await screen.findByText('You are not signed in.')).toBeTruthy();
    await review();
    expect(page()).toContain('This fill will not be saved: you are not signed in.');
  });

  it('is said at the command line, where a fill is typed and not tapped', async () => {
    serve({ ...empty, dataSource: 'demo', currency: 'USD', signedOut: true });
    render(<PaperBotView guest />);
    await screen.findByText('No pretend trades yet');
    fireEvent.click(button('How it works'));
    const sheet = screen.getByRole('dialog', { name: 'How it works' });
    expect(within(sheet).getByText('You are not signed in, so a fill made here is not saved.')).toBeTruthy();
  });
});

describe('a practice fill by a reader whose fills are kept', () => {
  it('says nothing about signing in or saving, from the form to the fill', async () => {
    serve(empty);
    await openForm(<PaperBotView start={DRAFT} />);
    expect(page()).not.toMatch(/not signed in|not saved/);
    const approve = await review();
    expect(page()).not.toMatch(/not signed in|not saved/);
    fireEvent.click(approve);
    await screen.findByRole('heading', { name: 'Practice trade filled' });
    expect(page()).not.toMatch(/not signed in|not saved/);
    fireEvent.click(button('Done'));
    fireEvent.click(button('How it works'));
    expect(within(screen.getByRole('dialog', { name: 'How it works' })).queryByText(/not signed in/)).toBeNull();
  });
});
