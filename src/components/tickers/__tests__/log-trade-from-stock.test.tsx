// @vitest-environment jsdom
/**
 * "Log a trade" on a stock's page, followed to where it leads: the trade log opens its form with that stock in it, for
 * a signed-in person (their account's log) and for a visitor (this device's). The stock is never in the address.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const book = vi.hoisted(() => ({ data: null as unknown as DashboardData }));
const zone = vi.hoisted(() => ({ device: 'UTC' }));
vi.mock('@/lib/timezone', async (original) => ({ ...(await original<object>()), deviceTimezone: () => zone.device }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => book.data }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: { href: string; children: ReactNode; prefetch?: unknown }) => (
    <a href={href} {...rest} onClick={(event) => event.preventDefault()}>{children}</a>
  ),
}));

import TradesPage from '@/app/trades/page';
import { TickerActions } from '@/components/tickers/TickerActions';
import { handOver, takeHandOver } from '@/lib/hand-over';

const served = (extra: Partial<DashboardData>): DashboardData => ({ ...demoDashboardData, mode: 'supabase', signals: [], tickers: [], portfolio: [], watchlist: [], ...extra });
type Reply = { status: number; body: unknown };
let logs: unknown[];
let save: () => Reply | 'lost';
let list: () => Reply | 'lost';
const sent = () => vi.mocked(fetch).mock.calls.filter(([url, init]) => url === '/api/trades' && init?.method === 'POST').map(([, init]) => JSON.parse(String(init?.body)));

beforeEach(() => {
  installMemoryStorage();
  window.sessionStorage.clear();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  logs = [];
  zone.device = 'UTC';
  save = () => ({ status: 200, body: { ok: true, data: { id: 'log-9', currency: 'USD' } } });
  list = () => ({ status: 200, body: { ok: true, logs } });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url !== '/api/trades') return Response.json({ ok: true, reasons: [] });
    const reply = init?.method === 'POST' ? save() : list();
    if (reply === 'lost') throw new TypeError('Failed to fetch');
    return Response.json(reply.body, { status: reply.status });
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Taps the link on the stock's page, then opens the page its address names. */
async function follow(extra: Partial<DashboardData> = {}, tap: MouseEventInit = {}) {
  book.data = served(extra);
  render(<TickerActions symbol="KESTR" watching mode="supabase" />);
  const link = screen.getByRole('link', { name: 'Log a trade' });
  fireEvent.click(link, tap);
  const href = link.getAttribute('href');
  cleanup();
  expect(href).toBe('/trades');
  return render(await TradesPage());
}
const ticker = (form: HTMLElement) => (within(form).getByLabelText(/^Ticker/) as HTMLInputElement).value;
const DAY = 'Day you bought';
/** `day` empty: the reader does not know it. */
async function fillAndLog(day = '2026-12-01') {
  const form = await screen.findByRole('dialog', { name: 'Log a trade' });
  fireEvent.change(within(form).getByPlaceholderText('e.g. 10'), { target: { value: '3' } });
  fireEvent.change(within(form).getByPlaceholderText('e.g. 120.50'), { target: { value: '20.5' } });
  const box = within(form).queryByLabelText(new RegExp(`^${DAY}`));
  if (box && day) fireEvent.change(box, { target: { value: day } });
  fireEvent.click(within(form).getByRole('button', { name: 'Log trade' }));
  return form;
}

