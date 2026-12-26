// @vitest-environment jsdom
/** The joining screens after an account is made (join-in-five-v3.html, frames 3 to 5e). Every company, trade and price here is made up. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useEffect, useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocalHolding } from '@/lib/local-portfolio';
import { createInitialOnboardingState, type OnboardingState } from '@/lib/onboarding';
import { GOAL_AT, LAST_AT, OWN_AT } from '@/lib/onboarding-beat';
import { NO_SHARE_COUNT } from '@/lib/onboarding-save';
import type { PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const prices = vi.hoisted(() => ({ of: {} as Record<string, number> }));
vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: { href: string; children: ReactNode; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true, createSupabaseBrowserClient: () => null }));
vi.mock('@/lib/request-holding-actions', async (original) => ({
  ...(await original<typeof import('@/lib/request-holding-actions')>()),
  requestHoldingActions: async () => ({}),
}));
vi.mock('@/lib/use-solo-quotes', async () => {
  const { buildLocalPortfolioHoldings } = await vi.importActual<typeof import('@/lib/local-dashboard')>('@/lib/local-dashboard');
  return {
    readHoldings: async (lots: LocalHolding[]) => {
      const quotes = Object.fromEntries(Object.entries(prices.of).map(([symbol, price]) => [symbol, { price, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD' }]));
      return { rows: buildLocalPortfolioHoldings(lots, [], quotes), quotes };
    },
  };
});
// The two chart cards have tests of their own. Here only what they are handed matters.
vi.mock('@/components/portfolio/HoldingTilesCard', () => ({
  HoldingTilesCard: ({ title, holdings }: { title?: string; holdings: PortfolioHolding[] }) => <section aria-label={title}>{holdings.map(({ symbol }) => symbol).join(' ')}</section>,
}));
vi.mock('@/components/portfolio/AgainstIndexCard', () => ({
  AgainstIndexCard: function Line({ plain, onDrawn }: { plain?: boolean; onDrawn?: (drawn: boolean) => void }) {
    useEffect(() => onDrawn?.(true), [onDrawn]);
    return <section aria-label="Your line" data-plain={plain} />;
  },
}));
vi.mock('../TickerLookupInput', () => ({
  TickerLookupInput: ({ onAdd }: { onAdd: (found: object) => void }) => (
    <button type="button" onClick={() => onAdd({ valid: true, symbol: 'NVDA', name: 'NVIDIA', price: 182.4, currency: 'USD', exchange: 'NasdaqGS', changePercent: 1.8, asOf: null })}>Add NVDA</button>
  ),
}));

import { JoinSteps } from '../JoinSteps';

const TRADES = [
  'Date,Reference,Type,Code,Quantity,Unit Price,Brokerage',
  '03/02/2026,N1,B,CBA,10,100,10',
  '04/02/2026,N2,B,BHP,20,40,10',
].join('\n');
const DATED = { symbol: 'NVDA', quantity: 10, averageBuyPrice: 120, purchaseDate: '2025-02-03' };

const saveHoldings = vi.fn(async (_portfolio: OnboardingState['portfolio']) => true);
const fileSaved = vi.fn();
const finish = vi.fn();
/** What was sent to the account by the file. */
let posted: { holdings?: { symbol: string }[]; replace?: string[] }[];
/** What the account answers a file with. */
let answer: object;
let now: OnboardingState;

beforeEach(() => {
  installMemoryStorage();
  prices.of = { NVDA: 182.4 };
  posted = [];
  answer = { ok: true, held: [], failed: [] };
  for (const spy of [saveHoldings, fileSaved, finish]) spy.mockClear();
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/account/goal' || url === '/api/account/fall-limit' || url === '/api/account') return Response.json({ ok: false }, { status: 500 });
    if (init?.body) posted.push(JSON.parse(String(init.body)));
    return Response.json(answer);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(start: Partial<OnboardingState> = {}, { account = true, held = [], notice, busy = false }: { account?: boolean; held?: string[]; notice?: ReactNode; busy?: boolean } = {}) {
  const book = new Set(held);
  function Setup() {
    const [state, setState] = useState<OnboardingState>({ ...createInitialOnboardingState('full_setup'), firstQuestion: OWN_AT, ...start });
    now = state;
    return (
      <JoinSteps state={state} update={setState} held={book} saved={(symbol) => book.has(symbol)} account={account} busy={busy} notice={notice}
        saveHoldings={saveHoldings} fileSaved={fileSaved} finish={finish} />
    );
  }
  return render(<Setup />);
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const title = () => screen.getByRole('heading', { level: 1 }).textContent?.replace(/\u00a0/g, ' ');
const bar = () => screen.getByRole('progressbar', { name: 'Setup' }).getAttribute('aria-valuetext');
const page = () => document.body.textContent?.replace(/\u00a0/g, ' ') ?? '';
const give = (text: string) => fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [{ name: 'trades.csv', size: text.length, text: async () => text }] } });

describe('What do you own?', () => {
  it('is the third of five on an account, with an example that says it is one, and a way on for someone who owns nothing', () => {
    open();
    expect([bar(), title()]).toEqual(['3 of 5', 'What do you own?']);
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(within(screen.getByRole('region', { name: 'What you get' })).getByText('Example, not yours')).toBeTruthy();
    expect(page()).toContain('Saved to your account · How it works');
    // A page behind the setup gate would send a new account back here.
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/support');
    press(/^I own nothing yet/);
    expect([bar(), title(), now.portfolio]).toEqual(['4 of 5', 'Your goal', []]);
    expect(saveHoldings).not.toHaveBeenCalled();
  });

  it('with no account there are two screens, and no goal', () => {
    open({}, { account: false });
    expect(bar()).toBe('1 of 2');
    expect(page()).toContain('Saved on this device · How it works');
    press('Skip');
    expect([bar(), title(), now.firstQuestion]).toEqual(['2 of 2', 'You are set up', LAST_AT]);
  });

  it('keeps the "not signed in" strip inside the column', () => {
    open({}, { account: false, notice: <p data-strip>You are not signed in.</p> });
    expect(document.querySelector('[data-setup-column] [data-strip]')).not.toBeNull();
  });
});

describe('a broker file', () => {
  it('is shown first, and saved only when the reader says it is theirs', async () => {
    open();
    give(TRADES);
    await waitFor(() => expect(title()).toBe('2 holdings found'));
    expect((await screen.findByRole('region', { name: 'Are these right?' })).textContent).toBe('CBA.AX BHP.AX');
    expect(posted).toEqual([]);
    expect(now.portfolio).toEqual([]);
    press('These are mine');
    await waitFor(() => expect(bar()).toBe('4 of 5'));
    expect(posted.flatMap(({ holdings }) => holdings ?? []).map(({ symbol }) => symbol)).toEqual(['CBA.AX', 'BHP.AX']);
    expect(fileSaved).toHaveBeenCalledWith(['CBA.AX', 'BHP.AX']);
    expect(now.portfolio.map(({ symbol, quantity }) => [symbol, quantity])).toEqual([['CBA.AX', 10], ['BHP.AX', 20]]);
  });

  it('"Fix one" can leave a share out, and it is not saved', async () => {
    open();
    give(TRADES);
    await waitFor(() => expect(title()).toBe('2 holdings found'));
    press('Fix one');
    press('Leave out BHP.AX');
    press('Done');
    expect(page()).toContain('Not being saved: BHP.AX.');
    press('These are mine');
    await waitFor(() => expect(bar()).toBe('4 of 5'));
    expect(posted.flatMap(({ holdings }) => holdings ?? []).map(({ symbol }) => symbol)).toEqual(['CBA.AX']);
    expect(now.portfolio.map(({ symbol }) => symbol)).toEqual(['CBA.AX']);
  });

  it('leaves a share already held as it is, unless Replace is ticked for it', async () => {
    open({}, { held: ['CBA.AX'] });
    give(TRADES);
    await waitFor(() => expect(title()).toBe('2 holdings found'));
    const replace = screen.getByRole('checkbox', { name: /Replace your CBA\.AX/ }) as HTMLInputElement;
    expect(replace.checked).toBe(false);
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    expect(page()).toContain('Already held, so left as they are: CBA.AX.');
    // An account says only that it is held, so no count is made up for it.
    expect(page()).toContain('The file shows 10');
    expect(page()).not.toContain('You have');
    fireEvent.click(replace);
    expect(page()).not.toContain('Already held');
    press('These are mine');
    await waitFor(() => expect(title()).toBe('Your goal'));
    expect(posted[0].replace).toEqual(['CBA.AX']);
  });

  it('that saved nothing can be tried again, or left', async () => {
    answer = { ok: false, held: [], failed: [{ symbol: 'CBA.AX', reason: 'Could not save it.' }, { symbol: 'BHP.AX', reason: 'Could not save it.' }] };
    open();
    give(TRADES);
    await waitFor(() => expect(title()).toBe('2 holdings found'));
    press('These are mine');
    expect(await screen.findByText('Not saved')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try another file' })).toBeTruthy();
    answer = { ok: true, held: [], failed: [] };
    give(TRADES);
    await waitFor(() => expect(title()).toBe('2 holdings found'));
    press('These are mine');
    await waitFor(() => expect(title()).toBe('Your goal'));
    expect(now.portfolio.map(({ symbol }) => symbol)).toEqual(['CBA.AX', 'BHP.AX']);
  });

  it('Skip drops the file and saves nothing', async () => {
    open();
    give(TRADES);
    await waitFor(() => expect(title()).toBe('2 holdings found'));
    press('Skip');
    expect([bar(), now.portfolio, posted]).toEqual(['4 of 5', [], []]);
  });

  it('that cannot be read says so, and what was typed before it is still there', async () => {
    const typed = { symbol: 'NVDA', quantity: 10, averageBuyPrice: 120 };
    open({ portfolio: [typed], typedHere: ['NVDA'] });
    press('Back');
    give('not a broker file');
    expect(await screen.findByText('That file could not be read')).toBeTruthy();
    expect(page()).toContain('Nothing was saved.');
    expect(screen.getByRole('button', { name: 'Try another file' })).toBeTruthy();
    expect([now.portfolio, posted]).toEqual([[typed], []]);
    press('Type a holding');
    expect((screen.getByRole('textbox', { name: 'Shares of NVDA' }) as HTMLInputElement).value).toBe('10');
  });
});

describe('a holding typed in', () => {
  const type = (name: string, value: string) => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });

  it('needs a share count and a price that can be true before it is saved', async () => {
    open();
    press('Type a holding');
    press('Add NVDA');
    press('This is mine');
    expect(screen.getByRole('alert').textContent).toBe(NO_SHARE_COUNT);
    type('Shares of NVDA', '10');
    type('Average price paid for NVDA', '-5');
    press('This is mine');
    expect(screen.getByRole('alert').textContent).toContain('Enter a price above zero');
    expect((screen.getByRole('textbox', { name: 'Average price paid for NVDA' }) as HTMLInputElement).value).toBe('-5');
    expect(saveHoldings).not.toHaveBeenCalled();
    type('Average price paid for NVDA', '120');
    press('This is mine');
    await waitFor(() => expect(bar()).toBe('4 of 5'));
    expect(saveHoldings.mock.calls[0][0]).toEqual([expect.objectContaining({ symbol: 'NVDA', quantity: 10, averageBuyPrice: 120 })]);
  });

  it('stays on the screen when it was not saved', async () => {
    saveHoldings.mockResolvedValueOnce(false);
    open({ portfolio: [{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 120 }] });
    press('This is mine');
    await waitFor(() => expect(saveHoldings).toHaveBeenCalled());
    expect([bar(), now.firstQuestion]).toEqual(['3 of 5', OWN_AT]);
  });

  it('Skip drops one typed here and keeps one brought from this device', () => {
    open({ portfolio: [DATED, { symbol: 'MSFT', quantity: 2 }], typedHere: ['MSFT'] });
    press('Skip');
    expect(now.portfolio).toEqual([DATED]);
  });
});