describe('Log a trade on a stock page', () => {
  it('opens the form with that stock in it for a signed-in person, and saves to their account', async () => {
    await follow();
    const form = await screen.findByRole('dialog', { name: 'Log a trade' });
    expect(ticker(form)).toBe('KESTR');
    // The account's log takes buys only, so a sale is not offered, and How it works says where to record one.
    expect(within(form).queryByRole('button', { name: 'Sold' })).toBeNull();
    expect(screen.getByText('change the holding').closest('a')!.getAttribute('href')).toBe('/holdings');
    logs = [{ id: 'log-9', symbol: 'KESTR', side: 'buy', status: 'applied', source: 'form', fill_price: 20.5, cash_delta: -61.5, quantity_delta: 3, currency: 'USD', created_at: '2026-12-18T00:00:00Z', undone_at: null }];
    await fillAndLog();
    // A record, and it says so before and after: never a word that reads as an order.
    expect(form.textContent).toContain('so no order is placed');
    expect((await screen.findByText(/^Saved to your trade log: 3 KESTR you bought at/)).closest('[role="status"]')!.textContent).toContain('No order was placed.');
    expect(sent()).toEqual([expect.objectContaining({ side: 'buy', symbol: 'KESTR', shares: 3, price: 20.5, source: 'form', tradedOn: '2026-12-01' })]);
    expect(sent()[0]).not.toHaveProperty('dayUnknown');
    expect(screen.queryByRole('dialog')).toBeNull();
    // Kept in the account only: nothing is written to this device's log.
    expect(window.localStorage.getItem('lyra.trades.logs')).toBeNull();
    // Undo asks the account to take back this very trade.
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo trade' }));
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'DELETE').map(([url, init]) => [url, JSON.parse(String(init?.body))])).toEqual([['/api/trades', { id: 'log-9' }]]));
  });

  it.each<[string, Reply | 'lost']>([
    ['fails', { status: 400, body: { ok: false, error: 'read failed', logs: [] } }],
    ['is lost', 'lost'],
    ['finds the reader signed out', { status: 401, body: { ok: false, error: 'Sign in to view your trade log.', logs: [] } }],
  ])('still says the trade was saved when the list\'s next read %s', async (_, reply) => {
    save = () => {
      list = () => reply;
      return { status: 200, body: { ok: true, data: { id: 'log-9', currency: 'USD' } } };
    };
    await follow();
    await fillAndLog();
    const said = (await screen.findByText(/^Saved to your trade log: 3 KESTR you bought at/)).closest('[role="status"]')!;
    expect(said.textContent).toContain('No order was placed.');
    // There is no list to undo it from.
    expect(said.textContent).not.toContain('Undo');
  });

  it('starts with no day and fills none in: a save without one says the day is not known, and where to add it', async () => {
    save = () => ({ status: 200, body: { ok: true, data: { id: 'log-9', currency: 'USD', holdingHasDay: false } } });
    await follow();
    const open = await screen.findByRole('dialog', { name: 'Log a trade' });
    expect((within(open).getByLabelText(new RegExp(`^${DAY}`)) as HTMLInputElement).value).toBe('');
    expect(open.textContent).toContain("Leave it empty if you don't know.");
    const form = await fillAndLog('');
    const said = await within(form).findByText('Saved to your trade log');
    expect(sent()).toEqual([expect.objectContaining({ dayUnknown: true })]);
    expect(sent()[0]).not.toHaveProperty('tradedOn');
    expect(said.closest('[role="status"]')!.textContent).toMatch(/3 KESTR at .*20\.50.*The day you bought is not known\./);
    expect(form.textContent).toContain('Lyra leaves this holding out of your return against the index until it has a day.');
    const way = within(form).getByRole('link', { name: 'Add the day' });
    expect(way.getAttribute('href')).toBe('/holdings');
    document.addEventListener('click', (event) => event.preventDefault(), { capture: true, once: true });
    fireEvent.click(way);
    expect(takeHandOver('purchase-date')).toBe('KESTR');
    fireEvent.click(within(form).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not say a holding is left out when it already had a day', async () => {
    save = () => ({ status: 200, body: { ok: true, data: { id: 'log-9', currency: 'USD', holdingHasDay: true } } });
    await follow();
    const form = await fillAndLog('');
    expect(await within(form).findByText(/Your holding keeps the day it already had\./)).toBeTruthy();
    expect(form.textContent).not.toContain('leaves this holding out');
    expect(within(form).queryByRole('link', { name: 'Add the day' })).toBeNull();
  });

  it('takes the reader\'s own today, and refuses a day after it', async () => {
    // 8:30am on Fri 18 Dec in Sydney is still 9:30pm on Thu 17 Dec in UTC.
    vi.useFakeTimers({ now: new Date('2026-12-17T21:30:00Z'), toFake: ['Date'] });
    zone.device = 'Australia/Sydney';
    await follow();
    const form = await fillAndLog('2026-12-19');
    expect(within(form).getByRole('alert').textContent).toBe('That day has not happened yet.');
    expect(sent()).toEqual([]);
    await fillAndLog('2026-12-18');
    await waitFor(() => expect(sent()).toEqual([expect.objectContaining({ tradedOn: '2026-12-18', timezone: 'Australia/Sydney' })]));
  });

  it('refuses a year typed as 24, says so once the box is left, and keeps an old holding\'s day', async () => {
    await follow();
    const form = await screen.findByRole('dialog', { name: 'Log a trade' });
    const box = within(form).getByLabelText(new RegExp(`^${DAY}`));
    // What a date box holds on the way to 2024: nothing is wrong yet, and nothing is promised about the day either.
    fireEvent.change(box, { target: { value: '0024-03-08' } });
    expect(within(form).queryByRole('alert')).toBeNull();
    expect(form.textContent).not.toContain('count from this day');
    fireEvent.blur(box);
    expect(within(form).getByRole('alert').textContent).toBe('Check the year, which must be 1900 or later.');
    await fillAndLog('0024-03-08');
    expect(within(form).getByRole('alert').textContent).toBe('Check the year, which must be 1900 or later.');
    expect(sent()).toEqual([]);
    await fillAndLog('1974-03-08');
    await waitFor(() => expect(sent()).toEqual([expect.objectContaining({ tradedOn: '1974-03-08' })]));
  });

  it('takes a Saturday as typed: a Friday buy in New York is a Saturday in Sydney', async () => {
    await follow();
    await fillAndLog('2026-12-05');
    await waitFor(() => expect(sent()).toEqual([expect.objectContaining({ tradedOn: '2026-12-05' })]));
  });

  it('never saves a half-typed day as a day that is not known', async () => {
    await follow();
    const dialog = await screen.findByRole('dialog', { name: 'Log a trade' });
    Object.defineProperty(within(dialog).getByLabelText(new RegExp(`^${DAY}`)), 'validity', { value: { badInput: true } });
    const form = await fillAndLog('');
    expect(within(form).getByRole('alert').textContent).toBe('Choose a whole day, or clear it.');
    expect(sent()).toEqual([]);
  });

  it('brings the way out into view when the answer is lost, since a short phone hides it below the sheet', async () => {
    const seen: Element[] = [];
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) { seen.push(this); };
    try {
      save = () => 'lost';
      await follow();
      const form = await fillAndLog();
      const out = await within(form).findByText('Open your trade log');
      // The form scrolls in an effect, which can run just after the words are drawn.
      await waitFor(() => expect(seen.some((part) => part.contains(out))).toBe(true));
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it('saves once on a double tap', async () => {
    await follow();
    const form = await fillAndLog();
    const button = within(form).queryByRole('button', { name: /^Log(ging\.\.\.| trade)$/ });
    if (button) fireEvent.click(button);
    fireEvent.submit(within(form).getByRole('form', { name: 'Log a trade' }));
    await screen.findByText('No trades logged yet.');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent()).toHaveLength(1);
  });

  it('opens it for a visitor too, with both sides, and saves nothing to an account', async () => {
    await follow({ lookAround: true });
    const form = await screen.findByRole('dialog', { name: 'Log a trade' });
    expect(ticker(form)).toBe('KESTR');
    expect(within(form).getByRole('button', { name: 'Sold' })).toBeTruthy();
    expect(within(form).queryByLabelText(new RegExp(`^${DAY}`))).toBeNull();
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).not.toContain('/api/trades');
  });

  it('is read once: coming back later opens the page with no form, and the button starts empty', async () => {
    await follow();
    await screen.findByRole('dialog', { name: 'Log a trade' });
    cleanup();
    render(await TradesPage());
    expect(await screen.findByText('No trades logged yet.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Log a trade' }));
    expect(ticker(screen.getByRole('dialog', { name: 'Log a trade' }))).toBe('');
  });

  it('hands nothing over when the link is opened in another tab', async () => {
    await follow({}, { metaKey: true });
    expect(await screen.findByText('No trades logged yet.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    ['no currency saved', { status: 400, body: { ok: false, code: 'currency_not_set', error: 'x' } }, /Your currency isn't set/, 'Set your currency', '/onboarding?beat=capital&only=1'],
    ['no cash saved', { status: 400, body: { ok: false, error: 'Set available cash in onboarding before logging trades.' } }, /Your cash isn't saved/, 'Set your cash', '/onboarding?beat=capital&only=1'],
    ['signed out meanwhile', { status: 401, body: { ok: false, error: 'Sign in to log trades.' } }, /You are signed out/, 'Sign in', '/auth/login'],
  ] as const)('a refusal says why and links to the page that fixes it: %s', async (_name, reply, words, label, href) => {
    save = () => reply;
    await follow();
    const form = await fillAndLog();
    expect((await within(form).findByRole('alert')).textContent).toMatch(words);
    expect(within(form).getByRole('link', { name: label }).getAttribute('href')).toBe(href);
  });

  it.each([
    'Cross-currency trade not supported yet: KESTR trades in USD, but your account is in AUD. Adjust the holding in Portfolio manually for now.',
    'Not enough available cash. You have 12.50.',
  ])('gives the account\'s own reason, keeps what was typed and never looks saved: %s', async (error) => {
    save = () => ({ status: 400, body: { ok: false, error } });
    await follow();
    const form = await fillAndLog();
    expect((await within(form).findByRole('alert')).textContent).toBe(error);
    expect((within(form).getByPlaceholderText('e.g. 10') as HTMLInputElement).value).toBe('3');
    expect(screen.queryByText(/Saved to your trade log/)).toBeNull();
  });

  it.each<[string, Reply | 'lost']>([
    ['is lost', 'lost'],
    ['cannot be told', { status: 503, body: { ok: false, error: 'x' } }],
  ])('never says a trade was not logged, or offers to log it again, when the reply %s', async (_, reply) => {
    save = () => reply;
    await follow();
    const form = await fillAndLog();
    expect((await within(form).findByRole('alert')).textContent).toMatch(/can't tell if this saved.*Check your trade log before you log it again/);
    expect(within(form).queryByRole('button', { name: 'Log trade' })).toBeNull();
    fireEvent.submit(within(form).getByRole('form', { name: 'Log a trade' }));
    expect(sent()).toHaveLength(1);
    // The log is read again behind the sheet, and shown.
    logs = [{ id: 'log-9', symbol: 'KESTR', side: 'buy', status: 'applied', source: 'form', fill_price: 20.5, cash_delta: -61.5, quantity_delta: 3, currency: 'USD', created_at: '2026-12-18T00:00:00Z', undone_at: null }];
    fireEvent.click(within(form).getByRole('button', { name: 'Open your trade log' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByRole('button', { name: /^BUY KESTR/ })).toBeTruthy();
  });
});

describe('what is handed over', () => {
  it('is dropped when it is too old, unreadable, or for another page', () => {
    handOver('trade', 'KESTR', 1_000);
    expect(takeHandOver('trade', 1_000 + 121_000)).toBeNull();
    handOver('trade', 'KESTR', 1_000);
    expect(takeHandOver('holding', 2_000)).toBeNull();
    expect(takeHandOver('trade', 2_000)).toBe('KESTR');
    expect(takeHandOver('trade', 2_000)).toBeNull();
    window.sessionStorage.setItem('lyra.hand-over.trade', '{not json');
    expect(takeHandOver('trade')).toBeNull();
  });
});