it('holdings brought from a look around are checked before they are saved', async () => {
  open({ portfolio: [DATED, { symbol: 'MSFT', quantity: 2, averageBuyPrice: 300 }] });
  expect(title()).toBe('2 holdings found');
  expect(page()).toContain('From your look around');
  expect((await screen.findByRole('region', { name: 'Are these right?' })).textContent).toBe('NVDA MSFT');
  press('These are mine');
  await waitFor(() => expect(bar()).toBe('4 of 5'));
  expect(saveHoldings).toHaveBeenCalledTimes(1);
});

it('"I own nothing yet" is not offered beside holdings that going on would keep', () => {
  open({ portfolio: [DATED] });
  press('Back');
  expect(title()).toBe('What do you own?');
  expect(screen.queryByRole('button', { name: /^I own nothing yet/ })).toBeNull();
  press('Skip');
  expect(now.portfolio.map(({ symbol }) => symbol)).toEqual(['NVDA']);
});

it('the button that sent a save says so while it runs', () => {
  open({ portfolio: [DATED] }, { busy: true });
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Saving' }).matches(':disabled')).toBe(true);
  expect(screen.queryByRole('button', { name: 'This is mine' })).toBeNull();
  cleanup();
  open({ firstQuestion: LAST_AT, portfolio: [DATED] }, { busy: true });
  expect(screen.getByRole('button', { name: 'Saving' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Open Home' })).toBeNull();
});

it('the goal is the fourth of five: Skip goes on, Back returns to what you own', () => {
  open({ firstQuestion: GOAL_AT });
  expect([bar(), title()]).toEqual(['4 of 5', 'Your goal']);
  press('Back');
  expect(title()).toBe('What do you own?');
  press('Skip');
  press('Skip');
  expect(bar()).toBe('5 of 5');
  expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
});

describe('the last screen', () => {
  const last = (portfolio: OnboardingState['portfolio'], how?: Parameters<typeof open>[1]) => open({ firstQuestion: LAST_AT, portfolio }, how);

  it('calls the line ready once it is drawn, and Open Home finishes', async () => {
    last([DATED]);
    await waitFor(() => expect(title()).toBe('Your line is ready'));
    expect(screen.getByRole('region', { name: 'Your line' }).dataset.plain).toBe('true');
    expect(screen.queryByRole('button', { name: /Add the day you bought/ })).toBeNull();
    press('Open Home');
    expect(finish).toHaveBeenCalledWith('/');
  });

  it('with no purchase day says what it has made so far, and offers the day', async () => {
    last([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 120 }]);
    expect(title()).toBe('Your first holding is in');
    const card = await screen.findByRole('region', { name: 'You so far' });
    for (const words of ['+US$624', '+52.0% on US$1,200 paid', '10 at US$120.00', 'US$1,824']) expect(card.textContent?.replace(/\u00a0/g, ' ')).toContain(words);
    press(/Add the day you bought/);
    expect(finish.mock.calls[0][0]).toBe('/holdings');
  });

  it('with a price missing draws no line and no total, and names the holding', async () => {
    last([DATED, { symbol: 'TXN', quantity: 15, averageBuyPrice: 150, purchaseDate: '2025-02-03' }]);
    expect(await screen.findByText('No price for TXN yet')).toBeTruthy();
    expect(title()).toBe('Your 2 holdings are in');
    expect(page()).toContain('Your line starts when every price is read.');
    expect(screen.queryByRole('region', { name: 'Your line' })).toBeNull();
  });

  it('counts one share as "1 share", with a price or without', async () => {
    last([{ symbol: 'NVDA', quantity: 1 }]);
    const card = await screen.findByRole('region', { name: 'You so far' });
    expect(card.textContent).toMatch(/1 share(?!s)/);
    cleanup();
    last([{ ...DATED, quantity: 1 }, { symbol: 'TXN', quantity: 15, averageBuyPrice: 150, purchaseDate: '2025-02-03' }]);
    await screen.findByText('No price for TXN yet');
    const rows = screen.getByRole('region', { name: 'Your holdings' }).textContent;
    expect(rows).toMatch(/1 share(?!s)/);
    expect(rows).toContain('15 shares');
  });

  it('with nothing owned shows the example, and offers a holding', () => {
    last([]);
    expect(title()).toBe('You are set up');
    expect(screen.getByText('Example, not yours')).toBeTruthy();
    press('Add a holding');
    expect(finish).toHaveBeenCalledWith('/holdings');
  });

  it('does not tell someone whose account already holds shares that they own nothing', () => {
    last([], { held: ['NVDA', 'MSFT'] });
    expect(title()).toBe('Your 2 holdings are in');
    expect(screen.queryByText('Example, not yours')).toBeNull();
  });

  it('says what waits on Home, and that alerts need an account where there is none', () => {
    last([]);
    expect(screen.getByRole('button', { name: /^Finish setting up/ }).textContent).toContain('Risk, markets, names to watch, alerts');
    cleanup();
    last([], { account: false });
    expect(page()).toContain('Alerts need an account.');
    expect(screen.getByRole('button', { name: /^Finish setting up/ }).textContent).not.toContain('alerts');
  });
});
